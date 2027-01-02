import { formatCr, statLine } from '../lib/format';
import type { SquadPlayer } from '../types/player';
import { OverseasBadge } from './OverseasBadge';
import { PlayerPortrait } from './PlayerPortrait';

interface PlayerCardProps {
  player: SquadPlayer;
}

export function PlayerCard({ player }: PlayerCardProps) {
  const line = statLine(player);
  return (
    <li className="flex min-h-[48px] items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5 transition-colors duration-150 hover:bg-white/[0.06]">
      <PlayerPortrait player={player} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[15px] font-semibold text-white">{player.name}</span>
          {player.isOverseas && <OverseasBadge />}
          {player.retained && <span className="shrink-0 rounded bg-accent-yellow/10 px-1.5 py-0.5 text-[10px] font-bold text-accent-yellow">Retained</span>}
        </div>
        {line && <p className="mt-0.5 truncate text-[11px] tabular-nums text-muted">{line}</p>}
      </div>
      <span className="shrink-0 text-[15px] font-bold tabular-nums text-accent-green">{formatCr(player.priceCr)}</span>
    </li>
  );
}
