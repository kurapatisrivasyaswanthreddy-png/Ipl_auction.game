/**
 * Computer-run teams in a live auction.
 *
 * Nothing runs in the background, so AI bids are planned, not timed: from the
 * room alone, `nextAiBid` always gives the same team, price and moment. The
 * server adds a bid once its moment has passed, and phones work out the same
 * bid themselves, so it shows at once without waiting for the network.
 */
import { getPlayer } from '../data/players';
import { basePrice, bidIncrement, createRng, fairValue, seedFromString } from '../lib/auctionSim';
import { buildSquad, getTeamStats } from '../lib/squad';
import { BOWLING_OPTION_MIN, XI_RULES } from '../lib/xi';
import type { AuctionRoom, LiveLot, TeamParticipant } from '../types/auction';
import type { Player, PlayerRole } from '../types/player';
import type { TeamId } from '../types/team';
import { isAiOwner } from './owners';

const ROLE_TARGET: Record<PlayerRole, number> = { WK: 2, BAT: 5, AR: 5, BOWL: 6 };
const MIN_PRICE = 0.3;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** A fixed "random" number from 0 to 1 for this key. */
const chance = (key: string) => createRng(seedFromString(key))();

export const nextPrice = (cur: LiveLot) => {
  const leader = cur.bids[cur.bids.length - 1];
  return leader ? round2(leader.priceCr + bidIncrement(leader.priceCr)) : cur.basePriceCr;
};

/** Squad size an AI team aims for: its share of the pool, from a full XI up to 18. */
function squadTarget(room: AuctionRoom): number {
  const live = room.live!;
  const teams = room.participants.filter((p) => p.ownerName).length || 1;
  const kept = live.retainedCount ?? 0;
  return Math.min(18, room.maxSquadSize, Math.max(XI_RULES.size + 1, kept + Math.floor((live.poolSize / teams) * 0.9)));
}

/** Money to keep for each place still to fill: the average base price of the players to come. */
function costPerPlace(room: AuctionRoom): number {
  const { queue } = room.live!;
  return queue.length ? queue.reduce((s, q) => s + basePrice(getPlayer(q.playerId)!), 0) / queue.length : MIN_PRICE;
}

/** The most this AI team would pay for the player on the block; 0 = not interested. */
export function aiLimit(room: AuctionRoom, team: TeamParticipant, player: Player, perPlace = costPerPlace(room)): number {
  const live = room.live!;
  const cur = live.current!;
  const squad = buildSquad(team);
  const stats = getTeamStats(squad, room.purseCr, team.purseAdjustmentCr ?? 0);
  if (stats.totalPlayers >= room.maxSquadSize) return 0;
  const target = squadTarget(room);
  // An XI may field four from overseas, so a small squad needs more home players.
  const maxOverseas = Math.min(room.maxOverseas, Math.max(XI_RULES.maxOverseas, target - 9));
  if (player.isOverseas && stats.overseasPlayers >= maxOverseas) return 0;

  const slots = target - squad.length;
  const base = cur.basePriceCr;
  // Too little left to fill every place at that rate: still allowed to pay the base price.
  const maxBid = Math.min(stats.remainingPurseCr, Math.max(base, round2(stats.remainingPurseCr - 1.15 * perPlace * Math.max(0, slots - 1))));
  if (maxBid < base) return 0;

  const keepers = squad.filter((p) => p.role === 'WK').length;
  const bowlers = squad.filter((p) => p.bowling >= BOWLING_OPTION_MIN).length;
  const isBowler = player.bowling >= BOWLING_OPTION_MIN;
  const needsKeeper = keepers === 0;
  const needsBowlers = Math.max(0, XI_RULES.minBowlingOptions + 1 - bowlers);
  const fills = (needsKeeper && player.role === 'WK') || (needsBowlers > 0 && isBowler);
  // The last places go only to players the XI can't do without.
  if (slots > 0 && needsBowlers + (needsKeeper ? 1 : 0) >= slots && !fills) return 0;

  const have = squad.filter((p) => p.role === player.role).length;
  const want = ROLE_TARGET[player.role];
  let need = have < want ? 1 + (0.25 * (want - have)) / want : 0.5;
  if (player.isOverseas && stats.overseasPlayers >= maxOverseas - 2) need *= 0.8;
  if (slots <= 0) need *= 0.5;
  if (needsKeeper && player.role === 'WK') need *= 1.6;
  if (isBowler && bowlers < 7) need *= 1.25;

  // Every AI owner spends a little differently, and has moods.
  const appetite = 0.9 + 0.35 * chance(`${room.code}:${team.teamId}`);
  const mood = 0.75 + 0.5 * chance(`${room.code}:${cur.lot}:${team.teamId}`);
  // Money left over at the end is worth nothing: spend more freely when ahead of budget.
  const startPurse = room.purseCr - squad.reduce((sum, p) => sum + (p.retained ? p.priceCr : 0), 0);
  const poolLeft = (live.queue.length + 1) / live.poolSize;
  const spare = Math.min(6, Math.max(1, stats.remainingPurseCr / (startPurse * poolLeft)));
  let value = fairValue(player) * need * appetite * mood * spare;

  // Falling behind the pool: take solid players at the base price.
  const lotsLeft = live.queue.length + 1;
  const teams = room.participants.filter((p) => p.ownerName).length || 1;
  if (slots > 0 && (fills || slots >= (lotsLeft / teams) * 0.8)) value = Math.max(value, base);

  const pacing = (5 * maxBid) / Math.max(1, slots);
  value = Math.min(value, maxBid, pacing, 0.2 * stats.remainingPurseCr + 4);
  return value >= base ? value : 0;
}

