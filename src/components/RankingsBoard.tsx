import { ChevronDown, Info, Minus, Plus, Users } from 'lucide-react';
import { useMemo } from 'react';
import { PLAYER_DATA_META } from '../data/players';
import { formatCr } from '../lib/format';
import { rankRoom, type RankedTeam, type ReasonTone } from '../lib/ranking';
import { XI_RULES } from '../lib/xi';
import type { AuctionRoom } from '../types/auction';
import { OverseasBadge } from './OverseasBadge';
import { ScoreBars } from './ScoreBars';
import { StatusState } from './StatusState';
import { TeamLogo } from './TeamLogo';
import { TeamRankingTable } from './TeamRankingTable';

const TONE: Record<ReasonTone, { icon: typeof Plus; className: string }> = {
  plus: { icon: Plus, className: 'text-accent-green bg-accent-green/10' },
  minus: { icon: Minus, className: 'text-red-400 bg-red-400/10' },
  info: { icon: Info, className: 'text-muted bg-white/5' },
};

const RANK_COLOR = ['text-accent-yellow', 'text-[#C9CED6]', 'text-[#D08B52]'];

interface RankingsBoardProps {
  room: AuctionRoom;
  onViewTeam: (teamId: RankedTeam['team']['id']) => void;
}

export function RankingsBoard({ room, onViewTeam }: RankingsBoardProps) {
  const { ranked, unranked } = useMemo(() => rankRoom(room), [room]);

  if (!ranked.length) {
    return (
      <div className="flex flex-col gap-6">
        {room.participants.some((p) => p.purchases.length > 0) ? (
          <TeamRankingTable room={room} onViewTeam={onViewTeam} />
        ) : (
          <StatusState
            icon={Users}
            title="No XIs to rank yet"
            description={`Teams need at least ${XI_RULES.size} players before they can be ranked.`}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <TeamRankingTable room={room} onViewTeam={onViewTeam} />

      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3 text-sm font-semibold sm:px-5 [&::-webkit-details-marker]:hidden">
          <span>
            Classic score <span className="font-normal text-muted">· the earlier formula, with reasons. It can order teams differently.</span>
          </span>
          <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-4 flex flex-col gap-6">
      <details className="panel group/how px-4 py-3 sm:px-5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">
          How the classic score works
          <ChevronDown size={16} className="text-muted transition-transform group-open/how:rotate-180" />
        </summary>
        <div className="mt-3 grid gap-2 text-sm leading-relaxed text-muted">
          <p>
            Each team's saved XI is scored out of 100. If no XI is saved, the best legal XI is auto-picked. The score
            combines <span className="text-accent-blue">batting 42%</span> (top seven batters, weighted towards the top
            order), <span className="text-accent-orange">bowling 42%</span> (five main bowlers plus a sixth option) and{' '}
            <span className="text-accent-green">balance 16%</span> (bowling options, batting depth and genuine
            all-rounders).
          </p>
          <p>A legal XI has 11 players, at least one keeper, at most four overseas players and five or more bowling options. Teams whose squad can't make one rank below those that can, whatever their score.</p>
          <p>
            Player ratings come from real IPL ball-by-ball data ({PLAYER_DATA_META.matches} matches,{' '}
            {PLAYER_DATA_META.seasons[0]}–{PLAYER_DATA_META.seasons[1]}). Batting blends strike rate, average and runs
            per innings. Bowling blends economy, balls per wicket and wickets per match. Recent seasons count most, and
            small samples are pulled towards average. Franchise history is shown for context but is not scored, since
            auctioned squads are new.
          </p>
        </div>
      </details>

      <ol className="flex flex-col gap-4">
        {ranked.map((r) => (
          <RankingCard key={r.team.id} entry={r} onViewTeam={onViewTeam} />
        ))}
      </ol>

      {unranked.length > 0 && (
        <section>
          <h3 className="font-bold">Not ranked</h3>
          <div className="mb-3 mt-2 h-px bg-line" />
          <ul className="flex flex-wrap gap-2">
            {unranked.map((u) => (
              <li key={u.team.id} className="flex items-center gap-2 rounded-xl bg-card px-3 py-2 text-sm">
                <TeamLogo team={u.team} size="sm" />
                <span className="font-semibold">{u.team.shortName}</span>
                <span className="text-muted">
                  {u.squadSize}/{XI_RULES.size} players
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
        </div>
      </details>
    </div>
  );
}

function RankingCard({ entry, onViewTeam }: { entry: RankedTeam; onViewTeam: RankingsBoardProps['onViewTeam'] }) {
  const { rank, team, participant, score, reasons, xi, source, valid } = entry;
  return (
    <li className="panel overflow-hidden">
      <div className="h-1" style={{ background: team.primaryColor }} aria-hidden />
      <div className="p-4 sm:p-6">
        <div className="flex items-center gap-3 sm:gap-4">
          <span className={`w-9 shrink-0 text-2xl font-black tabular-nums sm:w-12 sm:text-4xl ${RANK_COLOR[rank - 1] ?? 'text-muted'}`}>
            #{rank}
          </span>
          <TeamLogo team={team} size="md" />
          <div className="min-w-0 flex-1">
            <button type="button" onClick={() => onViewTeam(team.id)} className="block max-w-full truncate text-left text-base font-bold hover:underline sm:text-xl">
              {team.name}
            </button>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted sm:text-sm">
              <span>{participant.ownerName || 'Open slot'}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  source === 'saved' ? 'bg-accent-green/10 text-accent-green' : 'bg-white/5 text-muted'
                }`}
              >
                {source === 'saved' ? 'Owner XI' : 'Auto XI'}
              </span>
              {!valid && <span className="rounded bg-red-400/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-400">No legal XI</span>}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="label-caps">Score</p>
            <p className={`text-2xl font-extrabold tabular-nums ${valid ? 'text-accent-yellow' : 'text-muted'} sm:text-3xl`}>{score.total.toFixed(1)}</p>
          </div>
        </div>

        <ScoreBars score={score} className="mt-5 grid grid-cols-3 gap-3 sm:gap-6" />

        <ul className="mt-5 flex flex-col gap-2">
          {reasons.map((reason, i) => {
            const tone = TONE[reason.tone];
            return (
              <li key={i} className="flex gap-2.5 text-sm leading-snug">
                <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md ${tone.className}`}>
                  <tone.icon size={12} strokeWidth={3} />
                </span>
                <span className="text-white/85">{reason.text}</span>
              </li>
            );
          })}
        </ul>

        <details className="group/xi mt-5 border-t border-line pt-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-muted hover:text-white">
            <span>
              View playing XI <span className="font-normal">· {formatCr(score.costCr)}</span>
            </span>
            <ChevronDown size={16} className="transition-transform group-open/xi:rotate-180" />
          </summary>
          <ol className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {xi.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                <span className="w-5 text-right font-mono text-xs text-muted">{i + 1}</span>
                <span className="truncate font-semibold">{p.name}</span>
                {p.isOverseas && <OverseasBadge />}
                <span className="ml-auto text-[11px] font-medium tabular-nums text-muted">
                  {p.role} · {p.batting}/{p.bowling}
                </span>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </li>
  );
}
