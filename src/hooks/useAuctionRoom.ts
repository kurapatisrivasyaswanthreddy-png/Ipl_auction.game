import { useCallback, useEffect, useRef, useState } from 'react';
import { BIDDING_POLL_MS, MAX_IN_FLIGHT, nextPollDelay, shouldOverlap } from '../lib/livePolling';
import { serverNow } from '../lib/serverClock';
import { getRoom, pollRoom, SHARED_ROOMS } from '../services/auctionService';
import type { AuctionRoom } from '../types/auction';

type State =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; room: AuctionRoom };

export function useAuctionRoom(code: string | undefined) {
  const [state, setState] = useState<State>({ status: 'loading' });
  /** Newest room we have; null while loading. */
  const roomRef = useRef<AuctionRoom | null>(null);
  const checkNow = useRef<() => void>(() => {});

  /**
   * Shows a room from the server, unless we already have a newer one. Answers
   * can arrive out of order (a bid's reply after a poll that already includes
   * the next bid), and going back would leave the screen stuck on old bids.
   */
  const accept = useCallback((room: AuctionRoom) => {
    // A late answer for a room we've since left must not replace this one.
    if (room.code !== code?.toUpperCase()) return;
    const known = roomRef.current;
    if (known && (room.version ?? 0) < (known.version ?? 0)) return;
    roomRef.current = room;
    setState({ status: 'ready', room });
  }, [code]);

  useEffect(() => {
    if (!code) {
      setState({ status: 'not-found' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    roomRef.current = null;
    getRoom(code)
      .then((room) => {
        if (cancelled) return;
        if (room) accept(room);
        else setState({ status: 'not-found' });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ status: 'error', message: err instanceof Error ? err.message : 'Unknown error' });
      });
    return () => {
      cancelled = true;
    };
  }, [code, accept]);

  // Live updates: pick up joins, bids, trades and XIs from other players.
  // Browser-only rooms poll too while an auction runs, to advance its clock.
  // Normally each check waits for the previous answer. While people bid against
  // each other, a few may overlap, so news isn't held up by a slow round trip.
  useEffect(() => {
    if (!code) return;
    let stopped = false;
    let inFlight = 0;
    let failures = 0;
    let timer: number | undefined;

    const schedule = (ms = nextPollDelay(roomRef.current, serverNow(), failures)) => {
      window.clearTimeout(timer);
      timer = stopped ? undefined : window.setTimeout(tick, ms);
    };
    const tick = async () => {
      timer = undefined;
      const overlap = SHARED_ROOMS && failures === 0 && shouldOverlap(roomRef.current, serverNow());
      // Full up: the next answer to arrive starts the following check.
      if (stopped || inFlight >= (overlap ? MAX_IN_FLIGHT : 1)) return;
      // A hidden tab stops checking; coming back restarts it straight away.
      if (document.visibilityState !== 'visible') return;
      const known = roomRef.current;
      const running = known?.live && known.live.state !== 'ended';
      if (!known || (!SHARED_ROOMS && !running)) return schedule(1000);
      inFlight++;
      if (overlap) schedule(BIDDING_POLL_MS);
      try {
        const res = await pollRoom(code, known.version ?? 0);
        failures = 0;
        if (!stopped && res && res !== 'unchanged') accept(res);
      } catch {
        // Temporary network blip: try again, waiting longer each time.
        failures++;
      } finally {
        inFlight--;
        if (timer === undefined) schedule();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') schedule(0);
    };
    checkNow.current = () => schedule(0);
    schedule(1000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code, accept]);

  /** Check for changes straight away, e.g. after the server refused a bid. */
  const refresh = useCallback(() => checkNow.current(), []);

  return { state, setRoom: accept, refresh };
}
