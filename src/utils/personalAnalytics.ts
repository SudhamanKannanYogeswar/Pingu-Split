import { Bill, Friend, Group, PinguState } from '../types/pingu';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  classifyBillCategory,
  ExpenseCategory,
} from './dashboardAnalytics';
import { calculateBillShares, getBillTotal, round2 } from './splitMath';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

export interface ParsedBillDate {
  year: number;
  monthIndex: number; // 0-11
  day: number; // 1-31
  monthKey: string; // YYYY-MM
  shortMonth: string;
  fullMonth: string;
}

export function parseBillDate(dateStr: string | undefined, createdAt?: number): ParsedBillDate {
  const fallbackDate =
    createdAt && Number.isFinite(createdAt) && createdAt > 0
      ? new Date(createdAt)
      : new Date();
  const fallbackYear = Number.isFinite(fallbackDate.getFullYear())
    ? fallbackDate.getFullYear()
    : new Date().getFullYear();

  const raw = (dateStr || '').trim();
  if (raw) {
    // Match "17 Dec 2026" or "14 Oct" or "Dec 17 2026"
    const dmy = raw.match(/^(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?/);
    if (dmy) {
      const day = Math.min(31, Math.max(1, parseInt(dmy[1], 10)));
      const monthIdx = MONTH_INDEX_MAP[dmy[2].toLowerCase()];
      const year = dmy[3] ? parseInt(dmy[3], 10) : fallbackYear;
      if (monthIdx !== undefined) {
        return {
          year,
          monthIndex: monthIdx,
          day,
          monthKey: `${year}-${String(monthIdx + 1).padStart(2, '0')}`,
          shortMonth: SHORT_MONTHS[monthIdx],
          fullMonth: FULL_MONTHS[monthIdx],
        };
      }
    }

    const mdy = raw.match(/^([A-Za-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?/);
    if (mdy) {
      const monthIdx = MONTH_INDEX_MAP[mdy[1].toLowerCase()];
      const day = Math.min(31, Math.max(1, parseInt(mdy[2], 10)));
      const year = mdy[3] ? parseInt(mdy[3], 10) : fallbackYear;
      if (monthIdx !== undefined) {
        return {
          year,
          monthIndex: monthIdx,
          day,
          monthKey: `${year}-${String(monthIdx + 1).padStart(2, '0')}`,
          shortMonth: SHORT_MONTHS[monthIdx],
          fullMonth: FULL_MONTHS[monthIdx],
        };
      }
    }

    const parsedNative = new Date(raw);
    if (!Number.isNaN(parsedNative.getTime())) {
      const year = parsedNative.getFullYear();
      const monthIndex = parsedNative.getMonth();
      const day = parsedNative.getDate();
      return {
        year,
        monthIndex,
        day,
        monthKey: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
        shortMonth: SHORT_MONTHS[monthIndex],
        fullMonth: FULL_MONTHS[monthIndex],
      };
    }
  }

  const year = fallbackDate.getFullYear();
  const monthIndex = fallbackDate.getMonth();
  const day = fallbackDate.getDate();
  return {
    year,
    monthIndex,
    day,
    monthKey: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
    shortMonth: SHORT_MONTHS[monthIndex],
    fullMonth: FULL_MONTHS[monthIndex],
  };
}

export interface PersonalMonthOption {
  key: string; // 'all' or 'YYYY-MM'
  shortLabel: string;
  fullLabel: string;
  year: number;
  monthIndex: number;
  billCount: number;
}

export function buildPersonalMonthOptions(bills: Bill[]): PersonalMonthOption[] {
  const byKey = new Map<string, PersonalMonthOption>();

  for (const bill of bills) {
    const parsed = parseBillDate(bill.date, bill.createdAt);
    const existing = byKey.get(parsed.monthKey);
    if (existing) {
      existing.billCount += 1;
    } else {
      byKey.set(parsed.monthKey, {
        key: parsed.monthKey,
        shortLabel: parsed.shortMonth,
        fullLabel: `${parsed.fullMonth} ${parsed.year}`,
        year: parsed.year,
        monthIndex: parsed.monthIndex,
        billCount: 1,
      });
    }
  }

  if (byKey.size === 0) {
    const now = new Date();
    const mIdx = now.getMonth();
    const yr = now.getFullYear();
    const key = `${yr}-${String(mIdx + 1).padStart(2, '0')}`;
    byKey.set(key, {
      key,
      shortLabel: SHORT_MONTHS[mIdx],
      fullLabel: `${FULL_MONTHS[mIdx]} ${yr}`,
      year: yr,
      monthIndex: mIdx,
      billCount: 0,
    });
  }

  const sortedMonths = Array.from(byKey.values()).sort((a, b) =>
    b.key.localeCompare(a.key)
  );

  // Return up to 4 most recent months plus an All Time fallback
  const recent = sortedMonths.slice(0, 4);
  return [
    ...recent,
    {
      key: 'all',
      shortLabel: 'All',
      fullLabel: 'All Months',
      year: new Date().getFullYear(),
      monthIndex: new Date().getMonth(),
      billCount: bills.length,
    },
  ];
}

export interface PersonalWeekBucket {
  weekKey: 'W1' | 'W2' | 'W3' | 'W4';
  label: string;
  paidAmount: number;
  shareAmount: number;
  groupTotal: number;
  billCount: number;
  paidBarPct: number;
  shareBarPct: number;
}

export interface PersonalHeatmapCell {
  key: string;
  dayNumber: number | null;
  dateLabel: string;
  totalAmount: number;
  yourShare: number;
  billCount: number;
  topBillTitle: string;
  topBillId?: string;
  intensity: 0 | 1 | 2 | 3;
}

export interface PersonalSquadVolume {
  friend: Friend;
  sharedVolume: number;
  billCount: number;
  barPct: number;
  barColorClass: string;
}

export interface PersonalMonthlyMetrics {
  monthKey: string;
  monthLabel: string;
  shortMonthLabel: string;
  billCount: number;
  totalGroupVolume: number;
  youPaidUpfront: number;
  yourActualShare: number;
  splitBackByFriends: number;
  prevMonthDeltaPct: number | null;
  prevMonthShortLabel: string | null;
  avgBillSize: number;
  avgYourShare: number;
  biggestSplit: {
    billId: string;
    title: string;
    groupName: string;
    total: number;
    yourShare: number;
  } | null;
  weekBuckets: PersonalWeekBucket[];
  trendLinePath: string;
  trendAreaPath: string;
  trendNodes: { x: number; y: number; weekKey: string; amount: number; isPeak: boolean }[];
  categoryBreakdown: {
    category: ExpenseCategory;
    label: string;
    shortLabel: string;
    icon: string;
    clayClass: string;
    iconTextClass: string;
    yourShare: number;
    groupVolume: number;
    pct: number;
    count: number;
  }[];
  topCategory: {
    label: string;
    shortLabel: string;
    yourShare: number;
    pct: number;
  };
  squadVolumes: PersonalSquadVolume[];
  heatmapCells: PersonalHeatmapCell[];
  defaultHeatmapKey: string;
  streakWeeks: number;
}

const SQUAD_BAR_CLASSES = ['bg-electric-lime', 'bg-frost-blue', 'bg-frost-lilac'];

export function computePersonalMonthlyMetrics(
  state: PinguState,
  selectedMonthKey: string
): PersonalMonthlyMetrics {
  const selfId = state.friends.find((f) => f.isSelf)?.id || state.friends[0]?.id || 'self';
  const groupsById = new Map<string, Group>(state.groups.map((g) => [g.id, g]));
  const friendsById = new Map<string, Friend>(state.friends.map((f) => [f.id, f]));

  const parsedBills = state.bills.map((bill) => ({
    bill,
    parsed: parseBillDate(bill.date, bill.createdAt),
    total: getBillTotal(bill),
    shares: calculateBillShares(bill),
  }));

  const scoped =
    selectedMonthKey === 'all'
      ? parsedBills
      : parsedBills.filter((entry) => entry.parsed.monthKey === selectedMonthKey);

  // Determine human-friendly labels
  let monthLabel = 'All Time';
  let shortMonthLabel = 'All';
  let targetYear = new Date().getFullYear();
  let targetMonthIdx = new Date().getMonth();

  if (selectedMonthKey !== 'all') {
    const [yrStr, moStr] = selectedMonthKey.split('-');
    const yr = parseInt(yrStr, 10);
    const mo = parseInt(moStr, 10) - 1;
    if (Number.isFinite(yr) && Number.isFinite(mo) && mo >= 0 && mo <= 11) {
      targetYear = yr;
      targetMonthIdx = mo;
      monthLabel = `${FULL_MONTHS[mo]} ${yr}`;
      shortMonthLabel = SHORT_MONTHS[mo];
    }
  } else if (parsedBills.length > 0) {
    const latest = [...parsedBills].sort((a, b) => b.bill.createdAt - a.bill.createdAt)[0];
    targetYear = latest.parsed.year;
    targetMonthIdx = latest.parsed.monthIndex;
  }

  let totalGroupVolume = 0;
  let youPaidUpfront = 0;
  let yourActualShare = 0;

  let biggestSplit: PersonalMonthlyMetrics['biggestSplit'] = null;

  const weekMap: Record<'W1' | 'W2' | 'W3' | 'W4', { paid: number; share: number; total: number; count: number }> = {
    W1: { paid: 0, share: 0, total: 0, count: 0 },
    W2: { paid: 0, share: 0, total: 0, count: 0 },
    W3: { paid: 0, share: 0, total: 0, count: 0 },
    W4: { paid: 0, share: 0, total: 0, count: 0 },
  };

  const catTotals: Record<ExpenseCategory, { share: number; volume: number; count: number }> = {
    food: { share: 0, volume: 0, count: 0 },
    stay: { share: 0, volume: 0, count: 0 },
    travel: { share: 0, volume: 0, count: 0 },
    fun: { share: 0, volume: 0, count: 0 },
  };

  const squadStats: Record<string, { volume: number; count: number }> = {};

  for (const entry of scoped) {
    const { bill, parsed, total, shares } = entry;
    const isSelfParticipant =
      bill.paidBy === selfId || bill.participantIds.includes(selfId) || (shares[selfId] || 0) > 0;

    if (!isSelfParticipant && selectedMonthKey !== 'all') {
      continue;
    }

    const myShare = round2(shares[selfId] || 0);
    const myPaid = bill.paidBy === selfId ? total : 0;

    totalGroupVolume = round2(totalGroupVolume + total);
    youPaidUpfront = round2(youPaidUpfront + myPaid);
    yourActualShare = round2(yourActualShare + myShare);

    const wKey: 'W1' | 'W2' | 'W3' | 'W4' =
      parsed.day <= 7 ? 'W1' : parsed.day <= 14 ? 'W2' : parsed.day <= 21 ? 'W3' : 'W4';
    weekMap[wKey].paid = round2(weekMap[wKey].paid + myPaid);
    weekMap[wKey].share = round2(weekMap[wKey].share + myShare);
    weekMap[wKey].total = round2(weekMap[wKey].total + total);
    weekMap[wKey].count += 1;

    const grp = groupsById.get(bill.groupId);
    const cat = classifyBillCategory(bill, grp);
    catTotals[cat].share = round2(catTotals[cat].share + myShare);
    catTotals[cat].volume = round2(catTotals[cat].volume + total);
    catTotals[cat].count += 1;

    if (!biggestSplit || total > biggestSplit.total) {
      biggestSplit = {
        billId: bill.id,
        title: bill.title || bill.merchant,
        groupName: grp?.name || 'Shared Split',
        total,
        yourShare: myShare,
      };
    }

    const coParticipants = new Set<string>([bill.paidBy, ...bill.participantIds]);
    coParticipants.delete(selfId);
    coParticipants.forEach((fId) => {
      if (!friendsById.has(fId)) return;
      if (!squadStats[fId]) squadStats[fId] = { volume: 0, count: 0 };
      squadStats[fId].volume = round2(squadStats[fId].volume + total);
      squadStats[fId].count += 1;
    });
  }

  const splitBackByFriends = Math.max(0, round2(youPaidUpfront - yourActualShare));

  // Previous month delta calculation with fallback
  let prevMonthDeltaPct: number | null = null;
  let prevMonthShortLabel: string | null = null;
  if (selectedMonthKey !== 'all') {
    const prevDate = new Date(targetYear, targetMonthIdx - 1, 1);
    const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const prevShort = SHORT_MONTHS[prevDate.getMonth()];
    const prevShareTotal = parsedBills
      .filter((e) => e.parsed.monthKey === prevKey)
      .reduce((sum, e) => sum + round2(e.shares[selfId] || 0), 0);
    if (prevShareTotal > 0) {
      prevMonthDeltaPct = Math.round(((yourActualShare - prevShareTotal) / prevShareTotal) * 100);
      prevMonthShortLabel = prevShort;
    }
  }

  // Week buckets + Grouped Vertical Bar chart + SVG Smooth Trend Curve
  const weekOrder: ('W1' | 'W2' | 'W3' | 'W4')[] = ['W1', 'W2', 'W3', 'W4'];
  const maxPaidOrShare = Math.max(
    1,
    ...weekOrder.map((wk) => Math.max(weekMap[wk].paid, weekMap[wk].share))
  );

  const weekBuckets: PersonalWeekBucket[] = weekOrder.map((wk) => {
    const item = weekMap[wk];
    return {
      weekKey: wk,
      label: wk,
      paidAmount: item.paid,
      shareAmount: item.share,
      groupTotal: item.total,
      billCount: item.count,
      paidBarPct: item.paid > 0 ? Math.max(10, Math.round((item.paid / maxPaidOrShare) * 100)) : 4,
      shareBarPct: item.share > 0 ? Math.max(10, Math.round((item.share / maxPaidOrShare) * 100)) : 4,
    };
  });

  // Build smooth SVG trend path (320x110 viewBox)
  const xs = [16, 112, 208, 304];
  const weekSpendValues = weekBuckets.map((w) => (w.shareAmount > 0 ? w.shareAmount : w.groupTotal));
  const maxWeekSpend = Math.max(1, ...weekSpendValues);
  const peakWeekSpend = Math.max(...weekSpendValues);

  const trendNodes = weekBuckets.map((w, idx) => {
    const amt = weekSpendValues[idx];
    const ratio = maxWeekSpend > 0 ? amt / maxWeekSpend : 0;
    const y = amt > 0 ? Math.round(82 - ratio * 64) : 86;
    return {
      x: xs[idx],
      y,
      weekKey: w.weekKey,
      amount: amt,
      isPeak: peakWeekSpend > 0 && amt === peakWeekSpend,
    };
  });

  let trendLinePath = `M ${trendNodes[0].x} ${trendNodes[0].y}`;
  for (let i = 0; i < trendNodes.length - 1; i++) {
    const curr = trendNodes[i];
    const next = trendNodes[i + 1];
    const midX = (curr.x + next.x) / 2;
    trendLinePath += ` C ${midX} ${curr.y}, ${midX} ${next.y}, ${next.x} ${next.y}`;
  }
  const trendAreaPath = `${trendLinePath} L ${trendNodes[trendNodes.length - 1].x} 100 L ${trendNodes[0].x} 100 Z`;

  // Category breakdown (share-weighted with clean fallback)
  const baseShareDenominator = yourActualShare > 0 ? yourActualShare : Math.max(1, totalGroupVolume);
  const categoryBreakdown = CATEGORY_ORDER.map((cat) => {
    const meta = CATEGORY_META[cat];
    const metricVal = yourActualShare > 0 ? catTotals[cat].share : catTotals[cat].volume;
    const pct =
      totalGroupVolume > 0 ? Math.round((metricVal / baseShareDenominator) * 100) : 0;
    return {
      category: cat,
      label: cat === 'stay' ? 'Flat & Stay' : cat === 'travel' ? 'Trips' : meta.shortLabel,
      shortLabel: cat === 'stay' ? 'Flat' : cat === 'travel' ? 'Trips' : meta.shortLabel,
      icon: cat === 'stay' ? 'home' : cat === 'travel' ? 'flight_takeoff' : cat === 'food' ? 'fastfood' : 'celebration',
      clayClass: meta.clayClass,
      iconTextClass: meta.iconTextClass,
      yourShare: catTotals[cat].share,
      groupVolume: catTotals[cat].volume,
      pct,
      count: catTotals[cat].count,
    };
  });

  const sortedCats = [...categoryBreakdown].sort((a, b) => b.yourShare - a.yourShare);
  const topCat = sortedCats[0];

  // Squadmates horizontal progress bars
  const sortedSquad = Object.entries(squadStats)
    .map(([fId, data]) => ({
      friend: friendsById.get(fId)!,
      sharedVolume: data.volume,
      billCount: data.count,
    }))
    .filter((s) => Boolean(s.friend))
    .sort((a, b) => b.sharedVolume - a.sharedVolume)
    .slice(0, 4);

  const maxSquadVol = Math.max(1, ...sortedSquad.map((s) => s.sharedVolume));
  const squadVolumes: PersonalSquadVolume[] = sortedSquad.map((s, idx) => ({
    ...s,
    barPct: Math.max(12, Math.round((s.sharedVolume / maxSquadVol) * 100)),
    barColorClass: SQUAD_BAR_CLASSES[idx % SQUAD_BAR_CLASSES.length],
  }));

  // 7-column calendar heatmap for targetYear / targetMonthIdx
  const daysInMonth = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
  const firstDayJs = new Date(targetYear, targetMonthIdx, 1).getDay(); // 0=Sun..6=Sat
  const mondayOffset = (firstDayJs + 6) % 7;

  const dayTotals = new Map<
    number,
    { total: number; share: number; count: number; topTitle: string; topId?: string; topAmt: number }
  >();
  for (const entry of parsedBills) {
    if (
      entry.parsed.year === targetYear &&
      entry.parsed.monthIndex === targetMonthIdx
    ) {
      const d = Math.min(daysInMonth, Math.max(1, entry.parsed.day));
      const curr = dayTotals.get(d) || {
        total: 0,
        share: 0,
        count: 0,
        topTitle: '',
        topAmt: -1,
      };
      const share = round2(entry.shares[selfId] || 0);
      curr.total = round2(curr.total + entry.total);
      curr.share = round2(curr.share + share);
      curr.count += 1;
      if (entry.total > curr.topAmt) {
        curr.topAmt = entry.total;
        curr.topTitle = entry.bill.title || entry.bill.merchant;
        curr.topId = entry.bill.id;
      }
      dayTotals.set(d, curr);
    }
  }

  const maxDayTotal = Math.max(
    1,
    ...Array.from(dayTotals.values()).map((d) => d.total)
  );

  const heatmapCells: PersonalHeatmapCell[] = [];
  for (let i = 0; i < mondayOffset; i++) {
    heatmapCells.push({
      key: `pad-${i}`,
      dayNumber: null,
      dateLabel: '',
      totalAmount: 0,
      yourShare: 0,
      billCount: 0,
      topBillTitle: '',
      intensity: 0,
    });
  }

  let latestActiveCellKey = `day-1`;
  for (let d = 1; d <= daysInMonth; d++) {
    const info = dayTotals.get(d);
    const totalAmount = info?.total || 0;
    const ratio = totalAmount > 0 ? totalAmount / maxDayTotal : 0;
    const intensity: 0 | 1 | 2 | 3 =
      totalAmount <= 0 ? 0 : ratio >= 0.72 ? 3 : ratio >= 0.35 ? 2 : 1;
    const cellKey = `day-${d}`;
    if (totalAmount > 0) {
      latestActiveCellKey = cellKey;
    }
    heatmapCells.push({
      key: cellKey,
      dayNumber: d,
      dateLabel: `${SHORT_MONTHS[targetMonthIdx]} ${d}`,
      totalAmount,
      yourShare: info?.share || 0,
      billCount: info?.count || 0,
      topBillTitle: info?.topTitle || 'No splits',
      topBillId: info?.topId,
      intensity,
    });
  }

  const activeWeeks = weekBuckets.filter((w) => w.billCount > 0).length;

  return {
    monthKey: selectedMonthKey,
    monthLabel,
    shortMonthLabel,
    billCount: scoped.length,
    totalGroupVolume,
    youPaidUpfront,
    yourActualShare,
    splitBackByFriends,
    prevMonthDeltaPct,
    prevMonthShortLabel,
    avgBillSize: scoped.length > 0 ? round2(totalGroupVolume / scoped.length) : 0,
    avgYourShare: scoped.length > 0 ? round2(yourActualShare / scoped.length) : 0,
    biggestSplit,
    weekBuckets,
    trendLinePath,
    trendAreaPath,
    trendNodes,
    categoryBreakdown,
    topCategory: {
      label: topCat?.label || 'Food',
      shortLabel: topCat?.shortLabel || 'Food',
      yourShare: topCat?.yourShare || 0,
      pct: topCat?.pct || 0,
    },
    squadVolumes,
    heatmapCells,
    defaultHeatmapKey: latestActiveCellKey,
    streakWeeks: Math.max(activeWeeks, scoped.length > 0 ? 1 : 0),
  };
}
