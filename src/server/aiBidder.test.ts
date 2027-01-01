import { describe, expect, it } from 'vitest';
import { getPlayer, PLAYERS } from '../data/players';
import { TEAMS } from '../data/teams';
import { fairValue } from '../lib/auctionSim';
import { rateTeam } from '../lib/mlRanking';
import { buildSquad, getTeamStats } from '../lib/squad';
import type { AuctionMode, AuctionRoom } from '../types/auction';
import { nextAiBid, nextPrice, withAiBids } from './aiBidder';
import { bidStatus } from './liveAuction';
import { isAiOwner, isJoinable } from './owners';
import { CURRENT_PLAYERS, RETAINED_COST_CR, RETAINED_COUNT, retainedPurchases } from './retained';
import { applyCommand, createEmptyRoom, settleRoom, type RoomCommand } from './roomOps';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'Srivas' };
const friend = { teamId: 'csk' as const, name: 'Yuva' };
const act = (room: AuctionRoom, cmd: RoomCommand, ms: number) => applyCommand(room, cmd, new Date(ms));

function start(opts: { mode?: AuctionMode; aiTeams?: number; poolSize?: number; withFriend?: boolean; code?: string } = {}): AuctionRoom {
  let room = createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, opts.code ?? 'AITEAM', new Date(T0));
  if (opts.withFriend) room = act(room, { type: 'join', ...friend }, T0);
  return act(room, { type: 'startAuction', actor: host, timerSec: 10, poolSize: opts.poolSize ?? 80, mode: opts.mode, aiTeams: opts.aiTeams ?? 5 }, T0);
}
const cur = (room: AuctionRoom) => room.live!.current!;
const pass = (room: AuctionRoom, actor: typeof host | typeof friend, ms: number) => act(room, { type: 'pass', actor, playerId: cur(room).playerId }, ms);

/** Plays to the end with the host passing on everyone. */
function playOut(room: AuctionRoom): AuctionRoom {
  while (room.live!.state === 'running') room = pass(room, host, cur(room).startsAt + 500);
  return room;
}

