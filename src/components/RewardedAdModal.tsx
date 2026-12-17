import { useEffect, useState } from 'react';
import {
  showNativeRewardedAd,
  showNativeRewardedInterstitial,
} from '../services/admobService';
import { PinguMascot } from './PinguMascot';

export type RewardedActionKind = 'ocr' | 'export' | 'theme' | 'dashboard';

interface RewardedAdModalProps {
  kind: RewardedActionKind;
  rewardLabel?: string;
  onComplete: () => void;
  onClose: () => void;
}

const COPY_BY_KIND: Record<
  RewardedActionKind,
  {
    badge: string;
    disclosure: string;
    title: string;
    subtitle: string;
    cta: string;
    skipCta: string;
    skipCloses?: boolean;
    usesRewardedInterstitial: boolean;
  }
> = {
  ocr: {
    badge: 'AdMob Rewarded',
    disclosure: 'Opt-in rewarded video • Never blocks manual splitting',
    title: 'Watch a quick ad so Pingu can scan receipts free!',
    subtitle:
      'Ad-supported rewards keep Pingu 100% free with unlimited splits and zero paywalls.',
    cta: 'Watch Ad & Scan',
    skipCta: 'Continue without waiting',
    usesRewardedInterstitial: false,
  },
  export: {
    badge: 'Rewarded Interstitial',
    disclosure: 'Optional sponsored intro • Skip anytime to export free',
    title: 'Unlock & download your full Trip CSV Report.',
    subtitle:
      'Watch a brief sponsor message for your full itemized CSV breakdown, or skip anytime.',
    cta: 'Watch Ad & Export',
    skipCta: 'No thanks — skip & export',
    usesRewardedInterstitial: true,
  },
  theme: {
    badge: 'AdMob Rewarded',
    disclosure: 'Opt-in reward • Unlocks themes permanently on device',
    title: 'Unlock Custom WhatsApp Card Themes.',
    subtitle:
      'Unlock Goa Beach Mode & Playful Nudge Mode cards forever on this device.',
    cta: 'Watch Ad & Unlock',
    skipCta: 'Continue without waiting',
    usesRewardedInterstitial: false,
  },
  dashboard: {
    badge: 'AdMob Rewarded',
    disclosure: 'Opt-in ad • Unlocks full charts & expense breakdown for 30 min',
    title: 'Watch a quick ad to unlock Spend Dashboards!',
    subtitle:
      'Explore category mixes, who paid vs. fair share bars, spend timelines, and interactive expense donuts — free for this session.',
    cta: 'Watch Ad & Open Dashboard',
    skipCta: 'Maybe later',
    skipCloses: true,
    usesRewardedInterstitial: false,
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

  const copy = COPY_BY_KIND[kind];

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
    const result = copy.usesRewardedInterstitial
      ? await showNativeRewardedInterstitial()
      : await showNativeRewardedAd();
    if (result === 'rewarded') {
      onComplete();
      return;
    }
    setPlaying(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewarded-ad-title"
    >
      <div className="w-full max-w-[410px] bg-surface-card rounded-t-[24px] sm:rounded-[24px] border border-outline p-6 shadow-xl flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold">
            {copy.badge}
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
          <PinguMascot
            mood={
              kind === 'ocr'
                ? 'scan'
                : kind === 'theme'
                ? 'squadMvp'
                : kind === 'dashboard'
                ? 'goa'
                : 'cheer'
            }
            sizeClass="w-16 h-16"
            roundedClass="rounded-2xl"
            className="border border-electric-lime/30"
            bubblePlacement="bottom-start"
            fallbackIcon="celebration"
          />
          <div className="flex flex-col gap-1 min-w-0">
            <span className="font-label text-[10px] font-bold text-electric-lime uppercase tracking-wider">
              {copy.disclosure}
            </span>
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
            <button
              type="button"
              onClick={onComplete}
              className="mt-1 font-label text-xs font-bold text-on-surface-muted hover:text-on-surface cursor-pointer"
            >
              No thanks — continue
            </button>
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
              onClick={copy.skipCloses ? onClose : onComplete}
              className="w-full py-2.5 rounded-full text-on-surface-muted font-label text-xs font-bold hover:text-on-surface cursor-pointer"
            >
              {copy.skipCta}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
