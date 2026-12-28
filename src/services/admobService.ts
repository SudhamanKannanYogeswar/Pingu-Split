import { ADMOB_CONFIG } from '../config/admobConfig';

interface CapacitorAdMobPlugin {
  initialize: (options?: {
    requestTrackingAuthorization?: boolean;
    initializeForTesting?: boolean;
  }) => Promise<void>;
  showBanner: (options: {
    adId: string;
    adSize?: string;
    position?: string;
    margin?: number;
    isTesting?: boolean;
  }) => Promise<void>;
  hideBanner: () => Promise<void>;
  removeBanner: () => Promise<void>;
  prepareInterstitial?: (options: { adId: string; isTesting?: boolean }) => Promise<void>;
  showInterstitial?: () => Promise<void>;
  prepareRewardVideoAd: (options: { adId: string; isTesting?: boolean }) => Promise<void>;
  showRewardVideoAd: () => Promise<{ type?: string; amount?: number }>;
  prepareRewardInterstitialAd?: (options: { adId: string; isTesting?: boolean }) => Promise<void>;
  showRewardInterstitialAd?: () => Promise<{ type?: string; amount?: number }>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      AdMob?: CapacitorAdMobPlugin;
    };
  };
}

let initialized = false;
let lastInterstitialShownAt = 0;
let completedNaturalTasks = 0;
let adInFlight = false;
let activeBannerCount = 0;
let bannerVisible = false;
let bannerHideTimer: number | null = null;

function getAdMobPlugin(): CapacitorAdMobPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.AdMob || null;
}

export function isNativeAdMobAvailable(): boolean {
  return Boolean(getAdMobPlugin());
}

function isAdMobTestingMode(): boolean {
  return Boolean(import.meta.env.DEV || import.meta.env.VITE_ADMOB_TESTING === 'true');
}

export async function initializeAdMob(): Promise<void> {
  const plugin = getAdMobPlugin();
  if (!plugin || initialized) return;
  try {
    await plugin.initialize({
      requestTrackingAuthorization: true,
      initializeForTesting: isAdMobTestingMode(),
    });
    initialized = true;
  } catch {
    // Graceful fallback if AdMob plugin isn't attached yet
  }
}

export async function acquireNativeBanner(): Promise<boolean> {
  activeBannerCount += 1;
  if (bannerHideTimer !== null) {
    window.clearTimeout(bannerHideTimer);
    bannerHideTimer = null;
  }
  const plugin = getAdMobPlugin();
  if (!plugin || !ADMOB_CONFIG.bannerUnitId) return false;
  if (bannerVisible) return true;
  try {
    await initializeAdMob();
    await plugin.showBanner({
      adId: ADMOB_CONFIG.bannerUnitId,
      adSize: 'ADAPTIVE_BANNER',
      position: 'BOTTOM_CENTER',
      margin: ADMOB_CONFIG.policy.bannerBottomMarginPx,
      isTesting: isAdMobTestingMode(),
    });
    bannerVisible = true;
    return true;
  } catch {
    return false;
  }
}

export function releaseNativeBanner(): void {
  activeBannerCount = Math.max(0, activeBannerCount - 1);
  if (activeBannerCount > 0) return;
  if (bannerHideTimer !== null) {
    window.clearTimeout(bannerHideTimer);
  }
  // Short grace window prevents banner teardown/reload flicker when swapping screens.
  bannerHideTimer = window.setTimeout(() => {
    bannerHideTimer = null;
    if (activeBannerCount > 0) return;
    void hideNativeBanner();
  }, 150);
}

export async function showNativeBanner(): Promise<boolean> {
  return acquireNativeBanner();
}

export async function hideNativeBanner(): Promise<void> {
  const plugin = getAdMobPlugin();
  if (!plugin) return;
  bannerVisible = false;
  try {
    await plugin.removeBanner();
  } catch {
    try {
      await plugin.hideBanner();
    } catch {
      // Ignore cleanup failures
    }
  }
}

