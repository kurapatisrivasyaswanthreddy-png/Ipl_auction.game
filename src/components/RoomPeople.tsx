import { ChevronDown, Crown, Loader2, Lock, LockOpen, MessageCircle, MessageCircleOff, UserX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getTeam } from '../data/teams';
import type { RoomIdentity } from '../lib/identity';
import { humanTeams } from '../server/owners';
import { lockRoom, makeHost, removePlayer, setChat } from '../services/auctionService';
import type { AuctionRoom } from '../types/auction';
import { TeamLogo } from './TeamLogo';

interface RoomPeopleProps {
  room: AuctionRoom;
  /** The host. */
  me: RoomIdentity;
  onRoomChange: (room: AuctionRoom) => void;
}

/** Opens the host's player list from anywhere (e.g. the host controls during the auction). */
export const openRoomPeople = () => window.dispatchEvent(new Event('open-room-people'));

/** Host only: who is in the room, with a way to kick someone and to lock the door. */
export function RoomPeople({ room, me, onRoomChange }: RoomPeopleProps) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const open = () => {
      if (!box.current) return;
      box.current.open = true;
      box.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    window.addEventListener('open-room-people', open);
    return () => window.removeEventListener('open-room-people', open);
  }, []);
  const people = humanTeams(room);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<AuctionRoom>) {
    setBusy(key);
    setError(null);
    try {
      onRoomChange(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
      setAsking(null);
    }
  }

  return (
    <details ref={box} className="panel group px-4 sm:px-5" open={room.status === 'lobby' || undefined}>
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          Players in this room <span className="font-semibold text-muted">· {people.length}</span>
          {room.locked && <Lock size={14} className="text-accent-yellow" aria-label="Locked" />}
        </span>
        <span className="ml-auto text-xs font-semibold text-muted group-open:hidden">Kick or lock</span>
        <ChevronDown size={16} className="text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-3 pb-4">
        <ul className="flex flex-col divide-y divide-line">
          {people.map((p) => {
            const team = getTeam(p.teamId);
            return (
              <li key={p.teamId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                <TeamLogo team={team} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="font-semibold">{p.ownerName}</span> <span className="text-muted">· {team.shortName}</span>
                </span>
                {p.teamId === room.hostTeamId ? (
                  <span className="flex min-h-[44px] items-center text-xs font-semibold text-muted">Host</span>
                ) : asking === p.teamId ? (
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      className="btn bg-red-500 px-3 text-white hover:bg-red-400"
                      disabled={busy !== null}
                      onClick={() => run(p.teamId, () => removePlayer(room.code, me, p.teamId, p.ownerName))}
                    >
                      {busy === p.teamId && <Loader2 size={14} className="animate-spin" />} Yes, kick
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setAsking(null)}>
                      Cancel
                    </button>
                  </span>
                ) : asking === `host-${p.teamId}` ? (
                  <span className="flex flex-wrap items-center gap-1 text-sm">
                    <span className="text-muted">You will lose the host controls.</span>
                    <button type="button" className="btn-primary px-3" disabled={busy !== null} onClick={() => run(`host-${p.teamId}`, () => makeHost(room.code, me, p.teamId))}>
                      {busy === `host-${p.teamId}` && <Loader2 size={14} className="animate-spin" />} Yes, hand over
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setAsking(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <span className="flex items-center">
                    <button type="button" className="btn-ghost" aria-label={`Make ${p.ownerName} the host`} disabled={busy !== null} onClick={() => setAsking(`host-${p.teamId}`)}>
                      <Crown size={16} /> Make host
                    </button>
                    <button type="button" className="btn-ghost text-red-300" aria-label={`Kick ${p.ownerName}`} disabled={busy !== null} onClick={() => setAsking(p.teamId)}>
                      <UserX size={16} /> Kick
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="button" className="btn-secondary" aria-pressed={!!room.locked} disabled={busy !== null} onClick={() => run('lock', () => lockRoom(room.code, me, !room.locked))}>
            {busy === 'lock' ? <Loader2 size={16} className="animate-spin" /> : room.locked ? <LockOpen size={16} /> : <Lock size={16} />}
            {room.locked ? 'Unlock room' : 'Lock room'}
          </button>
          <p className="text-xs text-muted">
            {room.locked ? 'Locked: nobody new can join. Players already in can still come back.' : 'Lock the room when all your friends are in, so strangers can\'t join.'}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="button" className="btn-secondary" aria-pressed={!!room.chatOff} disabled={busy !== null} onClick={() => run('chat', () => setChat(room.code, me, !!room.chatOff))}>
            {busy === 'chat' ? <Loader2 size={16} className="animate-spin" /> : room.chatOff ? <MessageCircle size={16} /> : <MessageCircleOff size={16} />}
            {room.chatOff ? 'Turn chat on' : 'Turn chat off'}
          </button>
          <p className="text-xs text-muted">{room.chatOff ? 'Only you can send messages and emojis.' : 'Turn chat off if it gets too noisy. You can still write.'}</p>
        </div>
        <p className="text-xs text-muted">
          {room.status === 'live'
            ? 'Kick someone now and an AI owner takes over their team. If they try to come back, you get a request to accept or decline.'
            : 'A kicked player\'s team opens up again. If they try to come back, you get a request to accept or decline.'}
        </p>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </details>
  );
}
