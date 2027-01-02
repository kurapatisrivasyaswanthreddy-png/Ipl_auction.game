import { Loader2, Lock, RotateCcw, SearchX, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AuctionReplay } from '../components/AuctionReplay';
import { InviteCard } from '../components/InviteCard';
import { JoinTeamPanel } from '../components/JoinTeamPanel';
import { LiveAuctionPanel } from '../components/LiveAuctionPanel';
import { LiveStandings } from '../components/LiveStandings';
import { PlayingXIBuilder } from '../components/PlayingXIBuilder';
import { RankingsBoard } from '../components/RankingsBoard';
import { isRoomTab, RoomTabs, type RoomTab } from '../components/RoomTabs';
import { RoomChat } from '../components/RoomChat';
import { RoomPeople } from '../components/RoomPeople';
import { ShareResult } from '../components/ShareResult';
import { SquadOverview } from '../components/SquadOverview';
import { StatusState } from '../components/StatusState';
import { TeamHeader } from '../components/TeamHeader';
import { TeamSwitcher } from '../components/TeamSwitcher';
import { TradeWindow } from '../components/TradeWindow';
import { getTeam, isTeamId } from '../data/teams';
import { useAuctionRoom } from '../hooks/useAuctionRoom';
import { getIdentity, getPendingJoin, phoneKey, seatFromHash, setIdentity, setPendingJoin, type RoomIdentity } from '../lib/identity';
import { JoinRequests } from '../components/JoinRequests';
import { RejoinLinkButton } from '../components/RejoinLinkButton';
import { wasRemoved } from '../server/owners';
import { isSeedRoom, resetRoom, SHARED_ROOMS } from '../services/auctionService';
import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';

export function AuctionRoomPage() {
  const { code } = useParams();
  const { state, setRoom, refresh } = useAuctionRoom(code);

  if (state.status === 'loading') return <StatusState loading title="Loading room" />;
  if (state.status === 'error')
    return (
      <StatusState
        icon={TriangleAlert}
        title="Something went wrong"
        description={state.message}
        action={<Link to="/join" className="btn-secondary">Back to join</Link>}
      />
    );
  if (state.status === 'not-found')
    return (
      <StatusState
        icon={SearchX}
        title="Room not found"
        description={`There is no auction room with code ${code?.toUpperCase() ?? ''}. Check the code with your host.`}
        action={<Link to="/join" className="btn-primary">Enter another code</Link>}
      />
    );

  return <RoomDashboard key={state.room.code} room={state.room} onRoomChange={setRoom} onRefresh={refresh} />;
}

/** This phone is waiting for the host to answer its request to come back. */
function askedToComeBack(room: AuctionRoom): boolean {
  const pending = getPendingJoin(room.code);
  return !!pending && !!room.joinRequests?.some((r) => r.name.toLowerCase() === pending.name.toLowerCase());
}

/**
 * Opened from a rejoin link (`#seat=team.key`): this browser becomes that team's owner.
 * The server checks the key on the first command, so a made-up link gets nowhere.
 */
function claimSeatFromLink(room: AuctionRoom): RoomIdentity | null {
  if (typeof window === 'undefined') return null;
  const seat = seatFromHash(window.location.hash);
  if (!seat) return null;
  // The key must not stay in the address bar, history or a shared screenshot.
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  const owner = room.participants.find((p) => p.teamId === seat.teamId)?.ownerName;
  if (!owner) return null;
  const me = { teamId: seat.teamId, name: owner, key: seat.key };
  setIdentity(room.code, me);
  return me;
}

function ReadOnlyNotice({ text, action }: { text: string; action: { label: string; onClick: () => void } }) {
  return (
    <div className="panel flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-center gap-2 text-sm text-muted">
        <Lock size={16} className="shrink-0" /> {text}
      </p>
      <button type="button" className="btn-secondary" onClick={action.onClick}>
        {action.label}
      </button>
    </div>
  );
}

