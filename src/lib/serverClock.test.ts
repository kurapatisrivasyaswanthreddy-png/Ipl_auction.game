import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverNow, syncServerClock } from './serverClock';

describe('serverClock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    syncServerClock(1_700_000_000_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks positive and negative server clock offsets', () => {
    syncServerClock(1_700_000_005_000);
    expect(serverNow()).toBe(1_700_000_005_000);

    vi.advanceTimersByTime(2_500);
    expect(serverNow()).toBe(1_700_000_007_500);

    syncServerClock(1_699_999_998_500);
    expect(serverNow()).toBe(1_699_999_998_500);
  });

  it('allows for travel time and keeps the quickest sample', () => {
    const now = 1_700_000_000_000;
    // 400ms round trip; the server is 5s ahead and stamped it halfway through.
    syncServerClock(now - 200 + 5_000, now - 400, now);
    expect(serverNow()).toBe(now + 5_000);
    // A slow, lopsided answer must not make the countdown jump...
    syncServerClock(now + 4_000, now - 3_000, now);
    expect(serverNow()).toBe(now + 5_000);
    // ...until the good sample is a minute old.
    vi.advanceTimersByTime(60_000);
    syncServerClock(now + 60_000 - 500, now + 59_000, now + 60_000);
    expect(serverNow()).toBe(now + 60_000);
  });

  it('ignores undefined or non-finite timestamps', () => {
    syncServerClock(1_700_000_010_000);
    syncServerClock(undefined);
    syncServerClock(Number.NaN);
    syncServerClock(Number.POSITIVE_INFINITY);

    expect(serverNow()).toBe(1_700_000_010_000);
  });
});
