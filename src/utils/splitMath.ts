import { Bill, Friend, Group, Transfer } from '../types/pingu';

export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function cleanFriendDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function normalizeFriendName(name: string): string {
  return cleanFriendDisplayName(name).toLowerCase();
}

export function findDuplicateFriendByName(
  friends: Friend[],
  candidateName: string,
  excludeFriendId?: string
): Friend | undefined {
  const target = normalizeFriendName(candidateName);
  if (!target) return undefined;
  return friends.find(
    (f) => f.id !== excludeFriendId && normalizeFriendName(f.name) === target
  );
}

export function getBillTotal(bill: Bill): number {
  if (bill.splitMode === 'itemized' && bill.items.length > 0) {
    const itemsSum = bill.items.reduce((acc, item) => acc + item.price, 0);
    return round2(itemsSum + bill.taxAndFee);
  }
  return round2(bill.subtotal + bill.taxAndFee);
}

export function calculateBillShares(bill: Bill): Record<string, number> {
  const shares: Record<string, number> = {};
  const participants = bill.participantIds.length > 0 ? bill.participantIds : [bill.paidBy];

  participants.forEach((id) => {
    shares[id] = 0;
  });

  if (bill.splitMode === 'itemized' && bill.items.length > 0) {
    let itemsSubtotal = 0;
    const itemTotalsByFriend: Record<string, number> = {};

    for (const item of bill.items) {
      const assignees = item.assignedTo.length > 0 ? item.assignedTo : participants;
      const perPerson = item.price / assignees.length;
      itemsSubtotal += item.price;
      for (const fId of assignees) {
        itemTotalsByFriend[fId] = (itemTotalsByFriend[fId] || 0) + perPerson;
      }
    }

    const activeFriends = Object.keys(itemTotalsByFriend);
    const taxPool = bill.taxAndFee;

    if (activeFriends.length === 0) {
      const equalShare = getBillTotal(bill) / participants.length;
      participants.forEach((id) => {
        shares[id] = round2(equalShare);
      });
    } else if (bill.proportionalTax && itemsSubtotal > 0) {
      activeFriends.forEach((id) => {
        const base = itemTotalsByFriend[id] || 0;
        const proportion = base / itemsSubtotal;
        shares[id] = round2(base + taxPool * proportion);
      });
    } else {
      const taxEach = taxPool / activeFriends.length;
      activeFriends.forEach((id) => {
        shares[id] = round2((itemTotalsByFriend[id] || 0) + taxEach);
      });
    }
    return shares;
  }

  const total = getBillTotal(bill);

  if (bill.splitMode === 'exact') {
    participants.forEach((id) => {
      shares[id] = round2(bill.exactAmounts[id] ?? total / participants.length);
    });
    return shares;
  }

  if (bill.splitMode === 'percent') {
    participants.forEach((id) => {
      const pct = bill.percentShares[id] ?? 100 / participants.length;
      shares[id] = round2((total * pct) / 100);
    });
    return shares;
  }

  const each = total / participants.length;
  participants.forEach((id) => {
    shares[id] = round2(each);
  });
  return shares;
}

export function buildEqualPercentages(memberIds: string[]): Record<string, number> {
  const uniqueIds = Array.from(new Set(memberIds));
  const result: Record<string, number> = {};
  if (uniqueIds.length === 0) return result;
  if (uniqueIds.length === 1) {
    result[uniqueIds[0]] = 100;
    return result;
  }

  const base = round2(100 / uniqueIds.length);
  let assigned = 0;
  uniqueIds.forEach((id, idx) => {
    if (idx === uniqueIds.length - 1) {
      result[id] = round2(Math.max(0, 100 - assigned));
    } else {
      result[id] = base;
      assigned = round2(assigned + base);
    }
  });
  return result;
}

function distributePercentageRemainder(
  ids: string[],
  targetSum: number,
  weights?: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = {};
  if (ids.length === 0) return result;

  const safeTarget = round2(Math.max(0, Math.min(100, targetSum)));
  const totalWeight = weights
    ? ids.reduce((sum, id) => sum + Math.max(0, weights[id] || 0), 0)
    : 0;

  let running = 0;
  ids.forEach((id, idx) => {
    if (idx === ids.length - 1) {
      result[id] = round2(Math.max(0, safeTarget - running));
    } else {
      const share =
        totalWeight > 0
          ? round2((safeTarget * Math.max(0, weights?.[id] || 0)) / totalWeight)
          : round2(safeTarget / ids.length);
      result[id] = share;
      running = round2(running + share);
    }
  });

  return result;
}

