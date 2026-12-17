import { Bill, Friend, Group, PinguState, SplitMode } from '../types/pingu';
import {
  calculateBillShares,
  computeGroupSettlement,
  getBillTotal,
  round2,
} from './splitMath';

export type ExpenseCategory = 'food' | 'stay' | 'travel' | 'fun';

export interface CategoryMeta {
  id: ExpenseCategory;
  label: string;
  shortLabel: string;
  icon: string;
  barClass: string;
  dotClass: string;
  clayClass: string;
  iconTextClass: string;
  hex: string;
}

export const CATEGORY_META: Record<ExpenseCategory, CategoryMeta> = {
  food: {
    id: 'food',
    label: 'Food & Chai',
    shortLabel: 'Food',
    icon: 'restaurant',
    barClass: 'bg-electric-lime',
    dotClass: 'bg-electric-lime',
    clayClass: 'clay-lime',
    iconTextClass: 'text-on-electric-lime',
    hex: '#A3E635',
  },
  stay: {
    id: 'stay',
    label: 'Stays & Flat',
    shortLabel: 'Stay',
    icon: 'villa',
    barClass: 'bg-frost-blue',
    dotClass: 'bg-frost-blue',
    clayClass: 'clay-blue',
    iconTextClass: 'text-on-frost-blue',
    hex: '#7DD3FC',
  },
  travel: {
    id: 'travel',
    label: 'Travel & Fuel',
    shortLabel: 'Travel',
    icon: 'two_wheeler',
    barClass: 'bg-frost-lilac',
    dotClass: 'bg-frost-lilac',
    clayClass: 'clay-lilac',
    iconTextClass: 'text-on-frost-lilac',
    hex: '#D8B4FE',
  },
  fun: {
    id: 'fun',
    label: 'Fun & Other',
    shortLabel: 'Fun',
    icon: 'celebration',
    barClass: 'bg-warning-soft',
    dotClass: 'bg-warning-soft',
    clayClass: 'bg-warning-soft border border-outline',
    iconTextClass: 'text-on-warning-soft',
    hex: '#FDBA74',
  },
};

export const CATEGORY_ORDER: ExpenseCategory[] = ['food', 'stay', 'travel', 'fun'];

export function classifyBillCategory(bill: Bill, group?: Group): ExpenseCategory {
  const haystack = [
    bill.title,
    bill.merchant,
    group?.name || '',
    ...bill.items.map((i) => i.name),
  ]
    .join(' ')
    .toLowerCase();

  if (
    /\b(hotel|villa|airbnb|stay|hostel|room|rent|flat|wifi|maid|electricity|water|maintenance|deposit|resort|cottage)\b/.test(
      haystack
    )
  ) {
    return 'stay';
  }
  if (
    /\b(uber|ola|rapido|scooter|activa|bike|fuel|petrol|diesel|cab|taxi|flight|train|bus|ferry|toll|parking|metro|auto|trip|roadtrip)\b/.test(
      haystack
    )
  ) {
    return 'travel';
  }
  if (
    /\b(zomato|swiggy|cafe|shack|restaurant|dinner|lunch|breakfast|brunch|pizza|pasta|burger|chai|samosa|coffee|boba|drink|bar|bakery|grocer|blinkit|zepto|instamart|biryani|fries|thali|paneer|food|snack|truffles|artjuna|curlies)\b/.test(
      haystack
    )
  ) {
    return 'food';
  }
  if (group?.icon === 'home') return 'stay';
  if (group?.icon === 'lunch_dining') return 'food';
  if (group?.icon === 'beach_access') return 'travel';
  return 'fun';
}

export interface CategorySlice {
  category: ExpenseCategory;
  meta: CategoryMeta;
  amount: number;
  pct: number;
  count: number;
}

export interface MemberContributionBar {
  friend: Friend;
  paidAmount: number;
  shareAmount: number;
  netBalance: number;
  barPct: number;
  shareMarkerPct: number;
  isMvp: boolean;
}

