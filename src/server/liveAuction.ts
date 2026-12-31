/**
 * Live, timer-based auction rules. The server is the referee: it keeps the
 * clock (as timestamps), accepts bids, and closes each lot when time runs out.
 * Nothing runs in the background: any request after a deadline "settles" the
 * room first, so the result is the same whoever asks.
 *
 * All functions mutate the room passed in; callers pass a copy.
 */
import { getPlayer, PLAYERS } from '../data/players';
import { getTeam } from '../data/teams';
import { basePrice, bidIncrement, buildLotOrder, impact } from '../lib/auctionSim';
import { formatCr } from '../lib/format';
import { buildSquad, getTeamStats } from '../lib/squad';
import type { AuctionRoom, LiveAuction } from '../types/auction';
import type { TeamId } from '../types/team';

export const TIMER_OPTIONS = [5, 10, 15, 20, 30] as const;
export const DEFAULT_TIMER_SEC = 15;
export const POOL_OPTIONS = [
  { id: 'quick', label: 'Quick', size: 80, hint: 'Top 80 players' },
  { id: 'standard', label: 'Standard', size: 160, hint: 'Top 160 players' },
  { id: 'full', label: 'Full', size: PLAYERS.length, hint: `All ${PLAYERS.length} players` },
] as const;
/** Pause between a hammer and the next player, so everyone sees the result. */
export const INTERLUDE_MS = 3000;

export class LiveRuleError extends Error {}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- start / stop / pause ----------

export function startLive(room: AuctionRoom, settings: { timerSec: number; poolSize: number }, now: number): void {
  if (room.live) throw new LiveRuleError('The auction has already started');
  const timerSec = Number(settings.timerSec);
  if (!TIMER_OPTIONS.includes(timerSec as (typeof TIMER_OPTIONS)[number])) throw new LiveRuleError('Pick a bid timer');
  const poolSize = Math.max(20, Math.min(PLAYERS.length, Math.round(Number(settings.poolSize) || 0)));

  // Squads start empty: the live auction is how teams are built.
  for (const p of room.participants) {
    p.purchases = [];
    delete p.playingXI;
    delete p.purseAdjustmentCr;
  }
  room.trades = [];

  const pool = [...PLAYERS].sort((a, b) => impact(b) - impact(a)).slice(0, poolSize);
  room.live = {
    state: 'running',
    timerSec,
    queue: buildLotOrder(pool).map(({ player, set }) => ({ playerId: player.id, set })),
    current: null,
    lotCount: 0,
    poolSize,
    startedAt: now,
  };
  room.auctionLog = [];
  room.status = 'live';
  openNextLot(room, now, 1500);
}

export function pauseLive(room: AuctionRoom, now: number): void {
  const live = requireLive(room);
  if (live.state !== 'running') throw new LiveRuleError('The auction is not running');
  live.state = 'paused';
  live.pausedAt = now;
}

export function resumeLive(room: AuctionRoom, now: number): void {
  const live = requireLive(room);
  if (live.state !== 'paused') throw new LiveRuleError('The auction is not paused');
  const shift = Math.max(0, now - (live.pausedAt ?? now));
  if (live.current) {
    live.current.startsAt += shift;
    // Give at least 5 seconds after a pause so nobody is caught out.
    live.current.endsAt = Math.max(live.current.endsAt + shift, now + 5000);
  }
  live.state = 'running';
  delete live.pausedAt;
}

/** Ends the auction now. A player with bids on the block is sold first. */
export function stopLive(room: AuctionRoom, now: number): void {
  const live = requireLive(room);
  if (live.state === 'ended') throw new LiveRuleError('The auction has already ended');
  if (live.current) {
    if (live.current.bids.length) closeLot(room);
    else live.queue.unshift({ playerId: live.current.playerId, set: live.current.set });
  }
  endLive(room, now);
}

export function setTimer(room: AuctionRoom, timerSec: number): void {
  const live = requireLive(room);
  if (live.state === 'ended') throw new LiveRuleError('The auction has ended');
  if (!TIMER_OPTIONS.includes(timerSec as (typeof TIMER_OPTIONS)[number])) throw new LiveRuleError('Pick a bid timer');
  live.timerSec = timerSec;
}

// ---------- bidding ----------

export interface BidStatus {
  ok: boolean;
  /** Price this team would bid next. */
  amountCr: number;
  reason?: string;
}

