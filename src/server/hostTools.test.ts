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
  it('opens the team again in the lobby and keeps the same name out', () => {
    const room = remove(act(withStranger(), { type: 'say', actor: stranger, text: 'spam' }));
    expect(owner(room, 'csk')).toBe('');
    expect(room.messages).toEqual([]);
    expect(() => join(room, { teamId: 'mi', name: ' STRANGER ' })).toThrow(/removed you/);
    expect(owner(join(room, { teamId: 'csk', name: 'Yuva' }), 'csk')).toBe('Yuva');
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