export interface TimelineBarPoint {
  billId: string;
  groupId: string;
  title: string;
  shortLabel: string;
  dateLabel: string;
  amount: number;
  heightPct: number;
  category: ExpenseCategory;
  payerName: string;
}

export interface EnrichedBillRow {
  bill: Bill;
  groupName: string;
  category: ExpenseCategory;
  total: number;
  payer: Friend | undefined;
  selfShare: number;
  selfLent: number;
  isGroupSettled: boolean;
}

export interface SplitMethodBreakdown {
  mode: SplitMode;
  label: string;
  count: number;
  amount: number;
  pct: number;
}

export interface SpendDashboardMetrics {
  scopeLabel: string;
  totalSpent: number;
  avgPerPerson: number;
  billCount: number;
  memberCount: number;
  settledAmount: number;
  pendingAmount: number;
  settledPct: number;
  pendingTransfersCount: number;
  ocrCount: number;
  manualCount: number;
  categoryMix: CategorySlice[];
  memberContributions: MemberContributionBar[];
  timelineBars: TimelineBarPoint[];
  splitModes: SplitMethodBreakdown[];
  billRows: EnrichedBillRow[];
  groupSpendBars: {
    group: Group;
    totalSpent: number;
    pendingAmount: number;
    settledPct: number;
    barPct: number;
    isSettled: boolean;
  }[];
}

function buildCategoryMix(
  bills: Bill[],
  groupsById: Map<string, Group>,
  totalSpent: number
): CategorySlice[] {
  const sums: Record<ExpenseCategory, { amount: number; count: number }> = {
    food: { amount: 0, count: 0 },
    stay: { amount: 0, count: 0 },
    travel: { amount: 0, count: 0 },
    fun: { amount: 0, count: 0 },
  };

  for (const bill of bills) {
    const cat = classifyBillCategory(bill, groupsById.get(bill.groupId));
    sums[cat].amount = round2(sums[cat].amount + getBillTotal(bill));
    sums[cat].count += 1;
  }

  return CATEGORY_ORDER.map((cat) => {
    const amount = sums[cat].amount;
    const pct = totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0;
    return {
      category: cat,
      meta: CATEGORY_META[cat],
      amount,
      pct,
      count: sums[cat].count,
    };
  });
}

function buildSplitMethodBreakdown(bills: Bill[], totalSpent: number): SplitMethodBreakdown[] {
  const defs: { mode: SplitMode; label: string }[] = [
    { mode: 'itemized', label: 'Itemized' },
    { mode: 'equal', label: 'Equal' },
    { mode: 'exact', label: 'Exact ₹' },
    { mode: 'percent', label: 'Percent %' },
  ];
  return defs.map((d) => {
    const matching = bills.filter((b) => b.splitMode === d.mode);
    const amount = round2(matching.reduce((s, b) => s + getBillTotal(b), 0));
    const pct = totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0;
    return {
      mode: d.mode,
      label: d.label,
      count: matching.length,
      amount,
      pct,
    };
  });
}

