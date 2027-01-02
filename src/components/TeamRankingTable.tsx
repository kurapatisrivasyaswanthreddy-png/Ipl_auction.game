import { ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import { formatCr, statLine } from '../lib/format';
import { BENCH_SHARE, impactOf, ML_META, rankByModel, type MlTeam } from '../lib/mlRanking';
import { getTeamStats } from '../lib/squad';
import { isBowlingOption, validateXI, XI_RULES } from '../lib/xi';
import type { AuctionRoom } from '../types/auction';
import type { SquadPlayer } from '../types/player';
import type { TeamId } from '../types/team';
import { OverseasBadge } from './OverseasBadge';
import { TeamLogo } from './TeamLogo';

interface TeamRankingTableProps {
  room: AuctionRoom;
  onViewTeam: (teamId: TeamId) => void;
}

const COLUMNS = 'grid grid-cols-[1.75rem_2rem_1fr_auto_1rem] items-center gap-3 sm:grid-cols-[2rem_2rem_1fr_4rem_5rem_4rem_6rem_4rem_1rem]';
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
const tone = (n: number) => (n >= 0 ? 'text-accent-green' : 'text-red-400');
const xiPercent = Math.round((1 - BENCH_SHARE) * 100);

/** Every team ranked by the AI models: playing XI first, then the rest of the squad. */
/** Gold, silver and bronze for the top three. */
const MEDALS = ['#FFBF24', '#CBD5E1', '#D97706'];

export function TeamRankingTable({ room, onViewTeam }: TeamRankingTableProps) {
  const rows = useMemo(() => rankByModel(room), [room]);
  if (!rows.length) return null;
  const [from, to] = ML_META.testedOn;

  return (
    <section aria-labelledby="ai-ranking-title">
      <h2 id="ai-ranking-title" className="text-lg font-bold">
        AI team ranking
      </h2>
      <p className="mt-0.5 text-sm text-muted">
        {ML_META.models.length} AI models rate each team: {xiPercent}% playing XI, {100 - xiPercent}% bench. The rating is runs per match better than a team of fringe players. Tap a team to see its squad.
      </p>
      <div className="panel mt-3 overflow-hidden">
        <div className={`${COLUMNS} label-caps border-b border-line px-3 py-2.5 !text-[10px] sm:px-5`} aria-hidden>
          <span>#</span>
          <span />
          <span>Team</span>
          <span className="hidden text-right sm:block">Players</span>
          <span className="hidden text-right sm:block">Playing XI</span>
          <span className="hidden text-right sm:block">Bench</span>
          <span className="hidden text-right sm:block">Purse left</span>
          <span className="text-right">Rating</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <TeamRow key={r.team.id} row={r} room={room} onViewTeam={onViewTeam} />
          ))}
        </ul>
      </div>
      <details className="group mt-3 text-sm text-muted">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold hover:text-white [&::-webkit-details-marker]:hidden">
          How the AI ranking works <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2 grid gap-2 leading-relaxed">
          <p>
            The models learned from {ML_META.matches.toLocaleString('en-IN')} real IPL matches how a player's record turns into runs added the next season. A wicket is worth six runs. The best
            seven batters and five bowlers count, scaled by how often each player should play, and the rating is the average of all {ML_META.models.length} models: {ML_META.models.map((m) => m.name.toLowerCase()).join(', ')}.
          </p>
          <p>The bench share comes from real IPL seasons, where players outside a team's main 11 did about {100 - xiPercent}% of the batting and bowling.</p>
          <p>
            Tested on IPL {from}–{to}, seasons the models had not seen, where 1 is a perfect order and 0 is a guess: bowlers {ML_META.average.bowling} (the old rating got {ML_META.rating.bowling}),
            batters {ML_META.average.batting} (old rating {ML_META.rating.batting}), playing time {ML_META.playingTime}. Treat teams within a run or two as level. The models can't predict who wins a match.
          </p>
        </div>
      </details>
    </section>
  );
}

