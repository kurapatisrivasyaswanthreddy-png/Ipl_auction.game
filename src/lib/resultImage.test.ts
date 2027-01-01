import { describe, expect, it } from 'vitest';
import { createEmptyRoom, createSimulatedRoom } from '../server/roomOps';
import { resultCard } from './resultImage';

describe('result picture', () => {
  const room = createSimulatedRoom('SHARED');

  it('shows every team in ranking order with my playing XI', () => {
    const card = resultCard(room, 'mi', 'https://example.app')!;
    expect(card.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(card.rows.filter((r) => r.mine).map((r) => r.team.id)).toEqual(['mi']);
    expect(card.squad!.team.id).toBe('mi');
    expect(card.squad!.players).toHaveLength(11);
    expect(card.link).toBe('example.app/room/SHARED');
  });

  it('shows the winner to someone who only watched', () => {
    const card = resultCard(room, undefined, 'https://example.app')!;
    expect(card.squad!.team.id).toBe(card.rows[0].team.id);
  });

  it('is not offered before anyone is ranked', () => {
    expect(resultCard(createEmptyRoom({ roomName: '', hostName: 'A', teamId: 'rr' }, 'EMPTYY'), 'rr', 'https://example.app')).toBeNull();
  });
});
