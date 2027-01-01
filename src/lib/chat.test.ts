import { describe, expect, it } from 'vitest';
import { applyCommand, createEmptyRoom, type RoomCommand } from '../server/roomOps';
import type { AuctionRoom } from '../types/auction';
import { BURST_LIMIT, BURST_MS, cleanMessage, isReaction, MAX_MESSAGE_LENGTH, MAX_MESSAGES, messagesAfter } from './chat';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'srivas' };
const act = (room: AuctionRoom, cmd: RoomCommand, ms: number) => applyCommand(room, cmd, new Date(ms));
const fresh = () => createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'CHATTY', new Date(T0));
const say = (room: AuctionRoom, text: string, ms: number) => act(room, { type: 'say', actor: host, text }, ms);

describe('room chat', () => {
  it('adds a tidy message under the name the room knows', () => {
    const room = say(fresh(), '  great\n\u202E buy!  ', T0);
    expect(room.messages).toEqual([{ id: 1, teamId: 'rr', name: 'Srivas', text: 'great buy!', at: T0 }]);
    expect(room.version).toBe(2);
  });

  it('refuses empty, too long and outsiders\' messages', () => {
    expect(() => say(fresh(), ' \n ', T0)).toThrow(/Type a message/);
    expect(() => say(fresh(), 'x'.repeat(MAX_MESSAGE_LENGTH + 1), T0)).toThrow(/characters/);
    expect(() => act(fresh(), { type: 'say', actor: { teamId: 'csk', name: 'Yuva' }, text: 'hi' }, T0)).toThrow(/Join a team/);
    expect(() => act(fresh(), { type: 'say', actor: { teamId: 'rr', name: 'Someone' }, text: 'hi' }, T0)).toThrow(/Join a team/);
  });

  it('stops a burst, then lets the team talk again', () => {
    let room = fresh();
    for (let i = 0; i < BURST_LIMIT; i++) room = say(room, '🔥', T0 + i);
    expect(() => say(room, '🔥', T0 + 100)).toThrow(/Slow down/);
    expect(say(room, 'ok', T0 + BURST_MS + 100).messages).toHaveLength(BURST_LIMIT + 1);
  });

  it('keeps only the latest messages, and ids keep counting', () => {
    let room = fresh();
    for (let i = 0; i < MAX_MESSAGES + 5; i++) room = say(room, `m${i}`, T0 + i * BURST_MS);
    expect(room.messages).toHaveLength(MAX_MESSAGES);
    expect(messagesAfter(room, MAX_MESSAGES + 4).map((m) => m.text)).toEqual([`m${MAX_MESSAGES + 4}`]);
  });

  it('does not touch the bidding', () => {
    const live = act(fresh(), { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80, aiTeams: 0 }, T0);
    const after = say(live, 'hello', T0 + 2000);
    expect(after.live).toEqual(live.live);
  });

  it('knows a reaction from a message', () => {
    expect(isReaction('🔥')).toBe(true);
    expect(isReaction('🔥🔥')).toBe(false);
    expect(cleanMessage(42)).toBe('');
  });
});
