import { describe, expect, it } from 'vitest';
import { demoRoom, sp } from '../test/helpers';
import { buildSquad, getTeamStats, groupByRole, sortSquad } from './squad';

describe('buildSquad', () => {
  it('joins purchases with the player pool and keeps prices', () => {
    const csk = demoRoom().participants.find((p) => p.teamId === 'csk')!;
    const squad = buildSquad(csk);
    expect(squad).toHaveLength(csk.purchases.length);
    expect(squad.find((p) => p.id === 'ms-dhoni')!.priceCr).toBe(4);
  });

  it('skips unknown player ids instead of crashing', () => {
    const squad = buildSquad({ teamId: 'csk', ownerName: '', purchases: [{ playerId: 'nobody', priceCr: 1 }] });
    expect(squad).toEqual([]);
  });
});

describe('getTeamStats', () => {
  const squad = [sp('BAT', { priceCr: 10 }), sp('BOWL', { priceCr: 5.5, isOverseas: true })];

  it('totals players, overseas, spend and purse', () => {
    expect(getTeamStats(squad, 120)).toEqual({ totalPlayers: 2, overseasPlayers: 1, totalSpentCr: 15.5, remainingPurseCr: 104.5 });
  });

  it('applies trade cash adjustments and can go negative (for validation)', () => {
    expect(getTeamStats(squad, 120, 2).remainingPurseCr).toBe(106.5);
    expect(getTeamStats(squad, 10).remainingPurseCr).toBe(-5.5);
  });

  it('handles an empty squad', () => {
    expect(getTeamStats([], 120)).toEqual({ totalPlayers: 0, overseasPlayers: 0, totalSpentCr: 0, remainingPurseCr: 120 });
  });

  it('avoids floating-point noise', () => {
    const s = [sp('BAT', { priceCr: 0.1 }), sp('BAT', { priceCr: 0.2 })];
    expect(getTeamStats(s, 1).remainingPurseCr).toBe(0.7);
  });
});

describe('groupByRole / sortSquad', () => {
  const squad = [sp('BOWL', { priceCr: 1 }), sp('BAT', { priceCr: 2 }), sp('BAT', { priceCr: 9 }), sp('WK', { priceCr: 3 })];

  it('groups every role and sorts by price', () => {
    const g = groupByRole(squad);
    expect(g.BAT.map((p) => p.priceCr)).toEqual([9, 2]);
    expect(g.AR).toEqual([]);
    expect(g.WK).toHaveLength(1);
  });

  it('orders WK → BAT → AR → BOWL', () => {
    expect(sortSquad(squad).map((p) => p.role)).toEqual(['WK', 'BAT', 'BAT', 'BOWL']);
  });
});
