import { getTeam } from '../data/teams';
import type { AuctionRoom } from '../types/auction';
import type { Team } from '../types/team';
import { rateTeam } from './mlRanking';

export interface Standing {
  /** Teams on the same rating share a place. */
  place: number;
  team: Team;
  ownerName: string;
  players: number;
  /** Same AI rating as the final ranking; places not filled yet count as zero. */
  score: number;
  /** Already has enough for a legal XI. */
  legal: boolean;
  /** How much the latest sale added, for the team that made it. */
  gain?: number;
}

/** Every owned team by AI rating, updated by each sale. Works from the very first player. */
export function liveStandings(room: AuctionRoom): Standing[] {
  const lastSale = [...(room.auctionLog ?? [])].reverse().find((l) => l.soldTo);

  const rows = room.participants
    .filter((p) => p.ownerName || p.purchases.length)
    .map((participant) => {
      const { total: score, valid: legal } = rateTeam(participant);
      let gain: number | undefined;
      if (lastSale?.soldTo === participant.teamId && participant.purchases.some((p) => p.playerId === lastSale.playerId)) {
        gain = score - rateTeam({ ...participant, purchases: participant.purchases.filter((p) => p.playerId !== lastSale.playerId) }).total;
      }
      return { team: getTeam(participant.teamId), ownerName: participant.ownerName, players: participant.purchases.length, score, legal, gain };
    })
    .sort((a, b) => b.score - a.score || b.players - a.players);

  return rows.map((r) => ({ ...r, place: 1 + rows.filter((o) => o.score > r.score + 1e-9).length }));
}
