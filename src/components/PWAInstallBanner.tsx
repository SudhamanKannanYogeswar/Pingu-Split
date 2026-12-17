import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label font-bold transition-transform active:scale-95 hover:bg-lime-deep cursor-pointer whitespace-nowrap ${
          compact ? 'px-3 py-1.5 text-xs' : 'w-full py-3 text-sm'
        }`}
      >
        <span className="material-symbols-outlined text-base" aria-hidden="true">
          install_mobile
        </span>
        <span>Install Pingu App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-outline bg-surface-card text-on-surface font-label font-bold hover:bg-surface-container cursor-pointer whitespace-nowrap ${
            compact ? 'px-3 py-1.5 text-xs' : 'w-full py-3 text-sm'
          }`}
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            ios_share
          </span>
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 bg-charcoal/50 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-[24px] bg-surface-card border border-outline p-6 shadow-xl flex flex-col gap-3">
              <h3 id="ios-install-title" className="font-headline text-lg font-bold text-on-surface">
                Add Pingu to Home Screen
              </h3>
              <p className="font-body text-sm text-on-surface-muted leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Launch <strong>Pingu</strong> offline anytime with zero login.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-3 rounded-full bg-charcoal text-on-charcoal font-label text-sm font-bold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 right-3 z-40 inline-flex items-center gap-1.5 rounded-full bg-charcoal text-on-charcoal border border-electric-lime/40 px-3 py-1.5 text-xs font-bold shadow-md"
    >
      <span className="material-symbols-outlined text-sm text-electric-lime" aria-hidden="true">
        cloud_off
      </span>
      <span>Offline Mode • Local Sync</span>
    </div>
  );
}
