import { franchiseSummary } from '../data/franchises';
import type { Team } from '../types/team';
import { TeamLogo } from './TeamLogo';

interface TeamHeaderProps {
  team: Team;
  ownerName: string;
  roomCode: string;
}

export function TeamHeader({ team, ownerName, roomCode }: TeamHeaderProps) {
  return (
    <header className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3 sm:gap-5">
        <TeamLogo team={team} size="lg" />
        <div className="min-w-0">
          <h1 className="text-[22px] font-extrabold leading-tight tracking-tight text-white sm:text-4xl lg:text-[44px]">
            {team.name}
          </h1>
          <p className="mt-1 text-sm text-muted sm:text-base">
            Owner: <span className="font-medium text-white/85">{ownerName || 'Open slot'}</span>
          </p>
          {franchiseSummary(team.id) && (
            <p className="mt-1 hidden text-xs text-muted sm:block">IPL record: {franchiseSummary(team.id)}</p>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right">
        <p className="label-caps">Room</p>
        <p className="mt-0.5 font-mono text-lg font-bold tracking-[0.12em] text-white sm:text-2xl">{roomCode}</p>
      </div>
    </header>
  );
}
