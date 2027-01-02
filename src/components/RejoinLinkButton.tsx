import { Check, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { getIdentity, rejoinLink } from '../lib/identity';

/**
 * Copies a private link that opens this room as your team on another phone
 * or browser. Without it, nobody (you included) can take your team on a new device.
 */
export function RejoinLinkButton({ code }: { code: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const me = getIdentity(code);
  const link = me ? rejoinLink(code, me) : null;
  if (!link) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link!);
      setState('copied');
    } catch {
      setState('failed');
    }
    window.setTimeout(() => setState('idle'), 2500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      title="A private link that opens this room as your team on another phone. Don't share it: anyone with it plays as you."
      className="ml-1 inline-flex min-h-[28px] items-center gap-1 rounded-full border border-line px-2 font-semibold text-muted hover:text-white"
    >
      {state === 'copied' ? <Check size={12} className="text-accent-green" /> : <Smartphone size={12} />}
      {state === 'copied' ? 'Link copied. Keep it private' : state === 'failed' ? "Couldn't copy" : 'Use on another phone'}
    </button>
  );
}
