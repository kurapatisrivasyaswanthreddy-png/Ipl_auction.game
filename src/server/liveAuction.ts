/**
 * Live, timer-based auction rules. The server is the referee: it keeps the
 * clock (as timestamps), accepts bids, and closes each lot when time runs out.
 * Nothing runs in the background: any request after a deadline "settles" the
 * room first, so the result is the same whoever asks.
 *
 * All functions mutate the room passed in; callers pass a copy.
 */
import { ACTIVE_PLAYERS, getPlayer, PLAYERS } from '../data/players';
import { getTeam } from '../data/teams';
import { buildLotOrder, createRng, impact, openingPrice, pickPool, seedFromString } from '../lib/auctionSim';
import { formatCr } from '../lib/format';
import { buildSquad, getTeamStats } from '../lib/squad';
import type { AuctionMode, AuctionRoom, LiveAuction, PlayerPool, TeamParticipant } from '../types/auction';
import type { TeamId } from '../types/team';
import { finishAiBids, nextAiBid, nextPrice, runAiBids } from './aiBidder';
import { aiOwnerName, humanTeams, isAiOwner } from './owners';
import { CURRENT_PLAYERS, RETAINED_COUNT, retainedPurchases } from './retained';

export const TIMER_OPTIONS = [5, 10, 15, 20, 30] as const;
export const DEFAULT_TIMER_SEC = 15;
export const POOL_OPTIONS = [
  { id: 'quick', label: 'Quick', size: 80, hint: 'Top 80 players' },
  { id: 'standard', label: 'Standard', size: 160, hint: 'Top 160 players' },
  { id: 'full', label: 'Full', size: PLAYERS.length, hint: `All ${PLAYERS.length} players` },
] as const;
/** Pause between a hammer and the next player, so everyone sees the result. */
export const INTERLUDE_MS = 3000;
/** A longer pause before the unsold players come back, to check squads and purses. */
export const SECOND_ROUND_PAUSE_MS = 10_000;
export const SECOND_ROUND_SET = 'Second round';
/** The best of the unsold players: with all 809 in play, the rest would take hours. */
export const SECOND_ROUND_MAX = 30;
/**
 * A person's tap this soon after an AI bid was meant for the price before it: the
 * person goes first, because the AI bid hadn't reached their screen yet.
 */
const AI_TIE_MS = 1200;

export class LiveRuleError extends Error {}

// ---------- start / stop / pause ----------

export interface StartSettings {
  timerSec: number;
  poolSize: number;
  mode?: AuctionMode;
  /** Mega auctions only; a mini auction uses the latest season's players. */
  players?: PlayerPool;
  /** How many teams without an owner the computer should run. */
  aiTeams?: number;
  /** Bring unsold players back once at half price. On unless it is `false`. */
  secondRound?: boolean;
}

export function startLive(room: AuctionRoom, settings: StartSettings, now: number): void {
  if (room.live) throw new LiveRuleError('The auction has already started');
  const timerSec = Number(settings.timerSec);
  if (!TIMER_OPTIONS.includes(timerSec as (typeof TIMER_OPTIONS)[number])) throw new LiveRuleError('Pick a bid timer');
  const poolSize = Math.max(20, Math.min(PLAYERS.length, Math.round(Number(settings.poolSize) || 0)));

  const mode: AuctionMode = settings.mode === 'mini' ? 'mini' : 'mega';
  addAiTeams(room, Math.round(Number(settings.aiTeams) || 0));

  // Mega: squads start empty. Mini: teams taking part keep their retained players.
  for (const p of room.participants) {
    p.purchases = mode === 'mini' && p.ownerName ? retainedPurchases(p.teamId) : [];
    delete p.playingXI;
    delete p.purseAdjustmentCr;
  }
  room.trades = [];

  const kept = new Set(room.participants.flatMap((p) => p.purchases.map((x) => x.playerId)));
  const everyone = mode === 'mini' ? CURRENT_PLAYERS : settings.players === 'current' ? ACTIVE_PLAYERS : PLAYERS;
  const pool = pickPool(everyone.filter((p) => !kept.has(p.id)), poolSize);
  room.live = {
    state: 'running',
    mode,
    ...(mode === 'mini' ? { retainedCount: RETAINED_COUNT } : {}),
    timerSec,
    ...(settings.secondRound === false ? { noSecondRound: true } : {}),
    queue: buildLotOrder(pool).map(({ player, set }) => ({ playerId: player.id, set })),
    current: null,
    lotCount: 0,
    poolSize: pool.length,
    startedAt: now,
  };
  room.auctionLog = [];
  room.status = 'live';
  openNextLot(room, now, 1500);
}

