import { describe, expect, it } from 'vitest';
import { FALLBACK_ORIGIN, forwardRoomsRequest } from './roomsProxy';

const SITE = 'https://game.test';

describe('forwardRoomsRequest', () => {
  it('passes on a command and keeps the answer, status and server clock', async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const res = await forwardRoomsRequest(new Request(`${SITE}/api/rooms/ABCDEF/commands`, { method: 'POST', body: '{"type":"join"}' }), async (url, init) => {
      seen = { url: String(url), init };
      return new Response('{"error":"taken"}', { status: 409, headers: { 'x-server-now': '123', 'set-cookie': 'a=b' } });
    });
    expect(seen!.url).toBe(`${FALLBACK_ORIGIN}/api/rooms/ABCDEF/commands`);
    expect(seen!.init!.method).toBe('POST');
    expect(seen!.init!.body).toBe('{"type":"join"}');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'taken' });
    expect(res.headers.get('x-server-now')).toBe('123');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('keeps the version in the address and handles "nothing new"', async () => {
    let asked = '';
    const res = await forwardRoomsRequest(new Request(`${SITE}/api/rooms/ABCDEF?since=4`), async (url) => {
      asked = String(url);
      return new Response(null, { status: 204 });
    });
    expect(asked).toBe(`${FALLBACK_ORIGIN}/api/rooms/ABCDEF?since=4`);
    expect(res.status).toBe(204);
  });

  it('only forwards the rooms API, and explains when the server is unreachable', async () => {
    const down: typeof fetch = async () => {
      throw new Error('offline');
    };
    expect((await forwardRoomsRequest(new Request(`${SITE}/api/other`), down)).status).toBe(404);
    const res = await forwardRoomsRequest(new Request(`${SITE}/api/rooms/ABCDEF`), down);
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toMatch(/room server/);
  });
});