function TeamRow({ row: r, room, onViewTeam }: { row: MlTeam; room: AuctionRoom; onViewTeam: (teamId: TeamId) => void }) {
  const cash = r.participant.purseAdjustmentCr ?? 0;
  const stats = getTeamStats([...r.xi, ...r.bench], room.purseCr, cash);
  const firsts = r.votes.filter((v) => v === r.rank).length;
  const medal = r.rank !== null && r.rank <= 3 ? MEDALS[r.rank - 1] : null;
  return (
    <li style={medal ? { background: `linear-gradient(90deg, ${medal}22, transparent 45%)` } : undefined}>
      <details className="group">
        <summary className={`${COLUMNS} cursor-pointer list-none px-3 py-3 text-sm hover:bg-card sm:px-5 [&::-webkit-details-marker]:hidden`}>
          <span className="text-base font-black tabular-nums" style={{ color: medal ?? '#92929F' }}>
            {r.rank ?? '–'}
          </span>
          <TeamLogo team={r.team} size="sm" />
          <span className="min-w-0">
            <span className="block truncate font-bold">
              {r.team.shortName} <span className="font-medium text-muted">· {r.participant.ownerName || 'No owner'}</span>
            </span>
            <span className="block truncate text-xs tabular-nums text-muted sm:hidden">
              XI {r.xiRuns.toFixed(1)} · Bench {r.benchRuns.toFixed(1)} · {stats.totalPlayers} players
            </span>
            {r.rank === null ? (
              <span className="block text-xs text-muted">Needs {XI_RULES.size} players to be ranked</span>
            ) : (
              !r.valid && <span className="block text-xs font-semibold text-red-400">No legal XI</span>
            )}
          </span>
          <span className="hidden text-right tabular-nums sm:block">{stats.totalPlayers}</span>
          <span className="hidden text-right tabular-nums sm:block">{r.xiRuns.toFixed(1)}</span>
          <span className="hidden text-right tabular-nums sm:block">{r.benchRuns.toFixed(1)}</span>
          <span className="hidden text-right tabular-nums text-accent-green sm:block">{formatCr(stats.remainingPurseCr)}</span>
          <span className={`text-right text-base font-extrabold tabular-nums ${r.valid ? 'text-accent-yellow' : 'text-muted'}`}>{r.total.toFixed(1)}</span>
          <ChevronDown size={16} className="text-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-line bg-ink/40 px-3 py-4 sm:px-5">
          {stats.totalPlayers === 0 ? (
            <p className="text-sm text-muted">This team has no players.</p>
          ) : (
            <>
              {r.rank !== null && (
                <p className="text-sm text-muted">
                  {r.valid ? (
                    <>
                      <span className="font-semibold text-white">
                        {firsts} of {r.votes.length} models
                      </span>{' '}
                      put this team #{r.rank}.{firsts < r.votes.length && <> Their places range from #{Math.min(...r.votes)} to #{Math.max(...r.votes)}.</>}
                    </>
                  ) : (
                    <>This squad can't make a legal XI, so it ranks below every team that can: {validateXI(r.xi).issues.join('. ')}.</>
                  )}
                </p>
              )}
              <PlayerList
                title={r.rank === null ? 'Players so far' : r.source === 'saved' ? "Playing XI · owner's pick" : 'Playing XI · picked by the models'}
                players={r.xi}
              />
              {r.bench.length > 0 && <PlayerList title={`Bench · ${r.bench.length}`} players={r.bench} />}
            </>
          )}
          {cash !== 0 && (
            <p className="mt-4 text-xs text-muted">
              {cash > 0 ? 'Received' : 'Paid'} {formatCr(Math.abs(cash))} cash in trades, included in the purse.
            </p>
          )}
          <button type="button" className="btn-secondary mt-5" onClick={() => onViewTeam(r.team.id)}>
            Open {r.team.shortName} squad page
          </button>
        </div>
      </details>
    </li>
  );
}

function PlayerList({ title, players }: { title: string; players: SquadPlayer[] }) {
  return (
    <div className="mt-4">
      <h3 className="label-caps">{title}</h3>
      <ul className="mt-2 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
        {players.map((p) => {
          const i = impactOf(p.id);
          return (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <span className="min-w-0">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold">{p.name}</span>
                  {p.isOverseas && <OverseasBadge />}
                </span>
                <span className="block truncate text-[11px] tabular-nums text-muted">{statLine(p) ?? 'No IPL stats'}</span>
              </span>
              <span className="ml-auto shrink-0 text-right text-xs leading-snug tabular-nums text-muted">
                <span title="Predicted runs per match with the bat, against an average IPL player">
                  bat <span className={tone(i.bat)}>{signed(i.bat)}</span>
                </span>
                {isBowlingOption(p) && (
                  <span title="Predicted runs per match with the ball, against an average IPL player">
                    {' '}
                    · bowl <span className={tone(i.bowl)}>{signed(i.bowl)}</span>
                  </span>
                )}
                <span className={`block text-[11px] ${i.play < 0.4 ? 'text-accent-yellow' : ''}`} title="Share of matches the models expect this player to play next season">
                  plays {Math.round(i.play * 100)}%
                </span>
              </span>
              <span className="w-[4.5rem] shrink-0 text-right font-bold tabular-nums text-accent-green">{formatCr(p.priceCr)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
