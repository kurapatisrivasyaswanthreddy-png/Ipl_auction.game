import { describe, expect, it } from 'vitest';
import { PLAYERS } from '../data/players';
import { applyCommand, createEmptyRoom, settleRoom } from '../server/roomOps';
import { demoRoom } from '../test/helpers';
import { liveStandings } from './liveStandings';
import { rankRoom } from './ranking';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'Srivas' };
function lobby() {
  const room = createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'STANDA', new Date(T0));
  return applyCommand(room, { type: 'join', teamId: 'csk', name: 'Yuva' }, new Date(T0));
}

describe('liveStandings', () => {
  it('lists only owned teams, level at zero before the first sale', () => {
    const rows = liveStandings(lobby());
    expect(rows.map((r) => r.team.id).sort()).toEqual(['csk', 'rr']);
    expect(rows.map((r) => [r.place, r.score])).toEqual([[1, 0], [1, 0]]);
  });

  it('moves as soon as a player is sold', () => {
    let room = applyCommand(lobby(), { type: 'startAuction', actor: host, timerSec: 5, poolSize: 80 }, new Date(T0));
    room = applyCommand(room, { type: 'bid', actor: host, playerId: room.live!.current!.playerId }, new Date(T0 + 2000));
    expect(liveStandings(room)[0].score).toBe(0); // a bid is not a sale
    room = settleRoom(room, new Date(T0 + 20_000))!;
    const [first, second] = liveStandings(room);
    expect(first.team.id).toBe('rr');
    expect(first.players).toBe(1);
    expect(first.score).toBeGreaterThan(0);
    expect(first.gain).toBe(first.score);
    expect(second.gain).toBeUndefined();
    expect(second.place).toBe(2);
  });

  it('never drops when a team buys another player', () => {
    const room = demoRoom();
    const p = room.participants[0];
    p.purchases = [];
    let last = 0;
    for (const player of PLAYERS.filter((x) => !x.isOverseas).slice(40, 62)) {
      p.purchases.push({ playerId: player.id, priceCr: 1 });
      const row = liveStandings(room).find((r) => r.team.id === p.teamId)!;
      expect(row.score).toBeGreaterThanOrEqual(last - 1e-9);
      last = row.score;
    }
  });

  it('ends on the same scores as the final ranking', () => {
    const room = demoRoom();
    const final = rankRoom(room).ranked.map((r) => [r.team.id, r.score.total]);
    expect(liveStandings(room).map((r) => [r.team.id, r.score])).toEqual(final);
  });
});
