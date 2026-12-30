import React, { useMemo, useState } from 'react';
import { Bill, PinguState } from '../types/pingu';
import { openExternalUriSafe, triggerHaptic } from '../utils/mobileFeedback';
import {
  buildUpiAppLinks,
  computeGroupSettlement,
  formatINR,
} from '../utils/splitMath';
import { Avatar } from './Avatar';
import { PinguMascot } from './PinguMascot';

interface GuestTripPreviewProps {
  state: PinguState;
  groupId: string;
  isLoading?: boolean;
  loadError?: string;
  onExitPreview: () => void;
  onGoHome?: () => void;
  onRetrySync?: () => Promise<boolean>;
  onGuestAddExpense: (bill: Omit<Bill, 'id' | 'createdAt'>) => void;
  onGuestFlagPaid: (groupId: string, fromId: string, toId: string, amount: number) => void;
}

export function GuestTripPreview({
  state,
  groupId,
  isLoading = false,
  loadError = '',
  onExitPreview,
  onGoHome,
  onRetrySync,
  onGuestAddExpense,
  onGuestFlagPaid,
}: GuestTripPreviewProps) {
  const group = state.groups.find((g) => g.id === groupId);
  const safeGroup = group || {
    id: groupId,
    name: 'Shared Trip',
    subtitle: '',
    icon: 'group',
    clay: 'blue' as const,
    memberIds: ['self'],
    updatedAtLabel: '',
    updatedAt: 0,
  };
  const members = state.friends.filter((f) => safeGroup.memberIds.includes(f.id));
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(members[0]?.id || 'self');
  const [retrying, setRetrying] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [upiPicker, setUpiPicker] = useState<{
    payeeName: string;
    upiId: string;
    amount: number;
    note: string;
  } | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const activePaidBy = members.some((m) => m.id === paidBy)
    ? paidBy
    : members[0]?.id || 'self';

  const settlement = useMemo(
    () =>
      computeGroupSettlement(
        safeGroup,
        state.bills,
        state.friends,
        state.paidTransferKeys,
        state.guestFlaggedTransferKeys
      ),
    [safeGroup, state.bills, state.friends, state.paidTransferKeys, state.guestFlaggedTransferKeys]
  );

  const handleRetry = async () => {
    if (!onRetrySync || retrying) return;
    setRetrying(true);
    setSyncMessage('');
    triggerHaptic('light');
    try {
      const ok = await onRetrySync();
      if (!ok) {
        setSyncMessage(
          'Could not reach live trip data. Ask the organizer to keep Share Live Web Link enabled or check your internet connection.'
        );
      }
    } catch {
      setSyncMessage('Connection error while refreshing trip. Please try again.');
    } finally {
      setRetrying(false);
    }
  };

  if (!group && isLoading) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6 max-w-[430px] mx-auto w-full">
        <PinguMascot
          mood="wave"
          sizeClass="w-16 h-16"
          roundedClass="rounded-2xl"
          className="bg-surface-container border border-outline"
          bubblePlacement="top"
          fallbackIcon="sync"
        />
        <div className="flex items-center gap-2 text-on-surface">
          <span
            className="material-symbols-outlined text-lg animate-spin text-lime-deep"
            aria-hidden="true"
          >
            progress_activity
          </span>
          <p className="font-title text-base font-bold">Loading live trip...</p>
        </div>
        <p className="font-body text-xs text-on-surface-muted max-w-xs leading-relaxed">
          Fetching the latest bills and balances for{' '}
          <span className="font-mono font-bold text-on-surface">{groupId}</span>.
        </p>
      </div>
    );
  }

  if (!group) {
    const handleCopyCode = async () => {
      try {
        window.localStorage.setItem('pingu_last_guest_trip_id', groupId);
      } catch {
        // Ignore storage error
      }
      try {
        await navigator.clipboard?.writeText(groupId);
      } catch {
        // Ignore clipboard error
      }
      triggerHaptic('light');
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    };

    return (
      <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6 max-w-[430px] mx-auto w-full">
        <PinguMascot
          mood="sleepy"
          sizeClass="w-16 h-16"
          roundedClass="rounded-2xl"
          className="bg-surface-container border border-outline"
          bubblePlacement="top"
          fallbackIcon="cloud_off"
        />
        <p className="font-title text-base font-bold text-on-surface">
          Couldn&apos;t open this trip yet
        </p>
        <p className="font-body text-xs text-on-surface-muted max-w-xs leading-relaxed">
          {syncMessage ||
            loadError ||
            'This link may still be saved only on the organizer phone, Share Live Web Link may be off, or your connection is offline.'}
        </p>
        <div className="w-full max-w-xs bg-surface-container border border-outline rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold text-on-surface-container truncate">
            {groupId}
          </span>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="px-2.5 py-1 rounded-full bg-surface-card border border-outline text-on-surface font-label text-[11px] font-bold shrink-0 cursor-pointer hover:bg-electric-lime"
          >
            {copiedCode ? 'Copied!' : 'Copy Code'}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onRetrySync && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => void handleRetry()}
              className="min-h-[42px] px-4 py-2 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              <span
                className={`material-symbols-outlined text-base ${
                  retrying ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              >
                refresh
              </span>
              <span>{retrying ? 'Checking...' : 'Retry Sync'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome || onExitPreview}
            className="min-h-[42px] px-5 py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
          >
            Open Pingu App
          </button>
        </div>
      </div>
    );
  }

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(amount);
    if (!title.trim() || !Number.isFinite(numeric) || numeric <= 0) return;

    onGuestAddExpense({
      groupId: group.id,
      title: title.trim(),
      merchant: title.trim(),
      date: new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
      paidBy: activePaidBy,
      splitMode: 'equal',
      entryMode: 'manual',
      items: [],
      subtotal: numeric,
      taxAndFee: 0,
      proportionalTax: false,
      exactAmounts: {},
      percentShares: {},
      participantIds: group.memberIds,
      addedByGuest: true,
    });
    setTitle('');
    setAmount('');
    setShowExpenseForm(false);
  };

  const pickerLinks = upiPicker
    ? buildUpiAppLinks({
        upiId: upiPicker.upiId,
        name: upiPicker.payeeName,
        amount: upiPicker.amount,
        note: upiPicker.note,
      })
    : null;

  return (
    <div className="h-full overflow-y-auto no-scrollbar flex flex-col gap-4 pb-6 max-w-[430px] mx-auto w-full">
      {/* Friend Web View Header */}
      <header className="pt-safe flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <PinguMascot
            mood={settlement.isSettled ? 'chillVibes' : 'wave'}
            sizeClass="w-11 h-11"
            roundedClass="rounded-full"
            className="border border-outline"
            bubblePlacement="bottom-start"
          />
          <div className="min-w-0">
            <span className="font-label text-[11px] font-bold text-on-surface-muted block truncate">
              https://{state.settings.customSubdomain}/trip/{group.id}
            </span>
            <h1 className="font-headline text-lg font-bold text-on-surface truncate">
              {group.name}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitPreview}
          className="px-3 py-1.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold shrink-0 hover:bg-electric-lime cursor-pointer"
        >
          Back to App
        </button>
      </header>

      {/* Hero summary */}
      <section className="bg-charcoal text-on-charcoal rounded-[24px] p-5 shadow-md flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-xs font-bold text-electric-lime">
            Live Web Split • No login needed
          </span>
          {onRetrySync && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => void handleRetry()}
              aria-label="Refresh live trip"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-on-charcoal font-label text-[11px] font-bold cursor-pointer hover:bg-white/20 disabled:opacity-60"
            >
              <span
                className={`material-symbols-outlined text-xs ${
                  retrying ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              >
                refresh
              </span>
              <span>{retrying ? 'Syncing' : 'Refresh'}</span>
            </button>
          )}
        </div>
        <p className="font-display text-3xl font-extrabold tabular-nums">
          {formatINR(settlement.totalSpent, true)}
        </p>
        <p className="font-body text-xs text-outline tabular-nums">
          {members.length} friends • {formatINR(settlement.pendingAmount)} left to settle
        </p>
        {syncMessage && (
          <p className="text-[11px] font-medium text-warning-soft bg-white/10 px-2.5 py-1.5 rounded-xl">
            {syncMessage}
          </p>
        )}
      </section>

      {/* Who Pays Whom */}
      <section className="bg-surface-card rounded-[24px] p-4 border border-outline flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-title text-base font-bold text-on-surface">
            Who Pays Whom
          </h2>
          <span className="font-body text-xs text-on-surface-muted">
            Tap &quot;I Paid&quot; after UPI
          </span>
        </div>

        {settlement.transfers.length === 0 ? (
          <div className="flex items-center gap-3 py-1">
            <PinguMascot
              mood="party"
              sizeClass="w-12 h-12"
              roundedClass="rounded-2xl"
              className="bg-surface-container border border-outline"
              bubblePlacement="top"
              fallbackIcon="celebration"
            />
            <p className="font-body text-xs text-on-surface-muted">
              All settled! Zero pending payments.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {settlement.transfers.map((t) => {
              const fromFriend = state.friends.find((f) => f.id === t.fromId);
              const toFriend = state.friends.find((f) => f.id === t.toId);
              const canPayUpi = !t.paid && Boolean(toFriend?.upiId);
              return (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline first:border-t-0 first:pt-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Avatar friend={fromFriend} sizeClass="w-8 h-8" />
                    <div className="min-w-0">
                      <p className="font-title text-sm font-bold text-on-surface truncate">
                        {fromFriend?.name} pays {toFriend?.name}
                      </p>
                      <p className="font-body text-xs text-on-surface-muted tabular-nums">
                        {formatINR(t.amount, true)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canPayUpi && toFriend && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setCopiedUpi(false);
                          setUpiPicker({
                            payeeName: toFriend.name || 'Member',
                            upiId: toFriend.upiId,
                            amount: t.amount,
                            note: group.name,
                          });
                        }}
                        className="px-3 py-1.5 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Pay UPI
                      </button>
                    )}
                    {t.paid ? (
                      <span className="px-3 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shrink-0">
                        Paid
                      </span>
                    ) : t.guestFlagged ? (
                      <span className="px-3 py-1.5 rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold shrink-0">
                        Awaiting Approval
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onGuestFlagPaid(group.id, t.fromId, t.toId, t.amount)
                        }
                        className="px-3 py-1.5 rounded-full bg-warning-soft text-on-warning-soft font-label text-xs font-bold hover:opacity-90 shrink-0 cursor-pointer"
                      >
                        I Paid {formatINR(t.amount)}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Friend + Add Expense */}
      <section className="bg-surface-card rounded-[24px] p-4 border border-outline flex flex-col gap-3">
        <button
          type="button"
          onClick={() => setShowExpenseForm((v) => !v)}
          className="w-full py-3.5 rounded-full bg-charcoal text-on-charcoal font-label text-sm font-bold hover:opacity-95 cursor-pointer"
        >
          {showExpenseForm ? 'Cancel' : '+ Add Expense'}
        </button>

        {showExpenseForm && (
          <form onSubmit={handleAdd} className="flex flex-col gap-2.5 pt-1">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What did you pay for?"
              required
              className="w-full rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="1"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount ₹"
                required
                className="w-full rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-sm font-bold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
              />
              <select
                value={activePaidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="w-full rounded-xl border border-outline bg-surface px-3 py-2.5 text-sm font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    Paid by {m.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold cursor-pointer"
            >
              Save to Live Trip
            </button>
          </form>
        )}
      </section>

      {/* Non-intrusive banner */}
      <aside
        aria-label="Sponsored banner"
        className="rounded-[18px] border border-outline bg-surface-container/70 px-4 py-2.5 flex items-center justify-between text-xs text-on-surface-muted"
      >
        <span>Sponsored • Keeps Pingu free</span>
        <span className="font-bold text-on-surface-container">Zero login</span>
      </aside>

      <footer className="text-center font-body text-xs text-on-surface-muted">
        Want to start your own trip?{' '}
        <button
          type="button"
          onClick={onExitPreview}
          className="font-bold text-on-surface underline cursor-pointer"
        >
          Get Pingu free.
        </button>
      </footer>

      {upiPicker && pickerLinks && (
        <div
          className="fixed inset-0 z-50 bg-charcoal/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose UPI payment app"
        >
          <div className="w-full max-w-sm bg-surface-card rounded-[28px] p-5 border border-outline shadow-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-headline text-base font-bold text-on-surface truncate">
                  Pay {formatINR(upiPicker.amount, true)}
                </h3>
                <p className="font-body text-xs text-on-surface-muted truncate">
                  To {upiPicker.payeeName} ({upiPicker.upiId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpiPicker(null)}
                aria-label="Close UPI app picker"
                className="w-9 h-9 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  openExternalUriSafe(pickerLinks.universal);
                  setUpiPicker(null);
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-electric-lime text-on-electric-lime font-label text-xs font-bold flex items-center justify-between cursor-pointer hover:bg-lime-deep"
              >
                <span>Any UPI App (System Chooser)</span>
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  open_in_new
                </span>
              </button>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { label: 'GPay', uri: pickerLinks.gpay },
                    { label: 'PhonePe', uri: pickerLinks.phonepe },
                    { label: 'Paytm', uri: pickerLinks.paytm },
                  ] as const
                ).map((app) => (
                  <button
                    key={app.label}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      openExternalUriSafe(app.uri);
                      setUpiPicker(null);
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-2xl bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime transition-colors cursor-pointer"
                  >
                    {app.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(pickerLinks.universal);
                    setCopiedUpi(true);
                  } catch {
                    setCopiedUpi(true);
                  }
                }}
                className="w-full min-h-[40px] px-4 py-2 rounded-2xl border border-outline bg-surface text-on-surface font-label text-xs font-bold cursor-pointer hover:bg-surface-container"
              >
                {copiedUpi ? 'Copied Universal UPI Link!' : 'Copy Universal UPI Link'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