export function computeDashboardMetrics(
  state: PinguState,
  selectedGroupId: string | 'all'
): SpendDashboardMetrics {
  const groupsById = new Map<string, Group>(state.groups.map((g) => [g.id, g]));
  const friendsById = new Map<string, Friend>(state.friends.map((f) => [f.id, f]));
  const selfId = state.friends.find((f) => f.isSelf)?.id || state.friends[0]?.id || 'self';

  const targetGroups =
    selectedGroupId === 'all'
      ? state.groups
      : state.groups.filter((g) => g.id === selectedGroupId);

  const targetGroupIds = new Set(targetGroups.map((g) => g.id));
  const scopedBills = state.bills.filter((b) => targetGroupIds.has(b.groupId));

  const settlements = targetGroups.map((g) => ({
    group: g,
    settlement: computeGroupSettlement(
      g,
      state.bills,
      state.friends,
      state.paidTransferKeys,
      state.guestFlaggedTransferKeys
    ),
  }));

  const totalSpent = round2(
    settlements.reduce((sum, item) => sum + item.settlement.totalSpent, 0)
  );
  const pendingAmount = round2(
    settlements.reduce((sum, item) => sum + item.settlement.pendingAmount, 0)
  );
  const settledAmount = Math.max(0, round2(totalSpent - pendingAmount));
  const settledPct =
    totalSpent > 0 ? Math.min(100, Math.round((settledAmount / totalSpent) * 100)) : 100;
  const pendingTransfersCount = settlements.reduce(
    (sum, item) => sum + item.settlement.transfers.filter((t) => !t.paid).length,
    0
  );

  // Scoped member IDs
  const memberIdSet = new Set<string>();
  targetGroups.forEach((g) => g.memberIds.forEach((id) => memberIdSet.add(id)));
  scopedBills.forEach((b) => {
    memberIdSet.add(b.paidBy);
    b.participantIds.forEach((id) => memberIdSet.add(id));
  });
  const scopedMembers = Array.from(memberIdSet)
    .map((id) => friendsById.get(id))
    .filter((f): f is Friend => Boolean(f));

  const paidByMember: Record<string, number> = {};
  const shareByMember: Record<string, number> = {};
  const netByMember: Record<string, number> = {};

  scopedMembers.forEach((m) => {
    paidByMember[m.id] = 0;
    shareByMember[m.id] = 0;
    netByMember[m.id] = 0;
  });

  for (const bill of scopedBills) {
    const total = getBillTotal(bill);
    paidByMember[bill.paidBy] = round2((paidByMember[bill.paidBy] || 0) + total);
    const shares = calculateBillShares(bill);
    for (const [mId, amt] of Object.entries(shares)) {
      shareByMember[mId] = round2((shareByMember[mId] || 0) + amt);
    }
  }

  for (const s of settlements) {
    for (const [mId, bal] of Object.entries(s.settlement.netBalances)) {
      netByMember[mId] = round2((netByMember[mId] || 0) + bal);
    }
  }

  const maxPaidOrShare = Math.max(
    1,
    ...scopedMembers.map((m) => Math.max(paidByMember[m.id] || 0, shareByMember[m.id] || 0))
  );

  const memberSorted = [...scopedMembers].sort(
    (a, b) => (paidByMember[b.id] || 0) - (paidByMember[a.id] || 0)
  );
  const topPaidAmount = memberSorted.length > 0 ? paidByMember[memberSorted[0].id] || 0 : 0;

  const memberContributions: MemberContributionBar[] = memberSorted.map((friend) => {
    const paid = paidByMember[friend.id] || 0;
    const share = shareByMember[friend.id] || 0;
    return {
      friend,
      paidAmount: paid,
      shareAmount: share,
      netBalance: netByMember[friend.id] || 0,
      barPct: totalSpent > 0 ? Math.max(4, Math.round((paid / maxPaidOrShare) * 100)) : 0,
      shareMarkerPct: totalSpent > 0 ? Math.min(98, Math.round((share / maxPaidOrShare) * 100)) : 0,
      isMvp: topPaidAmount > 0 && paid === topPaidAmount,
    };
  });

  // Chronological timeline bars (oldest -> newest, up to latest 8 bills)
  const sortedChrono = [...scopedBills]
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-8);
  const maxBillAmt = Math.max(1, ...sortedChrono.map((b) => getBillTotal(b)));
  const timelineBars: TimelineBarPoint[] = sortedChrono.map((b) => {
    const amt = getBillTotal(b);
    const payer = friendsById.get(b.paidBy);
    return {
      billId: b.id,
      groupId: b.groupId,
      title: b.title || b.merchant,
      shortLabel: (b.merchant || b.title || 'Bill').slice(0, 8),
      dateLabel: b.date,
      amount: amt,
      heightPct: Math.max(14, Math.round((amt / maxBillAmt) * 100)),
      category: classifyBillCategory(b, groupsById.get(b.groupId)),
      payerName: payer?.isSelf ? 'You' : payer?.name || 'Member',
    };
  });

  // Enriched bill rows (newest first)
  const settledGroupMap = new Map<string, boolean>(
    settlements.map((s) => [s.group.id, s.settlement.isSettled])
  );
  const billRows: EnrichedBillRow[] = [...scopedBills]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((bill) => {
      const grp = groupsById.get(bill.groupId);
      const total = getBillTotal(bill);
      const shares = calculateBillShares(bill);
      const selfShare = round2(shares[selfId] || 0);
      const selfLent = bill.paidBy === selfId ? Math.max(0, round2(total - selfShare)) : 0;
      return {
        bill,
        groupName: grp?.name || 'Group',
        category: classifyBillCategory(bill, grp),
        total,
        payer: friendsById.get(bill.paidBy),
        selfShare,
        selfLent,
        isGroupSettled: Boolean(settledGroupMap.get(bill.groupId)),
      };
    });

  const maxGroupSpent = Math.max(1, ...settlements.map((s) => s.settlement.totalSpent));
  const groupSpendBars = settlements.map(({ group, settlement }) => {
    const gSettled = Math.max(0, settlement.totalSpent - settlement.pendingAmount);
    const gPct =
      settlement.totalSpent > 0
        ? Math.min(100, Math.round((gSettled / settlement.totalSpent) * 100))
        : 100;
    return {
      group,
      totalSpent: settlement.totalSpent,
      pendingAmount: settlement.pendingAmount,
      settledPct: gPct,
      barPct:
        settlement.totalSpent > 0
          ? Math.max(8, Math.round((settlement.totalSpent / maxGroupSpent) * 100))
          : 0,
      isSettled: settlement.isSettled,
    };
  });

  const memberCount = Math.max(1, scopedMembers.length);
  return {
    scopeLabel:
      selectedGroupId === 'all'
        ? `All ${targetGroups.length} group${targetGroups.length === 1 ? '' : 's'}`
        : targetGroups[0]?.name || 'Group',
    totalSpent,
    avgPerPerson: round2(totalSpent / memberCount),
    billCount: scopedBills.length,
    memberCount: scopedMembers.length,
    settledAmount,
    pendingAmount,
    settledPct,
    pendingTransfersCount,
    ocrCount: scopedBills.filter((b) => b.entryMode === 'ocr').length,
    manualCount: scopedBills.filter((b) => b.entryMode !== 'ocr').length,
    categoryMix: buildCategoryMix(scopedBills, groupsById, totalSpent),
    memberContributions,
    timelineBars,
    splitModes: buildSplitMethodBreakdown(scopedBills, totalSpent),
    billRows,
    groupSpendBars,
  };
}

