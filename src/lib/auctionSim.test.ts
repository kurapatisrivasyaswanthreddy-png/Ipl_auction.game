import { describe, expect, it } from 'vitest';
import { getPlayer, PLAYERS } from '../data/players';
import { TEAMS } from '../data/teams';
import type { AuctionRoom } from '../types/auction';
import { basePrice, bidIncrement, pickPool, seedFromString, simulateAuction, type SimulationConfig } from './auctionSim';
import { rankRoom } from './ranking';

const cfg = (seed: number): SimulationConfig => ({ seed, purseCr: 120, minSquadSize: 18, maxSquadSize: 25, maxOverseas: 8 });
const teamIds = TEAMS.map((t) => t.id);

describe('shorter pools', () => {
  it('keeps enough home players and keepers to complete every squad', () => {
    for (const size of [80, 160, 312]) {
      const pool = pickPool(PLAYERS, size);
      expect(new Set(pool).size).toBe(size);
      expect(pool.filter((p) => p.isOverseas).length).toBeLessThanOrEqual(size * 0.45 + 1);
      expect(pool.filter((p) => p.role === 'WK').length).toBeGreaterThanOrEqual(size * 0.14);
    }
    expect(pickPool(PLAYERS, PLAYERS.length)).toHaveLength(PLAYERS.length);
  });
});

describe('pricing helpers', () => {
  it('uses IPL-style increments', () => {
    expect(bidIncrement(0.3)).toBe(0.05);
    expect(bidIncrement(1)).toBe(0.1);
    expect(bidIncrement(2)).toBe(0.2);
    expect(bidIncrement(5)).toBe(0.25);
  });

  it('gives stars higher base prices than fringe players', () => {
    const prices = PLAYERS.map(basePrice);
    expect(Math.max(...prices)).toBe(2);
    expect(Math.min(...prices)).toBe(0.3);
    expect(basePrice(getPlayer('jasprit-bumrah')!)).toBe(2);
  });

  it('hashes room codes deterministically', () => {
    expect(seedFromString('ABCDEF')).toBe(seedFromString('ABCDEF'));
    expect(seedFromString('ABCDEF')).not.toBe(seedFromString('ABCDEG'));
  });
});

describe('simulateAuction', () => {
  it('is reproducible for the same seed and differs across seeds', () => {
    const a = simulateAuction(teamIds, PLAYERS, cfg(42));
    const b = simulateAuction(teamIds, PLAYERS, cfg(42));
    const c = simulateAuction(teamIds, PLAYERS, cfg(43));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a.purchases)).not.toBe(JSON.stringify(c.purchases));
  });

  // Run several seeds: every invariant must hold for each.
  for (const seed of [1, 7, 99, 2024, 31337]) {
    describe(`seed ${seed}`, () => {
      const { purchases, lots } = simulateAuction(teamIds, PLAYERS, cfg(seed));

      it('fills every squad within limits and purse', () => {
        for (const id of teamIds) {
          const p = purchases[id];
          expect(p.length, id).toBeGreaterThanOrEqual(18);
          expect(p.length, id).toBeLessThanOrEqual(25);
          expect(p.filter((x) => getPlayer(x.playerId)!.isOverseas).length, id).toBeLessThanOrEqual(8);
          expect(p.reduce((s, x) => s + x.priceCr, 0), id).toBeLessThanOrEqual(120 + 1e-9);
        }
      });

      it('never sells a player twice and every lot is consistent', () => {
        const sold = lots.filter((l) => l.soldTo);
        expect(new Set(sold.map((l) => l.playerId)).size).toBe(sold.length);
        for (const l of lots) {
          expect(l.lot).toBe(lots.indexOf(l) + 1);
          if (!l.soldTo) {
            expect(l.bids).toEqual([]);
            continue;
          }
          expect(l.bids[0].priceCr).toBe(l.basePriceCr);
          for (let i = 1; i < l.bids.length; i++) {
            expect(l.bids[i].priceCr).toBeCloseTo(l.bids[i - 1].priceCr + bidIncrement(l.bids[i - 1].priceCr), 6);
            expect(l.bids[i].teamId).not.toBe(l.bids[i - 1].teamId); // no bidding against yourself
          }
          const last = l.bids[l.bids.length - 1];
          expect(l.priceCr).toBe(last.priceCr);
          expect(l.soldTo).toBe(last.teamId);
        }
      });

      it('keeps the log and squads in sync', () => {
        const fromLog = lots.filter((l) => l.soldTo).length;
        const fromSquads = teamIds.reduce((s, id) => s + purchases[id].length, 0);
        expect(fromLog).toBe(fromSquads);
      });

      it('runs the main round over the whole pool, then accelerated lots', () => {
        const main = lots.filter((l) => l.round === 'main');
        expect(main).toHaveLength(PLAYERS.length);
        expect(main[0].set).toBe('Marquee');
        const firstAcc = lots.findIndex((l) => l.round === 'accelerated');
        if (firstAcc !== -1) expect(lots.slice(firstAcc).every((l) => l.round === 'accelerated' && l.basePriceCr === 0.3)).toBe(true);
      });

      it('produces 10 legal, rankable XIs', () => {
        const room: AuctionRoom = {
          code: 'T',
          name: 't',
          status: 'completed',
          purseCr: 120,
          maxSquadSize: 25,
          maxOverseas: 8,
          createdAt: '',
          participants: teamIds.map((teamId) => ({ teamId, ownerName: 'AI', purchases: purchases[teamId] })),
        };
        const { ranked, unranked } = rankRoom(room);
        expect(unranked).toHaveLength(0);
        expect(ranked.filter((r) => !r.valid).map((r) => r.team.id)).toEqual([]);
      });
    });
  }
});
