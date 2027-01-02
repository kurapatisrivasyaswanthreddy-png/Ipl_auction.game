/**
 * Room rules shared by the browser-only backend and the Netlify Function.
 * Everything here is pure: it takes a room (or inputs) and returns/edits a
 * room, throwing `RoomError` with a player-facing message when a rule fails.
 */
import { MOCK_ROOMS } from '../data/mockAuction';
import { PLAYERS } from '../data/players';
import { TEAMS } from '../data/teams';
import { pickPool, seedFromString, simulateAuction } from '../lib/auctionSim';
import { addMessage, cleanMessage, MAX_MESSAGE_LENGTH, sendingTooFast } from '../lib/chat';
import { buildSquad } from '../lib/squad';
import { applyTrade, validateTrade, type TradeDraft } from '../lib/trade';
import { validateXI } from '../lib/xi';
import { addTime, closeNow, LiveRuleError, passLot, pauseLive, placeBid, resumeLive, setTimer, settleLive, startLive, stopLive, undoLast } from './liveAuction';
import { AI_SUFFIX, aiOwnerName, isClaimable, isJoinable, wasRemoved } from './owners';
import type { AuctionMode, AuctionRoom, PlayerPool, Trade } from '../types/auction';
import type { TeamId } from '../types/team';

export { AI_SUFFIX, isClaimable };

export class RoomError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export const NO_OWNER_TO_ANSWER = 'Nobody owns that team, so no one can answer the offer';

export type TradeAction = 'accept' | 'reject' | 'cancel';

/** Who is acting: the team they claimed in this room and the name they claimed it with. */
export interface Actor {
  teamId: TeamId;
  name: string;
  /** Seat key from the server when this phone claimed the team (shared rooms). */
  key?: string;
}

export type RoomCommand =
  /** `key`: this phone's seat key for the team, when taking back a team it already owns. */
  | { type: 'join'; teamId: TeamId; name: string; key?: string }
  | { type: 'startAuction'; actor: Actor; timerSec: number; poolSize: number; mode?: AuctionMode; players?: PlayerPool; aiTeams?: number; secondRound?: boolean }
  | { type: 'pauseAuction'; actor: Actor }
  | { type: 'resumeAuction'; actor: Actor }
  | { type: 'stopAuction'; actor: Actor }
  | { type: 'setTimer'; actor: Actor; timerSec: number }
  /** `priceCr`: the price the player saw. Optional so pages loaded before this field keep working. */
  | { type: 'bid'; actor: Actor; playerId: string; priceCr?: number }
  | { type: 'pass'; actor: Actor; playerId: string }
  | { type: 'saveXI'; actor?: Actor; teamId: TeamId; playerIds: string[] | null }
  | { type: 'proposeTrade'; actor?: Actor; draft: TradeDraft }
  | { type: 'respondTrade'; actor?: Actor; tradeId: string; action: TradeAction }
  | { type: 'say'; actor: Actor; text: string }
  /** `name`: who the host saw in that team, in case someone else has it by now. */
  | { type: 'removePlayer'; actor: Actor; teamId: TeamId; name: string }
  | { type: 'lockRoom'; actor: Actor; locked: boolean }
  /** The host hands over to another player. */
  | { type: 'makeHost'; actor: Actor; teamId: TeamId }
  /** Chat and reactions for everyone but the host. */
  | { type: 'setChat'; actor: Actor; on: boolean }
  /** Ends bidding on this player now: sold to the highest bidder, or unsold. */
  | { type: 'closeLot'; actor: Actor; playerId: string }
  | { type: 'addTime'; actor: Actor; playerId: string }
  /** Takes back the last result; that player comes up again next. `playerId`: who the host saw. */
  | { type: 'undoLast'; actor: Actor; playerId: string }
  /** Back to the lobby with the same people, for another auction. */
  | { type: 'playAgain'; actor: Actor }
  /** A kicked player asks to come back (the server turns their join into this). */
  | { type: 'requestJoin'; teamId: TeamId; name: string; key?: string }
  /** Host only: let a kicked player back in, or not. */
  | { type: 'answerJoin'; actor: Actor; requestId: number; accept: boolean }
  | { type: 'reset' };

export interface CreateRoomInput {
  roomName: string;
  hostName: string;
  teamId: TeamId;
}

// ---------- codes ----------

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomCode(): string {
  return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
}

