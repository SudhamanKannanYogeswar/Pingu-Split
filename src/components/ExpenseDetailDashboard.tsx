import { useMemo, useState } from 'react';
import { PinguMascotId } from '../data/seedData';
import { Bill, PinguState } from '../types/pingu';
import {
  computeExpenseBreakdownMetrics,
  DONUT_CIRCUMFERENCE,
} from '../utils/dashboardAnalytics';
import { openExternalUriSafe, triggerHaptic } from '../utils/mobileFeedback';
import {
  buildTripWebLink,
  buildUpiAppLinks,
  buildUpiUri,
  buildWhatsAppShareUrl,
  formatINR,
} from '../utils/splitMath';
import { AdBanner } from './AdBanner';
import { Avatar } from './Avatar';
import { PinguMascot } from './PinguMascot';

interface ExpenseDetailDashboardProps {
  state: PinguState;
  billId: string;
  onBack: () => void;
  onEditBill: (bill: Bill) => void;
  onTogglePaid: (
    groupId: string,
    fromId: string,
    toId: string,
    amount: number,
    existingTransferId?: string
  ) => void;
  onOpenGroupSettlement: (groupId: string) => void;
  onNotify: (msg: string) => void;
}

export function ExpenseDetailDashboard({
  state,
  billId,
  onBack,
  onEditBill,
  onTogglePaid,
  onOpenGroupSettlement,
  onNotify,
}: ExpenseDetailDashboardProps) {
  const bill = state.bills.find((b) => b.id === billId);
  const group = bill ? state.groups.find((g) => g.id === bill.groupId) : undefined;
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [upiChooserTarget, setUpiChooserTarget] = useState<{
    payerName: string;
    collectorName: string;
    collectorUpi: string;
    amount: number;
    note: string;
  } | null>(null);

  const metrics = useMemo(() => {
    if (!bill) return null;
    return computeExpenseBreakdownMetrics(
      bill,
      group,
      state.friends,
      state.paidTransferKeys,
      state.guestFlaggedTransferKeys
    );
  }, [bill, group, state.friends, state.paidTransferKeys, state.guestFlaggedTransferKeys]);

  if (!bill || !metrics) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6">
        <PinguMascot
          mood="sleepy"
          sizeClass="w-16 h-16"
          roundedClass="rounded-2xl"
          className="border border-outline"
          bubblePlacement="top"
          fallbackIcon="receipt_long"
        />
        <p className="font-title text-base font-bold text-on-surface">
          Expense not found
        </p>
        <p className="font-body text-xs text-on-surface-muted max-w-xs">
          This bill may have been edited or deleted.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const friendsById = new Map(state.friends.map((f) => [f.id, f]));
  const payerName = metrics.payer?.isSelf ? 'You' : metrics.payer?.name || 'Member';
  const selectedSegment = metrics.donutSegments.find(
    (s) => s.friendId === selectedFriendId
  );

  const contextHint = `${bill.merchant} ${bill.title} ${bill.items
    .map((i) => i.name)
    .join(' ')}`.toLowerCase();
  const mascotMood: PinguMascotId =
    metrics.total >= 5000
      ? 'shock'
      : /\b(chai|tea|samosa|snack|tapri)\b/.test(contextHint)
      ? 'chai'
      : /\b(coffee|cafe|boba|brew|mocha|latte)\b/.test(contextHint)
      ? 'icedCoffee'
      : bill.splitMode === 'itemized' || /\b(pizza|pasta|burger|fries)\b/.test(contextHint)
      ? 'pizza'
      : 'scan';

  const splitMethodLabel =
    bill.splitMode === 'itemized'
      ? `Itemized (${bill.participantIds.length})`
      : bill.splitMode === 'equal'
      ? `Equal (${bill.participantIds.length})`
      : bill.splitMode === 'exact'
      ? `Exact ₹ (${bill.participantIds.length})`
      : `Percent % (${bill.participantIds.length})`;

  const handleNudge = async (
    friendName: string,
    amount: number,
    collectorName: string,
    collectorUpi?: string
  ) => {
    triggerHaptic('medium');
    const tripUrl = group
      ? buildTripWebLink(state.settings.customSubdomain, group.id)
      : '';
    const upiUri = collectorUpi
      ? buildUpiUri({
          upiId: collectorUpi,
          name: collectorName,
          amount,
          note: `${bill.title} (${group?.name || 'Pingu'})`,
        })
      : '';

    const lines = [
      `Hey ${friendName}! Pingu split reminder for *${bill.title}* (${group?.name || 'Split'}):`,
      `Your share: *${formatINR(amount, !Number.isInteger(amount))}* to ${collectorName}`,
    ];
    if (upiUri) {
      lines.push(`Pay via any UPI app: ${upiUri}`);
    } else if (collectorUpi) {
      lines.push(`UPI ID: ${collectorUpi}`);
    }
    if (tripUrl) {
      lines.push(`View bill & mark paid (no app needed): ${tripUrl}`);
    }

    const message = lines.join('\n');
    try {
      await navigator.clipboard?.writeText(message);
    } catch {
      // Ignore clipboard failure
    }
    openExternalUriSafe(buildWhatsAppShareUrl(message));
    onNotify(`Opening WhatsApp reminder for ${friendName}!`);
  };

  const activeUpiLinks = upiChooserTarget
    ? buildUpiAppLinks({
        upiId: upiChooserTarget.collectorUpi,
        name: upiChooserTarget.collectorName,
        amount: upiChooserTarget.amount,
        note: upiChooserTarget.note,
      })
    : null;

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Task Flow Header */}
      <header className="pt-safe pb-0.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to dashboard"
            className="touch-target w-11 h-11 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="min-w-0">
            <span className="font-body text-[11px] text-on-surface-muted block truncate">
              {group?.name || 'Shared Expense'}
            </span>
            <h1 className="font-headline text-lg font-bold tracking-tight text-on-surface truncate">
              Expense Breakdown
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`px-2.5 py-1 rounded-full font-label text-xs font-bold tabular-nums ${
              metrics.pendingCount > 0
                ? 'bg-warning-soft text-on-warning-soft'
                : 'bg-electric-lime text-on-electric-lime'
            }`}
          >
            {metrics.pendingCount > 0 ? `${metrics.pendingCount} Pending` : 'Settled'}
          </span>
          <button
            type="button"
            onClick={() => onEditBill(bill)}
            aria-label="Edit bill"
            className="w-9 h-9 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              edit
            </span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-4">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Expense Hero Card */}
            <section aria-label="Expense summary" className="lg:col-span-5 flex">
              <article className="w-full bg-charcoal text-on-charcoal rounded-[24px] p-5 shadow-md flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-[14px] ${metrics.categoryMeta.clayClass} flex items-center justify-center shrink-0`}
                    >
                      <span
                        className={`material-symbols-outlined text-2xl ${metrics.categoryMeta.iconTextClass}`}
                        aria-hidden="true"
                      >
                        {metrics.categoryMeta.icon}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-title text-base font-bold text-on-charcoal truncate">
                        {bill.merchant || bill.title}
                      </h2>
                      <p className="font-body text-xs text-outline truncate">
                        {bill.date} · Paid by {payerName}
                      </p>
                    </div>
                  </div>

                  <PinguMascot
                    mood={mascotMood}
                    sizeClass="w-14 h-14"
                    roundedClass="rounded-[14px]"
                    className="border border-electric-lime/40 shrink-0"
                    bubblePlacement="left"
                  />
                </div>

                <div className="flex items-baseline justify-between border-t border-white/10 pt-3 gap-2">
                  <div>
                    <span className="font-body text-xs text-electric-lime block">
                      Total Bill
                    </span>
                    <p className="font-display text-[30px] leading-9 font-extrabold text-on-charcoal tabular-nums">
                      {formatINR(metrics.total, !Number.isInteger(metrics.total))}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-body text-xs text-outline block">
                      Split Method
                    </span>
                    <p className="font-label text-sm font-bold text-electric-lime">
                      {splitMethodLabel}
                    </p>
                  </div>
                </div>
              </article>
            </section>

            {/* Visual Split Donut Chart */}
            <section
              aria-label="Share visualization"
              className="lg:col-span-7 bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-base font-bold text-on-surface">
                  Share Visualization
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedFriendId(null)}
                  className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold tabular-nums cursor-pointer"
                >
                  {selectedSegment
                    ? `${selectedSegment.name.replace(' (You)', '')} ${selectedSegment.pct}%`
                    : 'Tap a slice'}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                {/* Interactive SVG Ring Donut */}
                <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                  <svg
                    viewBox="0 0 120 120"
                    className="w-32 h-32 -rotate-90"
                    aria-label="Expense share donut chart"
                  >
                    <circle
                      cx="60"
                      cy="60"
                      r="46"
                      fill="none"
                      stroke="#EEF3E0"
                      strokeWidth="16"
                    />
                    {metrics.donutSegments.map((seg) => {
                      const active = selectedFriendId === seg.friendId;
                      const dimmed =
                        selectedFriendId !== null && selectedFriendId !== seg.friendId;
                      return (
                        <circle
                          key={seg.friendId}
                          cx="60"
                          cy="60"
                          r="46"
                          fill="none"
                          stroke={seg.colorHex}
                          strokeWidth={active ? '19' : '16'}
                          strokeDasharray={seg.strokeDasharray || `0 ${DONUT_CIRCUMFERENCE}`}
                          strokeDashoffset={seg.strokeDashoffset}
                          role="button"
                          tabIndex={0}
                          aria-label={`${seg.name}: ${formatINR(seg.amount, true)} (${seg.pct}%)`}
                          onClick={() => {
                            triggerHaptic('light');
                            setSelectedFriendId((prev) =>
                              prev === seg.friendId ? null : seg.friendId
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedFriendId((prev) =>
                                prev === seg.friendId ? null : seg.friendId
                              );
                            }
                          }}
                          className={`cursor-pointer transition-all duration-200 focus:outline-none ${
                            dimmed ? 'opacity-35' : 'opacity-100'
                          }`}
                        />
                      );
                    })}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                    <span className="font-title text-sm font-extrabold text-on-surface tabular-nums truncate max-w-full">
                      {selectedSegment
                        ? formatINR(selectedSegment.amount, !Number.isInteger(selectedSegment.amount))
                        : formatINR(metrics.total, !Number.isInteger(metrics.total))}
                    </span>
                    <span className="font-body text-[11px] text-on-surface-muted truncate max-w-full">
                      {selectedSegment
                        ? `${selectedSegment.name.replace(' (You)', '')} · ${selectedSegment.pct}%`
                        : `${metrics.donutSegments.length} shares`}
                    </span>
                  </div>
                </div>

                {/* Interactive Legend */}
                <div className="flex-1 w-full flex flex-col gap-1.5">
                  {metrics.donutSegments.map((seg) => {
                    const active = selectedFriendId === seg.friendId;
                    return (
                      <button
                        key={seg.friendId}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setSelectedFriendId((prev) =>
                            prev === seg.friendId ? null : seg.friendId
                          );
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-surface-container ring-1 ring-lime-deep'
                            : 'hover:bg-surface-container/70'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${seg.dotClass} shrink-0`}
                          />
                          <span className="font-label text-xs font-bold text-on-surface truncate">
                            {seg.name}
                          </span>
                        </span>
                        <span className="font-label text-xs font-bold text-on-surface-muted tabular-nums shrink-0">
                          {formatINR(seg.amount, !Number.isInteger(seg.amount))} ({seg.pct}%)
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Itemized Receipt Lines / Cost Breakdown */}
            <section
              aria-label="Receipt items"
              className="lg:col-span-6 bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-base font-bold text-on-surface">
                  {bill.items.length > 0 ? 'Receipt Items' : 'Cost Breakdown'}
                </h2>
                <span className="font-mono text-[11px] font-semibold text-on-surface-muted">
                  {bill.entryMode === 'ocr'
                    ? `OCR ${bill.ocrConfidence || 98}% MATCH`
                    : 'MANUAL ENTRY'}
                </span>
              </div>

              <div className="divide-y divide-outline">
                {bill.items.length > 0 ? (
                  bill.items.map((item) => {
                    const assigneeNames =
                      item.assignedTo.length === bill.participantIds.length
                        ? `Shared by all ${item.assignedTo.length}`
                        : item.assignedTo
                            .map((id) => {
                              const f = friendsById.get(id);
                              return f?.isSelf ? 'You' : f?.name || 'Member';
                            })
                            .join(', ') || 'Everyone';
                    return (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-label text-sm font-bold text-on-surface truncate">
                            {item.name}
                          </p>
                          <p className="font-body text-xs text-on-surface-muted truncate">
                            {assigneeNames}
                          </p>
                        </div>
                        <span className="font-title text-sm font-bold text-on-surface tabular-nums shrink-0">
                          {formatINR(item.price, !Number.isInteger(item.price))}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-sm font-bold text-on-surface">
                        {bill.title} Subtotal
                      </p>
                      <p className="font-body text-xs text-on-surface-muted">
                        Split {bill.splitMode} across {bill.participantIds.length} member
                        {bill.participantIds.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    <span className="font-title text-sm font-bold text-on-surface tabular-nums shrink-0">
                      {formatINR(metrics.itemsSubtotal, true)}
                    </span>
                  </div>
                )}

                {bill.taxAndFee > 0 && (
                  <div className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-sm font-bold text-on-surface">
                        Tax &amp; Delivery Fee
                      </p>
                      <p className="font-body text-xs text-on-surface-muted">
                        {bill.proportionalTax ? 'Proportional to order' : 'Split equally'}
                      </p>
                    </div>
                    <span className="font-title text-sm font-bold text-on-surface tabular-nums shrink-0">
                      {formatINR(bill.taxAndFee, !Number.isInteger(bill.taxAndFee))}
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Per-Person Settlement Status */}
            <section
              aria-label="Payment status per person"
              className="lg:col-span-6 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-base font-bold text-on-surface">
                  Payment Status
                </h2>
                {group && (
                  <button
                    type="button"
                    onClick={() => onOpenGroupSettlement(group.id)}
                    className="font-label text-xs font-bold text-success hover:underline cursor-pointer"
                  >
                    Open Full Group Settle →
                  </button>
                )}
              </div>

              {metrics.participantRows.map((row) => {
                const displayName = row.friend.isSelf ? 'You' : row.friend.name;
                const collectorName = row.collectorFriend?.isSelf
                  ? 'You'
                  : row.collectorFriend?.name || payerName;
                const collectorUpi = row.collectorFriend?.upiId || '';
                const payHref =
                  row.status === 'pending' && collectorUpi
                    ? buildUpiUri({
                        upiId: collectorUpi,
                        name: collectorName,
                        amount: row.pendingTransferAmount || row.shareAmount,
                        note: `${bill.title} (${group?.name || 'Pingu'})`,
                      })
                    : '';

                return (
                  <div
                    key={row.friend.id}
                    className="bg-surface-card rounded-[20px] p-3.5 border border-outline flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <Avatar friend={row.friend} sizeClass="w-10 h-10" />
                      <div className="min-w-0">
                        <p className="font-title text-sm font-bold text-on-surface truncate">
                          {row.isPayer
                            ? `${displayName} paid bill (${formatINR(metrics.total)})`
                            : row.status === 'settled'
                            ? `${displayName} paid ${formatINR(row.shareAmount)}`
                            : `${displayName} owes ${formatINR(
                                row.pendingTransferAmount || row.shareAmount
                              )}`}
                        </p>
                        <p
                          className={`font-body text-xs truncate ${
                            row.status === 'pending'
                              ? 'text-on-warning-soft'
                              : row.status === 'awaiting-approval'
                              ? 'text-on-frost-blue'
                              : 'text-success'
                          }`}
                        >
                          {row.isPayer
                            ? `Fair share ${formatINR(row.shareAmount)}`
                            : row.status === 'settled'
                            ? 'Settled via UPI'
                            : row.status === 'awaiting-approval'
                            ? 'Guest tapped "I Paid"'
                            : `Pending to ${collectorName}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {row.isPayer ? (
                        <span className="px-3 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold">
                          Payer
                        </span>
                      ) : row.status === 'settled' ? (
                        <span className="px-3 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold">
                          Settled
                        </span>
                      ) : (
                        <>
                          {payHref && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setUpiChooserTarget({
                                  payerName: displayName,
                                  collectorName,
                                  collectorUpi,
                                  amount: row.pendingTransferAmount || row.shareAmount,
                                  note: `${bill.title} (${group?.name || 'Pingu'})`,
                                });
                              }}
                              className="px-3 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep cursor-pointer"
                            >
                              Pay UPI
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handleNudge(
                                displayName,
                                row.pendingTransferAmount || row.shareAmount,
                                collectorName,
                                collectorUpi
                              )
                            }
                            className="px-3.5 py-1.5 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold active:scale-95 transition-transform cursor-pointer"
                          >
                            Nudge
                          </button>
                          {group && row.collectorFriend && (
                            <button
                              type="button"
                              onClick={() => {
                                onTogglePaid(
                                  group.id,
                                  row.friend.id,
                                  row.collectorFriend!.id,
                                  row.pendingTransferAmount || row.shareAmount
                                );
                                triggerHaptic('success');
                                onNotify(`Marked ${displayName}'s share as settled!`);
                              }}
                              className="px-3 py-1.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          </div>

          <AdBanner />
        </div>
      </div>

      {/* Universal UPI App Picker */}
      {upiChooserTarget && activeUpiLinks && (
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
                  Pay {formatINR(upiChooserTarget.amount, true)}
                </h3>
                <p className="font-body text-xs text-on-surface-muted truncate">
                  To {upiChooserTarget.collectorName} ({upiChooserTarget.collectorUpi})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpiChooserTarget(null)}
                aria-label="Close UPI app picker"
                className="w-9 h-9 rounded-full bg-surface-container text-on-surface-container flex items-center justify-center cursor-pointer"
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
                  openExternalUriSafe(activeUpiLinks.universal);
                  setUpiChooserTarget(null);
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
                    { label: 'GPay', uri: activeUpiLinks.gpay },
                    { label: 'PhonePe', uri: activeUpiLinks.phonepe },
                    { label: 'Paytm', uri: activeUpiLinks.paytm },
                  ] as const
                ).map((app) => (
                  <button
                    key={app.label}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      openExternalUriSafe(app.uri);
                      setUpiChooserTarget(null);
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
                    await navigator.clipboard?.writeText(activeUpiLinks.universal);
                    onNotify('Copied UPI payment link!');
                  } catch {
                    onNotify(`UPI ID: ${upiChooserTarget.collectorUpi}`);
                  }
                  setUpiChooserTarget(null);
                }}
                className="w-full min-h-[40px] px-4 py-2 rounded-2xl border border-outline bg-surface text-on-surface font-label text-xs font-bold cursor-pointer hover:bg-surface-container"
              >
                Copy Universal UPI Link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
