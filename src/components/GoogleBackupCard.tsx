import { useState } from 'react';
import { AuthCredential } from 'firebase/auth';
import { PINGU_IMAGES } from '../data/seedData';
import {
  linkOrSignInWithGoogle,
  signOutPinguAuth,
  switchToExistingGoogleAccount,
} from '../services/firebaseAuth';
import { AuthUserSummary } from '../types/pingu';

interface GoogleBackupCardProps {
  authUser: AuthUserSummary;
  onSyncNow: (uid: string) => Promise<number>;
  onNotify: (msg: string) => void;
  variant?: 'settings' | 'nudge';
  onDismissNudge?: () => void;
}

export function GoogleBackupCard({
  authUser,
  onSyncNow,
  onNotify,
  variant = 'settings',
  onDismissNudge,
}: GoogleBackupCardProps) {
  const [busy, setBusy] = useState(false);
  const [conflictState, setConflictState] = useState<{
    email: string | null;
    pendingCredential: AuthCredential | null;
  } | null>(null);
  const [inlineError, setInlineError] = useState('');

  const handleGoogleTap = async () => {
    setBusy(true);
    setInlineError('');
    try {
      const result = await linkOrSignInWithGoogle();
      if (result.status === 'linked') {
        onNotify('Anonymous trips linked & backed up to Google!');
        if (result.user.uid) {
          void onSyncNow(result.user.uid);
        }
      } else if (result.status === 'signed-in') {
        const count = result.user.uid ? await onSyncNow(result.user.uid) : 0;
        onNotify(
          count > 0
            ? `Signed in! Restored ${count} cloud trip${count === 1 ? '' : 's'}.`
            : 'Signed in with Google for trip backup!'
        );
      } else if (result.status === 'credential-in-use') {
        setConflictState({
          email: result.email,
          pendingCredential: result.pendingCredential,
        });
      } else if (result.status === 'redirecting') {
        onNotify('Redirecting to Google Sign-In...');
      } else if (result.status === 'error') {
        setInlineError(result.message);
        onNotify('Google Sign-In did not complete.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchExisting = async () => {
    setBusy(true);
    setInlineError('');
    try {
      const res = await switchToExistingGoogleAccount(conflictState?.pendingCredential);
      setConflictState(null);
      if (res.status === 'signed-in') {
        const count = res.user.uid ? await onSyncNow(res.user.uid) : 0;
        onNotify(
          count > 0
            ? `Switched account & synced ${count} trip${count === 1 ? '' : 's'}!`
            : 'Signed into your existing Google backup!'
        );
      } else if (res.status === 'error') {
        setInlineError(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleManualSync = async () => {
    if (!authUser.uid) return;
    setBusy(true);
    try {
      const count = await onSyncNow(authUser.uid);
      onNotify(
        count > 0
          ? `Synced ${count} cloud trip${count === 1 ? '' : 's'}!`
          : 'Cloud backup is up to date.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOutPinguAuth();
      onNotify('Signed out — local offline mode stays active.');
    } finally {
      setBusy(false);
    }
  };

  if (variant === 'nudge') {
    if (authUser.isGoogleLinked) return null;

    return (
      <aside
        aria-label="Backup trips with Google"
        className="bg-charcoal text-on-charcoal rounded-[20px] p-3 border border-electric-lime/35 shadow-sm flex flex-col gap-2 shrink-0"
      >
        <div className="flex items-center gap-2.5">
          <img
            src={PINGU_IMAGES.cheer}
            alt="Pingu mascot"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-full object-cover border border-electric-lime/50 shrink-0"
          />
          <div className="flex-1 min-w-0">
            <span className="font-label text-[10px] font-bold text-electric-lime uppercase tracking-wider block">
              Local Only • Not Backed Up
            </span>
            <p className="font-body text-xs text-on-charcoal leading-snug">
              Sign in with Google to back up your trips &amp; never lose them.
            </p>
          </div>
          {onDismissNudge && (
            <button
              type="button"
              onClick={onDismissNudge}
              aria-label="Dismiss backup suggestion"
              className="w-7 h-7 rounded-full bg-surface-container/15 text-outline hover:text-on-charcoal flex items-center justify-center shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          )}
        </div>

        {conflictState ? (
          <div className="p-2.5 rounded-xl bg-surface-container/15 flex flex-col gap-1.5">
            <p className="font-body text-[11px] text-on-charcoal">
              {conflictState.email || 'This Google account'} already has a Pingu backup.
              Switch to it and sync your saved trips?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSwitchExisting()}
                className="flex-1 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Switching...' : 'Sign In & Sync'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConflictState(null)}
                className="px-3 py-1.5 rounded-full bg-surface-container/20 text-on-charcoal font-label text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleTap()}
              className="flex-1 py-1.5 px-3 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Connecting...' : 'Sign in with Google'}
            </button>
            {onDismissNudge && (
              <button
                type="button"
                onClick={onDismissNudge}
                className="px-3 py-1.5 rounded-full bg-surface-container/15 text-outline font-label text-xs font-bold hover:text-on-charcoal cursor-pointer"
              >
                Later
              </button>
            )}
          </div>
        )}

        {inlineError && (
          <p className="font-body text-[11px] text-warning-soft">{inlineError}</p>
        )}
      </aside>
    );
  }

  return (
    <section
      aria-label="Backup and sync with Google"
      className="bg-charcoal text-on-charcoal rounded-[22px] p-4 border border-outline/20 shadow-sm flex flex-col gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-title text-sm font-bold text-on-charcoal">
          Backup &amp; Sync with Google
        </h2>
        {authUser.isGoogleLinked ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-[11px] font-bold shrink-0">
            <span className="material-symbols-outlined text-xs">verified</span>
            <span>Backed Up</span>
          </span>
        ) : (
          <span className="px-2.5 py-0.5 rounded-full bg-warning-soft text-on-warning-soft font-label text-[10px] font-bold shrink-0">
            Local Only • Not Backed Up
          </span>
        )}
      </div>

      {authUser.isGoogleLinked ? (
        <>
          <p className="font-body text-xs text-outline leading-relaxed">
            Signed in as{' '}
            <strong className="text-on-charcoal">
              {authUser.email || authUser.displayName || 'Google User'}
            </strong>
            . Live trips stay backed up across devices.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleManualSync()}
              className="py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Syncing...' : 'Sync Cloud Trips'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSignOut()}
              className="py-2 rounded-full bg-surface-container/15 text-on-charcoal font-label text-xs font-bold hover:bg-surface-container/25 cursor-pointer disabled:opacity-60"
            >
              Sign Out
            </button>
          </div>
        </>
      ) : conflictState ? (
        <div className="p-3 rounded-2xl bg-surface-container/15 flex flex-col gap-2">
          <p className="font-body text-xs text-on-charcoal leading-snug">
            <strong>{conflictState.email || 'This Google account'}</strong> is already linked
            to saved Pingu trips. Sign into that account to sync them here?
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSwitchExisting()}
              className="py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Signing in...' : 'Sign In & Sync'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConflictState(null)}
              className="py-2 rounded-full bg-surface-container/20 text-on-charcoal font-label text-xs font-bold cursor-pointer"
            >
              Keep Local
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="font-body text-xs text-outline leading-relaxed">
            {authUser.isAnonymous
              ? 'Live link active anonymously. Upgrade with Google so your trips never get lost.'
              : 'Sign in with Google to back up your trips & never lose them.'}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleTap()}
            className="w-full py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              cloud_done
            </span>
            <span>{busy ? 'Connecting Google...' : 'Continue with Google'}</span>
          </button>
        </>
      )}

      {inlineError && (
        <p className="font-body text-[11px] text-warning-soft">{inlineError}</p>
      )}
    </section>
  );
}
