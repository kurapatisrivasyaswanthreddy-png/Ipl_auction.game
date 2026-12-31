import data from '../data/generated/ml-impact.json';
import { getTeam } from '../data/teams';
import type { AuctionRoom, TeamParticipant } from '../types/auction';
import type { SquadPlayer } from '../types/player';
import type { Team } from '../types/team';
import { buildSquad } from './squad';
import { autoPickXI, isBowlingOption, orderXI, validateXI, XI_RULES } from './xi';

export const ML_META = data.meta;

/** Predicted runs per match a player adds next season, against an average IPL player. */
export interface Impact {
  bat: number;
  bowl: number;
}
const IMPACT = data.players as unknown as Record<string, [number, number] | undefined>;
export function impactOf(id: string): Impact {
  const [bat, bowl] = IMPACT[id] ?? [0, 0];
  return { bat, bowl };
}

const sumTop = (values: number[], n: number) => [...values].sort((a, b) => b - a).slice(0, n).reduce((s, v) => s + v, 0);

/** Seven batters and five four-over bowlers do nearly all the work in a T20. */
export function mlScore(xi: SquadPlayer[]): Impact & { total: number } {
  const bat = sumTop(xi.map((p) => impactOf(p.id).bat), 7);
  const bowl = sumTop(xi.filter(isBowlingOption).map((p) => impactOf(p.id).bowl), 5);
  return { bat, bowl, total: bat + bowl };
}

export interface MlTeam {
  rank: number;
  team: Team;
  participant: TeamParticipant;
  xi: SquadPlayer[];
  source: 'saved' | 'auto';
  valid: boolean;
  /** Runs per match against the average team in this room. */
  edge: number;
  batEdge: number;
  bowlEdge: number;
  /** The players the model expects most from, best first. */
  stars: { player: SquadPlayer; runs: number; kind: 'bat' | 'bowl' }[];
}

/** Ranks every team with 11 players by the trained model. Teams with a legal XI come first. */
export function rankByModel(room: AuctionRoom): MlTeam[] {
  const rows = room.participants.flatMap((participant) => {
    const squad = buildSquad(participant);
    if (squad.length < XI_RULES.size) return [];
    const saved = squad.filter((p) => participant.playingXI?.includes(p.id));
    const useSaved = saved.length === XI_RULES.size && validateXI(saved).valid;
    const xi = useSaved ? orderXI(saved) : autoPickXI(squad, (x) => mlScore(x).total);
    const stars = xi
      .flatMap((player) => {
        const i = impactOf(player.id);
        return [
          { player, runs: i.bat, kind: 'bat' as const },
          ...(isBowlingOption(player) ? [{ player, runs: i.bowl, kind: 'bowl' as const }] : []),
        ];
      })
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 3);
    return [{ team: getTeam(participant.teamId), participant, xi, source: useSaved ? ('saved' as const) : ('auto' as const), valid: validateXI(xi).valid, score: mlScore(xi), stars }];
  });
  if (!rows.length) return [];

  const legal = rows.filter((r) => r.valid);
  const base = legal.length ? legal : rows;
  const avg = (pick: (s: Impact) => number) => base.reduce((s, r) => s + pick(r.score), 0) / base.length;
  const avgBat = avg((s) => s.bat);
  const avgBowl = avg((s) => s.bowl);

  return rows
    .sort((a, b) => Number(b.valid) - Number(a.valid) || b.score.total - a.score.total)
    .map(({ score, ...r }, i) => ({
      ...r,
      rank: i + 1,
      batEdge: score.bat - avgBat,
      bowlEdge: score.bowl - avgBowl,
      edge: score.total - avgBat - avgBowl,
    }));
}
