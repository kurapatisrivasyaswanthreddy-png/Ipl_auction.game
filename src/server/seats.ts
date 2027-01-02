/**
 * Seat keys: proof that a request comes from the phone that claimed a team.
 *
 * Before these, the server trusted any request that named a team and its
 * owner's name, and every phone in the room can see both. So anyone could
 * bid, trade or run the auction as someone else, or rejoin a locked room
 * under another player's name.
 *
 * Now the server hands out a random key when a team is claimed (or the room
 * is created) and asks for it on every later command for that team. Keys are
 * stored with the room but never sent to other phones.
 *
 * Rooms created before this change have no keys: their owners get one on
 * their first command, and from then on the key is required.
 */
import type { AuctionRoom, SeatKeys } from '../types/auction';
import type { TeamId } from '../types/team';
import { isClaimable } from './owners';
import { RoomError, type RoomCommand } from './roomOps';

export interface Seat {
  teamId: TeamId;
  key: string;
}

export function newSeatKey(): string {
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const isSeatKey = (key: unknown): key is string => typeof key === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(key);

/** The room as other phones may see it: without anyone's key. */
export function publicRoom(room: AuctionRoom): AuctionRoom {
  if (!room.seatKeys && !room.bannedKeys && !room.requestKeys) return room;
  const { seatKeys: _keys, bannedKeys: _banned, requestKeys: _requests, ...rest } = room;
  return rest;
}

/** At most this many kicked phones are remembered per room. */
const MAX_BANNED = 50;

const teamName = (teamId: TeamId) => teamId.toUpperCase();

/** A phone the host kicked, whatever name or team it now picks. */
export const isKickedPhone = (room: AuctionRoom, key: unknown) => isSeatKey(key) && !!room.bannedKeys?.includes(key);

/** Throws 403 when a command for a team with a key doesn't carry that key. */
export function checkSeat(room: AuctionRoom, cmd: RoomCommand): void {
  if (cmd.type === 'reset') return;
  if (cmd.type === 'join') {
    const p = room.participants.find((x) => x.teamId === cmd.teamId);
    const key = room.seatKeys?.[cmd.teamId];
    // Taking an open or AI team needs no key; taking back your own one does.
    // (Someone else's team under another name gets the usual "already taken".)
    const sameName = !!p && p.ownerName.trim().toLowerCase() === String(cmd.name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (p && !isClaimable(p.ownerName) && sameName && key && cmd.key !== key) {
      throw new RoomError(
        `${teamName(cmd.teamId)} is already taken by ${p.ownerName}. If that's you, open your rejoin link from the phone you joined on.`,
        409,
      );
    }
    return;
  }
  const actor = 'actor' in cmd ? cmd.actor : undefined;
  if (!actor) return; // authorizeCommand / applyCommand refuse what needs an owner
  const key = room.seatKeys?.[actor.teamId];
  if (key && actor.key !== key) {
    throw new RoomError(`This phone isn't signed in as ${teamName(actor.teamId)}. Open your rejoin link, or reload the page.`, 403);
  }
}

/**
 * After a command: drops keys of teams nobody owns any more, gives a key to a
 * player who just claimed a team (or acted in an old room without keys), and
 * returns the room to store plus the seat to send back to that player only.
 */
export function updateSeats(before: AuctionRoom, after: AuctionRoom, cmd: RoomCommand): { room: AuctionRoom; seat?: Seat } {
  const keys: SeatKeys = { ...(before.seatKeys ?? {}) };
  let banned = before.bannedKeys ?? [];
  if (cmd.type === 'removePlayer' && keys[cmd.teamId]) banned = [...banned, keys[cmd.teamId]!].slice(-MAX_BANNED);
  for (const p of after.participants) if (isClaimable(p.ownerName)) delete keys[p.teamId];

  // Join requests: remember which phone asked, so an accepted player's own phone gets the team.
  const requestKeys: Record<string, string> = { ...(before.requestKeys ?? {}) };
  const newRequest = (after.lastRequestId ?? 0) > (before.lastRequestId ?? 0) ? after.joinRequests?.find((r) => r.id === after.lastRequestId) : undefined;
  if (newRequest && (cmd.type === 'join' || cmd.type === 'requestJoin') && isSeatKey(cmd.key)) requestKeys[newRequest.id] = cmd.key;
  if (cmd.type === 'answerJoin' && cmd.accept === true) {
    const req = before.joinRequests?.find((r) => r.id === Number(cmd.requestId));
    const key = req && requestKeys[req.id];
    if (req && key) {
      keys[req.teamId] = key;
      banned = banned.filter((k) => k !== key);
    }
  }
  for (const id of Object.keys(requestKeys)) if (!after.joinRequests?.some((r) => String(r.id) === id)) delete requestKeys[id];

  let seat: Seat | undefined;
  const owned = (teamId: TeamId) => {
    const p = after.participants.find((x) => x.teamId === teamId);
    return !!p && !isClaimable(p.ownerName);
  };
  if (cmd.type === 'join' && owned(cmd.teamId)) {
    const wasOpen = isClaimable(before.participants.find((x) => x.teamId === cmd.teamId)?.ownerName ?? '');
    // Use the phone's own key when it sent one. If this answer gets lost on a bad
    // connection, the phone can join again and is still recognised as the owner.
    if (wasOpen || !keys[cmd.teamId]) keys[cmd.teamId] = isSeatKey(cmd.key) ? cmd.key : newSeatKey();
    seat = { teamId: cmd.teamId, key: keys[cmd.teamId]! };
  } else if (cmd.type !== 'reset' && cmd.type !== 'join' && 'actor' in cmd && cmd.actor && owned(cmd.actor.teamId) && !keys[cmd.actor.teamId]) {
    keys[cmd.actor.teamId] = newSeatKey();
    seat = { teamId: cmd.actor.teamId, key: keys[cmd.actor.teamId]! };
  }

  const room = { ...after };
  if (Object.keys(keys).length) room.seatKeys = keys;
  else delete room.seatKeys;
  if (banned.length) room.bannedKeys = banned;
  else delete room.bannedKeys;
  if (Object.keys(requestKeys).length) room.requestKeys = requestKeys;
  else delete room.requestKeys;
  return { room, seat };
}

/** A new room: the host's team gets the first key. */
export function seatHost(room: AuctionRoom): { room: AuctionRoom; seat?: Seat } {
  if (!room.hostTeamId) return { room };
  const key = newSeatKey();
  return { room: { ...room, seatKeys: { [room.hostTeamId]: key } }, seat: { teamId: room.hostTeamId, key } };
}
