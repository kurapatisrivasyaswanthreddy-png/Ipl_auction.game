import { describe, expect, it } from 'vitest';
import { getPlayer } from '../data/players';
import { demoRoom } from '../test/helpers';
import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';
import { buildSquad, getTeamStats } from './squad';
import { applyTrade, previewTrade, validateTrade, type TradeDraft } from './trade';

const draft = (d: Partial<TradeDraft>): TradeDraft => ({
  fromTeamId: 'csk',
  toTeamId: 'mi',
  offeredPlayerIds: [],
  requestedPlayerIds: [],
  cashCr: 0,
  ...d,
});

const stats = (room: AuctionRoom, id: TeamId) => {
  const p = room.participants.find((x) => x.teamId === id)!;
  return getTeamStats(buildSquad(p), room.purseCr, p.purseAdjustmentCr ?? 0);
};

describe('validateTrade', () => {
  const room = demoRoom();

  it('accepts a simple swap', () => {
    expect(validateTrade(room, draft({ offeredPlayerIds: ['shivam-dube'], requestedPlayerIds: ['tilak-varma'] }))).toEqual([]);
  });

  it('accepts a one-way move and cash-only sweeteners on top', () => {
    expect(validateTrade(room, draft({ offeredPlayerIds: ['ms-dhoni'], cashCr: -1 }))).toEqual([]);
  });

  it('rejects trading with yourself', () => {
    expect(validateTrade(room, draft({ toTeamId: 'csk', offeredPlayerIds: ['ms-dhoni'] }))[0]).toMatch(/different team/);
  });

  it('rejects an empty trade (cash alone is not a trade)', () => {
    expect(validateTrade(room, draft({ cashCr: 5 }))[0]).toMatch(/at least one player/);
  });

  it('rejects players the team does not own', () => {
    const issues = validateTrade(room, draft({ offeredPlayerIds: ['jasprit-bumrah'] }));
    expect(issues[0]).toMatch(/Jasprit Bumrah is no longer in CSK/);
  });

  it('rejects a team that is not in the room', () => {
    expect(validateTrade(room, draft({ toTeamId: 'xyz' as TeamId, offeredPlayerIds: ['ms-dhoni'] }))[0]).toMatch(/in this room/);
  });

  it('rejects NaN cash', () => {
    expect(validateTrade(room, draft({ offeredPlayerIds: ['ms-dhoni'], cashCr: NaN }))[0]).toMatch(/not a number/);
  });

  it('blocks trades a team cannot afford', () => {
    const issues = validateTrade(room, draft({ offeredPlayerIds: ['shivam-dube'], requestedPlayerIds: ['tilak-varma'], cashCr: 15 }));
    expect(issues).toContain("CSK can't afford this (short by 3.50 Cr)");
  });

  it('blocks exceeding the overseas limit', () => {
    const r = demoRoom();
    r.maxOverseas = 5; // CSK has 5, KKR has 6
    const issues = validateTrade(r, draft({ toTeamId: 'kkr', requestedPlayerIds: ['sunil-narine'] }));
    expect(issues.some((i) => /CSK would have 6 overseas/.test(i))).toBe(true);
  });

  it('blocks exceeding the squad limit', () => {
    const r = demoRoom();
    r.maxSquadSize = 17; // CSK already has 17
    const issues = validateTrade(r, draft({ requestedPlayerIds: ['rohit-sharma'] }));
    expect(issues).toContain('CSK would exceed the 17-player squad limit');
  });
});

describe('previewTrade / applyTrade', () => {
  it('previews purse and squad changes for both sides', () => {
    const room = demoRoom();
    const d = draft({ offeredPlayerIds: ['shivam-dube'], requestedPlayerIds: ['tilak-varma'], cashCr: 2 });
    const pv = previewTrade(room, d)!;
    expect(pv.from.remainingPurseCr).toBe(9.5); // 7.50 + 12 − 8 − 2
    expect(pv.to.remainingPurseCr).toBe(6.3); // 8.30 − 12 + 8 + 2
    expect(pv.from.totalPlayers).toBe(17);
  });

  it('moves players and cash, conserving room totals', () => {
    const room = demoRoom();
    const before = stats(room, 'csk').remainingPurseCr + stats(room, 'mi').remainingPurseCr;
    applyTrade(room, draft({ offeredPlayerIds: ['shivam-dube', 'ms-dhoni'], requestedPlayerIds: ['tilak-varma'], cashCr: -1.5 }));
    const csk = room.participants.find((p) => p.teamId === 'csk')!;
    const mi = room.participants.find((p) => p.teamId === 'mi')!;
    expect(csk.purchases.some((p) => p.playerId === 'tilak-varma')).toBe(true);
    expect(mi.purchases.some((p) => p.playerId === 'shivam-dube')).toBe(true);
    expect(mi.purchases.some((p) => p.playerId === 'ms-dhoni')).toBe(true);
    expect(csk.purseAdjustmentCr).toBe(1.5);
    expect(mi.purseAdjustmentCr).toBe(-1.5);
    const after = stats(room, 'csk').remainingPurseCr + stats(room, 'mi').remainingPurseCr;
    expect(after).toBeCloseTo(before, 6);
  });

  it('keeps a saved XI (it becomes stale) so the owner can be told', () => {
    const room = demoRoom();
    const csk = room.participants.find((p) => p.teamId === 'csk')!;
    csk.playingXI = ['shivam-dube', 'ms-dhoni'];
    applyTrade(room, draft({ offeredPlayerIds: ['shivam-dube'], requestedPlayerIds: ['tilak-varma'] }));
    expect(csk.playingXI).toEqual(['shivam-dube', 'ms-dhoni']);
    expect(getPlayer('shivam-dube')).toBeDefined();
  });
});
