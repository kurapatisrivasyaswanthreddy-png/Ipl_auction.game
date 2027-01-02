import { Bot, Gavel, Loader2, Pause, Play, Plus, RotateCcw, SkipForward, Square, Timer, Trophy, Undo2, Users, Volume2, VolumeX } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ACTIVE_PLAYERS, getPlayer, PLAYERS } from '../data/players';
import { getTeam } from '../data/teams';
import { formatCr, statLine } from '../lib/format';
import type { RoomIdentity } from '../lib/identity';
import { isPending, withPendingBid, type PendingBid } from '../lib/pendingBid';
import { rankByModel } from '../lib/mlRanking';
import { serverNow } from '../lib/serverClock';
import { audioReady, bidTick, countdownBeep, newLotSound, outbidAlert, setSoundEnabled, soldSound, soundEnabled, unlockAudio, unsoldTone, wonFanfare } from '../lib/sound';
import { auctionSounds, type AuctionSound } from '../lib/auctionSounds';
import { buildSquad, getTeamStats } from '../lib/squad';
import { bidStatus, DEFAULT_TIMER_SEC, EXTRA_TIME_SEC, lastResultText, POOL_OPTIONS, TIMER_OPTIONS } from '../server/liveAuction';
import { withAiBids } from '../server/aiBidder';
import { humanTeams, isAiOwner, isClaimable } from '../server/owners';
import { CURRENT_PLAYERS, RETAINED_COUNT, RETAINED_COST_CR, RETAINED_SEASON } from '../server/retained';
import { controlAuction, passPlayer, placeBid, playAgain, runLotTool, setBidTimer, startAuction, type AuctionControl, type LotTool } from '../services/auctionService';
import type { AuctionMode, AuctionRoom, PlayerPool } from '../types/auction';
import type { TeamId } from '../types/team';
import { LivePlayersList } from './LivePlayersList';
import { LiveStandings } from './LiveStandings';
import { OverseasBadge } from './OverseasBadge';
import { RankingsBoard } from './RankingsBoard';
import { ReactionBar } from './RoomChat';
import { ShareResult } from './ShareResult';
import { TeamLogo } from './TeamLogo';

interface LiveAuctionPanelProps {
  room: AuctionRoom;
  me: RoomIdentity | null;
  onRoomChange: (room: AuctionRoom) => void;
  /** Fetch the latest room now, instead of waiting for the next check. */
  onRefresh: () => void;
  onOpenTab: (tab: 'trades' | 'xi' | 'rankings') => void;
  onViewTeam: (teamId: string) => void;
}

const PLAY: Record<AuctionSound, () => void> = {
  newLot: newLotSound,
  bid: bidTick,
  outbid: outbidAlert,
  won: wonFanfare,
  sold: soldSound,
  unsold: unsoldTone,
};

/**
 * Alerts: a beep each second for the last 5 seconds of a lot (again after a
 * bid resets the clock), a sweep for each new player, a tick when someone else
 * bids, a warning when you're outbid, and a gavel when the hammer falls
 * (with a fanfare if the player is yours, a low note if unsold).
 */
function useAuctionSounds(room: AuctionRoom, myTeamId: TeamId | undefined) {
  const lastBeep = useRef('');
  const prevRoom = useRef<AuctionRoom | null>(null);

  // Phones only allow sound after a tap: unlock on the first one.
  useEffect(() => {
    const unlock = () => unlockAudio();
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock);
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    // The hammer sound already says a new player is next, so skip the sweep then.
    const events = auctionSounds(prevRoom.current, room, myTeamId);
    const result = events.find((e) => e === 'won' || e === 'sold' || e === 'unsold');
    if (result) PLAY[result]();
    else events.forEach((e) => PLAY[e]());
    // A server answer can briefly show fewer bids than the AI bids worked out here.
    // Keep the fuller picture, so the same bid doesn't tick twice.
    const was = prevRoom.current?.live?.current;
    const cur = room.live?.current;
    const fewer =
      (room.auctionLog?.length ?? 0) < (prevRoom.current?.auctionLog?.length ?? 0) ||
      (!!was && !!cur && was.lot === cur.lot && cur.bids.length < was.bids.length);
    if (!fewer) prevRoom.current = room;
  });

  // Runs after every render (the ticker re-renders 4x a second).
  useEffect(() => {
    const cur = room.live?.current;
    if (room.live?.state !== 'running' || !cur) return;
    const now = serverNow();
    if (now < cur.startsAt) return;
    const sec = Math.ceil((cur.endsAt - now) / 1000);
    if (sec < 1 || sec > 5) return;
    const key = `${cur.lot}-${cur.endsAt}-${sec}`;
    if (lastBeep.current === key) return;
    lastBeep.current = key;
    countdownBeep(sec);
  });
}