/** Whether `teamId` can bid right now, and at what price. Shared by server and UI. */
export function bidStatus(room: AuctionRoom, teamId: TeamId, now: number): BidStatus {
  const live = room.live;
  const cur = live?.current;
  const leader = cur?.bids[cur.bids.length - 1];
  const amountCr = cur ? (leader ? round2(leader.priceCr + bidIncrement(leader.priceCr)) : cur.basePriceCr) : 0;
  const no = (reason: string): BidStatus => ({ ok: false, amountCr, reason });

  if (!live || live.state === 'ended') return no('The auction has ended');
  if (live.state === 'paused') return no('Paused by the host');
  if (!cur) return no('Waiting for the next player');
  if (now < cur.startsAt) return no(`Bidding opens in ${Math.ceil((cur.startsAt - now) / 1000)}s`);
  if (now >= cur.endsAt) return no('Going, going… gone');
  if (leader?.teamId === teamId) return no("You're the highest bidder");

  const participant = room.participants.find((p) => p.teamId === teamId);
  if (!participant) return no('Join a team to bid');
  const squad = buildSquad(participant);
  const stats = getTeamStats(squad, room.purseCr, participant.purseAdjustmentCr ?? 0);
  if (stats.totalPlayers >= room.maxSquadSize) return no('Your squad is full');
  if (getPlayer(cur.playerId)?.isOverseas && stats.overseasPlayers >= room.maxOverseas) return no('Overseas limit reached');
  if (stats.remainingPurseCr < amountCr) return no(`Not enough purse (${formatCr(stats.remainingPurseCr)} left)`);
  return { ok: true, amountCr };
}

export function placeBid(room: AuctionRoom, teamId: TeamId, playerId: string, now: number, expectedCr?: number): void {
  const cur = room.live?.current;
  if (!cur || cur.playerId !== playerId) throw new LiveRuleError('That player is no longer on the block');
  const status = bidStatus(room, teamId, now);
  if (!status.ok) throw new LiveRuleError(status.reason ?? 'You cannot bid right now');
  // Two teams tapped at once: never charge the slower one more than it agreed to.
  if (expectedCr !== undefined && expectedCr !== status.amountCr) {
    const leader = cur.bids[cur.bids.length - 1];
    throw new LiveRuleError(`${leader ? `${getTeam(leader.teamId).shortName} bid first. ` : ''}The next bid is ${formatCr(status.amountCr)}`);
  }
  cur.bids.push({ teamId, priceCr: status.amountCr });
  // Every bid resets the clock.
  cur.endsAt = Math.max(cur.endsAt, now + room.live!.timerSec * 1000);
}

// ---------- the clock ----------

/**
 * Closes the lot on the block if its time is up and opens the next one.
 * Returns true if anything changed. At most one lot closes per call, and the
 * next lot's clock starts from `now`, so an idle room never sells players
 * while nobody is watching.
 */
export function settleLive(room: AuctionRoom, now: number): boolean {
  const live = room.live;
  if (!live || live.state !== 'running' || !live.current || now < live.current.endsAt) return false;
  closeLot(room);
  openNextLot(room, now, INTERLUDE_MS);
  return true;
}

// ---------- internals ----------

function requireLive(room: AuctionRoom): LiveAuction {
  if (!room.live) throw new LiveRuleError('The auction has not started');
  return room.live;
}

function closeLot(room: AuctionRoom): void {
  const live = room.live!;
  const cur = live.current!;
  const winner = cur.bids[cur.bids.length - 1];
  room.auctionLog = [
    ...(room.auctionLog ?? []),
    {
      lot: cur.lot,
      set: cur.set,
      round: 'main',
      playerId: cur.playerId,
      basePriceCr: cur.basePriceCr,
      bids: cur.bids,
      ...(winner ? { soldTo: winner.teamId, priceCr: winner.priceCr } : {}),
    },
  ];
  if (winner) {
    room.participants.find((p) => p.teamId === winner.teamId)!.purchases.push({ playerId: cur.playerId, priceCr: winner.priceCr });
  }
  live.current = null;
}

function openNextLot(room: AuctionRoom, now: number, delayMs: number): void {
  const live = room.live!;
  const next = live.queue.shift();
  if (!next) {
    endLive(room, now);
    return;
  }
  const player = getPlayer(next.playerId)!;
  const startsAt = now + delayMs;
  live.current = {
    lot: ++live.lotCount,
    playerId: player.id,
    set: next.set,
    basePriceCr: basePrice(player),
    bids: [],
    startsAt,
    endsAt: startsAt + live.timerSec * 1000,
  };
}

function endLive(room: AuctionRoom, now: number): void {
  const live = room.live!;
  live.state = 'ended';
  live.current = null;
  live.endedAt = now;
  delete live.pausedAt;
  room.status = 'completed';
}

/** "SOLD to RR for 5.20 Cr" / "Unsold" for the last closed lot. */
export function lastResultText(room: AuctionRoom): string | null {
  const last = room.auctionLog?.[room.auctionLog.length - 1];
  if (!last) return null;
  const name = getPlayer(last.playerId)?.name ?? last.playerId;
  return last.soldTo ? `${name} sold to ${getTeam(last.soldTo).shortName} for ${formatCr(last.priceCr!)}` : `${name} goes unsold`;
}
