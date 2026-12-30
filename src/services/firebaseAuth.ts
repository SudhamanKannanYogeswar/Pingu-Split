/**
 * Firebase Authentication Helper — Pingu: Easy Bill & UPI Split
 *
 * Architecture:
 * - Zero-login by default (localStorage/on-device first, no login wall on launch).
 * - Silent Anonymous Auth (`signInAnonymously`) runs automatically when an organizer
 *   enables "Share Live Link" on a trip so `organizerUid` can be verified by Firestore rules.
 * - Optional Google Sign-In upgrades the active anonymous session via `linkWithPopup`
 *   (falling back to `linkWithRedirect` if popup is blocked), keeping all trips & links intact.
 *
 * Firebase Console Setup Checklist (`pingu-split`):
 * 1. Authentication -> Sign-in method: Enable **Anonymous** and **Google** providers.
 * 2. Authentication -> Settings -> Authorized domains: Confirm `pingusplit.untoldopinion.com` is added.
 * 3. Authentication -> Settings -> User actions: Optionally enable auto-delete for anonymous
 *    accounts older than 30 days.
 */
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  AuthCredential,
  deleteUser,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  linkWithPopup,
  linkWithRedirect,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInAnonymously,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { firebaseConfig, isFirebaseConfigured } from '../config/firebaseConfig';
import { AuthUserSummary } from '../types/pingu';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let pendingAnonSignIn: Promise<string | null> | null = null;
let lastAnonAuthError: string | null = null;
let redirectChecked = false;

export function getLastAnonAuthError(): string | null {
  return lastAnonAuthError;
}

export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  if (!app) return null;
  if (!cachedAuth) {
    cachedAuth = getAuth(app);
  }
  return cachedAuth;
}

export function mapFirebaseUser(user: User | null, ready = true): AuthUserSummary {
  if (!user) {
    return {
      ready,
      uid: null,
      isAnonymous: false,
      isGoogleLinked: false,
      displayName: null,
      email: null,
      photoURL: null,
    };
  }

  const googleProvider = user.providerData?.find((p) => p.providerId === 'google.com');
  const isGoogleLinked = !user.isAnonymous || Boolean(googleProvider);

  return {
    ready,
    uid: user.uid,
    isAnonymous: user.isAnonymous,
    isGoogleLinked,
    displayName: user.displayName || googleProvider?.displayName || null,
    email: user.email || googleProvider?.email || null,
    photoURL: user.photoURL || googleProvider?.photoURL || null,
  };
}

/**
 * Silently establishes an Anonymous Firebase session when `auth.currentUser` is null.
 * Never opens popups or login prompts. Fails gracefully if offline or not yet enabled.
 */
export async function ensureAnonymousAuth(): Promise<string | null> {
  const auth = getFirebaseAuth();
  if (!auth) return null;

  try {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
  } catch {
    // Ignore readiness check errors and inspect currentUser directly
  }

  if (auth.currentUser) {
    lastAnonAuthError = null;
    return auth.currentUser.uid;
  }

  if (!pendingAnonSignIn) {
    pendingAnonSignIn = signInAnonymously(auth)
      .then((cred) => {
        lastAnonAuthError = null;
        return cred.user.uid;
      })
      .catch((error: unknown) => {
        const code = getErrorCode(error);
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          lastAnonAuthError = 'Anonymous sign-in is disabled in Firebase Console.';
        } else if (code === 'auth/unauthorized-domain') {
          lastAnonAuthError = 'This domain is not authorized in Firebase Authentication.';
        } else if (code === 'auth/network-request-failed') {
          lastAnonAuthError = 'No internet connection to publish live link.';
        } else {
          lastAnonAuthError = 'Could not authenticate live link right now.';
        }
        if (import.meta.env.DEV) {
          console.warn('Silent anonymous auth unavailable:', code || lastAnonAuthError);
        }
        return null;
      })
      .finally(() => {
        pendingAnonSignIn = null;
      });
  }

  return pendingAnonSignIn;
}

export function subscribeAuthUser(
  callback: (summary: AuthUserSummary) => void
): () => void {
  const auth = getFirebaseAuth();
  if (!auth) {
    callback({
      ready: true,
      uid: null,
      isAnonymous: false,
      isGoogleLinked: false,
      displayName: null,
      email: null,
      photoURL: null,
    });
    return () => {};
  }

  if (!redirectChecked) {
    redirectChecked = true;
    void getRedirectResult(auth).catch((err: unknown) => {
      console.warn('Google redirect sign-in did not complete:', err);
    });
  }

  let resolved = false;
  const readyTimer = window.setTimeout(() => {
    if (!resolved) {
      resolved = true;
      callback(mapFirebaseUser(auth.currentUser, true));
    }
  }, 3000);

  const unsubscribe = onAuthStateChanged(auth, (user) => {
    resolved = true;
    window.clearTimeout(readyTimer);
    callback(mapFirebaseUser(user, true));
  });

  return () => {
    resolved = true;
    window.clearTimeout(readyTimer);
    unsubscribe();
  };
}

export type GoogleAuthActionResult =
  | { status: 'linked' | 'signed-in'; user: AuthUserSummary }
  | {
      status: 'credential-in-use';
      email: string | null;
      pendingCredential: AuthCredential | null;
    }
  | { status: 'redirecting' | 'cancelled' }
  | { status: 'error'; message: string };

function getErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: string }).code || '');
  }
  return '';
}

function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

function formatGoogleAuthError(error: unknown, fallback: string): string {
  const code = getErrorCode(error);
  if (code === 'auth/unauthorized-domain') {
    return 'This app domain is not authorized in Firebase Authentication yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return 'Google Sign-In is disabled in Firebase Console. Enable it under Authentication → Sign-in method.';
  }
  if (code === 'auth/network-request-failed') {
    return 'No internet connection right now. Please check your connection and try again.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many sign-in attempts right now. Please wait a minute and try again.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Browser storage is blocked. Allow cookies/site data to sign in with Google.';
  }
  return error instanceof Error ? error.message : fallback;
}

/**
 * Upgrades the current anonymous UID via `linkWithPopup` so existing live trips keep
 * their `organizerUid`, or signs in directly if not yet authenticated.
 */
export async function linkOrSignInWithGoogle(): Promise<GoogleAuthActionResult> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return { status: 'error', message: 'Firebase is not configured on this build.' };
  }

  try {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
  } catch {
    // Continue
  }

  const provider = createGoogleProvider();
  const currentUser = auth.currentUser;

  if (currentUser && currentUser.isAnonymous) {
    try {
      const cred = await linkWithPopup(currentUser, provider);
      return { status: 'linked', user: mapFirebaseUser(cred.user, true) };
    } catch (error) {
      const code = getErrorCode(error);
      if (code === 'auth/credential-already-in-use') {
        const pendingCredential = GoogleAuthProvider.credentialFromError(
          error as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]
        );
        const email =
          typeof error === 'object' &&
          error !== null &&
          'customData' in error &&
          typeof (error as { customData?: { email?: string } }).customData?.email === 'string'
            ? (error as { customData: { email: string } }).customData.email
            : null;
        return {
          status: 'credential-in-use',
          email,
          pendingCredential,
        };
      }
      if (code === 'auth/popup-blocked') {
        try {
          await linkWithRedirect(currentUser, provider);
          return { status: 'redirecting' };
        } catch (redirectError) {
          return {
            status: 'error',
            message: formatGoogleAuthError(
              redirectError,
              'Popup blocked. Please allow popups to link Google.'
            ),
          };
        }
      }
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        return { status: 'cancelled' };
      }
      return {
        status: 'error',
        message: formatGoogleAuthError(
          error,
          'Could not link Google account right now.'
        ),
      };
    }
  }

  try {
    const cred = await signInWithPopup(auth, provider);
    return { status: 'signed-in', user: mapFirebaseUser(cred.user, true) };
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 'auth/popup-blocked') {
      try {
        await signInWithRedirect(auth, provider);
        return { status: 'redirecting' };
      } catch (redirectError) {
        return {
          status: 'error',
          message: formatGoogleAuthError(
            redirectError,
            'Popup blocked. Please allow popups to sign in with Google.'
          ),
        };
      }
    }
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return { status: 'cancelled' };
    }
    return {
      status: 'error',
      message: formatGoogleAuthError(
        error,
        'Could not sign in with Google right now.'
      ),
    };
  }
}

/**
 * Resolves `auth/credential-already-in-use` when a user explicitly chooses to switch
 * from their anonymous session into their existing Google Pingu backup account.
 */
export async function switchToExistingGoogleAccount(
  pendingCredential?: AuthCredential | null
): Promise<GoogleAuthActionResult> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return { status: 'error', message: 'Firebase is not configured on this build.' };
  }

  try {
    if (pendingCredential) {
      const cred = await signInWithCredential(auth, pendingCredential);
      return { status: 'signed-in', user: mapFirebaseUser(cred.user, true) };
    }
    const cred = await signInWithPopup(auth, createGoogleProvider());
    return { status: 'signed-in', user: mapFirebaseUser(cred.user, true) };
  } catch (error) {
    const code = getErrorCode(error);
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return { status: 'cancelled' };
    }
    return {
      status: 'error',
      message:
        error instanceof Error
          ? error.message
          : 'Failed to switch to existing Google account.',
    };
  }
}

export async function signOutPinguAuth(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth);
}

export async function deleteSignedInFirebaseAccount(): Promise<{
  status: 'deleted' | 'cancelled' | 'error';
  message?: string;
}> {
  const auth = getFirebaseAuth();
  const user = auth?.currentUser;
  if (!auth || !user) {
    return { status: 'deleted' };
  }

  try {
    await deleteUser(user);
    return { status: 'deleted' };
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 'auth/requires-recent-login') {
      try {
        await reauthenticateWithPopup(user, createGoogleProvider());
        await deleteUser(user);
        return { status: 'deleted' };
      } catch (reauthError) {
        const reauthCode = getErrorCode(reauthError);
        if (
          reauthCode === 'auth/popup-closed-by-user' ||
          reauthCode === 'auth/cancelled-popup-request'
        ) {
          return { status: 'cancelled' };
        }
        return {
          status: 'error',
          message:
            reauthError instanceof Error
              ? reauthError.message
              : 'Please sign in again before deleting your cloud account.',
        };
      }
    }
    return {
      status: 'error',
      message:
        error instanceof Error ? error.message : 'Could not delete cloud account.',
    };
  }
}
