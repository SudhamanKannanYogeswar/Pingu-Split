import React, { useMemo, useState } from 'react';
import { PINGU_IMAGES } from '../data/seedData';
import { Bill, PinguState } from '../types/pingu';
import { computeGroupSettlement, formatINR } from '../utils/splitMath';
import { Avatar } from './Avatar';

interface GuestTripPreviewProps {
  state: PinguState;
  groupId: string;
  onExitPreview: () => void;
  onGuestAddExpense: (bill: Omit<Bill, 'id' | 'createdAt'>) => void;
  onGuestFlagPaid: (groupId: string, fromId: string, toId: string, amount: number) => void;
}

export function GuestTripPreview({
  state,
  groupId,
  onExitPreview,
  onGuestAddExpense,
  onGuestFlagPaid,
}: GuestTripPreviewProps) {
  const group = state.groups.find((g) => g.id === groupId) || state.groups[0];
  const safeGroup = group || {
    id: groupId,
    name: 'Shared Trip',
    description: '',
    icon: 'group',
    clay: 'blue' as const,
    memberIds: ['self'],
    updatedAtLabel: '',
  };
  const members = state.friends.filter((f) => safeGroup.memberIds.includes(f.id));
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(members[0]?.id || 'self');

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

  if (!group) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6 max-w-[430px] mx-auto w-full">
        <span className="material-symbols-outlined text-4xl text-on-surface-muted">
          cloud_sync
        </span>
        <p className="font-title text-base font-bold text-on-surface">
          Trip not found locally
        </p>
        <p className="font-body text-xs text-on-surface-muted max-w-xs">
          Make sure Live Web Link is enabled by the organizer or return to the app.
        </p>
        <button
          type="button"
          onClick={onExitPreview}
          className="px-5 py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
        >
          Back to App
        </button>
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

  return (
    <div className="h-full overflow-y-auto no-scrollbar flex flex-col gap-4 pb-6 max-w-[430px] mx-auto w-full">
      {/* Guest Web View Header */}
      <header className="pt-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={PINGU_IMAGES.wave}
            alt="Pingu mascot"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-full object-cover border border-outline shrink-0 animate-pingu-bob"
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
            Cloudflare Guest View • No login needed
          </span>
          <span className="font-mono text-[11px] text-outline">1 read</span>
        </div>
        <p className="font-display text-3xl font-extrabold tabular-nums">
          {formatINR(settlement.totalSpent, true)}
        </p>
        <p className="font-body text-xs text-outline tabular-nums">
          {members.length} friends • {formatINR(settlement.pendingAmount)} left to settle
        </p>
      </section>

      {/* Who Owes Whom */}
      <section className="bg-surface-card rounded-[24px] p-4 border border-outline flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-title text-base font-bold text-on-surface">
            Who Owes Whom
          </h2>
          <span className="font-body text-xs text-on-surface-muted">
            Tap &quot;I Paid&quot; to notify organizer
          </span>
        </div>

        {settlement.transfers.length === 0 ? (
          <p className="font-body text-xs text-on-surface-muted py-2">
            All settled! Zero pending payments.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {settlement.transfers.map((t) => {
              const fromFriend = state.friends.find((f) => f.id === t.fromId);
              const toFriend = state.friends.find((f) => f.id === t.toId);
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 pt-2 border-t border-outline first:border-t-0 first:pt-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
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
              );
            })}
          </div>
        )}
      </section>

      {/* Guest + Add Expense */}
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

      {/* Tasteful Web AdSense Slot */}
      <aside
        aria-label="AdSense banner slot"
        className="rounded-[18px] border border-dashed border-outline bg-surface-container/70 px-4 py-2.5 flex items-center justify-between text-xs text-on-surface-muted"
      >
        <span>AdSense Banner Slot (320×50)</span>
        <span className="font-bold text-on-surface-container">Free forever</span>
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
    </div>
  );
}
