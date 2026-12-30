import { useEffect, useMemo, useRef, useState } from 'react';
import { isFirebaseConfigured } from '../config/firebaseConfig';
import { PinguMascotId } from '../data/seedData';
import {
  AuthUserSummary,
  Bill,
  Friend,
  PinguState,
  ShareCardTheme,
} from '../types/pingu';
import { openExternalUriSafe, triggerHaptic } from '../utils/mobileFeedback';
import {
  buildTripCsvReport,
  generateQrDataUrl,
  renderShareCardPngBlob,
  saveCsvUniversal,
  saveImageBlobUniversal,
} from '../utils/qrAndCardExport';
import {
  buildItemSummaryForFriend,
  buildTripWebLink,
  buildUpiAppLinks,
  buildUpiUri,
  buildWhatsAppShareUrl,
  computeGroupSettlement,
  formatINR,
  getBillTotal,
  round2,
  validateUpiId,
} from '../utils/splitMath';
import { Avatar } from './Avatar';
import { GoogleBackupCard } from './GoogleBackupCard';
import { UpiWaitingRadarModal } from './LoadingScreens';
import { PinguMascot } from './PinguMascot';
import { RewardedActionKind, RewardedAdModal } from './RewardedAdModal';

interface SmartSettlementProps {
  state: PinguState;
  authUser: AuthUserSummary;
  groupId: string;
  onBack: () => void;
  onAddBillToGroup: (groupId: string) => void;
  onEditBill: (bill: Bill) => void;
  onDeleteBill: (billId: string) => void;
  onCloneRecurringBill: (billId: string) => void;
  onEditGroup: (groupId: string) => void;
  onRenameGroup: (groupId: string, newName: string) => boolean;
  onTogglePaid: (
    groupId: string,
    fromId: string,
    toId: string,
    amount: number,
    existingTransferId?: string
  ) => void;
  onToggleLiveSync: (groupId: string) => void;
  liveSyncStatus?: {
    status: 'idle' | 'syncing' | 'synced' | 'error';
    message?: string;
    syncedAt?: number;
    ownerMismatch?: boolean;
  };
  onRetryLiveSync?: (groupId: string) => Promise<{ ok: boolean; message: string }>;
  onRegenerateLiveLink?: (groupId: string) => void;
  onPullTripUpdates: (groupId: string) => Promise<void>;
  onSyncCloudTrips: (uid: string) => Promise<number>;
  onDismissBackupNudge: () => void;
  onUnlockTheme: (theme: ShareCardTheme) => void;
  onOpenGuestPreview: (groupId: string) => void;
  onOpenDashboard: (groupId: string) => void;
  onOpenExpenseBreakdown: (billId: string) => void;
  onUpdateFriendUpi: (friendId: string, upiId: string) => void;
  onNotify: (message: string) => void;
}

const CARD_THEMES: {
  id: ShareCardTheme;
  label: string;
  containerClass: string;
  kickerClass: string;
  footerClass: string;
}[] = [
  {
    id: 'dark',
    label: 'Minimal Dark',
    containerClass: 'bg-charcoal text-on-charcoal',
    kickerClass: 'text-electric-lime',
    footerClass: 'text-outline',
  },
  {
    id: 'beach',
    label: 'Goa Beach Mode',
    containerClass: 'bg-gradient-to-br from-[#0C4A6E] to-[#0369A1] text-white',
    kickerClass: 'text-[#BAE6FD]',
    footerClass: 'text-[#E0F2FE]',
  },
  {
    id: 'nudge',
    label: 'Playful Nudge',
    containerClass: 'bg-gradient-to-br from-[#181D12] to-[#365314] text-white',
    kickerClass: 'text-[#FDE047]',
    footerClass: 'text-[#EEF3E0]',
  },
];

interface UpiChooserTarget {
  payeeName: string;
  upiId: string;
  amount: number;
  note: string;
}

