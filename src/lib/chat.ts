import type { AuctionRoom, ChatMessage } from '../types/auction';
import type { TeamId } from '../types/team';

export const REACTIONS = ['🔥', '👏', '😂', '😱', '💸', '😭', '🏏', '🙌'] as const;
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

/** Reactions sent this close together count towards one combo. */
export const COMBO_MS = 4000;
export const COMBO_MIN = 3;

/**
 * The reaction the room is piling on right now ("🔥 ×5"), if at least
 * `COMBO_MIN` of the same emoji were sent in the last `COMBO_MS`.
 */
export function reactionCombo(messages: ChatMessage[], now: number): { emoji: string; count: number; senders: number } | null {
  const counts = new Map<string, { count: number; teams: Set<string> }>();
  for (const m of messages) {
    if (!isReaction(m.text) || now - m.at > COMBO_MS) continue;
    const c = counts.get(m.text) ?? { count: 0, teams: new Set<string>() };
    c.count++;
    c.teams.add(m.teamId);
    counts.set(m.text, c);
  }
  let best: { emoji: string; count: number; senders: number } | null = null;
  for (const [emoji, c] of counts) if (c.count >= COMBO_MIN && (!best || c.count > best.count)) best = { emoji, count: c.count, senders: c.teams.size };
  return best;
}
