import { useMemo, useState, type ReactNode } from 'react';
import { getPlayer } from '../data/players';
import { getTeam } from '../data/teams';
import { basePrice } from '../lib/auctionSim';
import { formatCr } from '../lib/format';
import type { AuctionRoom } from '../types/auction';
import { OverseasBadge } from './OverseasBadge';
import { TeamLogo } from './TeamLogo';

type View = 'upcoming' | 'sold' | 'unsold';

const ROLE_STYLE: Record<string, string> = {
  WK: 'bg-accent-yellow/10 text-accent-yellow',
  BAT: 'bg-accent-blue/10 text-accent-blue',
  AR: 'bg-accent-green/10 text-accent-green',
  BOWL: 'bg-red-400/10 text-red-300',
};

/** Upcoming / Sold / Unsold players in a live auction. */
export function LivePlayersList({ room }: { room: AuctionRoom }) {
  const [view, setView] = useState<View>('upcoming');
  const log = room.auctionLog ?? [];
  const sold = useMemo(() => log.filter((l) => l.soldTo).reverse(), [log]);
  const unsold = useMemo(() => log.filter((l) => !l.soldTo).reverse(), [log]);
  const upcoming = room.live?.queue ?? [];

  // Group upcoming players by set, keeping auction order.
  const groups = useMemo(() => {
    const out: { set: string; ids: string[] }[] = [];
    for (const q of upcoming) {
      const last = out[out.length - 1];
      if (last?.set === q.set) last.ids.push(q.playerId);
      else out.push({ set: q.set, ids: [q.playerId] });
    }
    return out;
  }, [upcoming]);

  const tabs: { id: View; label: string; count: number }[] = [
    { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
    { id: 'sold', label: 'Sold', count: sold.length },
    { id: 'unsold', label: 'Unsold', count: unsold.length },
  ];

  const row = (id: string, right: ReactNode, key: string) => {
    const p = getPlayer(id);
    if (!p) return null;
    return (
      <li key={key} className="flex min-h-[48px] items-center gap-3 rounded-xl bg-card px-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold">{p.name}</span>
            {p.isOverseas && <OverseasBadge />}
          </span>
          <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${ROLE_STYLE[p.role]}`}>{p.role}</span>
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
                          <span className="block text-sm font-bold tabular-nums text-accent-green">{formatCr(basePrice(getPlayer(id)!))}</span>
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
            <p className="px-1 py-6 text-center text-sm text-muted">No players left to auction.</p>
          ))}

        {view === 'sold' &&
          (sold.length ? (
            <ul className="flex flex-col gap-1.5">
              {sold.map((l) =>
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
            <p className="px-1 py-6 text-center text-sm text-muted">Nobody has been sold yet.</p>
          ))}

        {view === 'unsold' &&
          (unsold.length ? (
            <ul className="flex flex-col gap-1.5">
              {unsold.map((l) =>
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
            <p className="px-1 py-6 text-center text-sm text-muted">No unsold players.</p>
          ))}
      </div>
    </section>
  );
}
