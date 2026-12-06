import type { Player, PlayerRole } from '../types/player';

export type RoleFilter = 'ALL' | PlayerRole;

/** Returns true if `player` matches the search query (name or country) and role filter. */
export function matchesPlayerFilter(player: Player | undefined, query: string, role: RoleFilter): boolean {
  if (!player) return false;
  if (role !== 'ALL' && player.role !== role) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return player.name.toLowerCase().includes(q) || player.country.toLowerCase().includes(q);
}
