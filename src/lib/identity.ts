import type { TeamId } from '../types/team';

/**
 * Which franchise this browser plays for in each room. There are no
 * accounts yet, so the phone remembers it; joining again with the same name
 * on another device re-claims the same team.
 */
export interface RoomIdentity {
  teamId: TeamId;
  name: string;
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

export function setIdentity(code: string, identity: RoomIdentity): void {
  try {
    const all = readAll();
    all[code.toUpperCase()] = identity;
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
