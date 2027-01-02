import { describe, expect, it } from 'vitest';
import { ACTIVE_PLAYERS, PLAYERS } from '../data/players';
import { rankRoom } from '../lib/ranking';
import type { AuctionRoom } from '../types/auction';
import { bidStatus, INTERLUDE_MS, lastResultText } from './liveAuction';
import { applyCommand, createEmptyRoom, RoomError, settleRoom, type RoomCommand } from './roomOps';

const T0 = 1_800_000_000_000;
const at = (ms: number) => new Date(T0 + ms);
const host = { teamId: 'rr' as const, name: 'Srivas' };
const friend = { teamId: 'csk' as const, name: 'Yuva' };

function roomWithTwoPlayers(): AuctionRoom {
  let room = createEmptyRoom({ roomName: 'Live', hostName: 'Srivas', teamId: 'rr' }, 'LIVEAA', at(0));
  room = applyCommand(room, { type: 'join', teamId: 'csk', name: 'Yuva' }, at(0));
  return room;
}

function started(timerSec = 10, poolSize = 80): AuctionRoom {
  return applyCommand(roomWithTwoPlayers(), { type: 'startAuction', actor: host, timerSec, poolSize, players: 'current' }, at(0));
}

const cmd = (room: AuctionRoom, c: RoomCommand, ms: number) => applyCommand(room, c, at(ms));
const bid = (room: AuctionRoom, actor: typeof host | typeof friend, ms: number) =>
  cmd(room, { type: 'bid', actor, playerId: room.live!.current!.playerId }, ms);
const expectRuleError = (fn: () => unknown, msg: RegExp) => {
  expect(fn).toThrow(RoomError);
  expect(fn).toThrow(msg);
};

describe('starting', () => {
  it('only the host can start, and only once', () => {
    const room = roomWithTwoPlayers();
    expectRuleError(() => cmd(room, { type: 'startAuction', actor: friend, timerSec: 10, poolSize: 80 }, 0), /Only the host \(Srivas\)/);
    expectRuleError(() => cmd(room, { type: 'startAuction', actor: { teamId: 'rr', name: 'Impostor' }, timerSec: 10, poolSize: 80 }, 0), /Join a team/);
    const live = started();
    expect(live.status).toBe('live');
    expectRuleError(() => cmd(live, { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80 }, 1), /already started/);
  });

  it('builds the queue from the chosen pool and opens the first lot after a short pause', () => {
    const room = started(10, 80);
    expect(room.live!.queue.length + 1).toBe(80);
    expect(room.live!.current!.set).toBe('Marquee');
    expect(room.live!.current!.startsAt).toBe(T0 + 1500);
    expect(room.live!.current!.endsAt).toBe(T0 + 1500 + 10_000);
  });

  it('auctions all-time players unless the host asks for current ones', () => {
    const lots = (players?: 'all' | 'current') => {
      const room = cmd(roomWithTwoPlayers(), { type: 'startAuction', actor: host, timerSec: 10, poolSize: PLAYERS.length, players }, 0);
      return [room.live!.current!.playerId, ...room.live!.queue.map((q) => q.playerId)];
    };
    expect(lots()).toHaveLength(PLAYERS.length);
    expect(lots()).toContain('chris-gayle');
    expect(lots('current')).toHaveLength(ACTIVE_PLAYERS.length);
    expect(lots('current')).not.toContain('chris-gayle');
  });

  it('rejects a timer that is not offered', () => {
    expectRuleError(() => cmd(roomWithTwoPlayers(), { type: 'startAuction', actor: host, timerSec: 7, poolSize: 80 }, 0), /bid timer/);
  });
});

