/**
 * Native app push notification bridge (Capacitor PushNotifications / FCM).
 * - Zero hard web dependency so web/PWA and Cloudflare builds work cleanly.
 * - Activates automatically on Android/iOS once `@capacitor/push-notifications`
 *   and `google-services.json` are added to the native wrapper.
 * - No web/browser push notifications are requested here by design.
 */

export interface PushNotificationPayload {
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

interface PushPluginListenerHandle {
  remove: () => Promise<void> | void;
}

interface CapacitorPushNotificationsPlugin {
  checkPermissions: () => Promise<{ receive: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' }>;
  requestPermissions: () => Promise<{ receive: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' }>;
  register: () => Promise<void>;
  unregister?: () => Promise<void>;
  createChannel?: (options: {
    id: string;
    name: string;
    description?: string;
    importance: number;
    visibility?: number;
  }) => Promise<void>;
  addListener: (
    eventName:
      | 'registration'
      | 'registrationError'
      | 'pushNotificationReceived'
      | 'pushNotificationActionPerformed',
    callback: (payload: unknown) => void
  ) => Promise<PushPluginListenerHandle> | PushPluginListenerHandle;
}

interface NativePushWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      PushNotifications?: CapacitorPushNotificationsPlugin;
    };
  };
}

const PUSH_TOKEN_STORAGE_KEY = 'pingu_fcm_token_v1';
const ANDROID_TRIP_CHANNEL_ID = 'pingu_trip_updates';

function getPushPlugin(): CapacitorPushNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as NativePushWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.PushNotifications || null;
}

export function isNativePushAvailable(): boolean {
  return Boolean(getPushPlugin());
}

export function getNativePlatformName(): 'android' | 'ios' | 'web' {
  if (typeof window === 'undefined') return 'web';
  const raw = (window as NativePushWindow).Capacitor?.getPlatform?.();
  if (raw === 'android' || raw === 'ios') return raw;
  return 'web';
}

export function getStoredPushToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function parseTripIdFromNotificationData(
  data?: Record<string, unknown>
): string | null {
  if (!data) return null;
  const candidate = data.tripId ?? data.groupId;
  if (typeof candidate !== 'string') return null;
  const clean = candidate.trim();
  return /^[a-zA-Z0-9_-]{6,64}$/.test(clean) ? clean : null;
}

export function getSafeDeviceIdFromToken(token: string): string {
  // Produces a deterministic Firestore-safe document ID without exposing the full raw token in paths
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = (hash >>> 0).toString(36);
  return `dev-${unsigned}-${token.length}`;
}

export interface PushRegistrationCallbacks {
  onToken?: (token: string, platform: 'android' | 'ios') => void;
  onNotificationReceived?: (notification: PushNotificationPayload) => void;
  onNotificationOpened?: (tripId: string | null, notification: PushNotificationPayload) => void;
  onError?: (reason: string) => void;
}

export type PushRegistrationStatus =
  | 'registered'
  | 'denied'
  | 'unavailable'
  | 'error';

export async function registerNativePushNotifications(
  callbacks: PushRegistrationCallbacks = {}
): Promise<{ status: PushRegistrationStatus; cleanup: () => void }> {
  const plugin = getPushPlugin();
  if (!plugin) {
    return { status: 'unavailable', cleanup: () => {} };
  }

  const handles: PushPluginListenerHandle[] = [];
  let cancelled = false;

  const cleanup = () => {
    cancelled = true;
    while (handles.length > 0) {
      const h = handles.pop();
      try {
        void h?.remove?.();
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  try {
    let perm = await plugin.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await plugin.requestPermissions();
    }
    if (perm.receive !== 'granted') {
      callbacks.onError?.('Notifications permission was declined on this device.');
      return { status: 'denied', cleanup };
    }

    if (plugin.createChannel && getNativePlatformName() === 'android') {
      try {
        await plugin.createChannel({
          id: ANDROID_TRIP_CHANNEL_ID,
          name: 'Trip & Split Updates',
          description: 'Alerts when friends add expenses or mark payments in your groups.',
          importance: 4,
          visibility: 1,
        });
      } catch {
        // Channel may already exist
      }
    }

    const bind = async (
      eventName:
        | 'registration'
        | 'registrationError'
        | 'pushNotificationReceived'
        | 'pushNotificationActionPerformed',
      cb: (payload: unknown) => void
    ) => {
      const res = await plugin.addListener(eventName, cb);
      if (cancelled) {
        try {
          void res?.remove?.();
        } catch {
          // Ignore
        }
      } else if (res) {
        handles.push(res);
      }
    };

    await bind('registration', (raw) => {
      const value = (raw as { value?: string } | null)?.value;
      if (typeof value === 'string' && value.length >= 16) {
        try {
          window.localStorage.setItem(PUSH_TOKEN_STORAGE_KEY, value);
        } catch {
          // Ignore storage restrictions
        }
        const platform = getNativePlatformName();
        callbacks.onToken?.(value, platform === 'ios' ? 'ios' : 'android');
      }
    });

    await bind('registrationError', () => {
      callbacks.onError?.('Could not register device for push alerts.');
    });

    await bind('pushNotificationReceived', (raw) => {
      const notif = (raw || {}) as PushNotificationPayload;
      callbacks.onNotificationReceived?.(notif);
    });

    await bind('pushNotificationActionPerformed', (raw) => {
      const action = (raw || {}) as { notification?: PushNotificationPayload };
      const notif = action.notification || {};
      const tripId = parseTripIdFromNotificationData(notif.data);
      callbacks.onNotificationOpened?.(tripId, notif);
    });

    await plugin.register();
    return { status: 'registered', cleanup };
  } catch {
    callbacks.onError?.('Push notification setup failed on this device.');
    return { status: 'error', cleanup };
  }
}

export async function unregisterNativePushNotifications(): Promise<void> {
  const plugin = getPushPlugin();
  try {
    if (plugin?.unregister) {
      await plugin.unregister();
    }
  } catch {
    // Ignore unregister errors
  }
  try {
    window.localStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
