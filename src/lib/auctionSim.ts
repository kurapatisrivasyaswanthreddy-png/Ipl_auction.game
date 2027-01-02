import type { AuctionBid, AuctionLot, Purchase } from '../types/auction';
import type { Player, PlayerRole } from '../types/player';
import type { TeamId } from '../types/team';
import { BOWLING_OPTION_MIN, XI_RULES } from './xi';

/**
 * AI auction simulator.
 *
 * Every lot: each franchise values the player (skill → fair price, adjusted
 * for squad needs, overseas slots, purse and a per-team appetite), then an
 * ascending auction runs with IPL-style increments until one bidder is left.
 * Unsold players return in an accelerated round for teams still short of the
 * minimum squad. Seeded, so the same seed replays the same auction.
 */

export interface SimulationConfig {
  seed: number;
  purseCr: number;
  minSquadSize: number;
  maxSquadSize: number;
  maxOverseas: number;
}

export interface SimulationResult {
  purchases: Record<TeamId, Purchase[]>;
  lots: AuctionLot[];
}

/** Squad-shape the AI aims for (18 players). */
const ROLE_TARGET: Record<PlayerRole, number> = { WK: 2, BAT: 5, AR: 5, BOWL: 6 };
const MIN_PRICE = 0.3;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Deterministic PRNG (mulberry32). */
export function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Single number for how much a player moves a match. */
export function impact(p: Player): number {
  const top = Math.max(p.batting, p.bowling);
  return p.role === 'AR' ? top + 0.15 * Math.min(p.batting, p.bowling) : top;
}

/** Opening price in a live auction. Players who went unsold come back at half price. */
export function openingPrice(p: Player, secondRound = false): number {
  return secondRound ? Math.max(MIN_PRICE, Math.round(basePrice(p) * 50) / 100) : basePrice(p);
}

export function basePrice(p: Player): number {
  const i = impact(p);
  if (i >= 88) return 2;
  if (i >= 80) return 1.5;
  if (i >= 74) return 1;
  if (i >= 66) return 0.75;
  if (i >= 58) return 0.5;
  return MIN_PRICE;
}

/** Market value in crore: steep curve so stars cost far more than squad players. */
export function fairValue(p: Player): number {
  const x = Math.min(1.3, Math.max(0, (impact(p) - 50) / 45));
  return 0.3 + 15 * Math.pow(x, 2.5);
}

export function bidIncrement(price: number): number {
  if (price < 1) return 0.05;
  if (price < 2) return 0.1;
  if (price < 5) return 0.2;
  return 0.25;
}

interface TeamState {
  teamId: TeamId;
  purse: number;
  count: number;
  overseas: number;
  roles: Record<PlayerRole, number>;
  bowlingOptions: number;
  appetite: number;
  purchases: Purchase[];
}

/** At most this share of a shortened pool is from overseas: a playing XI takes only four. */
const POOL_OVERSEAS_SHARE = 0.4;
/** At least this share keeps wicket, so every team can find one. */
const POOL_KEEPER_SHARE = 0.14;

/** The best `size` players who can still fill every squad: enough home players and keepers. */
export function pickPool(from: Player[], size: number): Player[] {
  const sorted = [...from].sort((a, b) => impact(b) - impact(a));
  if (size >= sorted.length) return sorted;
  const picked = new Set<Player>();
  let overseas = 0;
  const take = (players: Player[], upTo: number) => {
    for (const p of players) {
      if (picked.size >= upTo) return;
      if (picked.has(p) || (p.isOverseas && overseas >= size * POOL_OVERSEAS_SHARE)) continue;
      picked.add(p);
      if (p.isOverseas) overseas++;
    }
  };
  // Half the overseas places at most go to keepers, so the other stars still fit.
  const keepers = sorted.filter((p) => p.role === 'WK');
  take(keepers.filter((p) => !p.isOverseas), Math.ceil((size * POOL_KEEPER_SHARE) / 2));
  take(keepers, Math.ceil(size * POOL_KEEPER_SHARE));
  take(sorted, size);
  // Not enough home players: fill up with whoever is left.
  for (const p of sorted) if (picked.size < size) picked.add(p);
  return sorted.filter((p) => picked.has(p));
}

const ROLE_SET_LABEL: Record<PlayerRole, string> = {
  BAT: 'Batters',
  WK: 'Wicketkeepers',
  AR: 'All-rounders',
  BOWL: 'Bowlers',
};

/** Marquee set first, then role sets of eight in rotation, strongest first. */
export function buildLotOrder(pool: Player[]): { player: Player; set: string }[] {
  const sorted = [...pool].sort((a, b) => impact(b) - impact(a));
  const marquee = sorted.slice(0, 12);
  const rest = sorted.slice(12);
  const order = marquee.map((player) => ({ player, set: 'Marquee' }));

  const byRole: Record<PlayerRole, Player[]> = { BAT: [], WK: [], AR: [], BOWL: [] };
  for (const p of rest) byRole[p.role].push(p);
  const roles: PlayerRole[] = ['BAT', 'WK', 'AR', 'BOWL'];
  for (let round = 0; roles.some((r) => byRole[r].length > round * 8); round++) {
    for (const role of roles) {
      const chunk = byRole[role].slice(round * 8, round * 8 + 8);
      for (const player of chunk) order.push({ player, set: `${ROLE_SET_LABEL[role]} ${round + 1}` });
    }
  }
  return order;
}

