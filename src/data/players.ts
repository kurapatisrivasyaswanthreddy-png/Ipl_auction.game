import type { Player } from '../types/player';
import data from './generated/players.json';

/**
 * Everyone who has played in the IPL since 2008, from Cricsheet ball-by-ball
 * data. Current players (the last three seasons) come from
 * scripts/build-ipl-data.mjs, rated on recent form; past players from
 * scripts/ml/past_players.py, rated on their IPL career on the same scale.
 * Later this becomes `GET /api/players` backed by the Prisma `Player` model.
 */
export const PLAYER_DATA_META = data.meta;

export const PLAYERS: Player[] = data.players as Player[];

/** Players from the last three IPL seasons. */
export const ACTIVE_PLAYERS = PLAYERS.filter((p) => !p.past);

const PLAYER_MAP = new Map<string, Player>(PLAYERS.map((p) => [p.id, p]));

export function getPlayer(id: string): Player | undefined {
  return PLAYER_MAP.get(id);
}