function RoomDashboard({ room, onRoomChange, onRefresh }: { room: AuctionRoom; onRoomChange: (room: AuctionRoom) => void; onRefresh: () => void }) {
  const [params, setParams] = useSearchParams();
  const [resetting, setResetting] = useState(false);
  const [identity, setMe] = useState<RoomIdentity | null>(() => claimSeatFromLink(room) ?? getIdentity(room.code));
  const [watching, setWatching] = useState(false);

  const seed = isSeedRoom(room.code);
  // My saved identity only counts while the room still lists me as that team's owner.
  const me =
    identity &&
    room.participants.some((p) => p.teamId === identity.teamId && p.ownerName.trim().toLowerCase() === identity.name.toLowerCase())
      ? identity
      : null;
  // Asked to come back after a kick: take the team once the host accepts, or say they declined.
  const [declined, setDeclined] = useState(false);
  useEffect(() => {
    if (me) return;
    const pending = getPendingJoin(room.code);
    if (!pending) return;
    if (room.joinRequests?.some((r) => r.name.toLowerCase() === pending.name.toLowerCase())) return;
    setPendingJoin(room.code, null);
    const p = room.participants.find((x) => x.teamId === pending.teamId);
    if (p && p.ownerName.toLowerCase() === pending.name.toLowerCase()) {
      const back = { teamId: pending.teamId, name: p.ownerName, key: phoneKey(room.code) };
      setIdentity(room.code, back);
      setMe(back);
      setDeclined(false);
    } else setDeclined(true);
  }, [room, me]);

  // Finished auction: people open the link to see the results, so joining waits behind a button.
  const finished = room.status === 'completed';
  const [joining, setJoining] = useState(false);
  const canJoinRoom = !me && !seed;
  const showJoin = canJoinRoom && (finished ? joining : !watching);
  const openJoin = () => {
    setWatching(false);
    setJoining(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  /** Shared rooms: only your own team. Demo and browser-only rooms: any team. */
  const canEdit = (teamId: TeamId) => (me ? teamId === me.teamId : seed || !SHARED_ROOMS);

  const requested = params.get('team');
  const activeId: TeamId =
    isTeamId(requested) && room.participants.some((p) => p.teamId === requested)
      ? requested
      : (me?.teamId ?? room.participants[0].teamId);
  // Rooms you create run a live auction; AI rooms show a replay.
  const liveRoom = !!room.live || (room.status === 'lobby' && !seed);
  const hasAuctionTab = liveRoom || !!room.auctionLog?.length;
  const tabs: RoomTab[] = hasAuctionTab
    ? ['auction', 'squad', 'xi', 'trades', 'rankings']
    : ['squad', 'xi', 'trades', 'rankings'];
  const tabParam = params.get('tab');
  const tab: RoomTab = isRoomTab(tabParam) && tabs.includes(tabParam) ? tabParam : tabs[0];

  // In Trades you always act as your own team once you've joined.
  const viewId: TeamId = tab === 'trades' && me ? me.teamId : activeId;
  const participant = room.participants.find((p) => p.teamId === viewId)!;
  const team = getTeam(viewId);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };

  const trades = room.trades ?? [];
  const incomingForActive = trades.filter((t) => t.status === 'pending' && t.toTeamId === (me?.teamId ?? activeId)).length;
  const modified = trades.length > 0 || room.participants.some((p) => p.playingXI);

  const [confirmingReset, setConfirmingReset] = useState(false);

  // When the auction ends, bring everyone to the results and rankings.
  const liveState = room.live?.state;
  const prevLiveState = useRef(liveState);
  useEffect(() => {
    if (prevLiveState.current && prevLiveState.current !== 'ended' && liveState === 'ended') setParam('tab', 'auction');
    prevLiveState.current = liveState;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState]);

  async function reset() {
    setResetting(true);
    try {
      onRoomChange(await resetRoom(room.code));
    } finally {
      setResetting(false);
      setConfirmingReset(false);
    }
  }

  return (
    <div className="relative">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 opacity-[0.10]"
        style={{ background: `radial-gradient(ellipse 60% 100% at 15% 0%, ${team.primaryColor}, transparent 70%)` }}
        aria-hidden
      />
      <div className="container-page relative pb-20 pt-6 sm:pt-10">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-sm font-semibold text-white/85">{room.name}</p>
          <div className="flex items-center gap-3">
            <p className="label-caps">
              {room.participants.length} teams · {room.purseCr} Cr purse
            </p>
            {isSeedRoom(room.code) && modified && !confirmingReset && (
              <button type="button" onClick={() => setConfirmingReset(true)} className="flex items-center gap-1 text-xs font-semibold text-muted hover:text-white">
                <RotateCcw size={13} /> Reset demo
              </button>
            )}
            {confirmingReset && (
              <span className="flex items-center gap-2 text-xs font-semibold" role="group" aria-label="Confirm reset">
                <span className="text-muted">Clear all trades and saved XIs?</span>
                <button type="button" onClick={reset} disabled={resetting} className="flex items-center gap-1 text-red-400 hover:text-red-300">
                  {resetting && <Loader2 size={13} className="animate-spin" />} Reset
                </button>
                <button type="button" onClick={() => setConfirmingReset(false)} className="text-muted hover:text-white">
                  Cancel
                </button>
              </span>
            )}
          </div>
        </div>

        {me && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span className="h-2 w-2 rounded-full" style={{ background: getTeam(me.teamId).primaryColor }} aria-hidden />
            Playing as <span className="font-bold text-white">{getTeam(me.teamId).shortName}</span> · {me.name}
            {SHARED_ROOMS && !seed && <RejoinLinkButton code={room.code} />}
          </p>
        )}

        {!me && !askedToComeBack(room) && (declined || (identity && wasRemoved(room, identity.name))) && (
          <p className="mt-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300" role="alert">
            {declined ? 'The host said no this time. You can still watch, or ask again.' : 'The host removed you from this room. Pick a team below to ask to come back.'}
          </p>
        )}

        {showJoin && (
          <div className="mt-5">
            <JoinTeamPanel
              room={room}
              onJoined={(updated, joined) => {
                setMe(joined);
                onRoomChange(updated);
                const next = new URLSearchParams(params);
                next.set('team', joined.teamId);
                setParams(next, { replace: true });
              }}
              onAsked={(updated) => {
                setDeclined(false);
                onRoomChange(updated);
              }}
              onWatch={() => {
                setWatching(true);
                setJoining(false);
              }}
            />
          </div>
        )}

        {canJoinRoom && finished && !joining && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
            This auction is finished. You're viewing the results.
            <button type="button" className="font-semibold text-white underline underline-offset-4" onClick={openJoin}>
              Join or rejoin a team
            </button>
          </div>
        )}

        {SHARED_ROOMS && !seed && me && (
          <div className="mt-5">
            <InviteCard code={room.code} roomName={room.name} finished={finished} compact={room.live?.state === 'running' || room.live?.state === 'paused'} />
          </div>
        )}

        {SHARED_ROOMS && !seed && me && me.teamId === room.hostTeamId && !!room.joinRequests?.length && (
          <div className="mt-3">
            <JoinRequests room={room} me={me} onRoomChange={onRoomChange} />
          </div>
        )}

        {SHARED_ROOMS && !seed && me && me.teamId === room.hostTeamId && (
          <div className="mt-3">
            <RoomPeople key={room.status} room={room} me={me} onRoomChange={onRoomChange} />
          </div>
        )}

        <div className="mt-4">
          <RoomTabs tabs={tabs} active={tab} onChange={(t) => setParam('tab', t)} badges={{ trades: incomingForActive }} />
        </div>

        {tab === 'auction' ? (
          <div className="mt-8">
            {liveRoom ? (
              <LiveAuctionPanel
                room={room}
                me={me}
                onRoomChange={onRoomChange}
                onRefresh={onRefresh}
                onOpenTab={(t) => setParam('tab', t)}
                onViewTeam={(id) => {
                  const next = new URLSearchParams(params);
                  next.set('team', id);
                  next.set('tab', 'squad');
                  setParams(next, { replace: true });
                }}
              />
            ) : (
              <AuctionReplay room={room} onOpenTab={(t) => setParam('tab', t)} />
            )}
          </div>
        ) : tab === 'rankings' ? (
          <div className="mt-8">
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Rankings</h1>
            <p className="mb-6 mt-1 text-sm text-muted">Every team ranked by its playing XI first, then the rest of its squad.</p>
            {room.live && !finished && (
              <div className="mb-8">
                <LiveStandings room={room} myTeamId={me?.teamId} />
              </div>
            )}
            {finished && (
              <div className="mb-8">
                <ShareResult room={room} myTeamId={me?.teamId} />
              </div>
            )}
            <RankingsBoard
              room={room}
              onViewTeam={(id) => {
                const next = new URLSearchParams(params);
                next.set('team', id);
                next.set('tab', 'squad');
                setParams(next, { replace: true });
              }}
            />
          </div>
        ) : (
          <>
            {!(tab === 'trades' && me) && (
              <div className="mt-5">
                <TeamSwitcher participants={room.participants} activeTeamId={activeId} myTeamId={me?.teamId} onSelect={(id) => setParam('team', id)} />
              </div>
            )}

            <div className="mt-8 sm:mt-10">
              <TeamHeader team={team} ownerName={participant.ownerName} roomCode={room.code} />
            </div>

            <div className="mt-6 sm:mt-8">
              {tab === 'squad' && <SquadOverview room={room} participant={participant} />}
              {tab === 'xi' &&
                (canEdit(viewId) ? (
                  <PlayingXIBuilder key={`${viewId}-${(participant.playingXI ?? []).join()}`} room={room} participant={participant} actor={me ?? undefined} onRoomChange={onRoomChange} />
                ) : (
                  <ReadOnlyNotice
                    text={me ? `You can only pick the playing XI for your own team, ${getTeam(me.teamId).shortName}.` : 'Join a team to pick a playing XI.'}
                    action={me ? { label: `Go to ${getTeam(me.teamId).shortName}`, onClick: () => setParam('team', me.teamId) } : { label: 'Join a team', onClick: openJoin }}
                  />
                ))}
              {tab === 'trades' &&
                (canEdit(viewId) ? (
                  <TradeWindow key={viewId} room={room} activeTeamId={viewId} actor={me ?? undefined} onRoomChange={onRoomChange} />
                ) : (
                  <ReadOnlyNotice text="Join a team to make and answer trade offers." action={{ label: 'Join a team', onClick: openJoin }} />
                ))}
            </div>
          </>
        )}
      </div>
      {!seed && <RoomChat room={room} me={me} onRoomChange={onRoomChange} />}
    </div>
  );
}
