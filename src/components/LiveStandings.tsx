import { memo } from 'react';
import { liveStandings } from '../lib/liveStandings';
import { XI_RULES } from '../lib/xi';
import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';
import { TeamLogo } from './TeamLogo';

interface LiveStandingsProps {
  room: AuctionRoom;
  myTeamId?: TeamId;
}

/** Squads change on sales, trades and saved XIs, not on every bid or clock tick. */
const squadsKey = (room: AuctionRoom) =>
  `${room.auctionLog?.length ?? 0}|${room.participants
    .map((p) => `${p.ownerName}:${p.purchases.map((x) => x.playerId).join()}:${(p.playingXI ?? []).join()}`)
    .join('|')}`;

/** Who is ahead right now, from the AI rating of the players bought so far. */
export const LiveStandings = memo(
  function LiveStandings({ room, myTeamId }: LiveStandingsProps) {
    const rows = liveStandings(room);
    const best = Math.max(1, ...rows.map((r) => r.score));
    return (
      <section className="panel p-4" aria-label="Live standings">
        <div className="flex items-baseline justify-between">
          <h3 className="font-bold">Live standings</h3>
          <span className="text-xs text-muted">AI rating so far</span>
        </div>
        <ol className="mt-3 flex flex-col gap-1">
          {rows.map((r) => (
            <li key={r.team.id} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm ${r.team.id === myTeamId ? 'bg-card' : ''}`}>
              <span className="w-5 shrink-0 text-center font-black tabular-nums text-muted">{r.players ? r.place : '–'}</span>
              <TeamLogo team={r.team} size="sm" className="!h-7 !w-7 text-[9px]" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5">
                  <span className="font-semibold">{r.team.shortName}</span>
                  <span className={`truncate text-[11px] ${r.legal ? 'text-accent-green' : 'text-muted'}`}>
                    {r.legal ? 'XI ready' : r.players < XI_RULES.size ? `${r.players}/${XI_RULES.size} players` : 'No legal XI yet'}
                  </span>
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-line" aria-hidden>
                  <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${(r.score / best) * 100}%`, background: r.team.primaryColor }} />
                </span>
              </span>
              <span className="w-14 shrink-0 text-right">
                <span className="block font-extrabold tabular-nums text-accent-yellow">{r.score.toFixed(1)}</span>
                {!!r.gain && r.gain >= 0.05 && <span className="block text-[11px] font-semibold tabular-nums text-accent-green">+{r.gain.toFixed(1)}</span>}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          Rated by AI models trained on real IPL matches, updated after every sale. The final ranking puts teams with a legal XI first.
        </p>
      </section>
    );
  },
  (a, b) => a.myTeamId === b.myTeamId && a.room.code === b.room.code && squadsKey(a.room) === squadsKey(b.room),
);
