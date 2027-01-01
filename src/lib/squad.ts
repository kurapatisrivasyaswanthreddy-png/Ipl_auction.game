import { getPlayer } from '../data/players';
import { getTeam } from '../data/teams';
import type { AuctionRoom, TeamParticipant, TeamStats } from '../types/auction';
import type { PlayerRole, SquadPlayer } from '../types/player';
import type { Team } from '../types/team';

/** Join a participant's purchases with the player pool. */
export function buildSquad(participant: TeamParticipant): SquadPlayer[] {
  return participant.purchases.flatMap((purchase) => {
    const player = getPlayer(purchase.playerId);
    return player ? [{ ...player, priceCr: purchase.priceCr, ...(purchase.retained ? { retained: true } : {}) }] : [];
  });
}

/** Group a squad by role, each group sorted by price (highest first). */
export function groupByRole(squad: SquadPlayer[]): Record<PlayerRole, SquadPlayer[]> {
  const groups: Record<PlayerRole, SquadPlayer[]> = { WK: [], BAT: [], AR: [], BOWL: [] };
  for (const p of squad) groups[p.role].push(p);
  for (const role of Object.keys(groups) as PlayerRole[]) {
    groups[role].sort((a, b) => b.priceCr - a.priceCr);
  }
  return groups;
}

/** `adjustmentCr` is net cash from trades (+ received, − paid). */
export function getTeamStats(squad: SquadPlayer[], purseCr: number, adjustmentCr = 0): TeamStats {
  const totalSpentCr = squad.reduce((sum, p) => sum + p.priceCr, 0);
  return {
    totalPlayers: squad.length,
    overseasPlayers: squad.filter((p) => p.isOverseas).length,
    totalSpentCr,
    remainingPurseCr: round2(purseCr - totalSpentCr + adjustmentCr),
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Squad sorted by role order (WK, BAT, AR, BOWL), then price. */
export function sortSquad(squad: SquadPlayer[]): SquadPlayer[] {
  const order: Record<PlayerRole, number> = { WK: 0, BAT: 1, AR: 2, BOWL: 3 };
  return [...squad].sort((a, b) => order[a.role] - order[b.role] || b.priceCr - a.priceCr);
}

export interface TopBuy {
  player: SquadPlayer;
  team: Team;
}

/** Most expensive purchases across every team in a room. */
export function getTopBuys(room: AuctionRoom, limit: number): TopBuy[] {
  return room.participants
    .flatMap((participant) =>
      buildSquad(participant).map((player) => ({ player, team: getTeam(participant.teamId) })),
    )
    .sort((a, b) => b.player.priceCr - a.player.priceCr)
    .slice(0, limit);
}