describe('bidding', () => {
  it('opens at base price, then rises by IPL increments, and resets the clock', () => {
    let room = started(10);
    const base = room.live!.current!.basePriceCr;
    expectRuleError(() => bid(room, friend, 500), /Bidding opens in/);
    room = bid(room, friend, 2000);
    expect(room.live!.current!.bids).toEqual([{ teamId: 'csk', priceCr: base }]);
    expect(room.live!.current!.endsAt).toBe(T0 + 2000 + 10_000); // a bid gives a full 10s again
    room = bid(room, host, 9000);
    expect(room.live!.current!.bids[1].priceCr).toBeCloseTo(base + (base < 2 ? 0.1 : 0.2), 6);
    expect(room.live!.current!.endsAt).toBe(T0 + 9000 + 10_000);
  });

  it("won't let you outbid yourself or bid for someone else's team", () => {
    let room = bid(started(), friend, 2000);
    expectRuleError(() => bid(room, friend, 2500), /highest bidder/);
    expectRuleError(() => bid(room, { teamId: 'mi', name: 'Nobody' } as never, 2500), /Join a team/);
    room = bid(room, host, 3000);
    expect(room.live!.current!.bids).toHaveLength(2);
  });

  it('rejects a bid for a player who is no longer on the block', () => {
    const room = started();
    expectRuleError(() => cmd(room, { type: 'bid', actor: friend, playerId: 'virat-kohli-nope' }, 2000), /bidding on that player has closed/);
  });

  it('never charges more than the price on the button when two teams tap together', () => {
    let room = started();
    const { playerId, basePriceCr } = room.live!.current!;
    const tap = (actor: typeof host | typeof friend, ms: number) => cmd(room, { type: 'bid', actor, playerId, priceCr: basePriceCr }, ms);
    room = tap(host, 2000);
    expectRuleError(() => tap(friend, 2000), /RR bid first\. The next bid is/);
    expect(room.live!.current!.bids).toHaveLength(1);
  });

  it('stops a team that cannot afford the next bid', () => {
    let room = started();
    room.participants.find((p) => p.teamId === 'csk')!.purseAdjustmentCr = -119; // 1 Cr left
    room = bid(room, host, 2000); // host opens at base (2 Cr for marquee)
    const s = bidStatus(room, 'csk', T0 + 2500);
    expect(s.ok).toBe(false);
    expect(s.reason).toMatch(/Not enough purse \(1\.00 Cr left\)/);
  });
});

describe('trading while bidding', () => {
  it("won't let the leading team trade away the money it has bid", () => {
    let room = started();
    const rr = room.participants.find((p) => p.teamId === 'rr')!;
    rr.purchases = [{ playerId: 'ms-dhoni', priceCr: 4 }];
    room = bid(room, host, 2000); // leads at 2 Cr, 116 Cr left before that
    const offer = (cashCr: number): RoomCommand => ({ type: 'proposeTrade', draft: { fromTeamId: 'rr', toTeamId: 'csk', offeredPlayerIds: ['ms-dhoni'], requestedPlayerIds: [], cashCr } });
    expectRuleError(() => cmd(room, offer(119), 2500), /short by 1\.00 Cr\) while leading the bidding for/);
    expect(cmd(room, offer(118), 2500).trades).toHaveLength(1);
  });
});

describe('the clock', () => {
  it('sells to the last bidder when time runs out and opens the next player', () => {
    let room = started(10);
    const playerId = room.live!.current!.playerId;
    room = bid(room, friend, 2000);
    room = bid(room, host, 3000); // deadline 13s
    expect(settleRoom(room, at(12_999))).toBeNull(); // not yet
    const after = settleRoom(room, at(13_000))!;
    expect(after.version).toBe(room.version! + 1);
    expect(after.participants.find((p) => p.teamId === 'rr')!.purchases).toEqual([{ playerId, priceCr: after.auctionLog![0].priceCr }]);
    expect(after.auctionLog![0]).toMatchObject({ lot: 1, playerId, soldTo: 'rr' });
    expect(after.live!.current!.lot).toBe(2);
    expect(after.live!.current!.startsAt).toBe(T0 + 13_000 + INTERLUDE_MS);
    expect(lastResultText(after)).toMatch(/sold to RR for/);
  });

  it('marks a player unsold when nobody bids', () => {
    const room = started(5);
    const after = settleRoom(room, at(1500 + 5000))!;
    expect(after.auctionLog![0].soldTo).toBeUndefined();
    expect(lastResultText(after)).toMatch(/goes unsold/);
  });

  it('closes at most one lot per check, so an idle room does not race through players', () => {
    const room = started(5);
    const after = settleRoom(room, at(10 * 60_000))!; // 10 minutes later
    expect(after.auctionLog).toHaveLength(1);
    expect(after.live!.current!.endsAt).toBeGreaterThan(T0 + 10 * 60_000);
  });

  it('a late bid cannot land on the next player', () => {
    const room = bid(started(5), friend, 2000); // deadline 7s
    expectRuleError(() => cmd(room, { type: 'bid', actor: host, playerId: room.live!.current!.playerId }, 7500), /bidding on that player has closed/);
  });
});

