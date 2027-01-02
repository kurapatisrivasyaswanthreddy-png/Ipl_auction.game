/**
 * Computer-run teams in a live auction.
 *
 * Nothing runs in the background, so AI bids are planned, not timed: from the
 * room alone, `nextAiBid` always gives the same team, price and moment. The
 * server adds a bid once its moment has passed, and phones work out the same
 * bid themselves, so it shows at once without waiting for the network.
 */
import { getPlayer } from '../data/players';
import { bidIncrement, createRng, fairValue, openingPrice, seedFromString } from '../lib/auctionSim';
import { buildSquad, getTeamStats } from '../lib/squad';
import { BOWLING_OPTION_MIN, XI_RULES } from '../lib/xi';
import type { AuctionRoom, LiveLot, TeamParticipant } from '../types/auction';
import type { Player, PlayerRole } from '../types/player';
import type { TeamId } from '../types/team';
import { isAiOwner } from './owners';

const ROLE_TARGET: Record<PlayerRole, number> = { WK: 2, BAT: 5, AR: 5, BOWL: 6 };
const MIN_PRICE = 0.3;
/** The keenest of several teams sets the price, so each one aims below its even share of the money. */
const SPEND_SHARE = 0.75;
/** No AI team pays more than this for one player. */
const TOP_PRICE = 28;
/** Fewer players left than this many per place still needed: every team must act to get an XI. */
const SCARCE = 1.1;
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
  const target = Math.max(XI_RULES.size + 1, kept + Math.floor((live.poolSize / teams) * 0.9));
  // Unsold players come back cheap: room for a few more on the bench.
  return Math.min(18, room.maxSquadSize, target + (live.secondRound ? 3 : 0));
}

/** What every AI team weighs up, worked out once per bid. */
interface Market {
  /** Money to keep for each place still to fill: the average base price of the players to come. */
  perPlace: number;
  /** Money in the room compared with the fair value of the players it will be spent on. */
  level: number;
  /** Average money per place still to fill. */
  perPurse: number;
  /** Players left, counting the one on the block, and how many of them are home players or keepers. */
  left: { all: number; home: number; keepers: number };
  /** Places all teams together still need for legal XIs: any player, home players, keepers. */
  needed: { all: number; home: number; keepers: number };
}

/** A playing XI fields at most four from overseas, so it needs seven home players. */
const HOME_MIN = XI_RULES.size - XI_RULES.maxOverseas;
const homeNeededBy = (squad: Player[]) => Math.max(0, HOME_MIN - squad.filter((p) => !p.isOverseas).length);
const sumOf = (ns: number[]) => ns.reduce((s, n) => s + n, 0);

function readMarket(room: AuctionRoom): Market {
  const live = room.live!;
  const queue = live.queue.map((q) => getPlayer(q.playerId)!);
  const left = [getPlayer(live.current!.playerId)!, ...queue];
  const target = squadTarget(room);
  let money = 0;
  let places = 0;
  const needed = { all: 0, home: 0, keepers: 0 };
  for (const team of room.participants.filter((p) => p.ownerName)) {
    const squad = buildSquad(team);
    places += Math.max(0, target - squad.length);
    if (squad.length < target) money += getTeamStats(squad, room.purseCr, team.purseAdjustmentCr ?? 0).remainingPurseCr;
    needed.all += Math.max(0, XI_RULES.size - squad.length);
    needed.home += homeNeededBy(squad);
    if (!squad.some((p) => p.role === 'WK')) needed.keepers++;
  }
  const wanted = sumOf(left.map(fairValue).sort((a, b) => b - a).slice(0, places));
  return {
    perPlace: queue.length ? sumOf(queue.map((p) => openingPrice(p, live.secondRound))) / queue.length : MIN_PRICE,
    level: wanted > 0 ? money / wanted : 0,
    perPurse: money / Math.max(1, places),
    left: { all: left.length, home: left.filter((p) => !p.isOverseas).length, keepers: left.filter((p) => p.role === 'WK').length },
    needed,
  };
}

/** The most this AI team would pay for the player on the block; 0 = not interested. */
export function aiLimit(room: AuctionRoom, team: TeamParticipant, player: Player, market = readMarket(room)): number {
  const cur = room.live!.current!;
  const squad = buildSquad(team);
  const stats = getTeamStats(squad, room.purseCr, team.purseAdjustmentCr ?? 0);
  if (stats.totalPlayers >= room.maxSquadSize) return 0;
  const target = squadTarget(room);
  const slots = target - squad.length;
  // A full squad leaves the last players to teams that still need an XI.
  if (slots <= 0 && market.left.all < 2 * market.needed.all) return 0;
  const maxOverseas = Math.min(room.maxOverseas, Math.max(XI_RULES.maxOverseas, target - HOME_MIN));
  const homeNeeded = homeNeededBy(squad);
  if (player.isOverseas && (stats.overseasPlayers >= maxOverseas || (slots > 0 && homeNeeded >= slots))) return 0;

  const base = cur.basePriceCr;
  // Too little left to fill every place at that rate: still allowed to pay the base price.
  const maxBid = Math.min(stats.remainingPurseCr, Math.max(base, round2(stats.remainingPurseCr - 1.15 * market.perPlace * Math.max(0, slots - 1))));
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
  // Four play; any more from overseas sit on the bench.
  if (player.isOverseas && stats.overseasPlayers >= XI_RULES.maxOverseas) need *= 0.5;
  if (slots <= 0) need *= 0.5;
  if (needsKeeper && player.role === 'WK') need *= 1.6;
  if (isBowler && bowlers < 7) need *= 1.25;

  // Every AI owner spends a little differently, and has moods.
  const appetite = 0.9 + 0.35 * chance(`${room.code}:${team.teamId}`);
  const mood = 0.75 + 0.5 * chance(`${room.code}:${cur.lot}:${team.teamId}`);
  // Prices follow the money still in the room, so late stars are no longer almost free.
  // A team with more left per place than its rivals can go higher: unspent money is worth nothing.
  const evenShare = stats.remainingPurseCr / Math.max(1, slots);
  const spare = Math.min(2.5, Math.max(0.7, evenShare / Math.max(0.01, market.perPurse)));
  let value = fairValue(player) * market.level * SPEND_SHARE * spare * need * appetite * mood;

  // Falling behind the pool: take solid players at the base price.
  const teams = room.participants.filter((p) => p.ownerName).length || 1;
  if (slots > 0 && (fills || slots >= (market.left.all / teams) * 0.8)) value = Math.max(value, base);

  value = Math.min(value, maxBid, 5 * evenShare, TOP_PRICE, Math.max(evenShare, 0.25 * stats.remainingPurseCr + 4));

  // Barely enough players left for every team's XI: pay an even share of the money for one.
  const scarce = (kind: keyof Market['left'], margin = SCARCE) => market.left[kind] < margin * market.needed[kind];
  const places = XI_RULES.size - squad.length;
  const lastKeepers = needsKeeper && player.role === 'WK' && scarce('keepers', 2);
  if (lastKeepers || (places > 0 && scarce('all')) || (homeNeeded > 0 && !player.isOverseas && scarce('home'))) {
    value = Math.max(value, stats.remainingPurseCr / Math.max(1, places));
  }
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
  const market = readMarket(room);
  const limits = room.participants.filter((p) => isAiOwner(p.ownerName)).map((p) => ({ teamId: p.teamId, limit: aiLimit(room, p, player, market) }));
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