export function rebalanceSplitPercentages(
  memberIds: string[],
  currentMap: Record<string, number>,
  pinnedIds: string[],
  changedId: string,
  newPct: number
): { nextMap: Record<string, number>; nextPinned: string[] } {
  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length === 0) {
    return { nextMap: {}, nextPinned: [] };
  }
  if (uniqueIds.length === 1) {
    return { nextMap: { [uniqueIds[0]]: 100 }, nextPinned: [uniqueIds[0]] };
  }

  const clampedPct = round2(
    Math.max(0, Math.min(100, Number.isFinite(newPct) ? newPct : 0))
  );

  const validPinned = pinnedIds.filter(
    (id) => id !== changedId && uniqueIds.includes(id)
  );
  const otherUnpinned = uniqueIds.filter(
    (id) => id !== changedId && !validPinned.includes(id)
  );

  const nextMap: Record<string, number> = {
    [changedId]: clampedPct,
  };

  if (otherUnpinned.length > 0) {
    const pinnedSum = round2(
      validPinned.reduce((sum, id) => sum + Math.max(0, currentMap[id] ?? 0), 0)
    );

    if (round2(clampedPct + pinnedSum) <= 100) {
      validPinned.forEach((id) => {
        nextMap[id] = round2(Math.max(0, currentMap[id] ?? 0));
      });
      const remaining = round2(100 - clampedPct - pinnedSum);
      const distributed = distributePercentageRemainder(otherUnpinned, remaining);
      Object.assign(nextMap, distributed);
    } else {
      otherUnpinned.forEach((id) => {
        nextMap[id] = 0;
      });
      const remainingForPinned = round2(100 - clampedPct);
      const distributed = distributePercentageRemainder(
        validPinned,
        remainingForPinned,
        currentMap
      );
      Object.assign(nextMap, distributed);
    }

    return {
      nextMap,
      nextPinned: [...validPinned, changedId],
    };
  }

  // All sibling members were already manually pinned: scale siblings cleanly to keep 100%
  const siblingIds = uniqueIds.filter((id) => id !== changedId);
  const remainingForSiblings = round2(100 - clampedPct);
  const distributed = distributePercentageRemainder(
    siblingIds,
    remainingForSiblings,
    currentMap
  );
  Object.assign(nextMap, distributed);

  return {
    nextMap,
    nextPinned: [changedId],
  };
}

export function getTransferKey(groupId: string, fromId: string, toId: string): string {
  return `${groupId}:${fromId}->${toId}`;
}

export function getPaidTransferKey(
  groupId: string,
  fromId: string,
  toId: string,
  amount: number,
  token?: string
): string {
  const base = getTransferKey(groupId, fromId, toId);
  return `${base}#${round2(amount)}${token ? `@${token}` : ''}`;
}

export function parsePaidTransferKey(key: string): {
  groupId: string;
  fromId: string;
  toId: string;
  baseKey: string;
  amount?: number;
} | null {
  const colonIdx = key.indexOf(':');
  if (colonIdx === -1) return null;
  const groupId = key.slice(0, colonIdx);
  const rest = key.slice(colonIdx + 1);
  const arrowIdx = rest.indexOf('->');
  if (arrowIdx === -1) return null;
  const fromId = rest.slice(0, arrowIdx);
  const targetPart = rest.slice(arrowIdx + 2);
  const hashIdx = targetPart.indexOf('#');
  if (hashIdx === -1) {
    return {
      groupId,
      fromId,
      toId: targetPart,
      baseKey: getTransferKey(groupId, fromId, targetPart),
    };
  }
  const toId = targetPart.slice(0, hashIdx);
  const amtToken = targetPart.slice(hashIdx + 1).split('@')[0];
  const parsedAmt = round2(parseFloat(amtToken));
  return {
    groupId,
    fromId,
    toId,
    baseKey: getTransferKey(groupId, fromId, toId),
    amount: Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : undefined,
  };
}

