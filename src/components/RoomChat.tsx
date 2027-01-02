import { Loader2, MessageCircle, Send, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getTeam } from '../data/teams';
import { cleanMessage, isReaction, lastMessageId, MAX_MESSAGE_LENGTH, messagesAfter, REACTIONS, reactionCombo } from '../lib/chat';
import { serverNow } from '../lib/serverClock';
import { reactionPop } from '../lib/sound';
import type { RoomIdentity } from '../lib/identity';
import { sayInRoom } from '../services/auctionService';
import type { AuctionRoom, ChatMessage } from '../types/auction';

const SHOW_MS = 5000;
const FLOAT_MS = 2800;
const COMBO_SHOW_MS = 2200;

interface RoomChatProps {
  room: AuctionRoom;
  me: RoomIdentity | null;
  onRoomChange: (room: AuctionRoom) => void;
}

/** One-tap emoji reactions. They float up everyone's screen. */
export function ReactionBar({ room, me, onRoomChange }: RoomChatProps & { me: RoomIdentity }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function react(emoji: string) {
    setBusy(true);
    setError(null);
    try {
      onRoomChange(await sayInRoom(room.code, me, emoji));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send');
      window.setTimeout(() => setError(null), 3000);
    } finally {
      setBusy(false);
    }
  }

  if (room.chatOff && me.teamId !== room.hostTeamId) return null;
  return (
    <div>
      <div className="flex justify-between gap-0.5 sm:justify-start sm:gap-2" role="group" aria-label="Send a reaction">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-label={`React ${emoji}`}
            aria-disabled={busy}
            onClick={() => !busy && react(emoji)}
            className="grid h-11 w-10 place-items-center rounded-xl border border-line bg-ink/40 text-xl transition-transform hover:bg-card active:scale-90 sm:w-11"
          >
            {emoji}
          </button>
        ))}
      </div>
      {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
    </div>
  );
}

