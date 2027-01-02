import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';

/**
 * What an owner should hear when the room changes:
 * - `newLot`: a new player is on the block
 * - `bid`: someone else raised the price
 * - `outbid`: someone beat your leading bid
 * - `won`: the hammer fell and the player is yours
 * - `sold` / `unsold`: the hammer fell for someone else, or for nobody
 */
export type AuctionSound = 'newLot' | 'bid' | 'outbid' | 'won' | 'sold' | 'unsold';

const leader = (room: AuctionRoom | null) => {
  const bids = room?.live?.current?.bids ?? [];
  return bids[bids.length - 1]?.teamId;
};

export function auctionSounds(prev: AuctionRoom | null, next: AuctionRoom, me: TeamId | undefined): AuctionSound[] {
  if (!prev) return [];
  const out: AuctionSound[] = [];

  const before = prev.auctionLog?.length ?? 0;
  const after = next.auctionLog?.length ?? 0;
  if (after > before) {
    const last = next.auctionLog![after - 1];
    out.push(!last.soldTo ? 'unsold' : last.soldTo === me ? 'won' : 'sold');
  }

  const was = prev.live?.current;
  const cur = next.live?.current;
  if (cur && was && cur.lot === was.lot) {
    if (cur.bids.length > was.bids.length) {
      const now = leader(next);
      if (now !== me) out.push(me && leader(prev) === me ? 'outbid' : 'bid');
    }
  } else if (cur && cur.lot !== was?.lot) {
    out.push('newLot');
  }
  return out;
}
