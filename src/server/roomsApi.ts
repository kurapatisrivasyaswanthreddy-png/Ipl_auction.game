/**
 * HTTP handler for the shared rooms API (used by the Netlify Function).
 *
 *   POST /api/rooms                      { kind: 'create', roomName, hostName, teamId } | { kind: 'simulate' }
 *   GET  /api/rooms/:code?since=<ver>    → 200 room | 204 unchanged | 404
 *   POST /api/rooms/:code/commands       RoomCommand → 200 room | 4xx { error }
 *
 * Every answer carries the server clock in `x-server-now`.
 * Storage is injected so the handler can be tested without Netlify.
 */
import type { AuctionRoom } from '../types/auction';
import {
  applyCommand,
  authorizeCommand,
  createEmptyRoom,
  createSimulatedRoom,
  isSeedRoom,
  isValidCode,
  randomCode,
  RoomError,
  seedRoom,
  settleRoom,
  type RoomCommand,
} from './roomOps';
import { checkSeat, isKickedPhone, publicRoom, seatHost, updateSeats, type Seat } from './seats';

export interface StoredRoom {
  room: AuctionRoom;
  /** Opaque version tag for conditional writes; null for not-yet-stored seeds. */
  etag: string | null;
}

export interface RoomStore {
  get(code: string): Promise<StoredRoom | null>;
  /** Writes only if the stored etag still matches (or, with null, if absent). Returns false on conflict. */
  put(code: string, room: AuctionRoom, etag: string | null): Promise<boolean>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-server-now': String(Date.now()) },
  });

const error = (message: string, status = 400) => json({ error: message }, status);

/**
 * Rooms go out with the server clock so every phone shows the same countdown,
 * and never with anyone's seat key. `seat` goes only to the phone that claimed it.
 */
const roomJson = (room: AuctionRoom, status = 200, seat?: Seat) =>
  json({ ...publicRoom(room), ...(seat ? { seat } : {}), serverNow: Date.now() }, status);

async function load(store: RoomStore, code: string): Promise<StoredRoom | null> {
  const stored = await store.get(code);
  if (stored) return stored;
  const seed = seedRoom(code);
  return seed ? { room: seed, etag: null } : null;
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    throw new RoomError('Request body must be JSON');
  }
}

async function createRoomWithFreshCode(store: RoomStore, make: (code: string) => AuctionRoom): Promise<{ room: AuctionRoom; seat?: Seat }> {
  for (let i = 0; i < 8; i++) {
    const code = randomCode();
    if (seedRoom(code)) continue;
    const made = seatHost(make(code));
    if (await store.put(code, made.room, null)) return made;
  }
  throw new RoomError('Could not create a room code. Try again.', 503);
}

export async function handleRoomsRequest(req: Request, store: RoomStore): Promise<Response> {
  // A bid counts from when it reached us, not after the storage round trips.
  const receivedAt = new Date();
  try {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api\/rooms\/?/, '').split('/').filter(Boolean);

    // POST /api/rooms
    if (parts.length === 0) {
      if (req.method !== 'POST') return error('Method not allowed', 405);
      const body = await readBody(req);
      if (body.kind === 'simulate') return roomJson((await createRoomWithFreshCode(store, (c) => createSimulatedRoom(c))).room, 201);
      if (body.kind === 'create') {
        const input = { roomName: String(body.roomName ?? ''), hostName: String(body.hostName ?? ''), teamId: body.teamId as never };
        createEmptyRoom(input, 'XXXXXX'); // validate before using a code
        const made = await createRoomWithFreshCode(store, (c) => createEmptyRoom(input, c));
        return roomJson(made.room, 201, made.seat);
      }
      return error('Unknown request');
    }

    const code = parts[0].toUpperCase();
    if (!isValidCode(code)) return error('Room codes are 6 letters or numbers', 400);

    // GET /api/rooms/:code
    if (parts.length === 1) {
      if (req.method !== 'GET') return error('Method not allowed', 405);
      let stored = await load(store, code);
      if (!stored) return error(`No room found with code ${code}`, 404);
      // Live auction: close the lot if its time is up (first reader does it).
      const settled = settleRoom(stored.room);
      if (settled) {
        if (await store.put(code, settled, stored.etag)) stored = { room: settled, etag: null };
        else stored = (await load(store, code)) ?? stored; // someone else settled it
      }
      const since = url.searchParams.get('since');
      if (since !== null && Number(since) === (stored.room.version ?? 0)) {
        return new Response(null, { status: 204, headers: { 'cache-control': 'no-store', 'x-server-now': String(Date.now()) } });
      }
      return roomJson(stored.room);
    }

    // POST /api/rooms/:code/commands
    if (parts.length === 2 && parts[1] === 'commands') {
      if (req.method !== 'POST') return error('Method not allowed', 405);
      let cmd = (await readBody(req)) as unknown as RoomCommand;
      // Optimistic concurrency: retry if another player changed the room meanwhile.
      for (let attempt = 0; attempt < 5; attempt++) {
        const stored = await load(store, code);
        if (!stored) return error(`No room found with code ${code}`, 404);
        // Demo rooms are shared playgrounds where anyone acts for any team.
        const seed = isSeedRoom(code);
        // A phone the host kicked asks to come back instead of joining.
        if (!seed && cmd.type === 'join' && isKickedPhone(stored.room, cmd.key)) cmd = { type: 'requestJoin', teamId: cmd.teamId, name: cmd.name, key: cmd.key };
        if (!seed) {
          checkSeat(stored.room, cmd);
          authorizeCommand(stored.room, cmd);
        }
        const applied = applyCommand(stored.room, cmd, receivedAt);
        const { room: next, seat } = seed ? { room: applied, seat: undefined } : updateSeats(stored.room, applied, cmd);
        if (await store.put(code, next, stored.etag)) return roomJson(next, 200, seat);
      }
      return error('The room is busy. Try again.', 503);
    }

    return error('Not found', 404);
  } catch (e) {
    if (e instanceof RoomError) return error(e.message, e.status);
    console.error(e);
    return error('Something went wrong on the server', 500);
  }
}