/** Chat button in the corner, its panel, pop-up previews of new messages, and floating reactions. */
export function RoomChat({ room, me, onRoomChange }: RoomChatProps) {
  const messages = room.messages ?? [];
  const newest = lastMessageId(room);
  const [open, setOpen] = useState(false);
  const [readUpTo, setReadUpTo] = useState(newest);
  const [popups, setPopups] = useState<ChatMessage[]>([]);
  const [floats, setFloats] = useState<ChatMessage[]>([]);
  const [combo, setCombo] = useState<{ emoji: string; count: number; senders: number; id: number } | null>(null);
  // Messages from before this screen opened are history, not news.
  const shownUpTo = useRef(newest);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  useEffect(() => {
    const news = messagesAfter(room, shownUpTo.current);
    if (!news.length) return;
    shownUpTo.current = newest;
    const show = (list: ChatMessage[], set: typeof setPopups, max: number, ms: number) => {
      if (!list.length) return;
      const ids = new Set(list.map((m) => m.id));
      set((old) => [...old, ...list].slice(-max));
      timers.current.push(window.setTimeout(() => set((old) => old.filter((m) => !ids.has(m.id))), ms));
    };
    const reactions = news.filter((m) => isReaction(m.text));
    show(reactions, setFloats, 12, FLOAT_MS);
    if (reactions.some((m) => m.teamId !== me?.teamId)) reactionPop();
    const c = reactions.length ? reactionCombo(room.messages ?? [], serverNow()) : null;
    if (c) {
      setCombo({ ...c, id: newest });
      timers.current.push(window.setTimeout(() => setCombo((old) => (old?.id === newest ? null : old)), COMBO_SHOW_MS));
    }
    show(news.filter((m) => !isReaction(m.text) && m.teamId !== me?.teamId), setPopups, 3, SHOW_MS);
  }, [room, newest, me?.teamId]);

  useEffect(() => {
    if (open) setReadUpTo(newest);
  }, [open, newest]);

  const unread = open ? 0 : messagesAfter(room, readUpTo).filter((m) => !isReaction(m.text) && m.teamId !== me?.teamId).length;
  if (!me && !messages.length) return null;

  return (
    <>
      <div className="reaction-floats pointer-events-none fixed inset-x-0 bottom-24 z-30 h-0" aria-hidden>
        {floats.map((m) => (
          <span key={m.id} className="float-up absolute bottom-0 flex flex-col items-center" style={{ left: `${12 + ((m.id * 37) % 72)}%` }}>
            <span className="text-5xl">{m.text}</span>
            <span className="mt-1 rounded-full bg-ink/80 px-2 py-0.5 text-[11px] font-bold text-white">{m.name}</span>
          </span>
        ))}
      </div>

      {combo && (
        <div className="pointer-events-none fixed inset-x-0 top-[38%] z-30 flex justify-center" aria-live="polite">
          <span key={combo.id} className="combo-pop flex items-center gap-2 rounded-full border border-accent-yellow/50 bg-ink/90 px-4 py-2 shadow-2xl">
            <span className="text-3xl">{combo.emoji}</span>
            <span className="text-2xl font-black tabular-nums text-accent-yellow">×{combo.count}</span>
            {combo.senders > 1 && <span className="text-xs font-semibold text-muted">{combo.senders} teams</span>}
          </span>
        </div>
      )}

      <div className="chat-dock fixed left-3 z-30 flex flex-col items-start gap-2 sm:left-5" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
        {open ? (
          <ChatPanel room={room} me={me} onRoomChange={onRoomChange} onClose={() => setOpen(false)} />
        ) : (
          <>
            {popups.map((m) => (
              <button key={m.id} type="button" onClick={() => setOpen(true)} className="max-w-[min(300px,80vw)] rounded-2xl border border-line bg-card px-3 py-2 text-left text-sm shadow-lg">
                <Line message={m} />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={unread ? `Open chat, ${unread} new` : 'Open chat'}
              className="relative flex h-12 min-w-[48px] items-center justify-center gap-2 rounded-full border border-line bg-card px-3.5 text-sm font-bold shadow-lg hover:border-muted/50"
            >
              <MessageCircle size={20} className="text-accent-yellow" /> <span className="hidden sm:inline">Chat</span>
              {unread > 0 && <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-red-500 px-1 text-[11px] tabular-nums">{unread > 9 ? '9+' : unread}</span>}
            </button>
          </>
        )}
      </div>
    </>
  );
}

function Line({ message }: { message: ChatMessage }) {
  const team = getTeam(message.teamId);
  return (
    <span className="block break-words">
      <span className="mr-1.5 inline-flex items-center gap-1 align-baseline text-xs font-bold text-muted">
        <span className="h-2 w-2 rounded-full" style={{ background: team.primaryColor }} aria-hidden />
        {message.name} · {team.shortName}
      </span>
      <span className="text-white">{message.text}</span>
    </span>
  );
}

function ChatPanel({ room, me, onRoomChange, onClose }: RoomChatProps & { onClose: () => void }) {
  const messages = room.messages ?? [];
  const newest = lastMessageId(room);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const ready = cleanMessage(text).length > 0;

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [newest]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!me || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      onRoomChange(await sayInRoom(room.code, me, text));
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="flex w-[min(360px,calc(100vw-24px))] flex-col rounded-2xl border border-line bg-surface shadow-2xl"
      role="dialog"
      aria-label="Room chat"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="flex items-center justify-between border-b border-line py-1 pl-4 pr-1">
        <h2 className="font-bold">Room chat</h2>
        <button type="button" className="grid h-11 w-11 place-items-center text-muted hover:text-white" onClick={onClose} aria-label="Close chat">
          <X size={18} />
        </button>
      </div>
      <ol ref={list} className="flex h-[min(300px,38vh)] flex-col gap-2 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
        {messages.length ? (
          messages.map((m) => (
            <li key={m.id}>
              <Line message={m} />
            </li>
          ))
        ) : (
          <li className="m-auto text-center text-muted">No messages yet. Say hello!</li>
        )}
      </ol>
      {me && room.chatOff && me.teamId !== room.hostTeamId ? (
        <p className="border-t border-line p-4 text-sm text-muted">The host turned chat off.</p>
      ) : me ? (
        <div className="flex flex-col gap-2 border-t border-line p-3">
          <ReactionBar room={room} me={me} onRoomChange={onRoomChange} />
          <form onSubmit={send} className="flex gap-2">
            <input
              autoFocus
              className="input min-w-0 flex-1 text-base"
              placeholder="Type a message"
              aria-label="Message"
              maxLength={MAX_MESSAGE_LENGTH}
              autoComplete="off"
              enterKeyHint="send"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
            />
            <button type="submit" className="btn-primary h-12 w-12 shrink-0 !px-0" disabled={!ready || busy} aria-label="Send">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
            </button>
          </form>
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
      ) : (
        <p className="border-t border-line p-4 text-sm text-muted">Join a team to send messages.</p>
      )}
    </section>
  );
}
