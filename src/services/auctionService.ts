import type { TradeDraft } from '../lib/trade';
import {
  applyCommand,
  createEmptyRoom,
  createSimulatedRoom,
  isSeedRoom as isSeed,
  randomCode,
  RoomError,
  seedRoom,
  settleRoom,
  type Actor,
  type CreateRoomInput,
  type RoomCommand,
  type TradeAction,
} from '../server/roomOps';
import { syncServerClock } from '../lib/serverClock';
import { getIdentity, phoneKey, setIdentity } from '../lib/identity';
import type { AuctionMode, AuctionRoom, PlayerPool } from '../types/auction';
import type { TeamId } from '../types/team';

export type { CreateRoomInput, TradeAction };

/**
 * Data-access boundary for auction rooms. Every UI component goes through
 * these async functions.
 *
 * - Netlify build (VITE_BACKEND=netlify): rooms live on the server
 *   (/api/rooms, Netlify Blobs), so every phone sees the same room.
 * - Everywhere else (local dev, tests, the claude.ai artifact): rooms live in
 *   this browser's localStorage, using the same rules (server/roomOps).
 */

interface Backend {
  get(code: string, sinceVersion?: number): Promise<AuctionRoom | null | 'unchanged'>;
  create(input: CreateRoomInput): Promise<AuctionRoom>;
  simulate(): Promise<AuctionRoom>;
  command(code: string, cmd: RoomCommand): Promise<AuctionRoom>;
}

// ---------- browser-only backend ----------

const STORAGE_KEY = 'bidroom.rooms.v2';
const LOCAL_LATENCY_MS = 250;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = <T>(value: T): T => structuredClone(value);

function localBackend(): Backend {
  const rooms = new Map<string, AuctionRoom>();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) for (const room of Object.values(JSON.parse(raw) as Record<string, AuctionRoom>)) rooms.set(room.code, room);
  } catch {
    // Storage unavailable or corrupt: start from seed data.
  }
  const persist = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(rooms)));
    } catch {
      // Non-fatal: changes just won't survive a reload.
    }
  };
  const find = (code: string) => {
    const room = rooms.get(code) ?? seedRoom(code);
    if (!room) return null;
    // Same clock rule as the server: close a lot whose time is up.
    const settled = settleRoom(room);
    if (settled) {
      rooms.set(code, settled);
      persist();
      return settled;
    }
    return room;
  };
  const freshCode = () => {
    let code: string;
    do code = randomCode();
    while (rooms.has(code) || isSeed(code));
    return code;
  };
  const save = (room: AuctionRoom) => {
    rooms.set(room.code, room);
    persist();
    return clone(room);
  };

  return {
    async get(code, since) {
      await delay(LOCAL_LATENCY_MS);
      const room = find(code.toUpperCase());
      if (!room) return null;
      if (since !== undefined && since === (room.version ?? 0)) return 'unchanged';
      return clone(room);
    },
    async create(input) {
      await delay(LOCAL_LATENCY_MS);
      return save(createEmptyRoom(input, freshCode()));
    },
    async simulate() {
      await delay(LOCAL_LATENCY_MS);
      return save(createSimulatedRoom(freshCode()));
    },
    async command(code, cmd) {
      await delay(LOCAL_LATENCY_MS);
      const room = find(code.toUpperCase());
      if (!room) throw new RoomError('Room not found', 404);
      return save(applyCommand(room, cmd));
    },
  };
}

// ---------- server backend (Netlify) ----------

const READ_TIMEOUT_MS = 8000;

/** Aborts after `ms`; undefined on old browsers without AbortSignal.timeout. */
const timeoutSignal = (ms: number) => (typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined);