export function computeGroupSettlement(
  group: Group,
  bills: Bill[],
  friends: Friend[],
  paidTransferKeys: string[],
  guestFlaggedTransferKeys: string[] = []
): {
  totalSpent: number;
  memberShares: Record<string, number>;
  netBalances: Record<string, number>;
  transfers: Transfer[];
  settledAmount: number;
  pendingAmount: number;
  isSettled: boolean;
} {
  const groupBills = bills.filter((b) => b.groupId === group.id);
  const netBalances: Record<string, number> = {};
  const memberShares: Record<string, number> = {};

  group.memberIds.forEach((id) => {
    netBalances[id] = 0;
    memberShares[id] = 0;
  });

  let totalSpent = 0;

  for (const bill of groupBills) {
    const billTotal = getBillTotal(bill);
    totalSpent += billTotal;
    netBalances[bill.paidBy] = (netBalances[bill.paidBy] || 0) + billTotal;

    const shares = calculateBillShares(bill);
    for (const [fId, share] of Object.entries(shares)) {
      memberShares[fId] = (memberShares[fId] || 0) + share;
      netBalances[fId] = (netBalances[fId] || 0) - share;
    }
  }

  // Apply already-recorded amount-specific payments to net balances so new bills added
  // afterward compute exact remaining dues rather than reusing a boolean paid lock.
  const recordedPaidTransfers: Transfer[] = [];
  for (const rawKey of paidTransferKeys) {
    const parsed = parsePaidTransferKey(rawKey);
    if (!parsed || parsed.groupId !== group.id || !parsed.amount) continue;

    netBalances[parsed.fromId] = round2(
      (netBalances[parsed.fromId] || 0) + parsed.amount
    );
    netBalances[parsed.toId] = round2(
      (netBalances[parsed.toId] || 0) - parsed.amount
    );

    recordedPaidTransfers.push({
      id: rawKey,
      groupId: group.id,
      fromId: parsed.fromId,
      toId: parsed.toId,
      amount: parsed.amount,
      note: 'Settled via UPI',
      paid: true,
      guestFlagged: false,
    });
  }

  const debtors: { id: string; amount: number }[] = [];
  const creditors: { id: string; amount: number }[] = [];

  for (const [id, bal] of Object.entries(netBalances)) {
    const rounded = round2(bal);
    if (rounded < -0.5) {
      debtors.push({ id, amount: Math.abs(rounded) });
    } else if (rounded > 0.5) {
      creditors.push({ id, amount: rounded });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const computedTransfers: Transfer[] = [];
  let i = 0;
  let j = 0;

  const latestBillNote = groupBills[0]?.title || groupBills[groupBills.length - 1]?.title || group.name;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amt = round2(Math.min(debtor.amount, creditor.amount));

    if (amt >= 1) {
      const baseKey = getTransferKey(group.id, debtor.id, creditor.id);
      const isLegacyPaid = paidTransferKeys.includes(baseKey);
      const isFlagged = !isLegacyPaid && guestFlaggedTransferKeys.includes(baseKey);

      const debtorFriend = friends.find((f) => f.id === debtor.id);
      const note =
        groupBills.length === 1 && groupBills[0].splitMode === 'itemized'
          ? buildItemSummaryForFriend(groupBills[0], debtor.id) || latestBillNote
          : latestBillNote;

      computedTransfers.push({
        id: baseKey,
        groupId: group.id,
        fromId: debtor.id,
        toId: creditor.id,
        amount: amt,
        note: note || `${debtorFriend?.name || 'Member'} share`,
        paid: isLegacyPaid,
        guestFlagged: isFlagged,
      });
    }

    debtor.amount = round2(debtor.amount - amt);
    creditor.amount = round2(creditor.amount - amt);

    if (debtor.amount < 0.5) i++;
    if (creditor.amount < 0.5) j++;
  }

  const transfers: Transfer[] = [
    ...computedTransfers.filter((t) => !t.paid),
    ...computedTransfers.filter((t) => t.paid),
    ...recordedPaidTransfers,
  ];

  const pendingAmount = round2(
    transfers.filter((t) => !t.paid).reduce((sum, t) => sum + t.amount, 0)
  );
  const settledAmount = round2(Math.max(0, totalSpent - pendingAmount));
  const isSettled = pendingAmount < 1;

  return {
    totalSpent: round2(totalSpent),
    memberShares,
    netBalances,
    transfers,
    settledAmount,
    pendingAmount,
    isSettled,
  };
}

export function buildItemSummaryForFriend(bill: Bill, friendId: string): string {
  const matched = bill.items
    .filter((item) => item.assignedTo.includes(friendId))
    .map((item) => {
      const words = item.name.split(' ');
      return words[words.length - 1];
    });
  if (matched.length === 0) return bill.title;
  return matched.slice(0, 2).join(' + ');
}

function sanitizeUpiVpa(raw: string): string {
  return raw.trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9._@-]/g, '');
}

