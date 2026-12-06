import { describe, expect, it } from 'vitest';
import type { Player } from '../types/player';
import { matchesPlayerFilter } from './playerFilter';

const sample = (overrides: Partial<Player> = {}): Player => ({
  id: 'p1',
  name: 'Jasprit Bumrah',
  role: 'BOWL',
  country: 'India',
  isOverseas: false,
  batting: 18,
  bowling: 96,
  ...overrides,
});

describe('matchesPlayerFilter', () => {
  it('returns false for undefined players', () => {
    expect(matchesPlayerFilter(undefined, '', 'ALL')).toBe(false);
  });

  it('matches all players when query is empty and role is ALL', () => {
    expect(matchesPlayerFilter(sample(), '', 'ALL')).toBe(true);
    expect(matchesPlayerFilter(sample(), '   ', 'ALL')).toBe(true);
  });

  it('filters by role accurately', () => {
    expect(matchesPlayerFilter(sample({ role: 'BOWL' }), '', 'BOWL')).toBe(true);
    expect(matchesPlayerFilter(sample({ role: 'BOWL' }), '', 'BAT')).toBe(false);
  });

  it('matches case-insensitively on player name and country', () => {
    const overseas = sample({ name: 'Rashid Khan', role: 'BOWL', country: 'Afghanistan', isOverseas: true });
    expect(matchesPlayerFilter(overseas, 'rashid', 'ALL')).toBe(true);
    expect(matchesPlayerFilter(overseas, 'AFGHAN', 'BOWL')).toBe(true);
    expect(matchesPlayerFilter(overseas, 'rashid', 'WK')).toBe(false);
    expect(matchesPlayerFilter(overseas, 'australia', 'ALL')).toBe(false);
  });
});
