import { CheckCircle2, CircleDashed, Loader2, Save, Sparkles, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ROLES } from '../data/roles';
import { buildSquad, groupByRole } from '../lib/squad';
import { autoPickXI, orderXI, scoreXI, validateXI, XI_RULES } from '../lib/xi';
import { savePlayingXI, type Actor } from '../services/auctionService';
import type { AuctionRoom, TeamParticipant } from '../types/auction';
import { PlayerPortrait } from './PlayerPortrait';
import { OverseasBadge } from './OverseasBadge';
import { ScoreBars } from './ScoreBars';
import { SelectablePlayerRow } from './SelectablePlayerRow';
import { StatusState } from './StatusState';

interface PlayingXIBuilderProps {
  room: AuctionRoom;
  participant: TeamParticipant;
  /** Who I am in a shared room; absent where one person plays every team. */
  actor?: Actor;
  onRoomChange: (room: AuctionRoom) => void;
}

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

export function PlayingXIBuilder({ room, participant, actor, onRoomChange }: PlayingXIBuilderProps) {
  const squad = useMemo(() => buildSquad(participant), [participant]);
  const groups = useMemo(() => groupByRole(squad), [squad]);
  const savedIds = participant.playingXI ?? null;

  const [picked, setSelected] = useState<string[]>(() => savedIds ?? []);
  // A player traded away while this page is open must not keep using up a place.
  const selected = useMemo(() => picked.filter((id) => squad.some((p) => p.id === id)), [picked, squad]);
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const xi = useMemo(() => orderXI(squad.filter((p) => selected.includes(p.id))), [squad, selected]);
  const validation = validateXI(xi);
  const score = useMemo(() => scoreXI(xi), [xi]);
  const isSaved = savedIds !== null && sameIds(savedIds, selected);
  const staleSaved = savedIds !== null && savedIds.some((id) => !squad.some((p) => p.id === id));
  const full = selected.length >= XI_RULES.size;

  if (squad.length < XI_RULES.size) {
    return (
      <StatusState
        icon={Users}
        title="Not enough players yet"
        description={`A playing XI needs 11 players. This squad has ${squad.length}.`}
      />
    );
  }

  function toggle(id: string) {
    setError(null);
    setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : full ? selected : [...selected, id]);
  }

  async function persist(ids: string[] | null) {
    setBusy(ids ? 'save' : 'clear');
    setError(null);
    try {
      onRoomChange(await savePlayingXI(room.code, participant.teamId, ids, actor));
      if (!ids) setSelected([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the XI');
    } finally {
      setBusy(null);
    }
  }

  const c = validation.counts;
  const rules = [
    { label: 'Players', value: `${c.players}/${XI_RULES.size}`, ok: c.players === XI_RULES.size },
    { label: 'Overseas', value: `${c.overseas}/${XI_RULES.maxOverseas}`, ok: c.overseas <= XI_RULES.maxOverseas },
    { label: 'Keepers', value: `${c.keepers}`, hint: `min ${XI_RULES.minKeepers}`, ok: c.keepers >= XI_RULES.minKeepers },
    { label: 'Bowling options', value: `${c.bowlingOptions}`, hint: `min ${XI_RULES.minBowlingOptions}`, ok: c.bowlingOptions >= XI_RULES.minBowlingOptions },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:flex">
          {rules.map((r) => (
            <div
              key={r.label}
              className={`rounded-xl border px-3 py-2 ${r.ok ? 'border-accent-green/30 bg-accent-green/5' : 'border-accent-yellow/30 bg-accent-yellow/5'}`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{r.label}</p>
              <p className={`text-base font-extrabold tabular-nums ${r.ok ? 'text-accent-green' : 'text-accent-yellow'}`}>
                {r.value}
                {r.hint && <span className="ml-1 text-[11px] font-medium text-muted">{r.hint}</span>}
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary flex-1 sm:flex-none" onClick={() => setSelected(autoPickXI(squad).map((p) => p.id))}>
            <Sparkles size={16} className="text-accent-yellow" /> Auto-pick<span className="hidden sm:inline"> best XI</span>
          </button>
          {savedIds && (
            <button type="button" className="btn-ghost" disabled={busy !== null} onClick={() => persist(null)} title="Delete saved XI">
              {busy === 'clear' ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
              <span className="sm:hidden lg:inline">Clear saved</span>
            </button>
          )}
          <button
            type="button"
            className="btn-primary flex-1 sm:flex-none"
            disabled={!validation.valid || isSaved || busy !== null}
            onClick={() => persist(selected)}
          >
            {busy === 'save' ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {isSaved ? 'Saved' : 'Save XI'}
          </button>
        </div>
      </div>

      <p className="-mt-2 flex items-center gap-2 text-sm">
        {isSaved ? (
          <>
            <CheckCircle2 size={16} className="text-accent-green" />
            <span className="text-muted">This XI is saved and used in the rankings.</span>
          </>
        ) : staleSaved ? (
          <>
            <CircleDashed size={16} className="text-red-400" />
            <span className="text-muted">
              Your saved XI lost a player in a trade. Pick a replacement and save again. Until then, rankings use the auto-picked XI.
            </span>
          </>
        ) : savedIds ? (
          <>
            <CircleDashed size={16} className="text-accent-yellow" />
            <span className="text-muted">Unsaved changes. Rankings still use your last saved XI.</span>
          </>
        ) : (
          <>
            <CircleDashed size={16} className="text-muted" />
            <span className="text-muted">No XI saved yet. Rankings use the auto-picked XI until you save one.</span>
          </>
        )}
      </p>
      {error && <p className="-mt-3 text-sm text-red-400">{error}</p>}

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        {/* Squad picker */}
        <div className="grid gap-x-6 gap-y-8 md:grid-cols-2">
          {ROLES.map(({ role, label }) => (
            <section key={role} aria-label={label}>
              <div className="flex items-baseline justify-between">
                <h3 className="font-bold">{label}</h3>
                <span className="text-xs font-semibold text-muted">
                  {groups[role].filter((p) => selected.includes(p.id)).length} / {groups[role].length} picked
                </span>
              </div>
              <div className="mb-3 mt-2 h-px bg-line" />
              {groups[role].length ? (
                <ul className="flex flex-col gap-2">
                  {groups[role].map((p) => {
                    const isSel = selected.includes(p.id);
                    return (
                      <SelectablePlayerRow key={p.id} player={p} selected={isSel} disabled={!isSel && full} onToggle={() => toggle(p.id)} />
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">None in squad</p>
              )}
            </section>
          ))}
        </div>

        {/* Live XI preview */}
        <aside className="panel self-start p-5 lg:sticky lg:top-20">
          <div className="flex items-baseline justify-between">
            <h3 className="font-bold">Playing XI</h3>
            <span className="text-xs font-semibold text-muted">Batting order</span>
          </div>
          <ol className="mt-3 flex flex-col gap-1">
            {Array.from({ length: XI_RULES.size }, (_, i) => {
              const p = xi[i];
              return (
                <li key={i} className="flex h-8 items-center gap-3 text-sm">
                  <span className="w-5 text-right font-mono text-xs text-muted">{i + 1}</span>
                  {p ? (
                    <>
                      <PlayerPortrait player={p} size={24} />
                      <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                      {p.isOverseas && <OverseasBadge />}
                      <span className="w-10 text-right text-[11px] font-semibold text-muted">{p.role}</span>
                    </>
                  ) : (
                    <span className="h-px flex-1 border-t border-dashed border-line" />
                  )}
                </li>
              );
            })}
          </ol>
          <div className="my-4 h-px bg-line" />
          <div className="flex items-baseline justify-between">
            <span className="label-caps">Projected score</span>
            <span className="text-2xl font-extrabold tabular-nums text-accent-yellow">
              {xi.length ? score.total.toFixed(1) : '–'}
            </span>
          </div>
          {xi.length > 0 && <ScoreBars score={score} className="mt-4 grid gap-3" />}
          {!validation.valid && xi.length > 0 && (
            <ul className="mt-4 flex flex-col gap-1 text-xs text-accent-yellow">
              {validation.issues.map((i) => (
                <li key={i}>• {i}</li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
