import { useEffect, useRef, useState } from 'react';
import { openExternalUriSafe, triggerHaptic } from '../utils/mobileFeedback';
import { copyTextUniversal } from '../utils/qrAndCardExport';
import { buildWhatsAppShareUrl } from '../utils/splitMath';
import { PinguMascot } from './PinguMascot';

interface ReferFriendBannerProps {
  onNotify: (msg: string) => void;
  className?: string;
}

const APP_INVITE_URL = 'https://pingusplit.untoldopinion.com';

export function ReferFriendBanner({ onNotify, className = '' }: ReferFriendBannerProps) {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const markCopied = (msg: string) => {
    setCopied(true);
    onNotify(msg);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => setCopied(false), 2400);
  };

  const handleReferWhatsApp = () => {
    const shareText = `Split trip, flat, and dinner bills in seconds with zero login! Try Pingu: ${APP_INVITE_URL}`;
    triggerHaptic('medium');
    openExternalUriSafe(buildWhatsAppShareUrl(shareText));
    onNotify('Opening WhatsApp...');
  };

  const handleCopyOnly = async () => {
    const ok = await copyTextUniversal(APP_INVITE_URL);
    if (ok) {
      triggerHaptic('success');
      markCopied('Pingu link copied to clipboard!');
    } else {
      onNotify(`Share link: ${APP_INVITE_URL}`);
    }
  };

  return (
    <section
      aria-label="Refer a friend to Pingu"
      className={`bg-frost-lilac rounded-[22px] p-3.5 border border-outline shadow-xs flex-col gap-2.5 shrink-0 ${className}`}
    >
      <div className="flex items-center gap-3">
        <PinguMascot
          mood="party"
          sizeClass="w-12 h-12"
          roundedClass="rounded-2xl"
          className="bg-surface-card border border-electric-lime/70 shadow-xs"
          bubbleText="Invite your squad!"
          bubblePlacement="top"
          fallbackIcon="celebration"
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-[10px] font-bold uppercase tracking-wider">
              Refer a Friend
            </span>
            <span className="font-label text-[10px] font-bold text-on-frost-lilac/80">
              Zero login needed
            </span>
          </div>
          <h2 className="font-title text-sm font-bold text-on-frost-lilac mt-0.5 leading-snug">
            Split faster with your whole squad
          </h2>
          <p className="font-body text-xs text-on-frost-lilac/85 leading-snug">
            Share Pingu so friends can split trips, cafes &amp; UPI dues effortlessly.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleReferWhatsApp}
          className="flex-1 py-2 px-3 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold hover:opacity-95 active:scale-95 transition-transform cursor-pointer inline-flex items-center justify-center gap-1.5"
        >
          <span className="material-symbols-outlined text-base text-electric-lime" aria-hidden="true">
            chat
          </span>
          <span>Refer on WhatsApp</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyOnly()}
          aria-label="Copy Pingu referral link"
          className="px-3 py-2 rounded-full bg-surface-card border border-outline text-on-surface font-label text-xs font-bold hover:bg-electric-lime hover:text-on-electric-lime active:scale-95 transition-all cursor-pointer inline-flex items-center gap-1 shrink-0"
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            {copied ? 'done' : 'content_copy'}
          </span>
          <span>{copied ? 'Copied' : 'Copy Link'}</span>
        </button>
      </div>
    </section>
  );
}