describe('pause, timer and stop', () => {
  it('pause freezes the clock and resume gives the time back (at least 5s)', () => {
    let room = bid(started(10), friend, 2000); // deadline 12s
    room = cmd(room, { type: 'pauseAuction', actor: host }, 3000);
    expect(settleRoom(room, at(60_000))).toBeNull(); // paused: nothing closes
    expectRuleError(() => bid(room, host, 4000), /Paused by the host/);
    room = cmd(room, { type: 'resumeAuction', actor: host }, 60_000);
    expect(room.live!.current!.endsAt).toBe(T0 + 12_000 + 57_000); // the 9s left are given back
    expectRuleError(() => cmd(room, { type: 'pauseAuction', actor: friend }, 61_000), /Only the host/);
  });

  it('the host can change the timer mid-auction', () => {
    const room = cmd(started(10), { type: 'setTimer', actor: host, timerSec: 30 }, 2000);
    expect(room.live!.timerSec).toBe(30);
  });

  it('stop sells the player on the block if there are bids, ends the auction and ranks teams', () => {
    let room = started(10, 160);
    // Each team buys players by bidding once, then letting time run out.
    // (Times here are absolute: they come from the room's own timestamps.)
    const abs = (ms: number) => new Date(ms);
    let t = 0;
    for (let i = 0; i < 24; i++) {
      const buyer = i % 2 ? host : friend;
      t = room.live!.current!.startsAt + 100;
      room = applyCommand(room, { type: 'bid', actor: buyer, playerId: room.live!.current!.playerId }, abs(t));
      room = settleRoom(room, abs(room.live!.current!.endsAt))!;
    }
    t = room.live!.current!.startsAt + 100;
    room = applyCommand(room, { type: 'bid', actor: host, playerId: room.live!.current!.playerId }, abs(t));
    room = applyCommand(room, { type: 'stopAuction', actor: host }, abs(t + 500));
    expect(room.status).toBe('completed');
    expect(room.live!.state).toBe('ended');
    expect(room.auctionLog!.length).toBe(25);
    expect(room.auctionLog![24].soldTo).toBe('rr');
    const { ranked } = rankRoom(room);
    expect(ranked.map((r) => r.team.id).sort()).toEqual(['csk', 'rr']);
    expectRuleError(() => applyCommand(room, { type: 'stopAuction', actor: host }, abs(t + 1000)), /already ended/);
  });

  it('ends by itself when the pool runs out', () => {
    let room = cmd(roomWithTwoPlayers(), { type: 'startAuction', actor: host, timerSec: 5, poolSize: 20, secondRound: false }, 0);
    for (let i = 0; i < 20; i++) room = settleRoom(room, new Date(room.live!.current!.endsAt))!;
    expect(room.live!.state).toBe('ended');
    expect(room.status).toBe('completed');
    expect(room.auctionLog).toHaveLength(20);
  });

  it('starting empties squads and trades left over from before', () => {
    const room = roomWithTwoPlayers();
    room.participants[0].purchases = [{ playerId: 'virat-kohli', priceCr: 10 }];
    const live = cmd(room, { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80 }, 0);
    expect(live.participants.every((p) => p.purchases.length === 0)).toBe(true);
  });
});
