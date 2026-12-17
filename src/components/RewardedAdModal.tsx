import { useEffect, useState } from 'react';
import { PINGU_IMAGES } from '../data/seedData';
import { showNativeRewardedAd } from '../services/admobService';

export type RewardedActionKind = 'ocr' | 'export' | 'theme';

interface RewardedAdModalProps {
  kind: RewardedActionKind;
  rewardLabel?: string;
  onComplete: () => void;
  onClose: () => void;
}

const COPY_BY_KIND: Record<
  RewardedActionKind,
  { title: string; subtitle: string; cta: string }
> = {
  ocr: {
    title: 'Watch a quick video so Pingu can scan this bill for free!',
    subtitle:
      'Ad-supported rewards keep Pingu 100% free with unlimited splits and zero paywalls.',
    cta: 'Scan Receipt Free',
  },
  export: {
    title: 'Watch a short video to export a Trip Report.',
    subtitle:
      'Downloads a clean CSV & printable summary of every expense and simplified transfer.',
    cta: 'Export Trip Report',
  },
  theme: {
    title: 'Unlock Custom WhatsApp Card Theme.',
    subtitle:
      'Unlock Goa Beach Mode & Playful Nudge Mode cards forever on this device.',
    cta: 'Unlock Theme Free',
  },
};

export function RewardedAdModal({
  kind,
  rewardLabel,
  onComplete,
  onClose,
}: RewardedAdModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(3);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (secondsLeft <= 0) {
      onComplete();
      return;
    }
    const timer = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [playing, secondsLeft, onComplete]);

  const handleStartReward = async () => {
    const result = await showNativeRewardedAd();
    if (result === 'rewarded') {
      onComplete();
      return;
    }
    setPlaying(true);
  };

  const copy = COPY_BY_KIND[kind];

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewarded-ad-title"
    >
      <div className="w-full max-w-[410px] bg-surface-card rounded-t-[24px] sm:rounded-[24px] border border-outline p-6 shadow-xl flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold">
            AdMob Rewarded
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        <div className="bg-charcoal text-on-charcoal rounded-[20px] p-5 flex items-center gap-4">
          <img
            src={PINGU_IMAGES.cheer}
            alt="Pingu mascot"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover shrink-0 animate-pingu-bob"
          />
          <div className="flex flex-col gap-1 min-w-0">
            <h2 id="rewarded-ad-title" className="font-headline text-base font-bold leading-snug">
              {rewardLabel || copy.title}
            </h2>
            <p className="font-body text-xs text-outline leading-relaxed">
              {copy.subtitle}
            </p>
          </div>
        </div>

        {playing ? (
          <div className="p-4 rounded-2xl bg-surface-container border border-outline flex flex-col items-center gap-2 text-center">
            <span className="font-title text-sm font-bold text-on-surface">
              Reward unlocking in {secondsLeft}s...
            </span>
            <div className="w-full h-2.5 rounded-full bg-outline overflow-hidden">
              <div
                className="h-full bg-electric-lime transition-all duration-500"
                style={{ width: `${((3 - secondsLeft) / 3) * 100}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void handleStartReward()}
              className="w-full py-3.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-md hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-xl">play_circle</span>
              <span>{copy.cta}</span>
            </button>
            <button
              type="button"
              onClick={onComplete}
              className="w-full py-2.5 rounded-full text-on-surface-muted font-label text-xs font-bold hover:text-on-surface cursor-pointer"
            >
              Continue without waiting
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
