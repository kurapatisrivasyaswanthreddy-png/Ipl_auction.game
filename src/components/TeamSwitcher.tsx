import { getTeam } from '../data/teams';
import type { TeamParticipant } from '../types/auction';
import type { TeamId } from '../types/team';

interface TeamSwitcherProps {
  participants: TeamParticipant[];
  activeTeamId: TeamId;
  /** The team this player owns in the room, marked "You". */
  myTeamId?: TeamId;
  onSelect: (id: TeamId) => void;
}

/** Scrollable row of team chips for browsing every squad in the room. */
export function TeamSwitcher({ participants, activeTeamId, myTeamId, onSelect }: TeamSwitcherProps) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 scrollbar-none sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0" role="tablist" aria-label="Teams">
      <div className="flex w-max gap-2 lg:w-auto lg:flex-wrap">
        {participants.map(({ teamId }) => {
          const team = getTeam(teamId);
          const active = teamId === activeTeamId;
          return (
            <button
              key={teamId}
              type="button"
              role="tab"
              aria-selected={active}
              title={team.name}
              onClick={() => onSelect(teamId)}
              className={`flex min-h-[40px] items-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors ${
                active ? 'border-transparent bg-card text-white' : 'border-line text-muted hover:text-white'
              }`}
              style={active ? { boxShadow: `inset 0 -2px 0 ${team.primaryColor}` } : undefined}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: team.primaryColor, boxShadow: `0 0 0 1.5px ${team.secondaryColor}` }}
                aria-hidden
              />
              {team.shortName}
              {teamId === myTeamId && (
                <span className="rounded bg-accent-yellow px-1 text-[9px] font-extrabold uppercase text-ink">You</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
