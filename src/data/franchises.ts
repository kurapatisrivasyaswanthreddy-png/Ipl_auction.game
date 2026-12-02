import type { TeamId } from '../types/team';
import data from './generated/franchises.json';

/** All-time IPL record of a franchise (renamed sides merged), from Cricsheet. */
export interface FranchiseRecord {
  matches: number;
  wins: number;
  losses: number;
  noResult: number;
  /** Wins as a % of decided matches. */
  winPct: number;
  titles: number[];
  playoffSeasons: number;
  seasonsPlayed: number;
  /** Win % over the last three seasons. */
  recentWinPct: number;
  lastSeason: { year: number; m: number; w: number; l: number; nr: number; playoffs: boolean; champion: boolean };
}

const RECORDS = data.franchises as Record<string, FranchiseRecord>;

export function getFranchiseRecord(id: TeamId): FranchiseRecord | undefined {
  return RECORDS[id];
}

/** "5 titles · 55.8% wins · 2026: 9–5" */
export function franchiseSummary(id: TeamId): string | null {
  const r = RECORDS[id];
  if (!r) return null;
  const titles = r.titles.length ? `${r.titles.length} title${r.titles.length > 1 ? 's' : ''}` : 'No titles';
  const last = r.lastSeason.m ? ` · ${r.lastSeason.year}: ${r.lastSeason.w}–${r.lastSeason.l}${r.lastSeason.champion ? ' (champions)' : r.lastSeason.playoffs ? ' (playoffs)' : ''}` : '';
  return `${titles} · ${r.winPct}% wins all-time${last}`;
}
