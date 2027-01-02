import { describe, expect, it } from 'vitest';
import type { AuctionRoom } from '../types/auction';
import { isAiOwner } from './owners';
import { applyCommand, createEmptyRoom, type RoomCommand } from './roomOps';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'Srivas' };
const stranger = { teamId: 'csk' as const, name: 'Stranger' };
const act = (room: AuctionRoom, cmd: RoomCommand, ms = T0) => applyCommand(room, cmd, new Date(ms));
const join = (room: AuctionRoom, who: { teamId: 'csk' | 'mi' | 'rr'; name: string }) => act(room, { type: 'join', ...who });
const withStranger = () => join(createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'KICKED', new Date(T0)), stranger);
const remove = (room: AuctionRoom, actor = host as { teamId: 'rr' | 'csk'; name: string }, who: { teamId: 'rr' | 'csk'; name: string } = stranger, ms = T0) =>
  act(room, { type: 'removePlayer', actor, ...who }, ms);
const owner = (room: AuctionRoom, id: string) => room.participants.find((p) => p.teamId === id)!.ownerName;

describe('removing a player', () => {
  it('opens the team again in the lobby; the same name coming back has to ask the host', () => {
    const room = remove(act(withStranger(), { type: 'say', actor: stranger, text: 'spam' }));
    expect(owner(room, 'csk')).toBe('');
    expect(room.messages).toEqual([]);
    const asked = join(room, { teamId: 'mi', name: ' STRANGER ' });
    expect(owner(asked, 'mi')).toBe('');
    expect(asked.joinRequests).toEqual([{ id: 1, name: 'STRANGER', teamId: 'mi', at: T0 }]);
    expect(owner(join(room, { teamId: 'csk', name: 'Yuva' }), 'csk')).toBe('Yuva');
  });

  it('lets the host accept or decline a request to come back', () => {
    const asked = join(remove(withStranger()), { teamId: 'mi', name: 'Stranger' });
    // Asking twice keeps one request.
    const twice = join(asked, { teamId: 'csk', name: 'stranger' });
    expect(twice.joinRequests!.map((r) => r.teamId)).toEqual(['csk']);
    const id = twice.joinRequests![0].id;
    expect(() => act(twice, { type: 'answerJoin', actor: stranger, requestId: id, accept: true })).toThrow(/Join a team/);
    const declined = act(twice, { type: 'answerJoin', actor: host, requestId: id, accept: false });
    expect(declined.joinRequests).toBeUndefined();
    expect(owner(declined, 'csk')).toBe('');
    const accepted = act(twice, { type: 'answerJoin', actor: host, requestId: id, accept: true });
    expect(owner(accepted, 'csk')).toBe('stranger');
    expect(accepted.removed).toBeUndefined();
    expect(() => act(accepted, { type: 'answerJoin', actor: host, requestId: id, accept: true })).toThrow(/no longer open/);
  });

  it("won't accept into a team someone took meanwhile", () => {
    let room = join(remove(withStranger()), { teamId: 'mi', name: 'Stranger' });
    room = join(room, { teamId: 'mi', name: 'Yuva' });
    expect(() => act(room, { type: 'answerJoin', actor: host, requestId: room.joinRequests![0].id, accept: true })).toThrow(/MI is taken now/);
  });

  it('hands the team to an AI owner during the auction, with its leading bid', () => {
    let room = act(withStranger(), { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80, aiTeams: 0 });
    const c = room.live!.current!;
    room = act(room, { type: 'bid', actor: stranger, playerId: c.playerId }, c.startsAt + 100);
    room = remove(room, host, stranger, c.startsAt + 200);
    expect(isAiOwner(owner(room, 'csk'))).toBe(true);
    expect(room.live!.current!.bids.map((b) => b.teamId)).toEqual(['csk']);
    expect(() => act(room, { type: 'pass', actor: stranger, playerId: c.playerId }, c.startsAt + 300)).toThrow(/Join a team/);
  });

  it('is for the host only, and never removes the host or the wrong person', () => {
    expect(() => remove(withStranger(), stranger, host)).toThrow(/Only the host/);
    expect(() => remove(withStranger(), host, host)).toThrow(/can't be removed/);
    expect(() => remove(withStranger(), host, { teamId: 'csk', name: 'Yuva' })).toThrow(/already left/);
  });

  it('keeps message ids counting, so later messages still show up as new', () => {
    let room = act(withStranger(), { type: 'say', actor: stranger, text: 'spam' });
    room = act(remove(room), { type: 'say', actor: host, text: 'hi' });
    expect(room.messages!.map((m) => m.id)).toEqual([2]);
  });
});

describe('locking the room', () => {
  const lock = (room: AuctionRoom, locked: boolean, actor: typeof host | typeof stranger = host) => act(room, { type: 'lockRoom', actor, locked });

  it('keeps new players out but lets the others back in', () => {
    const room = lock(withStranger(), true);
    expect(() => join(room, { teamId: 'mi', name: 'Yuva' })).toThrow(/locked/);
    expect(owner(join(room, stranger), 'csk')).toBe('Stranger');
    expect(owner(join(lock(room, false), { teamId: 'mi', name: 'Yuva' }), 'mi')).toBe('Yuva');
  });

  it('is for the host only', () => {
    expect(() => lock(withStranger(), true, stranger)).toThrow(/Only the host/);
  });
});

describe('handing over', () => {
  it('goes to a real player, by the host only', () => {
    const room = act(withStranger(), { type: 'makeHost', actor: host, teamId: 'csk' });
    expect(room.hostTeamId).toBe('csk');
    expect(() => act(room, { type: 'lockRoom', actor: host, locked: true })).toThrow(/Only the host/);
    expect(() => act(withStranger(), { type: 'makeHost', actor: host, teamId: 'mi' })).toThrow(/Pick a player/);
    expect(() => act(withStranger(), { type: 'makeHost', actor: stranger, teamId: 'csk' })).toThrow(/Only the host/);
  });
});

describe('chat switch', () => {
  it('silences everyone but the host', () => {
    const room = act(withStranger(), { type: 'setChat', actor: host, on: false });
    expect(() => act(room, { type: 'say', actor: stranger, text: 'hi' })).toThrow(/turned chat off/);
    expect(act(room, { type: 'say', actor: host, text: 'hi' }).messages).toHaveLength(1);
    expect(act(act(room, { type: 'setChat', actor: host, on: true }), { type: 'say', actor: stranger, text: 'hi' }).messages).toHaveLength(1);
  });
});

describe('host tools during the auction', () => {
  const begin = () => act(withStranger(), { type: 'startAuction', actor: host, timerSec: 10, poolSize: 20, aiTeams: 0 });
  const bid = (room: AuctionRoom, who: typeof host | typeof stranger, ms: number) => act(room, { type: 'bid', actor: who, playerId: room.live!.current!.playerId }, ms);
  const tool = (room: AuctionRoom, type: 'closeLot' | 'addTime' | 'undoLast', playerId: string, ms: number, actor: typeof host | typeof stranger = host) => act(room, { type, actor, playerId }, ms);
  const squad = (room: AuctionRoom, id: string) => room.participants.find((p) => p.teamId === id)!.purchases.map((x) => x.playerId);

  it('all refuse other players', () => {
    const room = begin();
    const c = room.live!.current!;
    for (const type of ['closeLot', 'addTime', 'undoLast'] as const) expect(() => tool(room, type, c.playerId, c.startsAt + 100, stranger)).toThrow(/Only the host/);
    expect(() => act(room, { type: 'setChat', actor: stranger, on: false })).toThrow(/Only the host/);
    expect(() => act(room, { type: 'playAgain', actor: stranger })).toThrow(/Only the host/);
  });

  it('sells to the highest bidder at once, or skips a player nobody wants', () => {
    let room = begin();
    const first = room.live!.current!;
    room = tool(bid(room, stranger, first.startsAt + 100), 'closeLot', first.playerId, first.startsAt + 200);
    expect(squad(room, 'csk')).toEqual([first.playerId]);
    const second = room.live!.current!;
    expect(() => tool(room, 'closeLot', second.playerId, second.startsAt - 1)).toThrow(/not opened/);
    room = tool(room, 'closeLot', second.playerId, second.startsAt + 100);
    expect(room.auctionLog![1].soldTo).toBeUndefined();
    // A late tap must not hit the next player.
    expect(() => tool(room, 'closeLot', second.playerId, room.live!.current!.startsAt + 100)).toThrow(/no longer/);
  });

  it("never sells to the host's own team early", () => {
    const room = begin();
    const c = room.live!.current!;
    expect(() => tool(bid(room, host, c.startsAt + 100), 'closeLot', c.playerId, c.startsAt + 200)).toThrow(/own team/);
  });

  it('adds time, up to a minute', () => {
    let room = begin();
    const c = room.live!.current!;
    room = tool(room, 'addTime', c.playerId, c.startsAt);
    expect(room.live!.current!.endsAt).toBe(c.endsAt + 15_000);
    for (let i = 0; i < 3; i++) room = tool(room, 'addTime', c.playerId, c.startsAt);
    expect(room.live!.current!.endsAt).toBe(c.startsAt + 60_000);
    expect(() => tool(room, 'addTime', c.playerId, c.startsAt)).toThrow(/plenty/);
  });

  it('undoes a sale: player, money and all, and tells the room', () => {
    let room = begin();
    const c = room.live!.current!;
    room = tool(bid(room, stranger, c.startsAt + 100), 'closeLot', c.playerId, c.startsAt + 200);
    const onBlock = room.live!.current!.playerId;
    room = tool(room, 'undoLast', c.playerId, c.startsAt + 300);
    expect(squad(room, 'csk')).toEqual([]);
    expect(room.auctionLog).toEqual([]);
    expect(room.live!.current!.playerId).toBe(onBlock);
    expect(room.live!.queue[0].playerId).toBe(c.playerId);
    expect(room.messages![room.messages!.length - 1].text).toMatch(/undone/);
    expect(() => tool(room, 'undoLast', c.playerId, c.startsAt + 400)).toThrow(/no longer the last/);
  });

  it('plays again with the same people', () => {
    let room = begin();
    expect(() => act(room, { type: 'playAgain', actor: host })).toThrow(/Finish/);
    const c = room.live!.current!;
    room = act(bid(room, stranger, c.startsAt + 100), { type: 'stopAuction', actor: host }, c.startsAt + 200);
    room = act(room, { type: 'playAgain', actor: host }, c.startsAt + 300);
    expect(room.status).toBe('lobby');
    expect([owner(room, 'rr'), owner(room, 'csk'), owner(room, 'mi')]).toEqual(['Srivas', 'Stranger', '']);
    expect(squad(room, 'csk')).toEqual([]);
    expect(act(room, { type: 'startAuction', actor: host, timerSec: 10, poolSize: 20, aiTeams: 2 }, c.startsAt + 400).live!.state).toBe('running');
  });
});
