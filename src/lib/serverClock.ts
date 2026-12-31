/**
 * Phone clocks drift; auction deadlines come from the server. Every answer
 * from the server carries its clock, and we keep the offset to show the same
 * countdown on every phone.
 */
let offsetMs = 0;
let best: { rttMs: number; at: number } | null = null;

/** After this long a new sample is taken even if it travelled slower (clocks drift). */
const SAMPLE_TTL_MS = 60_000;

/**
 * `sentAt`/`receivedAt` (this phone's clock) allow for travel time: the server
 * read its clock about halfway through the round trip. The quickest recent
 * round trip is the most accurate, so slower ones don't make the timer jump.
 */
export function syncServerClock(serverNow: number | undefined, sentAt?: number, receivedAt?: number): void {
  if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return;
  if (sentAt === undefined || receivedAt === undefined) {
    offsetMs = serverNow - Date.now();
    best = null;
    return;
  }
  const rttMs = Math.max(0, receivedAt - sentAt);
  const age = best ? receivedAt - best.at : 0;
  if (best && rttMs > best.rttMs && age >= 0 && age < SAMPLE_TTL_MS) return;
  best = { rttMs, at: receivedAt };
  offsetMs = serverNow - (sentAt + receivedAt) / 2;
}

export function serverNow(): number {
  return Date.now() + offsetMs;
}
