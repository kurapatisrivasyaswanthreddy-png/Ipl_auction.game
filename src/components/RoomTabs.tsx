import { ArrowLeftRight, Gavel, ListChecks, Trophy, Users, type LucideIcon } from 'lucide-react';

export type RoomTab = 'auction' | 'squad' | 'xi' | 'trades' | 'rankings';

export const ROOM_TABS: { id: RoomTab; label: string; icon: LucideIcon }[] = [
  { id: 'auction', label: 'Auction', icon: Gavel },
  { id: 'squad', label: 'Squad', icon: Users },
  { id: 'xi', label: 'Playing XI', icon: ListChecks },
  { id: 'trades', label: 'Trades', icon: ArrowLeftRight },
  { id: 'rankings', label: 'Rankings', icon: Trophy },
];

export const isRoomTab = (v: string | null): v is RoomTab => ROOM_TABS.some((t) => t.id === v);

interface RoomTabsProps {
  tabs: RoomTab[];
  active: RoomTab;
  onChange: (tab: RoomTab) => void;
  badges?: Partial<Record<RoomTab, number>>;
}

export function RoomTabs({ tabs, active, onChange, badges = {} }: RoomTabsProps) {
  return (
    <div className="-mx-4 overflow-x-auto border-b border-line px-4 scrollbar-none sm:mx-0 sm:px-0" role="tablist" aria-label="Room sections">
      <div className="-mb-px flex w-max gap-1 sm:gap-2">
        {ROOM_TABS.filter((t) => tabs.includes(t.id)).map(({ id, label, icon: Icon }) => {
          const selected = id === active;
          const badge = badges[id];
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(id)}
              className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 border-b-2 px-2.5 text-[13px] font-bold transition-colors sm:px-3 sm:text-sm ${
                selected ? 'border-accent-yellow text-white' : 'border-transparent text-muted hover:text-white'
              }`}
            >
              <Icon size={16} className="hidden sm:block" />
              {label}
              {!!badge && (
                <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-accent-yellow px-1 text-[11px] font-extrabold text-ink">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
