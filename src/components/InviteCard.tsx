import { Check, Copy, Share2 } from 'lucide-react';
import { useState } from 'react';

interface InviteCardProps {
  code: string;
  roomName: string;
  /** The auction is over: the link now shares the results. */
  finished?: boolean;
  /** One slim row, so the auction itself stays near the top while it runs. */
  compact?: boolean;
}

/** Room code + one-tap sharing of the invite link. */
export function InviteCard({ code, roomName, finished = false, compact = false }: InviteCardProps) {
  const link = `${window.location.origin}/room/${code}`;
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy(text: string, what: 'link' | 'code') {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard blocked: select the link so the player can copy it by hand.
      const el = document.getElementById('invite-link') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    }
  }

  async function share() {
    try {
      await navigator.share({ title: 'Auction Arena', text: finished ? `See every team from my IPL auction "${roomName}" on Auction Arena.` : `Join my IPL auction "${roomName}" on Auction Arena. Room code ${code}`, url: link });
    } catch {
      // Share sheet closed or unavailable: nothing to do.
    }
  }

  if (compact) {
    return (
      <section className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-surface/60 px-4 py-2 backdrop-blur" aria-label="Invite friends">
        <p className="text-sm text-muted">
          Room <span className="font-mono font-bold tracking-widest text-white">{code}</span>
        </p>
        <button type="button" className="btn-ghost min-h-[36px] !px-2 text-xs" onClick={() => (canShare ? share() : copy(link, 'link'))}>
          {copied === 'link' ? <Check size={14} /> : canShare ? <Share2 size={14} /> : <Copy size={14} />}
          {copied === 'link' ? 'Copied' : 'Invite'}
        </button>
      </section>
    );
  }

  return (
    <section className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5" aria-label={finished ? 'Share results' : 'Invite friends'}>
      <div className="min-w-0">
        <p className="label-caps">{finished ? 'Share results' : 'Invite friends'}</p>
        <p className="mt-1 text-sm text-muted">{finished ? 'Send the link. Anyone can see each team, its players and the rankings.' : 'Send the link. Friends tap it, enter a name and pick a team.'}</p>
        <input
          id="invite-link"
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="mt-2 w-full truncate rounded-lg bg-ink px-3 py-2 font-mono text-xs text-white/80 outline-none focus:ring-1 focus:ring-accent-yellow/60"
          aria-label="Invite link"
        />
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {canShare && (
          <button type="button" className="btn-primary flex-1 sm:flex-none" onClick={share}>
            <Share2 size={16} /> {finished ? 'Share results' : 'Share invite'}
          </button>
        )}
        <button type="button" className={`${canShare ? 'btn-secondary' : 'btn-primary'} flex-1 sm:flex-none`} onClick={() => copy(link, 'link')}>
          {copied === 'link' ? <Check size={16} /> : <Copy size={16} />} {copied === 'link' ? 'Link copied' : 'Copy link'}
        </button>
        <button type="button" className="btn-secondary flex-1 font-mono tracking-widest sm:flex-none" onClick={() => copy(code, 'code')} aria-label={`Copy room code ${code}`}>
          {copied === 'code' ? <Check size={16} /> : <Copy size={16} />} {code}
        </button>
      </div>
    </section>
  );
}
