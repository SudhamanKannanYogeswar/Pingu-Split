/**
 * Google AdMob Configuration — Pingu: Easy Bill & UPI Split
 *
 * Package ID: com.pingusplit.app
 * Configured from Google AdMob Console with policy-safe placement & cooldown rules.
 */
export const ADMOB_CONFIG = {
  appId: import.meta.env.VITE_ADMOB_APP_ID || 'ca-app-pub-7279678697929131~9542340601',
  bannerUnitId:
    import.meta.env.VITE_ADMOB_BANNER_UNIT_ID || 'ca-app-pub-7279678697929131/3990631026',
  interstitialUnitId:
    import.meta.env.VITE_ADMOB_INTERSTITIAL_UNIT_ID || 'ca-app-pub-7279678697929131/5083688017',
  rewardedUnitId:
    import.meta.env.VITE_ADMOB_REWARDED_UNIT_ID || 'ca-app-pub-7279678697929131/6068311676',
  rewardedInterstitialUnitId:
    import.meta.env.VITE_ADMOB_REWARDED_INTERSTITIAL_UNIT_ID ||
    'ca-app-pub-7279678697929131/9921081726',
  policy: {
    // Enforce >= 3 minutes between interstitials & skip initial warmup actions per Google AdMob policy
    interstitialCooldownMs: 180_000,
    minCompletedTasksBeforeInterstitial: 2,
    bannerBottomMarginPx: 78,
  },
} as const;
