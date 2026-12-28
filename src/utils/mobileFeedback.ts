/**
 * Reusable mobile-native ergonomics helpers (Capacitor-ready + Web/PWA fallbacks).
 * Safe to call anywhere — fails gracefully on desktop/unsupported browsers.
 */

interface CapacitorPlugins {
  Haptics?: {
    impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
    notification?: (opts: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
  };
  App?: {
    addListener?: (
      eventName: 'backButton',
      cb: (event: { canGoBack?: boolean }) => void
    ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
    exitApp?: () => Promise<void>;
  };
  Share?: {
    share?: (opts: {
      title?: string;
      text?: string;
      url?: string;
      files?: string[];
      dialogTitle?: string;
    }) => Promise<{ activityType?: string }>;
  };
  Filesystem?: {
    writeFile?: (opts: {
      path: string;
      data: string;
      directory?: string;
      recursive?: boolean;
    }) => Promise<{ uri: string }>;
  };
}

interface MobileWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: CapacitorPlugins;
  };
}

export function isNativeCapacitor(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as MobileWindow).Capacitor?.isNativePlatform?.());
}

const ALLOWED_EXTERNAL_SCHEMES = new Set([
  'https:',
  'http:',
  'upi:',
  'mailto:',
  'tel:',
  'whatsapp:',
]);

export function openExternalUriSafe(url: string): void {
  if (typeof document === 'undefined' || !url) return;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return;
  }
  if (!ALLOWED_EXTERNAL_SCHEMES.has(parsed.protocol)) {
    return;
  }
  const isHttp = parsed.protocol === 'https:' || parsed.protocol === 'http:';
  const anchor = document.createElement('a');
  anchor.href = parsed.href;
  if (isHttp) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function triggerHaptic(style: 'light' | 'medium' | 'success' = 'light'): void {
  if (typeof window === 'undefined') return;
  try {
    const haptics = (window as MobileWindow).Capacitor?.Plugins?.Haptics;
    if (haptics) {
      if (style === 'success' && haptics.notification) {
        void haptics.notification({ type: 'SUCCESS' }).catch(() => {});
        return;
      }
      if (haptics.impact) {
        void haptics.impact({
          style: style === 'medium' ? 'MEDIUM' : 'LIGHT',
        }).catch(() => {});
        return;
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(style === 'success' ? [12, 30, 18] : style === 'medium' ? 16 : 8);
    }
  } catch {
    // Ignore unsupported vibration environments
  }
}

export function registerNativeBackHandler(onBack: () => boolean): () => void {
  if (typeof window === 'undefined') return () => {};
  const appPlugin = (window as MobileWindow).Capacitor?.Plugins?.App;
  if (!appPlugin?.addListener) return () => {};

  let handle: { remove: () => Promise<void> | void } | null = null;
  let cancelled = false;

  try {
    const maybePromise = appPlugin.addListener('backButton', () => {
      const handled = onBack();
      if (!handled && appPlugin.exitApp) {
        void appPlugin.exitApp().catch(() => {});
      }
    });
    if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
      void (maybePromise as Promise<{ remove: () => Promise<void> }>).then((resolved) => {
        if (cancelled) {
          void resolved.remove();
        } else {
          handle = resolved;
        }
      });
    } else {
      handle = maybePromise as { remove: () => void };
    }
  } catch {
    // Ignore when Capacitor App plugin is not installed
  }

  return () => {
    cancelled = true;
    if (handle?.remove) {
      try {
        void handle.remove();
      } catch {
        // Ignore cleanup failure
      }
    }
  };
}

export interface PickedContact {
  name: string;
  tel?: string;
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: string[],
      options?: { multiple?: boolean }
    ) => Promise<{ name?: string[]; tel?: string[] }[]>;
  };
}

export function isContactPickerSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as NavigatorWithContacts).contacts?.select);
}

export async function pickDeviceContacts(): Promise<{
  supported: boolean;
  contacts: PickedContact[];
}> {
  if (typeof navigator === 'undefined') {
    return { supported: false, contacts: [] };
  }
  const contactsApi = (navigator as NavigatorWithContacts).contacts;
  if (!contactsApi?.select) {
    return { supported: false, contacts: [] };
  }
  try {
    const selected = await contactsApi.select(['name', 'tel'], { multiple: true });
    const parsed: PickedContact[] = selected
      .map((entry) => ({
        name: (entry.name?.[0] || '').trim(),
        tel: entry.tel?.[0]?.trim(),
      }))
      .filter((c) => c.name.length > 0);
    return { supported: true, contacts: parsed };
  } catch {
    return { supported: true, contacts: [] };
  }
}
