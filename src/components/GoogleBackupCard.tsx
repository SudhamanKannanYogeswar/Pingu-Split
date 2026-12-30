import { useState } from 'react';
import { AuthCredential } from 'firebase/auth';
import {
  linkOrSignInWithGoogle,
  signOutPinguAuth,
  switchToExistingGoogleAccount,
} from '../services/firebaseAuth';
import { AuthUserSummary } from '../types/pingu';
import { PinguMascot } from './PinguMascot';

interface GoogleBackupCardProps {
  authUser: AuthUserSummary;
  onSyncNow: (uid: string) => Promise<number>;
  onDeleteCloudAccount?: () => Promise<{
    status: 'deleted' | 'cancelled' | 'error';
    deletedTrips: number;
    message?: string;
  }>;
  onNotify: (msg: string) => void;
  variant?: 'settings' | 'nudge';
  onDismissNudge?: () => void;
  className?: string;
}

export function GoogleBackupCard({
  authUser,
  onSyncNow,
  onDeleteCloudAccount,
  onNotify,
  variant = 'settings',
  onDismissNudge,
  className = '',
}: GoogleBackupCardProps) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [conflictState, setConflictState] = useState<{
    email: string | null;
    pendingCredential: AuthCredential | null;
  } | null>(null);
  const [inlineError, setInlineError] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);

  const accountDisplayName =
    authUser.displayName?.trim() ||
    (authUser.email ? authUser.email.split('@')[0] : '') ||
    'Google User';
  const accountInitial = accountDisplayName.charAt(0).toUpperCase() || 'G';

  const handleGoogleTap = async () => {
    setBusy(true);
    setInlineError('');
    try {
      const result = await linkOrSignInWithGoogle();
      if (result.status === 'linked') {
        onNotify('Trips linked & backed up to Google!');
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

  const handleConfirmDeleteAccount = async () => {
    if (!onDeleteCloudAccount) return;
    setBusy(true);
    setInlineError('');
    try {
      const res = await onDeleteCloudAccount();
      setConfirmDelete(false);
      if (res.status === 'deleted') {
        onNotify(
          res.deletedTrips > 0
            ? `Deleted Google cloud account & ${res.deletedTrips} synced trip${res.deletedTrips === 1 ? '' : 's'}.`
            : 'Deleted Google cloud account. Local data remains on device.'
        );
      } else if (res.status === 'error') {
        setInlineError(res.message || 'Could not delete cloud account right now.');
      }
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
          <PinguMascot
            mood="heart"
            sizeClass="w-10 h-10"
            roundedClass="rounded-full"
            className="border border-electric-lime/50 bg-frost-blue"
            bubblePlacement="bottom-start"
            fallbackIcon="favorite"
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
      aria-label="Social sign-in and Google cloud backup"
      className={`bg-charcoal text-on-charcoal rounded-[22px] p-3.5 border border-outline/20 shadow-sm flex-col gap-2.5 shrink-0 ${className || 'flex'}`}
    >
      <div className="flex items-center gap-3">
        <PinguMascot
          mood={authUser.isGoogleLinked ? 'squadMvp' : 'wave'}
          sizeClass="w-11 h-11"
          roundedClass="rounded-2xl"
          className="border border-electric-lime/60"
          bubbleText={authUser.isGoogleLinked ? 'Synced & safe!' : 'One-tap Google sync!'}
          bubblePlacement="bottom-start"
          fallbackIcon="account_circle"
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-[10px] font-bold text-electric-lime uppercase tracking-wider">
              Social Sign-In • Optional
            </span>
            {authUser.isGoogleLinked ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-[10px] font-bold shrink-0">
                <span className="material-symbols-outlined text-xs" aria-hidden="true">
                  verified
                </span>
                <span>Signed In</span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-warning-soft text-on-warning-soft font-label text-[10px] font-bold shrink-0">
                Guest Mode
              </span>
            )}
          </div>
          <h2 className="font-title text-sm font-bold text-on-charcoal leading-snug">
            {authUser.isGoogleLinked ? 'Google Account Connected' : 'Social Sign-In & Cloud Backup'}
          </h2>
        </div>
      </div>

      {authUser.isGoogleLinked ? (
        <>
          <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-surface-container/10 border border-outline/20">
            {authUser.photoURL && !avatarFailed ? (
              <img
                src={authUser.photoURL}
                alt={accountDisplayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-10 h-10 rounded-full object-cover border border-electric-lime/70 shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-10 h-10 rounded-full bg-electric-lime text-on-electric-lime font-headline text-sm font-extrabold flex items-center justify-center shrink-0"
              >
                {accountInitial}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-title text-sm font-bold text-on-charcoal truncate">
                {accountDisplayName}
              </p>
              {authUser.email && (
                <p className="font-body text-[11px] text-outline truncate">
                  {authUser.email}
                </p>
              )}
            </div>
          </div>
          <p className="font-body text-[11px] text-outline leading-relaxed">
            Your live trips stay backed up and synced across devices.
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
          {onDeleteCloudAccount && (
            confirmDelete ? (
              <div className="p-2.5 rounded-2xl bg-error/15 border border-error/40 flex flex-col gap-2">
                <p className="font-body text-[11px] text-on-charcoal leading-snug">
                  Delete your Google cloud backup and revoke sign-in? Local trips stay safely on this device.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmDeleteAccount()}
                    className="py-1.5 rounded-full bg-error text-on-error font-label text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                    className="py-1.5 rounded-full bg-surface-container/20 text-on-charcoal font-label text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
                className="text-left font-label text-[11px] font-bold text-warning-soft/90 hover:text-warning-soft underline underline-offset-2 cursor-pointer self-start pt-0.5"
              >
                Delete Google Cloud Account &amp; Data
              </button>
            )
          )}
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
          <p className="font-body text-xs text-outline leading-snug">
            {authUser.isAnonymous
              ? 'Live links are active. Link your Google account so your trips stay backed up.'
              : 'Sign in with Google to back up your trips across devices.'}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleTap()}
            className="w-full py-2.5 px-3.5 rounded-full bg-surface-card text-on-surface border border-outline/40 font-label text-xs font-bold hover:bg-electric-lime hover:text-on-electric-lime active:scale-95 transition-all cursor-pointer disabled:opacity-60 inline-flex items-center justify-between gap-2 shadow-xs"
          >
            <span className="inline-flex items-center gap-2">
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{busy ? 'Connecting Google...' : 'Sign in with Google'}</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-surface-container text-[10px] font-bold text-on-surface-muted">
              Social Login
            </span>
          </button>
        </>
      )}

      {inlineError && (
        <p className="font-body text-[11px] text-warning-soft">{inlineError}</p>
      )}
    </section>
  );
}
