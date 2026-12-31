import { describe, expect, it } from 'vitest';
import { PLAYERS } from '../data/players';
import { demoRoom } from '../test/helpers';
import { BENCH_SHARE, impactOf, ML_META, rankByModel, rateTeam } from './mlRanking';
import { buildSquad } from './squad';
import { autoPickXI, validateXI } from './xi';

describe('the trained models', () => {
  it('have a prediction for every player in the pool', () => {
    for (const p of PLAYERS) expect(Math.abs(impactOf(p.id).bat) + Math.abs(impactOf(p.id).bowl), p.id).toBeGreaterThan(0);
  });

  it('each did better than the old ratings on seasons they had not seen', () => {
    expect(ML_META.models).toHaveLength(10);
    for (const m of ML_META.models) {
      expect(m.batting, m.name).toBeGreaterThan(ML_META.rating.batting);
      expect(m.bowling, m.name).toBeGreaterThan(ML_META.rating.bowling);
    }
  });

  it('agree with common sense at the extremes', () => {
    expect(impactOf('jasprit-bumrah').bowl).toBeGreaterThan(1);
    expect(impactOf('heinrich-klaasen').bat).toBeGreaterThan(1);
    expect(impactOf('yuzvendra-chahal').bat).toBeLessThan(0);
  });
});

describe('playing time', () => {
  it('is high for regulars and low for players who have all but stopped', () => {
    for (const id of ['virat-kohli', 'heinrich-klaasen', 'shubman-gill']) expect(impactOf(id).play, id).toBeGreaterThan(0.8);
    for (const id of ['amit-mishra', 'umesh-yadav', 'david-warner']) expect(impactOf(id).play, id).toBeLessThan(0.15);
    for (const p of PLAYERS) expect(impactOf(p.id).play).toBeLessThanOrEqual(1);
    expect(ML_META.playingTime).toBeGreaterThan(0.6);
  });

  it('makes a regular worth more than a bigger name who rarely plays', () => {
    const p = demoRoom().participants[0];
    const withPlayer = (id: string) => rateTeam({ ...p, playingXI: undefined, purchases: [{ playerId: id, priceCr: 1 }] }).total;
    expect(withPlayer('virat-kohli')).toBeGreaterThan(5 * withPlayer('david-warner'));
  });
});

describe('rateTeam', () => {
  it('splits the squad into a legal XI and a bench, whose parts add up', () => {
    for (const p of demoRoom().participants) {
      const r = rateTeam(p);
      expect(validateXI(r.xi).valid).toBe(true);
      expect(r.xi.length + r.bench.length).toBe(p.purchases.length);
      expect(r.total).toBeCloseTo(r.xiRuns + r.benchRuns, 9);
      expect(r.xiRuns).toBeCloseTo((1 - BENCH_SHARE) * (r.bat + r.bowl), 9);
    }
  });

  it('rewards a better bench, but far less than a better XI', () => {
    const p = demoRoom().participants[0];
    p.playingXI = rateTeam(p).xi.map((x) => x.id);
    const full = rateTeam(p);
    const noBench = rateTeam({ ...p, purchases: p.purchases.filter((x) => p.playingXI!.includes(x.playerId)) });
    expect(noBench.xiRuns).toBeCloseTo(full.xiRuns, 9);
    expect(noBench.benchRuns).toBe(0);
    expect(full.total).toBeGreaterThan(noBench.total);
    expect(full.benchRuns).toBeLessThan(full.xiRuns / 3);
  });

  it("uses the owner's legal XI, and never picks a weaker one itself", () => {
    const p = demoRoom().participants[0];
    p.playingXI = autoPickXI(buildSquad(p)).map((x) => x.id);
    const mine = rateTeam(p);
    expect(mine.source).toBe('saved');
    const auto = rateTeam({ ...p, playingXI: undefined });
    expect(auto.source).toBe('auto');
    expect(auto.xiRuns).toBeGreaterThanOrEqual(mine.xiRuns - 1e-9);
  });
});

describe('rankByModel', () => {
  it('ranks best first with one vote per model', () => {
    const rows = rankByModel(demoRoom());
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].total).toBeGreaterThanOrEqual(rows[i].total);
    ML_META.models.forEach((_, i) => expect(rows.map((r) => r.votes[i]).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  });

  it('puts teams without a legal XI below, and short squads last without a rank', () => {
    const room = demoRoom();
    room.participants = room.participants.slice(0, 3);
    room.participants[0].purchases = room.participants[0].purchases.slice(0, 5);
    room.participants[1].purchases = PLAYERS.filter((x) => x.role === 'BOWL' && !x.isOverseas).slice(0, 11).map((x) => ({ playerId: x.id, priceCr: 1 }));
    const rows = rankByModel(room);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, null]);
    expect(rows.map((r) => r.valid)).toEqual([true, false, false]);
    expect(rows[1].votes.every((v) => v === 2)).toBe(true);
  });
});
