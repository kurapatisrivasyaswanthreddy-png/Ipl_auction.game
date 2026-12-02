import { Check } from 'lucide-react';
import { formatCr, statLine } from '../lib/format';
import type { SquadPlayer } from '../types/player';
import { OverseasBadge } from './OverseasBadge';

interface SelectablePlayerRowProps {
  player: SquadPlayer;
  selected: boolean;
  disabled?: boolean;
  onToggle: () => void;
}

/** Toggleable player row used by the XI builder and the trade window. */
export function SelectablePlayerRow({ player, selected, disabled, onToggle }: SelectablePlayerRowProps) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onToggle}
        className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
          selected ? 'bg-card ring-1 ring-inset ring-accent-green/50' : 'bg-card/60 hover:bg-card'
        }`}
      >
        <span
          className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${
            selected ? 'border-accent-green bg-accent-green text-ink' : 'border-muted/40'
          }`}
          aria-hidden
        >
          {selected && <Check size={14} strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-white">{player.name}</span>
            {player.isOverseas && <OverseasBadge />}
          </span>
          <span className="mt-0.5 block truncate text-[11px] font-medium tabular-nums text-muted">
            {player.role} · BAT {player.batting} · BOWL {player.bowling}
            {statLine(player) && <span className="hidden sm:inline"> · {statLine(player)}</span>}
          </span>
        </span>
        <span className="shrink-0 text-sm font-bold tabular-nums text-accent-green">{formatCr(player.priceCr)}</span>
      </button>
    </li>
  );
}
