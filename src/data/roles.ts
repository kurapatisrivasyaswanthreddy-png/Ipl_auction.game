import type { PlayerRole } from '../types/player';

export interface RoleMeta {
  role: PlayerRole;
  label: string;
  singular: string;
}

/** Display order of squad categories. */
export const ROLES: RoleMeta[] = [
  { role: 'WK', label: 'Wicketkeepers', singular: 'Wicketkeeper' },
  { role: 'BAT', label: 'Batsmen', singular: 'Batsman' },
  { role: 'AR', label: 'All-rounders', singular: 'All-rounder' },
  { role: 'BOWL', label: 'Bowlers', singular: 'Bowler' },
];
