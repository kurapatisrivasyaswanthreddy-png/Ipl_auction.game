import { franchiseSummary } from '../data/franchises';
import { PLAYER_DATA_META } from '../data/players';
import { getTeam } from '../data/teams';
import type { AuctionRoom, TeamParticipant } from '../types/auction';
import type { SquadPlayer } from '../types/player';
import type { Team } from '../types/team';
import { formatCr, headlineStat } from './format';
import { buildSquad } from './squad';
import {
  autoPickXI,
  isGenuineAllRounder,
  orderXI,
  SCORE_WEIGHTS,
  scoreXI,
  validateXI,
  XI_RULES,
  type XIScore,
} from './xi';

export type ReasonTone = 'plus' | 'minus' | 'info';

export interface Reason {
  tone: ReasonTone;
  text: string;
}

export type XISource = 'saved' | 'auto';

export interface RankedTeam {
  rank: number;
  team: Team;
  participant: TeamParticipant;
  xi: SquadPlayer[];
  source: XISource;
  valid: boolean;
  score: XIScore;
  reasons: Reason[];
}

export interface UnrankedTeam {
  team: Team;
  participant: TeamParticipant;
  squadSize: number;
}

export interface RoomRanking {
  ranked: RankedTeam[];
  unranked: UnrankedTeam[];
}

interface ResolvedXI {
  xi: SquadPlayer[];
  source: XISource;
  staleSaved: boolean;
  issues: string[];
}

/** The owner's saved XI if it is still legal, otherwise the auto-picked best XI. */
export function resolveXI(participant: TeamParticipant): ResolvedXI | null {
  const squad = buildSquad(participant);
  if (squad.length < XI_RULES.size) return null;

  const saved = participant.playingXI;
  if (saved) {
    const xi = squad.filter((p) => saved.includes(p.id));
    if (xi.length === XI_RULES.size && validateXI(xi).valid) {
      return { xi: orderXI(xi), source: 'saved', staleSaved: false, issues: [] };
    }
  }
  const xi = autoPickXI(squad);
  return { xi, source: 'auto', staleSaved: !!saved, issues: validateXI(xi).issues };
}

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

const names = (players: SquadPlayer[]) => players.map((p) => p.name).join(', ');
const fmt = (n: number) => n.toFixed(1);
/** Small gaps get more precision so near-ties never read as "0.0". */
const fmtGap = (n: number) => (Math.abs(n) < 1 ? n.toFixed(2) : n.toFixed(1));

type Area = 'batting' | 'bowling' | 'balance';

/** Which component explains most of the weighted gap between two scores. */
function biggestGap(a: XIScore, b: XIScore, direction: 1 | -1): { area: Area; raw: number } {
  const areas: Area[] = ['batting', 'bowling', 'balance'];
  let best: { area: Area; raw: number; weighted: number } = { area: 'batting', raw: 0, weighted: -Infinity };
  for (const area of areas) {
    const raw = a[area] - b[area];
    const weighted = direction * raw * SCORE_WEIGHTS[area];
    if (weighted > best.weighted) best = { area, raw, weighted };
  }
  return best;
}