function SoundToggle() {
  const [on, setOn] = useState(soundEnabled);
  const [, setReady] = useState(audioReady());
  // Any press unlocks audio before the click arrives, so note what the button said when pressed.
  const wasReady = useRef(true);
  const notePress = () => {
    wasReady.current = audioReady();
  };
  return (
    <button
      type="button"
      onPointerDown={notePress}
      onKeyDown={notePress}
      onClick={() => {
        unlockAudio();
        if (on && !wasReady.current) {
          // "Tap to hear alerts": start the sound rather than switching it off.
          wasReady.current = true;
          setReady(true);
          window.setTimeout(() => countdownBeep(3), 50);
          return;
        }
        setSoundEnabled(!on);
        setOn(!on);
        setReady(true);
        if (!on) window.setTimeout(() => countdownBeep(3), 50);
      }}
      aria-pressed={on}
      title={on ? 'Turn alert sounds off' : 'Turn alert sounds on'}
      className={`flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${on ? 'border-accent-green/40 text-accent-green' : 'border-line text-muted'}`}
    >
      {on ? <Volume2 size={14} /> : <VolumeX size={14} />}
      {on ? (audioReady() ? 'Sound on' : 'Tap to hear alerts') : 'Sound off'}
    </button>
  );
}

/** Other owners who could still bid on this player. */
function waitingOn(room: AuctionRoom): string {
  const cur = room.live!.current!;
  const left = humanTeams(room).filter((p) => !cur.passed?.includes(p.teamId));
  return left.length === 1 ? left[0].ownerName : `${left.length} owners`;
}

/** Re-renders a few times a second so countdowns tick. */
function useTicker(active: boolean) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setN((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [active]);
}

