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
  prepareRewardVideoAd: (options: { adId: string; isTesting?: boolean }) => Promise<void>;
  showRewardVideoAd: () => Promise<{ type?: string; amount?: number }>;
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

function getAdMobPlugin(): CapacitorAdMobPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.AdMob || null;
}

export function isNativeAdMobAvailable(): boolean {
  return Boolean(getAdMobPlugin());
}

export async function initializeAdMob(): Promise<void> {
  const plugin = getAdMobPlugin();
  if (!plugin || initialized) return;
  try {
    await plugin.initialize({ initializeForTesting: false });
    initialized = true;
  } catch {
    // Graceful fallback if AdMob plugin isn't attached yet
  }
}

export async function showNativeBanner(): Promise<boolean> {
  const plugin = getAdMobPlugin();
  if (!plugin) return false;
  try {
    await initializeAdMob();
    await plugin.showBanner({
      adId: ADMOB_CONFIG.bannerUnitId,
      adSize: 'ADAPTIVE_BANNER',
      position: 'BOTTOM_CENTER',
      margin: 78,
      isTesting: false,
    });
    return true;
  } catch {
    return false;
  }
}

export async function hideNativeBanner(): Promise<void> {
  const plugin = getAdMobPlugin();
  if (!plugin) return;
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

export async function showNativeRewardedAd(): Promise<'rewarded' | 'unavailable'> {
  const plugin = getAdMobPlugin();
  if (!plugin || !ADMOB_CONFIG.rewardedUnitId) {
    return 'unavailable';
  }
  try {
    await initializeAdMob();
    await plugin.prepareRewardVideoAd({
      adId: ADMOB_CONFIG.rewardedUnitId,
      isTesting: false,
    });
    await plugin.showRewardVideoAd();
    return 'rewarded';
  } catch {
    return 'unavailable';
  }
}
