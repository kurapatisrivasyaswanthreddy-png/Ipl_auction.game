import type { Team } from '../types/team';

const SIZES = {
  sm: 'h-8 w-8 rounded-lg text-[10px]',
  md: 'h-11 w-11 rounded-xl text-xs',
  lg: 'h-14 w-14 rounded-2xl text-sm sm:h-[72px] sm:w-[72px] sm:text-lg',
} as const;

interface TeamLogoProps {
  team: Team;
  size?: keyof typeof SIZES;
  className?: string;
}

/** Placeholder crest: team initials on the franchise colour, ringed by the secondary colour. */
export function TeamLogo({ team, size = 'md', className = '' }: TeamLogoProps) {
  return (
    <div
      role="img"
      aria-label={`${team.name} logo`}
      className={`grid shrink-0 place-items-center font-black tracking-tight ${SIZES[size]} ${className}`}
      style={{
        backgroundColor: team.primaryColor,
        color: team.onPrimary,
        boxShadow: `inset 0 0 0 2px ${team.secondaryColor}66`,
      }}
    >
      {team.shortName}
    </div>
  );
}
