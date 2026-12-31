import type { SquadPlayer } from '../types/player';

export const XI_RULES = {
  size: 11,
  maxOverseas: 4,
  minKeepers: 1,
  minBowlingOptions: 5,
} as const;

/**
 * A player counts as a bowling option at this bowling rating or above.
 * Ratings of 40+ mean a meaningful recent IPL bowling record, and 45 trims
 * the very weakest.
 */
export const BOWLING_OPTION_MIN = 45;
/** Rated 55+ with both bat and ball. */
export const ALL_ROUNDER_MIN = 55;
/** Rated 60+ with the bat counts towards batting depth. */
export const BATTER_MIN = 60;

export const isBowlingOption = (p: SquadPlayer) => p.bowling >= BOWLING_OPTION_MIN;
export const isGenuineAllRounder = (p: SquadPlayer) => p.batting >= ALL_ROUNDER_MIN && p.bowling >= ALL_ROUNDER_MIN;

export interface XICounts {
  players: number;
  overseas: number;
  keepers: number;
  bowlingOptions: number;
}

export interface XIValidation {
  valid: boolean;
  issues: string[];
  counts: XICounts;
}

export function countXI(xi: SquadPlayer[]): XICounts {
  return {
    players: xi.length,
    overseas: xi.filter((p) => p.isOverseas).length,
    keepers: xi.filter((p) => p.role === 'WK').length,
    bowlingOptions: xi.filter(isBowlingOption).length,
  };
}

export function validateXI(xi: SquadPlayer[]): XIValidation {
  const counts = countXI(xi);
  const issues: string[] = [];
  if (counts.players < XI_RULES.size) issues.push(`Pick ${XI_RULES.size - counts.players} more player${XI_RULES.size - counts.players === 1 ? '' : 's'}`);
  if (counts.players > XI_RULES.size) issues.push(`Remove ${counts.players - XI_RULES.size} player(s)`);
  if (counts.overseas > XI_RULES.maxOverseas) issues.push(`Max ${XI_RULES.maxOverseas} overseas players (${counts.overseas} picked)`);
  if (counts.keepers < XI_RULES.minKeepers) issues.push('Include at least one wicketkeeper');
  if (counts.bowlingOptions < XI_RULES.minBowlingOptions)
    issues.push(`Need at least ${XI_RULES.minBowlingOptions} bowling options (${counts.bowlingOptions} picked)`);
  return { valid: issues.length === 0, issues, counts };
}

// ---------- Scoring ----------

/** Top-7 batters matter most; the tail barely counts. */
const BAT_WEIGHTS = [1, 1, 1, 0.95, 0.9, 0.8, 0.7];
/** Five main bowlers plus a part-time sixth option. */
const BOWL_WEIGHTS = [1, 1, 1, 0.9, 0.85, 0.4];

export const SCORE_WEIGHTS = { batting: 0.42, bowling: 0.42, balance: 0.16 } as const;

function weightedTop(values: number[], weights: number[]): number {
  const sorted = [...values].sort((a, b) => b - a);
  const total = weights.reduce((s, w) => s + w, 0);
  return weights.reduce((s, w, i) => s + (sorted[i] ?? 0) * w, 0) / total;
}

export interface XIScore {
  /** Overall score out of 100. */
  total: number;
  batting: number;
  bowling: number;
  balance: number;
  bowlingOptions: number;
  battingDepth: number;
  allRounders: number;
  overseas: number;
  costCr: number;
}

export function scoreXI(xi: SquadPlayer[]): XIScore {
  const batting = weightedTop(xi.map((p) => p.batting), BAT_WEIGHTS);
  const bowling = weightedTop(xi.map((p) => p.bowling), BOWL_WEIGHTS);
  const bowlingOptions = xi.filter(isBowlingOption).length;
  const battingDepth = xi.filter((p) => p.batting >= BATTER_MIN).length;
  const allRounders = xi.filter(isGenuineAllRounder).length;

  let balance = 100;
  if (bowlingOptions < 5) balance -= 10 + 15 * (5 - bowlingOptions);
  else if (bowlingOptions === 5) balance -= 8;
  if (battingDepth < 7) balance -= 7 * (7 - battingDepth);
  if (allRounders === 0) balance -= 12;
  else if (allRounders === 1) balance -= 5;
  balance = Math.max(0, Math.min(100, balance));

  const total =
    SCORE_WEIGHTS.batting * batting + SCORE_WEIGHTS.bowling * bowling + SCORE_WEIGHTS.balance * balance;

  return {
    total,
    batting,
    bowling,
    balance,
    bowlingOptions,
    battingDepth,
    allRounders,
    overseas: xi.filter((p) => p.isOverseas).length,
    costCr: xi.reduce((s, p) => s + p.priceCr, 0),
  };
}

// ---------- Auto-pick ----------

function ruleViolations(xi: SquadPlayer[]): number {
  const c = countXI(xi);
  return (
    Math.max(0, c.overseas - XI_RULES.maxOverseas) +
    Math.max(0, XI_RULES.minKeepers - c.keepers) +
    Math.max(0, XI_RULES.minBowlingOptions - c.bowlingOptions)
  );
}

type XIScorer = (xi: SquadPlayer[]) => number;

/** Batting order: best batters first. */
export function orderXI(xi: SquadPlayer[]): SquadPlayer[] {
  return [...xi].sort((a, b) => b.batting - a.batting || b.bowling - a.bowling);
}

/**
 * Picks the highest-scoring legal XI: greedy start, then best-swap hill
 * climbing against the scoring function (with rule violations penalised).
 * `score` defaults to the ranking score; the AI model ranking passes its own.
 */
export function autoPickXI(squad: SquadPlayer[], score: XIScorer = (xi) => scoreXI(xi).total): SquadPlayer[] {
  const objective: XIScorer = (xi) => score(xi) - 50 * ruleViolations(xi);
  if (squad.length <= XI_RULES.size) return orderXI(squad);

  const strength = (p: SquadPlayer) => Math.max(p.batting, p.bowling) + (isGenuineAllRounder(p) ? 8 : 0);
  const sorted = [...squad].sort((a, b) => strength(b) - strength(a));

  let xi: SquadPlayer[] = [];
  let overseas = 0;
  for (const p of sorted) {
    if (xi.length === XI_RULES.size) break;
    if (p.isOverseas && overseas >= XI_RULES.maxOverseas) continue;
    xi.push(p);
    if (p.isOverseas) overseas++;
  }
  for (const p of sorted) {
    if (xi.length === XI_RULES.size) break;
    if (!xi.includes(p)) xi.push(p);
  }

  let best = objective(xi);
  for (let iter = 0; iter < 40; iter++) {
    const bench = squad.filter((p) => !xi.includes(p));
    let improved: SquadPlayer[] | null = null;
    for (let i = 0; i < xi.length; i++) {
      for (const b of bench) {
        const candidate = xi.slice();
        candidate[i] = b;
        const s = objective(candidate);
        if (s > best + 1e-6) {
          best = s;
          improved = candidate;
        }
      }
    }
    if (!improved) break;
    xi = improved;
  }
  return orderXI(xi);
}