export const isValidCode = (code: string) => /^[A-Z0-9]{6}$/.test(code);

// ---------- seeds ----------

export function isSeedRoom(code: string): boolean {
  return MOCK_ROOMS.some((r) => r.code === code);
}

export function seedRoom(code: string): AuctionRoom | null {
  const seed = MOCK_ROOMS.find((r) => r.code === code);
  return seed ? { ...structuredClone(seed), version: 0 } : null;
}

// ---------- creation ----------

const cleanName = (raw: unknown, field: string): string => {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new RoomError(`Enter ${field}`);
  // Names with this ending mark computer-run teams, which anyone may take over.
  if (name.toLowerCase().endsWith(AI_SUFFIX.toLowerCase())) throw new RoomError('Names can\'t end with "(AI)"');
  if (name.length > 24) throw new RoomError(`Keep ${field} to 24 characters`);
  return name;
};

const isTeamId = (id: unknown): id is TeamId => TEAMS.some((t) => t.id === id);

export function createEmptyRoom(input: CreateRoomInput, code: string, now = new Date()): AuctionRoom {
  const hostName = cleanName(input.hostName, 'your name');
  if (!isTeamId(input.teamId)) throw new RoomError('Pick a franchise');
  const roomName = typeof input.roomName === 'string' ? input.roomName.trim().slice(0, 40) : '';
  return {
    code,
    name: roomName || 'New Auction',
    status: 'lobby',
    purseCr: 120,
    maxSquadSize: 25,
    maxOverseas: 8,
    createdAt: now.toISOString(),
    version: 1,
    hostTeamId: input.teamId,
    trades: [],
    participants: TEAMS.map((team) => ({
      teamId: team.id,
      ownerName: team.id === input.teamId ? hostName : '',
      purchases: [],
    })),
  };
}

/** Enough for ten full squads; the other 500 would only go unsold. */
const MOCK_POOL_SIZE = 312;

/** A room whose squads were filled by a full AI auction over the pool. */
export function createSimulatedRoom(code: string, now = new Date()): AuctionRoom {
  const config = { seed: seedFromString(code), purseCr: 120, minSquadSize: 18, maxSquadSize: 25, maxOverseas: 8 };
  const { purchases, lots } = simulateAuction(
    TEAMS.map((t) => t.id),
    pickPool(PLAYERS, MOCK_POOL_SIZE),
    config,
  );
  return {
    code,
    name: 'AI Mock Auction',
    status: 'completed',
    purseCr: config.purseCr,
    maxSquadSize: config.maxSquadSize,
    maxOverseas: config.maxOverseas,
    createdAt: now.toISOString(),
    version: 1,
    trades: [],
    auctionLog: lots,
    participants: TEAMS.map((team, i) => ({
      teamId: team.id,
      ownerName: aiOwnerName(i),
      purchases: purchases[team.id],
    })),
  };
}

// ---------- commands ----------

