import { Check, Loader2, Send, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { getTeam } from '../data/teams';
import { formatCr } from '../lib/format';
import { buildSquad, sortSquad } from '../lib/squad';
import { previewTrade, validateTrade, type TradeDraft } from '../lib/trade';
import { isClaimable, NO_OWNER_TO_ANSWER } from '../server/roomOps';
import { proposeTrade, respondToTrade, type Actor, type TradeAction } from '../services/auctionService';
import type { AuctionRoom, TeamParticipant, TeamStats, Trade } from '../types/auction';
import type { TeamId } from '../types/team';
import { SelectablePlayerRow } from './SelectablePlayerRow';
import { TeamLogo } from './TeamLogo';
import { TradeCard } from './TradeCard';

interface TradeWindowProps {
  room: AuctionRoom;
  activeTeamId: TeamId;
  /** Who I am in a shared room; absent where one person plays every team. */
  actor?: Actor;
  onRoomChange: (room: AuctionRoom) => void;
}

export function TradeWindow({ room, activeTeamId, actor, onRoomChange }: TradeWindowProps) {
  const me = room.participants.find((p) => p.teamId === activeTeamId)!;
  const others = room.participants.filter((p) => p.teamId !== activeTeamId);
  const [partnerId, setPartnerId] = useState<TeamId>(
    // In a shared room, start with a team whose owner can answer.
    () => ((actor && others.find((p) => !isClaimable(p.ownerName))) || others[0]).teamId,
  );
  const partner = others.find((p) => p.teamId === partnerId) ?? others[0];

  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const trades = room.trades ?? [];
  const incoming = trades.filter((t) => t.status === 'pending' && t.toTeamId === activeTeamId);
  const outgoing = trades.filter((t) => t.status === 'pending' && t.fromTeamId === activeTeamId);
  const history = trades
    .filter((t) => t.status !== 'pending')
    .sort((a, b) => (b.resolvedAt ?? b.createdAt).localeCompare(a.resolvedAt ?? a.createdAt));

  async function act(trade: Trade, action: TradeAction) {
    setBusyId(trade.id);
    setListError(null);
    try {
      onRoomChange(await respondToTrade(room.code, trade.id, action, actor));
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusyId(null);
    }
  }

  const myTeam = getTeam(me.teamId);

  return (
    <div className="flex flex-col gap-10">
      <section className="panel p-4 sm:p-6">
        <h2 className="text-lg font-bold">New trade offer</h2>
        <p className="mt-1 text-sm text-muted">
          Trading as <span className="font-semibold text-white">{myTeam.shortName}</span>
          {me.ownerName && <> ({me.ownerName})</>}. Pick a partner, choose who goes each way and add cash if needed.
        </p>

        <div className="-mx-4 mt-4 overflow-x-auto px-4 scrollbar-none sm:mx-0 sm:px-0">
          <div className="flex w-max gap-2" role="radiogroup" aria-label="Trade partner">
            {others.map((p) => {
              const t = getTeam(p.teamId);
              const active = p.teamId === partner.teamId;
              return (
                <button
                  key={p.teamId}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={t.name}
                  onClick={() => setPartnerId(p.teamId)}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2 pr-3 text-xs font-bold transition-colors ${
                    active ? 'border-accent-yellow/60 bg-card text-white' : 'border-line text-muted hover:text-white'
                  }`}
                >
                  <TeamLogo team={t} size="sm" className="!h-7 !w-7 text-[9px]" />
                  {t.shortName}
                </button>
              );
            })}
          </div>
        </div>

        <TradeComposer key={`${me.teamId}-${partner.teamId}`} room={room} me={me} partner={partner} actor={actor} onRoomChange={onRoomChange} />
      </section>

      {listError && <p className="-mb-6 text-sm text-red-400">{listError}</p>}

      <TradeList title="Offers to you" empty="No offers waiting for you." trades={incoming}>
        {(t) => (
          <>
            <button type="button" className="btn-primary flex-1 sm:flex-none" disabled={busyId !== null} onClick={() => act(t, 'accept')}>
              {busyId === t.id ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Accept
            </button>
            <button type="button" className="btn-secondary flex-1 sm:flex-none" disabled={busyId !== null} onClick={() => act(t, 'reject')}>
              <X size={16} /> Reject
            </button>
          </>
        )}
      </TradeList>

      <TradeList title="Your open offers" empty="You have no open offers." trades={outgoing}>
        {(t) => (
          <button type="button" className="btn-secondary" disabled={busyId !== null} onClick={() => act(t, 'cancel')}>
            {busyId === t.id ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />} Withdraw offer
          </button>
        )}
      </TradeList>

      <TradeList title="Room trade history" empty="No trades completed in this room yet." trades={history} />
    </div>
  );
}

function TradeList({
  title,
  empty,
  trades,
  children,
}: {
  title: string;
  empty: string;
  trades: Trade[];
  children?: (trade: Trade) => ReactNode;
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold">{title}</h2>
        <span className="text-sm font-semibold text-muted">{trades.length}</span>
      </div>
      <div className="mb-3 mt-2.5 h-px bg-line" />
      {trades.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {trades.map((t) => (
            <TradeCard key={t.id} trade={t} actions={children?.(t)} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line px-4 py-4 text-sm text-muted">{empty}</p>
      )}
    </section>
  );
}

// ---------- Composer ----------

interface ComposerProps {
  room: AuctionRoom;
  me: TeamParticipant;
  partner: TeamParticipant;
  actor?: Actor;
  onRoomChange: (room: AuctionRoom) => void;
}

function TradeComposer({ room, me, partner, actor, onRoomChange }: ComposerProps) {
  const mySquad = useMemo(() => sortSquad(buildSquad(me)), [me]);
  const theirSquad = useMemo(() => sortSquad(buildSquad(partner)), [partner]);
  const myTeam = getTeam(me.teamId);
  const theirTeam = getTeam(partner.teamId);

  const [givePicked, setGive] = useState<string[]>([]);
  const [getPicked, setGet] = useState<string[]>([]);
  // Forget picks that left the squad in another trade: they can't be unticked any more.
  const give = givePicked.filter((id) => mySquad.some((p) => p.id === id));
  const get = getPicked.filter((id) => theirSquad.some((p) => p.id === id));
  const [cash, setCash] = useState('');
  const [cashDir, setCashDir] = useState<'pay' | 'receive'>('pay');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const cashAmount = Math.round(Math.max(0, Number(cash) || 0) * 100) / 100;
  const draft: TradeDraft = {
    fromTeamId: me.teamId,
    toTeamId: partner.teamId,
    offeredPlayerIds: give,
    requestedPlayerIds: get,
    cashCr: cashDir === 'pay' ? cashAmount : -cashAmount,
  };
  const touched = give.length + get.length > 0 || cashAmount > 0;
  const noOwner = !!actor && isClaimable(partner.ownerName);
  const issues = noOwner ? [NO_OWNER_TO_ANSWER] : touched ? validateTrade(room, draft) : [];
  const preview = previewTrade(room, draft);

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => {
    setSent(false);
    setError(null);
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      onRoomChange(await proposeTrade(room.code, draft, actor));
      setGive([]);
      setGet([]);
      setCash('');
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the offer');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6">
      <div className="grid gap-6 md:grid-cols-2">
        <PickList title="You give" team={myTeam} squad={mySquad} selected={give} onToggle={(id) => toggle(give, setGive, id)} />
        <PickList title="You receive" team={theirTeam} squad={theirSquad} selected={get} onToggle={(id) => toggle(get, setGet, id)} />
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div>
          <span className="label-caps">Cash sweetener</span>
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-ink p-1">
            {(['pay', 'receive'] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={cashDir === d}
                onClick={() => setCashDir(d)}
                className={`min-h-[38px] rounded-lg px-3 text-xs font-bold ${cashDir === d ? 'bg-card text-white' : 'text-muted hover:text-white'}`}
              >
                {d === 'pay' ? 'You pay' : 'You receive'}
              </button>
            ))}
          </div>
        </div>
        <label className="relative sm:w-40">
          <span className="sr-only">Cash amount in crore</span>
          <input
            className="input pr-10 tabular-nums"
            type="number"
            min={0}
            step={0.25}
            inputMode="decimal"
            placeholder="0.00"
            value={cash}
            onChange={(e) => {
              setSent(false);
              setCash(e.target.value);
            }}
          />
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">Cr</span>
        </label>
      </div>

      {preview && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <AfterStats label={`${myTeam.shortName} after trade`} stats={preview.from} room={room} />
          <AfterStats label={`${theirTeam.shortName} after trade`} stats={preview.to} room={room} />
        </div>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-[20px] text-sm">
          {error ? (
            <p className="text-red-400">{error}</p>
          ) : issues.length ? (
            <ul className="flex flex-col gap-0.5 text-accent-yellow">
              {issues.map((i) => (
                <li key={i}>• {i}</li>
              ))}
            </ul>
          ) : sent ? (
            <p className="text-accent-green">Offer sent to {theirTeam.shortName}. It's waiting for their response.</p>
          ) : touched ? (
            <p className="text-accent-green">Trade is within squad, overseas and purse limits.</p>
          ) : (
            <p className="text-muted">Select at least one player to build an offer.</p>
          )}
        </div>
        <button type="button" className="btn-primary h-12" disabled={!touched || issues.length > 0 || submitting} onClick={submit}>
          {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send offer to {theirTeam.shortName}
        </button>
      </div>
    </div>
  );
}

function PickList({
  title,
  team,
  squad,
  selected,
  onToggle,
}: {
  title: string;
  team: ReturnType<typeof getTeam>;
  squad: ReturnType<typeof sortSquad>;
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const value = squad.filter((p) => selected.includes(p.id)).reduce((s, p) => s + p.priceCr, 0);
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TeamLogo team={team} size="sm" />
          <h3 className="font-bold">{title}</h3>
        </div>
        <span className="text-xs font-semibold tabular-nums text-muted">
          {selected.length} · {formatCr(value)}
        </span>
      </div>
      <div className="mb-3 mt-2.5 h-px bg-line" />
      {squad.length ? (
        <ul className="flex max-h-[380px] flex-col gap-2 overflow-y-auto pr-1">
          {squad.map((p) => (
            <SelectablePlayerRow key={p.id} player={p} selected={selected.includes(p.id)} onToggle={() => onToggle(p.id)} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line px-4 py-4 text-sm text-muted">No players in this squad yet</p>
      )}
    </div>
  );
}

function AfterStats({ label, stats, room }: { label: string; stats: TeamStats; room: AuctionRoom }) {
  return (
    <div className="rounded-xl bg-ink px-4 py-3">
      <p className="label-caps">{label}</p>
      <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
        <span>
          <span className="font-bold text-accent-blue">{stats.totalPlayers}</span>
          <span className="text-muted">/{room.maxSquadSize} players</span>
        </span>
        <span>
          <span className="font-bold text-accent-purple">{stats.overseasPlayers}</span>
          <span className="text-muted">/{room.maxOverseas} OS</span>
        </span>
        <span>
          <span className={`font-bold ${stats.remainingPurseCr < 0 ? 'text-red-400' : 'text-accent-green'}`}>
            {formatCr(stats.remainingPurseCr)}
          </span>
          <span className="text-muted"> purse</span>
        </span>
      </p>
    </div>
  );
}
