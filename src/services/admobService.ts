import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import {
  AdMob,
  BannerAdPosition,
  BannerAdSize,
  RewardAdPluginEvents,
  RewardInterstitialAdPluginEvents,
} from '@capacitor-community/admob';
import { ADMOB_CONFIG } from '../config/admobConfig';

let initialized = false;
let initializingPromise: Promise<void> | null = null;
let lastInterstitialShownAt = 0;
let completedNaturalTasks = 0;
let adInFlight = false;
let activeBannerCount = 0;
let bannerVisible = false;
let bannerHideTimer: number | null = null;

export function isNativeAdMobAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Capacitor.isNativePlatform();
}

function isAdMobTestingMode(): boolean {
  return Boolean(import.meta.env.DEV || import.meta.env.VITE_ADMOB_TESTING === 'true');
}

export async function initializeAdMob(): Promise<void> {
  if (!isNativeAdMobAvailable() || initialized) return;
  if (initializingPromise) {
    await initializingPromise;
    return;
  }

  initializingPromise = (async () => {
    try {
      await AdMob.initialize({
        initializeForTesting: isAdMobTestingMode(),
      });
      // No-op on Android; prompts App Tracking Transparency on iOS 14+
      try {
        await AdMob.requestTrackingAuthorization();
      } catch {
        // Ignore if tracking prompt cannot be presented right now
      }
      initialized = true;
    } catch {
      // Graceful fallback if SDK init fails (e.g. offline first launch)
    } finally {
      initializingPromise = null;
    }
  })();

  await initializingPromise;
}

export async function acquireNativeBanner(): Promise<boolean> {
  activeBannerCount += 1;
  if (bannerHideTimer !== null) {
    window.clearTimeout(bannerHideTimer);
    bannerHideTimer = null;
  }
  if (!isNativeAdMobAvailable() || !ADMOB_CONFIG.bannerUnitId) return false;
  if (bannerVisible) return true;
  try {
    await initializeAdMob();
    if (!initialized) return false;
    await AdMob.showBanner({
      adId: ADMOB_CONFIG.bannerUnitId,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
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
  if (!isNativeAdMobAvailable()) return;
  bannerVisible = false;
  try {
    await AdMob.removeBanner();
  } catch {
    try {
      await AdMob.hideBanner();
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

  if (!isNativeAdMobAvailable() || !ADMOB_CONFIG.interstitialUnitId) {
    return 'skipped';
  }

  if (adInFlight) return 'skipped';
  adInFlight = true;

  try {
    await initializeAdMob();
    if (!initialized) return 'skipped';
    await AdMob.prepareInterstitial({
      adId: ADMOB_CONFIG.interstitialUnitId,
      isTesting: isAdMobTestingMode(),
      immersiveMode: true,
    });
    await AdMob.showInterstitial({ adId: ADMOB_CONFIG.interstitialUnitId });
    lastInterstitialShownAt = Date.now();
    return 'shown';
  } catch {
    return 'skipped';
  } finally {
    adInFlight = false;
  }
}

export type NativeRewardOutcome = 'rewarded' | 'dismissed' | 'unavailable';

/**
 * Opt-in Rewarded Ad (`ca-app-pub-7279678697929131/6068311676`).
 * Listens for explicit Rewarded + Dismissed events so closing early never grants a free reward.
 */
export async function showNativeRewardedAd(): Promise<NativeRewardOutcome> {
  if (!isNativeAdMobAvailable() || !ADMOB_CONFIG.rewardedUnitId || adInFlight) {
    return 'unavailable';
  }
  adInFlight = true;
  const handles: PluginListenerHandle[] = [];
  try {
    await initializeAdMob();
    if (!initialized) return 'unavailable';

    let earned = false;
    let settled = false;
    let resolveOutcome: (value: NativeRewardOutcome) => void = () => {};
    const outcomePromise = new Promise<NativeRewardOutcome>((resolve) => {
      resolveOutcome = resolve;
    });
    const finish = (value: NativeRewardOutcome) => {
      if (settled) return;
      settled = true;
      resolveOutcome(value);
    };

    handles.push(
      await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        earned = true;
      }),
      await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
        finish(earned ? 'rewarded' : 'dismissed');
      }),
      await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => {
        finish('unavailable');
      })
    );

    await AdMob.prepareRewardVideoAd({
      adId: ADMOB_CONFIG.rewardedUnitId,
      isTesting: isAdMobTestingMode(),
      immersiveMode: true,
    });

    const rewardItem = await AdMob.showRewardVideoAd({
      adId: ADMOB_CONFIG.rewardedUnitId,
    });
    if (rewardItem && Number(rewardItem.amount ?? 0) > 0) {
      earned = true;
    }

    // Fallback in case Dismissed fires slightly after promise resolution
    const fallbackTimer = window.setTimeout(() => {
      finish(earned ? 'rewarded' : 'dismissed');
    }, 1500);
    const outcome = await outcomePromise;
    window.clearTimeout(fallbackTimer);
    return outcome;
  } catch {
    return 'unavailable';
  } finally {
    await Promise.allSettled(handles.map((h) => h.remove()));
    adInFlight = false;
  }
}

/**
 * Policy-compliant Rewarded Interstitial Ad (`ca-app-pub-7279678697929131/9921081726`).
 * Must ONLY be called after showing the user an explicit introductory opt-out dialog
 * disclosing the reward and giving a clear skip option.
 */
export async function showNativeRewardedInterstitial(): Promise<NativeRewardOutcome> {
  if (!isNativeAdMobAvailable() || !ADMOB_CONFIG.rewardedInterstitialUnitId || adInFlight) {
    return 'unavailable';
  }
  adInFlight = true;
  const handles: PluginListenerHandle[] = [];
  try {
    await initializeAdMob();
    if (!initialized) return 'unavailable';

    let earned = false;
    let settled = false;
    let resolveOutcome: (value: NativeRewardOutcome) => void = () => {};
    const outcomePromise = new Promise<NativeRewardOutcome>((resolve) => {
      resolveOutcome = resolve;
    });
    const finish = (value: NativeRewardOutcome) => {
      if (settled) return;
      settled = true;
      resolveOutcome(value);
    };

    handles.push(
      await AdMob.addListener(RewardInterstitialAdPluginEvents.Rewarded, () => {
        earned = true;
      }),
      await AdMob.addListener(RewardInterstitialAdPluginEvents.Dismissed, () => {
        finish(earned ? 'rewarded' : 'dismissed');
      }),
      await AdMob.addListener(RewardInterstitialAdPluginEvents.FailedToShow, () => {
        finish('unavailable');
      })
    );

    await AdMob.prepareRewardInterstitialAd({
      adId: ADMOB_CONFIG.rewardedInterstitialUnitId,
      isTesting: isAdMobTestingMode(),
      immersiveMode: true,
    });

    const rewardItem = await AdMob.showRewardInterstitialAd({
      adId: ADMOB_CONFIG.rewardedInterstitialUnitId,
    });
    if (rewardItem && Number(rewardItem.amount ?? 0) > 0) {
      earned = true;
    }

    const fallbackTimer = window.setTimeout(() => {
      finish(earned ? 'rewarded' : 'dismissed');
    }, 1500);
    const outcome = await outcomePromise;
    window.clearTimeout(fallbackTimer);
    return outcome;
  } catch {
    return 'unavailable';
  } finally {
    await Promise.allSettled(handles.map((h) => h.remove()));
    adInFlight = false;
  }
}
