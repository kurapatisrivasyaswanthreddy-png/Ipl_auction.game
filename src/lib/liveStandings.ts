import { getTeam } from '../data/teams';
import type { AuctionRoom, TeamParticipant } from '../types/auction';
import type { SquadPlayer } from '../types/player';
import type { Team } from '../types/team';
import { resolveXI } from './ranking';
import { buildSquad } from './squad';
import { scoreXI, validateXI, XI_RULES } from './xi';

export interface Standing {
  /** Teams on the same score share a place. */
  place: number;
  team: Team;
  ownerName: string;
  players: number;
  /** Same formula as the final ranking; players not bought yet count as nothing. */
  score: number;
  /** Already has enough for a legal XI. */
  legal: boolean;
  /** How much the latest sale added, for the team that made it. */
  gain?: number;
}

/** The team's best XI so far: everyone it has until there are 11, then the same XI the final ranking uses. */
const bestSoFar = (participant: TeamParticipant, squad: SquadPlayer[]) =>
  squad.length < XI_RULES.size ? squad : resolveXI(participant)!.xi;

/** Every owned team by score, updated by each sale. Works from the very first player. */
export function liveStandings(room: AuctionRoom): Standing[] {
  const lastSale = [...(room.auctionLog ?? [])].reverse().find((l) => l.soldTo);

  const rows = room.participants
    .filter((p) => p.ownerName || p.purchases.length)
    .map((participant) => {
      const squad = buildSquad(participant);
      const xi = bestSoFar(participant, squad);
      const score = scoreXI(xi).total;
      let gain: number | undefined;
      if (lastSale?.soldTo === participant.teamId && squad.some((p) => p.id === lastSale.playerId)) {
        const before = { ...participant, purchases: participant.purchases.filter((p) => p.playerId !== lastSale.playerId) };
        gain = score - scoreXI(bestSoFar(before, buildSquad(before))).total;
      }
      return { team: getTeam(participant.teamId), ownerName: participant.ownerName, players: squad.length, score, legal: validateXI(xi).valid, gain };
    })
    .sort((a, b) => b.score - a.score || b.players - a.players);

  return rows.map((r) => ({ ...r, place: 1 + rows.filter((o) => o.score > r.score + 1e-9).length }));
}