async function api<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T | null }> {
  let res: Response;
  const sentAt = Date.now();
  try {
    res = await fetch(`/api/rooms${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new Error("Can't reach the server. Check your internet connection and try again.");
  }
  const clock = Number(res.headers.get('x-server-now') ?? NaN);
  syncServerClock(clock, sentAt, Date.now());
  if (res.status === 204) return { status: 204, body: null };
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok && res.status !== 404) throw new Error(body?.error ?? `Server error (${res.status})`);
  return { status: res.status, body };
}

/** Adds this phone's seat key to a command for its own team. */
function withSeatKey(code: string, cmd: RoomCommand): RoomCommand {
  // Joining: always show this phone's key, so a kicked phone's join goes to the host as a request.
  if (cmd.type === 'join') return cmd.key ? cmd : { ...cmd, key: phoneKey(code) };
  const mine = getIdentity(code);
  if (!mine?.key) return cmd;
  if ('actor' in cmd && cmd.actor && cmd.actor.teamId === mine.teamId && !cmd.actor.key) return { ...cmd, actor: { ...cmd.actor, key: mine.key } } as RoomCommand;
  return cmd;
}

/** Remembers the seat key the server sent for a team this phone just claimed, and keeps it out of the room. */
function keepSeat(room: AuctionRoom): AuctionRoom {
  const { seat, ...rest } = room;
  if (seat) {
    const owner = rest.participants.find((p) => p.teamId === seat.teamId)?.ownerName;
    if (owner) setIdentity(rest.code, { teamId: seat.teamId, name: owner, key: seat.key });
  }
  return rest;
}

function remoteBackend(): Backend {
  return {
    async get(code, since) {
      const q = since !== undefined ? `?since=${since}` : '';
      const { status, body } = await api<AuctionRoom>(`/${encodeURIComponent(code.toUpperCase())}${q}`, {
        // A request lost on a weak signal must not freeze the auction.
        signal: timeoutSignal(READ_TIMEOUT_MS),
      });
      if (status === 204) return 'unchanged';
      if (status === 404) return null;
      return body;
    },
    async create(input) {
      return keepSeat((await api<AuctionRoom>('', { method: 'POST', body: JSON.stringify({ kind: 'create', ...input }) })).body!);
    },
    async simulate() {
      return (await api<AuctionRoom>('', { method: 'POST', body: JSON.stringify({ kind: 'simulate' }) })).body!;
    },
    async command(code, cmd) {
      const { status, body } = await api<AuctionRoom & { error?: string }>(`/${encodeURIComponent(code.toUpperCase())}/commands`, {
        method: 'POST',
        body: JSON.stringify(withSeatKey(code, cmd)),
      });
      if (status === 404) throw new Error(body?.error ?? 'Room not found');
      return keepSeat(body!);
    },
  };
}

export const SHARED_ROOMS = import.meta.env.VITE_BACKEND === 'netlify';

let backend: Backend | null = null;

const be = () => (backend ??= SHARED_ROOMS ? remoteBackend() : localBackend());

// ---------- public API (unchanged for the UI) ----------

export async function getRoom(code: string): Promise<AuctionRoom | null> {
  const r = await be().get(code);
  return r === 'unchanged' ? null : r;
}

/** Latest room, or 'unchanged' when the room is still at `version`. */
export function pollRoom(code: string, version: number): Promise<AuctionRoom | null | 'unchanged'> {
  return be().get(code, version);
}

export async function roomExists(code: string): Promise<boolean> {
  return (await getRoom(code)) !== null;
}

export function createRoom(input: CreateRoomInput): Promise<AuctionRoom> {
  return be().create(input);
}

/** Creates a room whose squads are filled by a full AI auction. */
export function simulateMockAuction(): Promise<AuctionRoom> {
  return be().simulate();
}

/** True for the built-in demo rooms, which can be reset to their seed data. */
export function isSeedRoom(code: string): boolean {
  return isSeed(code);
}

export function resetRoom(code: string): Promise<AuctionRoom> {
  return be().command(code, { type: 'reset' });
}

/** Claims a franchise in a room (or re-joins it under the same name). */
export function joinRoom(code: string, teamId: TeamId, name: string): Promise<AuctionRoom> {
  return be().command(code, { type: 'join', teamId, name });
}

/** Saves (or clears, with `null`) a team's playing XI. */
export function savePlayingXI(code: string, teamId: TeamId, playerIds: string[] | null, actor?: Actor): Promise<AuctionRoom> {
  return be().command(code, { type: 'saveXI', actor, teamId, playerIds });
}

export function proposeTrade(code: string, draft: TradeDraft, actor?: Actor): Promise<AuctionRoom> {
  return be().command(code, { type: 'proposeTrade', actor, draft });
}

export function respondToTrade(code: string, tradeId: string, action: TradeAction, actor?: Actor): Promise<AuctionRoom> {
  return be().command(code, { type: 'respondTrade', actor, tradeId, action });
}

// ---------- live auction ----------

export type { Actor };

export interface StartOptions {
  timerSec: number;
  poolSize: number;
  mode: AuctionMode;
  players: PlayerPool;
  /** How many teams without an owner the computer runs. */
  aiTeams: number;
  /** Bring unsold players back once at half price. */
  secondRound: boolean;
}

export function startAuction(code: string, actor: Actor, options: StartOptions): Promise<AuctionRoom> {
  return be().command(code, { type: 'startAuction', actor, ...options });
}

export type AuctionControl = 'pauseAuction' | 'resumeAuction' | 'stopAuction';

export function controlAuction(code: string, actor: Actor, action: AuctionControl): Promise<AuctionRoom> {
  return be().command(code, { type: action, actor });
}

export function setBidTimer(code: string, actor: Actor, timerSec: number): Promise<AuctionRoom> {
  return be().command(code, { type: 'setTimer', actor, timerSec });
}

/** Says you don't want this player; once every owner has passed he is settled at once. */
export function passPlayer(code: string, actor: Actor, playerId: string): Promise<AuctionRoom> {
  return be().command(code, { type: 'pass', actor, playerId });
}

/** `priceCr` is the price on the button; the server refuses the bid if it has moved on. */
export function placeBid(code: string, actor: Actor, playerId: string, priceCr: number): Promise<AuctionRoom> {
  return be().command(code, { type: 'bid', actor, playerId, priceCr });
}

/** Sends a chat message or a single-emoji reaction to everyone in the room. */
export function sayInRoom(code: string, actor: Actor, text: string): Promise<AuctionRoom> {
  return be().command(code, { type: 'say', actor, text });
}

/** Host only: takes a player out of the room. They can't join again under that name. */
export function removePlayer(code: string, actor: Actor, teamId: TeamId, name: string): Promise<AuctionRoom> {
  return be().command(code, { type: 'removePlayer', actor, teamId, name });
}

/** Host only: lets a kicked player back in (into the team they asked for), or not. */
export function answerJoinRequest(code: string, actor: Actor, requestId: number, accept: boolean): Promise<AuctionRoom> {
  return be().command(code, { type: 'answerJoin', actor, requestId, accept });
}

/** Host only: a locked room lets nobody new in. */
export function lockRoom(code: string, actor: Actor, locked: boolean): Promise<AuctionRoom> {
  return be().command(code, { type: 'lockRoom', actor, locked });
}

/** Host only: hands the host controls to another player. */
export function makeHost(code: string, actor: Actor, teamId: TeamId): Promise<AuctionRoom> {
  return be().command(code, { type: 'makeHost', actor, teamId });
}

/** Host only: chat and reactions for the other players. */
export function setChat(code: string, actor: Actor, on: boolean): Promise<AuctionRoom> {
  return be().command(code, { type: 'setChat', actor, on });
}

/** Host only: tools for the player on the block, or for the last result. */
export type LotTool = 'closeLot' | 'addTime' | 'undoLast';

export function runLotTool(code: string, actor: Actor, tool: LotTool, playerId: string): Promise<AuctionRoom> {
  return be().command(code, { type: tool, actor, playerId });
}

/** Host only: back to the lobby with the same people. Clears the finished auction. */
export function playAgain(code: string, actor: Actor): Promise<AuctionRoom> {
  return be().command(code, { type: 'playAgain', actor });
}
