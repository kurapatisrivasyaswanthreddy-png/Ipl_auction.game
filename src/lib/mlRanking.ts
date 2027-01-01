import data from '../data/generated/ml-impact.json';
import { ACTIVE_PLAYERS } from '../data/players';
import { getTeam } from '../data/teams';
import type { AuctionRoom, TeamParticipant } from '../types/auction';
import type { SquadPlayer } from '../types/player';
import type { Team } from '../types/team';
import { buildSquad } from './squad';
import { autoPickXI, isBowlingOption, orderXI, validateXI, XI_RULES } from './xi';

export const ML_META = data.meta;
/** Part of a team's rating that comes from players outside the XI, as measured in real IPL seasons. */
export const BENCH_SHARE = ML_META.benchShare;
const MODEL_COUNT = ML_META.models.length;
/** Seven batters and five four-over bowlers do nearly all the work in a T20. */
const BATTERS = 7;
const BOWLERS = 5;

/** Predictions for next season. */
export interface Impact {
  /** Runs per match added with the bat and ball, against an average IPL player. */
  bat: number;
  bowl: number;
  /** Share of matches the player should play, 0 to 1. */
  play: number;
}
const RAW = data.players as unknown as Record<string, [number[], number[], number[]] | undefined>;
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const NONE: Impact = { bat: 0, bowl: 0, play: 0 };

/** One lookup per model, then the average of all of them. */
const byModel: Map<string, Impact>[] = Array.from({ length: MODEL_COUNT }, () => new Map());
const averaged = new Map<string, Impact>();
for (const [id, v] of Object.entries(RAW)) {
  const [bat, bowl, play] = v!;
  averaged.set(id, { bat: mean(bat), bowl: mean(bowl), play: mean(play) });
  byModel.forEach((m, i) => m.set(id, { bat: bat[i], bowl: bowl[i], play: play[i] }));
}
export const impactOf = (id: string): Impact => averaged.get(id) ?? NONE;

/** A fringe player any team could field: the bottom quarter of batters and of bowlers. */
type Fringe = Pick<Impact, 'bat' | 'bowl'>;
function fringe(table: Map<string, Impact>): Fringe {
  const quarter = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 4)];
  return {
    bat: quarter(ACTIVE_PLAYERS.filter((p) => p.role === 'BAT' || p.role === 'WK').map((p) => table.get(p.id)!.bat)),
    bowl: quarter(ACTIVE_PLAYERS.filter((p) => p.role === 'BOWL' || p.role === 'AR').map((p) => table.get(p.id)!.bowl)),
  };
}
const averagedFringe = fringe(averaged);
const modelFringe = byModel.map(fringe);

/**
 * Runs per match a group adds over fringe players, counting how often each one plays: a star
 * who misses half the season is worth half. Places it can't fill well count as zero.
 */
function groupValue(players: SquadPlayer[], table: Map<string, Impact>, base: Fringe): Fringe & { total: number } {
  const top = (v: number[], n: number) => v.sort((a, b) => b - a).slice(0, n).reduce((s, x) => s + Math.max(0, x), 0);
  const of = (p: SquadPlayer) => table.get(p.id) ?? NONE;
  const bat = top(players.map((p) => (of(p).bat - base.bat) * of(p).play), BATTERS);
  const bowl = top(players.filter(isBowlingOption).map((p) => (of(p).bowl - base.bowl) * of(p).play), BOWLERS);
  return { bat, bowl, total: bat + bowl };
}

const xiValue = (xi: SquadPlayer[]) => groupValue(xi, averaged, averagedFringe).total;
/** Picks by the models; between equal XIs, prefers the players who play more. */
const pickXI = (squad: SquadPlayer[]) =>
  autoPickXI(squad, (xi) => xiValue(xi) + 0.001 * xi.reduce((s, p) => s + impactOf(p.id).play, 0));

export interface TeamRating {
  xi: SquadPlayer[];
  bench: SquadPlayer[];
  source: 'saved' | 'auto';
  /** The XI follows the rules (11 players, keeper, overseas and bowling limits). */
  valid: boolean;
  /** Playing XI and bench parts add up to the total. */
  xiRuns: number;
  benchRuns: number;
  total: number;
  /** Batting and bowling of the XI alone. */
  bat: number;
  bowl: number;
}

/** Rates a team from its first player: everyone is in the XI until there are 11. */
export function rateTeam(participant: TeamParticipant): TeamRating {
  const squad = buildSquad(participant);
  const saved = squad.filter((p) => participant.playingXI?.includes(p.id));
  const useSaved = saved.length === XI_RULES.size && validateXI(saved).valid;
  const xi = useSaved ? orderXI(saved) : squad.length <= XI_RULES.size ? orderXI(squad) : pickXI(squad);
  const bench = squad.filter((p) => !xi.includes(p)).sort((a, b) => best(b) - best(a));
  const main = groupValue(xi, averaged, averagedFringe);
  const xiRuns = (1 - BENCH_SHARE) * main.total;
  const benchRuns = BENCH_SHARE * groupValue(bench, averaged, averagedFringe).total;
  return { xi, bench, source: useSaved ? 'saved' : 'auto', valid: validateXI(xi).valid, xiRuns, benchRuns, total: xiRuns + benchRuns, bat: main.bat, bowl: main.bowl };
}

/** A player's worth on their own, for ordering the bench. */
const best = (p: SquadPlayer) => groupValue([p], averaged, averagedFringe).total + 0.001 * impactOf(p.id).play;

export interface MlTeam extends TeamRating {
  /** Null until the team has 11 players. */
  rank: number | null;
  team: Team;
  participant: TeamParticipant;
  /** This team's place according to each model, in the order of ML_META.models. */
  votes: number[];
}

/** Every team with an owner or players, best first. Teams with a legal XI rank above those without. */
export function rankByModel(room: AuctionRoom): MlTeam[] {
  const rows = room.participants
    .filter((p) => p.ownerName || p.purchases.length)
    .map((participant) => ({ team: getTeam(participant.teamId), participant, ...rateTeam(participant) }));
  const full = (r: (typeof rows)[number]) => r.xi.length === XI_RULES.size;
  const group = (r: (typeof rows)[number]) => (r.valid ? 2 : full(r) ? 1 : 0);

  const votes = byModel.map((table, i) => {
    const value = new Map(rows.map((r) => [r.team.id, (1 - BENCH_SHARE) * groupValue(r.xi, table, modelFringe[i]).total + BENCH_SHARE * groupValue(r.bench, table, modelFringe[i]).total]));
    return rows
      .filter(full)
      .sort((a, b) => group(b) - group(a) || value.get(b.team.id)! - value.get(a.team.id)!)
      .map((r) => r.team.id);
  });

  return rows
    .sort((a, b) => group(b) - group(a) || b.total - a.total)
    .map((r, i) => ({ ...r, rank: full(r) ? i + 1 : null, votes: full(r) ? votes.map((v) => v.indexOf(r.team.id) + 1) : [] }));
}
