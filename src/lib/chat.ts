import type { AuctionRoom, ChatMessage } from '../types/auction';
import type { TeamId } from '../types/team';

export const REACTIONS = ['🔥', '👏', '😂', '😱', '💸', '😭'] as const;
export const MAX_MESSAGE_LENGTH = 120;
/** Older messages are dropped: every phone downloads the whole room on each change. */
export const MAX_MESSAGES = 40;
/** At most this many messages per team in `BURST_MS`. */
export const BURST_LIMIT = 5;
export const BURST_MS = 8000;

/** One reaction sent on its own floats up the screen instead of joining the chat. */
export const isReaction = (text: string) => (REACTIONS as readonly string[]).includes(text);

/** Single line, no control characters. Empty when there is nothing to send. */
export function cleanMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

export const lastMessageId = (room: AuctionRoom) => Math.max(room.lastMessageId ?? 0, room.messages?.[room.messages.length - 1]?.id ?? 0);
export const messagesAfter = (room: AuctionRoom, id: number): ChatMessage[] => (room.messages ?? []).filter((m) => m.id > id);

export const sendingTooFast = (room: AuctionRoom, teamId: TeamId, now: number) =>
  (room.messages ?? []).filter((m) => m.teamId === teamId && now - m.at < BURST_MS).length >= BURST_LIMIT;

export function addMessage(room: AuctionRoom, teamId: TeamId, name: string, text: string, now: number): void {
  const id = lastMessageId(room) + 1;
  room.lastMessageId = id;
  room.messages = [...(room.messages ?? []), { id, teamId, name, text, at: now }].slice(-MAX_MESSAGES);
}
