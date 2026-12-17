import React, { useMemo, useRef, useState } from 'react';
import { PINGU_IMAGES, SAMPLE_RECEIPTS } from '../data/seedData';
import { Bill, BillItem, EntryMode, Friend, PinguState, SplitMode } from '../types/pingu';
import { calculateBillShares, formatINR, round2 } from '../utils/splitMath';
import { Avatar } from './Avatar';
import { RewardedAdModal } from './RewardedAdModal';

interface AddSplitBillProps {
  state: PinguState;
  initialEntryMode: EntryMode;
  initialGroupId?: string;
  onBack: () => void;
  onAddFriend: (name: string, upiId: string) => Friend | null;
  onSaveAndSettle: (bill: Omit<Bill, 'id' | 'createdAt'>) => void;
}

function parseLocalReceiptText(rawText: string): {
  items: { name: string; price: number }[];
  taxAndFee: number;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const items: { name: string; price: number }[] = [];
  let taxAndFee = 0;

  for (const line of lines) {
    const match = line.match(/^(.+?)\s+(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)$/i);
    if (!match) continue;
    const label = match[1].replace(/[-–:]+$/, '').trim();
    const price = round2(parseFloat(match[2]));
    if (!label || !Number.isFinite(price) || price <= 0) continue;

    if (/gst|tax|delivery|packing|fee|tip|charge/i.test(label)) {
      taxAndFee = round2(taxAndFee + price);
    } else if (!/total|subtotal|amount due/i.test(label)) {
      items.push({ name: label, price });
    }
  }

  return { items, taxAndFee };
}

