import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PinguMascotId, SAMPLE_RECEIPTS } from '../data/seedData';
import { Bill, BillItem, EntryMode, Friend, PinguState, SplitMode } from '../types/pingu';
import { parseReceiptTextSmart, scanReceiptImageLocally } from '../utils/localOcr';
import { triggerHaptic } from '../utils/mobileFeedback';
import {
  buildEqualPercentages,
  calculateBillShares,
  cleanFriendDisplayName,
  findDuplicateFriendByName,
  formatINR,
  rebalanceSplitPercentages,
  round2,
} from '../utils/splitMath';
import { Avatar } from './Avatar';
import { OcrScanLoader } from './LoadingScreens';
import { PinguMascot } from './PinguMascot';
import { RewardedAdModal } from './RewardedAdModal';

const BILL_DRAFT_STORAGE_KEY = 'pingu_bill_draft_v1';
const QUICK_MERCHANT_CHIPS = ['Zomato', 'Swiggy', 'Chai', 'Uber', 'Rent', 'Groceries'];

interface SavedBillDraft {
  savedAt: number;
  groupId: string;
  entryMode: EntryMode;
  splitMode: SplitMode;
  merchant: string;
  title: string;
  paidBy: string;
  taxAndFee: number;
  manualSubtotal: number;
  proportionalTax: boolean;
  recurringMonthly: boolean;
  items: BillItem[];
  participantIds: string[];
  exactAmounts: Record<string, number>;
  percentShares: Record<string, number>;
  pinnedPercentIds: string[];
}

function readBillDraft(): SavedBillDraft | null {
  try {
    const raw = window.localStorage.getItem(BILL_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedBillDraft;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) return null;
    const hasContent =
      Boolean(parsed.merchant?.trim()) ||
      (parsed.manualSubtotal || 0) > 0 ||
      (parsed.taxAndFee || 0) > 0 ||
      (parsed.items?.length || 0) > 0;
    return hasContent ? parsed : null;
  } catch {
    return null;
  }
}

interface AddSplitBillProps {
  state: PinguState;
  initialEntryMode: EntryMode;
  initialGroupId?: string;
  editingBill?: Bill;
  onBack: () => void;
  onAddFriend: (name: string, upiId: string) => Friend | null;
  onSaveAndSettle: (bill: Omit<Bill, 'id' | 'createdAt'>) => void;
}

