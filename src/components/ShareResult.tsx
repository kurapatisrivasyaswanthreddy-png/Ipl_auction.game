import { Download, Loader2, Share2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { drawResult, resultCard } from '../lib/resultImage';
import type { AuctionRoom } from '../types/auction';
import type { TeamId } from '../types/team';

/** Makes a picture of the final ranking and a playing XI, ready for WhatsApp. Hidden until a team is ranked. */
export function ShareResult({ room, myTeamId }: { room: AuctionRoom; myTeamId?: TeamId }) {
  const card = useMemo(() => resultCard(room, myTeamId, window.location.origin), [room, myTeamId]);
  const [open, setOpen] = useState(false);
  if (!card) return null;
  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        <Share2 size={16} /> Share result picture
      </button>
      {open && <Preview card={card} code={room.code} onClose={() => setOpen(false)} />}
    </>
  );
}

function Preview({ card, code, onClose }: { card: NonNullable<ReturnType<typeof resultCard>>; code: string; onClose: () => void }) {
  // Keep the picture as it was when opened, even if a trade changes the room meanwhile.
  const [frozen] = useState(card);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let closed = false;
    drawResult(frozen)
      .then((blob) => {
        if (closed) return;
        url = URL.createObjectURL(blob);
        setPicture({ file: new File([blob], `auction-arena-${code}.png`, { type: 'image/png' }), url });
      })
      .catch((e: unknown) => !closed && setError(e instanceof Error ? e.message : 'Could not make the picture'));
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [frozen, code]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = before;
    };
  }, [onClose]);

  const canShare = !!picture && typeof navigator.canShare === 'function' && navigator.canShare({ files: [picture.file] });

  async function share() {
    try {
      await navigator.share({ files: [picture!.file], text: `Our IPL auction result! See every team: https://${frozen.link}` });
    } catch (e) {
      // Closing the share sheet is not an error.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError('Could not open sharing. Save the picture and send it yourself.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ink/95 p-4" role="dialog" aria-modal="true" aria-label="Result picture">
      <button type="button" autoFocus onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-card text-white" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
        <X size={20} />
      </button>
      {picture ? (
        <img src={picture.url} alt={`Final ranking of ${frozen.title}`} className="min-h-0 max-w-full rounded-2xl border border-line object-contain" style={{ maxHeight: '76vh' }} />
      ) : (
        !error && <Loader2 size={28} className="animate-spin text-muted" aria-label="Making the picture" />
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
      {picture && (
        <div className="flex flex-wrap justify-center gap-2">
          {canShare && (
            <button type="button" className="btn-primary" onClick={share}>
              <Share2 size={16} /> Share
            </button>
          )}
          <a className={canShare ? 'btn-secondary' : 'btn-primary'} href={picture.url} download={picture.file.name}>
            <Download size={16} /> Save picture
          </a>
        </div>
      )}
    </div>
  );
}
