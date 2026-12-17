import { useMemo, useState } from 'react';
import { PinguMascotId } from '../data/seedData';
import { PinguState } from '../types/pingu';
import {
  CATEGORY_META,
  computeDashboardMetrics,
  ExpenseCategory,
} from '../utils/dashboardAnalytics';
import { triggerHaptic } from '../utils/mobileFeedback';
import { buildTripCsvReport } from '../utils/qrAndCardExport';
import { computeGroupSettlement, formatINR, getBillTotal } from '../utils/splitMath';
import { AdBanner } from './AdBanner';
import { Avatar } from './Avatar';
import { PersonalSpendView } from './PersonalSpendView';
import { PinguMascot } from './PinguMascot';

interface SpendDashboardProps {
  state: PinguState;
  initialGroupId?: string | 'all';
  initialMode?: 'group' | 'personal';
  onBack: () => void;
  onSelectBill: (billId: string, activeScopeGroupId: string | 'all') => void;
  onOpenSettle: (groupId: string) => void;
  onOpenAddBill: (groupId?: string) => void;
  onOpenNewTrip: () => void;
  onNotify: (msg: string) => void;
}

export function SpendDashboard({
  state,
  initialGroupId = 'all',
  initialMode = 'group',
  onBack,
  onSelectBill,
  onOpenSettle,
  onOpenAddBill,
  onOpenNewTrip,
  onNotify,
}: SpendDashboardProps) {
  const resolvedInitialScope: string | 'all' =
    initialGroupId !== 'all' && state.groups.some((g) => g.id === initialGroupId)
      ? initialGroupId
      : 'all';

  const [dashboardMode, setDashboardMode] = useState<'group' | 'personal'>(initialMode);
  const [scopeGroupId, setScopeGroupId] = useState<string | 'all'>(resolvedInitialScope);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'highest'>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTimelineBillId, setSelectedTimelineBillId] = useState<string | null>(null);

  const activeGroup = useMemo(
    () => (scopeGroupId === 'all' ? undefined : state.groups.find((g) => g.id === scopeGroupId)),
    [scopeGroupId, state.groups]
  );

  // Graceful fallback if the selected group was deleted while viewing
  const safeScopeId: string | 'all' =
    scopeGroupId !== 'all' && !activeGroup ? 'all' : scopeGroupId;

  const metrics = useMemo(
    () => computeDashboardMetrics(state, safeScopeId),
    [state, safeScopeId]
  );

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = metrics.billRows.filter((row) => {
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      if (q) {
        const hay = `${row.bill.title} ${row.bill.merchant} ${row.groupName} ${
          row.payer?.name || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sortBy === 'highest') {
      return [...list].sort((a, b) => b.total - a.total);
    }
    return list;
  }, [metrics.billRows, categoryFilter, searchQuery, sortBy]);

  const activeTimelinePoint = useMemo(() => {
    if (metrics.timelineBars.length === 0) return null;
    return (
      metrics.timelineBars.find((b) => b.billId === selectedTimelineBillId) ||
      metrics.timelineBars[metrics.timelineBars.length - 1]
    );
  }, [metrics.timelineBars, selectedTimelineBillId]);

  const heroMood: PinguMascotId =
    metrics.billCount === 0
      ? 'sleepy'
      : metrics.pendingAmount === 0
      ? 'squadMvp'
      : activeGroup?.icon === 'lunch_dining'
      ? 'chai'
      : activeGroup
      ? 'goa'
      : 'wave';

  const quipText =
    metrics.billCount === 0
      ? 'Add your first bill to unlock spend charts & category trends!'
      : metrics.pendingAmount === 0
      ? `100% settled across ${metrics.billCount} bill${metrics.billCount === 1 ? '' : 's'} — zero dues left!`
      : `${metrics.settledPct}% settled — ${metrics.pendingTransfersCount} transfer${
          metrics.pendingTransfersCount === 1 ? '' : 's'
        } (${formatINR(metrics.pendingAmount)}) left to clear!`;

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - metrics.settledPct / 100);

  const handleExportCsv = () => {
    const friendsById = new Map(state.friends.map((f) => [f.id, f]));
    const scopedGroups =
      safeScopeId === 'all' ? state.groups : activeGroup ? [activeGroup] : [];
    const transfers = scopedGroups.flatMap((g) => {
      const s = computeGroupSettlement(
        g,
        state.bills,
        state.friends,
        state.paidTransferKeys,
        state.guestFlaggedTransferKeys
      );
      return s.transfers.map((t) => ({
        from: friendsById.get(t.fromId)?.name || 'Member',
        to: friendsById.get(t.toId)?.name || 'Member',
        amount: t.amount,
        paid: t.paid,
      }));
    });

    const csv = buildTripCsvReport({
      groupName: activeGroup ? activeGroup.name : 'Pingu All Groups',
      bills: metrics.billRows.map((row) => ({
        title: row.bill.title,
        date: row.bill.date,
        paidByName: row.payer?.name || 'Member',
        total: getBillTotal(row.bill),
      })),
      transfers,
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeScopeId === 'all' ? 'pingu-all-groups' : safeScopeId}-dashboard.csv`;
    a.click();
    URL.revokeObjectURL(url);
    triggerHaptic('success');
    onNotify('Exported spend dashboard CSV!');
  };

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Contextual Top Header */}
      <header className="pt-safe pb-0.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="touch-target w-11 h-11 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="min-w-0">
            <span className="font-body text-[11px] text-on-surface-muted block truncate tabular-nums">
              {metrics.memberCount} member{metrics.memberCount === 1 ? '' : 's'} ·{' '}
              {metrics.billCount} bill{metrics.billCount === 1 ? '' : 's'}
            </span>
            <h1 className="font-headline text-lg font-bold tracking-tight text-on-surface truncate">
              {activeGroup ? activeGroup.name : 'Spend Dashboard'}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={metrics.billCount === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold shrink-0 transition-transform duration-150 active:scale-95 disabled:opacity-40 cursor-pointer whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-sm" aria-hidden="true">
            ios_share
          </span>
          <span>Export</span>
        </button>
      </header>

      {/* Primary Dashboard Perspective Switcher: Group Splits vs Personal Side */}
      <div
        role="tablist"
        aria-label="Dashboard perspective"
        className="bg-surface-container rounded-full p-1 grid grid-cols-2 gap-1 shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={dashboardMode === 'group'}
          onClick={() => {
            triggerHaptic('light');
            setDashboardMode('group');
          }}
          className={`py-2 px-3 rounded-full font-label text-xs font-bold text-center transition-all cursor-pointer whitespace-nowrap ${
            dashboardMode === 'group'
              ? 'bg-charcoal text-electric-lime shadow-sm'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          Group Splits
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={dashboardMode === 'personal'}
          onClick={() => {
            triggerHaptic('light');
            setDashboardMode('personal');
          }}
          className={`py-2 px-3 rounded-full font-label text-xs font-bold text-center transition-all cursor-pointer whitespace-nowrap ${
            dashboardMode === 'personal'
              ? 'bg-charcoal text-electric-lime shadow-sm'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          My Personal Side
        </button>
      </div>

      {/* Group Scope Switcher (only shown in Group Splits mode) */}
      {dashboardMode === 'group' && state.groups.length > 0 && (
        <div
          role="tablist"
          aria-label="Select dashboard scope"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={safeScopeId === 'all'}
            onClick={() => {
              triggerHaptic('light');
              setScopeGroupId('all');
              setSelectedTimelineBillId(null);
            }}
            className={`px-3.5 py-1.5 rounded-full font-label text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              safeScopeId === 'all'
                ? 'bg-charcoal text-electric-lime'
                : 'bg-surface-card border border-outline text-on-surface-muted hover:text-on-surface'
            }`}
          >
            All Groups ({state.groups.length})
          </button>
          {state.groups.map((g) => {
            const active = safeScopeId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic('light');
                  setScopeGroupId(g.id);
                  setSelectedTimelineBillId(null);
                }}
                className={`px-3.5 py-1.5 rounded-full font-label text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-charcoal text-electric-lime'
                    : 'bg-surface-card border border-outline text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {g.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Scrollable Dashboard Content */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-4">
        {dashboardMode === 'personal' ? (
          <div className="flex flex-col gap-4">
            <PersonalSpendView
              state={state}
              onSelectBill={(billId) => onSelectBill(billId, safeScopeId)}
              onOpenAddBill={() => onOpenAddBill(activeGroup?.id)}
              onOpenNewTrip={onOpenNewTrip}
            />
            <AdBanner />
          </div>
        ) : state.groups.length === 0 ? (
          <div className="bg-surface-card rounded-[24px] p-6 border border-outline text-center flex flex-col items-center gap-3 my-4">
            <PinguMascot
              mood="sleepy"
              sizeClass="w-20 h-20"
              roundedClass="rounded-2xl"
              className="border border-outline"
              bubblePlacement="top"
              fallbackIcon="analytics"
            />
            <div>
              <h2 className="font-title text-base font-bold text-on-surface">
                No expenses tracked yet
              </h2>
              <p className="font-body text-xs text-on-surface-muted mt-1 max-w-xs">
                Create your first trip or split a bill to see category breakdowns, member contributions, and settlement rings here.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenNewTrip}
                className="px-4 py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
              >
                + New Group
              </button>
              <button
                type="button"
                onClick={() => onOpenAddBill()}
                className="px-4 py-2.5 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold cursor-pointer"
              >
                Split a Bill
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Top Bento Grid: Hero Spend Card + Settlement Ring & Split Style */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Group Hero Dashboard Card with Pingu & Category Mix */}
              <section
                aria-label="Spending summary"
                className="lg:col-span-7 flex"
              >
                <article className="w-full bg-charcoal text-on-charcoal rounded-[24px] p-5 shadow-md flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-body text-xs text-electric-lime">
                        {activeGroup ? 'Total group spend' : 'Total tracked spend'}
                      </span>
                      <p className="font-display text-[30px] leading-9 font-extrabold tracking-tight text-on-charcoal tabular-nums">
                        {formatINR(metrics.totalSpent)}
                      </p>
                      <span className="font-body text-xs text-outline tabular-nums">
                        {formatINR(metrics.avgPerPerson)} avg per person · {metrics.scopeLabel}
                      </span>
                    </div>

                    <PinguMascot
                      mood={heroMood}
                      sizeClass="w-20 h-20"
                      roundedClass="rounded-[18px]"
                      className="border border-electric-lime/30 shrink-0"
                      bubblePlacement="left"
                    />
                  </div>

                  {/* Pingu Quip Callout */}
                  <div className="bg-white/10 rounded-[14px] px-3 py-2 flex items-center gap-2">
                    <span
                      className="material-symbols-outlined text-base text-electric-lime shrink-0"
                      aria-hidden="true"
                    >
                      auto_awesome
                    </span>
                    <p className="font-body text-xs text-on-charcoal">{quipText}</p>
                  </div>

                  {/* Interactive Stacked Category Breakdown Bar */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-label text-xs font-bold text-outline">
                        Category mix (tap to filter)
                      </span>
                      <span className="font-mono text-xs font-semibold text-electric-lime tabular-nums">
                        {metrics.billCount} bill{metrics.billCount === 1 ? '' : 's'}
                      </span>
                    </div>

                    {metrics.totalSpent > 0 ? (
                      <div className="w-full h-3.5 rounded-full bg-white/10 overflow-hidden flex gap-0.5">
                        {metrics.categoryMix
                          .filter((slice) => slice.amount > 0)
                          .map((slice) => {
                            const selected = categoryFilter === slice.category;
                            return (
                              <button
                                key={slice.category}
                                type="button"
                                onClick={() => {
                                  triggerHaptic('light');
                                  setCategoryFilter((prev) =>
                                    prev === slice.category ? 'all' : slice.category
                                  );
                                }}
                                title={`${slice.meta.label}: ${formatINR(slice.amount)} (${slice.pct}%)`}
                                aria-label={`Filter by ${slice.meta.label}`}
                                className={`h-full ${slice.meta.barClass} transition-opacity cursor-pointer ${
                                  categoryFilter !== 'all' && !selected
                                    ? 'opacity-35'
                                    : 'opacity-100'
                                }`}
                                style={{ width: `${Math.max(4, slice.pct)}%` }}
                              />
                            );
                          })}
                      </div>
                    ) : (
                      <div className="w-full h-3.5 rounded-full bg-white/10" />
                    )}

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {metrics.categoryMix.map((slice) => {
                        const selected = categoryFilter === slice.category;
                        return (
                          <button
                            key={slice.category}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setCategoryFilter((prev) =>
                                prev === slice.category ? 'all' : slice.category
                              );
                            }}
                            className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg text-left transition-colors cursor-pointer ${
                              selected ? 'bg-white/15 ring-1 ring-electric-lime' : 'hover:bg-white/5'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-2.5 h-2.5 rounded-full ${slice.meta.dotClass} shrink-0`}
                              />
                              <span className="font-body text-xs text-outline truncate">
                                {slice.meta.shortLabel} {formatINR(slice.amount)}
                              </span>
                            </span>
                            <span className="font-mono text-[11px] text-electric-lime tabular-nums shrink-0">
                              {slice.pct}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </article>
              </section>

              {/* Settlement Progress Ring + Split Modes Visualization */}
              <section
                aria-label="Settlement ring and split breakdown"
                className="lg:col-span-5 bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-sm font-bold text-on-surface">
                      Settlement &amp; Split Mix
                    </h2>
                    <p className="font-body text-xs text-on-surface-muted tabular-nums">
                      {formatINR(metrics.settledAmount)} cleared · {formatINR(metrics.pendingAmount)} due
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-success tabular-nums">
                    {metrics.ocrCount} OCR · {metrics.manualCount} Manual
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  {/* Settlement Completion Ring */}
                  <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                    <svg
                      viewBox="0 0 96 96"
                      className="w-24 h-24 -rotate-90"
                      aria-label={`Settlement progress ${metrics.settledPct}%`}
                    >
                      <circle
                        cx="48"
                        cy="48"
                        r={ringRadius}
                        fill="none"
                        stroke="#EEF3E0"
                        strokeWidth="10"
                      />
                      <circle
                        cx="48"
                        cy="48"
                        r={ringRadius}
                        fill="none"
                        stroke="#A3E635"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                        className="transition-all duration-500"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="font-headline text-lg font-extrabold text-on-surface tabular-nums leading-none">
                        {metrics.settledPct}%
                      </span>
                      <span className="font-body text-[10px] text-on-surface-muted mt-0.5">
                        settled
                      </span>
                    </div>
                  </div>

                  {/* Split Mode Distribution */}
                  <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                    {metrics.splitModes.map((m) => (
                      <div key={m.mode} className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-label font-bold text-on-surface">
                            {m.label} ({m.count})
                          </span>
                          <span className="font-body text-on-surface-muted tabular-nums">
                            {formatINR(m.amount)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                          <div
                            className="h-full rounded-full bg-charcoal transition-all duration-300"
                            style={{ width: `${Math.max(m.count > 0 ? 6 : 0, m.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {activeGroup ? (
                  <button
                    type="button"
                    onClick={() => onOpenSettle(activeGroup.id)}
                    className="w-full py-2.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime transition-colors cursor-pointer"
                  >
                    Open UPI Settlement &amp; Share Card →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenAddBill()}
                    className="w-full py-2.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime transition-colors cursor-pointer"
                  >
                    + Add or Scan New Receipt
                  </button>
                )}
              </section>
            </div>

            {/* Second Row: Who Paid vs Fair Share + Expense Timeline Chart */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Member Contribution vs Fair Share Bar Chart */}
              <section
                aria-label="Member contributions"
                className="lg:col-span-6 bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-base font-bold text-on-surface">
                      Who paid vs. fair share
                    </h2>
                    <p className="font-body text-xs text-on-surface-muted tabular-nums">
                      Avg fair share is {formatINR(metrics.avgPerPerson)} each
                    </p>
                  </div>
                  <span className="font-label text-xs font-bold text-on-surface-muted tabular-nums">
                    {metrics.memberCount} member{metrics.memberCount === 1 ? '' : 's'}
                  </span>
                </div>

                {metrics.memberContributions.length === 0 ? (
                  <p className="font-body text-xs text-on-surface-muted py-4 text-center">
                    Add a bill to compare member contributions.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {metrics.memberContributions.map((row) => {
                      const netRounded = Math.round(row.netBalance);
                      const netLabel =
                        netRounded > 0
                          ? `+${formatINR(netRounded)}`
                          : netRounded < 0
                          ? `-${formatINR(Math.abs(netRounded))}`
                          : 'Settled';
                      const netColor =
                        netRounded > 0
                          ? 'text-success'
                          : netRounded < 0
                          ? 'text-on-warning-soft'
                          : 'text-on-surface-muted';
                      const barFill =
                        row.isMvp
                          ? 'bg-electric-lime'
                          : netRounded < 0
                          ? 'bg-on-warning-soft'
                          : 'bg-charcoal';

                      return (
                        <div key={row.friend.id} className="flex items-center gap-2.5">
                          <Avatar friend={row.friend} sizeClass="w-8 h-8" />
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-label text-xs font-bold text-on-surface truncate">
                                {row.friend.isSelf
                                  ? `${row.friend.name} (You)`
                                  : row.friend.name}
                                {row.isMvp && metrics.totalSpent > 0 ? ' · Top Payer' : ''}
                              </span>
                              <span className={`font-label text-xs font-bold tabular-nums shrink-0 ${netColor}`}>
                                Paid {formatINR(row.paidAmount)} ({netLabel})
                              </span>
                            </div>
                            <div className="relative w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${barFill}`}
                                style={{ width: `${row.barPct}%` }}
                              />
                              {row.shareMarkerPct > 0 && (
                                <div
                                  title={`Fair share: ${formatINR(row.shareAmount)}`}
                                  className="absolute top-0 bottom-0 w-0.5 bg-charcoal/50"
                                  style={{ left: `${row.shareMarkerPct}%` }}
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Interactive Spend Timeline Bar Chart */}
              <section
                aria-label="Expense timeline visualization"
                className="lg:col-span-6 bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-base font-bold text-on-surface">
                      Spend Timeline
                    </h2>
                    <p className="font-body text-xs text-on-surface-muted">
                      Tap a bar to inspect that bill
                    </p>
                  </div>
                  {activeTimelinePoint && (
                    <button
                      type="button"
                      onClick={() => onSelectBill(activeTimelinePoint.billId, safeScopeId)}
                      className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer shrink-0"
                    >
                      Inspect →
                    </button>
                  )}
                </div>

                {metrics.timelineBars.length === 0 ? (
                  <div className="py-8 text-center font-body text-xs text-on-surface-muted">
                    No bills logged yet in this scope.
                  </div>
                ) : (
                  <>
                    <div className="h-32 flex items-end gap-2 pt-2 border-b border-outline pb-1">
                      {metrics.timelineBars.map((bar) => {
                        const selected = activeTimelinePoint?.billId === bar.billId;
                        const catMeta = CATEGORY_META[bar.category];
                        return (
                          <button
                            key={bar.billId}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setSelectedTimelineBillId(bar.billId);
                            }}
                            aria-label={`${bar.title}: ${formatINR(bar.amount)}`}
                            className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1 group cursor-pointer"
                          >
                            <span className="font-mono text-[10px] font-semibold text-on-surface-muted tabular-nums truncate max-w-full">
                              {formatINR(bar.amount)}
                            </span>
                            <div className="w-full flex-1 flex items-end">
                              <div
                                className={`w-full rounded-t-[8px] transition-all duration-200 ${
                                  selected
                                    ? 'bg-charcoal ring-2 ring-electric-lime'
                                    : `${catMeta.barClass} opacity-85 group-hover:opacity-100`
                                }`}
                                style={{ height: `${bar.heightPct}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-muted">
                      {metrics.timelineBars.map((bar) => (
                        <span
                          key={`${bar.billId}-lbl`}
                          className="flex-1 text-center truncate font-medium"
                        >
                          {bar.shortLabel}
                        </span>
                      ))}
                    </div>

                    {activeTimelinePoint && (
                      <div className="rounded-xl bg-surface px-3 py-2 border border-outline flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-title text-xs font-bold text-on-surface truncate">
                            {activeTimelinePoint.title}
                          </p>
                          <p className="font-body text-[11px] text-on-surface-muted truncate">
                            Paid by {activeTimelinePoint.payerName} · {activeTimelinePoint.dateLabel}
                          </p>
                        </div>
                        <span className="font-headline text-sm font-bold text-on-surface tabular-nums shrink-0">
                          {formatINR(activeTimelinePoint.amount, true)}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>

            {/* All Groups Spend Comparison (Shown when viewing All Groups) */}
            {safeScopeId === 'all' && metrics.groupSpendBars.length > 1 && (
              <section
                aria-label="Spend by group comparison"
                className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-base font-bold text-on-surface">
                      Spend by Group
                    </h2>
                    <p className="font-body text-xs text-on-surface-muted">
                      Tap any group bar to drill into its dashboard
                    </p>
                  </div>
                  <span className="font-label text-xs font-bold text-on-surface-muted tabular-nums">
                    {metrics.groupSpendBars.length} groups
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {metrics.groupSpendBars.map((item) => (
                    <button
                      key={item.group.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setScopeGroupId(item.group.id);
                      }}
                      className="text-left p-3 rounded-[16px] bg-surface border border-outline hover:border-lime-deep transition-colors cursor-pointer flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-title text-sm font-bold text-on-surface truncate">
                          {item.group.name}
                        </span>
                        <span className="font-headline text-sm font-bold text-on-surface tabular-nums shrink-0">
                          {formatINR(item.totalSpent)}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            item.isSettled ? 'bg-electric-lime' : 'bg-charcoal'
                          }`}
                          style={{ width: `${item.barPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-on-surface-muted tabular-nums">
                        <span>{item.settledPct}% cleared</span>
                        <span>
                          {item.isSettled ? 'All settled' : `${formatINR(item.pendingAmount)} due`}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Group Expenses List with Category Filter & Search */}
            <section aria-label="Group expenses" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-base font-bold text-on-surface">
                  {activeGroup ? 'Group Expenses' : 'All Tracked Expenses'}
                </h2>
                <span className="font-label text-xs font-bold text-on-surface-muted tabular-nums">
                  {filteredBills.length} shown
                </span>
              </div>

              {/* Filter Chips + Search/Sort */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                  role="tablist"
                  aria-label="Filter expenses by category"
                >
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'food', label: 'Food' },
                      { id: 'stay', label: 'Stay' },
                      { id: 'travel', label: 'Travel' },
                      { id: 'fun', label: 'Fun' },
                    ] as const
                  ).map((chip) => {
                    const active = categoryFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          triggerHaptic('light');
                          setCategoryFilter(chip.id);
                        }}
                        className={`px-3.5 py-1.5 rounded-full font-label text-xs font-bold whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-95 cursor-pointer ${
                          active
                            ? 'bg-charcoal text-electric-lime'
                            : 'bg-surface-card border border-outline text-on-surface-muted hover:text-on-surface'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 sm:w-44">
                    <span className="material-symbols-outlined text-base text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2">
                      search
                    </span>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter merchant..."
                      aria-label="Filter expenses"
                      className="w-full rounded-full border border-outline bg-surface-card pl-8 pr-3 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSortBy((prev) => (prev === 'newest' ? 'highest' : 'newest'))
                    }
                    className="px-3 py-1.5 rounded-full bg-surface-card border border-outline font-label text-xs font-bold text-on-surface shrink-0 cursor-pointer hover:bg-surface-container"
                  >
                    {sortBy === 'newest' ? 'Newest' : 'Highest ₹'}
                  </button>
                </div>
              </div>

              {/* Expense Rows */}
              {filteredBills.length === 0 ? (
                <div className="bg-surface-card rounded-[20px] p-5 border border-outline text-center flex flex-col items-center gap-2">
                  <p className="font-title text-sm font-bold text-on-surface">
                    No matching expenses
                  </p>
                  <p className="font-body text-xs text-on-surface-muted">
                    {categoryFilter !== 'all' || searchQuery
                      ? 'Clear your active filter to see all bills.'
                      : 'Add an expense to start seeing detailed breakdowns.'}
                  </p>
                  {(categoryFilter !== 'all' || searchQuery) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter('all');
                        setSearchQuery('');
                      }}
                      className="px-4 py-1.5 rounded-full bg-surface-container text-on-surface font-label text-xs font-bold cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenAddBill(activeGroup?.id)}
                      className="px-4 py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
                    >
                      + Add First Expense
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredBills.map((row) => {
                    const meta = CATEGORY_META[row.category];
                    const payerName = row.payer?.isSelf
                      ? 'You'
                      : row.payer?.name || 'Member';
                    const rightSubLabel = row.isGroupSettled
                      ? 'Cleared'
                      : row.selfLent > 0
                      ? `+${formatINR(row.selfLent)} lent`
                      : `${formatINR(row.selfShare)} share`;
                    const rightSubColor = row.isGroupSettled
                      ? 'text-success'
                      : row.selfLent > 0
                      ? 'text-success'
                      : 'text-on-warning-soft';

                    return (
                      <button
                        key={row.bill.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onSelectBill(row.bill.id, safeScopeId);
                        }}
                        className="w-full text-left bg-surface-card rounded-[20px] p-3.5 border border-outline flex items-center justify-between gap-2.5 hover:border-lime-deep active:scale-[0.99] transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-11 h-11 rounded-[14px] ${meta.clayClass} flex items-center justify-center shrink-0`}
                          >
                            <span
                              className={`material-symbols-outlined text-xl ${meta.iconTextClass}`}
                              aria-hidden="true"
                            >
                              {meta.icon}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-title text-sm font-bold text-on-surface truncate">
                              {row.bill.title}
                            </h3>
                            <p className="font-body text-xs text-on-surface-muted truncate">
                              Paid by {payerName} ·{' '}
                              {safeScopeId === 'all' ? `${row.groupName} · ` : ''}
                              {row.bill.items.length > 0
                                ? `${row.bill.items.length} items`
                                : `Split ${row.bill.participantIds.length} ways`}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 flex items-center gap-1.5">
                          <div>
                            <p className="font-headline text-base font-bold text-on-surface tabular-nums">
                              {formatINR(row.total)}
                            </p>
                            <span className={`font-label text-[11px] font-bold tabular-nums ${rightSubColor}`}>
                              {rightSubLabel}
                            </span>
                          </div>
                          <span
                            className="material-symbols-outlined text-base text-on-surface-muted"
                            aria-hidden="true"
                          >
                            chevron_right
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Primary CTA */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                if (activeGroup) {
                  onOpenSettle(activeGroup.id);
                } else if (state.groups[0]) {
                  onOpenSettle(state.groups[0].id);
                } else {
                  onOpenAddBill();
                }
              }}
              className="w-full py-3.5 px-6 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-sm hover:bg-lime-deep active:scale-95 transition-transform flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                bolt
              </span>
              <span>
                {activeGroup
                  ? `Settle ${activeGroup.name} Now`
                  : 'Open Smart Settlement'}
              </span>
            </button>

            <AdBanner />
          </div>
        )}
      </div>
    </div>
  );
}
