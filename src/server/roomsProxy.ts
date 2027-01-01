/**
 * Passes a rooms request on to the Netlify site, which has its own room storage.
 * The Vercel site uses this until a Redis database is connected to it, so rooms
 * work from the first deploy. Both sites then share the same rooms.
 */
export const FALLBACK_ORIGIN = 'https://auction-arena-ipl.netlify.app';
const TIMEOUT_MS = 10_000;
/** The app reads the server clock from this header to keep countdowns in step. */
const KEPT_HEADERS = ['content-type', 'cache-control', 'x-server-now'];

export async function forwardRoomsRequest(req: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  const json = (error: string, status: number) =>
    new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

  const { pathname, search } = new URL(req.url);
  if (!/^\/api\/rooms(\/|$)/.test(pathname)) return json('Not found', 404);
  try {
    const answer = await fetcher(`${FALLBACK_ORIGIN}${pathname}${search}`, {
      method: req.method,
      headers: { 'content-type': 'application/json' },
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const headers = new Headers();
    for (const name of KEPT_HEADERS) {
      const value = answer.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(answer.status === 204 ? null : await answer.text(), { status: answer.status, headers });
  } catch {
    return json("Can't reach the room server. Try again.", 502);
  }
}
