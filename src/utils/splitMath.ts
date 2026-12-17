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

export function getTransferKey(groupId: string, fromId: string, toId: string): string {
  return `${groupId}:${fromId}->${toId}`;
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

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;

  const latestBillNote = groupBills[groupBills.length - 1]?.title || group.name;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amt = round2(Math.min(debtor.amount, creditor.amount));

    if (amt >= 1) {
      const key = getTransferKey(group.id, debtor.id, creditor.id);
      const isPaid = paidTransferKeys.includes(key);
      const isFlagged = !isPaid && guestFlaggedTransferKeys.includes(key);

      const debtorFriend = friends.find((f) => f.id === debtor.id);
      const note =
        groupBills.length === 1 && groupBills[0].splitMode === 'itemized'
          ? buildItemSummaryForFriend(groupBills[0], debtor.id) || latestBillNote
          : latestBillNote;

      transfers.push({
        id: key,
        groupId: group.id,
        fromId: debtor.id,
        toId: creditor.id,
        amount: amt,
        note: note || `${debtorFriend?.name || 'Member'} share`,
        paid: isPaid,
        guestFlagged: isFlagged,
      });
    }

    debtor.amount = round2(debtor.amount - amt);
    creditor.amount = round2(creditor.amount - amt);

    if (debtor.amount < 0.5) i++;
    if (creditor.amount < 0.5) j++;
  }

  const pendingAmount = round2(
    transfers.filter((t) => !t.paid).reduce((sum, t) => sum + t.amount, 0)
  );
  const settledAmount = round2(Math.max(0, totalSpent - pendingAmount));
  const isSettled = transfers.length === 0 || pendingAmount < 1;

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

export function buildUpiUri(params: {
  upiId: string;
  name: string;
  amount: number;
  note: string;
}): string {
  const safeAmt = Math.max(0, round2(params.amount)).toFixed(2);
  return `upi://pay?pa=${encodeURIComponent(params.upiId)}&pn=${encodeURIComponent(
    params.name
  )}&am=${safeAmt}&cu=INR&tn=${encodeURIComponent(params.note)}`;
}
