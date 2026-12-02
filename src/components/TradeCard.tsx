import { ArrowLeftRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { getPlayer } from '../data/players';
import { getTeam } from '../data/teams';
import { formatCr } from '../lib/format';
import type { Trade, TradeStatus } from '../types/auction';
import type { Team } from '../types/team';
import { OverseasBadge } from './OverseasBadge';
import { TeamLogo } from './TeamLogo';

const STATUS_STYLE: Record<TradeStatus, string> = {
  pending: 'bg-accent-yellow/10 text-accent-yellow',
  accepted: 'bg-accent-green/10 text-accent-green',
  rejected: 'bg-red-400/10 text-red-400',
  cancelled: 'bg-white/5 text-muted',
};

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Side({ team, playerIds, cash }: { team: Team; playerIds: string[]; cash: number }) {
  return (
    <div>
      <p className="label-caps">{team.shortName} gives</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {playerIds.map((id) => {
          const p = getPlayer(id);
          return (
            <li key={id} className="flex items-center gap-2 text-sm">
              <span className="truncate font-semibold">{p?.name ?? id}</span>
              {p?.isOverseas && <OverseasBadge />}
            </li>
          );
        })}
        {cash > 0 && <li className="text-sm font-bold text-accent-yellow">+ {formatCr(cash)} cash</li>}
        {playerIds.length === 0 && cash <= 0 && <li className="text-sm text-muted">Nothing</li>}
      </ul>
    </div>
  );
}

interface TradeCardProps {
  trade: Trade;
  actions?: ReactNode;
}

export function TradeCard({ trade, actions }: TradeCardProps) {
  const from = getTeam(trade.fromTeamId);
  const to = getTeam(trade.toTeamId);
  return (
    <li className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TeamLogo team={from} size="sm" />
          <ArrowLeftRight size={16} className="text-muted" aria-label="trades with" />
          <TeamLogo team={to} size="sm" />
          <span className="ml-1 hidden text-xs text-muted sm:inline">{formatWhen(trade.resolvedAt ?? trade.createdAt)}</span>
        </div>
        <span className={`rounded-md px-2 py-1 text-[11px] font-bold uppercase tracking-wide ${STATUS_STYLE[trade.status]}`}>
          {trade.status}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <Side team={from} playerIds={trade.offeredPlayerIds} cash={trade.cashCr} />
        <Side team={to} playerIds={trade.requestedPlayerIds} cash={-trade.cashCr} />
      </div>
      {trade.note && <p className="mt-3 text-xs text-muted">{trade.note}</p>}
      {actions && <div className="mt-4 flex gap-2">{actions}</div>}
    </li>
  );
}
