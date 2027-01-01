/** Vercel Function for the shared rooms API. Bundled by scripts/build-vercel.mjs. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { redisRoomStore, upstashCommand } from '../src/server/redisStore';
import { handleRoomsRequest, type RoomStore } from '../src/server/roomsApi';

// Kept between requests, so the store can skip rooms it already holds.
let store: RoomStore | null = null;

function roomStore(): RoomStore | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return (store ??= redisRoomStore(upstashCommand(url, token)));
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const rooms = roomStore();
  if (!rooms) {
    res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ error: 'The room database is not connected yet' }));
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  // The route in config.json passes on the part after /api/rooms.
  const path = url.searchParams.get('__path');
  if (path !== null) {
    url.pathname = `/api/rooms/${path}`;
    url.searchParams.delete('__path');
  }
  const method = req.method ?? 'GET';
  const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req);
  const answer = await handleRoomsRequest(new Request(url, { method, headers: { 'content-type': 'application/json' }, body }), rooms);
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.end(Buffer.from(await answer.arrayBuffer()));
}
