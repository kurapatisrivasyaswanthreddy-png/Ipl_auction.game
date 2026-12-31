import { describe, expect, it } from 'vitest';
import { applyCommand, createEmptyRoom } from '../server/roomOps';
import { BIDDING_POLL_MS, IDLE_POLL_MS, INTERLUDE_POLL_MS, nextPollDelay, WAITING_POLL_MS } from './livePolling';
import { demoRoom } from '../test/helpers';

const T0 = 1_800_000_000_000;
const host = { teamId: 'rr' as const, name: 'Srivas' };
const lobby = () => createEmptyRoom({ roomName: '', hostName: 'Srivas', teamId: 'rr' }, 'POLLAA', new Date(T0));
const started = () => applyCommand(lobby(), { type: 'startAuction', actor: host, timerSec: 10, poolSize: 80 }, new Date(T0));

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
