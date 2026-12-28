import { useEffect, useState } from 'react';
import {
  acquireNativeBanner,
  isNativeAdMobAvailable,
  releaseNativeBanner,
} from '../services/admobService';

interface AdBannerProps {
  className?: string;
  variant?: 'docked' | 'inline';
}

export function AdBanner({ className = '', variant = 'docked' }: AdBannerProps) {
  const [nativeActive, setNativeActive] = useState(false);

  useEffect(() => {
    let mounted = true;
    const available = isNativeAdMobAvailable();
    if (available) {
      void acquireNativeBanner().then((ok) => {
        if (mounted && ok) setNativeActive(true);
      });
    }
    return () => {
      mounted = false;
      if (available) {
        releaseNativeBanner();
      }
    };
  }, []);

  if (variant === 'docked') {
    if (nativeActive) {
      // Reserve clean space flush at the bottom edge for native adaptive AdMob banner
      return (
        <div
          className={`w-full shrink-0 bg-surface border-t border-outline/60 pb-[env(safe-area-inset-bottom)] ${className}`}
          aria-hidden="true"
        >
          <div className="h-[58px] w-full" />
        </div>
      );
    }

    return (
      <div
        className={`w-full shrink-0 bg-surface border-t border-outline/80 px-3 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] ${className}`}
      >
        <aside
          aria-label="Sponsored banner"
          className="h-[46px] max-w-[430px] lg:max-w-5xl mx-auto rounded-[12px] border border-outline bg-surface-container/60 px-3 flex items-center justify-between gap-2 text-[11px] text-on-surface-muted"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-surface-card border border-outline font-label text-[10px] font-bold text-on-surface">
              Ad
            </span>
            <span className="truncate font-body">
              Sponsored • Keeps Pingu 100% free
            </span>
          </div>
          <span className="font-label font-bold text-on-surface-container shrink-0">
            Zero Paywalls
          </span>
        </aside>
      </div>
    );
  }

  if (nativeActive) {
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
        <span className="truncate font-body">
          Sponsored • Keeps Pingu 100% free
        </span>
      </div>
      <span className="font-label font-bold text-on-surface-container shrink-0">
        Zero Paywalls
      </span>
    </aside>
  );
}
