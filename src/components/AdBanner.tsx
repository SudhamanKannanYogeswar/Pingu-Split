import { useEffect, useState } from 'react';
import { ADMOB_CONFIG } from '../config/admobConfig';
import {
  hideNativeBanner,
  isNativeAdMobAvailable,
  showNativeBanner,
} from '../services/admobService';

interface AdBannerProps {
  className?: string;
}

export function AdBanner({ className = '' }: AdBannerProps) {
  const [nativeActive, setNativeActive] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (isNativeAdMobAvailable()) {
      void showNativeBanner().then((ok) => {
        if (mounted && ok) setNativeActive(true);
      });
    }
    return () => {
      mounted = false;
      void hideNativeBanner();
    };
  }, []);

  if (nativeActive) {
    // Reserve clean 50px space so native Android AdMob banner never overlaps UI controls
    return <div className={`h-[52px] w-full shrink-0 ${className}`} aria-hidden="true" />;
  }

  return (
    <aside
      aria-label="Sponsored banner"
      className={`h-[50px] shrink-0 rounded-[16px] border border-outline bg-surface-container/60 px-3.5 flex items-center justify-between gap-2 text-[11px] text-on-surface-muted ${className}`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="px-1.5 py-0.5 rounded bg-surface-card border border-outline font-label text-[10px] font-bold text-on-surface">
          Ad
        </span>
        <span className="truncate font-body" title={ADMOB_CONFIG.bannerUnitId}>
          Sponsored • Keeps Pingu 100% free
        </span>
      </div>
      <span className="font-label font-bold text-on-surface-container shrink-0">
        Zero Paywalls
      </span>
    </aside>
  );
}