export interface DonutSliceSegment {
  friendId: string;
  name: string;
  isSelf: boolean;
  amount: number;
  pct: number;
  colorHex: string;
  dotClass: string;
  strokeDasharray: string;
  strokeDashoffset: number;
}

export interface BillParticipantPaymentRow {
  friend: Friend;
  shareAmount: number;
  isPayer: boolean;
  netGroupBalance: number;
  status: 'paid-bill' | 'settled' | 'pending' | 'awaiting-approval';
  transferId?: string;
  pendingTransferAmount?: number;
  collectorFriend?: Friend;
}

const DONUT_PALETTE: { hex: string; dotClass: string }[] = [
  { hex: '#A3E635', dotClass: 'bg-electric-lime' },
  { hex: '#111413', dotClass: 'bg-charcoal' },
  { hex: '#0C4A6E', dotClass: 'bg-on-frost-blue' },
  { hex: '#4C1D95', dotClass: 'bg-on-frost-lilac' },
  { hex: '#C2410C', dotClass: 'bg-on-warning-soft' },
  { hex: '#65A30D', dotClass: 'bg-lime-deep' },
];

export const DONUT_CIRCUMFERENCE = 2 * Math.PI * 46; // ≈ 289.0265

export function computeExpenseBreakdownMetrics(
  bill: Bill,
  group: Group | undefined,
  friends: Friend[],
  paidTransferKeys: string[],
  guestFlaggedTransferKeys: string[]
) {
  const friendsById = new Map<string, Friend>(friends.map((f) => [f.id, f]));
  const total = getBillTotal(bill);
  const shares = calculateBillShares(bill);
  const category = classifyBillCategory(bill, group);

  const orderedParticipantIds = Array.from(
    new Set([bill.paidBy, ...bill.participantIds].filter(Boolean))
  );

  const entries = orderedParticipantIds
    .map((id) => ({
      id,
      friend: friendsById.get(id) || { id, name: 'Member', upiId: '' },
      amount: round2(shares[id] || 0),
    }))
    .filter((e) => e.amount > 0 || orderedParticipantIds.length <= 4)
    .sort((a, b) => b.amount - a.amount);

  const sumShares = Math.max(
    0.01,
    entries.reduce((acc, e) => acc + e.amount, 0)
  );

  let cumulativeOffset = 0;
  const donutSegments: DonutSliceSegment[] = entries.map((entry, idx) => {
    const palette = DONUT_PALETTE[idx % DONUT_PALETTE.length];
    const ratio = entry.amount / sumShares;
    const pct = total > 0 ? Math.round((entry.amount / total) * 100) : 0;
    const arcLen = Math.max(0, ratio * DONUT_CIRCUMFERENCE);
    const segment: DonutSliceSegment = {
      friendId: entry.id,
      name: entry.friend.isSelf ? `${entry.friend.name} (You)` : entry.friend.name,
      isSelf: Boolean(entry.friend.isSelf),
      amount: entry.amount,
      pct,
      colorHex: palette.hex,
      dotClass: palette.dotClass,
      strokeDasharray: `${arcLen.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`,
      strokeDashoffset: -cumulativeOffset,
    };
    cumulativeOffset += arcLen;
    return segment;
  });

  const groupSettlement = group
    ? computeGroupSettlement(
        group,
        [bill],
        friends,
        paidTransferKeys,
        guestFlaggedTransferKeys
      )
    : null;

  const participantRows: BillParticipantPaymentRow[] = entries.map((entry) => {
    const isPayer = entry.id === bill.paidBy;
    const matchingPending = groupSettlement?.transfers.find(
      (t) => !t.paid && t.fromId === entry.id
    );
    const matchingPaid = groupSettlement?.transfers.find(
      (t) => t.paid && t.fromId === entry.id
    );

    let status: BillParticipantPaymentRow['status'] = 'settled';
    if (isPayer) {
      status = 'paid-bill';
    } else if (matchingPending) {
      status = matchingPending.guestFlagged ? 'awaiting-approval' : 'pending';
    } else if (matchingPaid) {
      status = 'settled';
    }

    return {
      friend: entry.friend,
      shareAmount: entry.amount,
      isPayer,
      netGroupBalance: groupSettlement?.netBalances[entry.id] || 0,
      status,
      transferId: matchingPending?.id || matchingPaid?.id,
      pendingTransferAmount: matchingPending?.amount,
      collectorFriend: matchingPending
        ? friendsById.get(matchingPending.toId)
        : friendsById.get(bill.paidBy),
    };
  });

  const pendingCount = participantRows.filter(
    (r) => r.status === 'pending' || r.status === 'awaiting-approval'
  ).length;

  return {
    total,
    category,
    categoryMeta: CATEGORY_META[category],
    payer: friendsById.get(bill.paidBy),
    donutSegments,
    participantRows,
    pendingCount,
    itemsSubtotal: round2(
      bill.items.length > 0
        ? bill.items.reduce((s, i) => s + i.price, 0)
        : bill.subtotal
    ),
  };
}