const newTradeId = () => `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** The actor must own the team they say they're acting for. */
function requireMember(room: AuctionRoom, actor: Actor | undefined): Actor {
  const p = actor && room.participants.find((x) => x.teamId === actor.teamId);
  if (!actor || !p || isClaimable(p.ownerName) || p.ownerName.trim().toLowerCase() !== String(actor.name ?? '').trim().toLowerCase()) {
    throw new RoomError('Join a team in this room first', 403);
  }
  return actor;
}

/** Only the room's creator runs the auction (older rooms without a host: any member). */
function requireHost(room: AuctionRoom, actor: Actor | undefined): void {
  const a = requireMember(room, actor);
  if (room.hostTeamId && a.teamId !== room.hostTeamId) {
    const host = room.participants.find((p) => p.teamId === room.hostTeamId);
    throw new RoomError(`Only the host${host?.ownerName ? ` (${host.ownerName})` : ''} can do that`, 403);
  }
}

/** Clears the finished auction. People, host, lock and chat stay; AI teams leave until the next start. */
function playAgain(room: AuctionRoom): void {
  if (room.live?.state !== 'ended') throw new RoomError('Finish this auction first', 409);
  delete room.live;
  delete room.auctionLog;
  room.trades = [];
  room.status = 'lobby';
  for (const p of room.participants) {
    if (isClaimable(p.ownerName)) p.ownerName = '';
    p.purchases = [];
    delete p.playingXI;
    delete p.purseAdjustmentCr;
  }
}

/**
 * Takes a player out of the room. Before the auction their team opens up again;
 * afterwards an AI owner runs it, so its players and any leading bid still count.
 */
function removePlayer(room: AuctionRoom, teamId: TeamId, name: string, iso: string): void {
  const i = room.participants.findIndex((p) => p.teamId === teamId);
  const p = room.participants[i];
  if (!p || isClaimable(p.ownerName) || p.ownerName.toLowerCase() !== name.trim().toLowerCase()) throw new RoomError('That player has already left', 409);
  if (!room.hostTeamId || teamId === room.hostTeamId) throw new RoomError("The host can't be removed");
  const gone = p.ownerName;
  p.ownerName = room.status === 'lobby' ? '' : aiOwnerName(i);
  delete p.playingXI;
  room.removed = [...new Set([...(room.removed ?? []), gone.toLowerCase()])];
  room.messages = room.messages?.filter((m) => m.teamId !== teamId || m.name !== gone);
  for (const t of room.trades ?? []) {
    if (t.status !== 'pending' || (t.fromTeamId !== teamId && t.toTeamId !== teamId)) continue;
    t.status = 'cancelled';
    t.resolvedAt = iso;
    t.note = `${gone} left the room`;
  }
}

const MAX_JOIN_REQUESTS = 10;

/** Adds (or refreshes) a kicked player's request to come back. */
function addJoinRequest(room: AuctionRoom, teamId: TeamId, name: string, now: number): void {
  const others = (room.joinRequests ?? []).filter((r) => r.name.toLowerCase() !== name.toLowerCase());
  if (others.length >= MAX_JOIN_REQUESTS) throw new RoomError('The host has too many requests to answer. Try again later.', 429);
  const id = Math.max(0, ...(room.joinRequests ?? []).map((r) => r.id), room.lastRequestId ?? 0) + 1;
  room.lastRequestId = id;
  room.joinRequests = [...others, { id, name, teamId, at: now }];
}

/**
 * Shared rooms: XIs and trades may only be changed by the team they belong to.
 * The demo room and browser-only rooms are single-player playgrounds where one
 * person acts for every team, so callers there skip this check.
 */
export function authorizeCommand(room: AuctionRoom, cmd: RoomCommand): void {
  const mustBe = (actor: Actor | undefined, teamId: TeamId | undefined) => {
    if (requireMember(room, actor).teamId !== teamId) throw new RoomError('You can only do this for your own team', 403);
  };
  if (cmd.type === 'saveXI') mustBe(cmd.actor, cmd.teamId);
  else if (cmd.type === 'proposeTrade') {
    mustBe(cmd.actor, cmd.draft?.fromTeamId);
    const partner = room.participants.find((p) => p.teamId === cmd.draft?.toTeamId);
    if (partner && isClaimable(partner.ownerName)) throw new RoomError(NO_OWNER_TO_ANSWER);
  } else if (cmd.type === 'respondTrade') {
    const trade = room.trades?.find((t) => t.id === cmd.tradeId);
    // A missing trade gets its own message from applyCommand.
    if (trade) mustBe(cmd.actor, cmd.action === 'cancel' ? trade.fromTeamId : trade.toTeamId);
    else requireMember(room, cmd.actor);
  }
}

/** Runs the live-auction clock. Returns a new room if a lot closed, else null. */
export function settleRoom(room: AuctionRoom, now = new Date()): AuctionRoom | null {
  if (room.live?.state !== 'running') return null;
  const next = structuredClone(room);
  if (!settleLive(next, now.getTime())) return null;
  next.version = (room.version ?? 0) + 1;
  return next;
}

const live = <T>(fn: () => T): T => {
  try {
    return fn();
  } catch (e) {
    if (e instanceof LiveRuleError) throw new RoomError(e.message, 409);
    throw e;
  }
};

/**
 * Applies one command to a copy of the room and returns the new room with a
 * bumped version. Throws RoomError when the command breaks a rule.
 */
export function applyCommand(room: AuctionRoom, cmd: RoomCommand, now = new Date()): AuctionRoom {
  if (cmd.type === 'reset') {
    const seed = seedRoom(room.code);
    if (!seed) throw new RoomError('Only demo rooms can be reset');
    return { ...seed, version: (room.version ?? 0) + 1 };
  }

  const next = structuredClone(room);
  const iso = now.toISOString();
  const t = now.getTime();
  // The clock runs first, so a late bid can't land on a player whose time is up.
  settleLive(next, t);

  switch (cmd.type) {
    case 'startAuction':
      requireHost(next, cmd.actor);
      live(() => startLive(next, { timerSec: cmd.timerSec, poolSize: cmd.poolSize, mode: cmd.mode, players: cmd.players, aiTeams: cmd.aiTeams, secondRound: cmd.secondRound }, t));
      break;
    case 'pauseAuction':
      requireHost(next, cmd.actor);
      live(() => pauseLive(next, t));
      break;
    case 'resumeAuction':
      requireHost(next, cmd.actor);
      live(() => resumeLive(next, t));
      break;
    case 'stopAuction':
      requireHost(next, cmd.actor);
      live(() => stopLive(next, t));
      break;
    case 'setTimer':
      requireHost(next, cmd.actor);
      live(() => setTimer(next, Number(cmd.timerSec)));
      break;
    case 'bid': {
      const actor = requireMember(next, cmd.actor);
      live(() => placeBid(next, actor.teamId, String(cmd.playerId), t, cmd.priceCr));
      break;
    }
    case 'pass': {
      const actor = requireMember(next, cmd.actor);
      live(() => passLot(next, actor.teamId, String(cmd.playerId), t));
      break;
    }
    case 'lockRoom':
      requireHost(next, cmd.actor);
      if (cmd.locked === true) next.locked = true;
      else delete next.locked;
      break;
    case 'makeHost': {
      requireHost(next, cmd.actor);
      const p = next.participants.find((x) => x.teamId === cmd.teamId);
      if (!p || isClaimable(p.ownerName)) throw new RoomError('Pick a player in this room');
      next.hostTeamId = p.teamId;
      break;
    }
    case 'setChat':
      requireHost(next, cmd.actor);
      if (cmd.on === false) next.chatOff = true;
      else delete next.chatOff;
      break;
    case 'closeLot': {
      requireHost(next, cmd.actor);
      live(() => closeNow(next, cmd.actor.teamId, String(cmd.playerId), t));
      break;
    }
    case 'addTime':
      requireHost(next, cmd.actor);
      live(() => addTime(next, String(cmd.playerId), t));
      break;
    case 'undoLast': {
      requireHost(next, cmd.actor);
      const what = live(() => undoLast(next, String(cmd.playerId)));
      // Everyone should know why a player left their squad.
      addMessage(next, cmd.actor.teamId, next.participants.find((p) => p.teamId === cmd.actor.teamId)!.ownerName, `↩️ ${what}`, t);
      break;
    }
    case 'playAgain':
      requireHost(next, cmd.actor);
      playAgain(next);
      break;
    case 'removePlayer':
      requireHost(next, cmd.actor);
      removePlayer(next, cmd.teamId, String(cmd.name ?? ''), iso);
      break;
    case 'say': {
      const actor = requireMember(next, cmd.actor);
      if (next.chatOff && actor.teamId !== next.hostTeamId) throw new RoomError('The host turned chat off', 403);
      const text = cleanMessage(cmd.text);
      if (!text) throw new RoomError('Type a message first');
      if (text.length > MAX_MESSAGE_LENGTH) throw new RoomError(`Keep messages to ${MAX_MESSAGE_LENGTH} characters`);
      if (sendingTooFast(next, actor.teamId, t)) throw new RoomError('Slow down a little', 429);
      // The name as the room knows it, not as the sender typed it.
      addMessage(next, actor.teamId, next.participants.find((p) => p.teamId === actor.teamId)!.ownerName, text, t);
      break;
    }
    case 'join': {
      const name = cleanName(cmd.name, 'your name');
      const p = next.participants.find((x) => x.teamId === cmd.teamId);
      if (!p) throw new RoomError('That franchise is not in this room');
      const sameName = p.ownerName.trim().toLowerCase() === name.toLowerCase();
      if (!isClaimable(p.ownerName) && !sameName) {
        const short = TEAMS.find((t) => t.id === cmd.teamId)?.shortName ?? cmd.teamId;
        throw new RoomError(`${short} is already taken by ${p.ownerName}. Pick another franchise.`, 409);
      }
      // Kicked before: the host decides whether they come back.
      if (!sameName && wasRemoved(next, name)) {
        addJoinRequest(next, cmd.teamId, name, t);
        break;
      }
      if (!sameName && next.locked) throw new RoomError('The host has locked this room', 403);
      if (!sameName && !isJoinable(next, p)) throw new RoomError('This mini auction started without that team. Take over an AI team instead.', 409);
      p.ownerName = name;
      break;
    }

    case 'requestJoin': {
      const name = cleanName(cmd.name, 'your name');
      if (!next.participants.some((x) => x.teamId === cmd.teamId)) throw new RoomError('That franchise is not in this room');
      addJoinRequest(next, cmd.teamId, name, t);
      break;
    }

    case 'answerJoin': {
      requireHost(next, cmd.actor);
      const req = next.joinRequests?.find((r) => r.id === Number(cmd.requestId));
      if (!req) throw new RoomError('That request is no longer open', 409);
      if (cmd.accept === true) {
        const p = next.participants.find((x) => x.teamId === req.teamId)!;
        if (!isClaimable(p.ownerName)) {
          const short = TEAMS.find((x) => x.id === req.teamId)?.shortName ?? req.teamId;
          throw new RoomError(`${short} is taken now. Decline, and ask ${req.name} to pick another team.`, 409);
        }
        p.ownerName = req.name;
        next.removed = next.removed?.filter((n) => n !== req.name.toLowerCase());
        if (!next.removed?.length) delete next.removed;
      }
      next.joinRequests = next.joinRequests!.filter((r) => r.id !== req.id);
      if (!next.joinRequests.length) delete next.joinRequests;
      break;
    }

    case 'saveXI': {
      const p = next.participants.find((x) => x.teamId === cmd.teamId);
      if (!p) throw new RoomError('That franchise is not in this room');
      if (cmd.playerIds === null) {
        delete p.playingXI;
        break;
      }
      if (!Array.isArray(cmd.playerIds)) throw new RoomError('Send a list of players');
      const xi = buildSquad(p).filter((x) => cmd.playerIds!.includes(x.id));
      if (xi.length !== cmd.playerIds.length) throw new RoomError('Every XI player must be in the squad');
      const validation = validateXI(xi);
      if (!validation.valid) throw new RoomError(validation.issues[0]);
      p.playingXI = [...cmd.playerIds];
      break;
    }

    case 'proposeTrade': {
      const d = cmd.draft;
      if (!d || typeof d !== 'object') throw new RoomError('Send a trade offer');
      const draft: TradeDraft = {
        fromTeamId: d.fromTeamId,
        toTeamId: d.toTeamId,
        offeredPlayerIds: Array.isArray(d.offeredPlayerIds) ? d.offeredPlayerIds.map(String) : [],
        requestedPlayerIds: Array.isArray(d.requestedPlayerIds) ? d.requestedPlayerIds.map(String) : [],
        cashCr: Math.round(Number(d.cashCr) * 100) / 100,
      };
      const issues = validateTrade(next, draft);
      if (issues.length) throw new RoomError(issues[0]);
      const trade: Trade = { id: newTradeId(), ...draft, status: 'pending', createdAt: iso };
      next.trades = [...(next.trades ?? []), trade];
      break;
    }

    case 'respondTrade': {
      const trades = next.trades ?? [];
      const trade = trades.find((t) => t.id === cmd.tradeId);
      if (!trade || trade.status !== 'pending') throw new RoomError('This offer is no longer open', 409);
      trade.resolvedAt = iso;
      if (cmd.action === 'reject') {
        trade.status = 'rejected';
      } else if (cmd.action === 'cancel') {
        trade.status = 'cancelled';
        trade.note = 'Withdrawn by the proposer';
      } else if (cmd.action === 'accept') {
        const issues = validateTrade(next, trade);
        if (issues.length) {
          trade.status = 'cancelled';
          trade.note = `Could not complete: ${issues[0]}`;
        } else {
          applyTrade(next, trade);
          trade.status = 'accepted';
          // Other open offers that are now impossible get closed automatically.
          for (const other of trades) {
            if (other.status !== 'pending') continue;
            const otherIssues = validateTrade(next, other);
            if (otherIssues.length) {
              other.status = 'cancelled';
              other.resolvedAt = iso;
              other.note = `Auto-cancelled: ${otherIssues[0]}`;
            }
          }
        }
      } else {
        throw new RoomError('Unknown action');
      }
      break;
    }

    default:
      throw new RoomError('Unknown command');
  }
  // Whatever the host just did shows they are still here.

  next.version = (room.version ?? 0) + 1;
  return next;
}
