import { describe, expect, it } from 'vitest';
import type { AuctionRoom } from '../types/auction';
import { redisRoomStore, ROOM_TTL_SEC, upstashCommand, type RedisCommand } from './redisStore';
import { createEmptyRoom } from './roomOps';

/** Stand-in for Redis that answers the store's two scripts. */
function fakeRedis() {
  const data = new Map<string, { v: string; room: string }>();
  let roomsSent = 0;
  const run: RedisCommand = async ([cmd, script, , key, known, tag, json, ttl]) => {
    expect(cmd).toBe('EVAL');
    const cur = data.get(key);
    if (script.includes('HSET')) {
      expect(ttl).toBe(String(ROOM_TTL_SEC));
      if ((cur?.v ?? '') !== known) return 0;
      data.set(key, { v: tag, room: json });
      return 1;
    }
    if (!cur) return [];
    if (cur.v === known) return [cur.v];
    roomsSent++;
    return [cur.v, cur.room];
  };
  return { run, roomsSent: () => roomsSent };
}

const room = (): AuctionRoom => createEmptyRoom({ roomName: 'R', hostName: 'Srivas', teamId: 'rr' }, 'REDISA', new Date(0));

describe('redisRoomStore', () => {
  it('creates a room once and reads it back', async () => {
    const store = redisRoomStore(fakeRedis().run);
    expect(await store.get('REDISA')).toBeNull();
    expect(await store.put('REDISA', room(), null)).toBe(true);
    expect(await store.put('REDISA', room(), null)).toBe(false);
    expect((await store.get('REDISA'))!.room).toEqual(room());
  });

  it('refuses a write based on an old copy', async () => {
    const redis = fakeRedis();
    const a = redisRoomStore(redis.run);
    const b = redisRoomStore(redis.run);
    await a.put('REDISA', room(), null);
    const [seenByA, seenByB] = [(await a.get('REDISA'))!, (await b.get('REDISA'))!];
    expect(await a.put('REDISA', { ...room(), name: 'A' }, seenByA.etag)).toBe(true);
    expect(await b.put('REDISA', { ...room(), name: 'B' }, seenByB.etag)).toBe(false);
    expect((await b.get('REDISA'))!.room.name).toBe('A');
  });

  it('downloads a room only when it changed, and never shares the copy it keeps', async () => {
    const redis = fakeRedis();
    const store = redisRoomStore(redis.run);
    const other = redisRoomStore(redis.run);
    await other.put('REDISA', room(), null);
    const first = (await store.get('REDISA'))!;
    first.room.name = 'edited by mistake';
    expect((await store.get('REDISA'))!.room.name).toBe('R');
    await store.get('REDISA');
    expect(redis.roomsSent()).toBe(1);
    await other.put('REDISA', { ...room(), name: 'New' }, first.etag);
    expect((await store.get('REDISA'))!.room.name).toBe('New');
    expect(redis.roomsSent()).toBe(2);
  });
});

describe('upstashCommand', () => {
  it('sends the command with the token and reports errors', async () => {
    let sent: RequestInit | undefined;
    const ok = upstashCommand('https://db.test', 'secret', async (_url, init) => {
      sent = init;
      return new Response('{"result":"PONG"}');
    });
    expect(await ok(['PING'])).toBe('PONG');
    expect(sent!.body).toBe('["PING"]');
    expect((sent!.headers as Record<string, string>).authorization).toBe('Bearer secret');
    const bad = upstashCommand('https://db.test', 'x', async () => new Response('{"error":"WRONGPASS"}', { status: 401 }));
    await expect(bad(['PING'])).rejects.toThrow(/WRONGPASS/);
  });
});
