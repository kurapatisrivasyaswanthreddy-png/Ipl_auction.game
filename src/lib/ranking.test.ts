import { describe, expect, it } from 'vitest';
import { PLAYERS } from '../data/players';
import { demoRoom } from '../test/helpers';
import { rankRoom, resolveXI } from './ranking';
import { buildSquad } from './squad';
import { autoPickXI } from './xi';
import { applyTrade } from './trade';

describe('rankRoom', () => {
  const { ranked, unranked } = rankRoom(demoRoom());

  it('ranks every team with a full squad, 1..n', () => {
    expect(ranked).toHaveLength(10);
    expect(unranked).toHaveLength(0);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('is sorted by score, highest first', () => {
    for (let i = 1; i < ranked.length; i++) expect(ranked[i - 1].score.total).toBeGreaterThanOrEqual(ranked[i].score.total);
  });

  it('gives every team reasons, including a not-scored franchise record', () => {
    for (const r of ranked) {
      expect(r.reasons.length, r.team.id).toBeGreaterThanOrEqual(2);
      expect(r.reasons.some((x) => x.tone === 'info' && x.text.startsWith('Franchise record (not scored)'))).toBe(true);
    }
  });

  it('explains #1 vs #2 and every other team vs the team above', () => {
    expect(ranked[0].reasons[0].text).toMatch(new RegExp(`clear of ${ranked[1].team.shortName}`));
    for (let i = 1; i < ranked.length; i++) expect(ranked[i].reasons[0].text).toMatch(new RegExp(`behind ${ranked[i - 1].team.shortName}`));
  });

  it('quotes real stats for batting/bowling leaders', () => {
    const texts = ranked.flatMap((r) => r.reasons.map((x) => x.text));
    expect(texts.some((t) => /\(\d+ runs @ SR [\d.]+ in \d{4}\)/.test(t))).toBe(true);
    expect(texts.some((t) => /\(\d+ wkts, econ [\d.]+ in \d{4}\)/.test(t))).toBe(true);
  });

  it('is deterministic', () => {
    const again = rankRoom(demoRoom()).ranked.map((r) => `${r.team.id}:${r.score.total}`);
    expect(again).toEqual(ranked.map((r) => `${r.team.id}:${r.score.total}`));
  });
});

describe('saved vs auto XI', () => {
  it('uses a valid saved XI and labels it', () => {
    const room = demoRoom();
    const csk = room.participants.find((p) => p.teamId === 'csk')!;
    csk.playingXI = autoPickXI(buildSquad(csk)).map((p) => p.id);
    const entry = rankRoom(room).ranked.find((r) => r.team.id === 'csk')!;
    expect(entry.source).toBe('saved');
    expect(entry.reasons.some((r) => /auto-picked/.test(r.text))).toBe(false);
  });

  it('falls back to auto XI with a note when a trade broke the saved XI', () => {
    const room = demoRoom();
    const csk = room.participants.find((p) => p.teamId === 'csk')!;
    csk.playingXI = autoPickXI(buildSquad(csk)).map((p) => p.id);
    const moved = csk.playingXI[0];
    applyTrade(room, { fromTeamId: 'csk', toTeamId: 'mi', offeredPlayerIds: [moved], requestedPlayerIds: [], cashCr: 0 });
    const entry = rankRoom(room).ranked.find((r) => r.team.id === 'csk')!;
    expect(entry.source).toBe('auto');
    expect(entry.reasons.some((r) => /no longer valid after a trade/.test(r.text))).toBe(true);
  });

  it('ignores an illegal saved XI', () => {
    const room = demoRoom();
    const csk = room.participants.find((p) => p.teamId === 'csk')!;
    csk.playingXI = buildSquad(csk).filter((p) => p.role !== 'WK').slice(0, 11).map((p) => p.id);
    expect(resolveXI(csk)!.source).toBe('auto');
  });
});

describe('edge cases', () => {
  it('lists teams with fewer than 11 players as unranked', () => {
    const room = demoRoom();
    room.participants[0].purchases = room.participants[0].purchases.slice(0, 10);
    const { ranked, unranked } = rankRoom(room);
    expect(ranked).toHaveLength(9);
    expect(unranked[0]).toMatchObject({ squadSize: 10 });
  });

  it('handles an empty room', () => {
    const room = demoRoom();
    for (const p of room.participants) p.purchases = [];
    expect(rankRoom(room)).toEqual({ ranked: [], unranked: expect.any(Array) });
  });

  it('never claims a negative lead over a team whose XI is illegal', () => {
    const room = demoRoom();
    room.participants = room.participants.slice(0, 2);
    // Eleven strong bowlers: no keeper, so illegal however high it scores.
    const bowlers = PLAYERS.filter((p) => p.role === 'BOWL' && !p.isOverseas).slice(0, 11);
    room.participants[1].purchases = bowlers.map((p) => ({ playerId: p.id, priceCr: 1 }));
    const { ranked } = rankRoom(room);
    expect(ranked.map((r) => r.valid)).toEqual([true, false]);
    expect(ranked[0].reasons[0].text).toMatch(/only team with a legal XI/);
    expect(ranked[1].reasons[0].text).toMatch(/can't make a legal XI, so it ranks below every team that can/);
    expect(ranked[1].reasons[1].text).toMatch(/Closest XI breaks a rule: include at least one wicketkeeper/);
    // No praise compared with teams that follow the rules, however good the bowlers are.
    expect(ranked[1].reasons.some((r) => /in the room|-best/.test(r.text))).toBe(false);
    expect(ranked[0].reasons.some((r) => /Best batting unit/.test(r.text))).toBe(true);
  });

  it("doesn't claim a lead when no team has a legal XI, and hides unplayed teams", () => {
    const room = demoRoom();
    const bowlers = PLAYERS.filter((p) => p.role === 'BOWL' && !p.isOverseas).slice(0, 22);
    room.participants.forEach((p, i) => {
      p.purchases = i < 2 ? bowlers.slice(i * 11, i * 11 + 11).map((x) => ({ playerId: x.id, priceCr: 1 })) : [];
      if (i > 2) p.ownerName = '';
    });
    const { ranked, unranked } = rankRoom(room);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].reasons[0].text).toBe("This squad can't make a legal XI. A trade could fix it.");
    expect(ranked[0].reasons.some((r) => /Top of the table/.test(r.text))).toBe(false);
    expect(unranked).toHaveLength(1);
  });

  it('handles a single ranked team without comparison text', () => {
    const room = demoRoom();
    for (const p of room.participants.slice(1)) p.purchases = [];
    const { ranked } = rankRoom(room);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].reasons.some((r) => /clear of|behind/.test(r.text))).toBe(false);
  });
});
