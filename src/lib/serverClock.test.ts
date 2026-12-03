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

  it('ignores undefined or non-finite timestamps', () => {
    syncServerClock(1_700_000_010_000);
    syncServerClock(undefined);
    syncServerClock(Number.NaN);
    syncServerClock(Number.POSITIVE_INFINITY);

    expect(serverNow()).toBe(1_700_000_010_000);
  });
});
