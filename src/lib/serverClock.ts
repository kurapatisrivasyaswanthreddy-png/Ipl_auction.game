/**
 * Phone clocks drift; auction deadlines come from the server. Every room the
 * server sends carries `serverNow`, and we keep the offset to show the same
 * countdown on every phone.
 */
let offsetMs = 0;

export function syncServerClock(serverNow: number | undefined): void {
  if (typeof serverNow === 'number' && Number.isFinite(serverNow)) offsetMs = serverNow - Date.now();
}

export function serverNow(): number {
  return Date.now() + offsetMs;
}
