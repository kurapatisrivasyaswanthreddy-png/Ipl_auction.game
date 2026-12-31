import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';

/** A bid this player has tapped that the server hasn't answered yet. */
export interface PendingBid {
  lot: number;
  teamId: TeamId;
  priceCr: number;
}

/** True while the bid is still ahead of everything the server has told us. */
export function isPending(room: AuctionRoom, bid: PendingBid | null): bid is PendingBid {
  const cur = room.live?.current;
  if (!bid || !cur || cur.lot !== bid.lot) return false;
  const leader = cur.bids[cur.bids.length - 1];
  return !leader || leader.priceCr < bid.priceCr;
}

/**
 * The room as it will look once the bid is accepted, so a tap shows at once.
 * The clock is left alone: only the server may give more time.
 */
export function withPendingBid(room: AuctionRoom, bid: PendingBid | null): AuctionRoom {
  if (!isPending(room, bid)) return room;
  const live = room.live!;
  const cur = live.current!;
  return { ...room, live: { ...live, current: { ...cur, bids: [...cur.bids, { teamId: bid.teamId, priceCr: bid.priceCr }] } } };
}
