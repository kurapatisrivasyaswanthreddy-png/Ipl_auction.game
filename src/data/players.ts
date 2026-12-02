import type { Player } from '../types/player';
import data from './generated/players.json';

/**
 * The 500-player auction pool, generated from Cricsheet ball-by-ball data by
 * `npm run data:build` (see scripts/build-ipl-data.mjs). Ratings are
 * recency-weighted percentiles of real IPL batting and bowling numbers.
 * Later this becomes `GET /api/players` backed by the Prisma `Player` model.
 */
export const PLAYER_DATA_META = data.meta;

export const PLAYERS: Player[] = data.players as Player[];

const PLAYER_MAP = new Map<string, Player>(PLAYERS.map((p) => [p.id, p]));

export function getPlayer(id: string): Player | undefined {
  return PLAYER_MAP.get(id);
}
