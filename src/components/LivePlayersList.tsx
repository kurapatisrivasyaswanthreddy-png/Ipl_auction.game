import { Search, X } from 'lucide-react';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { getPlayer } from '../data/players';
import { getTeam } from '../data/teams';
import { openingPrice } from '../lib/auctionSim';
import { formatCr } from '../lib/format';
import { matchesPlayerFilter, type RoleFilter } from '../lib/playerFilter';
import type { AuctionRoom } from '../types/auction';
import { PlayerPortrait } from './PlayerPortrait';
import { OverseasBadge } from './OverseasBadge';
import { TeamLogo } from './TeamLogo';

type View = 'upcoming' | 'sold' | 'unsold';

const ROLE_FILTERS: { id: RoleFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'WK', label: 'WK' },
  { id: 'BAT', label: 'BAT' },
  { id: 'AR', label: 'AR' },
  { id: 'BOWL', label: 'BOWL' },
];

const ROLE_STYLE: Record<string, string> = {
  WK: 'bg-accent-yellow/10 text-accent-yellow',
  BAT: 'bg-accent-blue/10 text-accent-blue',
  AR: 'bg-accent-green/10 text-accent-green',
  BOWL: 'bg-red-400/10 text-red-300',
};

/** The lists only change when a player goes up or is hammered down, not on every bid or clock tick. */
const sameLists = (a: { room: AuctionRoom }, b: { room: AuctionRoom }) =>
  a.room.code === b.room.code &&
  a.room.live?.lotCount === b.room.live?.lotCount &&
  a.room.live?.queue.length === b.room.live?.queue.length &&
  a.room.auctionLog?.length === b.room.auctionLog?.length;

/** Upcoming / Sold / Unsold players in a live auction. */
export const LivePlayersList = memo(function LivePlayersList({ room }: { room: AuctionRoom }) {
  const [view, setView] = useState<View>('upcoming');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<RoleFilter>('ALL');

  const log = room.auctionLog ?? [];
  const sold = useMemo(() => log.filter((l) => l.soldTo).reverse(), [log]);
  const upcoming = room.live?.queue ?? [];
  // A player can come up twice: count only those not sold later or still to come back.
  const unsold = useMemo(() => {
    const seen = new Set([...log.filter((l) => l.soldTo), ...upcoming, ...(room.live?.current ? [room.live.current] : [])].map((l) => l.playerId));
    return [...log].reverse().filter((l) => !seen.has(l.playerId) && !!seen.add(l.playerId));
  }, [log, upcoming, room.live]);

  const hasFilter = query.trim().length > 0 || role !== 'ALL';

  const filteredSold = useMemo(
    () => sold.filter((l) => matchesPlayerFilter(getPlayer(l.playerId), query, role)),
    [sold, query, role],
  );
  const filteredUnsold = useMemo(
    () => unsold.filter((l) => matchesPlayerFilter(getPlayer(l.playerId), query, role)),
    [unsold, query, role],
  );

  // Group filtered upcoming players by set, keeping auction order.
  const groups = useMemo(() => {
    const out: { set: string; ids: string[] }[] = [];
    for (const q of upcoming) {
      if (!matchesPlayerFilter(getPlayer(q.playerId), query, role)) continue;
      const last = out[out.length - 1];
      if (last?.set === q.set) last.ids.push(q.playerId);
      else out.push({ set: q.set, ids: [q.playerId] });
    }
    return out;
  }, [upcoming, query, role]);

  const tabs: { id: View; label: string; count: number }[] = [
    { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
    { id: 'sold', label: 'Sold', count: sold.length },
    { id: 'unsold', label: 'Unsold', count: unsold.length },
  ];

  const row = (id: string, right: ReactNode, key: string) => {
    const p = getPlayer(id);
    if (!p) return null;
    return (
      <li key={key} className="flex min-h-[48px] items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2">
        <PlayerPortrait player={p} size={36} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold">{p.name}</span>
            {p.isOverseas && <OverseasBadge />}
          </span>
          <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${ROLE_STYLE[p.role]}`}>{p.role}</span>
          {p.past && <span className="ml-1.5 text-[10px] text-muted">Last IPL {p.stats?.last.year}</span>}
        </span>
        {right}
      </li>
    );
  };

  return (
    <section className="panel p-4 sm:p-5" aria-label="Auction players">
      <div className="flex rounded-xl border border-line p-1 text-xs font-bold" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={view === t.id}
            onClick={() => setView(t.id)}
            className={`flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg ${view === t.id ? 'bg-card text-white' : 'text-muted hover:text-white'}`}
          >
            {t.label}
            <span className="rounded bg-ink px-1.5 py-0.5 text-[10px] tabular-nums text-accent-yellow">{t.count}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search player or country…"
            aria-label="Search auction players"
            className="min-h-[36px] w-full rounded-xl border border-line bg-ink pl-8 pr-8 text-xs text-white placeholder:text-muted focus:border-accent-yellow/60 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-white"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by role">
          {ROLE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={role === f.id}
              onClick={() => setRole(f.id)}
              className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-bold transition ${
                role === f.id ? 'border-accent-yellow bg-card text-white' : 'border-line text-muted hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 max-h-[480px] overflow-y-auto pr-1">
        {view === 'upcoming' &&
          (groups.length ? (
            <div className="flex flex-col gap-4">
              {groups.map((g, gi) => (
                <div key={`${g.set}-${gi}`}>
                  <div className="mb-2 flex items-center gap-3">
                    <span className="rounded-full bg-accent-yellow/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-accent-yellow">{g.set}</span>
                    <span className="h-px flex-1 bg-line" />
                    <span className="text-[11px] text-muted">{g.ids.length} players</span>
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {g.ids.map((id) =>
                      row(
                        id,
                        <span className="text-right">
                          <span className="block text-sm font-bold tabular-nums text-accent-green">{formatCr(openingPrice(getPlayer(id)!, room.live?.secondRound))}</span>
                          <span className="block text-[10px] text-muted">Base</span>
                        </span>,
                        id,
                      ),
                    )}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="px-1 py-6 text-center text-sm text-muted">
              {hasFilter && upcoming.length ? 'No matching players.' : 'No players left to auction.'}
            </p>
          ))}

        {view === 'sold' &&
          (filteredSold.length ? (
            <ul className="flex flex-col gap-1.5">
              {filteredSold.map((l) =>
                row(
                  l.playerId,
                  <span className="flex items-center gap-2">
                    <TeamLogo team={getTeam(l.soldTo!)} size="sm" className="!h-7 !w-7 text-[9px]" />
                    <span className="w-20 text-right text-sm font-bold tabular-nums text-accent-green">{formatCr(l.priceCr!)}</span>
                  </span>,
                  `s-${l.lot}`,
                ),
              )}
            </ul>
          ) : (
            <p className="px-1 py-6 text-center text-sm text-muted">
              {hasFilter && sold.length ? 'No matching sold players.' : 'Nobody has been sold yet.'}
            </p>
          ))}

        {view === 'unsold' &&
          (filteredUnsold.length ? (
            <ul className="flex flex-col gap-1.5">
              {filteredUnsold.map((l) =>
                row(
                  l.playerId,
                  <span className="text-right text-xs text-muted">
                    Base {formatCr(l.basePriceCr)}
                  </span>,
                  `u-${l.lot}`,
                ),
              )}
            </ul>
          ) : (
            <p className="px-1 py-6 text-center text-sm text-muted">
              {hasFilter && unsold.length ? 'No matching unsold players.' : 'No unsold players.'}
            </p>
          ))}
      </div>
    </section>
  );
}, sameLists);
