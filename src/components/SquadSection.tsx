import type { SquadPlayer } from '../types/player';
import { PlayerCard } from './PlayerCard';

interface SquadSectionProps {
  title: string;
  players: SquadPlayer[];
}

export function SquadSection({ title, players }: SquadSectionProps) {
  return (
    <section aria-label={title}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-bold text-white">{title}</h3>
        <span className="text-sm font-semibold tabular-nums text-muted">
          {players.length} {players.length === 1 ? 'player' : 'players'}
        </span>
      </div>
      <div className="mb-3 mt-2.5 h-px bg-line" />

      {players.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {players.map((p) => (
            <PlayerCard key={p.id} player={p} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line px-4 py-4 text-sm text-muted">
          No {title.toLowerCase()} bought yet
        </p>
      )}
    </section>
  );
}