export function SmartSettlement({
  state,
  authUser,
  groupId,
  onBack,
  onAddBillToGroup,
  onEditBill,
  onDeleteBill,
  onCloneRecurringBill,
  onEditGroup,
  onRenameGroup,
  onTogglePaid,
  onToggleLiveSync,
  liveSyncStatus,
  onRetryLiveSync,
  onRegenerateLiveLink,
  onPullTripUpdates,
  onSyncCloudTrips,
  onDismissBackupNudge,
  onUnlockTheme,
  onOpenGuestPreview,
  onOpenDashboard,
  onOpenExpenseBreakdown,
  onUpdateFriendUpi,
  onNotify,
}: SmartSettlementProps) {
  const group = state.groups.find((g) => g.id === groupId) || state.groups[0];
  const [mobileTab, setMobileTab] = useState<'settle' | 'card'>('settle');
  const [hopKey, setHopKey] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [editingUpi, setEditingUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState('');
  const [upiDraftError, setUpiDraftError] = useState('');
  const [renamingGroup, setRenamingGroup] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<string | null>(null);
  const [activeTheme, setActiveTheme] = useState<ShareCardTheme>('dark');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [showWaitingRadar, setShowWaitingRadar] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const [savedCardPreviewUrl, setSavedCardPreviewUrl] = useState<string | null>(null);
  const [upiChooserTarget, setUpiChooserTarget] = useState<UpiChooserTarget | null>(null);
  const billsSectionRef = useRef<HTMLElement | null>(null);
  const [rewardedPrompt, setRewardedPrompt] = useState<{
    kind: RewardedActionKind;
    pendingTheme?: ShareCardTheme;
  } | null>(null);

  const safeGroup = group || {
    id: '',
    name: 'Group',
    description: '',
    icon: 'group',
    clay: 'blue' as const,
    memberIds: ['self'],
    updatedAtLabel: '',
  };

  const isLiveShared = group ? state.liveSyncGroupIds.includes(group.id) : false;
  const liveShareUrl = buildTripWebLink(state.settings.customSubdomain, safeGroup.id);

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

  const groupBills = useMemo(
    () => state.bills.filter((b) => b.groupId === safeGroup.id),
    [state.bills, safeGroup.id]
  );

  const primaryBill = groupBills[0];

  const getFriend = (id: string): Friend | undefined =>
    state.friends.find((f) => f.id === id);

  const collectorId = useMemo(() => {
    let bestId = primaryBill?.paidBy || safeGroup.memberIds[0] || 'self';
    let bestBal = -Infinity;
    for (const [id, bal] of Object.entries(settlement.netBalances)) {
      if (bal > bestBal) {
        bestBal = bal;
        bestId = id;
      }
    }
    return bestId;
  }, [settlement.netBalances, primaryBill, safeGroup.memberIds]);

  const collector = getFriend(collectorId);
  const collectorCollects = Math.max(0, round2(settlement.netBalances[collectorId] || 0));
  const collectorUpi = (collector?.upiId || state.settings.userUpiId || '').trim();

  const qrAmount =
    settlement.pendingAmount > 0 ? settlement.pendingAmount : collectorCollects;

  const upiUri = useMemo(
    () =>
      collectorUpi
        ? buildUpiUri({
            upiId: collectorUpi,
            name: collector?.name || 'Pingu',
            amount: qrAmount,
            note: safeGroup.name,
          })
        : '',
    [collectorUpi, collector?.name, qrAmount, safeGroup.name]
  );

  useEffect(() => {
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    generateQrDataUrl(upiUri)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiUri]);

  const cardRows = useMemo(
    () =>
      safeGroup.memberIds
        .filter((id) => id !== collectorId)
        .map((memberId) => {
          const member = getFriend(memberId);
          const shareAmt = settlement.memberShares[memberId] || 0;
          const note =
            primaryBill && primaryBill.splitMode === 'itemized'
              ? buildItemSummaryForFriend(primaryBill, memberId)
              : 'Group share';
          const label = `${
            member?.isSelf ? `${member.name} (You)` : member?.name || 'Member'
          } (${note})`;
          return {
            memberId,
            label,
            value: formatINR(shareAmt, true),
          };
        }),
    [safeGroup.memberIds, collectorId, settlement.memberShares, primaryBill, state.friends]
  );

  if (!group) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6">
        <p className="font-title text-base font-bold text-on-surface">
          No active group selected
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const replayHop = () => setHopKey((k) => k + 1);

  const scrollToExistingBills = () => {
    triggerHaptic('light');
    if (mobileTab !== 'settle') {
      setMobileTab('settle');
      window.setTimeout(() => {
        billsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      billsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const buildCardPayload = () => ({
    groupName: group.name,
    subtitle: primaryBill?.title || `${group.name} Split`,
    theme: activeTheme,
    isSettled: settlement.isSettled,
    rows: cardRows.map((r) => ({ label: r.label, value: r.value })),
    collectorLabel: collector?.isSelf
      ? `${collector.name} (Paid)`
      : `${collector?.name || 'Payer'} (Paid Bill)`,
    collectorBadge: `Collects ${formatINR(collectorCollects, true)}`,
    upiId: collectorUpi,
    upiUri,
  });

  const formatShareSummary = () => {
    const firstPending = settlement.transfers.find((t) => !t.paid);
    const firstPendingPayee = firstPending ? getFriend(firstPending.toId) : collector;
    const payUpiId = (firstPendingPayee?.upiId || collectorUpi || '').trim();
    const directPayUri = payUpiId
      ? buildUpiUri({
          upiId: payUpiId,
          name: firstPendingPayee?.name || 'Pingu',
          amount: firstPending?.amount || qrAmount,
          note: group.name,
        })
      : upiUri;

    const transferLines =
      settlement.transfers.length > 0
        ? settlement.transfers.map((t) => {
            const from = getFriend(t.fromId)?.name || 'Member';
            const to = getFriend(t.toId);
            const toName = to?.isSelf ? `${to.name} (You)` : to?.name || 'Member';
            return `${t.paid ? '✅' : '⏳'} ${from} pays ${toName}: ${formatINR(t.amount, true)}`;
          })
        : [`✅ All balanced! Total spent: ${formatINR(settlement.totalSpent, true)}`];

    const lines = [
      `*${group.name}* — Pingu Split`,
      `Total: ${formatINR(settlement.totalSpent, true)}${
        settlement.pendingAmount > 0
          ? ` • Pending: ${formatINR(settlement.pendingAmount, true)}`
          : ' • All settled!'
      }`,
      '',
      ...transferLines,
      '',
      `🌐 View & Pay online: ${liveShareUrl}`,
      ...(payUpiId ? [`💳 UPI ID: ${payUpiId}`] : []),
      ...(directPayUri ? [`⚡ Pay via any UPI app: ${directPayUri}`] : []),
      '',
      'Split free with zero login on Pingu',
    ];
    return lines.join('\n');
  };

  // Opens WhatsApp directly with formatted split details + web link + universal UPI payment link
  const handleShareWhatsApp = async () => {
    triggerHaptic('medium');
    const summaryText = formatShareSummary();
    const waUrl = buildWhatsAppShareUrl(summaryText);

    try {
      await navigator.clipboard.writeText(summaryText);
    } catch {
      // Clipboard optional fallback
    }

    openExternalUriSafe(waUrl);
    onNotify('Opening WhatsApp with split summary, web link & UPI link!');
  };

  // Saves PNG card image reliably on both Web browsers and Capacitor native mobile app
  const handleDownloadPngOnly = async () => {
    if (savingImage) return;
    setSavingImage(true);
    triggerHaptic('light');
    try {
      const pngBlob = await renderShareCardPngBlob(buildCardPayload());
      if (!pngBlob) {
        onNotify('Could not render card image. Please try again.');
        return;
      }
      const filename = `${group.id}-pingu-card.png`;
      const result = await saveImageBlobUniversal({
        blob: pngBlob,
        filename,
        title: `${group.name} — Pingu Settlement Card`,
      });

      if (result.method === 'preview-fallback') {
        setSavedCardPreviewUrl(result.dataUrl);
        onNotify('Tap & hold or Share to save your PNG card!');
      } else if (result.method === 'filesystem' || result.method === 'native-share') {
        onNotify('Share sheet opened — save card image to your phone!');
      } else {
        setSavedCardPreviewUrl(result.dataUrl);
        onNotify('PNG card downloaded! You can also save or share below.');
      }
    } finally {
      setSavingImage(false);
    }
  };

  const handleCopyUpiLink = async (customTarget?: UpiChooserTarget) => {
    const targetUpi = customTarget?.upiId || collectorUpi;
    const link = customTarget
      ? buildUpiUri({
          upiId: customTarget.upiId,
          name: customTarget.payeeName,
          amount: customTarget.amount,
          note: customTarget.note,
        })
      : upiUri;

    if (!link) {
      setEditingUpi(true);
      setMobileTab('card');
      onNotify(`Enter ${collector?.name || 'collector'}'s UPI ID to generate link.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedLink(true);
    onNotify(`UPI link copied for ${targetUpi}`);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyLiveLink = async () => {
    try {
      await navigator.clipboard.writeText(liveShareUrl);
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedLiveLink(true);
    onNotify('Live trip link copied!');
    window.setTimeout(() => setCopiedLiveLink(false), 2000);
  };

  const handleSelectTheme = (themeId: ShareCardTheme) => {
    if (state.unlockedCardThemes.includes(themeId)) {
      setActiveTheme(themeId);
      return;
    }
    setRewardedPrompt({ kind: 'theme', pendingTheme: themeId });
  };

  const handleExportTripReport = () => {
    const csv = buildTripCsvReport({
      groupName: group.name,
      bills: groupBills.map((b) => ({
        title: b.title,
        date: b.date,
        paidByName: getFriend(b.paidBy)?.name || 'Member',
        total: getBillTotal(b),
      })),
      transfers: settlement.transfers.map((t) => ({
        from: getFriend(t.fromId)?.name || 'Member',
        to: getFriend(t.toId)?.name || 'Member',
        amount: t.amount,
        paid: t.paid,
      })),
    });

    void saveCsvUniversal({
      csv,
      filename: `${group.id}-pingu-report.csv`,
      title: `${group.name} Report`,
    }).then((res) => {
      if (res.method === 'clipboard') {
        onNotify('CSV copied to clipboard (paste in Sheets/Excel).');
      } else if (res.method === 'failed') {
        onNotify('Could not export CSV right now.');
      } else {
        onNotify('Trip CSV report exported!');
      }
    });
  };

  const handleSaveUpi = () => {
    const check = validateUpiId(upiDraft, true);
    if (!check.valid) {
      setUpiDraftError(check.error || 'Enter a valid UPI ID (e.g. name@okaxis).');
      triggerHaptic('light');
      return;
    }
    setUpiDraftError('');
    if (collector) {
      onUpdateFriendUpi(collector.id, check.cleaned);
      onNotify(`Updated ${collector.name}'s UPI ID`);
    }
    setEditingUpi(false);
  };

  const activeThemeStyle =
    CARD_THEMES.find((t) => t.id === activeTheme) || CARD_THEMES[0];

  const pulseMood: PinguMascotId = settlement.isSettled
    ? group.icon === 'beach_access'
      ? 'goa'
      : 'party'
    : group.icon === 'lunch_dining'
    ? 'chai'
    : group.icon === 'beach_access'
    ? 'goa'
    : 'wave';

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden relative">
      {/* Contextual Header */}
      <header className="pt-safe pb-0.5 flex items-center justify-between gap-2 shrink-0">
        {renamingGroup ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (onRenameGroup(group.id, groupNameDraft)) {
                triggerHaptic('success');
                onNotify(`Renamed group to "${groupNameDraft.trim()}"`);
              }
              setRenamingGroup(false);
            }}
            className="flex-1 min-w-0 flex items-center gap-1.5"
          >
            <input
              type="text"
              value={groupNameDraft}
              onChange={(e) => setGroupNameDraft(e.target.value)}
              aria-label="Group name"
              autoFocus
              className="flex-1 min-w-0 rounded-full border border-outline bg-surface-card px-3 py-1.5 text-sm font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shrink-0 cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setRenamingGroup(false)}
              className="px-2.5 py-1.5 rounded-full bg-surface-container text-on-surface-muted font-label text-xs font-bold shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to groups"
                className="touch-target w-10 h-10 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl" aria-hidden="true">
                  arrow_back
                </span>
              </button>

              <button
                type="button"
                onClick={() => onEditGroup(group.id)}
                aria-label={`Edit group ${group.name}`}
                className="flex items-center gap-1.5 min-w-0 group text-left cursor-pointer"
              >
                <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface truncate">
                  {group.name}
                </h1>
                <span
                  className="material-symbols-outlined text-base text-on-surface-muted group-hover:text-on-surface shrink-0"
                  aria-hidden="true"
                >
                  edit
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onOpenDashboard(group.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold shrink-0 shadow-sm hover:opacity-90 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                bar_chart
              </span>
              <span>Dashboard</span>
            </button>
          </>
        )}
      </header>

      {/* Mobile Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Group view mode"
        className="bg-surface-container rounded-full p-1 grid grid-cols-2 gap-1 shrink-0 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'settle'}
          onClick={() => {
            triggerHaptic('light');
            setMobileTab('settle');
          }}
          className={`py-2 px-3 rounded-full font-label text-xs font-bold text-center transition-all cursor-pointer whitespace-nowrap ${
            mobileTab === 'settle'
              ? 'bg-charcoal text-on-charcoal shadow-sm'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          Settle &amp; Live Link
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'card'}
          onClick={() => {
            triggerHaptic('light');
            setMobileTab('card');
          }}
          className={`py-2 px-3 rounded-full font-label text-xs font-bold text-center transition-all cursor-pointer whitespace-nowrap ${
            mobileTab === 'card'
              ? 'bg-charcoal text-on-charcoal shadow-sm'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          Share Card &amp; QR
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-24 flex flex-col gap-4">
        {/* At-a-Glance Group Balance Pulse Strip with Pingu */}
        <section
          aria-label="Group balance pulse"
          className="bg-charcoal text-on-charcoal rounded-[24px] p-4 flex items-center justify-between gap-3 shadow-sm shrink-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <PinguMascot
              mood={pulseMood}
              sizeClass="w-12 h-12"
              roundedClass="rounded-[16px]"
              className="border border-electric-lime/40 shrink-0"
              bubblePlacement="bottom-start"
              triggerKey={hopKey}
              onTap={replayHop}
            />
            <div className="min-w-0">
              <span className="font-body text-xs text-electric-lime block truncate">
                {settlement.isSettled
                  ? 'All settled up'
                  : `${formatINR(settlement.pendingAmount)} left to settle`}
              </span>
              <p className="font-headline text-lg font-bold text-on-charcoal tabular-nums truncate">
                {formatINR(settlement.totalSpent)} total
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={scrollToExistingBills}
            aria-label={`Jump to ${groupBills.length} existing bill${groupBills.length === 1 ? '' : 's'}`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold tabular-nums shrink-0 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-sm"
              style={{ fontVariationSettings: "'FILL' 1" }}
              aria-hidden="true"
            >
              {settlement.isSettled ? 'check_circle' : 'receipt_long'}
            </span>
            <span>
              {groupBills.length} bill{groupBills.length === 1 ? '' : 's'}
            </span>
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              arrow_downward
            </span>
          </button>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* TAB 1 / Left Column: Minimized Transfers + Live Link + Group Bills */}
          <div
            className={`lg:col-span-6 flex-col gap-5 ${
              mobileTab === 'settle' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Who Pays Whom (Combined Settlements) */}
            <section aria-label="Who pays whom" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-headline text-lg font-bold text-on-surface">
                    Who Pays Whom ({settlement.transfers.length})
                  </h2>
                  <p className="font-body text-[11px] text-on-surface-muted truncate">
                    Combined across all bills into fewest UPI payments
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWaitingRadar(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold shrink-0 transition-transform active:scale-95 hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base" aria-hidden="true">
                    radar
                  </span>
                  <span>Waiting Radar</span>
                </button>
              </div>

              {settlement.transfers.length === 0 ? (
                <article className="bg-surface-card rounded-[24px] p-5 border border-outline shadow-sm text-center flex flex-col items-center gap-2">
                  <PinguMascot
                    mood="chillVibes"
                    sizeClass="w-16 h-16"
                    roundedClass="rounded-2xl"
                    className="bg-charcoal border border-outline"
                    bubblePlacement="top"
                    fallbackIcon="check_circle"
                  />
                  <p className="font-title text-base font-bold text-on-surface">
                    All balanced!
                  </p>
                  <p className="font-body text-xs text-on-surface-muted">
                    Nobody owes anything in {group.name} yet.
                  </p>
                </article>
              ) : (
                settlement.transfers.map((transfer) => {
                  const fromFriend = getFriend(transfer.fromId);
                  const toFriend = getFriend(transfer.toId);
                  const toLabel = toFriend?.isSelf ? 'You' : toFriend?.name || 'Member';
                  const fromLabel = fromFriend?.isSelf
                    ? 'You'
                    : fromFriend?.name || 'Member';
                  const canPayUpi = !transfer.paid && Boolean(toFriend?.upiId);

                  return (
                    <article
                      key={transfer.id}
                      className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Avatar friend={fromFriend} sizeClass="w-11 h-11" />
                        <div className="min-w-0">
                          <h3 className="font-title text-base font-bold text-on-surface-card truncate">
                            {fromLabel} pays {toLabel}
                          </h3>
                          <p className="font-body text-xs text-on-surface-muted tabular-nums truncate">
                            {formatINR(transfer.amount, true)} •{' '}
                            {transfer.guestFlagged
                              ? 'Guest tapped I Paid'
                              : transfer.note}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {canPayUpi && toFriend && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setUpiChooserTarget({
                                payeeName: toFriend.name || 'Member',
                                upiId: toFriend.upiId,
                                amount: transfer.amount,
                                note: `${group.name} ${fromLabel} to ${toLabel}`,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold hover:opacity-90 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                          >
                            <span
                              className="material-symbols-outlined text-xs"
                              aria-hidden="true"
                            >
                              payments
                            </span>
                            <span>Pay UPI</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            onTogglePaid(
                              group.id,
                              transfer.fromId,
                              transfer.toId,
                              transfer.amount,
                              transfer.paid ? transfer.id : undefined
                            );
                            if (!transfer.paid) {
                              triggerHaptic('success');
                              replayHop();
                              onNotify(`Settled ${fromLabel} → ${toLabel}!`);
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-label text-xs font-bold shrink-0 transition-transform active:scale-95 cursor-pointer whitespace-nowrap ${
                            transfer.paid
                              ? 'bg-electric-lime text-on-electric-lime'
                              : transfer.guestFlagged
                              ? 'bg-frost-blue text-on-frost-blue hover:bg-electric-lime hover:text-on-electric-lime'
                              : 'bg-warning-soft text-on-warning-soft hover:opacity-90'
                          }`}
                        >
                          {transfer.paid && (
                            <span
                              className="material-symbols-outlined text-sm"
                              style={{ fontVariationSettings: "'FILL' 1" }}
                              aria-hidden="true"
                            >
                              check_circle
                            </span>
                          )}
                          <span>
                            {transfer.paid
                              ? 'Paid'
                              : transfer.guestFlagged
                              ? `Approve ${formatINR(transfer.amount)}`
                              : 'Pending'}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </section>

            {settlement.isSettled &&
              groupBills.length > 0 &&
              !authUser.isGoogleLinked &&
              !state.settings.backupNudgeDismissed && (
                <GoogleBackupCard
                  authUser={authUser}
                  onSyncNow={onSyncCloudTrips}
                  onNotify={onNotify}
                  variant="nudge"
                  onDismissNudge={onDismissBackupNudge}
                />
              )}

            {/* Share Live Web Link Card */}
            <section
              aria-label="Share live web link"
              className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-[16px] clay-blue flex items-center justify-center shrink-0">
                    <span
                      className="material-symbols-outlined text-xl text-on-frost-blue"
                      aria-hidden="true"
                    >
                      public
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-title text-base font-bold text-on-surface-card">
                      Share Live Web Link
                    </h2>
                    <p
                      className={`font-body text-xs truncate ${
                        isLiveShared && liveSyncStatus?.status === 'error'
                          ? 'text-on-warning-soft font-semibold'
                          : 'text-on-surface-muted'
                      }`}
                    >
                      {isLiveShared
                        ? liveSyncStatus?.status === 'syncing'
                          ? 'Publishing live link online...'
                          : liveSyncStatus?.status === 'error'
                          ? liveSyncStatus.message || 'Not published yet — tap Retry'
                          : liveSyncStatus?.status === 'synced'
                          ? 'Live online — friends can view & mark paid'
                          : isFirebaseConfigured()
                          ? 'Preparing live trip link...'
                          : 'Live trip link ready locally'
                        : 'Live web link paused (100% local)'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isLiveShared}
                  aria-label="Toggle live web link"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleLiveSync(group.id);
                    onNotify(
                      isLiveShared
                        ? 'Live link turned off — group stays on your phone.'
                        : 'Turning on live link — publishing online...'
                    );
                  }}
                  className={`w-12 h-7 rounded-full p-0.5 flex items-center transition-colors shrink-0 cursor-pointer ${
                    isLiveShared
                      ? 'bg-electric-lime justify-end'
                      : 'bg-surface-container justify-start border border-outline'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-charcoal shadow-sm" />
                </button>
              </div>

              {isLiveShared && (
                <div className="flex flex-col gap-2.5 pt-1">
                  {liveSyncStatus?.status !== 'synced' &&
                    liveSyncStatus?.status !== 'syncing' &&
                    onRetryLiveSync && (
                      <div className="bg-warning-soft text-on-warning-soft rounded-[14px] px-3 py-2 flex flex-col gap-2 text-xs">
                        <span className="font-medium leading-snug">
                          {liveSyncStatus?.message ||
                            'Not published online yet — tap Publish to upload this link.'}
                        </span>
                        <div className="flex items-center gap-1.5 justify-end flex-wrap">
                          {liveSyncStatus?.ownerMismatch && onRegenerateLiveLink && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('medium');
                                onRegenerateLiveLink(group.id);
                              }}
                              className="px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-[11px] font-bold shrink-0 cursor-pointer"
                            >
                              New Live Link
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              setSyncingNow(true);
                              try {
                                const res = await onRetryLiveSync(group.id);
                                onNotify(res.message);
                              } finally {
                                setSyncingNow(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-full bg-charcoal text-electric-lime font-label text-[11px] font-bold shrink-0 cursor-pointer"
                          >
                            {liveSyncStatus?.status === 'error' ? 'Retry' : 'Publish'}
                          </button>
                        </div>
                      </div>
                    )}
                  <div className="bg-surface-container rounded-[14px] px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-on-surface-container truncate">
                      {liveShareUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyLiveLink()}
                      className="px-3 py-1 rounded-full bg-surface-card border border-outline text-on-surface font-label text-xs font-bold shrink-0 transition-transform active:scale-95 cursor-pointer"
                    >
                      {copiedLiveLink ? 'Copied!' : 'Copy'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenGuestPreview(group.id)}
                      className="py-2.5 px-3 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold flex items-center justify-center gap-1.5 transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
                    >
                      <span
                        className="material-symbols-outlined text-base text-electric-lime"
                        aria-hidden="true"
                      >
                        visibility
                      </span>
                      <span>Friend View</span>
                    </button>
                    <button
                      type="button"
                      disabled={syncingNow}
                      onClick={async () => {
                        setSyncingNow(true);
                        try {
                          await onPullTripUpdates(group.id);
                        } catch {
                          onNotify('Could not refresh updates — check internet & tap Refresh.');
                        } finally {
                          setSyncingNow(false);
                        }
                      }}
                      className="py-2.5 px-3 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold flex items-center justify-center gap-1.5 transition-transform active:scale-95 hover:bg-electric-lime cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <span
                        className={`material-symbols-outlined text-base ${
                          syncingNow ? 'animate-spin' : ''
                        }`}
                        aria-hidden="true"
                      >
                        sync
                      </span>
                      <span>{syncingNow ? 'Refreshing...' : 'Refresh Updates'}</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Bills in Group */}
            <section
              ref={billsSectionRef}
              id="group-bills-section"
              aria-label={`Bills in ${group.name}`}
              className="flex flex-col gap-2.5 scroll-mt-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-lg font-bold text-on-surface truncate">
                  Bills in {group.name} ({groupBills.length})
                </h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRewardedPrompt({ kind: 'export' })}
                    className="px-3 py-1.5 rounded-full bg-surface-card border border-outline text-on-surface font-label text-xs font-bold transition-transform active:scale-95 hover:bg-surface-container cursor-pointer whitespace-nowrap"
                  >
                    Export
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddBillToGroup(group.id)}
                    className="px-3 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold inline-flex items-center gap-1 transition-transform active:scale-95 hover:bg-lime-deep cursor-pointer whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-sm" aria-hidden="true">
                      add
                    </span>
                    <span>Add Bill</span>
                  </button>
                </div>
              </div>

              {groupBills.length === 0 ? (
                <div className="bg-surface-card rounded-[24px] p-5 border border-outline text-center flex flex-col items-center gap-2">
                  <PinguMascot
                    mood="sleepy"
                    sizeClass="w-14 h-14"
                    roundedClass="rounded-2xl"
                    className="bg-surface-container border border-outline"
                    bubblePlacement="top"
                  />
                  <p className="font-body text-xs text-on-surface-muted">
                    No bills in this group yet. Tap &ldquo;Add Bill&rdquo; to log or scan a receipt.
                  </p>
                </div>
              ) : (
                groupBills.map((bill) => {
                  const payer = getFriend(bill.paidBy);
                  const total = getBillTotal(bill);
                  const confirmingDelete = confirmDeleteBillId === bill.id;

                  return (
                    <article
                      key={bill.id}
                      className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="font-title text-base font-bold text-on-surface-card truncate">
                              {bill.title}
                              {bill.addedByGuest ? ' (Guest)' : ''}
                            </h3>
                            {bill.recurringMonthly && (
                              <span className="font-label text-[11px] font-bold text-on-frost-blue">
                                · Monthly
                              </span>
                            )}
                          </div>
                          <p className="font-body text-xs text-on-surface-muted truncate">
                            Paid by {payer?.isSelf ? 'You' : payer?.name || 'Member'} •{' '}
                            {bill.date} • {bill.splitMode}
                          </p>
                        </div>
                        <span className="font-headline text-lg font-bold tabular-nums text-on-surface-card shrink-0">
                          {formatINR(total, true)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenExpenseBreakdown(bill.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
                          >
                            <span
                              className="material-symbols-outlined text-sm"
                              aria-hidden="true"
                            >
                              donut_large
                            </span>
                            <span>Breakdown</span>
                          </button>

                          {bill.recurringMonthly && (
                            <button
                              type="button"
                              onClick={() => {
                                onCloneRecurringBill(bill.id);
                                triggerHaptic('success');
                                onNotify(`Logged new monthly entry for ${bill.title}!`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep cursor-pointer whitespace-nowrap"
                            >
                              <span
                                className="material-symbols-outlined text-xs"
                                aria-hidden="true"
                              >
                                autorenew
                              </span>
                              <span>Log Again</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditBill(bill)}
                            aria-label={`Edit ${bill.title}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
                          >
                            <span
                              className="material-symbols-outlined text-sm"
                              aria-hidden="true"
                            >
                              edit
                            </span>
                            <span>Edit</span>
                          </button>

                          {confirmingDelete ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteBill(bill.id);
                                  triggerHaptic('medium');
                                  setConfirmDeleteBillId(null);
                                  onNotify(`Deleted ${bill.title}`);
                                }}
                                className="px-2.5 py-1.5 rounded-full bg-error text-on-error font-label text-xs font-bold cursor-pointer"
                              >
                                Delete?
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBillId(null)}
                                className="px-2 py-1.5 rounded-full bg-surface-container text-on-surface-muted font-label text-xs font-bold cursor-pointer"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBillId(bill.id)}
                              aria-label={`Delete ${bill.title}`}
                              className="w-8 h-8 rounded-full bg-warning-soft text-on-warning-soft inline-flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                            >
                              <span
                                className="material-symbols-outlined text-base"
                                aria-hidden="true"
                              >
                                delete
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          </div>

          {/* TAB 2 / Right Column: Theme Selector + Live WhatsApp Card Preview & Share Actions */}
          <div
            className={`lg:col-span-6 flex-col gap-3 ${
              mobileTab === 'card' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <section aria-label="Shareable WhatsApp card preview" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-base font-bold text-on-surface">
                  Share Card &amp; Universal UPI QR
                </h2>
                <span className="font-body text-xs text-on-surface-muted">
                  WhatsApp + Any UPI App
                </span>
              </div>

              {/* Card Theme Selector */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {CARD_THEMES.map((theme) => {
                  const unlocked = state.unlockedCardThemes.includes(theme.id);
                  const selected = activeTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => handleSelectTheme(theme.id)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-label text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        selected
                          ? 'bg-charcoal text-on-charcoal'
                          : 'bg-surface-card border border-outline text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {!unlocked && (
                        <span className="material-symbols-outlined text-xs">lock_open</span>
                      )}
                      <span>{theme.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Screenshot-Ready Card */}
              <article
                className={`${activeThemeStyle.containerClass} rounded-[24px] p-5 sm:p-6 shadow-lg flex flex-col gap-4 relative overflow-hidden transition-colors`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span
                      className={`font-label text-xs font-bold uppercase tracking-wider truncate ${activeThemeStyle.kickerClass}`}
                    >
                      {group.name}
                    </span>
                    <h3 className="font-headline text-xl font-bold truncate">
                      {primaryBill?.title || `${group.name} Split`}
                    </h3>
                    <span className="font-body text-xs opacity-80">
                      {settlement.isSettled
                        ? 'All settled up! Pingu approves'
                        : activeTheme === 'nudge'
                        ? 'Friendly nudge from Pingu'
                        : 'Scan QR with any UPI app'}
                    </span>
                  </div>

                  <PinguMascot
                    mood={
                      (settlement.isSettled
                        ? activeTheme === 'dark'
                          ? 'squadMvp'
                          : activeTheme === 'beach'
                          ? 'party'
                          : 'cheer'
                        : activeTheme === 'nudge'
                        ? 'puppyEyes'
                        : 'nudge') as PinguMascotId
                    }
                    sizeClass="w-20 h-20"
                    roundedClass="rounded-[20px]"
                    className="border border-white/15 shrink-0"
                    bubblePlacement="left"
                    triggerKey={hopKey}
                    fallbackIcon="celebration"
                    onTap={replayHop}
                  />
                </div>

                {/* Itemized Split Breakdown */}
                <div className="bg-surface-card text-on-surface-card rounded-[20px] p-4 flex flex-col gap-2.5">
                  {cardRows.map((row) => (
                    <div
                      key={row.memberId}
                      className="flex items-center justify-between border-b border-outline pb-2"
                    >
                      <span className="font-body text-xs text-on-surface-muted truncate pr-2">
                        {row.label}
                      </span>
                      <span className="font-title text-base font-bold text-on-surface-card tabular-nums shrink-0">
                        {row.value}
                      </span>
                    </div>
                  ))}

                  <div className="flex items-center justify-between pt-0.5">
                    <span className="font-body text-xs text-on-surface-muted">
                      {collector?.isSelf
                        ? `${collector.name} (Paid)`
                        : `${collector?.name || 'Payer'} (Paid Bill)`}
                    </span>
                    <span className="font-label text-xs font-bold bg-electric-lime text-on-electric-lime px-2.5 py-0.5 rounded-full tabular-nums">
                      Collects {formatINR(collectorCollects, true)}
                    </span>
                  </div>

                  {/* Embedded Universal Scannable UPI QR Code Strip */}
                  <div className="mt-1 pt-3 border-t border-outline flex items-center justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <span className="font-label text-xs font-bold text-on-surface-card">
                        Scan &amp; Pay via Any UPI App
                      </span>

                      {editingUpi ? (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={upiDraft}
                              onChange={(e) => {
                                setUpiDraft(e.target.value);
                                setUpiDraftError('');
                              }}
                              placeholder="name@okaxis"
                              className="w-36 rounded-lg border border-outline bg-surface px-2 py-1 font-mono text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                            />
                            <button
                              type="button"
                              onClick={handleSaveUpi}
                              className="px-2.5 py-1 rounded-md bg-electric-lime text-on-electric-lime text-[11px] font-bold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                          {upiDraftError && (
                            <span className="font-body text-[10px] font-medium text-error leading-tight">
                              {upiDraftError}
                            </span>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setUpiDraft(collectorUpi);
                            setUpiDraftError('');
                            setEditingUpi(true);
                          }}
                          title="Click to edit UPI ID"
                          className="text-left font-mono text-xs font-semibold text-on-surface-muted hover:text-on-surface truncate cursor-pointer"
                        >
                          {collectorUpi || '+ Tap to set UPI ID'}
                        </button>
                      )}

                      <p className="font-body text-[11px] text-on-surface-muted">
                        GPay · PhonePe · Paytm · BHIM · Any UPI
                      </p>
                    </div>

                    {/* Real Scannable Universal UPI QR Code */}
                    <button
                      type="button"
                      onClick={() => {
                        if (!collectorUpi) {
                          setUpiDraft('');
                          setEditingUpi(true);
                          return;
                        }
                        setUpiChooserTarget({
                          payeeName: collector?.name || 'Pingu',
                          upiId: collectorUpi,
                          amount: qrAmount,
                          note: group.name,
                        });
                      }}
                      aria-label="Open UPI QR and app picker"
                      className="w-24 h-24 p-1.5 rounded-[16px] bg-white border border-outline shrink-0 flex items-center justify-center overflow-hidden cursor-pointer hover:ring-2 hover:ring-electric-lime transition-all"
                    >
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt={`Universal UPI QR code for ${collectorUpi}`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="material-symbols-outlined text-3xl text-charcoal">
                          qr_code_2
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                {/* Branding Footer */}
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-body text-xs ${activeThemeStyle.footerClass}`}>
                    Split free with zero login on Pingu
                  </span>
                  <span
                    className={`font-label text-xs font-bold truncate ${activeThemeStyle.kickerClass}`}
                  >
                    {state.settings.customSubdomain || 'pingusplit.untoldopinion.com'}
                  </span>
                </div>
              </article>
            </section>

            {/* Action Buttons */}
            <section aria-label="Share actions" className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => void handleShareWhatsApp()}
                className="w-full inline-flex items-center justify-center gap-2 px-6 py-4 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-sm transition-transform duration-150 active:scale-95 hover:bg-lime-deep cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl" aria-hidden="true">
                  chat
                </span>
                <span>Open WhatsApp with Summary &amp; Links</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={savingImage}
                  onClick={() => void handleDownloadPngOnly()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold transition-transform duration-150 hover:opacity-90 active:scale-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <span
                    className="material-symbols-outlined text-lg text-electric-lime"
                    aria-hidden="true"
                  >
                    download
                  </span>
                  <span>{savingImage ? 'Preparing...' : 'Download Card PNG'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!collectorUpi) {
                      setUpiDraft('');
                      setEditingUpi(true);
                      onNotify(`Enter ${collector?.name || 'collector'}'s UPI ID first.`);
                      return;
                    }
                    setUpiChooserTarget({
                      payeeName: collector?.name || 'Pingu',
                      upiId: collectorUpi,
                      amount: qrAmount,
                      note: group.name,
                    });
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-full bg-surface-card text-on-surface border border-outline font-label text-xs font-bold transition-transform duration-150 hover:bg-surface-container active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    {copiedLink ? 'check' : 'payments'}
                  </span>
                  <span>{copiedLink ? 'UPI Copied!' : 'Pay / Copy UPI'}</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Universal UPI App Picker Sheet (Prevents WhatsApp-only hijacking on Android) */}
      {upiChooserTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose UPI app to pay"
        >
          <div className="w-full max-w-sm bg-surface-card rounded-[28px] p-5 border border-outline shadow-2xl flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-label text-xs font-bold text-success">
                  Universal NPCI UPI Payment
                </span>
                <h2 className="font-headline text-lg font-bold text-on-surface truncate">
                  Pay {upiChooserTarget.payeeName}
                </h2>
                <p className="font-mono text-xs text-on-surface-muted truncate">
                  {upiChooserTarget.upiId}
                  {upiChooserTarget.amount > 0
                    ? ` • ${formatINR(upiChooserTarget.amount, true)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpiChooserTarget(null)}
                aria-label="Close UPI app picker"
                className="w-9 h-9 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {qrDataUrl && upiChooserTarget.upiId === collectorUpi && (
              <div className="bg-surface-container rounded-[20px] p-3 flex flex-col items-center gap-1.5">
                <div className="w-36 h-36 p-2 rounded-2xl bg-white border border-outline">
                  <img
                    src={qrDataUrl}
                    alt={`UPI QR for ${upiChooserTarget.upiId}`}
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="font-body text-[11px] text-on-surface-muted text-center">
                  Scan from GPay, PhonePe, Paytm, BHIM, CRED or any bank app
                </span>
              </div>
            )}

            {(() => {
              const links = buildUpiAppLinks({
                upiId: upiChooserTarget.upiId,
                name: upiChooserTarget.payeeName,
                amount: upiChooserTarget.amount,
                note: upiChooserTarget.note,
              });
              return (
                <div className="flex flex-col gap-2">
                  <a
                    href={links.universal}
                    onClick={() => {
                      triggerHaptic('medium');
                      onNotify('Opening UPI app chooser...');
                    }}
                    className="w-full py-3 px-4 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold text-center flex items-center justify-center gap-2 hover:bg-lime-deep"
                  >
                    <span className="material-symbols-outlined text-lg">open_in_new</span>
                    <span>Open Any UPI App (System Chooser)</span>
                  </a>

                  <div className="grid grid-cols-3 gap-2">
                    <a
                      href={links.gpay}
                      onClick={() => triggerHaptic('light')}
                      className="py-2.5 px-2 rounded-2xl bg-frost-blue text-on-frost-blue font-label text-xs font-bold text-center"
                    >
                      GPay
                    </a>
                    <a
                      href={links.phonepe}
                      onClick={() => triggerHaptic('light')}
                      className="py-2.5 px-2 rounded-2xl bg-frost-lilac text-on-frost-lilac font-label text-xs font-bold text-center"
                    >
                      PhonePe
                    </a>
                    <a
                      href={links.paytm}
                      onClick={() => triggerHaptic('light')}
                      className="py-2.5 px-2 rounded-2xl bg-surface-container text-on-surface-container font-label text-xs font-bold text-center"
                    >
                      Paytm
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyUpiLink(upiChooserTarget);
                      setUpiChooserTarget(null);
                    }}
                    className="w-full py-2.5 px-4 rounded-full bg-surface-card border border-outline text-on-surface font-label text-xs font-bold hover:bg-surface-container cursor-pointer"
                  >
                    Copy UPI Payment Link
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Cross-Platform Card Image Preview & Save Fallback Modal */}
      {savedCardPreviewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Save card PNG image"
        >
          <div className="w-full max-w-sm bg-surface-card rounded-[28px] p-4 border border-outline shadow-2xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-base font-bold text-on-surface">
                  Card Image Ready
                </h2>
                <p className="font-body text-xs text-on-surface-muted">
                  Tap &amp; hold image to save to Photos/Gallery, or use Share
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSavedCardPreviewUrl(null)}
                aria-label="Close image preview"
                className="w-9 h-9 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto rounded-2xl border border-outline bg-charcoal p-1.5">
              <img
                src={savedCardPreviewUrl}
                alt={`${group.name} settlement card PNG`}
                className="w-full h-auto rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={savedCardPreviewUrl}
                download={`${group.id}-pingu-card.png`}
                className="py-2.5 px-3 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold text-center inline-flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-sm">download</span>
                <span>Save File</span>
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch(savedCardPreviewUrl);
                    const blob = await res.blob();
                    const file = new File([blob], `${group.id}-pingu-card.png`, {
                      type: 'image/png',
                    });
                    if (navigator.share && navigator.canShare?.({ files: [file] })) {
                      await navigator.share({
                        title: `${group.name} — Pingu Card`,
                        files: [file],
                      });
                      onNotify('Shared card image!');
                    } else {
                      openExternalUriSafe(savedCardPreviewUrl);
                    }
                  } catch {
                    onNotify('Long-press the image above to save it to your device.');
                  }
                }}
                className="py-2.5 px-3 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold text-center inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm text-electric-lime">
                  ios_share
                </span>
                <span>Share Sheet</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showWaitingRadar && (
        <UpiWaitingRadarModal
          groupName={group.name}
          transfers={settlement.transfers.map((t) => ({
            id: t.id,
            fromFriend: getFriend(t.fromId),
            toFriend: getFriend(t.toId),
            amount: t.amount,
            paid: t.paid,
            guestFlagged: t.guestFlagged,
          }))}
          onClose={() => setShowWaitingRadar(false)}
          onSendNudge={(targetName, amount, mood) => {
            const msg =
              mood === 'puppyEyes'
                ? `Pretty please ${targetName}? Pingu is waiting on ${formatINR(amount)} for ${group.name}! ${liveShareUrl}`
                : mood === 'nudge'
                ? `Psst ${targetName}... snacks aren't free! Quick ${formatINR(amount)} UPI for ${group.name}: ${liveShareUrl}`
                : `Friendly Pingu nudge for ${group.name}: ${formatINR(amount)} via UPI (${collectorUpi || liveShareUrl}).`;
            if (navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(msg).catch(() => {});
            }
            openExternalUriSafe(buildWhatsAppShareUrl(msg));
            onNotify(`Opening WhatsApp nudge for ${targetName}!`);
          }}
        />
      )}

      {rewardedPrompt && (
        <RewardedAdModal
          kind={rewardedPrompt.kind}
          onClose={() => setRewardedPrompt(null)}
          onComplete={() => {
            if (rewardedPrompt.kind === 'theme' && rewardedPrompt.pendingTheme) {
              onUnlockTheme(rewardedPrompt.pendingTheme);
              setActiveTheme(rewardedPrompt.pendingTheme);
              onNotify('Custom WhatsApp card theme unlocked!');
            } else if (rewardedPrompt.kind === 'export') {
              handleExportTripReport();
            }
            setRewardedPrompt(null);
          }}
        />
      )}
      {/* Floating Prominent Add New Bill CTA */}
      {!renamingGroup &&
        !showWaitingRadar &&
        !upiChooserTarget &&
        !savedCardPreviewUrl &&
        !rewardedPrompt && (
          <div className="pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-0 right-0 flex justify-end px-1 z-30">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onAddBillToGroup(group.id);
              }}
              aria-label={`Add new bill to ${group.name}`}
              className="pointer-events-auto min-h-[50px] px-5 py-3 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-extrabold shadow-[0_10px_28px_rgba(17,20,19,0.28)] border-2 border-charcoal inline-flex items-center gap-2 hover:bg-lime-deep active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-charcoal cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                add_circle
              </span>
              <span>Add Bill</span>
            </button>
          </div>
        )}
    </div>
  );
}
