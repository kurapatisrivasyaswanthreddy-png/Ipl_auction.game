import { describe, expect, it } from 'vitest';
import type { AuctionRoom, LiveLot } from '../types/auction';
import { auctionSounds } from './auctionSounds';

const lot = (n: number, bids: LiveLot['bids'] = []): LiveLot => ({ lot: n, playerId: `p${n}`, set: 'Marquee', basePriceCr: 2, bids, startsAt: 0, endsAt: 10_000 });
const room = (current: LiveLot | null, log: AuctionRoom['auctionLog'] = []): AuctionRoom =>
  ({
    code: 'ABCDEF',
    name: 'x',
    status: 'live',
    purseCr: 120,
    maxSquadSize: 25,
    maxOverseas: 8,
    participants: [],
    createdAt: '',
    auctionLog: log,
    live: { state: 'running', timerSec: 10, queue: [], current, lotCount: 0, poolSize: 80, startedAt: 0 },
  }) as unknown as AuctionRoom;

describe('auctionSounds', () => {
  it('stays quiet on the first load and when nothing changed', () => {
    const r = room(lot(1));
    expect(auctionSounds(null, r, 'mi')).toEqual([]);
    expect(auctionSounds(r, r, 'mi')).toEqual([]);
  });

  it('announces a new player', () => {
    expect(auctionSounds(room(null), room(lot(1)), 'mi')).toEqual(['newLot']);
  });

  it("ticks when someone else bids, and stays quiet on your own bid", () => {
    expect(auctionSounds(room(lot(1)), room(lot(1, [{ teamId: 'csk', priceCr: 2 }])), 'mi')).toEqual(['bid']);
    expect(auctionSounds(room(lot(1)), room(lot(1, [{ teamId: 'mi', priceCr: 2 }])), 'mi')).toEqual([]);
  });

  it('warns you when your leading bid is beaten', () => {
    const mine = room(lot(1, [{ teamId: 'mi', priceCr: 2 }]));
    const beaten = room(lot(1, [{ teamId: 'mi', priceCr: 2 }, { teamId: 'rcb', priceCr: 2.2 }]));
    expect(auctionSounds(mine, beaten, 'mi')).toEqual(['outbid']);
    // Watchers without a team just hear a bid.
    expect(auctionSounds(mine, beaten, undefined)).toEqual(['bid']);
  });

  it('tells winners, others and unsold lots apart, then announces the next player', () => {
    const sold = (soldTo?: 'mi' | 'csk') => room(lot(2), [{ lot: 1, set: 'M', round: 'main', playerId: 'p1', basePriceCr: 2, bids: [], soldTo, priceCr: soldTo ? 3 : undefined }]);
    expect(auctionSounds(room(lot(1)), sold('mi'), 'mi')).toEqual(['won', 'newLot']);
    expect(auctionSounds(room(lot(1)), sold('csk'), 'mi')).toEqual(['sold', 'newLot']);
    expect(auctionSounds(room(lot(1)), sold(), 'mi')).toEqual(['unsold', 'newLot']);
  });
});
