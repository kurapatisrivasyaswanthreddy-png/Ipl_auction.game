import { describe, expect, it } from 'vitest';
import { applyCommand, createEmptyRoom } from '../server/roomOps';
import { BIDDING_POLL_MS, IDLE_POLL_MS, INTERLUDE_POLL_MS, nextPollDelay, shouldOverlap, SOLO_POLL_MS, WAITING_POLL_MS } from './livePolling';
import { demoRoom } from '../test/helpers';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'Srivas' };
const lobby = () => createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'POLLAA', new Date(T0));
const withFriend = () => applyCommand(lobby(), { type: 'join', teamId: 'csk', name: 'Yuva' }, new Date(T0));
const started = (room = withFriend()) => applyCommand(room, { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80 }, new Date(T0));

describe('nextPollDelay', () => {
  it('checks often enough in the lobby that friends see the auction start', () => {
    expect(nextPollDelay(lobby(), T0)).toBe(WAITING_POLL_MS);
  });

  it('is fastest while bidding is open, and is ready when bidding opens', () => {
    const room = started(); // bidding opens at +1500
    expect(nextPollDelay(room, T0)).toBe(INTERLUDE_POLL_MS);
    expect(nextPollDelay(room, T0 + 1000)).toBe(500);
    expect(nextPollDelay(room, T0 + 1500)).toBe(BIDDING_POLL_MS);
    expect(nextPollDelay(room, T0 + 60_000)).toBe(BIDDING_POLL_MS); // time is up: fetch the hammer
  });

  it('asks less often when one person plays against AI teams, but on time for the hammer', () => {
    const solo = started(lobby()); // bidding 1.5s to 11.5s
    expect(nextPollDelay(solo, T0 + 2000)).toBe(SOLO_POLL_MS);
    expect(nextPollDelay(solo, T0 + 11_200)).toBe(320);
    expect(nextPollDelay(solo, T0 + 11_600)).toBe(BIDDING_POLL_MS);
    expect(shouldOverlap(solo, T0 + 2000)).toBe(false);
  });

  it('overlaps checks only while people bid against each other', () => {
    expect(shouldOverlap(started(), T0 + 2000)).toBe(true);
    expect(shouldOverlap(started(), T0 + 1000)).toBe(false); // not open yet
    expect(shouldOverlap(withFriend(), T0)).toBe(false);
  });

  it('slows down when paused or finished', () => {
    const paused = applyCommand(started(), { type: 'pauseAuction', actor: host }, new Date(T0 + 2000));
    expect(nextPollDelay(paused, T0 + 3000)).toBe(WAITING_POLL_MS);
    expect(nextPollDelay(demoRoom(), T0)).toBe(IDLE_POLL_MS);
  });

  it('backs off while the server is unreachable', () => {
    const room = started();
    expect(nextPollDelay(room, T0 + 2000, 1)).toBe(1000);
    expect(nextPollDelay(room, T0 + 2000, 3)).toBe(4000);
    expect(nextPollDelay(room, T0 + 2000, 50)).toBe(8000);
  });
});