export function validateUpiId(
  raw: string,
  required = false
): { valid: boolean; cleaned: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required
      ? {
          valid: false,
          cleaned: '',
          error: 'Enter a UPI ID like name@okaxis or name@ybl.',
        }
      : { valid: true, cleaned: '' };
  }
  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      cleaned: sanitizeUpiVpa(trimmed),
      error: 'UPI IDs cannot contain spaces (example: name@okaxis).',
    };
  }
  const cleaned = sanitizeUpiVpa(trimmed);
  const upiPattern = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;
  if (!upiPattern.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      error: 'Enter a valid UPI ID with "@" (example: name@okaxis or name@ybl).',
    };
  }
  return { valid: true, cleaned };
}

function sanitizeUpiText(raw: string, fallback: string, maxLen = 40): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function buildUpiQueryString(params: {
  upiId: string;
  name: string;
  amount: number;
  note: string;
}): string {
  const cleanPa = sanitizeUpiVpa(params.upiId);
  if (!cleanPa) return '';

  const cleanPn = sanitizeUpiText(params.name, 'Pingu', 36);
  const cleanTn = sanitizeUpiText(params.note, 'Pingu Split', 40);
  const safeAmt = round2(params.amount);

  const pairs: string[] = [
    `pa=${cleanPa}`,
    `pn=${encodeURIComponent(cleanPn)}`,
  ];
  if (Number.isFinite(safeAmt) && safeAmt > 0) {
    pairs.push(`am=${Math.max(0.01, safeAmt).toFixed(2)}`);
  }
  pairs.push('cu=INR');
  pairs.push(`tn=${encodeURIComponent(cleanTn)}`);
  return pairs.join('&');
}

export function buildUpiUri(params: {
  upiId: string;
  name: string;
  amount: number;
  note: string;
}): string {
  const query = buildUpiQueryString(params);
  return query ? `upi://pay?${query}` : '';
}

export function buildUpiAppLinks(params: {
  upiId: string;
  name: string;
  amount: number;
  note: string;
}): {
  universal: string;
  gpay: string;
  phonepe: string;
  paytm: string;
} {
  const query = buildUpiQueryString(params);
  if (!query) {
    return { universal: '', gpay: '', phonepe: '', paytm: '' };
  }
  return {
    universal: `upi://pay?${query}`,
    gpay: `tez://upi/pay?${query}`,
    phonepe: `phonepe://pay?${query}`,
    paytm: `paytmmp://pay?${query}`,
  };
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildTripWebLink(customSubdomain: string, groupId: string): string {
  const cleanHost = (customSubdomain || 'pingusplit.untoldopinion.com')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return `https://${cleanHost}/trip/${encodeURIComponent(groupId)}`;
}

const VALID_TRIP_ID_RE = /^[a-zA-Z0-9_-]{6,64}$/;

export function extractTripIdFromInput(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  if (VALID_TRIP_ID_RE.test(trimmed)) {
    return trimmed;
  }

  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(normalized);
    const tripQuery = url.searchParams.get('trip');
    if (tripQuery && VALID_TRIP_ID_RE.test(tripQuery.trim())) {
      return tripQuery.trim();
    }
    const parts = url.pathname.split('/').filter(Boolean);
    const tripIdx = parts.indexOf('trip');
    if (tripIdx >= 0 && parts[tripIdx + 1]) {
      const candidate = decodeURIComponent(parts[tripIdx + 1]).trim();
      if (VALID_TRIP_ID_RE.test(candidate)) {
        return candidate;
      }
    }
  } catch {
    // Fall through to regex check below
  }

  const match = trimmed.match(/(?:\/trip\/|[?&]trip=)([a-zA-Z0-9_-]{6,64})/);
  return match?.[1] || null;
}
