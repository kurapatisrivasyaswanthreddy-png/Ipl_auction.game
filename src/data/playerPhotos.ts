/**
 * Freely licensed player photos (Wikimedia Commons), by player id.
 * Each needs the credit and licence its page asks for; they show under the photo.
 * Players without one get an abstract portrait (components/PlayerPortrait.tsx).
 */
export interface PlayerPhoto {
  url: string;
  credit: string;
  license: string;
  /** The Commons file page, for the credit link. */
  source: string;
}

export const PLAYER_PHOTOS: Record<string, PlayerPhoto> = {};
