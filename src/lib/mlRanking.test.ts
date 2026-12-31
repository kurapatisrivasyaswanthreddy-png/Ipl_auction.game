import { describe, expect, it } from 'vitest';
import { getPlayer, PLAYERS } from '../data/players';
import { demoRoom } from '../test/helpers';
import { impactOf, ML_META, mlScore, rankByModel } from './mlRanking';
import { buildSquad } from './squad';
import { autoPickXI, validateXI } from './xi';

describe('the trained model', () => {
  it('has a prediction for every player in the pool', () => {
    for (const p of PLAYERS) expect(Math.abs(impactOf(p.id).bat) + Math.abs(impactOf(p.id).bowl), p.id).toBeGreaterThan(0);
  });

  it('did better than the app ratings on seasons it had not seen', () => {
    expect(ML_META.bowling.model).toBeGreaterThan(ML_META.bowling.rating);
    expect(ML_META.batting.model).toBeGreaterThan(ML_META.batting.rating);
  });

  it('agrees with common sense at the extremes', () => {
    expect(impactOf('jasprit-bumrah').bowl).toBeGreaterThan(1);
    expect(impactOf('heinrich-klaasen').bat).toBeGreaterThan(1);
    expect(impactOf('yuzvendra-chahal').bat).toBeLessThan(0);
    expect(getPlayer('jasprit-bumrah')).toBeDefined();
  });
});

describe('rankByModel', () => {
  it('ranks full squads best first, around the room average', () => {
    const rows = rankByModel(demoRoom());
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].edge).toBeGreaterThanOrEqual(rows[i].edge);
    expect(rows.reduce((s, r) => s + r.edge, 0)).toBeCloseTo(0, 6);
    for (const r of rows) {
      expect(r.edge).toBeCloseTo(r.batEdge + r.bowlEdge, 6);
      expect(validateXI(r.xi).valid).toBe(true);
    }
  });

  it("uses the owner's legal XI, and its own best XI otherwise", () => {
    const room = demoRoom();
    const p = room.participants[0];
    p.playingXI = autoPickXI(buildSquad(p)).map((x) => x.id);
    const mine = rankByModel(room).find((r) => r.team.id === p.teamId)!;
    expect(mine.source).toBe('saved');
    delete p.playingXI;
    const auto = rankByModel(room).find((r) => r.team.id === p.teamId)!;
    expect(auto.source).toBe('auto');
    expect(mlScore(auto.xi).total).toBeGreaterThanOrEqual(mlScore(mine.xi).total - 1e-9);
  });

  it('puts teams without a legal XI last and skips short squads', () => {
    const room = demoRoom();
    room.participants = room.participants.slice(0, 3);
    room.participants[0].purchases = PLAYERS.filter((x) => x.role === 'BOWL' && !x.isOverseas).slice(0, 11).map((x) => ({ playerId: x.id, priceCr: 1 }));
    room.participants[2].purchases = [];
    const rows = rankByModel(room);
    expect(rows.map((r) => r.valid)).toEqual([true, false]);
    expect(rows[0].edge).toBeCloseTo(0, 6);
  });
});
