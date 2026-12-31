import type { AuctionRoom } from '../types/auction';

/** Bidding is open: ask again almost as soon as the last answer arrives. */
export const BIDDING_POLL_MS = 300;
/** Between players: nobody can bid, so check less often. */
export const INTERLUDE_POLL_MS = 1000;
/** Lobby or paused: friends must notice quickly when the host starts or resumes. */
export const WAITING_POLL_MS = 1500;
/** Finished rooms: only trades and playing XIs change. */
export const IDLE_POLL_MS = 4000;
const MAX_BACKOFF_MS = 8000;

/** How long to wait, after one answer, before asking the server for changes again. */
export function nextPollDelay(room: AuctionRoom | null, now: number, failures = 0): number {
  const delay = baseDelay(room, now);
  if (failures === 0) return delay;
  return Math.min(MAX_BACKOFF_MS, Math.max(delay, 500 * 2 ** Math.min(failures, 5)));
}

function baseDelay(room: AuctionRoom | null, now: number): number {
  if (!room) return IDLE_POLL_MS;
  const live = room.live;
  if (!live) return room.status === 'lobby' ? WAITING_POLL_MS : IDLE_POLL_MS;
  if (live.state === 'ended') return IDLE_POLL_MS;
  if (live.state === 'paused') return WAITING_POLL_MS;
  const opensIn = (live.current?.startsAt ?? now) - now;
  if (opensIn > 0) return Math.min(INTERLUDE_POLL_MS, Math.max(BIDDING_POLL_MS, opensIn));
  return BIDDING_POLL_MS;
}