export function rankRoom(room: AuctionRoom): RoomRanking {
  const unranked: UnrankedTeam[] = [];
  const entries: (Omit<RankedTeam, 'rank' | 'reasons'> & { staleSaved: boolean; issues: string[]; squad: SquadPlayer[] })[] = [];

  for (const participant of room.participants) {
    const team = getTeam(participant.teamId);
    const squad = buildSquad(participant);
    const resolved = resolveXI(participant);
    if (!resolved) {
      // Teams nobody plays aren't worth listing.
      if (!participant.ownerName && squad.length === 0) continue;
      unranked.push({ team, participant, squadSize: squad.length });
      continue;
    }
    entries.push({
      team,
      participant,
      squad,
      xi: resolved.xi,
      source: resolved.source,
      staleSaved: resolved.staleSaved,
      issues: resolved.issues,
      valid: resolved.issues.length === 0,
      score: scoreXI(resolved.xi),
    });
  }

  // Legal XIs first, then by score.
  entries.sort((a, b) => Number(b.valid) - Number(a.valid) || b.score.total - a.score.total);

  // Comparisons ("best batting", "best value") are between legal XIs only.
  const legal = entries.filter((e) => e.valid);
  const n = legal.length;
  const rankOf = (value: (e: (typeof entries)[number]) => number, e: (typeof entries)[number]) =>
    1 + legal.filter((o) => value(o) > value(e) + 1e-9).length;
  const valueOf = (e: (typeof entries)[number]) => e.score.total / Math.max(e.score.costCr, 1);
  const bestValue = Math.max(...legal.map(valueOf));

  const ranked: RankedTeam[] = entries.map((e, i) => {
    const reasons: Reason[] = [];
    const s = e.score;

    // 1. Head-to-head with the neighbour
    if (!e.valid) {
      // The auto-pick finds a legal XI whenever there is one, so the squad itself falls short.
      reasons.push({ tone: 'minus', text: `This squad can't make a legal XI${n > 0 ? ', so it ranks below every team that can' : ''}. A trade could fix it.` });
      for (const issue of e.issues) reasons.push({ tone: 'minus', text: `Closest XI breaks a rule: ${issue.charAt(0).toLowerCase()}${issue.slice(1)}.` });
    } else if (entries.length > 1) {
      if (n === 1) {
        reasons.push({ tone: 'plus', text: 'Top of the table: the only team with a legal XI.' });
      } else if (i === 0) {
        const next = entries[1];
        const gap = biggestGap(s, next.score, 1);
        reasons.push({
          tone: 'plus',
          text: `Top of the table, ${fmtGap(s.total - next.score.total)} pts clear of ${next.team.shortName}. Biggest edge is ${gap.area} (+${fmt(gap.raw)}).`,
        });
      } else {
        const above = entries[i - 1];
        const gap = biggestGap(s, above.score, -1);
        reasons.push({
          tone: 'info',
          text: `${fmtGap(above.score.total - s.total)} pts behind ${above.team.shortName}. The gap is mostly ${gap.area} (${fmt(gap.raw)}).`,
        });
      }
    }

    // 2. Batting
    const batRank = rankOf((o) => o.score.batting, e);
    const topBat = [...e.xi].sort((a, b) => b.batting - a.batting).slice(0, 3);
    const leadBat = `${topBat[0].name}${headlineStat(topBat[0], 'bat')}`;
    if (!e.valid) {
      // Not compared with legal XIs.
    } else if (batRank === 1) reasons.push({ tone: 'plus', text: `Best batting unit in the room (${fmt(s.batting)}), led by ${leadBat}, with ${names(topBat.slice(1))}.` });
    else if (batRank <= 3 && batRank < n) reasons.push({ tone: 'plus', text: `${ordinal(batRank)}-best batting (${fmt(s.batting)}), built around ${leadBat}.` });
    else if (n >= 4 && batRank === n) reasons.push({ tone: 'minus', text: `Weakest batting line-up in the room (${fmt(s.batting)}).` });
    else if (n >= 4 && batRank > n - 3) reasons.push({ tone: 'minus', text: `Batting ranks ${ordinal(batRank)} of ${n} and lacks top-order firepower.` });

    // 3. Bowling
    const bowlRank = rankOf((o) => o.score.bowling, e);
    const topBowl = [...e.xi].sort((a, b) => b.bowling - a.bowling).slice(0, 3);
    const leadBowl = `${topBowl[0].name}${headlineStat(topBowl[0], 'bowl')}`;
    if (!e.valid) {
      // Not compared with legal XIs.
    } else if (bowlRank === 1) reasons.push({ tone: 'plus', text: `Most potent attack in the room (${fmt(s.bowling)}), spearheaded by ${leadBowl}, with ${names(topBowl.slice(1))}.` });
    else if (bowlRank <= 3 && bowlRank < n) reasons.push({ tone: 'plus', text: `${ordinal(bowlRank)}-best bowling attack (${fmt(s.bowling)}), led by ${leadBowl}.` });
    else if (n >= 4 && bowlRank === n) reasons.push({ tone: 'minus', text: `Weakest bowling attack in the room (${fmt(s.bowling)}).` });
    else if (n >= 4 && bowlRank > n - 3) reasons.push({ tone: 'minus', text: `Bowling ranks ${ordinal(bowlRank)} of ${n} and could leak runs at the death.` });

    // 4. Match-winner
    const star = [...e.xi].sort((a, b) => Math.max(b.batting, b.bowling) - Math.max(a.batting, a.bowling))[0];
    const starRating = Math.max(star.batting, star.bowling);
    if (starRating >= 90) reasons.push({ tone: 'plus', text: `Has a genuine match-winner in ${star.name} (rated ${starRating}).` });

    // 5. Balance
    const allRounders = e.xi.filter(isGenuineAllRounder);
    if (s.bowlingOptions >= 7) reasons.push({ tone: 'plus', text: `${s.bowlingOptions} bowling options give the captain plenty of flexibility.` });
    else if (s.bowlingOptions === 5) reasons.push({ tone: 'minus', text: 'Only 5 bowling options, so there is no cover if a bowler has an off day.' });
    if (allRounders.length >= 3) reasons.push({ tone: 'plus', text: `${allRounders.length} genuine all-rounders (${names(allRounders)}) balance the side.` });
    else if (allRounders.length === 0) reasons.push({ tone: 'minus', text: 'No genuine all-rounder to balance bat and ball.' });
    if (s.battingDepth >= 8) reasons.push({ tone: 'plus', text: `Bats deep: ${s.battingDepth} players rated 60+ with the bat.` });
    else if (s.battingDepth <= 5) reasons.push({ tone: 'minus', text: `Long tail, with only ${s.battingDepth} players rated 60+ with the bat.` });

    // 6. Value and overseas usage
    if (e.valid && n > 1 && valueOf(e) === bestValue) reasons.push({ tone: 'plus', text: `Best value XI in the room: ${fmt(s.total)} pts for ${formatCr(s.costCr)}.` });
    const overseasInSquad = e.squad.filter((p) => p.isOverseas).length;
    if (s.overseas < XI_RULES.maxOverseas && overseasInSquad > s.overseas)
      reasons.push({ tone: 'info', text: `Uses only ${s.overseas} of ${XI_RULES.maxOverseas} overseas slots.` });

    // 7. Current form: XI players with no recent IPL cricket
    const latest = PLAYER_DATA_META.seasons[1];
    const rusty = e.xi.filter((p) => p.stats && p.stats.last.year < latest - 1);
    if (rusty.length >= 2)
      reasons.push({ tone: 'minus', text: `${rusty.length} of the XI haven't played IPL since ${latest - 2} or earlier (${names(rusty.slice(0, 3))}).` });
    const inForm = e.xi.filter((p) => p.stats?.last.year === latest).length;
    if (inForm === XI_RULES.size) reasons.push({ tone: 'plus', text: `All 11 played in IPL ${latest}, so the whole XI is match-fit.` });

    // 8. Where the XI came from
    if (e.staleSaved) reasons.push({ tone: 'info', text: 'Saved XI is no longer valid after a trade, so the auto-picked XI is ranked instead.' });
    else if (e.source === 'auto' && e.valid) reasons.push({ tone: 'info', text: 'No XI saved by the owner, so the auto-picked best XI is ranked.' });

    // 9. Franchise history: context only, not part of the score.
    const history = franchiseSummary(e.team.id);
    if (history) reasons.push({ tone: 'info', text: `Franchise record (not scored): ${history}.` });

    return {
      rank: i + 1,
      team: e.team,
      participant: e.participant,
      xi: e.xi,
      source: e.source,
      valid: e.valid,
      score: s,
      reasons,
    };
  });

  return { ranked, unranked };
}
