import type { TeamId } from '../types/team';

/**
 * Which franchise this browser plays for in each room. There are no
 * accounts yet, so the phone remembers it, with the seat key the server gave
 * it for that team. To play on another device, open the rejoin link
 * (`rejoinLink`), which carries the key.
 */
export interface RoomIdentity {
  teamId: TeamId;
  name: string;
  /** Shared rooms: proof for the server that this phone owns the team. */
  key?: string;
}

const KEY = 'auction-arena.identities.v1';
const NAME_KEY = 'auction-arena.lastName';

function readAll(): Record<string, RoomIdentity> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, RoomIdentity>;
    }
    return {};
  } catch {
    return {};
  }
}

export function getIdentity(code: string): RoomIdentity | null {
  return readAll()[code.toUpperCase()] ?? null;
}

/** Saves who this phone is in a room. Keeps the saved key when the same team is saved again without one. */
export function setIdentity(code: string, identity: RoomIdentity): void {
  try {
    const all = readAll();
    const old = all[code.toUpperCase()];
    const key = identity.key ?? (old?.teamId === identity.teamId ? old.key : undefined);
    all[code.toUpperCase()] = key ? { ...identity, key } : { teamId: identity.teamId, name: identity.name };
    localStorage.setItem(KEY, JSON.stringify(all));
    localStorage.setItem(NAME_KEY, identity.name);
  } catch {
    // Private mode etc.: the player just has to pick their team again next time.
  }
}

export function clearIdentity(code: string): void {
  try {
    const all = readAll();
    delete all[code.toUpperCase()];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

/** Last name this player used, to pre-fill join forms. */
export function lastUsedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

// ---------- rejoin links ----------

const SEAT_HASH = /^#seat=([a-z]{2,4})\.([A-Za-z0-9_-]{16,64})$/;

/** A link that signs another phone or browser in as this team. Keep it private: anyone with it plays as you. */
export function rejoinLink(code: string, identity: RoomIdentity, href = window.location.href): string | null {
  if (!identity.key) return null;
  const url = new URL(href);
  url.search = '';
  url.hash = `seat=${identity.teamId}.${identity.key}`;
  url.pathname = url.pathname.replace(/\/room\/[^/]*.*$/, `/room/${code.toUpperCase()}`);
  return url.toString();
}

/** Reads a seat from a rejoin link's `#seat=team.key`, if the page was opened with one. */
export function seatFromHash(hash: string): { teamId: TeamId; key: string } | null {
  const m = SEAT_HASH.exec(hash);
  return m ? { teamId: m[1] as TeamId, key: m[2] } : null;
}
