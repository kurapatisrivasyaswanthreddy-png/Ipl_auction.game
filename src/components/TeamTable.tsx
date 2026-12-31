import { ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import { ROLES } from '../data/roles';
import { getTeam } from '../data/teams';
import { formatCr } from '../lib/format';
import type { RankedTeam } from '../lib/ranking';
import { buildSquad, getTeamStats, groupByRole } from '../lib/squad';
import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';
import { OverseasBadge } from './OverseasBadge';
import { TeamLogo } from './TeamLogo';

interface TeamTableProps {
  room: AuctionRoom;
  ranked: RankedTeam[];
  onViewTeam: (teamId: TeamId) => void;
}

const COLUMNS = 'grid grid-cols-[2rem_2rem_1fr_auto_1rem] items-center gap-3 sm:grid-cols-[2.5rem_2rem_1fr_4.5rem_6rem_6rem_4rem_1rem]';

/** Every team in one list, best first. Tapping a team opens its whole squad with prices. */
export function TeamTable({ room, ranked, onViewTeam }: TeamTableProps) {
  const rows = useMemo(() => {
    const place = new Map(ranked.map((r) => [r.team.id, r]));
    return room.participants
      .filter((p) => p.ownerName || p.purchases.length)
      .map((participant) => {
        const squad = buildSquad(participant);
        return {
          participant,
          team: getTeam(participant.teamId),
          groups: groupByRole(squad),
          stats: getTeamStats(squad, room.purseCr, participant.purseAdjustmentCr ?? 0),
          entry: place.get(participant.teamId),
        };
      })
      .sort((a, b) => (a.entry?.rank ?? Infinity) - (b.entry?.rank ?? Infinity) || b.stats.totalPlayers - a.stats.totalPlayers);
  }, [room, ranked]);

  if (!rows.length) return null;

  return (
    <section aria-labelledby="team-table-title">
      <h2 id="team-table-title" className="text-lg font-bold">
        Team by team
      </h2>
      <p className="mt-0.5 text-sm text-muted">Tap a team to see all its players and prices. Value is what its current players cost at auction.</p>
      <div className="panel mt-3 overflow-hidden">
        <div className={`${COLUMNS} label-caps border-b border-line px-3 py-2.5 !text-[10px] sm:px-5`} aria-hidden>
          <span>#</span>
          <span />
          <span>Team</span>
          <span className="hidden text-right sm:block">Players</span>
          <span className="hidden text-right sm:block">Value</span>
          <span className="hidden text-right sm:block">Purse left</span>
          <span className="text-right">Score</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          {rows.map(({ participant, team, groups, stats, entry }) => (
            <li key={team.id}>
              <details className="group">
                <summary className={`${COLUMNS} cursor-pointer list-none px-3 py-3 text-sm hover:bg-card sm:px-5 [&::-webkit-details-marker]:hidden`}>
                  <span className="text-base font-black tabular-nums text-muted">{entry?.rank ?? '–'}</span>
                  <TeamLogo team={team} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate font-bold">
                      {team.shortName} <span className="font-medium text-muted">· {participant.ownerName || 'No owner'}</span>
                    </span>
                    <span className="block truncate text-xs tabular-nums text-muted sm:hidden">
                      {stats.totalPlayers} players · {formatCr(stats.remainingPurseCr)} left
                    </span>
                    {entry && !entry.valid && <span className="block text-xs font-semibold text-red-400">No legal XI</span>}
                    {!entry && <span className="block text-xs text-muted">Needs 11 players to be ranked</span>}
                  </span>
                  <span className="hidden text-right tabular-nums sm:block">{stats.totalPlayers}</span>
                  <span className="hidden text-right tabular-nums sm:block">{formatCr(stats.totalSpentCr)}</span>
                  <span className="hidden text-right tabular-nums text-accent-green sm:block">{formatCr(stats.remainingPurseCr)}</span>
                  <span className={`text-right text-base font-extrabold tabular-nums ${entry?.valid ? 'text-accent-yellow' : 'text-muted'}`}>
                    {entry ? entry.score.total.toFixed(1) : '–'}
                  </span>
                  <ChevronDown size={16} className="text-muted transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t border-line bg-ink/40 px-3 py-4 sm:px-5">
                  {stats.totalPlayers === 0 ? (
                    <p className="text-sm text-muted">This team has no players.</p>
                  ) : (
                    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                      {ROLES.filter(({ role }) => groups[role].length > 0).map(({ role, label }) => (
                        <div key={role}>
                          <h3 className="label-caps">
                            {label} · {groups[role].length}
                          </h3>
                          <ul className="mt-2 flex flex-col gap-1.5">
                            {groups[role].map((p) => (
                              <li key={p.id} className="flex items-center gap-2 text-sm">
                                <span className="truncate font-semibold">{p.name}</span>
                                {p.isOverseas && <OverseasBadge />}
                                <span className="ml-auto shrink-0 font-bold tabular-nums text-accent-green">{formatCr(p.priceCr)}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                  {!!participant.purseAdjustmentCr && (
                    <p className="mt-4 text-xs text-muted">
                      {participant.purseAdjustmentCr > 0 ? 'Received' : 'Paid'} {formatCr(Math.abs(participant.purseAdjustmentCr))} cash in trades, included in the purse.
                    </p>
                  )}
                  <button type="button" className="btn-secondary mt-5" onClick={() => onViewTeam(team.id)}>
                    Open {team.shortName} squad page
                  </button>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
