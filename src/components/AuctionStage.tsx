import { Gavel, Loader2, SkipForward } from 'lucide-react';
import { useEffect } from 'react';
import { getTeam } from '../data/teams';
import { formatCr, statLine } from '../lib/format';
import type { RoomIdentity } from '../lib/identity';
import type { BidStatus } from '../server/liveAuction';
import type { LiveLot } from '../types/auction';
import type { Player } from '../types/player';
import { PLAYER_PHOTOS } from '../data/playerPhotos';
import { OverseasBadge } from './OverseasBadge';
import { PlayerPortrait } from './PlayerPortrait';
import { TeamLogo } from './TeamLogo';

const ROLE_NAMES: Record<Player['role'], string> = { WK: 'Wicketkeeper', BAT: 'Batter', AR: 'All-rounder', BOWL: 'Bowler' };

interface StageProps {
  cur: LiveLot;
  player: Player;
  me: RoomIdentity | null;
  status: BidStatus | null;
  paused: boolean;
  opensIn: number;
  leftMs: number;
  totalMs: number;
  lastResult: string | null;
  busy: string | null;
  error: string | null;
  sending: boolean;
  waitingOn: string;
  onBid: () => void;
  onPass: () => void;
}

/** Soft shapes behind the stage, tinted by the team that leads. */
function Backdrop({ color }: { color: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-40 blur-3xl transition-colors duration-700" style={{ background: color }} />
      <div className="absolute -bottom-32 right-[-10%] h-80 w-80 rounded-full bg-accent-yellow/20 blur-3xl" />
      <div className="absolute right-[18%] top-10 h-24 w-24 rotate-12 rounded-3xl border border-white/10" />
      <div className="absolute bottom-16 left-[42%] h-14 w-14 rounded-full border border-white/10" />
      <div className="stage-grid absolute inset-0 opacity-[0.07]" />
    </div>
  );
}

/** The portrait with the clock running round it. */
function CountdownRing({ progress, urgent, label, children }: { progress: number; urgent: boolean; label: string; children: React.ReactNode }) {
  const r = 47;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid h-36 w-36 shrink-0 place-items-center sm:h-44 sm:w-44">
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={urgent ? '#F87171' : '#FFBF24'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, progress)))}
          className="transition-[stroke-dashoffset] duration-200"
        />
      </svg>
      <div className="h-[84%] w-[84%] overflow-hidden rounded-full">{children}</div>
      <span
        className={`absolute -bottom-2 rounded-full border px-3 py-0.5 text-sm font-black tabular-nums shadow-lg ${urgent ? 'border-red-400/60 bg-red-500 text-white' : 'border-white/15 bg-ink text-white'}`}
      >
        {label}
      </span>
    </div>
  );
}

function SkillBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-[11px] font-bold text-muted">
      <span className="w-9">{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <span className="block h-full rounded-full bg-gradient-to-r from-accent-yellow to-accent-orange" style={{ width: `${value}%` }} />
      </span>
      <span className="w-6 text-right tabular-nums text-white">{value}</span>
    </div>
  );
}

/**
 * The player on the block: portrait in a countdown ring, the price, the leader,
 * and the bid button. On phones the bid and pass buttons dock to the bottom of
 * the screen so they are always one thumb away.
 */