/** Hands `count` teams without an owner to the computer, picked differently in each room. */
function addAiTeams(room: AuctionRoom, count: number): void {
  const rng = createRng(seedFromString(room.code));
  const free = room.participants
    .filter((p) => !p.ownerName)
    .map((p) => ({ p, order: rng() }))
    .sort((a, b) => a.order - b.order);
  for (const { p } of free.slice(0, Math.max(0, count))) p.ownerName = aiOwnerName(room.participants.indexOf(p));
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
    if (live.current.lastBidAt) live.current.lastBidAt += shift;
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

/** Extra thinking time the host can give. */
export const EXTRA_TIME_SEC = 15;
/** Extra time never builds up beyond this. */
const MAX_LEFT_MS = 60_000;

/** The running lot for this player, once bidding has opened. */
function openLot(room: AuctionRoom, playerId: string, now: number) {
  const live = requireLive(room);
  const cur = live.current;
  if (!cur || cur.playerId !== playerId) throw new LiveRuleError('That player is no longer on the block');
  if (live.state !== 'running') throw new LiveRuleError('Resume the auction first');
  if (now < cur.startsAt) throw new LiveRuleError('Bidding has not opened yet');
  return cur;
}

export function addTime(room: AuctionRoom, playerId: string, now: number): void {
  const cur = openLot(room, playerId, now);
  if (cur.endsAt - now >= MAX_LEFT_MS) throw new LiveRuleError('There is plenty of time left');
  cur.endsAt = Math.min(cur.endsAt + EXTRA_TIME_SEC * 1000, now + MAX_LEFT_MS);
}

/** Brings the hammer down early. Not for the host's own team, or nobody could answer the host's bids. */
export function closeNow(room: AuctionRoom, hostTeamId: TeamId, playerId: string, now: number): void {
  const cur = openLot(room, playerId, now);
  if (cur.bids[cur.bids.length - 1]?.teamId === hostTeamId) throw new LiveRuleError("You can't sell to your own team early");
  closeLot(room);
  openNextLot(room, now, INTERLUDE_MS);
}

/** Takes back the last result. The player leaves that squad, the money returns, and he comes up again next. */
export function undoLast(room: AuctionRoom, playerId: string): string {
  const live = requireLive(room);
  if (live.state === 'ended') throw new LiveRuleError('The auction has ended');
  const log = room.auctionLog ?? [];
  const last = log[log.length - 1];
  if (!last || last.playerId !== playerId) throw new LiveRuleError('That is no longer the last result');
  const name = getPlayer(playerId)?.name ?? playerId;
  if (live.current?.playerId === playerId || live.queue.some((q) => q.playerId === playerId)) throw new LiveRuleError(`${name} is already coming back`);
  if (last.soldTo) {
    const buyer = room.participants.find((p) => p.teamId === last.soldTo)!;
    if (!buyer.purchases.some((x) => x.playerId === playerId)) throw new LiveRuleError(`${name} has been traded, so this can't be undone`);
    buyer.purchases = buyer.purchases.filter((x) => x.playerId !== playerId);
    if (buyer.playingXI?.includes(playerId)) delete buyer.playingXI;
  }
  room.auctionLog = log.slice(0, -1);
  live.queue.unshift({ playerId, set: last.set });
  return last.soldTo ? `${name}'s sale to ${getTeam(last.soldTo).shortName} was undone. He comes up again next.` : `${name} comes up again next.`;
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
  const amountCr = cur ? nextPrice(cur) : 0;
  const no = (reason: string): BidStatus => ({ ok: false, amountCr, reason });

  if (!live || live.state === 'ended') return no('The auction has ended');
  if (live.state === 'paused') return no('Paused by the host');
  if (!cur) return no('Waiting for the next player');
  if (now < cur.startsAt) return no(`Bidding opens in ${Math.ceil((cur.startsAt - now) / 1000)}s`);
  if (now >= cur.endsAt) return no('Going, going… gone');
  if (leader?.teamId === teamId) return no("You're the highest bidder");

  const participant = room.participants.find((p) => p.teamId === teamId);
  if (!participant) return no('Join a team to bid');
  const blocked = cannotBuy(room, participant, amountCr);
  return blocked ? no(blocked) : { ok: true, amountCr };
}

/** Why this team can't take the current player at this price, if anything stops it. */
function cannotBuy(room: AuctionRoom, participant: TeamParticipant, amountCr: number): string | null {
  const stats = getTeamStats(buildSquad(participant), room.purseCr, participant.purseAdjustmentCr ?? 0);
  if (stats.totalPlayers >= room.maxSquadSize) return 'Your squad is full';
  if (getPlayer(room.live!.current!.playerId)?.isOverseas && stats.overseasPlayers >= room.maxOverseas) return 'Overseas limit reached';
  if (stats.remainingPurseCr < amountCr) return `Not enough purse (${formatCr(stats.remainingPurseCr)} left)`;
  return null;
}

export function placeBid(room: AuctionRoom, teamId: TeamId, playerId: string, now: number, expectedCr?: number): void {
  const cur = room.live?.current;
  if (!cur || cur.playerId !== playerId) throw new LiveRuleError('Too late: bidding on that player has closed');
  dropTiedAiBid(room, teamId, now, expectedCr);
  const status = bidStatus(room, teamId, now);
  if (!status.ok) throw new LiveRuleError(status.reason ?? 'You cannot bid right now');
  // Two teams tapped at once: never charge the slower one more than it agreed to.
  if (expectedCr !== undefined && expectedCr !== status.amountCr) {
    const leader = cur.bids[cur.bids.length - 1];
    throw new LiveRuleError(`${leader ? `${getTeam(leader.teamId).shortName} bid first. ` : ''}The next bid is ${formatCr(status.amountCr)}`);
  }
  cur.bids.push({ teamId, priceCr: status.amountCr });
  // Every bid resets the clock.
  cur.lastBidAt = now;
  cur.passed = cur.passed?.filter((id) => id !== teamId);
  cur.endsAt = Math.max(cur.endsAt, now + room.live!.timerSec * 1000);
}

function dropTiedAiBid(room: AuctionRoom, teamId: TeamId, now: number, expectedCr?: number): void {
  const cur = room.live!.current!;
  const last = cur.bids[cur.bids.length - 1];
  if (!last || expectedCr === undefined || now - (cur.lastBidAt ?? 0) > AI_TIE_MS) return;
  const owner = room.participants.find((p) => p.teamId === last.teamId)?.ownerName ?? '';
  if (!isAiOwner(owner) || cur.bids[cur.bids.length - 2]?.teamId === teamId) return;
  // AI teams may jump several steps, so compare with the price that was on offer before.
  cur.bids.pop();
  if (nextPrice(cur) !== expectedCr) cur.bids.push(last);
}

/** "Not for me": once every other owner has passed too, the player is settled at once. */
export function passLot(room: AuctionRoom, teamId: TeamId, playerId: string, now: number): void {
  const live = requireLive(room);
  const cur = live.current;
  if (!cur || cur.playerId !== playerId) throw new LiveRuleError('That player is no longer on the block');
  if (live.state !== 'running') throw new LiveRuleError('The auction is not running');
  if (now < cur.startsAt) throw new LiveRuleError('Bidding has not opened yet');
  if (cur.bids[cur.bids.length - 1]?.teamId === teamId) throw new LiveRuleError("You're the highest bidder");
  cur.passed = [...new Set([...(cur.passed ?? []), teamId])];
  settlePasses(room, now);
}

/** True when no other person can or wants to bid on this player. */
function peopleAreOut(room: AuctionRoom): boolean {
  const cur = room.live!.current!;
  const leader = cur.bids[cur.bids.length - 1]?.teamId;
  return humanTeams(room).every((p) => p.teamId === leader || cur.passed?.includes(p.teamId) || cannotBuy(room, p, nextPrice(cur)) !== null);
}

function settlePasses(room: AuctionRoom, now: number): void {
  const cur = room.live!.current!;
  if (!peopleAreOut(room)) return;
  const leader = room.participants.find((p) => p.teamId === cur.bids[cur.bids.length - 1]?.teamId);
  const personLeads = !!leader && !isAiOwner(leader.ownerName);
  // A leading person must get the chance to answer an AI bid.
  if (personLeads && nextAiBid(room)) return;
  finishAiBids(room, now);
  closeLot(room);
  openNextLot(room, now, INTERLUDE_MS);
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
  if (!live || live.state !== 'running' || !live.current) return false;
  const aiBid = runAiBids(room, now);
  if (now < live.current.endsAt) return aiBid;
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
      round: live.secondRound ? 'accelerated' : 'main',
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

/** Puts the best unsold players back in the queue, once. Returns false if there is nobody to sell or to buy. */
function startSecondRound(room: AuctionRoom): boolean {
  const live = room.live!;
  if (live.secondRound || live.noSecondRound) return false;
  const buyers = room.participants
    .filter((p) => p.ownerName)
    .map((p) => getTeamStats(buildSquad(p), room.purseCr, p.purseAdjustmentCr ?? 0))
    .filter((s) => s.totalPlayers < room.maxSquadSize);
  const back = (room.auctionLog ?? [])
    .filter((l) => !l.soldTo)
    .map((l) => getPlayer(l.playerId)!)
    .filter((p) => buyers.some((s) => s.remainingPurseCr >= openingPrice(p, true) && (!p.isOverseas || s.overseasPlayers < room.maxOverseas)))
    .sort((a, b) => impact(b) - impact(a))
    .slice(0, SECOND_ROUND_MAX);
  if (!back.length) return false;
  live.secondRound = true;
  live.queue = back.map((p) => ({ playerId: p.id, set: SECOND_ROUND_SET }));
  return true;
}

function openNextLot(room: AuctionRoom, now: number, delayMs: number): void {
  const live = room.live!;
  if (!live.queue.length && startSecondRound(room)) delayMs = Math.max(delayMs, SECOND_ROUND_PAUSE_MS);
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
    basePriceCr: openingPrice(player, live.secondRound),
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