/**
 * Policy-safe Interstitial Ad trigger (`ca-app-pub-7279678697929131/5083688017`).
 * Strictly follows Google AdMob Interstitial rules:
 * - Never triggered on app launch, app exit, or mid-action typing.
 * - Requires >= 2 completed task transitions in the session before eligibility.
 * - Enforces a minimum 3-minute cooldown between displays.
 */
export async function maybeShowPolicySafeInterstitial(
  _breakpointReason: 'settlement_exit' | 'auto_settle_done' | 'trip_created'
): Promise<'shown' | 'skipped'> {
  completedNaturalTasks += 1;

  if (completedNaturalTasks < ADMOB_CONFIG.policy.minCompletedTasksBeforeInterstitial) {
    return 'skipped';
  }

  const now = Date.now();
  if (now - lastInterstitialShownAt < ADMOB_CONFIG.policy.interstitialCooldownMs) {
    return 'skipped';
  }

  const plugin = getAdMobPlugin();
  if (!plugin || !ADMOB_CONFIG.interstitialUnitId || !plugin.prepareInterstitial || !plugin.showInterstitial) {
    return 'skipped';
  }

  if (adInFlight) return 'skipped';
  adInFlight = true;

  try {
    await initializeAdMob();
    await plugin.prepareInterstitial({
      adId: ADMOB_CONFIG.interstitialUnitId,
      isTesting: isAdMobTestingMode(),
    });
    await plugin.showInterstitial();
    lastInterstitialShownAt = Date.now();
    return 'shown';
  } catch {
    return 'skipped';
  } finally {
    adInFlight = false;
  }
}

/**
 * Opt-in Rewarded Ad (`ca-app-pub-7279678697929131/6068311676`).
 * Used strictly when user explicitly selects to watch for a reward (e.g. OCR scan / custom card themes).
 */
export async function showNativeRewardedAd(): Promise<'rewarded' | 'unavailable'> {
  const plugin = getAdMobPlugin();
  if (!plugin || !ADMOB_CONFIG.rewardedUnitId || adInFlight) {
    return 'unavailable';
  }
  adInFlight = true;
  try {
    await initializeAdMob();
    await plugin.prepareRewardVideoAd({
      adId: ADMOB_CONFIG.rewardedUnitId,
      isTesting: isAdMobTestingMode(),
    });
    await plugin.showRewardVideoAd();
    return 'rewarded';
  } catch {
    return 'unavailable';
  } finally {
    adInFlight = false;
  }
}

/**
 * Policy-compliant Rewarded Interstitial Ad (`ca-app-pub-7279678697929131/9921081726`).
 * Must ONLY be called after showing the user an explicit introductory opt-out dialog
 * disclosing the reward and giving a clear skip option.
 */
export async function showNativeRewardedInterstitial(): Promise<'rewarded' | 'unavailable'> {
  const plugin = getAdMobPlugin();
  if (!plugin || !ADMOB_CONFIG.rewardedInterstitialUnitId || adInFlight) {
    return 'unavailable';
  }
  adInFlight = true;
  try {
    await initializeAdMob();
    if (plugin.prepareRewardInterstitialAd && plugin.showRewardInterstitialAd) {
      await plugin.prepareRewardInterstitialAd({
        adId: ADMOB_CONFIG.rewardedInterstitialUnitId,
        isTesting: isAdMobTestingMode(),
      });
      await plugin.showRewardInterstitialAd();
      return 'rewarded';
    }
    // Fallback if Capacitor wrapper exposes Rewarded Interstitial via prepareRewardVideoAd
    await plugin.prepareRewardVideoAd({
      adId: ADMOB_CONFIG.rewardedInterstitialUnitId,
      isTesting: isAdMobTestingMode(),
    });
    await plugin.showRewardVideoAd();
    return 'rewarded';
  } catch {
    return 'unavailable';
  } finally {
    adInFlight = false;
  }
}
