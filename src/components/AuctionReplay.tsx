import { FastForward, Gavel, Pause, Play, SkipForward, Trophy, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getPlayer } from '../data/players';
import { getTeam } from '../data/teams';
import { formatCr, statLine } from '../lib/format';
import type { AuctionLot, AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';
import { OverseasBadge } from './OverseasBadge';
import { TeamLogo } from './TeamLogo';

interface Frame {
  lotIdx: number;
  bidsShown: number;
  result: boolean;
}

/** Long bidding wars are shown from their last N bids. */
const MAX_VISIBLE_BIDS = 12;
const RESULT_HOLD_FRAMES = 4;
const BASE_FRAME_MS = 320;
const SPEEDS = [1, 4, 16];

function buildFrames(lots: AuctionLot[]): Frame[] {
  const frames: Frame[] = [];
  lots.forEach((lot, lotIdx) => {
    frames.push({ lotIdx, bidsShown: 0, result: false });
    const n = lot.bids.length;
    for (let k = Math.max(1, n - MAX_VISIBLE_BIDS + 1); k <= n; k++) frames.push({ lotIdx, bidsShown: k, result: false });
    for (let h = 0; h < RESULT_HOLD_FRAMES; h++) frames.push({ lotIdx, bidsShown: n, result: true });
  });
  return frames;
}

type Ledger = Record<TeamId, { spent: number; count: number; overseas: number }>;

/** ledgers[i] = each team's position before lot i (ledgers[lots.length] = final). */
function buildLedgers(room: AuctionRoom, lots: AuctionLot[]): Ledger[] {
  let current = Object.fromEntries(room.participants.map((p) => [p.teamId, { spent: 0, count: 0, overseas: 0 }])) as Ledger;
  const out: Ledger[] = [current];
  for (const lot of lots) {
    if (lot.soldTo && lot.priceCr !== undefined) {
      const prev = current[lot.soldTo];
      current = {
        ...current,
        [lot.soldTo]: {
          spent: prev.spent + lot.priceCr,
          count: prev.count + 1,
          overseas: prev.overseas + (getPlayer(lot.playerId)?.isOverseas ? 1 : 0),
        },
      };
    }
    out.push(current);
  }
  return out;
}

interface AuctionReplayProps {
  room: AuctionRoom;
  onOpenTab: (tab: 'squad' | 'rankings') => void;
}

export function AuctionReplay({ room, onOpenTab }: AuctionReplayProps) {
  const lots = room.auctionLog ?? [];
  const frames = useMemo(() => buildFrames(lots), [lots]);
  const ledgers = useMemo(() => buildLedgers(room, lots), [room, lots]);

  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(4);
  const [filter, setFilter] = useState<'all' | 'sold' | 'unsold'>('all');

  const last = frames.length - 1;
  const done = step >= last;

  useEffect(() => {
    if (!playing || done) return;
    const id = window.setInterval(() => setStep((s) => Math.min(s + 1, last)), BASE_FRAME_MS / speed);
    return () => window.clearInterval(id);
  }, [playing, done, speed, last]);

  if (!lots.length) return null;

  const frame = frames[Math.min(step, last)];
  const lot = lots[frame.lotIdx];
  const player = getPlayer(lot.playerId)!;
  const visibleBids = lot.bids.slice(0, frame.bidsShown);
  const leading = visibleBids[visibleBids.length - 1];
  const completedLots = frame.result || done ? frame.lotIdx + 1 : frame.lotIdx;
  const ledger = ledgers[completedLots];

  const nextLot = () => {
    const idx = frames.findIndex((f) => f.lotIdx === frame.lotIdx + 1);
    setStep(idx === -1 ? last : idx);
  };

  const sold = lots.filter((l) => l.soldTo);
  const totalSpend = sold.reduce((s, l) => s + (l.priceCr ?? 0), 0);
  const record = [...sold].sort((a, b) => (b.priceCr ?? 0) - (a.priceCr ?? 0))[0];

  const finished = lots.slice(0, completedLots).reverse();
  const shown = finished.filter((l) => (filter === 'all' ? true : filter === 'sold' ? !!l.soldTo : !l.soldTo));

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
      <div className="flex min-w-0 flex-col gap-6">
        {/* Progress */}
        <div>
          <div className="flex items-baseline justify-between text-xs font-semibold text-muted">
            <span>{done ? 'Auction complete' : `Lot ${lot.lot} of ${lots.length} · ${lot.set}`}</span>
            <span className="tabular-nums">{Math.round((step / last) * 100)}%</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-accent-yellow transition-[width] duration-200" style={{ width: `${(step / last) * 100}%` }} />
          </div>
        </div>

        {done ? (
          <section className="panel p-5 sm:p-7">
            <div className="flex items-center gap-3">
              <Gavel className="text-accent-yellow" size={24} />
              <h2 className="text-2xl font-extrabold tracking-tight">Hammer down. Auction complete.</h2>
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Lots" value={String(lots.length)} />
              <Stat label="Sold" value={String(sold.length)} className="text-accent-green" />
              <Stat label="Unsold" value={String(lots.length - sold.length)} className="text-muted" />
              <Stat label="Total spend" value={formatCr(totalSpend)} className="text-accent-yellow" />
            </dl>
            {record && (
              <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-muted">
                Record buy:
                <span className="font-semibold text-white">{getPlayer(record.playerId)?.name}</span>
                to <TeamLogo team={getTeam(record.soldTo!)} size="sm" />
                <span className="font-bold text-accent-green">{formatCr(record.priceCr!)}</span>
              </div>
            )}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="btn-primary h-12" onClick={() => onOpenTab('rankings')}>
                <Trophy size={18} /> See best XI rankings
              </button>
              <button type="button" className="btn-secondary h-12" onClick={() => onOpenTab('squad')}>
                <Users size={18} /> View squads
              </button>
              <button type="button" className="btn-ghost h-12" onClick={() => { setStep(0); setPlaying(true); }}>
                <Play size={16} /> Replay
              </button>
            </div>
          </section>
        ) : (
          <section className="panel overflow-hidden" aria-live="polite">
            <div className="p-5 sm:p-7">
              <p className="label-caps">On the block</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">{player.name}</h2>
                {player.isOverseas && <OverseasBadge />}
              </div>
              <p className="mt-1 text-sm text-muted">
                {player.role} · {player.country} · BAT {player.batting} · BOWL {player.bowling} · Base {formatCr(lot.basePriceCr)}
              </p>
              {player.stats && (
                <p className="mt-1 text-xs tabular-nums text-muted">
                  IPL career: {player.stats.career.m} matches · {player.stats.career.runs} runs @ SR {player.stats.career.sr}
                  {player.stats.career.wkts > 0 && <> · {player.stats.career.wkts} wkts @ {player.stats.career.econ.toFixed(2)} econ</>}
                  <span className="text-white/70"> · {statLine(player)}</span>
                </p>
              )}

              <div className="mt-6 flex items-end justify-between gap-4">
                <div>
                  <p className="label-caps">{frame.result ? (lot.soldTo ? 'Sold for' : 'Result') : 'Current bid'}</p>
                  <p className={`mt-1 text-4xl font-black tabular-nums sm:text-5xl ${frame.result && !lot.soldTo ? 'text-muted' : 'text-accent-yellow'}`}>
                    {frame.result && !lot.soldTo ? 'UNSOLD' : leading ? formatCr(leading.priceCr) : formatCr(lot.basePriceCr)}
                  </p>
                </div>
                {leading && (
                  <div className="flex items-center gap-3 text-right">
                    <div>
                      <p className="label-caps">{frame.result ? 'Sold to' : 'Leading'}</p>
                      <p className="mt-1 text-sm font-bold">{getTeam(leading.teamId).shortName}</p>
                    </div>
                    <TeamLogo team={getTeam(leading.teamId)} size="lg" className={frame.result ? 'ring-2 ring-accent-green' : ''} />
                  </div>
                )}
              </div>
            </div>
            <div className="border-t border-line bg-ink/40 px-5 py-3 sm:px-7">
              {visibleBids.length ? (
                <ol className="flex flex-wrap gap-2">
                  {[...visibleBids].reverse().slice(0, 6).map((b, i) => (
                    <li
                      key={`${b.teamId}-${b.priceCr}`}
                      className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold tabular-nums ${i === 0 ? 'bg-card text-white' : 'text-muted'}`}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: getTeam(b.teamId).primaryColor }} />
                      {getTeam(b.teamId).shortName} {b.priceCr.toFixed(2)}
                    </li>
                  ))}
                  {lot.bids.length > 6 && <li className="px-1 py-1 text-xs text-muted">{lot.bids.length} bids in total</li>}
                </ol>
              ) : (
                <p className="text-xs text-muted">{frame.result ? 'No bids. Player goes unsold.' : 'Waiting for an opening bid…'}</p>
              )}
            </div>
          </section>
        )}

        {/* Controls */}
        {!done && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-primary w-28" onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause size={16} /> : <Play size={16} />} {playing ? 'Pause' : 'Play'}
            </button>
            <button type="button" className="btn-secondary" onClick={nextLot}>
              <SkipForward size={16} /> Next lot
            </button>
            <div className="flex rounded-xl border border-line p-1" role="group" aria-label="Playback speed">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={speed === s}
                  onClick={() => setSpeed(s)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-bold ${speed === s ? 'bg-card text-white' : 'text-muted hover:text-white'}`}
                >
                  {s}×
                </button>
              ))}
            </div>
            <button type="button" className="btn-ghost ml-auto" onClick={() => setStep(last)}>
              <FastForward size={16} /> Skip to results
            </button>
          </div>
        )}

        {/* Results log */}
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold">Results</h3>
            <div className="flex rounded-xl border border-line p-1 text-xs font-bold">
              {(['all', 'sold', 'unsold'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={`min-h-[32px] rounded-lg px-3 capitalize ${filter === f ? 'bg-card text-white' : 'text-muted hover:text-white'}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-3 mt-2.5 h-px bg-line" />
          {shown.length ? (
            <ul className="flex max-h-[480px] flex-col gap-1.5 overflow-y-auto pr-1">
              {shown.map((l) => {
                const p = getPlayer(l.playerId)!;
                return (
                  <li key={l.lot} className="flex min-h-[44px] items-center gap-3 rounded-xl bg-card px-3 py-2 text-sm">
                    <span className="w-8 shrink-0 font-mono text-xs text-muted">#{l.lot}</span>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="truncate font-semibold">{p.name}</span>
                      {p.isOverseas && <OverseasBadge />}
                      <span className="hidden text-xs text-muted sm:inline">{p.role}</span>
                    </span>
                    {l.soldTo ? (
                      <>
                        <TeamLogo team={getTeam(l.soldTo)} size="sm" className="!h-6 !w-6 !rounded-md text-[8px]" />
                        <span className="w-20 text-right font-bold tabular-nums text-accent-green">{formatCr(l.priceCr!)}</span>
                      </>
                    ) : (
                      <span className="w-[110px] text-right text-xs font-semibold uppercase tracking-wide text-muted">Unsold</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-4 py-4 text-sm text-muted">No lots to show yet.</p>
          )}
        </section>
      </div>

      {/* Purse board */}
      <aside className="panel self-start p-4 lg:sticky lg:top-20">
        <div className="flex items-baseline justify-between">
          <h3 className="font-bold">Purse board</h3>
          <span className="text-xs text-muted">Players · Left</span>
        </div>
        <ul className="mt-3 flex flex-col gap-1">
          {room.participants.map((p) => {
            const t = getTeam(p.teamId);
            const entry = ledger[p.teamId];
            const left = room.purseCr - entry.spent;
            const isLeading = !done && !frame.result && leading?.teamId === p.teamId;
            return (
              <li key={p.teamId} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm ${isLeading ? 'bg-card' : ''}`}>
                <TeamLogo team={t} size="sm" className="!h-7 !w-7 text-[9px]" />
                <span className="flex-1 font-semibold">{t.shortName}</span>
                <span className="w-12 text-right text-xs tabular-nums text-muted">
                  {entry.count}
                  <span className="text-accent-purple"> · {entry.overseas}</span>
                </span>
                <span className="w-20 text-right font-bold tabular-nums text-accent-green">{formatCr(left)}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[11px] text-muted">
          <span className="text-accent-purple">Purple</span> = overseas players
        </p>
      </aside>
    </div>
  );
}

function Stat({ label, value, className = 'text-white' }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <dt className="label-caps">{label}</dt>
      <dd className={`mt-1 text-2xl font-extrabold tabular-nums ${className}`}>{value}</dd>
    </div>
  );
}