export function simulateAuction(teamIds: TeamId[], pool: Player[], cfg: SimulationConfig): SimulationResult {
  const rng = createRng(cfg.seed);
  const teams: TeamState[] = teamIds.map((teamId) => ({
    teamId,
    purse: cfg.purseCr,
    count: 0,
    overseas: 0,
    roles: { WK: 0, BAT: 0, AR: 0, BOWL: 0 },
    bowlingOptions: 0,
    appetite: 0.85 + rng() * 0.35,
    purchases: [],
  }));

  const lots: AuctionLot[] = [];

  function valuation(team: TeamState, p: Player, base: number, accelerated: boolean): number {
    if (team.count >= cfg.maxSquadSize) return 0;
    // Leave room for others in the main round: stop at min squad + 4.
    if (!accelerated && team.count >= cfg.minSquadSize + 4) return 0;
    if (p.isOverseas && team.overseas >= cfg.maxOverseas) return 0;
    // Keep enough purse to fill the minimum squad at the lowest price.
    const reserve = MIN_PRICE * Math.max(0, cfg.minSquadSize - team.count - 1);
    const maxBid = round2(team.purse - reserve);
    if (maxBid < base) return 0;

    // Squad-shape guard: with few slots left, only chase what the XI still needs.
    const slotsLeft = Math.max(1, cfg.minSquadSize - team.count);
    const bowlersNeeded = Math.max(0, XI_RULES.minBowlingOptions + 1 - team.bowlingOptions);
    const keeperNeeded = team.roles.WK === 0 ? 1 : 0;
    const fillsBowling = p.bowling >= BOWLING_OPTION_MIN;
    const fillsKeeper = p.role === 'WK';
    if (team.count < cfg.minSquadSize && bowlersNeeded + keeperNeeded >= slotsLeft) {
      if (!(bowlersNeeded > 0 && fillsBowling) && !(keeperNeeded > 0 && fillsKeeper)) return 0;
    }

    const have = team.roles[p.role];
    const target = ROLE_TARGET[p.role];
    let need = have < target ? 1 + (0.25 * (target - have)) / target : 0.5;
    if (p.isOverseas && team.overseas >= cfg.maxOverseas - 2) need *= 0.8;
    if (team.count >= cfg.minSquadSize) need *= 0.6;
    // Plug holes that would make the XI illegal.
    if (p.role === 'WK' && team.roles.WK === 0) need *= 1.6;
    if (p.bowling >= BOWLING_OPTION_MIN && team.bowlingOptions < 7) need *= 1.25;

    let v = fairValue(p) * need * team.appetite * (0.75 + rng() * 0.5);
    if (accelerated) {
      const critical =
        (p.role === 'WK' && team.roles.WK === 0) ||
        (p.bowling >= BOWLING_OPTION_MIN && team.bowlingOptions < XI_RULES.minBowlingOptions);
      // Only teams still short (or missing a keeper / bowlers) take part.
      if (team.count >= cfg.minSquadSize && !critical) return 0;
      v = Math.max(v, base);
    }
    // Pacing: never bid more than ~4× the average budget left per open slot,
    // and never more than a sixth of the purse plus 4 Cr (records stay in the high-20s).
    const openSlots = Math.max(1, cfg.minSquadSize - team.count);
    const pacingCap = (5 * maxBid) / openSlots;
    v = Math.min(v, maxBid, pacingCap, 0.2 * team.purse + 4);
    return v >= base ? v : 0;
  }

  function runLot(p: Player, set: string, round: AuctionLot['round']) {
    // Accelerated-round players return at the minimum price.
    const base = round === 'accelerated' ? MIN_PRICE : basePrice(p);
    const interested = teams
      .map((team) => ({ team, value: valuation(team, p, base, round === 'accelerated') }))
      .filter((x) => x.value > 0);

    const lot: AuctionLot = { lot: lots.length + 1, set, round, playerId: p.id, basePriceCr: base, bids: [] };
    lots.push(lot);
    if (!interested.length) return false;

    // Opening bid comes from a random interested team.
    let holder = interested[Math.floor(rng() * interested.length)];
    let price = base;
    const bids: AuctionBid[] = [{ teamId: holder.team.teamId, priceCr: price }];
    for (;;) {
      const next = round2(price + bidIncrement(price));
      const challengers = interested.filter((x) => x !== holder && x.value >= next);
      if (!challengers.length) break;
      holder = challengers[Math.floor(rng() * challengers.length)];
      price = next;
      bids.push({ teamId: holder.team.teamId, priceCr: price });
    }

    const winner = holder.team;
    winner.purse = round2(winner.purse - price);
    winner.count++;
    winner.roles[p.role]++;
    if (p.bowling >= BOWLING_OPTION_MIN) winner.bowlingOptions++;
    if (p.isOverseas) winner.overseas++;
    winner.purchases.push({ playerId: p.id, priceCr: price });
    lot.bids = bids;
    lot.soldTo = winner.teamId;
    lot.priceCr = price;
    return true;
  }

  const unsold: Player[] = [];
  for (const { player, set } of buildLotOrder(pool)) {
    if (!runLot(player, set, 'main')) unsold.push(player);
  }

  // Accelerated rounds: unsold players again at minimum price, best first,
  // repeated while any team is short and players keep selling.
  let remaining = [...unsold].sort((a, b) => impact(b) - impact(a));
  for (let pass = 1; pass <= 3 && remaining.length; pass++) {
    const stillUnsold: Player[] = [];
    for (const player of remaining) {
      if (teams.every((t) => t.count >= cfg.minSquadSize)) break;
      if (!runLot(player, pass === 1 ? 'Accelerated' : `Accelerated ${pass}`, 'accelerated')) stillUnsold.push(player);
    }
    if (stillUnsold.length === remaining.length || teams.every((t) => t.count >= cfg.minSquadSize)) break;
    remaining = stillUnsold;
  }

  const purchases = Object.fromEntries(teams.map((t) => [t.teamId, t.purchases])) as Record<TeamId, Purchase[]>;
  return { purchases, lots };
}
