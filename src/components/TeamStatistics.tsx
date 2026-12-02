import { formatCr } from '../lib/format';
import type { TeamStats } from '../types/auction';

interface TeamStatisticsProps {
  stats: TeamStats;
  maxSquadSize: number;
  maxOverseas: number;
}

export function TeamStatistics({ stats, maxSquadSize, maxOverseas }: TeamStatisticsProps) {
  const items = [
    { label: 'Players', value: String(stats.totalPlayers), hint: `of ${maxSquadSize}`, color: 'text-accent-blue' },
    { label: 'Overseas', value: String(stats.overseasPlayers), hint: `of ${maxOverseas}`, color: 'text-accent-purple' },
    { label: 'Total Spent', value: formatCr(stats.totalSpentCr), color: 'text-accent-yellow' },
    { label: 'Remaining Purse', value: formatCr(stats.remainingPurseCr), color: 'text-accent-green' },
  ];

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="bg-surface px-4 py-4 sm:px-6 sm:py-5">
          <dt className="label-caps">{item.label}</dt>
          <dd className="mt-1.5 flex items-baseline gap-1.5">
            <span className={`text-2xl font-extrabold tabular-nums sm:text-3xl ${item.color}`}>{item.value}</span>
            {item.hint && <span className="text-xs font-medium text-muted">{item.hint}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
