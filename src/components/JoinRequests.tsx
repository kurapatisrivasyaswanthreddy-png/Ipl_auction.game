import { Check, Loader2, UserPlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getTeam } from '../data/teams';
import type { RoomIdentity } from '../lib/identity';
import { bidTick } from '../lib/sound';
import { answerJoinRequest } from '../services/auctionService';
import type { AuctionRoom } from '../types/auction';
import { TeamLogo } from './TeamLogo';

interface Props {
  room: AuctionRoom;
  /** The host. */
  me: RoomIdentity;
  onRoomChange: (room: AuctionRoom) => void;
}

/** Host only: kicked players asking to come back. Nothing shows when nobody is asking. */
export function JoinRequests({ room, me, onRoomChange }: Props) {
  const requests = room.joinRequests ?? [];
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef(room.lastRequestId ?? 0);

  // A soft tick when someone new asks, so the host notices mid-auction.
  useEffect(() => {
    const last = room.lastRequestId ?? 0;
    if (last > seen.current && requests.some((r) => r.id > seen.current)) bidTick();
    seen.current = last;
  }, [room.lastRequestId, requests]);

  if (!requests.length) return null;

  async function answer(id: number, accept: boolean) {
    setBusy(id);
    setError(null);
    try {
      onRoomChange(await answerJoinRequest(room.code, me, id, accept));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel border-accent-yellow/50 bg-accent-yellow/[0.06] p-4" aria-label="Requests to join" aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-bold">
        <UserPlus size={16} className="text-accent-yellow" /> {requests.length === 1 ? 'A kicked player wants to come back' : `${requests.length} kicked players want to come back`}
      </p>
      <ul className="mt-2 flex flex-col divide-y divide-line">
        {requests.map((r) => {
          const team = getTeam(r.teamId);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
              <TeamLogo team={team} size="sm" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-semibold">{r.name}</span> <span className="text-muted">asks for {team.shortName}</span>
              </span>
              <span className="flex gap-2">
                <button type="button" className="btn-primary min-h-[40px] px-3" disabled={busy !== null} onClick={() => answer(r.id, true)}>
                  {busy === r.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Accept
                </button>
                <button type="button" className="btn-secondary min-h-[40px] px-3" disabled={busy !== null} onClick={() => answer(r.id, false)}>
                  <X size={14} /> Decline
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-1 text-sm text-red-400">{error}</p>}
    </section>
  );
}
