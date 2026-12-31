import { ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import { impactOf, ML_META, rankByModel } from '../lib/mlRanking';
import { isBowlingOption } from '../lib/xi';
import type { AuctionRoom } from '../types/auction';
import { OverseasBadge } from './OverseasBadge';
import { TeamLogo } from './TeamLogo';

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
const tone = (n: number) => (n >= 0 ? 'text-accent-green' : 'text-red-400');

/** Teams ranked by models trained on real IPL matches. */
export function MlRankingBoard({ room }: { room: AuctionRoom }) {
  const rows = useMemo(() => rankByModel(room), [room]);
  if (!rows.length) return null;
  const [from, to] = ML_META.testedOn;

  return (
    <section aria-labelledby="ml-title">
      <h2 id="ml-title" className="text-lg font-bold">
        AI model ranking
      </h2>
      <p className="mt-0.5 text-sm text-muted">
        Runs per match each team should gain or lose against the average team in this room. Trained on {ML_META.matches.toLocaleString('en-IN')} real IPL matches.
      </p>
      <ol className="panel mt-3 divide-y divide-line overflow-hidden">
        {rows.map((r) => (
          <li key={r.team.id}>
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 text-sm hover:bg-card sm:px-5 [&::-webkit-details-marker]:hidden">
                <span className="w-6 shrink-0 text-base font-black tabular-nums text-muted">{r.rank}</span>
                <TeamLogo team={r.team} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">
                    {r.team.shortName} <span className="font-medium text-muted">· {r.participant.ownerName || 'No owner'}</span>
                  </span>
                  <span className="block truncate text-xs tabular-nums text-muted">
                    Batting {signed(r.batEdge)} · Bowling {signed(r.bowlEdge)}
                  </span>
                  {!r.valid && <span className="block text-xs font-semibold text-red-400">No legal XI</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block text-lg font-extrabold tabular-nums ${r.valid ? tone(r.edge) : 'text-muted'}`}>{signed(r.edge)}</span>
                  <span className="block text-[11px] text-muted">runs</span>
                </span>
                <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-line bg-ink/40 px-3 py-4 text-sm sm:px-5">
                <p className="text-muted">
                  Biggest strengths:{' '}
                  <span className="text-white/85">{r.stars.map((s) => `${s.player.name} (${s.kind === 'bat' ? 'batting' : 'bowling'} ${signed(s.runs)})`).join(', ')}</span>
                </p>
                <p className="label-caps mt-4">{r.source === 'saved' ? "Owner's XI" : "Model's best XI"} · runs added per match</p>
                <ul className="mt-2 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
                  {r.xi.map((p) => {
                    const i = impactOf(p.id);
                    return (
                      <li key={p.id} className="flex items-center gap-2">
                        <span className="truncate font-semibold">{p.name}</span>
                        {p.isOverseas && <OverseasBadge />}
                        <span className="ml-auto shrink-0 text-xs tabular-nums text-muted">
                          bat <span className={tone(i.bat)}>{signed(i.bat)}</span>
                          {isBowlingOption(p) && (
                            <>
                              {' '}
                              · bowl <span className={tone(i.bowl)}>{signed(i.bowl)}</span>
                            </>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </details>
          </li>
        ))}
      </ol>
      <details className="group mt-3 text-sm text-muted">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold hover:text-white [&::-webkit-details-marker]:hidden">
          How sure is the model? <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2 grid gap-2 leading-relaxed">
          <p>
            It learned from past seasons how a player's record turns into runs added the next year. The best seven batters and five bowlers in the XI count, and a wicket is worth six runs.
          </p>
          <p>
            Tested on IPL {from}–{to}, seasons it had not seen, it ordered bowlers with a match of {ML_META.bowling.model} against {ML_META.bowling.rating} for the ratings in this app, and batters{' '}
            {ML_META.batting.model} against {ML_META.batting.rating}. 1 is perfect and 0 is a guess, so treat small gaps between teams as a tie. It can't predict who wins a match.
          </p>
        </div>
      </details>
    </section>
  );
}
