import photos from './generated/player-photos.json';

/**
 * Freely licensed player photos from Wikimedia Commons, by player id
 * (352 of 809 players). Matched by ID, not by name: Cricsheet ID ->
 * ESPNcricinfo ID -> Wikidata -> the Wikidata image. Only CC0, CC BY,
 * CC BY-SA, public domain, and 17 photos from Indian government offices
 * under GODL-India (free reuse, commercial too, with attribution). Every photo shows its credit and licence with
 * a link to its Commons page, and all of them are listed on /credits.
 * Four matches were removed by hand: two showed another player, one a child,
 * and one could not be confirmed (see playerPhotos.test.ts).
 * Players without one get an abstract portrait (components/PlayerPortrait.tsx).
 */
export interface PlayerPhoto {
  /** 330px Commons thumbnail (not square). */
  url: string;
  /** The full file, for when Commons has no 330px thumbnail of a small file. */
  original: string;
  credit: string;
  license: string;
  /** The Commons file page. */
  source: string;
}

export const PLAYER_PHOTOS: Record<string, PlayerPhoto> = photos;
