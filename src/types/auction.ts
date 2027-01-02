import type { TeamId } from './team';

/** One completed sale: maps to a future `Purchase` table row. */
export interface Purchase {
  playerId: string;
  priceCr: number;
  /** Kept from before a mini auction, not bought in it. */
  retained?: boolean;
}

/** A franchise taking part in a room, controlled by one owner. */
export interface TeamParticipant {
  teamId: TeamId;
  ownerName: string;
  purchases: Purchase[];
  /** Player IDs of the owner's saved playing XI, if any. */
  playingXI?: string[];
  /** Net cash received (+) or paid (−) through trades, in crore. */
  purseAdjustmentCr?: number;
}

export type AuctionStatus = 'lobby' | 'live' | 'completed';

export type TradeStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface Trade {
  id: string;
  fromTeamId: TeamId;
  toTeamId: TeamId;
  /** Players leaving `fromTeam`. */
  offeredPlayerIds: string[];
  /** Players leaving `toTeam`. */
  requestedPlayerIds: string[];
  /** Cash in crore: positive = `fromTeam` pays `toTeam`, negative = the reverse. */
  cashCr: number;
  status: TradeStatus;
  createdAt: string;
  resolvedAt?: string;
  note?: string;
}

export interface AuctionBid {
  teamId: TeamId;
  priceCr: number;
}

/** One player brought to the block, with every bid placed on him. */
export interface AuctionLot {
  lot: number;
  set: string;
  round: 'main' | 'accelerated';
  playerId: string;
  basePriceCr: number;
  bids: AuctionBid[];
  /** Absent when the player went unsold. */
  soldTo?: TeamId;
  priceCr?: number;
}

/** The player currently on the block in a live auction. */
export interface LiveLot {
  lot: number;
  playerId: string;
  set: string;
  basePriceCr: number;
  bids: AuctionBid[];
  /** Server time (ms) when bidding opens (a short pause after the previous result). */
  startsAt: number;
  /** Server time (ms) when the hammer falls unless someone bids. */
  endsAt: number;
  /** Server time (ms) of the latest bid. */
  lastBidAt?: number;
  /** Teams that have passed on this player. */
  passed?: TeamId[];
}

export type AuctionMode = 'mega' | 'mini';
/** Mega auctions: everyone since 2008, or only players from the last three seasons. */
export type PlayerPool = 'all' | 'current';

export interface LiveAuction {
  state: 'running' | 'paused' | 'ended';
  /** Mega: every squad starts empty. Mini: teams start with retained players. */
  mode?: AuctionMode;
  /** Players each team started with in a mini auction. */
  retainedCount?: number;
  /** Seconds on the clock, reset by every bid. */
  timerSec: number;
  /** Players still to come, in order. */
  queue: { playerId: string; set: string }[];
  current: LiveLot | null;
  lotCount: number;
  /** The host chose not to bring unsold players back. */
  noSecondRound?: boolean;
  /** Set once the unsold players have come back at a lower price. */
  secondRound?: boolean;
  poolSize: number;
  startedAt: number;
  pausedAt?: number;
  endedAt?: number;
}

/** A chat message or emoji reaction, shown to everyone in the room. */
export interface ChatMessage {
  /** Counts up within the room, so each screen knows which messages are new. */
  id: number;
  teamId: TeamId;
  name: string;
  text: string;
  /** Server time (ms). */
  at: number;
}

/** A kicked player asking the host to let them back in. */
export interface JoinRequest {
  id: number;
  name: string;
  teamId: TeamId;
  /** Server time (ms). */
  at: number;
}

/** Secret per-team keys (see server/seats.ts). Stored with the room, never sent to phones. */
export type SeatKeys = Partial<Record<TeamId, string>>;

export interface AuctionRoom {
  code: string;
  name: string;
  status: AuctionStatus;
  /** Starting purse per team, in crore. */
  purseCr: number;
  maxSquadSize: number;
  maxOverseas: number;
  participants: TeamParticipant[];
  trades?: Trade[];
  /** Latest chat messages, oldest first. */
  messages?: ChatMessage[];
  /** Keeps ids counting up after a removed player's messages are deleted. */
  lastMessageId?: number;
  /** Franchise of the player who created the room (runs the live auction). */
  hostTeamId?: TeamId;
  /** The host turned chat and reactions off for the others. */
  chatOff?: boolean;
  /** No new players may join; anyone already in can still rejoin. */
  locked?: boolean;
  /** Names the host removed, in lower case: they can't join again. */
  removed?: string[];
  /** Present once a live auction has been started in this room. */
  live?: LiveAuction;
  /** Server only: each owned team's seat key. Stripped from every answer. */
  seatKeys?: SeatKeys;
  /** Server only: keys of phones the host kicked. They can only come back if the host accepts. */
  bannedKeys?: string[];
  /** Kicked players waiting for the host to let them back in. */
  joinRequests?: JoinRequest[];
  /** Keeps request ids counting up. */
  lastRequestId?: number;
  /** Server only: the phone key behind each join request, by request id. */
  requestKeys?: Record<string, string>;
  /** Transport only: the key for the team this phone just claimed, in the answer to that phone alone. */
  seat?: { teamId: TeamId; key: string };
  /** Server clock at response time (transport only, never stored). */
  serverNow?: number;
  /** Increases on every change; lets phones skip re-downloading an unchanged room. */
  version?: number;
  /** Lot-by-lot record of a (simulated) auction, if one was run. */
  auctionLog?: AuctionLot[];
  createdAt: string;
}

export interface TeamStats {
  totalPlayers: number;
  overseasPlayers: number;
  totalSpentCr: number;
  remainingPurseCr: number;
}
