import { Crown, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RoomIdentity } from '../lib/identity';
import { serverNow } from '../lib/serverClock';
import { HOST_ANSWER_MS } from '../server/roomOps';
import { claimHost, keepHost } from '../services/auctionService';
import type { AuctionRoom } from '../types/auction';

interface HostHandoverProps {
  room: AuctionRoom;
  me: RoomIdentity;
  onRoomChange: (room: AuctionRoom) => void;
}

/**
 * Keeps the auction going when the host's phone dies: another player asks to take
 * over, and becomes host unless the host does anything within half a minute.
 */
export function HostHandover({ room, me, onRoomChange }: HostHandoverProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, tick] = useState(0);
  const claim = room.hostClaim;
  const isHost = me.teamId === room.hostTeamId;
  const mine = claim?.teamId === me.teamId;
  const nameOf = (id?: string) => room.participants.find((p) => p.teamId === id)?.ownerName || 'The host';
  const leftSec = claim ? Math.max(0, Math.ceil((claim.at + HOST_ANSWER_MS - serverNow()) / 1000)) : 0;

  async function send(fn: () => Promise<AuctionRoom>) {
    setBusy(true);
    setError(null);
    try {
      onRoomChange(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!claim) return;
    const id = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [claim]);

  // Time is up: finish taking over, once per claim. The button below covers a lost request.
  const finished = useRef(0);
  const due = mine && leftSec === 0;
  useEffect(() => {
    if (!due || !claim || finished.current === claim.at) return;
    finished.current = claim.at;
    void send(() => claimHost(room.code, me));
  });

  if (isHost) {
    if (!claim) return null;
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent-yellow/50 bg-accent-yellow/10 p-4" role="alert">
        <p className="min-w-0 flex-1 text-sm font-semibold">
          {nameOf(claim.teamId)} is asking to take over as host. Are you still here?{leftSec > 0 && ` ${leftSec}s`}
        </p>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => send(() => keepHost(room.code, me))}>
          {busy && <Loader2 size={16} className="animate-spin" />} I'm here
        </button>
        {error && <p className="w-full text-sm text-red-400">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
      {claim && !mine ? (
        <p className="flex min-h-[44px] items-center">{nameOf(claim.teamId)} has asked to take over as host.</p>
      ) : mine && leftSec > 0 ? (
        <p className="flex min-h-[44px] items-center" role="status">
          Asked {nameOf(room.hostTeamId)}. You become host in {leftSec}s if they don't answer.
        </p>
      ) : (
        <button type="button" className="btn-ghost !px-0" disabled={busy} onClick={() => send(() => claimHost(room.code, me))}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Crown size={16} />} {nameOf(room.hostTeamId)} not answering? Take over as host
        </button>
      )}
      {error && <p className="w-full text-red-400">{error}</p>}
    </div>
  );
}
