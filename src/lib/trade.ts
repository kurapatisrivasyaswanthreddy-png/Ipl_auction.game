import { getPlayer } from '../data/players';
import { getTeam } from '../data/teams';
import type { AuctionRoom, Purchase, TeamParticipant, TeamStats } from '../types/auction';
import type { TeamId } from '../types/team';
import { formatCr } from './format';
import { buildSquad, getTeamStats } from './squad';

export interface TradeDraft {
  fromTeamId: TeamId;
  toTeamId: TeamId;
  offeredPlayerIds: string[];
  requestedPlayerIds: string[];
  /** Positive = `from` pays `to`; negative = `to` pays `from`. */
  cashCr: number;
}

export interface TradePreview {
  from: TeamStats;
  to: TeamStats;
}

const findParticipant = (room: AuctionRoom, id: TeamId) => room.participants.find((p) => p.teamId === id);
const round2 = (n: number) => Math.round(n * 100) / 100;
const playerName = (id: string) => getPlayer(id)?.name ?? id;

function purchasesAfter(own: TeamParticipant, other: TeamParticipant, outgoing: string[], incoming: string[]): Purchase[] {
  return own.purchases
    .filter((p) => !outgoing.includes(p.playerId))
    .concat(other.purchases.filter((p) => incoming.includes(p.playerId)));
}

/** Squad stats for both teams as they would be after the trade. */
export function previewTrade(room: AuctionRoom, draft: TradeDraft): TradePreview | null {
  const from = findParticipant(room, draft.fromTeamId);
  const to = findParticipant(room, draft.toTeamId);
  if (!from || !to) return null;
  return {
    from: getTeamStats(
      buildSquad({ ...from, purchases: purchasesAfter(from, to, draft.offeredPlayerIds, draft.requestedPlayerIds) }),
      room.purseCr,
      (from.purseAdjustmentCr ?? 0) - draft.cashCr,
    ),
    to: getTeamStats(
      buildSquad({ ...to, purchases: purchasesAfter(to, from, draft.requestedPlayerIds, draft.offeredPlayerIds) }),
      room.purseCr,
      (to.purseAdjustmentCr ?? 0) + draft.cashCr,
    ),
  };
}

/** Returns human-readable problems; an empty array means the trade is legal. */
export function validateTrade(room: AuctionRoom, draft: TradeDraft): string[] {
  const issues: string[] = [];
  const from = findParticipant(room, draft.fromTeamId);
  const to = findParticipant(room, draft.toTeamId);
  if (!from || !to) return ['Both teams must be in this room'];
  if (draft.fromTeamId === draft.toTeamId) return ['Pick a different team to trade with'];
  if (draft.offeredPlayerIds.length + draft.requestedPlayerIds.length === 0) return ['Add at least one player to the trade'];
  if (!Number.isFinite(draft.cashCr)) return ['Cash amount is not a number'];

  const fromTeam = getTeam(from.teamId);
  const toTeam = getTeam(to.teamId);
  const fromIds = new Set(from.purchases.map((p) => p.playerId));
  const toIds = new Set(to.purchases.map((p) => p.playerId));
  for (const id of draft.offeredPlayerIds)
    if (!fromIds.has(id)) issues.push(`${playerName(id)} is no longer in ${fromTeam.shortName}'s squad`);
  for (const id of draft.requestedPlayerIds)
    if (!toIds.has(id)) issues.push(`${playerName(id)} is no longer in ${toTeam.shortName}'s squad`);
  if (issues.length) return issues;

  const preview = previewTrade(room, draft)!;
  // The team leading on the current player has already committed that money and squad place.
  const cur = room.live?.current;
  const leader = cur?.bids[cur.bids.length - 1];
  const committed = (teamId: TeamId, stats: TeamStats): TeamStats =>
    cur && leader?.teamId === teamId
      ? {
          ...stats,
          totalPlayers: stats.totalPlayers + 1,
          overseasPlayers: stats.overseasPlayers + (getPlayer(cur.playerId)?.isOverseas ? 1 : 0),
          remainingPurseCr: round2(stats.remainingPurseCr - leader.priceCr),
        }
      : stats;
  const checks: [typeof fromTeam, TeamStats][] = [
    [fromTeam, committed(from.teamId, preview.from)],
    [toTeam, committed(to.teamId, preview.to)],
  ];
  for (const [team, stats] of checks) {
    const before = issues.length;
    if (stats.totalPlayers > room.maxSquadSize)
      issues.push(`${team.shortName} would exceed the ${room.maxSquadSize}-player squad limit`);
    if (stats.overseasPlayers > room.maxOverseas)
      issues.push(`${team.shortName} would have ${stats.overseasPlayers} overseas players (max ${room.maxOverseas})`);
    if (stats.remainingPurseCr < 0)
      issues.push(`${team.shortName} can't afford this (short by ${formatCr(-stats.remainingPurseCr)})`);
    if (issues.length > before && leader?.teamId === team.id) issues[issues.length - 1] += ` while leading the bidding for ${playerName(cur!.playerId)}`;
  }
  return issues;
}

/** Applies a (validated) trade to the room in place. */
export function applyTrade(room: AuctionRoom, draft: TradeDraft): void {
  const from = findParticipant(room, draft.fromTeamId)!;
  const to = findParticipant(room, draft.toTeamId)!;
  const fromNext = purchasesAfter(from, to, draft.offeredPlayerIds, draft.requestedPlayerIds);
  const toNext = purchasesAfter(to, from, draft.requestedPlayerIds, draft.offeredPlayerIds);
  from.purchases = fromNext;
  to.purchases = toNext;
  from.purseAdjustmentCr = round2((from.purseAdjustmentCr ?? 0) - draft.cashCr);
  to.purseAdjustmentCr = round2((to.purseAdjustmentCr ?? 0) + draft.cashCr);
  // A saved XI that loses a player is kept as-is: it becomes "stale", the
  // rankings fall back to the auto-picked XI and the owner is asked to re-pick.
}
