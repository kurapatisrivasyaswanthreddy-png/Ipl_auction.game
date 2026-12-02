import type { Team, TeamId } from '../types/team';

export const TEAMS: Team[] = [
  { id: 'csk', shortName: 'CSK', name: 'Chennai Super Kings', city: 'Chennai', primaryColor: '#F9CD05', secondaryColor: '#0081E9', onPrimary: '#101019' },
  { id: 'mi', shortName: 'MI', name: 'Mumbai Indians', city: 'Mumbai', primaryColor: '#004BA0', secondaryColor: '#D1AB3E', onPrimary: '#FFFFFF' },
  { id: 'rcb', shortName: 'RCB', name: 'Royal Challengers Bengaluru', city: 'Bengaluru', primaryColor: '#D11D2A', secondaryColor: '#C9A227', onPrimary: '#FFFFFF' },
  { id: 'kkr', shortName: 'KKR', name: 'Kolkata Knight Riders', city: 'Kolkata', primaryColor: '#3A225D', secondaryColor: '#D4AF37', onPrimary: '#F5D77A' },
  { id: 'srh', shortName: 'SRH', name: 'Sunrisers Hyderabad', city: 'Hyderabad', primaryColor: '#FF822A', secondaryColor: '#1A1A1A', onPrimary: '#101019' },
  { id: 'rr', shortName: 'RR', name: 'Rajasthan Royals', city: 'Jaipur', primaryColor: '#EA1A85', secondaryColor: '#254AA5', onPrimary: '#FFFFFF' },
  { id: 'gt', shortName: 'GT', name: 'Gujarat Titans', city: 'Ahmedabad', primaryColor: '#1C2C5B', secondaryColor: '#B9975B', onPrimary: '#E3C98E' },
  { id: 'dc', shortName: 'DC', name: 'Delhi Capitals', city: 'Delhi', primaryColor: '#17479E', secondaryColor: '#EF1B23', onPrimary: '#FFFFFF' },
  { id: 'pbks', shortName: 'PBKS', name: 'Punjab Kings', city: 'Mullanpur', primaryColor: '#DD1F2D', secondaryColor: '#A7A9AC', onPrimary: '#FFFFFF' },
  { id: 'lsg', shortName: 'LSG', name: 'Lucknow Super Giants', city: 'Lucknow', primaryColor: '#0057A8', secondaryColor: '#F28B00', onPrimary: '#FFFFFF' },
];

const TEAM_MAP = new Map<TeamId, Team>(TEAMS.map((t) => [t.id, t]));

export function getTeam(id: TeamId): Team {
  const team = TEAM_MAP.get(id);
  if (!team) throw new Error(`Unknown team: ${id}`);
  return team;
}

export function isTeamId(value: string | null | undefined): value is TeamId {
  return !!value && TEAM_MAP.has(value as TeamId);
}