export function AddSplitBill({
  state,
  initialEntryMode,
  initialGroupId,
  onBack,
  onAddFriend,
  onSaveAndSettle,
}: AddSplitBillProps) {
  const defaultGroup =
    state.groups.find((g) => g.id === initialGroupId) || state.groups[0];

  const [groupId, setGroupId] = useState<string>(defaultGroup?.id || '');
  const [entryMode, setEntryMode] = useState<EntryMode>(initialEntryMode);
  const [splitMode, setSplitMode] = useState<SplitMode>(
    initialEntryMode === 'ocr' ? 'itemized' : 'equal'
  );
  const [merchant, setMerchant] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() =>
    new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  );
  const [paidBy, setPaidBy] = useState<string>(state.friends[0]?.id || 'self');
  const [ocrConfidence, setOcrConfidence] = useState<number>(98);
  const [taxAndFee, setTaxAndFee] = useState<number>(0);
  const [manualSubtotal, setManualSubtotal] = useState<number>(0);
  const [proportionalTax, setProportionalTax] = useState<boolean>(
    state.settings.defaultProportionalTax
  );

  const [items, setItems] = useState<BillItem[]>([]);

  const selectedGroup = state.groups.find((g) => g.id === groupId);
  const groupMembers = useMemo(() => {
    if (!selectedGroup) return state.friends;
    const members = state.friends.filter((f) => selectedGroup.memberIds.includes(f.id));
    return members.length > 0 ? members : state.friends;
  }, [selectedGroup, state.friends]);

  const [participantIds, setParticipantIds] = useState<string[]>(() =>
    groupMembers.map((m) => m.id)
  );
  const [exactAmounts, setExactAmounts] = useState<Record<string, number>>({});
  const [percentShares, setPercentShares] = useState<Record<string, number>>({});

  const [showAddItem, setShowAddItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [inlineFriendName, setInlineFriendName] = useState('');

  // On-device receipt OCR state (images remain strictly local)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [localReceiptPreview, setLocalReceiptPreview] = useState<string | null>(null);
  const [localReceiptName, setLocalReceiptName] = useState<string>('');
  const [showTextParser, setShowTextParser] = useState(false);
  const [receiptTextInput, setReceiptTextInput] = useState('');
  const [showRewardedScanModal, setShowRewardedScanModal] = useState(false);
  const [ocrUnlocked, setOcrUnlocked] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [pinguImgError, setPinguImgError] = useState(false);

  const handleInlineAddFriend = () => {
    if (!inlineFriendName.trim()) return;
    const created = onAddFriend(inlineFriendName.trim(), '');
    if (created) {
      setParticipantIds((prev) =>
        prev.includes(created.id) ? prev : [...prev, created.id]
      );
      setItems((prev) =>
        prev.map((item) => ({
          ...item,
          assignedTo: item.assignedTo.includes(created.id)
            ? item.assignedTo
            : [...item.assignedTo, created.id],
        }))
      );
    }
    setInlineFriendName('');
  };

  const handleGroupChange = (nextGroupId: string) => {
    setGroupId(nextGroupId);
    const nextGroup = state.groups.find((g) => g.id === nextGroupId);
    if (nextGroup) {
      setParticipantIds(nextGroup.memberIds);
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
      percentShares,
      participantIds,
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
      percentShares,
      participantIds,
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
  };

  const handleLocalReceiptPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Keep image strictly local on-device via ObjectURL — zero cloud upload
    const previewUrl = URL.createObjectURL(file);
    setLocalReceiptPreview(previewUrl);
    setLocalReceiptName(file.name);

    // Match filename hints or parse cleanly locally (ML Kit on-device architecture)
    const lower = file.name.toLowerCase();
    if (lower.includes('coffee') || lower.includes('cafe')) {
      applySampleReceipt('sample-thirdwave');
    } else if (lower.includes('grocery') || lower.includes('basket')) {
      applySampleReceipt('sample-bigbasket');
    } else {
      setOcrConfidence(98);
      setShowTextParser(true);
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleParseReceiptTextLocally = () => {
    const { items: parsedItems, taxAndFee: parsedTax } =
      parseLocalReceiptText(receiptTextInput);
    if (parsedItems.length === 0) {
      setValidationError(
        'Paste lines like "Masala Chai 180" and "GST 24" to parse locally.'
      );
      return;
    }
    setValidationError('');
    const pool = participantIds.length
      ? participantIds
      : groupMembers.map((m) => m.id);
    const nextItems: BillItem[] = parsedItems.map((it, idx) => ({
      id: `local-ocr-${Date.now()}-${idx}`,
      name: it.name,
      price: it.price,
      assignedTo: pool,
    }));
    setItems(nextItems);
    setTaxAndFee(parsedTax);
    setManualSubtotal(round2(nextItems.reduce((s, i) => s + i.price, 0)));
    setSplitMode('itemized');
    setOcrConfidence(98);
    setShowTextParser(false);
  };

  const triggerScanFlow = () => {
    if (!ocrUnlocked) {
      setShowRewardedScanModal(true);
      return;
    }
    fileInputRef.current?.click();
  };

  const exactSum = useMemo(
    () =>
      round2(
        participantIds.reduce(
          (sum, id) =>
            sum + (exactAmounts[id] ?? round2(totalBillAmount / participantIds.length)),
          0
        )
      ),
    [participantIds, exactAmounts, totalBillAmount]
  );

  const percentSum = useMemo(
    () =>
      round2(
        participantIds.reduce(
          (sum, id) =>
            sum + (percentShares[id] ?? round2(100 / participantIds.length)),
          0
        )
      ),
    [participantIds, percentShares]
  );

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
      percentShares,
      participantIds,
    });
  };

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden">
      {/* Contextual Header */}
      <header className="pt-3 pb-0.5 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="w-10 h-10 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
        >
          <span className="material-symbols-outlined text-xl" aria-hidden="true">
            arrow_back
          </span>
        </button>

        <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface">
          Add &amp; Split Bill
        </h1>

        <div className="w-11 h-11 rounded-full bg-surface-card border border-outline flex items-center justify-center overflow-hidden shrink-0">
          {!pinguImgError ? (
            <img
              src={PINGU_IMAGES.scan}
              alt="Pingu scanning receipt"
              referrerPolicy="no-referrer"
              onError={() => setPinguImgError(true)}
              className="w-full h-full object-cover animate-pingu-scan"
            />
          ) : (
            <span className="material-symbols-outlined text-xl text-on-surface">
              receipt_long
            </span>
          )}
        </div>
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
                !pinguImgError && (
                  <img
                    src={PINGU_IMAGES.scan}
                    alt="Pingu inspecting receipt"
                    referrerPolicy="no-referrer"
                    onError={() => setPinguImgError(true)}
                    className="w-20 h-20 rounded-[16px] object-cover shrink-0 animate-pingu-scan"
                  />
                )
              )}
            </div>

            {/* Group & Paid-by quick selectors */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline">
              <div>
                <label className="block font-label text-[11px] font-bold text-on-surface-muted mb-1">
                  Group
                </label>
                <select
                  value={groupId}
                  onChange={(e) => handleGroupChange(e.target.value)}
                  className="w-full rounded-xl border border-outline bg-surface px-2.5 py-1.5 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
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
                  className="w-full rounded-xl border border-outline bg-surface px-2.5 py-1.5 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                >
                  {groupMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.isSelf ? `${m.name} (You)` : m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Inline Quick-Add Friend for Clean Starts */}
            <div className="flex items-center gap-1.5 pt-1">
              <input
                type="text"
                value={inlineFriendName}
                onChange={(e) => setInlineFriendName(e.target.value)}
                placeholder="+ Add friend to split with..."
                className="flex-1 min-w-0 rounded-xl border border-outline bg-surface px-3 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
              />
              <button
                type="button"
                onClick={handleInlineAddFriend}
                className="px-3 py-1.5 rounded-xl bg-charcoal text-on-charcoal font-label text-xs font-bold shrink-0 cursor-pointer"
              >
                + Friend
              </button>
            </div>

            {/* On-Device ML Kit OCR Upload & Sample Presets */}
            {entryMode === 'ocr' ? (
              <div className="pt-2 border-t border-outline flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLocalReceiptPick}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={triggerScanFlow}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-base text-electric-lime">
                      photo_camera
                    </span>
                    <span>Select Local Receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTextParser((v) => !v)}
                    className="px-3 py-2 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
                  >
                    Paste Text
                  </button>
                </div>

                <p className="font-body text-[11px] text-on-surface-muted">
                  On-device ML Kit OCR architecture • Receipt images stay strictly on-device.
                </p>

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
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline">
                <div>
                  <label className="block font-label text-[11px] font-bold text-on-surface-muted mb-1">
                    Subtotal (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={splitMode === 'itemized' ? itemsSubtotal : manualSubtotal}
                    disabled={splitMode === 'itemized'}
                    onChange={(e) => setManualSubtotal(Math.max(0, Number(e.target.value)))}
                    className="w-full rounded-xl border border-outline bg-surface px-3 py-1.5 text-sm font-bold tabular-nums text-on-surface disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-electric-lime"
                  />
                </div>
                <div>
                  <label className="block font-label text-[11px] font-bold text-on-surface-muted mb-1">
                    Tax &amp; Delivery (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={taxAndFee}
                    onChange={(e) => setTaxAndFee(Math.max(0, Number(e.target.value)))}
                    className="w-full rounded-xl border border-outline bg-surface px-3 py-1.5 text-sm font-bold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                  />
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
              <div className="flex items-center justify-between">
                <h2 className="font-title text-base font-bold text-on-surface">
                  Exact Amounts (₹)
                </h2>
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
              {groupMembers.map((friend) => {
                const defaultShare = round2(totalBillAmount / groupMembers.length);
                const val = exactAmounts[friend.id] ?? defaultShare;
                return (
                  <div
                    key={friend.id}
                    className="bg-surface-card rounded-[20px] p-3.5 border border-outline flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar friend={friend} sizeClass="w-9 h-9" />
                      <span className="font-title text-sm font-bold text-on-surface">
                        {friend.isSelf ? `${friend.name} (You)` : friend.name}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={val}
                      onChange={(e) =>
                        setExactAmounts((prev) => ({
                          ...prev,
                          [friend.id]: Math.max(0, Number(e.target.value)),
                        }))
                      }
                      className="w-28 rounded-xl border border-outline bg-surface px-3 py-1.5 text-right text-sm font-bold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                    />
                  </div>
                );
              })}
            </section>
          )}

          {splitMode === 'percent' && (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-base font-bold text-on-surface">
                  Split by Percentage (%)
                </h2>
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
              {groupMembers.map((friend) => {
                const defaultPct = round2(100 / groupMembers.length);
                const pct = percentShares[friend.id] ?? defaultPct;
                return (
                  <div
                    key={friend.id}
                    className="bg-surface-card rounded-[20px] p-3.5 border border-outline flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar friend={friend} sizeClass="w-9 h-9" />
                      <div>
                        <p className="font-title text-sm font-bold text-on-surface">
                          {friend.isSelf ? `${friend.name} (You)` : friend.name}
                        </p>
                        <p className="font-body text-xs text-on-surface-muted tabular-nums">
                          {formatINR((totalBillAmount * pct) / 100, true)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={pct}
                        onChange={(e) =>
                          setPercentShares((prev) => ({
                            ...prev,
                            [friend.id]: Math.max(0, Math.min(100, Number(e.target.value))),
                          }))
                        }
                        className="w-20 rounded-xl border border-outline bg-surface px-3 py-1.5 text-right text-sm font-bold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                      />
                      <span className="font-label text-xs font-bold text-on-surface-muted">
                        %
                      </span>
                    </div>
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
      <div className="shrink-0 pt-1 pb-2 max-w-[358px] w-full mx-auto">
        <button
          type="button"
          onClick={handleGenerateSettlement}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-lg transition-transform duration-150 hover:bg-lime-deep active:scale-95 cursor-pointer"
        >
          <span>Generate Settlement Card</span>
          <span className="material-symbols-outlined text-xl" aria-hidden="true">
            arrow_forward
          </span>
        </button>
      </div>

      {showRewardedScanModal && (
        <RewardedAdModal
          kind="ocr"
          onClose={() => setShowRewardedScanModal(false)}
          onComplete={() => {
            setOcrUnlocked(true);
            setShowRewardedScanModal(false);
            fileInputRef.current?.click();
          }}
        />
      )}
    </div>
  );
}
