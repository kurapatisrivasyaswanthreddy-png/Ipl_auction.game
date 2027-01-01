export type PlayerRole = 'WK' | 'BAT' | 'AR' | 'BOWL';

/** One IPL season's numbers. */
export interface SeasonStats {
  year: number;
  /** Franchise code (e.g. "rcb") or the team's name for defunct sides. */
  team: string | null;
  m: number;
  runs: number;
  sr: number;
  avg: number;
  wkts: number;
  econ: number;
}

export interface CareerStats {
  m: number;
  runs: number;
  sr: number;
  avg: number;
  hs: number;
  fifties: number;
  hundreds: number;
  wkts: number;
  econ: number;
  stumpings: number;
}

export interface PlayerStats {
  career: CareerStats;
  /** Most recent IPL season the player appeared in. */
  last: SeasonStats;
}

/** A player in the global auction pool (maps to a future `Player` table). */
export interface Player {
  id: string;
  name: string;
  role: PlayerRole;
  country: string;
  isOverseas: boolean;
  /** Batting skill, 0–100, derived from recency-weighted IPL stats. */
  batting: number;
  /** Bowling skill, 0–100, derived from recency-weighted IPL stats. */
  bowling: number;
  /** Hasn't played in the last three IPL seasons; rated on his whole IPL career. */
  past?: boolean;
  /** Real IPL numbers (absent for hand-made players). */
  stats?: PlayerStats;
  cricsheetId?: string;
}

/** A player as he appears in a franchise squad, with the price paid. */
export interface SquadPlayer extends Player {
  priceCr: number;
  /** Kept from before a mini auction. */
  retained?: boolean;
}
