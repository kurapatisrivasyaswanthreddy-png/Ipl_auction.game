import { describe, expect, it } from 'vitest';
import { demoRoom, legalXI, sp } from '../test/helpers';
import { buildSquad } from './squad';
import { autoPickXI, orderXI, scoreXI, validateXI, XI_RULES } from './xi';

describe('validateXI', () => {
  it('accepts a legal XI', () => {
    const v = validateXI(legalXI());
    expect(v.valid).toBe(true);
    expect(v.issues).toEqual([]);
  });

  it('needs exactly 11', () => {
    expect(validateXI(legalXI().slice(0, 10)).issues).toContain('Pick 1 more player');
    expect(validateXI([...legalXI(), sp('BAT')]).issues[0]).toMatch(/Remove 1/);
    expect(validateXI([]).valid).toBe(false);
  });

  it('caps overseas at 4', () => {
    const xi = legalXI().map((p, i) => (i < 5 ? { ...p, isOverseas: true } : { ...p, isOverseas: false }));
    expect(validateXI(xi).issues).toContain('Max 4 overseas players (5 picked)');
  });

  it('requires a wicketkeeper', () => {
    const xi = legalXI();
    xi[0] = sp('BAT');
    expect(validateXI(xi).issues).toContain('Include at least one wicketkeeper');
  });

  it('requires 5 bowling options', () => {
    const xi = legalXI();
    xi[7] = sp('BAT');
    xi[8] = sp('BAT');
    expect(validateXI(xi).issues).toContain('Need at least 5 bowling options (4 picked)');
  });

  it('reports several problems at once', () => {
    expect(validateXI(Array.from({ length: 11 }, () => sp('BAT'))).issues).toHaveLength(2);
  });
});

describe('scoreXI', () => {
  it('stays within 0–100 and weights components', () => {
    const s = scoreXI(legalXI());
    for (const k of ['total', 'batting', 'bowling', 'balance'] as const) {
      expect(s[k]).toBeGreaterThanOrEqual(0);
      expect(s[k]).toBeLessThanOrEqual(100);
    }
    expect(s.total).toBeCloseTo(0.42 * s.batting + 0.42 * s.bowling + 0.16 * s.balance, 6);
  });

  it('rewards a better player', () => {
    const base = legalXI();
    const better = base.map((p, i) => (i === 1 ? { ...p, batting: 95 } : p));
    expect(scoreXI(better).total).toBeGreaterThan(scoreXI(base).total);
  });

  it('penalises too few bowling options in balance', () => {
    const xi = legalXI();
    xi[7] = sp('BAT');
    xi[8] = sp('BAT');
    expect(scoreXI(xi).balance).toBeLessThan(scoreXI(legalXI()).balance);
  });

  it('sums the XI cost', () => {
    expect(scoreXI(legalXI()).costCr).toBe(11);
  });
});

describe('autoPickXI', () => {
  it('picks a legal XI for every demo team', () => {
    for (const p of demoRoom().participants) {
      const squad = buildSquad(p);
      const xi = autoPickXI(squad);
      expect(xi, p.teamId).toHaveLength(XI_RULES.size);
      expect(validateXI(xi).issues, p.teamId).toEqual([]);
      expect(new Set(xi.map((x) => x.id)).size).toBe(11);
      for (const x of xi) expect(squad).toContain(x);
    }
  });

  it('beats or equals a naive "top 11 by rating" pick', () => {
    const squad = buildSquad(demoRoom().participants[0]);
    const naive = [...squad].sort((a, b) => Math.max(b.batting, b.bowling) - Math.max(a.batting, a.bowling)).slice(0, 11);
    const auto = autoPickXI(squad);
    if (validateXI(naive).valid) expect(scoreXI(auto).total).toBeGreaterThanOrEqual(scoreXI(naive).total - 1e-9);
  });

  it('respects the overseas cap even when overseas players are best', () => {
    const squad = [...legalXI(), ...Array.from({ length: 6 }, () => sp('BAT', { isOverseas: true, batting: 99 }))];
    const xi = autoPickXI(squad);
    expect(xi.filter((p) => p.isOverseas).length).toBeLessThanOrEqual(4);
    expect(validateXI(xi).valid).toBe(true);
  });

  it('returns the whole squad when it has 11 or fewer', () => {
    const small = legalXI().slice(0, 9);
    expect(autoPickXI(small)).toHaveLength(9);
  });

  it('orders by batting strength', () => {
    const ordered = orderXI(legalXI());
    for (let i = 1; i < ordered.length; i++) expect(ordered[i - 1].batting).toBeGreaterThanOrEqual(ordered[i].batting);
  });
});
