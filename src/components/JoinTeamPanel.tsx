import { Eye, Hourglass, Loader2, LogIn } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { getTeam } from '../data/teams';
import { getPendingJoin, lastUsedName, setIdentity, setPendingJoin, type RoomIdentity } from '../lib/identity';
import { isClaimable, isJoinable } from '../server/owners';
import { joinRoom } from '../services/auctionService';
import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';
import { TeamLogo } from './TeamLogo';

interface JoinTeamPanelProps {
  room: AuctionRoom;
  onJoined: (room: AuctionRoom, me: RoomIdentity) => void;
  /** A kicked player's join went to the host as a request. */
  onAsked: (room: AuctionRoom) => void;
  onWatch: () => void;
}

/** Shown to someone who opens a room they haven't joined: name + pick a franchise. */
export function JoinTeamPanel({ room, onJoined, onAsked, onWatch }: JoinTeamPanelProps) {
  const [name, setName] = useState(lastUsedName);
  const [teamId, setTeamId] = useState<TeamId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = room.participants.filter((p) => isJoinable(room, p));
  /** Your own team under the same name (new phone, cleared browser): you can take it back. */
  const isMine = (ownerName: string) => !isClaimable(ownerName) && ownerName.toLowerCase() === name.trim().replace(/\s+/g, ' ').toLowerCase();
  const selected = room.participants.find((p) => p.teamId === teamId);
  const canJoin = name.trim().length > 0 && !!selected && (isJoinable(room, selected) || isMine(selected.ownerName)) && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canJoin || !teamId) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await joinRoom(room.code, teamId, name.trim());
      const clean = name.trim().replace(/\s+/g, ' ').toLowerCase();
      const request = updated.joinRequests?.find((r) => r.name.toLowerCase() === clean);
      if (request && updated.participants.find((p) => p.teamId === teamId)?.ownerName.toLowerCase() !== clean) {
        setPendingJoin(room.code, { teamId, name: request.name });
        setBusy(false);
        onAsked(updated);
        return;
      }
      // Use the name as the server saved it (it tidies spaces), or we'd not be recognised as the owner.
      const saved = updated.participants.find((p) => p.teamId === teamId)?.ownerName;
      const me = { teamId, name: saved || name.trim() };
      setIdentity(room.code, me);
      onJoined(updated, me);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join. Try again.');
      setBusy(false);
    }
  }

  const pending = getPendingJoin(room.code);
  if (pending && room.joinRequests?.some((r) => r.name.toLowerCase() === pending.name.toLowerCase())) {
    return (
      <section className="panel border-accent-yellow/40 p-4 sm:p-6" aria-live="polite">
        <p className="flex items-center gap-2 text-lg font-extrabold">
          <Hourglass size={18} className="text-accent-yellow" /> Waiting for the host
        </p>
        <p className="mt-1 text-sm text-muted">
          The host removed you earlier, so they decide whether you come back. You asked for {getTeam(pending.teamId).shortName} as {pending.name}. This page updates by itself.
        </p>
        <button type="button" className="btn-ghost mt-3" onClick={onWatch}>
          <Eye size={16} /> Watch meanwhile
        </button>
      </section>
    );
  }

  return (
    <section className="panel border-accent-yellow/40 p-4 sm:p-6" aria-labelledby="join-title">
      <h2 id="join-title" className="text-xl font-extrabold tracking-tight sm:text-2xl">
        Join {room.name}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {room.locked
          ? 'The host has locked this room, so nobody new can join. Already in on another phone? Open the rejoin link from that phone. Otherwise, just watch.'
          : open.length
          ? `Enter your name and pick ${open.length === 1 ? 'the last open franchise' : `one of the ${open.length} open franchises`}. Rejoining on a new phone? Open the rejoin link from your first phone.`
          : 'Every franchise is taken. If one is yours, open the rejoin link from the phone you joined on. Otherwise, just watch.'}
      </p>

      <form onSubmit={submit} className="mt-5 flex flex-col gap-5">
        <div>
          <label htmlFor="join-name" className="label-caps">
            Your name
          </label>
          <input
            id="join-name"
            className="input mt-2"
            placeholder="Enter your name"
            maxLength={24}
            autoComplete="nickname"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </div>

        <fieldset>
          <legend className="label-caps">Pick your franchise</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {room.participants.map((p) => {
              const team = getTeam(p.teamId);
              const mine = isMine(p.ownerName);
              const free = isJoinable(room, p) || mine;
              const selected = teamId === p.teamId;
              return (
                <button
                  key={p.teamId}
                  type="button"
                  disabled={!free}
                  aria-pressed={selected}
                  onClick={() => {
                    setTeamId(p.teamId);
                    setError(null);
                  }}
                  className={`flex min-h-[56px] items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                    selected
                      ? 'border-accent-yellow bg-card ring-1 ring-accent-yellow'
                      : free
                        ? 'border-line hover:bg-card'
                        : 'cursor-not-allowed border-line/60 opacity-50'
                  }`}
                >
                  <TeamLogo team={team} size="sm" />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{team.shortName}</span>
                    <span className={`block truncate text-[11px] ${free ? 'text-accent-green' : 'text-muted'}`}>
                      {!p.ownerName ? (free ? 'Open' : room.locked ? 'Locked' : 'Not playing') : mine ? `Rejoin · ${p.ownerName}` : free ? `Open · ${p.ownerName}` : p.ownerName}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" className="btn-primary h-12 text-base" disabled={!canJoin}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
            {teamId ? `Join as ${getTeam(teamId).shortName}` : 'Join auction'}
          </button>
          <button type="button" className="btn-ghost h-12" onClick={onWatch}>
            <Eye size={16} /> Just watch
          </button>
        </div>
      </form>
    </section>
  );
}
