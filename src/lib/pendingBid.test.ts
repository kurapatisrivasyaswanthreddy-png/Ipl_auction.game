import { describe, expect, it } from 'vitest';
import { applyCommand, createEmptyRoom } from '../server/roomOps';
import { isPending, withPendingBid } from './pendingBid';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'Srivas' };
function started() {
  const room = createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'PENDAA', new Date(T0));
  return applyCommand(room, { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80 }, new Date(T0));
}

describe('withPendingBid', () => {
  it('shows my bid at once without changing the clock or the real room', () => {
    const room = started();
    const cur = room.live!.current!;
    const view = withPendingBid(room, { lot: cur.lot, teamId: 'rr', priceCr: cur.basePriceCr });
    expect(view.live!.current!.bids).toEqual([{ teamId: 'rr', priceCr: cur.basePriceCr }]);
    expect(view.live!.current!.endsAt).toBe(cur.endsAt);
    expect(room.live!.current!.bids).toEqual([]);
  });

  it('steps aside once the server has that price, or the lot has changed', () => {
    const room = started();
    const cur = room.live!.current!;
    const bid = { lot: cur.lot, teamId: 'rr' as const, priceCr: cur.basePriceCr };
    expect(isPending(room, { ...bid, lot: cur.lot + 1 })).toBe(false);
    const after = applyCommand(room, { type: 'bid', actor: host, playerId: cur.playerId }, new Date(T0 + 2000));
    expect(withPendingBid(after, bid)).toBe(after);
    expect(withPendingBid(room, null)).toBe(room);
  });
});
