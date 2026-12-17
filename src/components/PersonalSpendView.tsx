import { useMemo, useState } from 'react';
import { PinguState } from '../types/pingu';
import { triggerHaptic } from '../utils/mobileFeedback';
import {
  buildPersonalMonthOptions,
  computePersonalMonthlyMetrics,
} from '../utils/personalAnalytics';
import { formatINR } from '../utils/splitMath';
import { Avatar } from './Avatar';
import { PinguMascot } from './PinguMascot';

interface PersonalSpendViewProps {
  state: PinguState;
  onSelectBill: (billId: string) => void;
  onOpenAddBill: () => void;
  onOpenNewTrip: () => void;
}

export function PersonalSpendView({
  state,
  onSelectBill,
  onOpenAddBill,
  onOpenNewTrip,
}: PersonalSpendViewProps) {
  const monthOptions = useMemo(
    () => buildPersonalMonthOptions(state.bills),
    [state.bills]
  );

  const [visualMode, setVisualMode] = useState<'bento' | 'ledger'>('bento');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(
    () => monthOptions[0]?.key || 'all'
  );
  const [selectedWeekKey, setSelectedWeekKey] = useState<'W1' | 'W2' | 'W3' | 'W4' | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  // Graceful fallback if selected month no longer exists in options
  const activeMonthKey = monthOptions.some((m) => m.key === selectedMonthKey)
    ? selectedMonthKey
    : monthOptions[0]?.key || 'all';

  const metrics = useMemo(
    () => computePersonalMonthlyMetrics(state, activeMonthKey),
    [state, activeMonthKey]
  );

  const activeHeatmapCell = useMemo(() => {
    const validCells = metrics.heatmapCells.filter((c) => c.dayNumber !== null);
    if (validCells.length === 0) return null;
    return (
      validCells.find((c) => c.key === selectedDayKey) ||
      validCells.find((c) => c.key === metrics.defaultHeatmapKey) ||
      validCells[0]
    );
  }, [metrics.heatmapCells, metrics.defaultHeatmapKey, selectedDayKey]);

  const activeWeekBucket = useMemo(() => {
    if (!selectedWeekKey) {
      return (
        [...metrics.weekBuckets].sort((a, b) => b.shareAmount - a.shareAmount)[0] ||
        metrics.weekBuckets[0]
      );
    }
    return (
      metrics.weekBuckets.find((w) => w.weekKey === selectedWeekKey) ||
      metrics.weekBuckets[0]
    );
  }, [metrics.weekBuckets, selectedWeekKey]);

  const latestPopulatedMonth = monthOptions.find(
    (m) => m.key !== 'all' && m.billCount > 0
  );

  // Ring geometry for Category Ring in Dark Bento (r=38 -> circumference ≈ 238.76)
  const catRingCirc = 238.76;
  const topCatArc = Math.max(0, Math.round((metrics.topCategory.pct / 100) * catRingCirc));
  const secondCatPct = metrics.categoryBreakdown[1]?.pct || 0;
  const secondCatArc = Math.max(0, Math.round((secondCatPct / 100) * catRingCirc));

  if (state.bills.length === 0) {
    return (
      <div className="bg-surface-card rounded-[24px] p-6 border border-outline text-center flex flex-col items-center gap-3 my-2">
        <PinguMascot
          mood="sleepy"
          sizeClass="w-20 h-20"
          roundedClass="rounded-2xl"
          className="border border-outline"
          bubblePlacement="top"
          fallbackIcon="insights"
        />
        <div>
          <h2 className="font-title text-base font-bold text-on-surface">
            No personal spend tracked yet
          </h2>
          <p className="font-body text-xs text-on-surface-muted mt-1 max-w-xs">
            Add or scan a bill to track your personal share, weekly trends, and daily spending heatmap here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenNewTrip}
            className="px-4 py-2.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold cursor-pointer"
          >
            + New Group
          </button>
          <button
            type="button"
            onClick={onOpenAddBill}
            className="px-4 py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
          >
            + Add Bill
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {/* Sub-mode Toggle: Dark Bento (Insights) vs Light & Heatmap (Ledger) */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          role="tablist"
          aria-label="Personal dashboard theme"
          className="bg-surface-container rounded-full p-1 inline-grid grid-cols-2 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={visualMode === 'bento'}
            onClick={() => {
              triggerHaptic('light');
              setVisualMode('bento');
            }}
            className={`px-3.5 py-1.5 rounded-full font-label text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              visualMode === 'bento'
                ? 'bg-charcoal text-electric-lime'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Dark Bento
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={visualMode === 'ledger'}
            onClick={() => {
              triggerHaptic('light');
              setVisualMode('ledger');
            }}
            className={`px-3.5 py-1.5 rounded-full font-label text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              visualMode === 'ledger'
                ? 'bg-charcoal text-electric-lime'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Heatmap &amp; Ledger
          </button>
        </div>

        {/* Month Switcher */}
        <div className="flex items-center gap-1 bg-surface-card border border-outline rounded-full p-1 overflow-x-auto no-scrollbar max-w-full">
          {monthOptions.map((opt) => {
            const active = activeMonthKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setSelectedMonthKey(opt.key);
                  setSelectedDayKey(null);
                  setSelectedWeekKey(null);
                }}
                className={`px-2.5 py-1 rounded-full font-label text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-electric-lime text-on-electric-lime'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty Selected Month Fallback */}
      {metrics.billCount === 0 && (
        <div className="bg-surface-card rounded-[20px] p-4 border border-outline flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-title text-sm font-bold text-on-surface">
              No splits in {metrics.monthLabel}
            </p>
            <p className="font-body text-xs text-on-surface-muted">
              Switch to a month with activity or view all-time totals.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {latestPopulatedMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonthKey(latestPopulatedMonth.key)}
                className="px-3 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
              >
                Jump to {latestPopulatedMonth.shortLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedMonthKey('all')}
              className="px-3 py-1.5 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold cursor-pointer"
            >
              All Time
            </button>
          </div>
        </div>
      )}

      {visualMode === 'bento' ? (
        /* ==================== MONTHLY SPENDING — DARK BENTO ==================== */
        <div className="bg-charcoal text-on-charcoal rounded-[28px] p-4 sm:p-5 shadow-md flex flex-col gap-4">
          {/* Dark Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <PinguMascot
                mood="squadMvp"
                sizeClass="w-11 h-11"
                roundedClass="rounded-full"
                className="border border-electric-lime/40 shrink-0"
                bubblePlacement="bottom-start"
              />
              <div className="min-w-0">
                <span className="font-body text-xs text-electric-lime block">
                  Monthly Pulse
                </span>
                <h2 className="font-headline text-lg font-bold text-on-charcoal truncate">
                  Spending Insights
                </h2>
              </div>
            </div>

            <span className="px-2.5 py-1 rounded-full bg-white/10 font-mono text-[11px] font-semibold text-electric-lime shrink-0">
              {metrics.shortMonthLabel}
            </span>
          </div>

          {/* Total Monthly Spend + Smooth Weekly Trend Area Chart */}
          <section
            aria-label="Monthly spending trend"
            className="bg-white/10 border border-outline/20 rounded-[22px] p-4 flex flex-col gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-body text-xs text-outline">
                  Your share in {metrics.monthLabel}
                </span>
                <p className="font-display text-[28px] leading-9 font-extrabold text-on-charcoal tabular-nums mt-0.5">
                  {formatINR(metrics.yourActualShare)}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold tabular-nums shrink-0">
                <span className="material-symbols-outlined text-sm" aria-hidden="true">
                  {metrics.prevMonthDeltaPct !== null && metrics.prevMonthDeltaPct <= 0
                    ? 'trending_down'
                    : 'trending_up'}
                </span>
                <span>
                  {metrics.prevMonthDeltaPct !== null
                    ? `${Math.abs(metrics.prevMonthDeltaPct)}% vs ${metrics.prevMonthShortLabel}`
                    : `${metrics.billCount} bill${metrics.billCount === 1 ? '' : 's'}`}
                </span>
              </span>
            </div>

            {/* SVG Smooth Weekly Trend Area Chart */}
            <div className="flex flex-col gap-1.5">
              <svg
                viewBox="0 0 320 110"
                className="w-full h-28 overflow-visible"
                aria-label="Weekly spending trend chart"
              >
                <defs>
                  <linearGradient id="personalLimeAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A3E635" stopOpacity="0.38" />
                    <stop offset="100%" stopColor="#A3E635" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <line
                  x1="0"
                  y1="25"
                  x2="320"
                  y2="25"
                  stroke="#DDE6CB"
                  strokeOpacity="0.12"
                  strokeDasharray="4 4"
                />
                <line
                  x1="0"
                  y1="60"
                  x2="320"
                  y2="60"
                  stroke="#DDE6CB"
                  strokeOpacity="0.12"
                  strokeDasharray="4 4"
                />
                <line
                  x1="0"
                  y1="95"
                  x2="320"
                  y2="95"
                  stroke="#DDE6CB"
                  strokeOpacity="0.12"
                  strokeDasharray="4 4"
                />

                <path d={metrics.trendAreaPath} fill="url(#personalLimeAreaGrad)" />
                <path
                  d={metrics.trendLinePath}
                  fill="none"
                  stroke="#A3E635"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />

                {metrics.trendNodes.map((node) => {
                  const selected = activeWeekBucket?.weekKey === node.weekKey;
                  return (
                    <circle
                      key={node.weekKey}
                      cx={node.x}
                      cy={node.y}
                      r={selected || node.isPeak ? 6 : 5}
                      fill={selected || node.isPeak ? '#A3E635' : '#111413'}
                      stroke={selected || node.isPeak ? '#111413' : '#A3E635'}
                      strokeWidth="2.5"
                      className="cursor-pointer"
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedWeekKey(node.weekKey as 'W1' | 'W2' | 'W3' | 'W4');
                      }}
                    />
                  );
                })}
              </svg>

              <div className="grid grid-cols-4 gap-1">
                {metrics.weekBuckets.map((wb, idx) => {
                  const val = wb.shareAmount > 0 ? wb.shareAmount : wb.groupTotal;
                  const active = activeWeekBucket?.weekKey === wb.weekKey;
                  const compact =
                    val >= 1000 ? `₹${(val / 1000).toFixed(1)}k` : formatINR(val);
                  return (
                    <button
                      key={wb.weekKey}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedWeekKey(wb.weekKey);
                      }}
                      className={`py-1 px-1 rounded-lg font-mono text-[11px] font-semibold tabular-nums text-center cursor-pointer transition-colors ${
                        active || metrics.trendNodes[idx]?.isPeak
                          ? 'text-electric-lime bg-white/10'
                          : 'text-outline hover:text-on-charcoal'
                      }`}
                    >
                      {wb.weekKey} • {compact}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Bento Grid: Category Ring + Stacked Quick Stats */}
          <section
            aria-label="Category breakdown bento"
            className="grid grid-cols-2 gap-3 items-stretch"
          >
            {/* Left Bento: Category Ring */}
            <article className="bg-white/10 border border-outline/20 rounded-[22px] p-4 flex flex-col justify-between gap-2.5">
              <h3 className="font-title text-sm font-bold text-on-charcoal">
                Top Category
              </h3>
              <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                <svg
                  viewBox="0 0 100 100"
                  className="w-24 h-24 -rotate-90"
                  aria-label="Category ring"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="#DDE6CB"
                    strokeOpacity="0.15"
                    strokeWidth="12"
                  />
                  {topCatArc > 0 && (
                    <circle
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      stroke="#A3E635"
                      strokeWidth="12"
                      strokeDasharray={`${topCatArc} ${catRingCirc}`}
                      strokeLinecap="round"
                    />
                  )}
                  {secondCatArc > 0 && (
                    <circle
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      stroke="#E0F2FE"
                      strokeWidth="12"
                      strokeDasharray={`${secondCatArc} ${catRingCirc}`}
                      strokeDashoffset={-(topCatArc + 6)}
                      strokeLinecap="round"
                    />
                  )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-title text-base font-bold text-electric-lime tabular-nums">
                    {metrics.topCategory.pct}%
                  </span>
                  <span className="font-body text-[11px] text-outline">
                    {metrics.topCategory.shortLabel}
                  </span>
                </div>
              </div>
              <p className="font-body text-xs text-outline text-center tabular-nums">
                {formatINR(metrics.topCategory.yourShare)} personal share
              </p>
            </article>

            {/* Right Bento: Stacked Mini Cards */}
            <div className="flex flex-col gap-3">
              <button
                type="button"
                disabled={!metrics.biggestSplit}
                onClick={() => metrics.biggestSplit && onSelectBill(metrics.biggestSplit.billId)}
                className="bg-electric-lime text-on-electric-lime rounded-[22px] p-3.5 flex-1 flex flex-col justify-between text-left transition-transform active:scale-95 cursor-pointer disabled:opacity-70"
              >
                <span className="font-label text-xs font-bold">Biggest Split</span>
                <div className="min-w-0">
                  <p className="font-headline text-lg font-bold tabular-nums">
                    {metrics.biggestSplit ? formatINR(metrics.biggestSplit.total) : '₹0'}
                  </p>
                  <p className="font-body text-xs truncate">
                    {metrics.biggestSplit?.title || 'No splits yet'}
                  </p>
                </div>
              </button>

              <article className="bg-white/10 border border-outline/20 rounded-[22px] p-3.5 flex-1 flex flex-col justify-between">
                <span className="font-label text-xs font-bold text-outline">
                  Avg Your Share
                </span>
                <div>
                  <p className="font-headline text-lg font-bold text-on-charcoal tabular-nums">
                    {formatINR(metrics.avgYourShare)}
                  </p>
                  <p className="font-body text-xs text-electric-lime tabular-nums">
                    {metrics.billCount} bill{metrics.billCount === 1 ? '' : 's'} tracked
                  </p>
                </div>
              </article>
            </div>
          </section>

          {/* Most Split With Horizontal Progress Bars */}
          <section
            aria-label="Most split with squadmates"
            className="bg-white/10 border border-outline/20 rounded-[22px] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-title text-sm font-bold text-on-charcoal">
                Most Split With
              </h3>
              <span className="font-label text-xs font-bold text-electric-lime">
                {metrics.shortMonthLabel} Squad
              </span>
            </div>

            {metrics.squadVolumes.length === 0 ? (
              <p className="font-body text-xs text-outline py-2">
                Split a bill with friends to see who you team up with most.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {metrics.squadVolumes.map((row) => (
                  <div key={row.friend.id} className="flex items-center gap-2.5">
                    <Avatar friend={row.friend} sizeClass="w-8 h-8" />
                    <div className="flex-1 min-w-0 flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-xs font-bold text-on-charcoal truncate">
                          {row.friend.name}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-electric-lime tabular-nums shrink-0">
                          {formatINR(row.sharedVolume)} • {row.billCount} bill
                          {row.billCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.barColorClass}`}
                          style={{ width: `${row.barPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* ==================== MONTHLY SPENDING — LIGHT & HEATMAP ==================== */
        <div className="flex flex-col gap-4">
          {/* Light Header Strip */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <PinguMascot
                mood="cheer"
                sizeClass="w-11 h-11"
                roundedClass="rounded-full"
                className="bg-surface-container border border-outline shrink-0"
                bubblePlacement="bottom-start"
              />
              <div className="min-w-0">
                <span className="font-body text-xs text-on-surface-muted block truncate">
                  {metrics.monthLabel}
                </span>
                <h2 className="font-headline text-lg font-bold text-on-surface truncate">
                  Monthly Ledger
                </h2>
              </div>
            </div>

            <span className="px-3 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shrink-0 whitespace-nowrap">
              {metrics.streakWeeks}-Week Streak
            </span>
          </div>

          {/* Summary Banner: You Paid Upfront vs Your Actual Share */}
          <section
            aria-label="Monthly balance comparison"
            className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm grid grid-cols-2 gap-4"
          >
            <div className="flex flex-col gap-1">
              <span className="font-body text-xs text-on-surface-muted">
                You paid upfront
              </span>
              <p className="font-headline text-xl font-bold text-on-surface tabular-nums">
                {formatINR(metrics.youPaidUpfront)}
              </p>
              <span className="font-label text-xs font-bold text-success tabular-nums">
                Across {metrics.billCount} bill{metrics.billCount === 1 ? '' : 's'}
              </span>
            </div>
            <div className="flex flex-col gap-1 border-l border-outline pl-4">
              <span className="font-body text-xs text-on-surface-muted">
                Your actual share
              </span>
              <p className="font-headline text-xl font-bold text-on-surface tabular-nums">
                {formatINR(metrics.yourActualShare)}
              </p>
              <span className="font-label text-xs font-bold text-on-frost-blue tabular-nums">
                {formatINR(metrics.splitBackByFriends)} split back
              </span>
            </div>
          </section>

          {/* Interactive Daily Spending Heatmap (7-col Calendar Grid) */}
          <section
            aria-label="Daily spending heatmap"
            className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-title text-base font-bold text-on-surface-card">
                  Daily Spend Heatmap
                </h3>
                <p className="font-body text-xs text-on-surface-muted tabular-nums truncate">
                  {activeHeatmapCell
                    ? `${activeHeatmapCell.dateLabel}: ${formatINR(
                        activeHeatmapCell.totalAmount
                      )} (${activeHeatmapCell.topBillTitle})`
                    : 'Tap any date to inspect'}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0 pt-1">
                <span className="w-2.5 h-2.5 rounded-[4px] bg-surface-container" />
                <span className="w-2.5 h-2.5 rounded-[4px] bg-electric-lime/50" />
                <span className="w-2.5 h-2.5 rounded-[4px] bg-electric-lime" />
                <span className="w-2.5 h-2.5 rounded-[4px] bg-charcoal" />
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 pt-1" role="grid" aria-label="Daily spending calendar">
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, idx) => (
                <span
                  key={`${d}-${idx}`}
                  className="font-mono text-[11px] font-semibold text-on-surface-muted text-center"
                >
                  {d}
                </span>
              ))}

              {metrics.heatmapCells.map((cell) => {
                if (cell.dayNumber === null) {
                  return <div key={cell.key} className="h-8" />;
                }
                const isSelected = activeHeatmapCell?.key === cell.key;
                const toneClass =
                  cell.intensity === 3
                    ? 'bg-charcoal text-electric-lime'
                    : cell.intensity === 2
                    ? 'bg-electric-lime text-on-electric-lime'
                    : cell.intensity === 1
                    ? 'bg-electric-lime/50 text-on-surface'
                    : 'bg-surface-container text-on-surface-muted';

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedDayKey(cell.key);
                    }}
                    className={`h-8 rounded-[8px] font-mono text-xs font-semibold tabular-nums cursor-pointer transition-all ${toneClass} ${
                      isSelected ? 'ring-2 ring-electric-lime ring-offset-1' : ''
                    }`}
                  >
                    {cell.dayNumber}
                  </button>
                );
              })}
            </div>

            {activeHeatmapCell?.topBillId && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline">
                <span className="font-body text-xs text-on-surface-muted truncate">
                  Your share: <strong className="text-on-surface">{formatINR(activeHeatmapCell.yourShare)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onSelectBill(activeHeatmapCell.topBillId!)}
                  className="px-3 py-1 rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold cursor-pointer shrink-0"
                >
                  Inspect Bill →
                </button>
              </div>
            )}
          </section>

          {/* Grouped Vertical Bar Chart: Paid vs. Your Share */}
          <section
            aria-label="Weekly paid versus share chart"
            className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-title text-base font-bold text-on-surface-card">
                Paid vs. Your Share
              </h3>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 font-label text-xs font-bold text-on-surface">
                  <span className="w-2.5 h-2.5 rounded-full bg-charcoal" /> Paid
                </span>
                <span className="flex items-center gap-1 font-label text-xs font-bold text-on-surface-muted">
                  <span className="w-2.5 h-2.5 rounded-full bg-electric-lime" /> Share
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 items-end h-32 pt-2 border-b border-outline pb-2">
              {metrics.weekBuckets.map((wb) => {
                const selected = activeWeekBucket?.weekKey === wb.weekKey;
                return (
                  <button
                    key={wb.weekKey}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedWeekKey(wb.weekKey);
                    }}
                    className="flex flex-col items-center gap-1 h-full justify-end cursor-pointer"
                  >
                    <div className="flex items-end gap-1.5 h-24">
                      <div
                        className="w-4 rounded-t-[6px] bg-charcoal transition-all duration-300"
                        style={{ height: `${wb.paidBarPct}%` }}
                      />
                      <div
                        className="w-4 rounded-t-[6px] bg-electric-lime transition-all duration-300"
                        style={{ height: `${wb.shareBarPct}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        selected ? 'text-on-surface underline' : 'text-on-surface-muted'
                      }`}
                    >
                      {wb.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeWeekBucket && (
              <p className="font-body text-xs text-on-surface-muted tabular-nums text-center">
                {activeWeekBucket.weekKey}: Paid{' '}
                <strong className="text-on-surface">
                  {formatINR(activeWeekBucket.paidAmount)}
                </strong>{' '}
                · Your share{' '}
                <strong className="text-success">
                  {formatINR(activeWeekBucket.shareAmount)}
                </strong>
              </p>
            )}
          </section>

          {/* Claymorphic Category Cards (Food, Trips, Flat) */}
          <section aria-label="Spending by category" className="grid grid-cols-3 gap-2">
            {metrics.categoryBreakdown.slice(0, 3).map((cat) => (
              <article
                key={cat.category}
                className="bg-surface-card rounded-[20px] p-3 border border-outline flex flex-col items-center text-center gap-1"
              >
                <div
                  className={`w-10 h-10 rounded-[14px] ${cat.clayClass} flex items-center justify-center`}
                >
                  <span
                    className={`material-symbols-outlined text-xl ${cat.iconTextClass}`}
                    aria-hidden="true"
                  >
                    {cat.icon}
                  </span>
                </div>
                <span className="font-label text-xs font-bold text-on-surface-muted">
                  {cat.shortLabel}
                </span>
                <span className="font-title text-sm font-bold text-on-surface tabular-nums">
                  {formatINR(cat.yourShare > 0 ? cat.yourShare : cat.groupVolume)}
                </span>
              </article>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
