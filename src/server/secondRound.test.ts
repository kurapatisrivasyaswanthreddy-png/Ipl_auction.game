import { describe, expect, it } from 'vitest';
import { getPlayer } from '../data/players';
import { openingPrice } from '../lib/auctionSim';
import { rateTeam } from '../lib/mlRanking';
import { buildSquad, getTeamStats } from '../lib/squad';
import type { AuctionRoom } from '../types/auction';
import { nextAiBid } from './aiBidder';
import { SECOND_ROUND_MAX, SECOND_ROUND_PAUSE_MS, SECOND_ROUND_SET } from './liveAuction';
import { isAiOwner } from './owners';
import { applyCommand, createEmptyRoom, settleRoom } from './roomOps';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'Srivas' };
function start(aiTeams: number, poolSize = 20, code = 'SECOND') {
  const room = createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, code, new Date(T0));
  return applyCommand(room, { type: 'startAuction', actor: host, timerSec: 10, poolSize, aiTeams }, new Date(T0));
}
/** Runs the clock with nobody but the AI teams bidding, until `stop` says so. */
function playOut(room: AuctionRoom, stop: (r: AuctionRoom) => boolean = () => false): { room: AuctionRoom; now: number } {
  let now = T0;
  while (room.live!.state === 'running' && !stop(room)) {
    now = nextAiBid(room)?.at ?? room.live!.current!.endsAt;
    room = settleRoom(room, new Date(now))!;
  }
  return { room, now };
}

describe('second round', () => {
  it('brings unsold players back once, best first, at half price, after a longer pause', () => {
    const { room, now } = playOut(start(0), (r) => !!r.live!.secondRound);
    const c = room.live!.current!;
    expect(c.set).toBe(SECOND_ROUND_SET);
    expect(c.startsAt - now).toBe(SECOND_ROUND_PAUSE_MS);
    expect(c.basePriceCr).toBe(openingPrice(getPlayer(c.playerId)!) / 2);
    expect(room.live!.queue).toHaveLength(19);

    const done = playOut(room).room;
    expect(done.live!.state).toBe('ended');
    expect(done.auctionLog!.map((l) => l.round)).toEqual([...Array(20).fill('main'), ...Array(20).fill('accelerated')]);
  });

  it('lets a person buy one', () => {
    let { room } = playOut(start(0), (r) => !!r.live!.secondRound);
    const c = room.live!.current!;
    room = applyCommand(room, { type: 'bid', actor: host, playerId: c.playerId, priceCr: c.basePriceCr }, new Date(c.startsAt + 100));
    room = settleRoom(room, new Date(room.live!.current!.endsAt))!;
    expect(room.participants.find((p) => p.teamId === 'rr')!.purchases).toEqual([{ playerId: c.playerId, priceCr: c.basePriceCr }]);
  });

  it('is skipped when the host stops the auction', () => {
    const room = applyCommand(start(0), { type: 'stopAuction', actor: host }, new Date(T0 + 5000));
    expect(room.live!.secondRound).toBeUndefined();
    expect(room.status).toBe('completed');
  });

  it('can be switched off by the host', () => {
    const empty = createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'SECOND', new Date(T0));
    const { room } = playOut(applyCommand(empty, { type: 'startAuction', actor: host, timerSec: 10, poolSize: 20, aiTeams: 0, secondRound: false }, new Date(T0)));
    expect(room.auctionLog).toHaveLength(20);
  });

  it('is capped, never sells a player twice, and leaves AI teams legal', () => {
    for (const [ai, pool] of [[5, 80], [9, 160]] as const) {
      const { room } = playOut(start(ai, pool, `RND${ai}AA`));
      expect(room.auctionLog!.filter((l) => l.round === 'accelerated').length).toBeLessThanOrEqual(SECOND_ROUND_MAX);
      const sold = room.auctionLog!.filter((l) => l.soldTo).map((l) => l.playerId);
      expect(new Set(sold).size).toBe(sold.length);
      for (const p of room.participants.filter((x) => isAiOwner(x.ownerName))) {
        expect(rateTeam(p).valid).toBe(true);
        expect(getTeamStats(buildSquad(p), room.purseCr).remainingPurseCr).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
