import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSquad } from '../lib/squad';
import { autoPickXI } from '../lib/xi';
import type { AuctionRoom } from '../types/auction';

/** In-memory localStorage so persistence can be tested in Node. */
class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

let svc: typeof import('./auctionService');
let storage: MemoryStorage;

beforeEach(async () => {
  vi.resetModules();
  storage = new MemoryStorage();
  vi.stubGlobal('localStorage', storage);
  svc = await import('./auctionService');
});

const csk = (room: AuctionRoom) => room.participants.find((p) => p.teamId === 'csk')!;

describe('rooms', () => {
  it('finds the demo room case-insensitively and returns copies', async () => {
    const a = (await svc.getRoom('dmjdlb'))!;
    expect(a.code).toBe('DMJDLB');
    a.participants[0].purchases = [];
    const b = (await svc.getRoom('DMJDLB'))!;
    expect(b.participants[0].purchases.length).toBeGreaterThan(0);
  });

  it('returns null for unknown rooms', async () => {
    expect(await svc.getRoom('NOPE00')).toBeNull();
    expect(await svc.roomExists('NOPE00')).toBe(false);
  });

  it('creates an empty room owned by the host and persists it', async () => {
    const room = await svc.createRoom({ roomName: '  ', hostName: ' Sam ', teamId: 'mi' });
    expect(room.code).toMatch(/^[A-Z]{6}$/);
    expect(room.name).toBe('New Auction');
    expect(room.participants).toHaveLength(10);
    expect(room.participants.every((p) => p.purchases.length === 0)).toBe(true);
    expect(room.participants.find((p) => p.teamId === 'mi')!.ownerName).toBe('Sam');
    expect(storage.getItem('bidroom.rooms.v2')).toContain(room.code);
    expect(svc.isSeedRoom(room.code)).toBe(false);
  });

  it('reloads persisted rooms after a "page refresh"', async () => {
    const room = await svc.createRoom({ roomName: 'Keep me', hostName: 'A', teamId: 'csk' });
    vi.resetModules();
    const fresh = await import('./auctionService');
    expect((await fresh.getRoom(room.code))!.name).toBe('Keep me');
  });

  it('survives corrupt storage', async () => {
    storage.setItem('bidroom.rooms.v2', '{not json');
    vi.resetModules();
    const fresh = await import('./auctionService');
    expect(await fresh.getRoom('DMJDLB')).not.toBeNull();
  });
});

describe('playing XI', () => {
  it('saves a legal XI, rejects illegal ones and clears', async () => {
    const room = (await svc.getRoom('DMJDLB'))!;
    const xi = autoPickXI(buildSquad(csk(room))).map((p) => p.id);
    const saved = await svc.savePlayingXI('DMJDLB', 'csk', xi);
    expect(csk(saved).playingXI).toEqual(xi);

    await expect(svc.savePlayingXI('DMJDLB', 'csk', xi.slice(0, 10))).rejects.toThrow(/Pick 1 more/);
    await expect(svc.savePlayingXI('DMJDLB', 'csk', [...xi.slice(0, 10), 'jasprit-bumrah'])).rejects.toThrow(/in the squad/);

    const cleared = await svc.savePlayingXI('DMJDLB', 'csk', null);
    expect(csk(cleared).playingXI).toBeUndefined();
  });

  it('rejects unknown rooms and teams', async () => {
    await expect(svc.savePlayingXI('NOPE00', 'csk', [])).rejects.toThrow(/Room not found/);
  });
});

describe('trade lifecycle', () => {
  const swap = { fromTeamId: 'csk' as const, toTeamId: 'mi' as const, offeredPlayerIds: ['shivam-dube'], requestedPlayerIds: ['tilak-varma'], cashCr: 2 };

  it('proposes, then accepts and applies', async () => {
    const proposed = await svc.proposeTrade('DMJDLB', swap);
    const t = proposed.trades![0];
    expect(t.status).toBe('pending');
    const done = await svc.respondToTrade('DMJDLB', t.id, 'accept');
    expect(done.trades![0].status).toBe('accepted');
    expect(csk(done).purchases.some((p) => p.playerId === 'tilak-varma')).toBe(true);
    expect(csk(done).purseAdjustmentCr).toBe(-2);
  });

  it('rejects an invalid proposal', async () => {
    await expect(svc.proposeTrade('DMJDLB', { ...swap, cashCr: 50 })).rejects.toThrow(/can't afford/);
  });

  it('rejects and withdraws without moving anyone', async () => {
    let room = await svc.proposeTrade('DMJDLB', swap);
    room = await svc.respondToTrade('DMJDLB', room.trades![0].id, 'reject');
    expect(room.trades![0].status).toBe('rejected');
    room = await svc.proposeTrade('DMJDLB', swap);
    room = await svc.respondToTrade('DMJDLB', room.trades![1].id, 'cancel');
    expect(room.trades![1]).toMatchObject({ status: 'cancelled', note: 'Withdrawn by the proposer' });
    expect(csk(room).purchases.some((p) => p.playerId === 'shivam-dube')).toBe(true);
  });

  it('cannot respond to a closed offer twice', async () => {
    const room = await svc.proposeTrade('DMJDLB', swap);
    await svc.respondToTrade('DMJDLB', room.trades![0].id, 'reject');
    await expect(svc.respondToTrade('DMJDLB', room.trades![0].id, 'accept')).rejects.toThrow(/no longer open/);
  });

  it('auto-cancels other offers that became impossible', async () => {
    await svc.proposeTrade('DMJDLB', swap);
    // Second offer for the same player to a different team.
    const room = await svc.proposeTrade('DMJDLB', { ...swap, toTeamId: 'rcb', requestedPlayerIds: ['devdutt-padikkal'], cashCr: 0 });
    const done = await svc.respondToTrade('DMJDLB', room.trades![0].id, 'accept');
    expect(done.trades![1].status).toBe('cancelled');
    expect(done.trades![1].note).toMatch(/Auto-cancelled: Shivam Dube is no longer in CSK/);
  });

  it('cancels at accept time if the trade is no longer valid', async () => {
    const r1 = await svc.proposeTrade('DMJDLB', swap);
    const r2 = await svc.proposeTrade('DMJDLB', { ...swap, toTeamId: 'rcb', requestedPlayerIds: [], cashCr: 0 });
    // Accept the RCB one first via its id; the MI one then becomes impossible and is auto-cancelled.
    const done = await svc.respondToTrade('DMJDLB', r2.trades![1].id, 'accept');
    expect(done.trades!.find((t) => t.id === r1.trades![0].id)!.status).toBe('cancelled');
  });
});

describe('reset & simulation', () => {
  it('resets only demo rooms back to seed data', async () => {
    await svc.proposeTrade('DMJDLB', { fromTeamId: 'csk', toTeamId: 'mi', offeredPlayerIds: ['ms-dhoni'], requestedPlayerIds: [], cashCr: 0 });
    const reset = await svc.resetRoom('DMJDLB');
    expect(reset.trades ?? []).toEqual([]);
    const created = await svc.createRoom({ roomName: 'x', hostName: 'y', teamId: 'csk' });
    await expect(svc.resetRoom(created.code)).rejects.toThrow(/demo rooms/);
  });

  it('simulates a full auction into a new, persisted room', async () => {
    const room = await svc.simulateMockAuction();
    expect(room.status).toBe('completed');
    expect(room.auctionLog!.length).toBeGreaterThan(300);
    expect(room.participants.every((p) => p.purchases.length >= 18 && p.ownerName.endsWith('(AI)'))).toBe(true);
    expect(await svc.getRoom(room.code)).not.toBeNull();
  });
});