export interface AiBid {
  teamId: TeamId;
  priceCr: number;
  /** Server time (ms) when the bid is made. */
  at: number;
}

/** The next bid an AI team will make if nobody else bids first. */
export function nextAiBid(room: AuctionRoom): AiBid | null {
  const live = room.live;
  const cur = live?.current;
  const player = cur && getPlayer(cur.playerId);
  if (!live || !cur || !player) return null;
  const leader = cur.bids[cur.bids.length - 1];
  let priceCr = nextPrice(cur);
  const perPlace = costPerPlace(room);
  const limits = room.participants.filter((p) => isAiOwner(p.ownerName)).map((p) => ({ teamId: p.teamId, limit: aiLimit(room, p, player, perPlace) }));
  const keen = limits.filter((x) => x.teamId !== leader?.teamId && x.limit >= priceCr);
  if (!keen.length) return null;

  // Far below what two AI teams would pay, they jump several steps instead of crawling up.
  const contested = limits.map((x) => x.limit).sort((a, b) => b - a)[1] ?? 0;
  if (leader) {
    const steps = Math.min(8, Math.floor((contested - priceCr) / bidIncrement(priceCr) / 3));
    for (let i = 0; i < steps; i++) priceCr = round2(priceCr + bidIncrement(priceCr));
  }
  const able = keen.filter((x) => x.limit >= priceCr);

  const key = `${room.code}:${cur.lot}:${cur.bids.length}`;
  const team = able[Math.floor(chance(`${key}:who`) * able.length)];
  const leaderIsAi = !!leader && isAiOwner(room.participants.find((p) => p.teamId === leader.teamId)?.ownerName ?? '');
  const timerMs = live.timerSec * 1000;
  // Two AI teams trade bids briskly; against a person they take time to think.
  const [min, max] = leaderIsAi ? [700, 1200] : [1000, Math.min(4000, Math.max(1700, timerMs * 0.3))];
  const at = Math.round((cur.lastBidAt ?? cur.startsAt) + min + (max - min) * chance(`${key}:when`));
  return at < cur.endsAt ? { teamId: team.teamId, priceCr, at } : null;
}

const addBid = (room: AuctionRoom, bid: AiBid, at: number) => {
  const live = room.live!;
  const cur = live.current!;
  cur.bids.push({ teamId: bid.teamId, priceCr: bid.priceCr });
  cur.lastBidAt = at;
  cur.endsAt = Math.max(cur.endsAt, at + live.timerSec * 1000);
};

/** Adds every AI bid whose moment has come. Returns true if there were any. */
export function runAiBids(room: AuctionRoom, now: number): boolean {
  let changed = false;
  for (let bid = nextAiBid(room); bid && bid.at <= now; bid = nextAiBid(room)) {
    addBid(room, bid, bid.at);
    changed = true;
  }
  return changed;
}

/** Nobody else is bidding: the AI teams settle it between themselves at once. */
export function finishAiBids(room: AuctionRoom, now: number): void {
  const cur = room.live!.current!;
  for (let bid = nextAiBid(room); bid; bid = nextAiBid(room)) {
    addBid(room, bid, now);
    cur.endsAt = Math.max(cur.endsAt, now + 10_000);
  }
}

/** The room as the server will show it once it has added the AI bids due by now. */
export function withAiBids(room: AuctionRoom, now: number): AuctionRoom {
  const live = room.live;
  const cur = live?.current;
  if (live?.state !== 'running' || !cur) return room;
  const copy = { ...room, live: { ...live, current: { ...cur, bids: [...cur.bids] } } };
  return runAiBids(copy, now) ? copy : room;
}
