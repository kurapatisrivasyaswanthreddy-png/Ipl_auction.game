import type { AuctionRoom, TeamParticipant } from '../types/auction';

/** Names with this ending mark computer-run teams, which anyone may take over. */
export const AI_SUFFIX = ' (AI)';
const AI_OWNERS = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Vihaan', 'Isha', 'Arjun', 'Zara'];
export const aiOwnerName = (i: number) => `${AI_OWNERS[i % AI_OWNERS.length]}${AI_SUFFIX}`;

export const isAiOwner = (ownerName: string) => ownerName.endsWith(AI_SUFFIX);
/** A team a new player may take: unowned, or run by an AI owner. */
export const isClaimable = (ownerName: string) => !ownerName || isAiOwner(ownerName);

export const humanTeams = (room: AuctionRoom) => room.participants.filter((p) => !isClaimable(p.ownerName));

/**
 * Whether a new player may take this team now: never in a locked room. Once a mini auction has started,
 * teams that began without retained players stay out of it.
 */
export function isJoinable(room: AuctionRoom, p: TeamParticipant): boolean {
  if (room.locked || !isClaimable(p.ownerName)) return false;
  const miniRunning = room.live?.mode === 'mini' && room.live.state !== 'ended';
  return !miniRunning || isAiOwner(p.ownerName);
}

export const wasRemoved = (room: AuctionRoom, name: string) => !!room.removed?.includes(name.trim().toLowerCase());