export function LiveAuctionPanel({ room, me, onRoomChange, onRefresh, onOpenTab, onViewTeam }: LiveAuctionPanelProps) {
  const live = room.live;
  const isHost = !!me && (!room.hostTeamId || room.hostTeamId === me.teamId);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingBid, setPendingBid] = useState<PendingBid | null>(null);
  // Show my own bid the moment I tap; the server's answer confirms or undoes it.
  const sending = isPending(room, pendingBid);
  // AI teams' bids are worked out here too, so they show without waiting for the server.
  const view = sending ? withPendingBid(room, pendingBid) : withAiBids(room, serverNow());

  useTicker(live?.state === 'running');
  // From what's on screen, so AI teams' bids tick as they appear.
  useAuctionSounds(view, me?.teamId);

  async function run(key: string, fn: () => Promise<AuctionRoom>) {
    setBusy(key);
    setError(null);
    try {
      onRoomChange(await fn());
    } catch (e) {
      onRefresh(); // refused: something changed that this screen hasn't seen yet
      const message = e instanceof Error ? e.message : 'Something went wrong';
      setError(message);
      window.setTimeout(() => setError((shown) => (shown === message ? null : shown)), 4000);
    } finally {
      setBusy(null);
    }
  }

  async function bid(me: RoomIdentity, lot: number, playerId: string, priceCr: number) {
    setPendingBid({ lot, teamId: me.teamId, priceCr });
    await run('bid', () => placeBid(room.code, me, playerId, priceCr));
    setPendingBid(null);
  }

  if (!live) return <Lobby room={room} me={me} isHost={isHost} busy={busy} error={error} run={run} />;
  if (live.state === 'ended') return <Results room={room} me={me} isHost={isHost} busy={busy} error={error} run={run} onOpenTab={onOpenTab} onViewTeam={onViewTeam} />;

  const now = serverNow();
  const cur = view.live!.current;
  const player = cur ? getPlayer(cur.playerId) : null;
  const leader = cur?.bids[cur.bids.length - 1];
  const paused = live.state === 'paused';
  const timeRef = paused ? (live.pausedAt ?? now) : now;
  const opensIn = cur ? Math.max(0, cur.startsAt - timeRef) : 0;
  const leftMs = cur ? Math.max(0, cur.endsAt - timeRef) : 0;
  const totalMs = live.timerSec * 1000;
  const status = me ? bidStatus(view, me.teamId, now) : null;
  const mine = me ? room.participants.find((p) => p.teamId === me.teamId)! : null;
  const myStats = mine ? getTeamStats(buildSquad(mine), room.purseCr, mine.purseAdjustmentCr ?? 0) : null;
  const last = lastResultText(room);
  const urgent = !paused && opensIn === 0 && leftMs <= 5000;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-5">
        {/* Status line */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 uppercase tracking-wider ${paused ? 'bg-accent-yellow/15 text-accent-yellow' : 'bg-red-500/15 text-red-400'}`}>
            {!paused && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" aria-hidden />}
            {paused ? 'Paused' : 'Live'}
          </span>
          {cur && (
            <span className="text-muted">
              Lot {cur.lot} · {cur.set}
            </span>
          )}
          <span className="text-muted">{live.queue.length} to come</span>
          <span className="ml-auto flex items-center gap-1 text-muted">
            <Timer size={13} /> {live.timerSec}s timer
          </span>
          <SoundToggle />
        </div>

        {live.secondRound && (
          <p className="rounded-xl border border-accent-yellow/40 bg-accent-yellow/10 px-4 py-2.5 text-sm font-semibold text-accent-yellow">
            Second round: the best unsold players are back at half price.
          </p>
        )}

        {/* On the block */}
        {cur && player && (
          <section className="panel overflow-hidden" aria-live="polite">
            {opensIn > 0 && last && (
              <div className="border-b border-line bg-accent-green/10 px-5 py-2.5 text-sm font-semibold text-accent-green sm:px-6">
                {last}. Next player in {Math.ceil(opensIn / 1000)}s
              </div>
            )}
            <div className="p-5 sm:p-6">
              <p className="label-caps">On the block</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">{player.name}</h2>
                {player.isOverseas && <OverseasBadge />}
              </div>
              <p className="mt-1 text-sm text-muted">
                {player.role} · {player.country} · BAT {player.batting} · BOWL {player.bowling} · Base {formatCr(cur.basePriceCr)}
              </p>
              {statLine(player) && <p className="mt-0.5 text-xs tabular-nums text-muted">{statLine(player)}</p>}

              <div className="mt-6 flex items-end justify-between gap-4">
                <div>
                  <p className="label-caps">{leader ? 'Current bid' : 'Base price'}</p>
                  <p className="mt-1 text-4xl font-black tabular-nums text-accent-yellow sm:text-5xl">{formatCr(leader?.priceCr ?? cur.basePriceCr)}</p>
                  <p className="mt-1 text-xs text-muted">{leader ? `${cur.bids.length} bid${cur.bids.length === 1 ? '' : 's'}` : 'No bids yet'}</p>
                </div>
                {leader && (
                  <div className="flex items-center gap-3 text-right">
                    <div>
                      <p className="label-caps">Leading</p>
                      <p className="mt-1 text-sm font-bold">{getTeam(leader.teamId).shortName}</p>
                    </div>
                    <TeamLogo team={getTeam(leader.teamId)} size="lg" />
                  </div>
                )}
              </div>

              {/* Countdown */}
              <div className="mt-5">
                <div className="flex items-baseline justify-between text-xs font-semibold">
                  <span className="text-muted">{paused ? 'Clock stopped' : opensIn > 0 ? 'Bidding opens soon' : 'Time left'}</span>
                  <span className={`text-lg font-black tabular-nums ${urgent ? 'text-red-400' : 'text-white'}`}>
                    {opensIn > 0 ? `${Math.ceil(opensIn / 1000)}s` : `${Math.ceil(leftMs / 1000)}s`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className={`h-full rounded-full transition-[width] duration-200 ${urgent ? 'bg-red-400' : 'bg-accent-yellow'}`}
                    style={{ width: `${opensIn > 0 ? 100 : Math.min(100, (leftMs / totalMs) * 100)}%` }}
                  />
                </div>
              </div>

              {/* Bid */}
              <div className="mt-5">
                {me && status ? (
                  <>
                    <button
                      type="button"
                      className="btn-primary h-14 w-full text-lg"
                      disabled={!status.ok || busy !== null}
                      onClick={() => bid(me, cur.lot, cur.playerId, status.amountCr)}
                    >
                      {busy === 'bid' ? <Loader2 size={20} className="animate-spin" /> : <Gavel size={20} />}
                      Bid {formatCr(status.amountCr)}
                    </button>
                    {leader?.teamId !== me.teamId && (
                      <button
                        type="button"
                        className="btn-secondary mt-2 h-11 w-full"
                        disabled={paused || opensIn > 0 || leftMs === 0 || busy !== null || cur.passed?.includes(me.teamId)}
                        onClick={() => run('pass', () => passPlayer(room.code, me, cur.playerId))}
                      >
                        {busy === 'pass' ? <Loader2 size={16} className="animate-spin" /> : <SkipForward size={16} />}
                        {cur.passed?.includes(me.teamId) ? `Passed. Waiting for ${waitingOn(room)}` : 'Pass on this player'}
                      </button>
                    )}
                    <p className="mt-2 min-h-[20px] text-center text-sm text-muted">
                      {error ? <span className="text-red-400">{error}</span> : sending ? 'Sending your bid…' : status.ok ? `Bidding as ${getTeam(me.teamId).shortName}` : status.reason}
                    </p>
                  </>
                ) : (
                  <p className="rounded-xl border border-dashed border-line px-4 py-3 text-center text-sm text-muted">Join a team above to bid.</p>
                )}
              </div>
            </div>

            {cur.bids.length > 0 && (
              <ol className="flex flex-wrap gap-2 border-t border-line bg-ink/40 px-5 py-3 sm:px-6">
                {[...cur.bids].reverse().slice(0, 6).map((b, i) => (
                  <li key={`${b.teamId}-${b.priceCr}`} className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold tabular-nums ${i === 0 ? 'bg-card text-white' : 'text-muted'}`}>
                    <span className="h-2 w-2 rounded-full" style={{ background: getTeam(b.teamId).primaryColor }} />
                    {getTeam(b.teamId).shortName} {b.priceCr.toFixed(2)}
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        {me && <ReactionBar room={room} me={me} onRoomChange={onRoomChange} />}

        {/* Host controls */}
        {isHost && (
          <HostControls room={room} view={view} paused={paused} open={!paused && opensIn === 0 && leftMs > 0} busy={busy} run={run} me={me!} />
        )}

        <LivePlayersList room={room} />
      </div>

      <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-20">
        {myStats && me && (
          <div className="panel p-4">
            <p className="label-caps">Your team · {getTeam(me.teamId).shortName}</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-accent-green">{formatCr(myStats.remainingPurseCr)}</p>
            <p className="text-xs text-muted">
              {myStats.totalPlayers}/{room.maxSquadSize} players{live.retainedCount ? ` (${live.retainedCount} retained)` : ''} · {myStats.overseasPlayers}/{room.maxOverseas} overseas
            </p>
          </div>
        )}
        <LiveStandings room={room} myTeamId={me?.teamId} />
        <PurseBoard room={room} leaderTeamId={leader?.teamId} />
      </aside>
    </div>
  );
}

