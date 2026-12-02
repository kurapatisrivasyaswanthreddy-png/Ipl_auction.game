import { useCallback, useEffect, useRef, useState } from 'react';
import { getRoom, pollRoom, SHARED_ROOMS } from '../services/auctionService';
import type { AuctionRoom } from '../types/auction';

type State =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; room: AuctionRoom };

/** How often an open room checks for other players' changes. */
const POLL_MS = 4000;
/** During a live auction: every second, so bids and the hammer show up fast. */
const LIVE_POLL_MS = 1000;

export function useAuctionRoom(code: string | undefined) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const versionRef = useRef<number | null>(null);
  const liveRef = useRef(false);
  liveRef.current = state.status === 'ready' && (state.room.live?.state === 'running' || state.room.live?.state === 'paused');

  useEffect(() => {
    if (!code) {
      setState({ status: 'not-found' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    versionRef.current = null;
    getRoom(code)
      .then((room) => {
        if (cancelled) return;
        versionRef.current = room?.version ?? 0;
        setState(room ? { status: 'ready', room } : { status: 'not-found' });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ status: 'error', message: err instanceof Error ? err.message : 'Unknown error' });
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Live updates: pick up joins, bids, trades and XIs from other players.
  // Browser-only rooms poll too while an auction runs, to advance its clock.
  useEffect(() => {
    if (!code) return;
    let busy = false;
    let last = 0;
    const tick = async () => {
      if (!SHARED_ROOMS && !liveRef.current) return;
      if (busy || document.visibilityState !== 'visible' || versionRef.current === null) return;
      if (!liveRef.current && Date.now() - last < POLL_MS) return;
      busy = true;
      last = Date.now();
      try {
        const asked = versionRef.current;
        const res = await pollRoom(code, asked);
        // Ignore stale answers: only move forward in versions.
        if (res && res !== 'unchanged' && (res.version ?? 0) > (versionRef.current ?? -1)) {
          versionRef.current = res.version ?? 0;
          setState({ status: 'ready', room: res });
        }
      } catch {
        // Temporary network blip: try again on the next tick.
      } finally {
        busy = false;
      }
    };
    const id = window.setInterval(tick, LIVE_POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [code]);

  /** Replace the room after this player's own change (save XI, trade, ...). */
  const setRoom = useCallback((room: AuctionRoom) => {
    versionRef.current = Math.max(versionRef.current ?? 0, room.version ?? 0);
    setState({ status: 'ready', room });
  }, []);

  return { state, setRoom };
}
