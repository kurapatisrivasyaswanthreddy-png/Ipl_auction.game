import { describe, expect, it } from 'vitest';
import type { AuctionRoom } from '../types/auction';
import { applyCommand, createEmptyRoom, isClaimable, RoomError } from './roomOps';
import { handleRoomsRequest, type RoomStore, type StoredRoom } from './roomsApi';

/** In-memory stand-in for Netlify Blobs with the same conditional-write rules. */
function memoryStore() {
  const data = new Map<string, StoredRoom>();
  let n = 0;
  let failNextPuts = 0;
  const store: RoomStore = {
    async get(code) {
      const s = data.get(code);
      return s ? { room: structuredClone(s.room), etag: s.etag } : null;
    },
    async put(code, room, etag) {
      if (failNextPuts > 0) {
        failNextPuts--;
        return false;
      }
      const cur = data.get(code);
      if (etag === null ? cur : cur?.etag !== etag) return false;
      data.set(code, { room: structuredClone(room), etag: `e${++n}` });
      return true;
    },
  };
  return { store, data, failPuts: (k: number) => (failNextPuts = k) };
}

const req = (method: string, path: string, body?: unknown) =>
  new Request(`https://auction-arena-ipl.netlify.app${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function call(store: RoomStore, method: string, path: string, body?: unknown) {
  const res = await handleRoomsRequest(req(method, path, body), store);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

describe('two players, two phones (the reported bug)', () => {
  it('a room created on one phone can be found and joined from another', async () => {
    const { store } = memoryStore();
    // Phone 1: host creates the room.
    const created = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: '', hostName: 'Srivas', teamId: 'rr' });
    expect(created.status).toBe(201);
    const code = created.body.code as string;
    expect(code).toMatch(/^[A-Z]{6}$/);

    // Phone 2: friend types the code (any case) and loads the room.
    const found = await call(store, 'GET', `/api/rooms/${code.toLowerCase()}`);
    expect(found.status).toBe(200);
    expect(found.body.participants.find((p: { teamId: string }) => p.teamId === 'rr').ownerName).toBe('Srivas');

    // Phone 2 claims an open franchise.
    const joined = await call(store, 'POST', `/api/rooms/${code}/commands`, { type: 'join', teamId: 'csk', name: 'Yuva' });
    expect(joined.status).toBe(200);

    // Phone 1 sees the friend on its next refresh.
    const again = await call(store, 'GET', `/api/rooms/${code}?since=${created.body.version}`);
    expect(again.status).toBe(200);
    expect(again.body.participants.find((p: { teamId: string }) => p.teamId === 'csk').ownerName).toBe('Yuva');
  });

  it("can't take a franchise someone else owns, but can re-join your own", async () => {
    const { store } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: 'x', hostName: 'Srivas', teamId: 'rr' });
    const taken = await call(store, 'POST', `/api/rooms/${room.code}/commands`, { type: 'join', teamId: 'rr', name: 'Yuva' });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toBe('RR is already taken by Srivas. Pick another franchise.');
    // Same name from a phone without the seat key: refused (this used to let anyone take over).
    const impostor = await call(store, 'POST', `/api/rooms/${room.code}/commands`, { type: 'join', teamId: 'rr', name: '  srivas ' });
    expect(impostor.status).toBe(409);
    expect(impostor.body.error).toMatch(/rejoin link/);
    const rejoin = await call(store, 'POST', `/api/rooms/${room.code}/commands`, { type: 'join', teamId: 'rr', name: '  srivas ', key: room.seat.key });
    expect(rejoin.status).toBe(200);
  });
});

describe('GET /api/rooms/:code', () => {
  it('returns 204 when nothing changed since the given version', async () => {
    const { store } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: 'x', hostName: 'A', teamId: 'mi' });
    const res = await handleRoomsRequest(req('GET', `/api/rooms/${room.code}?since=${room.version}`), store);
    expect(res.status).toBe(204);
  });

  it('404s unknown rooms and rejects bad codes', async () => {
    const { store } = memoryStore();
    expect((await call(store, 'GET', '/api/rooms/ZZZZZZ')).status).toBe(404);
    expect((await call(store, 'GET', '/api/rooms/abc')).status).toBe(400);
  });

  it('serves the demo room before anyone has stored it', async () => {
    const { store, data } = memoryStore();
    const res = await call(store, 'GET', '/api/rooms/DMJDLB');
    expect(res.status).toBe(200);
    expect(res.body.participants).toHaveLength(10);
    expect(data.size).toBe(0);
  });
});

describe('POST /api/rooms', () => {
  it('validates the create form', async () => {
    const { store } = memoryStore();
    expect((await call(store, 'POST', '/api/rooms', { kind: 'create', hostName: ' ', teamId: 'mi' })).body.error).toBe('Enter your name');
    expect((await call(store, 'POST', '/api/rooms', { kind: 'create', hostName: 'A', teamId: 'xyz' })).body.error).toBe('Pick a franchise');
    expect((await call(store, 'POST', '/api/rooms', { kind: 'nope' })).status).toBe(400);
    const notJson = await handleRoomsRequest(new Request('https://x/api/rooms', { method: 'POST', body: '{bad' }), store);
    expect(notJson.status).toBe(400);
  });

  it('creates a simulated AI auction room whose AI teams can be taken over', async () => {
    const { store } = memoryStore();
    const { status, body } = await call(store, 'POST', '/api/rooms', { kind: 'simulate' });
    expect(status).toBe(201);
    expect(body.auctionLog.length).toBeGreaterThan(300);
    const join = await call(store, 'POST', `/api/rooms/${body.code}/commands`, { type: 'join', teamId: 'gt', name: 'Dev' });
    expect(join.body.participants.find((p: { teamId: string }) => p.teamId === 'gt').ownerName).toBe('Dev');
  });

  it('never reuses an existing code', async () => {
    const { store } = memoryStore();
    const codes = new Set<string>();
    for (let i = 0; i < 25; i++) codes.add((await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: '', hostName: 'A', teamId: 'mi' })).body.code);
    expect(codes.size).toBe(25);
  });
});

describe('POST /api/rooms/:code/commands', () => {
  it('runs a full trade between two players', async () => {
    const { store } = memoryStore();
    const offer = await call(store, 'POST', '/api/rooms/DMJDLB/commands', {
      type: 'proposeTrade',
      draft: { fromTeamId: 'csk', toTeamId: 'mi', offeredPlayerIds: ['shivam-dube'], requestedPlayerIds: ['tilak-varma'], cashCr: 2 },
    });
    expect(offer.status).toBe(200);
    const id = offer.body.trades[0].id;
    const accepted = await call(store, 'POST', '/api/rooms/DMJDLB/commands', { type: 'respondTrade', tradeId: id, action: 'accept' });
    expect(accepted.body.trades[0].status).toBe('accepted');
    const twice = await call(store, 'POST', '/api/rooms/DMJDLB/commands', { type: 'respondTrade', tradeId: id, action: 'reject' });
    expect(twice.status).toBe(409);
  });

  it('returns rule errors as readable messages', async () => {
    const { store } = memoryStore();
    const bad = await call(store, 'POST', '/api/rooms/DMJDLB/commands', { type: 'saveXI', teamId: 'csk', playerIds: ['ms-dhoni'] });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/Pick 10 more players/);
    expect((await call(store, 'POST', '/api/rooms/DMJDLB/commands', { type: 'teleport' })).body.error).toBe('Unknown command');
    expect((await call(store, 'POST', '/api/rooms/QQQQQQ/commands', { type: 'reset' })).status).toBe(404);
  });

  it('retries when another player wrote at the same moment', async () => {
    const { store, failPuts } = memoryStore();
    failPuts(2); // two conflicting writes, then success
    const res = await call(store, 'POST', '/api/rooms/DMJDLB/commands', { type: 'join', teamId: 'csk', name: 'Yuva' });
    expect(res.status).toBe(200);
  });

  it('gives up politely if the room stays busy', async () => {
    const { store, failPuts } = memoryStore();
    failPuts(10);
    const res = await call(store, 'POST', '/api/rooms/DMJDLB/commands', { type: 'join', teamId: 'csk', name: 'Yuva' });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('The room is busy. Try again.');
  });

  it('lets a phone join again when the first answer was lost', async () => {
    const { store } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: 'T', hostName: 'Srivas', teamId: 'rr' });
    const join = { type: 'join', teamId: 'csk', name: 'Ravi', key: 'phone-key-1234567890' };
    await call(store, 'POST', `/api/rooms/${room.code}/commands`, join); // this answer never arrives
    const again = await call(store, 'POST', `/api/rooms/${room.code}/commands`, join);
    expect(again.status).toBe(200);
    expect(again.body.seat).toEqual({ teamId: 'csk', key: join.key });
    const other = await call(store, 'POST', `/api/rooms/${room.code}/commands`, { ...join, key: 'other-key-1234567890' });
    expect(other.status).toBe(409);
  });

  it('keeps two simultaneous joins from overwriting each other', async () => {
    const { store } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: '', hostName: 'Host', teamId: 'mi' });
    await Promise.all([
      call(store, 'POST', `/api/rooms/${room.code}/commands`, { type: 'join', teamId: 'csk', name: 'A' }),
      call(store, 'POST', `/api/rooms/${room.code}/commands`, { type: 'join', teamId: 'rcb', name: 'B' }),
      call(store, 'POST', `/api/rooms/${room.code}/commands`, { type: 'join', teamId: 'kkr', name: 'C' }),
    ]);
    const final = (await call(store, 'GET', `/api/rooms/${room.code}`)).body as AuctionRoom;
    const owners = Object.fromEntries(final.participants.map((p) => [p.teamId, p.ownerName]));
    expect(owners).toMatchObject({ mi: 'Host', csk: 'A', rcb: 'B', kkr: 'C' });
    expect(final.version).toBe(4);
  });
});

describe('only your own team', () => {
  const setup = async () => {
    const { store, data } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: '', hostName: 'A', teamId: 'mi' });
    const send = (body: unknown) => call(store, 'POST', `/api/rooms/${room.code}/commands`, body);
    const joined = await send({ type: 'join', teamId: 'csk', name: 'B' });
    const p = data.get(room.code)!.room.participants;
    p.find((x) => x.teamId === 'mi')!.purchases = [{ playerId: 'tilak-varma', priceCr: 5 }];
    p.find((x) => x.teamId === 'csk')!.purchases = [{ playerId: 'shivam-dube', priceCr: 5 }];
    mi.key = room.seat.key;
    csk.key = joined.body.seat.key;
    return send;
  };
  const mi: { teamId: string; name: string; key?: string } = { teamId: 'mi', name: 'A' };
  const csk: { teamId: string; name: string; key?: string } = { teamId: 'csk', name: 'B' };
  const draft = { fromTeamId: 'mi', toTeamId: 'csk', offeredPlayerIds: ['tilak-varma'], requestedPlayerIds: ['shivam-dube'], cashCr: 0 };

  it('stops you offering, accepting or withdrawing trades for someone else', async () => {
    const send = await setup();
    expect((await send({ type: 'proposeTrade', draft })).status).toBe(403);
    expect((await send({ type: 'proposeTrade', actor: csk, draft })).status).toBe(403);
    const offer = await send({ type: 'proposeTrade', actor: mi, draft });
    expect(offer.status).toBe(200);
    const tradeId = offer.body.trades[0].id;
    expect((await send({ type: 'respondTrade', actor: mi, tradeId, action: 'accept' })).status).toBe(403);
    expect((await send({ type: 'respondTrade', actor: csk, tradeId, action: 'cancel' })).status).toBe(403);
    expect((await send({ type: 'respondTrade', actor: csk, tradeId, action: 'accept' })).body.trades[0].status).toBe('accepted');
  });

  it("stops you changing someone else's playing XI", async () => {
    const send = await setup();
    expect((await send({ type: 'saveXI', actor: mi, teamId: 'csk', playerIds: null })).status).toBe(403);
    expect((await send({ type: 'saveXI', actor: csk, teamId: 'csk', playerIds: null })).status).toBe(200);
  });

  it('explains that a team without an owner cannot answer, and survives an empty offer', async () => {
    const send = await setup();
    expect((await send({ type: 'proposeTrade', actor: mi, draft: { ...draft, toTeamId: 'rcb', requestedPlayerIds: [] } })).body.error).toMatch(/Nobody owns/);
    expect((await send({ type: 'proposeTrade', actor: mi })).status).toBe(403);
  });

  it('refuses names that look like a computer-run team', async () => {
    const send = await setup();
    expect((await send({ type: 'join', teamId: 'rr', name: 'Bob (ai)' })).status).toBe(400);
  });
});

describe('seat keys', () => {
  const setup = async () => {
    const { store, data } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: '', hostName: 'Host', teamId: 'mi' });
    const send = (body: unknown) => call(store, 'POST', `/api/rooms/${room.code}/commands`, body);
    const joined = await send({ type: 'join', teamId: 'csk', name: 'Friend' });
    return { store, data, room, send, host: { teamId: 'mi', name: 'Host', key: room.seat.key as string }, friend: { teamId: 'csk', name: 'Friend', key: joined.body.seat.key as string } };
  };

  it('gives the creator and each new owner their own key, and never shows keys to anyone', async () => {
    const { store, data, room, host, friend } = await setup();
    expect(host.key).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(friend.key).not.toBe(host.key);
    expect(data.get(room.code)!.room.seatKeys).toEqual({ mi: host.key, csk: friend.key });
    const seen = await call(store, 'GET', `/api/rooms/${room.code}`);
    expect(seen.body.seatKeys).toBeUndefined();
    expect(seen.body.seat).toBeUndefined();
    expect(JSON.stringify(seen.body)).not.toContain(host.key);
  });

  it("stops anyone who knows the host's name from running the auction", async () => {
    const { send, host } = await setup();
    const fake = { teamId: 'mi', name: 'Host' };
    expect((await send({ type: 'lockRoom', actor: fake, locked: true })).status).toBe(403);
    expect((await send({ type: 'startAuction', actor: { ...fake, key: 'x'.repeat(24) }, timerSec: 10, poolSize: 80 })).status).toBe(403);
    expect((await send({ type: 'removePlayer', actor: fake, teamId: 'csk', name: 'Friend' })).status).toBe(403);
    const locked = await send({ type: 'lockRoom', actor: host, locked: true });
    expect(locked.status).toBe(200);
    expect(locked.body.seat).toBeUndefined();
  });

  it("stops bids and chat in someone else's name", async () => {
    const { send, host, friend } = await setup();
    const started = await send({ type: 'startAuction', actor: host, timerSec: 10, poolSize: 80 });
    const playerId = started.body.live.current.playerId;
    expect((await send({ type: 'bid', actor: { teamId: 'csk', name: 'Friend' }, playerId })).status).toBe(403);
    expect((await send({ type: 'say', actor: { ...friend, key: host.key }, text: 'hi' })).status).toBe(403);
    expect((await send({ type: 'say', actor: friend, text: 'hi' })).status).toBe(200);
  });

  it("doesn't let a removed or locked-out player back in under the same name", async () => {
    const { send, host } = await setup();
    await send({ type: 'lockRoom', actor: host, locked: true });
    expect((await send({ type: 'join', teamId: 'csk', name: 'Friend' })).status).toBe(409);
    await send({ type: 'removePlayer', actor: host, teamId: 'csk', name: 'Friend' });
    await send({ type: 'lockRoom', actor: host, locked: false });
    const back = await send({ type: 'join', teamId: 'csk', name: 'Friend' });
    expect(back.body.participants.find((p: { teamId: string }) => p.teamId === 'csk').ownerName).toBe('');
    expect(back.body.joinRequests).toHaveLength(1);
  });

  it('turns a kicked phone\'s join into a request, and gives it the team when the host accepts', async () => {
    const { data, room, store, send, host, friend } = await setup();
    await send({ type: 'removePlayer', actor: host, teamId: 'csk', name: 'Friend' });
    // New name, other team, same phone: still a request, not a join.
    const asked = await send({ type: 'join', teamId: 'rcb', name: 'Totally New', key: friend.key });
    expect(asked.status).toBe(200);
    expect(asked.body.participants.find((p: { teamId: string }) => p.teamId === 'rcb').ownerName).toBe('');
    expect(asked.body.joinRequests).toMatchObject([{ name: 'Totally New', teamId: 'rcb' }]);
    expect(asked.body.seat).toBeUndefined();
    const seen = await call(store, 'GET', `/api/rooms/${room.code}`);
    expect(seen.body.bannedKeys).toBeUndefined();
    expect(seen.body.requestKeys).toBeUndefined();

    const id = asked.body.joinRequests[0].id;
    const ok = await send({ type: 'answerJoin', actor: host, requestId: id, accept: true });
    expect(ok.status).toBe(200);
    const stored = data.get(room.code)!.room;
    // The phone that asked now owns RCB with the key it already has.
    expect(stored.seatKeys?.rcb).toBe(friend.key);
    expect(stored.bannedKeys).toBeUndefined();
    expect(stored.requestKeys).toBeUndefined();
    expect((await send({ type: 'say', actor: { teamId: 'rcb', name: 'Totally New', key: friend.key }, text: 'thanks!' })).status).toBe(200);
  });

  it('keeps a declined phone out', async () => {
    const { send, host, friend } = await setup();
    await send({ type: 'removePlayer', actor: host, teamId: 'csk', name: 'Friend' });
    const asked = await send({ type: 'join', teamId: 'rcb', name: 'X', key: friend.key });
    await send({ type: 'answerJoin', actor: host, requestId: asked.body.joinRequests[0].id, accept: false });
    const again = await send({ type: 'join', teamId: 'kkr', name: 'Y', key: friend.key });
    expect(again.body.participants.find((p: { teamId: string }) => p.teamId === 'kkr').ownerName).toBe('');
    expect(again.body.joinRequests).toHaveLength(1);
  });

  it('drops the key when a team is freed, and gives the next owner a new one', async () => {
    const { data, room, send, host, friend } = await setup();
    await send({ type: 'removePlayer', actor: host, teamId: 'csk', name: 'Friend' });
    expect(data.get(room.code)!.room.seatKeys).toEqual({ mi: host.key });
    const next = await send({ type: 'join', teamId: 'csk', name: 'Someone' });
    expect(next.body.seat.key).not.toBe(friend.key);
    expect((await send({ type: 'say', actor: { teamId: 'csk', name: 'Someone', key: friend.key }, text: 'hi' })).status).toBe(403);
  });

  it('gives owners in rooms made before keys existed a key on their first move', async () => {
    const { data, room, send } = await setup();
    delete data.get(room.code)!.room.seatKeys;
    const first = await send({ type: 'say', actor: { teamId: 'mi', name: 'Host' }, text: 'still here' });
    expect(first.status).toBe(200);
    expect(first.body.seat.teamId).toBe('mi');
    // From now on the key is needed.
    expect((await send({ type: 'say', actor: { teamId: 'mi', name: 'Host' }, text: 'again' })).status).toBe(403);
    expect((await send({ type: 'say', actor: { teamId: 'mi', name: 'Host', key: first.body.seat.key }, text: 'again' })).status).toBe(200);
  });

  it('leaves the demo room open to everyone', async () => {
    const { store } = memoryStore();
    const res = await call(store, 'POST', '/api/rooms/DMJDLB/commands', { type: 'join', teamId: 'csk', name: 'Yuva' });
    expect(res.status).toBe(200);
    expect(res.body.seat).toBeUndefined();
  });
});

describe('timing', () => {
  it('sends the server clock with every answer, even "nothing changed"', async () => {
    const { store } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: '', hostName: 'A', teamId: 'mi' });
    const res = await handleRoomsRequest(req('GET', `/api/rooms/${room.code}?since=${room.version}`), store);
    expect(res.status).toBe(204);
    expect(Math.abs(Number(res.headers.get('x-server-now')) - Date.now())).toBeLessThan(1000);
  });

  it('accepts a bid that arrived in time even if storage is slow', async () => {
    const { store, data } = memoryStore();
    const { body: room } = await call(store, 'POST', '/api/rooms', { kind: 'create', roomName: '', hostName: 'A', teamId: 'mi' });
    const actor = { teamId: 'mi', name: 'A', key: room.seat.key };
    const path = `/api/rooms/${room.code}/commands`;
    const { body: live } = await call(store, 'POST', path, { type: 'startAuction', actor, timerSec: 5, poolSize: 80 });
    const cur = data.get(room.code)!.room.live!.current!;
    cur.startsAt = Date.now() - 1000;
    cur.endsAt = Date.now() + 100; // the hammer falls while storage is still loading
    const slow: RoomStore = {
      ...store,
      get: async (code) => {
        await new Promise((r) => setTimeout(r, 200));
        return store.get(code);
      },
    };
    const bid = await call(slow, 'POST', path, { type: 'bid', actor, playerId: live.live.current.playerId });
    expect(bid.status).toBe(200);
    expect(bid.body.live.current.bids).toHaveLength(1);
  });
});

describe('roomOps', () => {
  it('bumps the version on every change and never mutates the input', () => {
    const room = createEmptyRoom({ roomName: '', hostName: 'A', teamId: 'mi' }, 'ABCDEF');
    const next = applyCommand(room, { type: 'join', teamId: 'csk', name: 'B' });
    expect(next.version).toBe(room.version! + 1);
    expect(room.participants.find((p) => p.teamId === 'csk')!.ownerName).toBe('');
  });

  it('cleans and limits names', () => {
    const room = createEmptyRoom({ roomName: '', hostName: '  Sri   Vas ', teamId: 'mi' }, 'ABCDEF');
    expect(room.participants.find((p) => p.teamId === 'mi')!.ownerName).toBe('Sri Vas');
    expect(() => applyCommand(room, { type: 'join', teamId: 'csk', name: 'x'.repeat(25) })).toThrow(RoomError);
  });

  it('treats open and AI-run teams as claimable', () => {
    expect(isClaimable('')).toBe(true);
    expect(isClaimable('Zara (AI)')).toBe(true);
    expect(isClaimable('Srivas')).toBe(false);
  });
});
