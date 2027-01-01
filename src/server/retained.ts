import { PLAYERS } from '../data/players';
import { fairValue, impact } from '../lib/auctionSim';
import type { Purchase } from '../types/auction';
import type { Player } from '../types/player';
import type { TeamId } from '../types/team';
import { BOWLING_OPTION_MIN } from '../lib/xi';

/** Players each team keeps before a mini auction. */
export const RETAINED_COUNT = 10;
/** What they cost together, so every team bids with the same purse. */
export const RETAINED_COST_CR = 80;
export const RETAINED_SEASON = Math.max(...PLAYERS.map((p) => p.stats?.last.year ?? 0));
/** Players from the latest season: a mini auction leaves out those who have retired or moved on. */
export const CURRENT_PLAYERS = PLAYERS.filter((p) => p.stats?.last.year === RETAINED_SEASON);
const MAX_RETAINED_OVERSEAS = 4;
const MIN_RETAINED_BOWLERS = 4;

/**
 * The strongest players who turned out for this franchise in the latest season:
 * always a keeper, enough bowling and at most four from overseas. This is our
 * own pick, not the league's official retention list.
 */
export function retainedPlayers(teamId: TeamId): Player[] {
  const own = CURRENT_PLAYERS.filter((p) => p.stats!.last.team === teamId).sort((a, b) => impact(b) - impact(a));
  const kept: Player[] = [];
  const keep = (from: Player[], n: number) => {
    for (const p of from) {
      if (n <= 0 || kept.length >= RETAINED_COUNT) return;
      if (kept.includes(p) || (p.isOverseas && kept.filter((x) => x.isOverseas).length >= MAX_RETAINED_OVERSEAS)) continue;
      kept.push(p);
      n--;
    }
  };
  keep(own.filter((p) => p.role === 'WK'), 1);
  keep(own.filter((p) => p.bowling >= BOWLING_OPTION_MIN), MIN_RETAINED_BOWLERS);
  keep(own, RETAINED_COUNT);
  return kept;
}

/** Retained players with their share of the fixed cost: better players take more of it. */
export function retainedPurchases(teamId: TeamId): Purchase[] {
  const kept = retainedPlayers(teamId).sort((a, b) => impact(b) - impact(a));
  const total = kept.reduce((s, p) => s + fairValue(p), 0);
  const prices = kept.map((p) => Math.round((fairValue(p) / total) * RETAINED_COST_CR * 20) / 20);
  // Rounding leftovers go on the top player, so the total is exact.
  prices[0] = Math.round((prices[0] + RETAINED_COST_CR - prices.reduce((s, x) => s + x, 0)) * 100) / 100;
  return kept.map((p, i) => ({ playerId: p.id, priceCr: prices[i], retained: true }));
}
