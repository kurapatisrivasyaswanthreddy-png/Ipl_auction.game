import { ArrowRight, Loader2, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DEMO_ROOM_CODE } from '../data/mockAuction';
import { TEAMS } from '../data/teams';
import { normaliseRoomCode } from '../lib/format';
import type { TeamId } from '../types/team';
import { TeamLogo } from './TeamLogo';

export type RoomEntryMode = 'join' | 'create';

export interface CreateRoomValues {
  roomName: string;
  hostName: string;
  teamId: TeamId;
}

interface RoomEntryProps {
  mode: RoomEntryMode;
  onModeChange: (mode: RoomEntryMode) => void;
  onJoin: (code: string) => void;
  onCreate: (values: CreateRoomValues) => void;
  submitting: boolean;
  error: string | null;
  /** Called when the user edits any field, so a stale error can be cleared. */
  onEdit?: () => void;
}

export function RoomEntry({ mode, onModeChange, onJoin, onCreate, submitting, error, onEdit }: RoomEntryProps) {
  const [code, setCode] = useState('');
  const [roomName, setRoomName] = useState('');
  const [hostName, setHostName] = useState('');
  const [teamId, setTeamId] = useState<TeamId | null>(null);

  const canJoin = code.length === 6 && !submitting;
  const canCreate = hostName.trim().length > 0 && teamId !== null && !submitting;

  function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (canJoin) onJoin(code);
  }

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (canCreate && teamId) onCreate({ roomName, hostName, teamId });
  }

  return (
    <div className="panel w-full max-w-md p-5 sm:p-7">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink p-1" role="tablist">
        {(['join', 'create'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => onModeChange(m)}
            className={`min-h-[40px] rounded-lg text-sm font-bold transition-colors ${
              mode === m ? 'bg-card text-white' : 'text-muted hover:text-white'
            }`}
          >
            {m === 'join' ? 'Join Room' : 'Create Room'}
          </button>
        ))}
      </div>

      {mode === 'join' ? (
        <form onSubmit={handleJoin} className="mt-6">
          <label htmlFor="room-code" className="label-caps">
            Room code
          </label>
          <input
            id="room-code"
            className="input mt-2 text-center font-mono text-2xl font-bold uppercase tracking-[0.35em]"
            placeholder="ABC123"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            value={code}
            onChange={(e) => {
              setCode(normaliseRoomCode(e.target.value));
              onEdit?.();
            }}
            onPaste={(e) => {
              // Pasting a full code or invite link joins straight away.
              const pasted = normaliseRoomCode(e.clipboardData.getData('text'));
              if (pasted.length === 6 && !submitting) {
                e.preventDefault();
                setCode(pasted);
                onEdit?.();
                onJoin(pasted);
              }
            }}
            aria-invalid={!!error}
            aria-describedby="room-code-help"
          />
          <p id="room-code-help" className={`mt-2 min-h-[20px] text-sm ${error ? 'text-red-400' : 'text-muted'}`}>
            {error ?? (
              <>
                Try the demo room{' '}
                <button
                  type="button"
                  className="font-mono font-bold text-white underline-offset-2 hover:underline"
                  onClick={() => setCode(DEMO_ROOM_CODE)}
                >
                  {DEMO_ROOM_CODE}
                </button>
              </>
            )}
          </p>
          <button type="submit" className="btn-primary mt-4 h-12 w-full text-base" disabled={!canJoin}>
            {submitting ? <Loader2 size={18} className="animate-spin" /> : <ArrowRight size={18} />}
            Join Room
          </button>
          <button type="button" className="btn-ghost mt-2 w-full" onClick={() => onModeChange('create')}>
            <Plus size={16} /> Create a new room instead
          </button>
        </form>
      ) : (
        <form onSubmit={handleCreate} className="mt-6 flex flex-col gap-5">
          <div>
            <label htmlFor="room-name" className="label-caps">
              Room name <span className="normal-case tracking-normal text-muted/70">(optional)</span>
            </label>
            <input
              id="room-name"
              className="input mt-2"
              placeholder="Friday Night Auction"
              maxLength={40}
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="host-name" className="label-caps">
              Your name
            </label>
            <input
              id="host-name"
              className="input mt-2"
              placeholder="Enter your name"
              maxLength={24}
              autoComplete="nickname"
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
            />
          </div>
          <fieldset>
            <legend className="label-caps">Pick your franchise</legend>
            <div className="mt-2 grid grid-cols-5 gap-2">
              {TEAMS.map((team) => {
                const selected = teamId === team.id;
                return (
                  <button
                    key={team.id}
                    type="button"
                    title={team.name}
                    aria-pressed={selected}
                    onClick={() => setTeamId(team.id)}
                    className={`grid place-items-center rounded-xl p-1.5 transition ${
                      selected ? 'bg-card ring-2 ring-accent-yellow' : 'hover:bg-card'
                    }`}
                  >
                    <TeamLogo team={team} size="md" className="!h-10 !w-10 text-[10px] sm:!h-11 sm:!w-11" />
                  </button>
                );
              })}
            </div>
            <p className="mt-2 min-h-[20px] text-sm text-muted">
              {teamId ? TEAMS.find((t) => t.id === teamId)?.name : 'Choose the team you will own'}
            </p>
          </fieldset>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button type="submit" className="btn-primary h-12 w-full text-base" disabled={!canCreate}>
            {submitting ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
            Create Room
          </button>
        </form>
      )}
    </div>
  );
}