function HostControls({
  room,
  view,
  me,
  paused,
  open,
  busy,
  run,
}: {
  room: AuctionRoom;
  /** The room with the AI bids this screen already shows. */
  view: AuctionRoom;
  me: RoomIdentity;
  paused: boolean;
  /** Bidding is open on a player right now. */
  open: boolean;
  busy: string | null;
  run: (key: string, fn: () => Promise<AuctionRoom>) => void;
}) {
  const [confirmStop, setConfirmStop] = useState(false);
  const [confirmUndo, setConfirmUndo] = useState<string | null>(null);
  const act = (a: AuctionControl) => run(a, () => controlAuction(room.code, me, a));
  const tool = (t: LotTool, playerId: string) => run(t, () => runLotTool(room.code, me, t, playerId));
  const cur = view.live?.current;
  const leader = cur?.bids[cur.bids.length - 1];
  const last = room.auctionLog?.[room.auctionLog.length - 1];
  const comingBack = !!last && (room.live?.current?.playerId === last.playerId || !!room.live?.queue.some((q) => q.playerId === last.playerId));
  const lastName = last ? getPlayer(last.playerId)?.name : '';
  return (
    <section className="panel flex flex-col gap-3 p-4" aria-label="Host controls">
      <p className="label-caps">Host controls</p>
      <div className="flex flex-wrap items-center gap-2">
        {paused ? (
          <button type="button" className="btn-primary" disabled={busy !== null} onClick={() => act('resumeAuction')}>
            <Play size={16} /> Resume
          </button>
        ) : (
          <button type="button" className="btn-secondary" disabled={busy !== null} onClick={() => act('pauseAuction')}>
            <Pause size={16} /> Pause
          </button>
        )}
        {confirmStop ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">End the auction for everyone?</span>
            <button type="button" className="btn bg-red-500 text-white hover:bg-red-400" disabled={busy !== null} onClick={() => act('stopAuction')}>
              {busy === 'stopAuction' ? <Loader2 size={16} className="animate-spin" /> : <Square size={16} />} Stop now
            </button>
            <button type="button" className="btn-ghost" onClick={() => setConfirmStop(false)}>
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" className="btn-secondary text-red-300" onClick={() => setConfirmStop(true)}>
            <Square size={16} /> Stop auction
          </button>
        )}
      </div>
      {cur && (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button type="button" className="btn-secondary px-3" disabled={!open || busy !== null || leader?.teamId === me.teamId} onClick={() => tool('closeLot', cur.playerId)}>
            {leader ? <Gavel size={16} /> : <SkipForward size={16} />}
            {leader ? (leader.teamId === me.teamId ? 'Sell now' : `Sell to ${getTeam(leader.teamId).shortName} now`) : 'Skip player'}
          </button>
          <button type="button" className="btn-secondary px-3" disabled={!open || busy !== null} onClick={() => tool('addTime', cur.playerId)}>
            <Plus size={16} /> {EXTRA_TIME_SEC} seconds
          </button>
        </div>
      )}
      {last && !comingBack && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {confirmUndo === last.playerId ? (
            <>
              <span className="text-muted">
                {last.soldTo ? `Take ${lastName} back from ${getTeam(last.soldTo).shortName} and sell him again?` : `Bring ${lastName} back now?`}
              </span>
              <button
                type="button"
                className="btn-primary"
                disabled={busy !== null}
                onClick={() => {
                  setConfirmUndo(null);
                  tool('undoLast', last.playerId);
                }}
              >
                Yes, undo
              </button>
              <button type="button" className="btn-ghost" onClick={() => setConfirmUndo(null)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="btn-secondary max-w-full px-3" disabled={busy !== null} onClick={() => setConfirmUndo(last.playerId)}>
              <Undo2 size={16} className="shrink-0" /> <span className="truncate">{last.soldTo ? `Undo sale: ${lastName}` : `Bring back: ${lastName}`}</span>
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-xs text-muted">
          <Timer size={14} /> Bid timer
        </span>
        {TIMER_OPTIONS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={room.live?.timerSec === s}
            disabled={busy !== null}
            onClick={() => run('timer', () => setBidTimer(room.code, me, s))}
            className={`min-h-[34px] rounded-lg border px-3 text-xs font-bold ${room.live?.timerSec === s ? 'border-accent-yellow bg-card text-white' : 'border-line text-muted hover:text-white'}`}
          >
            {s}s
          </button>
        ))}
      </div>
    </section>
  );
}

const PurseBoard = memo(function PurseBoard({ room, leaderTeamId }: { room: AuctionRoom; leaderTeamId?: string }) {
  return (
    <div className="panel p-4">
      <div className="flex items-baseline justify-between">
        <h3 className="font-bold">Purse board</h3>
        <span className="text-xs text-muted">Players · Left</span>
      </div>
      <ul className="mt-3 flex flex-col gap-1">
        {room.participants.map((p) => {
          const t = getTeam(p.teamId);
          const stats = getTeamStats(buildSquad(p), room.purseCr, p.purseAdjustmentCr ?? 0);
          const open = !p.ownerName;
          return (
            <li key={p.teamId} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm ${leaderTeamId === p.teamId ? 'bg-card' : ''} ${open ? 'opacity-50' : ''}`}>
              <TeamLogo team={t} size="sm" className="!h-7 !w-7 text-[9px]" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t.shortName}</span>
                <span className="flex items-center gap-1 text-[11px] text-muted">
                  {isAiOwner(p.ownerName) && <Bot size={11} className="shrink-0" aria-hidden />}
                  <span className="truncate">{open ? 'Not playing' : p.ownerName}</span>
                </span>
              </span>
              <span className="w-10 text-right text-xs tabular-nums text-muted">{stats.totalPlayers}</span>
              <span className="w-20 text-right font-bold tabular-nums text-accent-green">{formatCr(stats.remainingPurseCr)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
});

function Lobby({
  room,
  me,
  isHost,
  busy,
  error,
  run,
}: {
  room: AuctionRoom;
  me: RoomIdentity | null;
  isHost: boolean;
  busy: string | null;
  error: string | null;
  run: (key: string, fn: () => Promise<AuctionRoom>) => void;
}) {
  const [timerSec, setTimerSec] = useState<number>(DEFAULT_TIMER_SEC);
  const [poolSize, setPoolSize] = useState<number>(POOL_OPTIONS[0].size);
  const [mode, setMode] = useState<AuctionMode>('mega');
  const [players, setPlayers] = useState<PlayerPool>('all');
  const [secondRound, setSecondRound] = useState(true);
  const [aiChoice, setAiChoice] = useState<number | null>(null);
  const joined = room.participants.filter((p) => !isClaimable(p.ownerName));
  const host = room.participants.find((p) => p.teamId === room.hostTeamId);
  const free = room.participants.length - joined.length;
  // Until the host chooses, fill up to six teams: enough rivals, and enough players for everyone.
  const aiTeams = Math.min(free, aiChoice ?? Math.max(0, 6 - joined.length));
  const aiOptions = [...new Set([0, 3, 5, free].filter((n) => n <= free))].sort((a, b) => a - b);
  if (!aiOptions.includes(aiTeams)) aiOptions.push(aiTeams);
  aiOptions.sort((a, b) => a - b);
  // A mini auction uses only the latest season's players, minus those the teams kept.
  const available = mode === 'mini' ? CURRENT_PLAYERS.length - RETAINED_COUNT * (joined.length + aiTeams) : players === 'current' ? ACTIVE_PLAYERS.length : PLAYERS.length;
  const pools = POOL_OPTIONS.filter((o) => o.id !== 'standard' || o.size < available).map((o) =>
    o.id === 'full' ? { ...o, hint: mode === 'mini' ? `All ${available} IPL ${RETAINED_SEASON} players left` : `All ${available} players` } : o,
  );
  const poolPicked = pools.find((o) => o.size === poolSize) ?? pools[pools.length - 1];
  const longGame = poolPicked.id === 'full' && available > 400;
  const perTeam = Math.floor(Math.min(available, poolPicked.size) / Math.max(1, joined.length + aiTeams)) + (mode === 'mini' ? RETAINED_COUNT : 0);
  const choice = (on: boolean) => `rounded-xl border px-3 py-2.5 text-left ${on ? 'border-accent-yellow bg-card' : 'border-line hover:bg-card'}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="panel p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Gavel size={20} className="text-accent-yellow" />
          <h2 className="text-xl font-extrabold tracking-tight">Auction lobby</h2>
        </div>
        <p className="mt-1 text-sm text-muted">
          {joined.length} of {room.participants.length} teams have an owner. The host can add AI teams that bid against you.
        </p>

        {isHost ? (
          <div className="mt-6 flex flex-col gap-5">
            <fieldset>
              <legend className="label-caps">Auction type</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <button type="button" aria-pressed={mode === 'mega'} onClick={() => setMode('mega')} className={choice(mode === 'mega')}>
                  <span className="block text-sm font-bold">Mega auction</span>
                  <span className="block text-xs text-muted">Every team starts empty with {room.purseCr} Cr</span>
                </button>
                <button type="button" aria-pressed={mode === 'mini'} onClick={() => setMode('mini')} className={choice(mode === 'mini')}>
                  <span className="block text-sm font-bold">Mini auction</span>
                  <span className="block text-xs text-muted">
                    Teams keep {RETAINED_COUNT} players and bid with {room.purseCr - RETAINED_COST_CR} Cr
                  </span>
                </button>
              </div>
              {mode === 'mini' && (
                <p className="mt-2 text-xs text-muted">
                  Each team keeps {RETAINED_COUNT} of its strongest IPL {RETAINED_SEASON} players, picked by our ratings. This is not the official retention list.
                </p>
              )}
            </fieldset>
            <fieldset>
              <legend className="label-caps">AI teams</legend>
              <p className="mt-1 text-xs text-muted">They bid against you. A friend can take one over at any time.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {aiOptions.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={aiTeams === n}
                    onClick={() => setAiChoice(n)}
                    className={`min-h-[44px] min-w-[56px] rounded-xl border px-3 text-sm font-bold ${aiTeams === n ? 'border-accent-yellow bg-card text-white' : 'border-line text-muted hover:text-white'}`}
                  >
                    {n === 0 ? 'None' : n === free ? `All ${n}` : n}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="label-caps">Bid timer</legend>
              <p className="mt-1 text-xs text-muted">Seconds on the clock. Every bid resets it.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {TIMER_OPTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={timerSec === s}
                    onClick={() => setTimerSec(s)}
                    className={`min-h-[44px] min-w-[56px] rounded-xl border px-3 text-sm font-bold ${timerSec === s ? 'border-accent-yellow bg-card text-white' : 'border-line text-muted hover:text-white'}`}
                  >
                    {s}s
                  </button>
                ))}
              </div>
            </fieldset>
            {mode === 'mega' && (
              <fieldset>
                <legend className="label-caps">Players</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <button type="button" aria-pressed={players === 'all'} onClick={() => setPlayers('all')} className={choice(players === 'all')}>
                    <span className="block text-sm font-bold">All-time · {PLAYERS.length}</span>
                    <span className="block text-xs text-muted">Everyone since 2008, past stars included</span>
                  </button>
                  <button type="button" aria-pressed={players === 'current'} onClick={() => setPlayers('current')} className={choice(players === 'current')}>
                    <span className="block text-sm font-bold">Current · {ACTIVE_PLAYERS.length}</span>
                    <span className="block text-xs text-muted">Only the last three IPL seasons</span>
                  </button>
                </div>
              </fieldset>
            )}
            <fieldset>
              <legend className="label-caps">How many go under the hammer</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {pools.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={poolPicked.id === o.id}
                    onClick={() => setPoolSize(o.size)}
                    className={`rounded-xl border px-3 py-2.5 text-left ${poolPicked.id === o.id ? 'border-accent-yellow bg-card' : 'border-line hover:bg-card'}`}
                  >
                    <span className="block text-sm font-bold">{o.label}</span>
                    <span className="block text-xs text-muted">{o.hint}</span>
                  </button>
                ))}
              </div>
              {longGame && <p className="mt-2 text-xs text-accent-yellow">All {available} players take hours. You can stop at any time, and the best players come first in each set.</p>}
              {perTeam < 12 && (
                <p className="mt-2 text-xs text-accent-yellow">
                  That's only about {perTeam} players per team, and a playing XI needs 11. Pick a bigger pool{aiTeams > 0 ? ' or fewer AI teams' : ''}.
                </p>
              )}
            </fieldset>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#FFBF24]" checked={secondRound} onChange={(e) => setSecondRound(e.target.checked)} />
              <span>
                <span className="block text-sm font-bold">Second round for unsold players</span>
                <span className="block text-xs text-muted">The best unsold players come back once at the end, at half price.</span>
              </span>
            </label>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <button
              type="button"
              className="btn-primary h-14 text-lg"
              disabled={busy !== null}
              onClick={() => run('start', () => startAuction(room.code, me!, { timerSec, poolSize: poolPicked.size, mode, players, aiTeams, secondRound }))}
            >
              {busy === 'start' ? <Loader2 size={20} className="animate-spin" /> : <Play size={20} />} Start auction
            </button>
            <p className="text-xs text-muted">{mode === 'mini' ? 'Starting resets every squad to its retained players.' : 'Starting empties every squad: the auction builds the teams.'} You can pause, change the timer or stop at any time.</p>
          </div>
        ) : (
          <p className="mt-6 flex items-center gap-2 rounded-xl border border-dashed border-line px-4 py-4 text-sm text-muted">
            <Loader2 size={16} className="animate-spin" />
            Waiting for {host?.ownerName || 'the host'} to start the auction.
          </p>
        )}
      </section>

      <aside className="panel self-start p-4">
        <p className="label-caps flex items-center gap-1.5">
          <Users size={14} /> Owners
        </p>
        <ul className="mt-3 flex flex-col gap-1.5">
          {room.participants.map((p) => {
            const t = getTeam(p.teamId);
            const open = isClaimable(p.ownerName);
            return (
              <li key={p.teamId} className={`flex items-center gap-2.5 text-sm ${open ? 'opacity-50' : ''}`}>
                <TeamLogo team={t} size="sm" className="!h-7 !w-7 text-[9px]" />
                <span className="font-semibold">{t.shortName}</span>
                <span className="ml-auto truncate text-xs text-muted">
                  {open ? 'Open' : p.ownerName}
                  {p.teamId === room.hostTeamId && ' · host'}
                  {me?.teamId === p.teamId && ' · you'}
                </span>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}

function Results({
  room,
  me,
  isHost,
  busy,
  error,
  run,
  onOpenTab,
  onViewTeam,
}: {
  room: AuctionRoom;
  me: RoomIdentity | null;
  isHost: boolean;
  busy: string | null;
  error: string | null;
  run: (key: string, fn: () => Promise<AuctionRoom>) => void;
  onOpenTab: LiveAuctionPanelProps['onOpenTab'];
  onViewTeam: (id: string) => void;
}) {
  const [confirmAgain, setConfirmAgain] = useState(false);
  const ranked = useMemo(() => rankByModel(room).filter((r) => r.rank !== null), [room]);
  const log = room.auctionLog ?? [];
  const sold = log.filter((l) => l.soldTo);
  const spend = sold.reduce((s, l) => s + (l.priceCr ?? 0), 0);
  const top = [...sold].sort((a, b) => (b.priceCr ?? 0) - (a.priceCr ?? 0))[0];
  const medal = ['text-accent-yellow', 'text-[#C9CED6]', 'text-[#D08B52]'];

  return (
    <div className="flex flex-col gap-6">
      <section className="panel p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Trophy size={22} className="text-accent-yellow" />
          <h2 className="text-2xl font-extrabold tracking-tight">Auction complete</h2>
        </div>
        <p className="mt-1 text-sm text-muted">
          {sold.length} {sold.length === 1 ? 'player' : 'players'} sold for {formatCr(spend)}
          {top && (
            <>
              {' '}
              · Top buy: <span className="font-semibold text-white">{getPlayer(top.playerId)?.name}</span> to {getTeam(top.soldTo!).shortName} for{' '}
              <span className="font-semibold text-accent-green">{formatCr(top.priceCr!)}</span>
            </>
          )}
        </p>

        {ranked.length > 0 ? (
          <ol className="mt-6 grid gap-3 sm:grid-cols-3">
            {ranked.slice(0, 3).map((r, i) => (
              <li key={r.team.id} className="flex items-center gap-3 rounded-xl bg-card p-3">
                <span className={`w-8 text-2xl font-black ${medal[i]}`}>#{r.rank}</span>
                <TeamLogo team={r.team} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{r.team.shortName}</span>
                  <span className="block truncate text-xs text-muted">{r.participant.ownerName}</span>
                  {!r.valid && <span className="block text-xs font-semibold text-red-400">No legal XI</span>}
                </span>
                <span className={`text-xl font-extrabold tabular-nums ${r.valid ? 'text-accent-yellow' : 'text-muted'}`}>{r.total.toFixed(1)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-sm text-muted">No team bought 11 players, so there is no best-XI ranking yet. Trade players or run a longer auction.</p>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <ShareResult room={room} myTeamId={me?.teamId} />
          <button type="button" className="btn-secondary" onClick={() => onOpenTab('trades')}>
            Trade players
          </button>
          <button type="button" className="btn-secondary" onClick={() => onOpenTab('xi')}>
            Pick your XI
          </button>
        </div>
        {isHost && me && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm">
            {confirmAgain ? (
              <>
                <span className="text-muted">This deletes these teams and the ranking for everyone. Save the result picture first.</span>
                <button type="button" className="btn-primary" disabled={busy !== null} onClick={() => run('again', () => playAgain(room.code, me))}>
                  {busy === 'again' && <Loader2 size={16} className="animate-spin" />} Yes, play again
                </button>
                <button type="button" className="btn-ghost" onClick={() => setConfirmAgain(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="btn-secondary" onClick={() => setConfirmAgain(true)}>
                <RotateCcw size={16} /> Play again with the same people
              </button>
            )}
            {error && <p className="w-full text-red-400">{error}</p>}
          </div>
        )}
      </section>

      <div>
        <h3 className="mb-3 text-lg font-bold">Final rankings</h3>
        <RankingsBoard room={room} onViewTeam={onViewTeam as never} />
      </div>
    </div>
  );
}