describe('AI teams', () => {
  it('runs as many unowned teams as the host asked for, and none by default', () => {
    expect(start({ aiTeams: 5 }).participants.filter((p) => isAiOwner(p.ownerName))).toHaveLength(5);
    expect(start({ aiTeams: 99, withFriend: true }).participants.filter((p) => isAiOwner(p.ownerName))).toHaveLength(8);
    const old = act(createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'OLDONE', new Date(T0)), { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80 }, T0);
    expect(old.participants.filter((p) => p.ownerName)).toHaveLength(1);
  });

  it('bids by itself once its moment comes, the same on the phone and the server', () => {
    const room = start();
    const plan = nextAiBid(room)!;
    expect(plan.at).toBeGreaterThan(cur(room).startsAt);
    expect(settleRoom(room, new Date(plan.at - 1))).toBeNull();
    const server = settleRoom(room, new Date(plan.at))!;
    expect(cur(server).bids).toEqual([{ teamId: plan.teamId, priceCr: plan.priceCr }]);
    expect(cur(withAiBids(room, plan.at))).toEqual(cur(server));
    expect(cur(room).bids).toHaveLength(0); // the original is untouched
  });

  it('gives a tie to the person, whose screen had not shown the AI bid yet', () => {
    const room = start();
    const plan = nextAiBid(room)!;
    const bid: RoomCommand = { type: 'bid', actor: host, playerId: cur(room).playerId, priceCr: plan.priceCr };
    expect(cur(act(room, bid, plan.at + 300)).bids).toEqual([{ teamId: 'rr', priceCr: plan.priceCr }]);
    const settled = settleRoom(room, new Date(plan.at))!;
    expect(cur(act(settled, bid, plan.at + 300)).bids).toEqual([{ teamId: 'rr', priceCr: plan.priceCr }]);
  });

  it('also puts the person first when the AI bid jumped past their price', () => {
    let room = start();
    let plan = nextAiBid(room)!;
    const onOffer = () => bidStatus(room, 'rr', cur(room).startsAt).amountCr;
    while (plan.priceCr === onOffer()) {
      room = settleRoom(room, new Date(plan.at))!;
      plan = nextAiBid(room)!;
    }
    const price = onOffer();
    const jumped = settleRoom(room, new Date(plan.at))!;
    const bid: RoomCommand = { type: 'bid', actor: host, playerId: cur(room).playerId, priceCr: price };
    expect(cur(act(jumped, bid, plan.at + 500)).bids.slice(-1)).toEqual([{ teamId: 'rr', priceCr: price }]);
    // Much later the person had time to see it, and a price that was never on offer is refused.
    expect(() => act({ ...jumped, live: { ...jumped.live!, current: { ...cur(jumped), lastBidAt: plan.at - 5000 } } }, bid, plan.at + 1)).toThrow(/bid first/);
    expect(() => act(jumped, { ...bid, priceCr: price - 0.01 }, plan.at + 500)).toThrow(/bid first/);
  });

  it('never breaks the rules and always ends with a legal playing XI', () => {
    const games = [
      { aiTeams: 5, poolSize: 80, code: 'GAMEAA' },
      { aiTeams: 9, poolSize: 160, code: 'GAMEBB' },
      { aiTeams: 9, poolSize: PLAYERS.length, code: 'GAMECC' },
      { aiTeams: 5, poolSize: 80, mode: 'mini' as const, code: 'GAMEDD' },
    ];
    for (const g of games) {
      const room = playOut(start(g));
      for (const p of room.participants.filter((x) => isAiOwner(x.ownerName))) {
        const stats = getTeamStats(buildSquad(p), room.purseCr);
        expect(stats.remainingPurseCr).toBeGreaterThanOrEqual(0);
        expect(stats.totalPlayers).toBeLessThanOrEqual(room.maxSquadSize);
        expect(stats.overseasPlayers).toBeLessThanOrEqual(room.maxOverseas);
        expect(rateTeam(p).valid).toBe(true);
      }
    }
  });

  /** Plays to the end while the host outbids everyone for stars, up to `most` each, once `from` lots are gone. */
  function playStars(room: AuctionRoom, from: number, most: number): AuctionRoom {
    let now = T0;
    while (room.live!.state === 'running') {
      const c = cur(room);
      const plan = nextAiBid(room);
      const mine = room.participants.find((p) => p.teamId === 'rr')!;
      if (plan) {
        now = plan.at;
        room = settleRoom(room, new Date(now))!;
      } else if (c.lot > from && mine.purchases.length < 14 && bidStatus(room, 'rr', Math.max(now, c.startsAt + 1)).ok && nextPrice(c) <= most) {
        now = Math.max(now, c.startsAt) + 1500;
        room = act(room, { type: 'bid', actor: host, playerId: c.playerId }, now);
      } else {
        now = c.endsAt;
        room = settleRoom(room, new Date(now))!;
      }
    }
    return room;
  }

  it('gets every AI team a legal XI even when a person buys up players late in a short auction', () => {
    for (const code of ['EHKQGC', 'GAMEAA', 'GAMEBB', 'GAMECC']) {
      const room = playStars(start({ code }), 12, 12);
      for (const p of room.participants.filter((x) => isAiOwner(x.ownerName))) expect(rateTeam(p).valid).toBe(true);
    }
  });

  it('keeps prices steady: stars late in the auction still cost real money', () => {
    for (const code of ['EHKQGC', 'GAMEAA', 'GAMEBB']) {
      const log = playOut(start({ code })).auctionLog!.filter((l) => l.soldTo);
      const rate = (lots: typeof log) => lots.reduce((s, l) => s + l.priceCr!, 0) / lots.reduce((s, l) => s + fairValue(getPlayer(l.playerId)!), 0);
      const half = Math.floor(log.length / 2);
      expect(rate(log.slice(half))).toBeGreaterThan(0.5 * rate(log.slice(0, half)));
    }
  });

  it('buys most of the overseas stars in a short auction', () => {
    const overseas = playOut(start({ code: 'EHKQGC' })).auctionLog!.filter((l) => getPlayer(l.playerId)!.isOverseas);
    expect(overseas.filter((l) => l.soldTo).length).toBeGreaterThan(0.7 * overseas.length);
  });

  it('lets a friend take over an AI team with its squad mid-auction', () => {
    let room = start();
    for (let i = 0; i < 10; i++) room = pass(room, host, cur(room).startsAt + 500);
    const ai = room.participants.find((p) => isAiOwner(p.ownerName) && p.purchases.length)!;
    const joined = act(room, { type: 'join', teamId: ai.teamId, name: 'Yuva' }, cur(room).startsAt);
    const mine = joined.participants.find((p) => p.teamId === ai.teamId)!;
    expect(mine.ownerName).toBe('Yuva');
    expect(mine.purchases).toEqual(ai.purchases);
  });
});

