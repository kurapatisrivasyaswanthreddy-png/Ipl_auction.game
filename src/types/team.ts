export type TeamId =
  | 'csk'
  | 'mi'
  | 'rcb'
  | 'kkr'
  | 'srh'
  | 'rr'
  | 'gt'
  | 'dc'
  | 'pbks'
  | 'lsg';

/** Static franchise identity (maps to a future `Team` table). */
export interface Team {
  id: TeamId;
  shortName: string;
  name: string;
  city: string;
  /** Main brand colour, used for the logo badge and accents. */
  primaryColor: string;
  /** Secondary brand colour, used for the logo ring. */
  secondaryColor: string;
  /** Readable text colour on top of `primaryColor`. */
  onPrimary: string;
}
