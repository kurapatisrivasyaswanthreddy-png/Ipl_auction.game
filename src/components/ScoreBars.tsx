import type { XIScore } from '../lib/xi';

interface ScoreBarsProps {
  score: XIScore;
  className?: string;
}

const ROWS = [
  { key: 'batting', label: 'Batting', color: 'bg-accent-blue' },
  { key: 'bowling', label: 'Bowling', color: 'bg-accent-orange' },
  { key: 'balance', label: 'Balance', color: 'bg-accent-green' },
] as const;

export function ScoreBars({ score, className = 'grid gap-3' }: ScoreBarsProps) {
  return (
    <div className={className}>
      {ROWS.map((row) => {
        const value = score[row.key];
        return (
          <div key={row.key}>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-muted">{row.label}</span>
              <span className="font-bold tabular-nums text-white">{value.toFixed(1)}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
              <div className={`h-full rounded-full ${row.color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