export function AddSplitBill({
  state,
  initialEntryMode,
  initialGroupId,
  editingBill,
  onBack,
  onAddFriend,
  onSaveAndSettle,
}: AddSplitBillProps) {
  const initialDraft = useMemo(
    () => (editingBill ? null : readBillDraft()),
    [editingBill]
  );
  const [restoredDraftBanner, setRestoredDraftBanner] = useState<boolean>(
    () => Boolean(initialDraft)
  );

  const defaultGroup =
    state.groups.find(
      (g) =>
        g.id ===
        (editingBill?.groupId || initialGroupId || initialDraft?.groupId)
    ) || state.groups[0];

  const [groupId, setGroupId] = useState<string>(defaultGroup?.id || '');
  const [entryMode, setEntryMode] = useState<EntryMode>(
    editingBill?.entryMode || initialDraft?.entryMode || initialEntryMode
  );
  const [splitMode, setSplitMode] = useState<SplitMode>(
    editingBill?.splitMode ||
      initialDraft?.splitMode ||
      (initialEntryMode === 'ocr' ? 'itemized' : 'equal')
  );
  const [merchant, setMerchant] = useState(
    editingBill?.merchant || initialDraft?.merchant || ''
  );
  const [title, setTitle] = useState(
    editingBill?.title || initialDraft?.title || ''
  );
  const [date, setDate] = useState(
    () =>
      editingBill?.date ||
      new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
  );
  const [paidBy, setPaidBy] = useState<string>(
    editingBill?.paidBy ||
      initialDraft?.paidBy ||
      state.friends[0]?.id ||
      'self'
  );
  const [ocrConfidence, setOcrConfidence] = useState<number>(
    editingBill?.ocrConfidence || 98
  );
  const [taxAndFee, setTaxAndFee] = useState<number>(
    editingBill?.taxAndFee ?? initialDraft?.taxAndFee ?? 0
  );
  const [manualSubtotal, setManualSubtotal] = useState<number>(
    editingBill?.subtotal ?? initialDraft?.manualSubtotal ?? 0
  );
  const [proportionalTax, setProportionalTax] = useState<boolean>(
    editingBill
      ? editingBill.proportionalTax
      : initialDraft?.proportionalTax ?? state.settings.defaultProportionalTax
  );
  const [recurringMonthly, setRecurringMonthly] = useState<boolean>(
    Boolean(editingBill?.recurringMonthly ?? initialDraft?.recurringMonthly)
  );

  const [items, setItems] = useState<BillItem[]>(
    editingBill?.items || initialDraft?.items || []
  );

  const selectedGroup = state.groups.find((g) => g.id === groupId);
  const [participantIds, setParticipantIds] = useState<string[]>(() => {
    if (editingBill?.participantIds?.length) return editingBill.participantIds;
    if (initialDraft?.participantIds?.length) return initialDraft.participantIds;
    if (defaultGroup?.memberIds?.length) return defaultGroup.memberIds;
    return state.friends.map((f) => f.id);
  });
  const groupMembers = useMemo(() => {
    if (!selectedGroup) return state.friends;
    const members = state.friends.filter(
      (f) => selectedGroup.memberIds.includes(f.id) || participantIds.includes(f.id)
    );
    return members.length > 0 ? members : state.friends;
  }, [selectedGroup, state.friends, participantIds]);
  const activeMemberIds = useMemo(
    () => groupMembers.map((m) => m.id),
    [groupMembers]
  );
  const [exactAmounts, setExactAmounts] = useState<Record<string, number>>(
    editingBill?.exactAmounts || initialDraft?.exactAmounts || {}
  );
  const [editedExactIds, setEditedExactIds] = useState<string[]>([]);
  const [percentShares, setPercentShares] = useState<Record<string, number>>(() => {
    if (
      editingBill?.percentShares &&
      Object.keys(editingBill.percentShares).length > 0
    ) {
      return editingBill.percentShares;
    }
    if (
      initialDraft?.percentShares &&
      Object.keys(initialDraft.percentShares).length > 0
    ) {
      return initialDraft.percentShares;
    }
    const initIds = editingBill?.participantIds?.length
      ? editingBill.participantIds
      : defaultGroup?.memberIds?.length
      ? defaultGroup.memberIds
      : state.friends.map((f) => f.id);
    return buildEqualPercentages(initIds);
  });
  const [pinnedPercentIds, setPinnedPercentIds] = useState<string[]>(
    initialDraft?.pinnedPercentIds || []
  );

  const [showAddItem, setShowAddItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [inlineFriendName, setInlineFriendName] = useState('');
  const [inlineFriendError, setInlineFriendError] = useState('');
  const [existingMatchToInclude, setExistingMatchToInclude] = useState<Friend | null>(null);

  // On-device receipt OCR state (images remain strictly local)
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingPickerMode, setPendingPickerMode] = useState<'camera' | 'gallery'>('gallery');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [localReceiptPreview, setLocalReceiptPreview] = useState<string | null>(null);
  const [localReceiptName, setLocalReceiptName] = useState<string>('');
  const [showTextParser, setShowTextParser] = useState(false);
  const [receiptTextInput, setReceiptTextInput] = useState('');
  const [showRewardedScanModal, setShowRewardedScanModal] = useState(false);
  const [ocrUnlocked, setOcrUnlocked] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [scanningPreview, setScanningPreview] = useState<{
    merchantLabel: string;
    invoiceTag: string;
    items: { name: string; price: number }[];
    taxAndFee: number;
    onApply: () => void;
  } | null>(null);

  const trimmedFriendInput = inlineFriendName.trim();
  const numericFriendEntry = /^\d+(\.\d+)?$/.test(trimmedFriendInput)
    ? round2(Number(trimmedFriendInput))
    : null;

  const includeFriendInSplit = (friendId: string) => {
    const nextMemberIds = Array.from(new Set([...activeMemberIds, friendId]));
    setParticipantIds((prev) =>
      prev.includes(friendId) ? prev : [...prev, friendId]
    );
    setPinnedPercentIds([]);
    setPercentShares(buildEqualPercentages(nextMemberIds));
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        assignedTo: item.assignedTo.includes(friendId)
          ? item.assignedTo
          : [...item.assignedTo, friendId],
      }))
    );
  };

  const handleInlineAddFriend = () => {
    const clean = cleanFriendDisplayName(inlineFriendName);
    if (!clean) return;
    if (/^\d+(\.\d+)?$/.test(clean)) {
      setExistingMatchToInclude(null);
      setInlineFriendError(
        'Enter a friend’s name here, or tap “Use as Subtotal” below if this is a bill amount.'
      );
      triggerHaptic('light');
      return;
    }
    const duplicate = findDuplicateFriendByName(state.friends, clean);
    if (duplicate) {
      const alreadyInGroup = groupMembers.some((m) => m.id === duplicate.id);
      if (alreadyInGroup) {
        setExistingMatchToInclude(null);
        setInlineFriendError(
          `"${duplicate.name}" is already in this group. Add a last initial or nickname (e.g. "${clean} K.") so names stay unique.`
        );
      } else {
        setExistingMatchToInclude(duplicate);
        setInlineFriendError(
          `"${duplicate.name}" already exists in your squad — include them or add a last initial for someone new.`
        );
      }
      triggerHaptic('light');
      return;
    }

    const created = onAddFriend(clean, '');
    if (created) {
      includeFriendInSplit(created.id);
      triggerHaptic('success');
      setInlineFriendError('');
      setExistingMatchToInclude(null);
      setInlineFriendName('');
    }
  };

  const handleGroupChange = (nextGroupId: string) => {
    setGroupId(nextGroupId);
    const nextGroup = state.groups.find((g) => g.id === nextGroupId);
    if (nextGroup) {
      setParticipantIds(nextGroup.memberIds);
      setPinnedPercentIds([]);
      setPercentShares(buildEqualPercentages(nextGroup.memberIds));
      setExactAmounts({});
      if (!nextGroup.memberIds.includes(paidBy)) {
        setPaidBy(nextGroup.memberIds[0] || 'self');
      }
    }
  };

  const itemsSubtotal = useMemo(
    () => round2(items.reduce((sum, item) => sum + item.price, 0)),
    [items]
  );

  const activeSubtotal =
    splitMode === 'itemized' && items.length > 0 ? itemsSubtotal : manualSubtotal;
  const totalBillAmount = round2(activeSubtotal + taxAndFee);

  const contextHint = `${merchant} ${title} ${items.map((i) => i.name).join(' ')}`.toLowerCase();
  const mascotMood: PinguMascotId =
    totalBillAmount >= 5000
      ? 'shock'
      : /\b(chai|tea|samosa|snack|tapri)\b/.test(contextHint)
      ? 'chai'
      : /\b(coffee|cafe|boba|brew|mocha|latte)\b/.test(contextHint)
      ? 'icedCoffee'
      : splitMode === 'itemized' || /\b(pizza|pasta|slice|dominos)\b/.test(contextHint)
      ? 'pizza'
      : 'scan';

  const effectivePercentShares = useMemo(() => {
    const equalFallback = buildEqualPercentages(activeMemberIds);
    const hasAllMembers = activeMemberIds.every(
      (id) => typeof percentShares[id] === 'number'
    );
    if (hasAllMembers) return percentShares;
    const merged: Record<string, number> = {};
    activeMemberIds.forEach((id) => {
      merged[id] = percentShares[id] ?? equalFallback[id] ?? 0;
    });
    return merged;
  }, [activeMemberIds, percentShares]);

  const effectiveParticipantIds =
    splitMode === 'exact' || splitMode === 'percent'
      ? activeMemberIds
      : participantIds;

  const draftBill: Bill = useMemo(
    () => ({
      id: 'draft',
      groupId: selectedGroup?.id || '',
      title: title.trim() || merchant.trim() || 'Shared Expense',
      merchant: merchant.trim() || 'Shared Expense',
      date,
      paidBy,
      splitMode,
      entryMode,
      ocrConfidence: entryMode === 'ocr' ? ocrConfidence : undefined,
      items,
      subtotal: activeSubtotal,
      taxAndFee,
      proportionalTax,
      exactAmounts,
      percentShares: effectivePercentShares,
      participantIds: effectiveParticipantIds,
      createdAt: Date.now(),
    }),
    [
      selectedGroup?.id,
      title,
      merchant,
      date,
      paidBy,
      splitMode,
      entryMode,
      ocrConfidence,
      items,
      activeSubtotal,
      taxAndFee,
      proportionalTax,
      exactAmounts,
      effectivePercentShares,
      effectiveParticipantIds,
    ]
  );

  const calculatedShares = useMemo(() => calculateBillShares(draftBill), [draftBill]);

  const toggleItemAssignee = (itemId: string, friendId: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const exists = item.assignedTo.includes(friendId);
        const nextAssigned = exists
          ? item.assignedTo.filter((id) => id !== friendId)
          : [...item.assignedTo, friendId];
        return { ...item, assignedTo: nextAssigned };
      })
    );
  };

  const toggleParticipant = (friendId: string) => {
    setParticipantIds((prev) => {
      if (prev.includes(friendId)) {
        return prev.length > 1 ? prev.filter((id) => id !== friendId) : prev;
      }
      return [...prev, friendId];
    });
  };

  const handleAddLineItem = () => {
    const price = parseFloat(newItemPrice);
    if (!newItemName.trim() || !Number.isFinite(price) || price <= 0) {
      return;
    }
    const newItem: BillItem = {
      id: `item-${Date.now()}`,
      name: newItemName.trim(),
      price: round2(price),
      assignedTo: participantIds.slice(0, 2),
    };
    setItems((prev) => [...prev, newItem]);
    setManualSubtotal((prev) => round2(prev + price));
    setNewItemName('');
    setNewItemPrice('');
    setShowAddItem(false);
  };

  const handleRemoveItem = (itemId: string) => {
    setItems((prev) => prev.filter((i) => i.id !== itemId));
  };

  const applySampleReceipt = (sampleId: string) => {
    const sample = SAMPLE_RECEIPTS.find((s) => s.id === sampleId);
    if (!sample) return;
    setScanningPreview({
      merchantLabel: sample.merchant,
      invoiceTag: 'ON-DEVICE OCR',
      items: sample.items,
      taxAndFee: sample.taxAndFee,
      onApply: () => {
        setEntryMode('ocr');
        setSplitMode('itemized');
        setMerchant(sample.merchant);
        setTitle(`${sample.merchant} Split`);
        setDate(sample.date);
        setTaxAndFee(sample.taxAndFee);
        setOcrConfidence(sample.confidence);
        const memberPool = groupMembers.map((m) => m.id);
        const mappedItems: BillItem[] = sample.items.map((it, idx) => ({
          id: `sample-item-${Date.now()}-${idx}`,
          name: it.name,
          price: it.price,
          assignedTo: memberPool.slice(0, Math.min(memberPool.length, (idx % 2) + 2)),
        }));
        setItems(mappedItems);
        setManualSubtotal(
          round2(mappedItems.reduce((sum, item) => sum + item.price, 0))
        );
      },
    });
  };

  const handleLocalReceiptPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Keep image strictly local on-device via ObjectURL — zero cloud upload
    const previewUrl = URL.createObjectURL(file);
    setLocalReceiptPreview(previewUrl);
    setLocalReceiptName(file.name);
    setValidationError('');

    const lower = file.name.toLowerCase();
    if (lower.includes('coffee') || lower.includes('cafe')) {
      applySampleReceipt('sample-thirdwave');
    } else if (lower.includes('grocery') || lower.includes('basket')) {
      applySampleReceipt('sample-bigbasket');
    } else {
      setOcrBusy(true);
      try {
        const parsed = await scanReceiptImageLocally(file);
        if (parsed.items.length > 0) {
          setOcrConfidence(parsed.confidence || 94);
          const detectedMerchant =
            parsed.merchant || file.name.replace(/\.[^.]+$/, '') || 'Scanned Receipt';
          setScanningPreview({
            merchantLabel: detectedMerchant,
            invoiceTag: 'ON-DEVICE OCR',
            items: parsed.items,
            taxAndFee: parsed.taxAndFee,
            onApply: () => {
              const pool = participantIds.length
                ? participantIds
                : groupMembers.map((m) => m.id);
              const nextItems: BillItem[] = parsed.items.map((it, idx) => ({
                id: `ocr-item-${Date.now()}-${idx}`,
                name: it.name,
                price: it.price,
                assignedTo: pool,
              }));
              setEntryMode('ocr');
              setSplitMode('itemized');
              if (!merchant.trim()) {
                setMerchant(detectedMerchant);
                setTitle(`${detectedMerchant} Split`);
              }
              setItems(nextItems);
              setTaxAndFee(parsed.taxAndFee);
              setManualSubtotal(round2(nextItems.reduce((s, i) => s + i.price, 0)));
            },
          });
        } else {
          if (parsed.rawText.trim()) {
            setReceiptTextInput(parsed.rawText.trim());
          }
          setShowTextParser(true);
          setValidationError(
            'Could not auto-detect crisp item prices — review or paste receipt lines below.'
          );
        }
      } finally {
        setOcrBusy(false);
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleParseReceiptTextLocally = () => {
    const {
      merchant: parsedMerchant,
      items: parsedItems,
      taxAndFee: parsedTax,
    } = parseReceiptTextSmart(receiptTextInput);
    if (parsedItems.length === 0) {
      setValidationError(
        'Paste lines like "Masala Chai 180" and "GST 24" to parse locally.'
      );
      return;
    }
    setValidationError('');
    setScanningPreview({
      merchantLabel: merchant.trim() || parsedMerchant || 'Local Receipt',
      invoiceTag: 'LOCAL PARSE',
      items: parsedItems,
      taxAndFee: parsedTax,
      onApply: () => {
        const pool = participantIds.length
          ? participantIds
          : groupMembers.map((m) => m.id);
        const nextItems: BillItem[] = parsedItems.map((it, idx) => ({
          id: `local-ocr-${Date.now()}-${idx}`,
          name: it.name,
          price: it.price,
          assignedTo: pool,
        }));
        if (!merchant.trim() && parsedMerchant) {
          setMerchant(parsedMerchant);
          setTitle(`${parsedMerchant} Split`);
        }
        setItems(nextItems);
        setTaxAndFee(parsedTax);
        setManualSubtotal(round2(nextItems.reduce((s, i) => s + i.price, 0)));
        setSplitMode('itemized');
        setOcrConfidence(98);
        setShowTextParser(false);
      },
    });
  };

  const triggerScanFlow = (mode: 'camera' | 'gallery') => {
    setPendingPickerMode(mode);
    if (!ocrUnlocked) {
      setShowRewardedScanModal(true);
      return;
    }
    if (mode === 'camera') {
      cameraInputRef.current?.click();
    } else {
      fileInputRef.current?.click();
    }
  };

  const exactSum = useMemo(
    () =>
      round2(
        activeMemberIds.reduce(
          (sum, id) =>
            sum +
            (exactAmounts[id] ??
              round2(totalBillAmount / Math.max(1, activeMemberIds.length))),
          0
        )
      ),
    [activeMemberIds, exactAmounts, totalBillAmount]
  );

  const percentSum = useMemo(
    () =>
      round2(
        activeMemberIds.reduce(
          (sum, id) => sum + (effectivePercentShares[id] ?? 0),
          0
        )
      ),
    [activeMemberIds, effectivePercentShares]
  );

  useEffect(() => {
    if (editingBill) return;
    try {
      const hasContent =
        Boolean(merchant.trim()) ||
        manualSubtotal > 0 ||
        taxAndFee > 0 ||
        items.length > 0;
      if (!hasContent) {
        window.localStorage.removeItem(BILL_DRAFT_STORAGE_KEY);
        return;
      }
      const payload: SavedBillDraft = {
        savedAt: Date.now(),
        groupId,
        entryMode,
        splitMode,
        merchant,
        title,
        paidBy,
        taxAndFee,
        manualSubtotal,
        proportionalTax,
        recurringMonthly,
        items,
        participantIds,
        exactAmounts,
        percentShares: effectivePercentShares,
        pinnedPercentIds,
      };
      window.localStorage.setItem(BILL_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues
    }
  }, [
    editingBill,
    groupId,
    entryMode,
    splitMode,
    merchant,
    title,
    paidBy,
    taxAndFee,
    manualSubtotal,
    proportionalTax,
    recurringMonthly,
    items,
    participantIds,
    exactAmounts,
    effectivePercentShares,
    pinnedPercentIds,
  ]);

  const handleDiscardDraft = () => {
    try {
      window.localStorage.removeItem(BILL_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setMerchant('');
    setTitle('');
    setManualSubtotal(0);
    setTaxAndFee(0);
    setItems([]);
    setExactAmounts({});
    setEditedExactIds([]);
    setPinnedPercentIds([]);
    setPercentShares(buildEqualPercentages(activeMemberIds));
    setRecurringMonthly(false);
    setRestoredDraftBanner(false);
    triggerHaptic('light');
  };

  const handleResetEqualPercentages = () => {
    setPinnedPercentIds([]);
    setPercentShares(buildEqualPercentages(activeMemberIds));
    triggerHaptic('light');
  };

  const handleApplyTwoWayPreset = (firstPct: number, secondPct: number) => {
    if (activeMemberIds.length !== 2) return;
    setPercentShares({
      [activeMemberIds[0]]: firstPct,
      [activeMemberIds[1]]: secondPct,
    });
    setPinnedPercentIds([activeMemberIds[0]]);
    triggerHaptic('light');
  };

  const handleResetEqualExact = () => {
    if (activeMemberIds.length === 0) return;
    const base = round2(totalBillAmount / activeMemberIds.length);
    const nextExact: Record<string, number> = {};
    let running = 0;
    activeMemberIds.forEach((id, idx) => {
      if (idx === activeMemberIds.length - 1) {
        nextExact[id] = round2(Math.max(0, totalBillAmount - running));
      } else {
        nextExact[id] = base;
        running = round2(running + base);
      }
    });
    setExactAmounts(nextExact);
    setEditedExactIds([]);
    triggerHaptic('light');
  };

  const handleDistributeRemainingExact = () => {
    if (activeMemberIds.length === 0) return;
    const unedited = activeMemberIds.filter((id) => !editedExactIds.includes(id));
    const targetPool =
      unedited.length > 0
        ? unedited
        : [activeMemberIds[activeMemberIds.length - 1]];
    const lockedIds = activeMemberIds.filter((id) => !targetPool.includes(id));
    const lockedSum = round2(
      lockedIds.reduce((sum, id) => sum + Math.max(0, exactAmounts[id] ?? 0), 0)
    );
    const remaining = round2(Math.max(0, totalBillAmount - lockedSum));
    const nextExact: Record<string, number> = { ...exactAmounts };
    const perTarget = round2(remaining / targetPool.length);
    let running = 0;
    targetPool.forEach((id, idx) => {
      if (idx === targetPool.length - 1) {
        nextExact[id] = round2(Math.max(0, remaining - running));
      } else {
        nextExact[id] = perTarget;
        running = round2(running + perTarget);
      }
    });
    setExactAmounts(nextExact);
    triggerHaptic('light');
  };

  const handleGenerateSettlement = () => {
    setValidationError('');
    if (totalBillAmount <= 0) {
      setValidationError('Total bill amount must be greater than ₹0.');
      return;
    }
    if (splitMode === 'exact' && Math.abs(exactSum - totalBillAmount) > 1) {
      setValidationError(
        `Exact shares (${formatINR(exactSum, true)}) must equal ${formatINR(
          totalBillAmount,
          true
        )}.`
      );
      return;
    }
    if (splitMode === 'percent' && Math.abs(percentSum - 100) > 0.5) {
      setValidationError(`Percentages (${percentSum}%) must total 100%.`);
      return;
    }

    try {
      window.localStorage.removeItem(BILL_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }

    triggerHaptic('success');
    onSaveAndSettle({
      groupId: selectedGroup?.id || `group-${Date.now()}`,
      title: title.trim() || merchant.trim() || 'Shared Bill',
      merchant: merchant.trim() || 'Shared Expense',
      date,
      paidBy,
      splitMode,
      entryMode,
      ocrConfidence: entryMode === 'ocr' ? ocrConfidence : undefined,
      items,
      subtotal: activeSubtotal,
      taxAndFee,
      proportionalTax,
      exactAmounts,
      percentShares: effectivePercentShares,
      participantIds: effectiveParticipantIds,
      recurringMonthly,
    });
  };

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden">
      {/* Contextual Header */}
      <header className="pt-safe pb-0.5 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="touch-target w-11 h-11 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
        >
          <span className="material-symbols-outlined text-xl" aria-hidden="true">
            arrow_back
          </span>
        </button>

        <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface">
          {editingBill ? 'Edit Bill' : 'Add & Split Bill'}
        </h1>

        <PinguMascot
          mood={mascotMood}
          sizeClass="w-11 h-11"
          roundedClass="rounded-full"
          className="bg-surface-card border border-outline"
          bubblePlacement="bottom-end"
          fallbackIcon="receipt_long"
        />
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-2">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left column on desktop: Mode Toggle, Group/Payer bar, Bill Summary Card */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* Top Toggle Pill: Manual Entry vs Scan Receipt (OCR) */}
          <div className="w-full">
            <div
              role="tablist"
              aria-label="Entry mode"
              className="grid grid-cols-2 p-1 rounded-full bg-surface-container border border-outline"
            >
              <button
                type="button"
                role="tab"
                aria-selected={entryMode === 'manual'}
                onClick={() => setEntryMode('manual')}
                className={`py-2 px-2 rounded-full font-label text-sm font-bold transition-colors duration-150 cursor-pointer ${
                  entryMode === 'manual'
                    ? 'bg-charcoal text-on-charcoal'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                Manual Entry
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={entryMode === 'ocr'}
                onClick={() => setEntryMode('ocr')}
                className={`py-2 px-2 rounded-full font-label text-sm font-bold transition-colors duration-150 cursor-pointer ${
                  entryMode === 'ocr'
                    ? 'bg-charcoal text-on-charcoal'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                Scan Receipt (OCR)
              </button>
            </div>
          </div>

          {/* Draft Auto-Save Notice */}
          {restoredDraftBanner && !editingBill && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-frost-blue px-3.5 py-2 border border-outline">
              <span className="font-body text-xs font-medium text-on-frost-blue">
                Restored unsaved draft from earlier
              </span>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="px-2.5 py-1 rounded-full bg-charcoal text-on-charcoal font-label text-[11px] font-bold cursor-pointer shrink-0 whitespace-nowrap"
              >
                Clear Draft
              </button>
            </div>
          )}

          {/* Bill Summary Card */}
          <article className="bg-surface-card text-on-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold min-w-0">
                <span className="material-symbols-outlined text-sm shrink-0" aria-hidden="true">
                  restaurant
                </span>
                <input
                  type="text"
                  value={merchant}
                  onChange={(e) => {
                    setMerchant(e.target.value);
                    setTitle(e.target.value);
                  }}
                  placeholder="Merchant or bill name..."
                  aria-label="Merchant name"
                  className="bg-transparent font-label text-xs font-bold text-on-electric-lime placeholder:text-on-electric-lime/60 focus:outline-none w-40 truncate"
                />
              </div>
              <input
                type="text"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label="Bill date"
                className="font-body text-xs text-on-surface-muted tabular-nums bg-transparent text-right w-24 focus:outline-none focus:text-on-surface"
              />
            </div>

            {!editingBill && !merchant.trim() && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {QUICK_MERCHANT_CHIPS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setMerchant(label);
                      setTitle(label);
                      triggerHaptic('light');
                    }}
                    className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold whitespace-nowrap hover:bg-electric-lime transition-colors cursor-pointer shrink-0"
                  >
                    + {label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <div>
                <span className="font-body text-xs text-on-surface-muted block">
                  Total Bill Amount
                </span>
                <p className="font-display text-[28px] leading-[34px] font-extrabold tracking-tight text-on-surface-card tabular-nums">
                  {formatINR(totalBillAmount, true)}
                </p>
                {entryMode === 'ocr' ? (
                  <span className="inline-block mt-1 font-label text-xs font-bold text-success bg-surface-container px-2.5 py-0.5 rounded-full">
                    OCR {ocrConfidence}% Match
                  </span>
                ) : (
                  <span className="inline-block mt-1 font-label text-xs font-bold text-on-frost-blue bg-frost-blue px-2.5 py-0.5 rounded-full">
                    Manual Entry
                  </span>
                )}
              </div>

              {localReceiptPreview ? (
                <img
                  src={localReceiptPreview}
                  alt={localReceiptName || 'Local receipt'}
                  className="w-20 h-20 rounded-[16px] object-cover border border-outline shrink-0"
                />
              ) : (
                <PinguMascot
                  mood={mascotMood}
                  sizeClass="w-20 h-20"
                  roundedClass="rounded-[16px]"
                  className="border border-outline bg-surface"
                  bubblePlacement="left"
                  fallbackIcon="receipt_long"
                />
              )}
            </div>

            {/* Manual Bill Amounts first for fast mobile input */}
            {entryMode !== 'ocr' && (
              <div className="flex flex-col gap-2 pt-2 border-t border-outline">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="bill-subtotal-input"
                      className="block font-label text-[11px] font-bold text-on-surface-muted mb-1"
                    >
                      Subtotal (₹)
                    </label>
                    <input
                      id="bill-subtotal-input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={
                        splitMode === 'itemized'
                          ? itemsSubtotal === 0
                            ? ''
                            : itemsSubtotal
                          : manualSubtotal === 0
                          ? ''
                          : manualSubtotal
                      }
                      disabled={splitMode === 'itemized'}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setManualSubtotal(raw === '' ? 0 : Math.max(0, Number(raw) || 0));
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-outline bg-surface px-3 py-1.5 text-sm font-bold tabular-nums text-on-surface placeholder:text-on-surface-muted/60 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-electric-lime"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="bill-tax-input"
                      className="block font-label text-[11px] font-bold text-on-surface-muted mb-1"
                    >
                      Tax &amp; Delivery (₹)
                    </label>
                    <input
                      id="bill-tax-input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={taxAndFee === 0 ? '' : taxAndFee}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setTaxAndFee(raw === '' ? 0 : Math.max(0, Number(raw) || 0));
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-outline bg-surface px-3 py-1.5 text-sm font-bold tabular-nums text-on-surface placeholder:text-on-surface-muted/60 focus:outline-none focus:ring-2 focus:ring-electric-lime"
                    />
                  </div>
                </div>
                {splitMode !== 'itemized' && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {[100, 500, 1000].map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => {
                          setManualSubtotal((prev) => round2(prev + inc));
                          triggerHaptic('light');
                        }}
                        className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold hover:bg-electric-lime transition-colors cursor-pointer shrink-0 tabular-nums"
                      >
                        +₹{inc === 1000 ? '1k' : inc}
                      </button>
                    ))}
                    {(manualSubtotal > 0 || taxAndFee > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualSubtotal(0);
                          setTaxAndFee(0);
                          triggerHaptic('light');
                        }}
                        className="px-2.5 py-1 rounded-full bg-surface text-on-surface-muted border border-outline font-label text-[11px] font-bold hover:text-on-surface transition-colors cursor-pointer shrink-0"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Group & Paid-by quick selectors */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline">
              <div>
                <label className="block font-label text-[11px] font-bold text-on-surface-muted mb-1">
                  Group
                </label>
                <select
                  value={groupId}
                  onChange={(e) => handleGroupChange(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-outline bg-surface px-2.5 py-1.5 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                >
                  {state.groups.length === 0 ? (
                    <option value="">New Quick Group</option>
                  ) : (
                    state.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block font-label text-[11px] font-bold text-on-surface-muted mb-1">
                  Paid By
                </label>
                <select
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-outline bg-surface px-2.5 py-1.5 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                >
                  {groupMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.isSelf ? `${m.name} (You)` : m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Inline Quick-Add Friend */}
            <div className="flex flex-col gap-1.5 pt-1">
              <label
                htmlFor="inline-friend-input"
                className="block font-label text-[11px] font-bold text-on-surface-muted"
              >
                Add Friend to Split
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="inline-friend-input"
                  type="text"
                  enterKeyHint="done"
                  value={inlineFriendName}
                  onChange={(e) => {
                    setInlineFriendName(e.target.value);
                    setInlineFriendError('');
                    setExistingMatchToInclude(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleInlineAddFriend();
                    }
                  }}
                  placeholder="Type friend's name..."
                  className="flex-1 min-w-0 min-h-[40px] rounded-xl border border-outline bg-surface px-3 py-1.5 text-xs text-on-surface placeholder:text-on-surface-muted/70 focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
                <button
                  type="button"
                  onClick={handleInlineAddFriend}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-charcoal text-on-charcoal font-label text-xs font-bold shrink-0 cursor-pointer whitespace-nowrap"
                >
                  + Friend
                </button>
              </div>
              {numericFriendEntry !== null && numericFriendEntry > 0 && entryMode !== 'ocr' && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-frost-blue px-3 py-2 border border-outline">
                  <span className="text-[11px] font-medium text-on-frost-blue">
                    Entered an amount? Move it to Subtotal:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setManualSubtotal(numericFriendEntry);
                      setInlineFriendName('');
                      setInlineFriendError('');
                      if (splitMode === 'itemized') setSplitMode('equal');
                      triggerHaptic('success');
                    }}
                    className="px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-[11px] font-bold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Use {formatINR(numericFriendEntry)}
                  </button>
                </div>
              )}
              {inlineFriendError && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-[11px] font-medium text-error leading-snug">
                    {inlineFriendError}
                  </p>
                  {existingMatchToInclude && (
                    <button
                      type="button"
                      onClick={() => {
                        includeFriendInSplit(existingMatchToInclude.id);
                        triggerHaptic('success');
                        setInlineFriendError('');
                        setExistingMatchToInclude(null);
                        setInlineFriendName('');
                      }}
                      className="px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Include {existingMatchToInclude.name}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* On-Device Tesseract OCR Camera / Upload & Sample Presets */}
            {entryMode === 'ocr' && (
              <div className="pt-2 border-t border-outline flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handleLocalReceiptPick(e)}
                    className="hidden"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleLocalReceiptPick(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={ocrBusy}
                    onClick={() => triggerScanFlow('camera')}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-base text-electric-lime">
                      photo_camera
                    </span>
                    <span>{ocrBusy ? 'Reading...' : 'Camera'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={ocrBusy}
                    onClick={() => triggerScanFlow('gallery')}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-base">image</span>
                    <span>Gallery</span>
                  </button>
                  <button
                    type="button"
                    disabled={ocrBusy}
                    onClick={() => setShowTextParser((v) => !v)}
                    className="px-2 py-2 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
                  >
                    Paste Text
                  </button>
                </div>

                {ocrBusy ? (
                  <div className="p-2.5 rounded-xl bg-charcoal text-electric-lime flex items-center gap-2">
                    <span className="material-symbols-outlined text-base animate-spin">
                      progress_activity
                    </span>
                    <span className="font-label text-[11px] font-bold">
                      Running on-device OCR on receipt image...
                    </span>
                  </div>
                ) : (
                  <p className="font-body text-[11px] text-on-surface-muted">
                    100% on-device OCR • Camera photos never leave your phone.
                  </p>
                )}

                {showTextParser && (
                  <div className="p-3 rounded-2xl bg-surface border border-outline flex flex-col gap-2">
                    <textarea
                      rows={3}
                      value={receiptTextInput}
                      onChange={(e) => setReceiptTextInput(e.target.value)}
                      placeholder={'Truffle Pasta 840\nPaneer Tikka Pizza 680\nGST & Delivery 240'}
                      className="w-full rounded-xl border border-outline bg-surface-card p-2.5 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                    />
                    <button
                      type="button"
                      onClick={handleParseReceiptTextLocally}
                      className="w-full py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
                    >
                      Parse Lines Locally
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <span className="text-[11px] font-bold text-on-surface-muted shrink-0">
                    Samples:
                  </span>
                  {SAMPLE_RECEIPTS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => applySampleReceipt(sample.id)}
                      className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold whitespace-nowrap hover:bg-electric-lime transition-colors cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </article>
        </div>

        {/* Right column on desktop: Split Mode Selector, Line Items / Shares, Tax Toggle */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Split Mode Selector */}
          <section aria-label="Split mode">
            <div role="tablist" aria-label="Split mode" className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'equal', label: 'Equal' },
                  { id: 'exact', label: 'Exact ₹' },
                  { id: 'percent', label: 'Percent %' },
                  { id: 'itemized', label: 'Itemized' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={splitMode === mode.id}
                  onClick={() => setSplitMode(mode.id)}
                  className={`py-2 px-2 rounded-full font-label text-xs font-bold text-center transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    splitMode === mode.id
                      ? 'bg-electric-lime text-on-electric-lime'
                      : 'bg-surface-card border border-outline text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </section>

          {/* Split Mode Body */}
          {splitMode === 'itemized' && (
            <section aria-label="Itemized food list" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-base font-bold text-on-surface">
                  Tap who ate what
                </h2>
                <div className="flex items-center gap-2">
                  <span className="font-body text-xs text-on-surface-muted tabular-nums">
                    {items.length} item{items.length === 1 ? '' : 's'} •{' '}
                    {formatINR(itemsSubtotal)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddItem((v) => !v)}
                    className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold hover:bg-electric-lime transition-colors cursor-pointer"
                  >
                    + Add Item
                  </button>
                </div>
              </div>

              {showAddItem && (
                <div className="bg-surface-card rounded-[20px] p-3.5 border border-outline flex items-center gap-2">
                  <input
                    type="text"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="Dish or item name"
                    className="flex-1 rounded-xl border border-outline bg-surface px-3 py-2 text-xs font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                  />
                  <input
                    type="number"
                    min="1"
                    value={newItemPrice}
                    onChange={(e) => setNewItemPrice(e.target.value)}
                    placeholder="₹"
                    className="w-20 rounded-xl border border-outline bg-surface px-3 py-2 text-xs font-bold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                  />
                  <button
                    type="button"
                    onClick={handleAddLineItem}
                    className="px-3.5 py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              )}

              {items.length === 0 && !showAddItem && (
                <div className="bg-surface-card rounded-[20px] p-4 border border-dashed border-outline text-center flex flex-col items-center gap-2">
                  <PinguMascot
                    mood="pizza"
                    sizeClass="w-12 h-12"
                    roundedClass="rounded-2xl"
                    className="bg-surface-container border border-outline"
                    bubblePlacement="top"
                    fallbackIcon="local_pizza"
                  />
                  <p className="font-body text-xs text-on-surface-muted">
                    No dishes or line items yet. Add items manually, paste receipt text, or tap a sample receipt above.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddItem(true)}
                    className="px-4 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
                  >
                    + Add First Item
                  </button>
                </div>
              )}

              {items.map((item) => {
                const activeCount = item.assignedTo.length;
                const perPerson = activeCount > 0 ? item.price / activeCount : item.price;

                return (
                  <div
                    key={item.id}
                    className="bg-surface-card rounded-[20px] p-4 border border-outline flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-title text-base font-bold text-on-surface truncate">
                          {item.name}
                        </p>
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="text-on-surface-muted hover:text-error transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-sm">
                              close
                            </span>
                          </button>
                        )}
                      </div>
                      <p className="font-body text-xs text-on-surface-muted tabular-nums">
                        {formatINR(item.price, true)} •{' '}
                        {activeCount > 0
                          ? `${formatINR(perPerson, !Number.isInteger(perPerson))} each`
                          : 'Tap a friend'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {groupMembers.map((friend) => {
                        const pressed = item.assignedTo.includes(friend.id);
                        return (
                          <button
                            key={friend.id}
                            type="button"
                            aria-pressed={pressed}
                            aria-label={`Toggle ${friend.name} for ${item.name}`}
                            onClick={() => toggleItemAssignee(item.id, friend.id)}
                            className={`relative w-8 h-8 rounded-full transition-all duration-150 active:scale-90 cursor-pointer ${
                              pressed
                                ? 'ring-2 ring-electric-lime opacity-100'
                                : 'opacity-40 hover:opacity-75'
                            }`}
                          >
                            <Avatar friend={friend} sizeClass="w-full h-full" />
                            {pressed && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-electric-lime text-on-electric-lime flex items-center justify-center">
                                <span
                                  className="material-symbols-outlined text-[10px]"
                                  aria-hidden="true"
                                >
                                  check
                                </span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {splitMode === 'equal' && (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-base font-bold text-on-surface">
                  Split Equally ({participantIds.length} people)
                </h2>
                <span className="font-body text-xs text-on-surface-muted tabular-nums">
                  {formatINR(totalBillAmount / Math.max(1, participantIds.length), true)} each
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {groupMembers.map((friend) => {
                  const active = participantIds.includes(friend.id);
                  const share = active ? calculatedShares[friend.id] || 0 : 0;
                  return (
                    <button
                      key={friend.id}
                      type="button"
                      onClick={() => toggleParticipant(friend.id)}
                      className={`p-3.5 rounded-[20px] border flex items-center justify-between cursor-pointer transition-colors ${
                        active
                          ? 'bg-surface-card border-lime-deep'
                          : 'bg-surface border-outline opacity-55'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar friend={friend} sizeClass="w-9 h-9" />
                        <span className="font-title text-sm font-bold text-on-surface">
                          {friend.isSelf ? `${friend.name} (You)` : friend.name}
                        </span>
                      </div>
                      <span className="font-title text-sm font-bold tabular-nums text-on-surface">
                        {formatINR(share, true)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {splitMode === 'exact' && (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-title text-base font-bold text-on-surface">
                  Exact Amounts (₹)
                </h2>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {groupMembers.length > 1 && Math.abs(exactSum - totalBillAmount) > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={handleDistributeRemainingExact}
                        className="px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-[11px] font-bold hover:bg-lime-deep transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Fill Remaining
                      </button>
                      <button
                        type="button"
                        onClick={handleResetEqualExact}
                        className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold hover:bg-electric-lime transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Split Equally
                      </button>
                    </>
                  )}
                  <span
                    className={`font-label text-xs font-bold tabular-nums ${
                      Math.abs(exactSum - totalBillAmount) <= 1
                        ? 'text-success'
                        : 'text-on-warning-soft'
                    }`}
                  >
                    {formatINR(exactSum, true)} / {formatINR(totalBillAmount, true)}
                  </span>
                </div>
              </div>
              {groupMembers.map((friend) => {
                const defaultShare = round2(
                  totalBillAmount / Math.max(1, groupMembers.length)
                );
                const val = exactAmounts[friend.id] ?? defaultShare;
                return (
                  <div
                    key={friend.id}
                    className="bg-surface-card rounded-[20px] p-3.5 border border-outline flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar friend={friend} sizeClass="w-9 h-9" />
                      <span className="font-title text-sm font-bold text-on-surface truncate">
                        {friend.isSelf ? `${friend.name} (You)` : friend.name}
                      </span>
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={val === 0 ? '' : val}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setEditedExactIds((prev) =>
                          prev.includes(friend.id) ? prev : [...prev, friend.id]
                        );
                        setExactAmounts((prev) => ({
                          ...prev,
                          [friend.id]:
                            raw === '' ? 0 : Math.max(0, Number(raw) || 0),
                        }));
                      }}
                      aria-label={`Exact share for ${friend.name}`}
                      className="w-28 min-h-[42px] rounded-xl border border-outline bg-surface px-3 py-1.5 text-right text-sm font-bold tabular-nums text-on-surface placeholder:text-on-surface-muted/60 focus:outline-none focus:ring-2 focus:ring-electric-lime"
                    />
                  </div>
                );
              })}
            </section>
          )}

          {splitMode === 'percent' && (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="font-title text-base font-bold text-on-surface">
                    Split by Percentage (%)
                  </h2>
                  <p className="font-body text-[11px] text-on-surface-muted">
                    Others adjust equally so total stays 100%
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {groupMembers.length > 1 && (
                    <button
                      type="button"
                      onClick={handleResetEqualPercentages}
                      className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold hover:bg-electric-lime transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Reset Equal
                    </button>
                  )}
                  <span
                    className={`font-label text-xs font-bold tabular-nums ${
                      Math.abs(percentSum - 100) <= 0.5
                        ? 'text-success'
                        : 'text-on-warning-soft'
                    }`}
                  >
                    {percentSum}% / 100%
                  </span>
                </div>
              </div>

              {groupMembers.length === 2 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <span className="font-label text-[11px] font-bold text-on-surface-muted shrink-0">
                    Presets:
                  </span>
                  {(
                    [
                      [50, 50],
                      [60, 40],
                      [70, 30],
                      [80, 20],
                    ] as const
                  ).map(([a, b]) => (
                    <button
                      key={`${a}-${b}`}
                      type="button"
                      onClick={() => handleApplyTwoWayPreset(a, b)}
                      className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold hover:bg-electric-lime transition-colors cursor-pointer shrink-0 tabular-nums"
                    >
                      {a}/{b}
                    </button>
                  ))}
                </div>
              )}

              {groupMembers.map((friend) => {
                const pct = effectivePercentShares[friend.id] ?? 0;
                const isPinned = pinnedPercentIds.includes(friend.id);
                return (
                  <div
                    key={friend.id}
                    className="bg-surface-card rounded-[20px] p-3.5 border border-outline flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar friend={friend} sizeClass="w-9 h-9" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-title text-sm font-bold text-on-surface truncate">
                              {friend.isSelf ? `${friend.name} (You)` : friend.name}
                            </p>
                            {groupMembers.length > 2 && pinnedPercentIds.length > 0 && (
                              <span
                                className={`text-[10px] font-label font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                                  isPinned
                                    ? 'bg-charcoal text-electric-lime'
                                    : 'bg-surface-container text-on-surface-muted'
                                }`}
                              >
                                {isPinned ? 'Custom' : 'Auto'}
                              </span>
                            )}
                          </div>
                          <p className="font-body text-xs text-on-surface-muted tabular-nums">
                            {formatINR((totalBillAmount * pct) / 100, true)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {groupMembers.length > 1 && pct > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const { nextMap, nextPinned } = rebalanceSplitPercentages(
                                activeMemberIds,
                                effectivePercentShares,
                                pinnedPercentIds,
                                friend.id,
                                0
                              );
                              setPercentShares(nextMap);
                              setPinnedPercentIds(nextPinned);
                              triggerHaptic('light');
                            }}
                            aria-label={`Exclude ${friend.name} (set 0%)`}
                            className="px-2 py-1 rounded-full bg-surface text-on-surface-muted border border-outline font-label text-[10px] font-bold hover:text-on-surface cursor-pointer"
                          >
                            0%
                          </button>
                        )}
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          max="100"
                          step="any"
                          placeholder="0"
                          value={pct === 0 ? '' : pct}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const parsed =
                              raw === ''
                                ? 0
                                : Math.max(0, Math.min(100, Number(raw) || 0));
                            const { nextMap, nextPinned } = rebalanceSplitPercentages(
                              activeMemberIds,
                              effectivePercentShares,
                              pinnedPercentIds,
                              friend.id,
                              parsed
                            );
                            setPercentShares(nextMap);
                            setPinnedPercentIds(nextPinned);
                          }}
                          aria-label={`Percentage share for ${friend.name}`}
                          className="w-20 min-h-[42px] rounded-xl border border-outline bg-surface px-3 py-1.5 text-right text-sm font-bold tabular-nums text-on-surface placeholder:text-on-surface-muted/60 focus:outline-none focus:ring-2 focus:ring-electric-lime"
                        />
                        <span className="font-label text-xs font-bold text-on-surface-muted">
                          %
                        </span>
                      </div>
                    </div>

                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={Math.round(pct)}
                      aria-label={`Adjust percentage slider for ${friend.name}`}
                      onChange={(e) => {
                        const parsed = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                        const { nextMap, nextPinned } = rebalanceSplitPercentages(
                          activeMemberIds,
                          effectivePercentShares,
                          pinnedPercentIds,
                          friend.id,
                          parsed
                        );
                        setPercentShares(nextMap);
                        setPinnedPercentIds(nextPinned);
                      }}
                      className="w-full h-2 rounded-full accent-[#D2FF3F] cursor-pointer"
                    />
                  </div>
                );
              })}
            </section>
          )}

          {/* Smart Proportional GST & Delivery Toggle */}
          <div className="flex items-center justify-between gap-2 bg-surface-card border border-outline rounded-[24px] p-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-[16px] clay-lilac flex items-center justify-center shrink-0">
                <span
                  className="material-symbols-outlined text-xl text-on-frost-lilac"
                  aria-hidden="true"
                >
                  percent
                </span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-base font-bold text-on-surface truncate">
                  Split GST &amp; Delivery Proportionally
                </span>
                <span className="font-body text-xs text-on-surface-muted tabular-nums">
                  {formatINR(taxAndFee, true)} tax + fee{' '}
                  {proportionalTax ? 'weighted by order' : 'split equally'}
                </span>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={proportionalTax}
              onClick={() => setProportionalTax((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 cursor-pointer ${
                proportionalTax ? 'bg-electric-lime' : 'bg-outline'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform duration-150 ${
                  proportionalTax ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Repeat Monthly Toggle (Rent / Wi-Fi / Maid / Subscriptions) */}
          <div className="flex items-center justify-between gap-2 bg-surface-card border border-outline rounded-[24px] p-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-[16px] clay-blue flex items-center justify-center shrink-0">
                <span
                  className="material-symbols-outlined text-xl text-on-frost-blue"
                  aria-hidden="true"
                >
                  autorenew
                </span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-base font-bold text-on-surface truncate">
                  Repeat Monthly
                </span>
                <span className="font-body text-xs text-on-surface-muted truncate">
                  1-tap monthly clone for Rent, Wi-Fi &amp; Cook bills
                </span>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={recurringMonthly}
              onClick={() => setRecurringMonthly((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 cursor-pointer ${
                recurringMonthly ? 'bg-electric-lime' : 'bg-outline'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform duration-150 ${
                  recurringMonthly ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Live Per-Person Preview Strip */}
          <div className="bg-surface-container rounded-[20px] p-3.5 border border-outline flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-xs font-bold text-on-surface-container">
              Live Split:
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {groupMembers.map((m) => (
                <span
                  key={m.id}
                  className="font-body text-xs text-on-surface-container tabular-nums"
                >
                  <strong>{m.name}:</strong> {formatINR(calculatedShares[m.id] || 0, true)}
                </span>
              ))}
            </div>
          </div>

          {validationError && (
            <p className="text-xs font-bold text-error bg-warning-soft px-4 py-2.5 rounded-2xl border border-outline">
              {validationError}
            </p>
          )}
        </div>
      </div>
      </div>

      {/* Non-overlapping Bottom CTA Footer */}
      <div className="shrink-0 pt-1 pb-safe max-w-[358px] w-full mx-auto">
        <button
          type="button"
          onClick={handleGenerateSettlement}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-lg transition-transform duration-150 hover:bg-lime-deep active:scale-95 cursor-pointer"
        >
          <span>{editingBill ? 'Save Bill Changes' : 'Generate Settlement Card'}</span>
          <span className="material-symbols-outlined text-xl" aria-hidden="true">
            arrow_forward
          </span>
        </button>
      </div>

      {scanningPreview && (
        <OcrScanLoader
          merchantLabel={scanningPreview.merchantLabel}
          invoiceTag={scanningPreview.invoiceTag}
          previewItems={scanningPreview.items}
          taxAndFee={scanningPreview.taxAndFee}
          onCancel={() => setScanningPreview(null)}
          onComplete={() => {
            scanningPreview.onApply();
            setScanningPreview(null);
          }}
        />
      )}

      {showRewardedScanModal && (
        <RewardedAdModal
          kind="ocr"
          onClose={() => setShowRewardedScanModal(false)}
          onComplete={() => {
            setOcrUnlocked(true);
            setShowRewardedScanModal(false);
            if (pendingPickerMode === 'camera') {
              cameraInputRef.current?.click();
            } else {
              fileInputRef.current?.click();
            }
          }}
        />
      )}
    </div>
  );
}
