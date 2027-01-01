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
  poolSize: number;
  startedAt: number;
  pausedAt?: number;
  endedAt?: number;
}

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
  /** Franchise of the player who created the room (runs the live auction). */
  hostTeamId?: TeamId;
  /** Present once a live auction has been started in this room. */
  live?: LiveAuction;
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
