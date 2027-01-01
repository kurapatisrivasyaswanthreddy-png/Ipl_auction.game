import { describe, expect, it } from 'vitest';
import { getPlayer } from '../data/players';
import { formatCr, headlineStat, normaliseRoomCode, statLine } from './format';
import { sp } from '../test/helpers';

describe('formatCr', () => {
  it('always shows two decimals', () => {
    expect(formatCr(13)).toBe('13.00 Cr');
    expect(formatCr(0.3)).toBe('0.30 Cr');
    expect(formatCr(16.35)).toBe('16.35 Cr');
    expect(formatCr(-3.5)).toBe('-3.50 Cr');
  });
});

describe('normaliseRoomCode', () => {
  it.each([
    ['dmjdlb', 'DMJDLB'],
    ['zz-99xxQ', 'ZZ99XX'],
    ['  ab c1 ', 'ABC1'],
    ['!!!', ''],
    ['ABCDEFGH', 'ABCDEF'],
    ['https://auction-arena-ipl.netlify.app/room/VDBKVT?team=rr', 'VDBKVT'],
    ['Join my auction: https://auction-arena-ipl.netlify.app/room/vdbkvt', 'VDBKVT'],
    ['Join my IPL auction "Sunday" on Auction Arena. Room code VDBKVT', 'VDBKVT'],
  ])('%s → %s', (input, out) => expect(normaliseRoomCode(input)).toBe(out));
});

describe('stat lines', () => {
  it('uses runs for batters and wickets for bowlers', () => {
    expect(statLine(getPlayer('virat-kohli')!)).toMatch(/^\d{4}: \d+ runs, SR [\d.]+$/);
    expect(statLine(getPlayer('jasprit-bumrah')!)).toMatch(/^\d{4}: \d+ wkts, econ \d+\.\d{2}$/);
  });

  it('returns null / empty for players without stats', () => {
    expect(statLine(sp('BAT'))).toBeNull();
    expect(headlineStat(sp('BOWL'), 'bowl')).toBe('');
  });
});

describe('past players', () => {
  it('show their whole IPL career, not their last season', () => {
    expect(statLine(getPlayer('chris-gayle')!)).toMatch(/^IPL 141 matches: 4965 runs, SR 1\d\d/);
    expect(statLine(getPlayer('virat-kohli')!)).toMatch(/^2026: /);
    expect(headlineStat(getPlayer('lasith-malinga')!, 'bowl')).toMatch(/170 wkts.* in his IPL career/);
  });
});
