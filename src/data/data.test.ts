import { describe, expect, it } from 'vitest';
import { getFranchiseRecord } from './franchises';
import { MOCK_ROOMS } from './mockAuction';
import { getPlayer, PLAYER_DATA_META, PLAYERS } from './players';
import { TEAMS } from './teams';

describe('player pool (Cricsheet-generated)', () => {
  it('has the active-player pool with unique ids', () => {
    expect(PLAYERS.length).toBeGreaterThanOrEqual(300);
    expect(new Set(PLAYERS.map((p) => p.id)).size).toBe(PLAYERS.length);
  });

  it('only includes players active in the configured window', () => {
    const from = PLAYER_DATA_META.activeFrom;
    expect(from).toBe(PLAYER_DATA_META.seasons[1] - 2);
    for (const p of PLAYERS) expect(p.stats!.last.year, p.name).toBeGreaterThanOrEqual(from);
  });

  it('every player has a valid role, ratings in 0–100 and stats', () => {
    for (const p of PLAYERS) {
      expect(['WK', 'BAT', 'AR', 'BOWL']).toContain(p.role);
      expect(p.batting).toBeGreaterThanOrEqual(0);
      expect(p.batting).toBeLessThanOrEqual(100);
      expect(p.bowling).toBeGreaterThanOrEqual(0);
      expect(p.bowling).toBeLessThanOrEqual(100);
      expect(p.stats?.career.m, p.name).toBeGreaterThan(0);
      expect(p.isOverseas).toBe(p.country !== 'India');
    }
  });

  it('has enough keepers and bowlers for 10 legal XIs', () => {
    expect(PLAYERS.filter((p) => p.role === 'WK').length).toBeGreaterThanOrEqual(10);
    expect(PLAYERS.filter((p) => p.bowling >= 45).length).toBeGreaterThanOrEqual(60);
  });

  it('spot-checks real data', () => {
    const kohli = getPlayer('virat-kohli')!;
    expect(kohli.role).toBe('BAT');
    expect(kohli.stats!.career.runs).toBeGreaterThan(8000);
    expect(getPlayer('jasprit-bumrah')!.bowling).toBeGreaterThan(80);
    expect(getPlayer('jos-buttler')!.isOverseas).toBe(true);
  });
});

describe('franchise records', () => {
  it('exist for all 10 teams with sane numbers', () => {
    for (const t of TEAMS) {
      const r = getFranchiseRecord(t.id)!;
      expect(r, t.id).toBeDefined();
      expect(r.wins + r.losses + r.noResult).toBe(r.matches);
      expect(r.winPct).toBeGreaterThan(30);
      expect(r.winPct).toBeLessThan(70);
    }
  });

  it('matches the known title counts', () => {
    expect(getFranchiseRecord('csk')!.titles).toHaveLength(5);
    expect(getFranchiseRecord('mi')!.titles).toHaveLength(5);
    expect(getFranchiseRecord('kkr')!.titles).toEqual([2012, 2014, 2024]);
    expect(getFranchiseRecord('gt')!.titles).toEqual([2022]);
    expect(getFranchiseRecord('pbks')!.titles).toEqual([]);
  });
});

describe('demo room seed', () => {
  const room = MOCK_ROOMS[0];

  it('has all 10 franchises once', () => {
    expect(room.participants.map((p) => p.teamId).sort()).toEqual(TEAMS.map((t) => t.id).sort());
  });

  it('only references players in the pool, each bought once', () => {
    const ids = room.participants.flatMap((p) => p.purchases.map((x) => x.playerId));
    for (const id of ids) expect(getPlayer(id), id).toBeDefined();
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps every team within purse, squad and overseas limits', () => {
    for (const p of room.participants) {
      const spent = p.purchases.reduce((s, x) => s + x.priceCr, 0);
      expect(spent, p.teamId).toBeLessThanOrEqual(room.purseCr);
      expect(p.purchases.length).toBeLessThanOrEqual(room.maxSquadSize);
      const os = p.purchases.filter((x) => getPlayer(x.playerId)!.isOverseas).length;
      expect(os, p.teamId).toBeLessThanOrEqual(room.maxOverseas);
    }
  });
});
