import { describe, expect, it } from 'vitest';
import type { AuctionRoom } from '../types/auction';
import { isAiOwner } from './owners';
import { applyCommand, createEmptyRoom, HOST_ANSWER_MS, type RoomCommand } from './roomOps';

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

describe('backup host', () => {
  const claim = (room: AuctionRoom, ms: number, actor = stranger) => act(room, { type: 'claimHost', actor }, ms);

  it('goes to the player who asked once the host stays silent', () => {
    let room = claim(withStranger(), T0);
    expect(room.hostTeamId).toBe('rr');
    expect(claim(room, T0 + HOST_ANSWER_MS - 1).hostTeamId).toBe('rr');
    room = claim(room, T0 + HOST_ANSWER_MS);
    expect(room.hostTeamId).toBe('csk');
    expect(room.hostClaim).toBeUndefined();
    expect(() => act(room, { type: 'lockRoom', actor: host, locked: true })).toThrow(/Only the host/);
  });

  it('is called off by anything the host does', () => {
    const asked = claim(withStranger(), T0);
    for (const cmd of [{ type: 'keepHost', actor: host }, { type: 'say', actor: host, text: 'here' }, { type: 'join', ...host }] as RoomCommand[]) {
      const room = act(asked, cmd, T0 + 1000);
      expect(room.hostClaim).toBeUndefined();
      expect(claim(room, T0 + HOST_ANSWER_MS).hostTeamId).toBe('rr');
    }
    // Other players can't answer for the host.
    expect(act(asked, { type: 'say', actor: stranger, text: 'hi' }, T0 + 1000).hostClaim).toBeDefined();
    expect(() => act(asked, { type: 'keepHost', actor: stranger }, T0 + 1000)).toThrow(/Only the host/);
  });

  it('takes one request at a time, and a removed player loses theirs', () => {
    const asked = claim(join(withStranger(), { teamId: 'mi', name: 'Yuva' }), T0);
    expect(() => claim(asked, T0 + 10, { teamId: 'mi', name: 'Yuva' } as never)).toThrow(/already asked/);
    expect(claim(asked, T0 + 2 * HOST_ANSWER_MS, { teamId: 'mi', name: 'Yuva' } as never).hostClaim!.teamId).toBe('mi');
    expect(remove(asked).hostClaim).toBeUndefined();
  });

  it('can be handed over by the host, to a real player only', () => {
    expect(act(withStranger(), { type: 'makeHost', actor: host, teamId: 'csk' }).hostTeamId).toBe('csk');
    expect(() => act(withStranger(), { type: 'makeHost', actor: host, teamId: 'mi' })).toThrow(/Pick a player/);
    expect(() => act(withStranger(), { type: 'makeHost', actor: stranger, teamId: 'csk' })).toThrow(/Only the host/);
  });
});
