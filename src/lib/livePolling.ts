import { humanTeams } from '../server/owners';
import type { AuctionRoom } from '../types/auction';

/** Bidding is open: ask again almost as soon as the last answer arrives. */
export const BIDDING_POLL_MS = 300;
/**
 * One person against AI teams: this screen works out the AI bids itself, so the
 * server is only asked now and then, and as soon as a player's time is up.
 */
export const SOLO_POLL_MS = 1000;
/** Requests that may be on their way at once while people bid against each other. */
export const MAX_IN_FLIGHT = 3;
/** Between players: nobody can bid, so check less often. */
export const INTERLUDE_POLL_MS = 1000;
/** Lobby or paused: friends must notice quickly when the host starts or resumes. */
export const WAITING_POLL_MS = 1500;
/** Finished rooms: only trades and playing XIs change. */
export const IDLE_POLL_MS = 4000;
const MAX_BACKOFF_MS = 8000;

/**
 * People are bidding against each other right now: ask on a fixed beat instead
 * of waiting for the previous answer, so a slow connection doesn't add delay.
 */
export function shouldOverlap(room: AuctionRoom | null, now: number): boolean {
  const cur = room?.live?.state === 'running' ? room.live.current : null;
  return !!cur && now >= cur.startsAt && humanTeams(room!).length > 1;
}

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
  const leftMs = (live.current?.endsAt ?? now) - now;
  if (humanTeams(room).length <= 1 && leftMs > 0) return Math.min(SOLO_POLL_MS, Math.max(50, leftMs + 20));
  return BIDDING_POLL_MS;
}