export function AuctionStage(p: StageProps) {
  const { cur, player, me, status } = p;
  const leader = cur.bids[cur.bids.length - 1];
  const leadTeam = leader ? getTeam(leader.teamId) : null;
  const urgent = !p.paused && p.opensIn === 0 && p.leftMs <= 5000;
  const secs = p.opensIn > 0 ? Math.ceil(p.opensIn / 1000) : Math.ceil(p.leftMs / 1000);
  const progress = p.opensIn > 0 ? 1 : p.leftMs / p.totalMs;
  const iLead = !!me && leader?.teamId === me.teamId;
  const passed = !!me && !!cur.passed?.includes(me.teamId);
  const canBid = !!me && !!status;

  // Lift the chat button above the docked bid bar on phones.
  useEffect(() => {
    if (!canBid) return;
    document.documentElement.classList.add('has-bid-dock');
    return () => document.documentElement.classList.remove('has-bid-dock');
  }, [canBid]);

  const actions = canBid && (
    <div className="flex gap-2">
      {!iLead && (
        <button
          type="button"
          className="btn-secondary h-14 shrink-0 px-4"
          disabled={p.paused || p.opensIn > 0 || p.leftMs === 0 || p.busy !== null || passed}
          onClick={p.onPass}
          title={passed ? `Passed. Waiting for ${p.waitingOn}` : 'Pass on this player'}
        >
          {p.busy === 'pass' ? <Loader2 size={18} className="animate-spin" /> : <SkipForward size={18} />}
          <span className="hidden sm:inline">{passed ? 'Passed' : 'Pass'}</span>
        </button>
      )}
      <button type="button" className="btn-primary bid-glow h-14 flex-1 text-lg" disabled={!status!.ok || p.busy !== null} onClick={p.onBid}>
        {p.busy === 'bid' ? <Loader2 size={20} className="animate-spin" /> : <Gavel size={20} />}
        {iLead ? 'You lead' : `Bid ${formatCr(status!.amountCr)}`}
      </button>
    </div>
  );
  const hint = canBid ? (p.error ? <span className="text-red-400">{p.error}</span> : p.sending ? 'Sending your bid…' : passed ? `Passed. Waiting for ${p.waitingOn}` : status!.ok ? `Bidding as ${getTeam(me!.teamId).shortName}` : status!.reason) : null;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-surface/80" aria-live="polite">
      <Backdrop color={leadTeam?.primaryColor ?? '#6D28D9'} />

      {p.opensIn > 0 && p.lastResult && (
        <div className="relative border-b border-white/10 bg-accent-green/10 px-5 py-2.5 text-sm font-semibold text-accent-green sm:px-7">
          {p.lastResult}. Next player in {Math.ceil(p.opensIn / 1000)}s
        </div>
      )}

      <div className="relative flex flex-col items-center gap-6 p-5 pt-7 text-center sm:flex-row sm:items-center sm:gap-8 sm:p-7 sm:text-left">
        <CountdownRing progress={progress} urgent={urgent} label={p.paused ? 'Paused' : p.opensIn > 0 ? `in ${secs}s` : `${secs}s`}>
          <PlayerPortrait player={player} size={176} className="h-full w-full" />
        </CountdownRing>

        <div className="min-w-0 flex-1">
          <p className="label-caps">
            Lot {cur.lot} · {cur.set}
          </p>
          <h2 className="mt-1 text-3xl font-black leading-none tracking-tight sm:text-5xl">{player.name}</h2>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs font-semibold sm:justify-start">
            <span className="rounded-full bg-white/10 px-2.5 py-1">{ROLE_NAMES[player.role]}</span>
            <span className="rounded-full bg-white/10 px-2.5 py-1">{player.country}</span>
            {player.isOverseas && <OverseasBadge />}
            <span className="rounded-full border border-white/10 px-2.5 py-1 text-muted">Base {formatCr(cur.basePriceCr)}</span>
          </div>
          {statLine(player) && <p className="mt-2 text-xs tabular-nums text-muted">{statLine(player)}</p>}
          <div className="mx-auto mt-3 grid max-w-xs gap-1.5 sm:mx-0">
            <SkillBar label="BAT" value={player.batting} />
            <SkillBar label="BOWL" value={player.bowling} />
          </div>
          {PLAYER_PHOTOS[player.id] && (
            <p className="mt-2 truncate text-[10px] text-muted/80" title={`${PLAYER_PHOTOS[player.id].credit}, ${PLAYER_PHOTOS[player.id].license}`}>
              Photo:{' '}
              <a href={PLAYER_PHOTOS[player.id].source} target="_blank" rel="noreferrer noopener" className="underline-offset-2 hover:text-white hover:underline">
                {PLAYER_PHOTOS[player.id].credit}
              </a>{' '}
              · {PLAYER_PHOTOS[player.id].license} · Wikimedia Commons
            </p>
          )}
        </div>
      </div>

      <div className="relative mx-5 mb-5 flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-ink/60 p-4 backdrop-blur sm:mx-7">
        <div className="text-left">
          <p className="label-caps">{leader ? 'Current bid' : 'Base price'}</p>
          <p key={leader?.priceCr ?? 0} className="bid-pop mt-0.5 text-4xl font-black tabular-nums text-accent-yellow sm:text-5xl">
            {formatCr(leader?.priceCr ?? cur.basePriceCr)}
          </p>
          <p className="text-xs text-muted">{leader ? `${cur.bids.length} bid${cur.bids.length === 1 ? '' : 's'}` : 'No bids yet'}</p>
        </div>
        {leadTeam ? (
          <div className="flex items-center gap-3 text-right">
            <div>
              <p className="label-caps">{iLead ? 'You lead' : 'Leading'}</p>
              <p className="mt-0.5 text-sm font-bold">{leadTeam.shortName}</p>
            </div>
            <TeamLogo team={leadTeam} size="lg" />
          </div>
        ) : (
          <p className="text-sm font-semibold text-muted">Waiting for the first bid</p>
        )}
      </div>

      {canBid ? (
        <>
          {/* Desktop: in the card. */}
          <div className="relative mx-5 mb-5 hidden sm:mx-7 sm:block">
            {actions}
            <p className="mt-2 min-h-[20px] text-center text-sm text-muted">{hint}</p>
          </div>
          {/* Phones: docked to the bottom of the screen. */}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-ink/85 px-3 pt-2 backdrop-blur-xl sm:hidden" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)' }}>
            <p className="mb-1.5 min-h-[16px] text-center text-xs text-muted">{hint}</p>
            {actions}
          </div>
        </>
      ) : (
        <p className="relative mx-5 mb-5 rounded-xl border border-dashed border-line px-4 py-3 text-center text-sm text-muted sm:mx-7">Join a team above to bid.</p>
      )}

      {cur.bids.length > 0 && (
        <ol className="relative flex gap-2 overflow-x-auto border-t border-white/10 bg-ink/40 px-5 py-3 scrollbar-none sm:px-7">
          {[...cur.bids].reverse().slice(0, 8).map((b, i) => (
            <li
              key={`${b.teamId}-${b.priceCr}`}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${i === 0 ? 'bg-white/10 text-white' : 'text-muted'}`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: getTeam(b.teamId).primaryColor }} />
              {getTeam(b.teamId).shortName} {b.priceCr.toFixed(2)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
