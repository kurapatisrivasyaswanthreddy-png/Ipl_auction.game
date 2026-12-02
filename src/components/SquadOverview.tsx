import { useMemo } from 'react';
import { ROLES } from '../data/roles';
import { buildSquad, getTeamStats, groupByRole } from '../lib/squad';
import type { AuctionRoom, TeamParticipant } from '../types/auction';
import { SquadSection } from './SquadSection';
import { TeamStatistics } from './TeamStatistics';

interface SquadOverviewProps {
  room: AuctionRoom;
  participant: TeamParticipant;
}

// Two desktop columns: [WK, BAT] and [AR, BOWL]. Mobile stacks them in order.
const COLUMNS = [ROLES.slice(0, 2), ROLES.slice(2)];

export function SquadOverview({ room, participant }: SquadOverviewProps) {
  const { stats, groups } = useMemo(() => {
    const squad = buildSquad(participant);
    return {
      stats: getTeamStats(squad, room.purseCr, participant.purseAdjustmentCr ?? 0),
      groups: groupByRole(squad),
    };
  }, [participant, room.purseCr]);

  return (
    <>
      <TeamStatistics stats={stats} maxSquadSize={room.maxSquadSize} maxOverseas={room.maxOverseas} />
      <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-x-8 lg:gap-x-12">
        {COLUMNS.map((col, i) => (
          <div key={i} className="flex flex-col gap-10">
            {col.map(({ role, label }) => (
              <SquadSection key={role} title={label} players={groups[role]} />
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