describe('passing', () => {
  it('settles the player at once when the only person passes', () => {
    const room = start();
    const after = pass(room, host, cur(room).startsAt + 100);
    expect(after.auctionLog).toHaveLength(1);
    expect(after.auctionLog![0].soldTo).toBeDefined();
    expect(cur(after).lot).toBe(2);
  });

  it('waits for every person, and a later bid undoes a pass', () => {
    const room = start({ withFriend: true, aiTeams: 0 });
    const t = cur(room).startsAt;
    let next = pass(room, host, t + 100);
    expect(next.auctionLog).toHaveLength(0);
    next = act(next, { type: 'bid', actor: host, playerId: cur(next).playerId }, t + 200);
    expect(cur(next).passed).toEqual([]);
    next = pass(next, friend, t + 300); // only the leader is left, and no AI team wants him
    expect(next.auctionLog![0].soldTo).toBe('rr');
  });

  it('never sells over a leading person while an AI team still wants the player', () => {
    const room = start({ withFriend: true, aiTeams: 8 });
    const t = cur(room).startsAt;
    const led = act(room, { type: 'bid', actor: host, playerId: cur(room).playerId }, t + 100);
    expect(nextAiBid(led)).not.toBeNull();
    expect(pass(led, friend, t + 200).auctionLog).toHaveLength(0);
  });

  it('is refused for the highest bidder and before bidding opens', () => {
    const room = start({ aiTeams: 0 });
    expect(() => pass(room, host, cur(room).startsAt - 100)).toThrow(/not opened/);
    const led = act(room, { type: 'bid', actor: host, playerId: cur(room).playerId }, cur(room).startsAt + 100);
    expect(() => pass(led, host, cur(room).startsAt + 200)).toThrow(/highest bidder/);
  });
});

describe('mini auction', () => {
  it('gives every franchise ten real players for the same total', () => {
    const all = TEAMS.flatMap((t) => {
      const kept = retainedPurchases(t.id);
      expect(kept).toHaveLength(RETAINED_COUNT);
      expect(kept.reduce((s, p) => s + p.priceCr, 0)).toBeCloseTo(RETAINED_COST_CR, 6);
      expect(kept.every((p) => p.priceCr > 0 && p.retained)).toBe(true);
      const squad = buildSquad({ teamId: t.id, ownerName: '', purchases: kept });
      expect(squad.some((p) => p.role === 'WK')).toBe(true);
      expect(squad.filter((p) => p.isOverseas).length).toBeLessThanOrEqual(4);
      return kept.map((p) => p.playerId);
    });
    expect(new Set(all).size).toBe(all.length);
  });

  it('starts teams with retained players, who are not auctioned again', () => {
    const room = start({ mode: 'mini', poolSize: PLAYERS.length });
    const playing = room.participants.filter((p) => p.ownerName);
    expect(playing.every((p) => p.purchases.length === RETAINED_COUNT)).toBe(true);
    const kept = new Set(playing.flatMap((p) => p.purchases.map((x) => x.playerId)));
    const lots = [cur(room).playerId, ...room.live!.queue.map((q) => q.playerId)];
    expect(lots.some((id) => kept.has(id))).toBe(false);
    expect(lots.every((id) => CURRENT_PLAYERS.some((p) => p.id === id))).toBe(true); // nobody retired
    expect(lots).toHaveLength(CURRENT_PLAYERS.length - kept.size);
    expect(bidStatus(room, 'rr', cur(room).startsAt).ok).toBe(true);
  });

  it('keeps out a team that started without retained players, but not AI teams', () => {
    const room = start({ mode: 'mini' });
    const idle = room.participants.find((p) => !p.ownerName)!;
    const ai = room.participants.find((p) => isAiOwner(p.ownerName))!;
    expect(isJoinable(room, idle)).toBe(false);
    expect(isJoinable(room, ai)).toBe(true);
    expect(() => act(room, { type: 'join', teamId: idle.teamId, name: 'Yuva' }, T0)).toThrow(/AI team instead/);
  });
});
