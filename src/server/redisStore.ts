/**
 * Rooms in Redis, over the Upstash REST API (used by the Vercel Function).
 *
 * Each room is a hash: `v` is a tag that changes on every write, `room` the JSON.
 * While friends bid, every phone asks for news several times a second, so a read
 * sends the tag this server already knows and gets the room back only if it changed.
 */
import type { AuctionRoom } from '../types/auction';
import type { RoomStore } from './roomsApi';

/** Runs one Redis command and returns its result. */
export type RedisCommand = (args: string[]) => Promise<unknown>;

/** Rooms nobody has changed for this long are removed, so free storage doesn't fill up. */
export const ROOM_TTL_SEC = 60 * 24 * 60 * 60;
const MAX_CACHED_ROOMS = 50;

const READ = `
local v = redis.call('HGET', KEYS[1], 'v')
if not v then return {} end
if v == ARGV[1] then return {v} end
return {v, redis.call('HGET', KEYS[1], 'room')}`;

/** Writes only if the tag is still the one the writer read ('' = the room must not exist). */
const WRITE = `
local v = redis.call('HGET', KEYS[1], 'v') or ''
if v ~= ARGV[1] then return 0 end
redis.call('HSET', KEYS[1], 'v', ARGV[2], 'room', ARGV[3])
redis.call('EXPIRE', KEYS[1], ARGV[4])
return 1`;

export function upstashCommand(url: string, token: string, fetcher: typeof fetch = fetch): RedisCommand {
  return async (args) => {
    const res = await fetcher(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    const body = (await res.json().catch(() => null)) as { result?: unknown; error?: string } | null;
    if (!res.ok || !body || body.error) throw new Error(`Redis: ${body?.error ?? `HTTP ${res.status}`}`);
    return body.result;
  };
}

export function redisRoomStore(redis: RedisCommand, newTag: () => string = () => crypto.randomUUID()): RoomStore {
  const cache = new Map<string, { tag: string; json: string }>();
  const remember = (code: string, tag: string, json: string) => {
    cache.delete(code);
    cache.set(code, { tag, json });
    if (cache.size > MAX_CACHED_ROOMS) cache.delete(cache.keys().next().value!);
  };
  const key = (code: string) => `room:${code}`;

  return {
    async get(code) {
      const known = cache.get(code);
      const [tag, json] = (await redis(['EVAL', READ, '1', key(code), known?.tag ?? ''])) as [string?, string?];
      if (!tag) {
        cache.delete(code);
        return null;
      }
      if (json) remember(code, tag, json);
      return { room: JSON.parse(json ?? known!.json) as AuctionRoom, etag: tag };
    },
    async put(code, room, etag) {
      const tag = newTag();
      const json = JSON.stringify(room);
      const done = await redis(['EVAL', WRITE, '1', key(code), etag ?? '', tag, json, String(ROOM_TTL_SEC)]);
      if (done !== 1) return false;
      remember(code, tag, json);
      return true;
    },
  };
}
