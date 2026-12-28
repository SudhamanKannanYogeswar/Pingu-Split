import { useEffect, useState } from 'react';
import {
  isNativeAdMobAvailable,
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
    usesRewardedInterstitial: boolean;
  }
> = {
  ocr: {
    badge: 'Rewarded Video',
    disclosure: 'Watch full ad to unlock • Manual split is always free',
    title: 'Watch a quick ad to scan this receipt free!',
    subtitle:
      'Rewards unlock only after the full sponsor video finishes. This keeps Pingu 100% free with zero paywalls.',
    cta: 'Watch Ad & Scan',
    skipCta: 'Cancel (manual split is free)',
    usesRewardedInterstitial: false,
  },
  export: {
    badge: 'Rewarded Video',
    disclosure: 'Watch full ad to unlock CSV export',
    title: 'Unlock & download your full Trip CSV Report.',
    subtitle:
      'Finish watching a brief sponsor video to download your full itemized CSV breakdown.',
    cta: 'Watch Ad & Export',
    skipCta: 'Maybe later',
    usesRewardedInterstitial: true,
  },
  theme: {
    badge: 'Rewarded Video',
    disclosure: 'Watch full ad • Unlocks theme permanently on device',
    title: 'Unlock Custom WhatsApp Card Themes.',
    subtitle:
      'Finish watching a brief sponsor video to unlock Goa Beach Mode & Playful Nudge cards forever.',
    cta: 'Watch Ad & Unlock',
    skipCta: 'Maybe later',
    usesRewardedInterstitial: false,
  },
  dashboard: {
    badge: 'Rewarded Video',
    disclosure: 'Watch full ad • Unlocks full charts for 30 min',
    title: 'Watch a quick ad to unlock Spend Dashboards!',
    subtitle:
      'Finish the full sponsor video to explore category mixes, who paid vs. fair share bars, and spend timelines.',
    cta: 'Watch Ad & Open Dashboard',
    skipCta: 'Maybe later',
    usesRewardedInterstitial: false,
  },
};

const PREVIEW_DURATION_SEC = 5;

export function RewardedAdModal({
  kind,
  rewardLabel,
  onComplete,
  onClose,
}: RewardedAdModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(PREVIEW_DURATION_SEC);
  const [playing, setPlaying] = useState(false);
  const [loadingAd, setLoadingAd] = useState(false);
  const [adNotice, setAdNotice] = useState<string | null>(null);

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
    setAdNotice(null);
    if (isNativeAdMobAvailable()) {
      setLoadingAd(true);
      const result = copy.usesRewardedInterstitial
        ? await showNativeRewardedInterstitial()
        : await showNativeRewardedAd();
      setLoadingAd(false);

      if (result === 'rewarded') {
        onComplete();
        return;
      }
      if (result === 'dismissed') {
        onClose();
        return;
      }
      setAdNotice('Ad is not available right now. Please check your internet and try again in a moment.');
      return;
    }

    setSecondsLeft(PREVIEW_DURATION_SEC);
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
              Watch full video to unlock ({secondsLeft}s left)...
            </span>
            <div className="w-full h-2.5 rounded-full bg-outline overflow-hidden">
              <div
                className="h-full bg-electric-lime transition-all duration-500"
                style={{
                  width: `${((PREVIEW_DURATION_SEC - secondsLeft) / PREVIEW_DURATION_SEC) * 100}%`,
                }}
              />
            </div>
            <p className="font-body text-[11px] text-on-surface-muted">
              Closing early cancels this reward.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-1 font-label text-xs font-bold text-on-surface-muted hover:text-on-surface cursor-pointer"
            >
              Cancel (no reward)
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {adNotice && (
              <p className="font-body text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-center">
                {adNotice}
              </p>
            )}
            <button
              type="button"
              disabled={loadingAd}
              onClick={() => void handleStartReward()}
              className="w-full py-3.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-md hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-xl">
                {loadingAd ? 'hourglass_top' : 'play_circle'}
              </span>
              <span>{loadingAd ? 'Loading sponsor video…' : copy.cta}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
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
