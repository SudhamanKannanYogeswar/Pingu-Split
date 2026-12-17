import { useEffect, useMemo, useState } from 'react';
import { PINGU_IMAGES } from '../data/seedData';
import { isFirebaseConfigured } from '../config/firebaseConfig';
import { AuthUserSummary, Friend, PinguState, ShareCardTheme } from '../types/pingu';
import {
  buildTripCsvReport,
  generateQrDataUrl,
  renderShareCardPngBlob,
} from '../utils/qrAndCardExport';
import {
  buildItemSummaryForFriend,
  buildUpiUri,
  computeGroupSettlement,
  formatINR,
  getBillTotal,
  round2,
} from '../utils/splitMath';
import { Avatar } from './Avatar';
import { GoogleBackupCard } from './GoogleBackupCard';
import { RewardedActionKind, RewardedAdModal } from './RewardedAdModal';

interface SmartSettlementProps {
  state: PinguState;
  authUser: AuthUserSummary;
  groupId: string;
  onBack: () => void;
  onAddBillToGroup: (groupId: string) => void;
  onTogglePaid: (groupId: string, fromId: string, toId: string, amount: number) => void;
  onToggleLiveSync: (groupId: string) => void;
  onPullTripUpdates: (groupId: string) => Promise<void>;
  onSyncCloudTrips: (uid: string) => Promise<number>;
  onDismissBackupNudge: () => void;
  onUnlockTheme: (theme: ShareCardTheme) => void;
  onOpenGuestPreview: (groupId: string) => void;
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

export function SmartSettlement({
  state,
  authUser,
  groupId,
  onBack,
  onAddBillToGroup,
  onTogglePaid,
  onToggleLiveSync,
  onPullTripUpdates,
  onSyncCloudTrips,
  onDismissBackupNudge,
  onUnlockTheme,
  onOpenGuestPreview,
  onUpdateFriendUpi,
  onNotify,
}: SmartSettlementProps) {
  const group = state.groups.find((g) => g.id === groupId) || state.groups[0];
  const [mobileTab, setMobileTab] = useState<'settle' | 'card'>('settle');
  const [hopKey, setHopKey] = useState(0);
  const [cheerImgFailed, setCheerImgFailed] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [editingUpi, setEditingUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState('');
  const [activeTheme, setActiveTheme] = useState<ShareCardTheme>('dark');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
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
  const liveShareUrl = `https://${state.settings.customSubdomain}/trip/${safeGroup.id}`;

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

  const upiUri = useMemo(
    () =>
      collectorUpi
        ? buildUpiUri({
            upiId: collectorUpi,
            name: collector?.name || 'Pingu',
            amount: settlement.pendingAmount > 0 ? settlement.pendingAmount : collectorCollects,
            note: safeGroup.name,
          })
        : '',
    [collectorUpi, collector?.name, settlement.pendingAmount, collectorCollects, safeGroup.name]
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
          const label = `${member?.isSelf ? `${member.name} (You)` : member?.name || 'Member'} (${note})`;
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
    const lines = [
      `*${group.name}* — Pingu`,
      `Total: ${formatINR(settlement.totalSpent, true)}`,
      '',
      ...settlement.transfers.map((t) => {
        const from = getFriend(t.fromId)?.name || 'Member';
        const to = getFriend(t.toId);
        const toName = to?.isSelf ? `${to.name} (You)` : to?.name || 'Member';
        return `${t.paid ? '✅' : '⏳'} ${from} pays ${toName}: ${formatINR(t.amount, true)}`;
      }),
      '',
      `Pay via UPI: ${collectorUpi}`,
      ...(isLiveShared ? [`Live link: ${liveShareUrl}`] : []),
      'Split free with zero login on Pingu',
    ];
    return lines.join('\n');
  };

  const handleShareWhatsApp = async () => {
    const summaryText = formatShareSummary();
    const pngBlob = await renderShareCardPngBlob(buildCardPayload());

    try {
      if (navigator.share) {
        if (pngBlob) {
          const pngFile = new File([pngBlob], `${group.id}-pingu-card.png`, {
            type: 'image/png',
          });
          if (navigator.canShare && navigator.canShare({ files: [pngFile] })) {
            await navigator.share({
              title: `${group.name} — Pingu`,
              text: summaryText,
              files: [pngFile],
            });
            onNotify('Settlement PNG card shared!');
            return;
          }
        }
        await navigator.share({
          title: `${group.name} — Pingu`,
          text: summaryText,
        });
        onNotify('Settlement summary shared!');
        return;
      }
    } catch {
      // Fall back to download + clipboard
    }

    if (pngBlob) {
      const url = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${group.id}-pingu-card.png`;
      a.click();
      URL.revokeObjectURL(url);
    }

    try {
      await navigator.clipboard.writeText(summaryText);
      onNotify('PNG card downloaded & WhatsApp summary copied!');
    } catch {
      onNotify('PNG card downloaded! Ready to share in WhatsApp.');
    }
  };

  const handleDownloadPngOnly = async () => {
    const pngBlob = await renderShareCardPngBlob(buildCardPayload());
    if (!pngBlob) return;
    const url = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${group.id}-pingu-card.png`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Screenshot-ready PNG card saved!');
  };

  const handleCopyUpiLink = async () => {
    if (!upiUri) {
      setEditingUpi(true);
      onNotify(`Enter ${collector?.name || 'collector'}'s UPI ID to generate link.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(upiUri);
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedLink(true);
    onNotify(`UPI link copied for ${collectorUpi}`);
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

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${group.id}-pingu-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Trip CSV report exported!');
  };

  const handleSaveUpi = () => {
    if (collector && upiDraft.trim()) {
      onUpdateFriendUpi(collector.id, upiDraft.trim());
      onNotify(`Updated ${collector.name}'s UPI ID`);
    }
    setEditingUpi(false);
  };

  const activeThemeStyle =
    CARD_THEMES.find((t) => t.id === activeTheme) || CARD_THEMES[0];

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Contextual Header */}
      <header className="pt-3 pb-0.5 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="w-9 h-9 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">
            arrow_back
          </span>
        </button>

        <h1 className="font-headline text-lg font-bold tracking-tight text-on-surface truncate">
          {group.name}
        </h1>

        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shrink-0">
          Simplified
        </span>
      </header>

      {/* Mobile 2-Tab View Switcher to keep Smart Settlement scroll-free */}
      <div
        role="tablist"
        aria-label="Settlement view"
        className="grid grid-cols-2 p-1 rounded-full bg-surface-container border border-outline shrink-0 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'settle'}
          onClick={() => setMobileTab('settle')}
          className={`py-1.5 px-2 rounded-full font-label text-xs font-bold transition-colors cursor-pointer ${
            mobileTab === 'settle'
              ? 'bg-charcoal text-on-charcoal'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          Settle &amp; Live Link
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'card'}
          onClick={() => setMobileTab('card')}
          className={`py-1.5 px-2 rounded-full font-label text-xs font-bold transition-colors cursor-pointer ${
            mobileTab === 'card'
              ? 'bg-charcoal text-on-charcoal'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          Share Card &amp; QR
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-2">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Minimized Transfers + Live Web Link Toggle + Group Bills */}
          <div
            className={`lg:col-span-6 flex-col gap-4 ${
              mobileTab === 'settle' ? 'flex' : 'hidden lg:flex'
            }`}
          >
          {/* Simplified Debt Summary */}
          <section aria-label="Simplified debt transactions" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-base font-bold text-on-surface">
                Minimized Transfers ({settlement.transfers.length})
              </h2>
              <span className="font-body text-xs text-on-surface-muted">
                No messy chains
              </span>
            </div>

            {settlement.transfers.length === 0 ? (
              <div className="bg-surface-card rounded-[20px] p-5 border border-outline text-center flex flex-col items-center gap-1.5">
                <span className="material-symbols-outlined text-3xl text-success">
                  check_circle
                </span>
                <p className="font-title text-base font-bold text-on-surface">
                  All balanced!
                </p>
                <p className="font-body text-xs text-on-surface-muted">
                  Nobody owes anything in {group.name} yet.
                </p>
              </div>
            ) : (
              settlement.transfers.map((transfer) => {
                const fromFriend = getFriend(transfer.fromId);
                const toFriend = getFriend(transfer.toId);
                const toLabel = toFriend?.isSelf ? 'You' : toFriend?.name || 'Member';
                const fromLabel = fromFriend?.isSelf
                  ? 'You'
                  : fromFriend?.name || 'Member';

                return (
                  <div
                    key={transfer.id}
                    className="bg-surface-card rounded-[20px] p-4 border border-outline flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar friend={fromFriend} sizeClass="w-9 h-9" />
                      <div className="min-w-0">
                        <p className="font-title text-base font-bold text-on-surface truncate">
                          {fromLabel} pays {toLabel}
                        </p>
                        <p className="font-body text-xs text-on-surface-muted tabular-nums truncate">
                          {formatINR(transfer.amount, true)} •{' '}
                          {transfer.guestFlagged
                            ? 'Guest tapped I Paid'
                            : transfer.note}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onTogglePaid(
                          group.id,
                          transfer.fromId,
                          transfer.toId,
                          transfer.amount
                        );
                        if (!transfer.paid) {
                          replayHop();
                          onNotify(`Settled ${fromLabel} → ${toLabel}!`);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-full font-label text-xs font-bold transition-colors duration-150 shrink-0 cursor-pointer ${
                        transfer.paid
                          ? 'bg-electric-lime text-on-electric-lime'
                          : transfer.guestFlagged
                          ? 'bg-frost-blue text-on-frost-blue hover:bg-electric-lime hover:text-on-electric-lime'
                          : 'bg-warning-soft text-on-warning-soft hover:opacity-90'
                      }`}
                    >
                      {transfer.paid
                        ? 'Paid'
                        : transfer.guestFlagged
                        ? `Approve ${formatINR(transfer.amount)}`
                        : 'Mark as Paid'}
                    </button>
                  </div>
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

          {/* Hybrid Share Live Web Link Card (Cloudflare Pages + Firebase pingu-split) */}
          <section
            aria-label="Share live web link"
            className="bg-surface-card rounded-[24px] p-4 border border-outline flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-[14px] clay-blue flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-xl text-on-frost-blue">
                    public
                  </span>
                </div>
                <div className="min-w-0">
                  <h2 className="font-title text-sm font-bold text-on-surface">
                    Share Live Web Link
                  </h2>
                  <p className="font-body text-xs text-on-surface-muted truncate">
                    {isLiveShared
                      ? isFirebaseConfigured()
                        ? 'Synced as 1 Firestore doc (pingu-split)'
                        : 'Ready for pingu-split • Local preview active'
                      : '100% local on device until toggled ON'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isLiveShared}
                onClick={() => {
                  onToggleLiveSync(group.id);
                  onNotify(
                    isLiveShared
                      ? 'Live link turned off — group is strictly local.'
                      : 'Live link enabled (1-doc sync)!'
                  );
                }}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                  isLiveShared ? 'bg-electric-lime' : 'bg-outline'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform ${
                    isLiveShared ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {isLiveShared && (
              <div className="p-3 rounded-2xl bg-surface border border-outline flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-on-surface truncate">
                    {liveShareUrl}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyLiveLink}
                    className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold shrink-0 hover:bg-electric-lime cursor-pointer"
                  >
                    {copiedLiveLink ? 'Copied!' : 'Copy'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenGuestPreview(group.id)}
                    className="flex-1 py-2 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    Preview Guest Web View
                  </button>
                  <button
                    type="button"
                    onClick={() => void onPullTripUpdates(group.id)}
                    className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
                  >
                    Sync Now
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Group Bills List + Export Report */}
          <section aria-label="Group expenses" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-base font-bold text-on-surface">
                Bills in {group.name} ({groupBills.length})
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRewardedPrompt({ kind: 'export' })}
                  className="px-3 py-1 rounded-full bg-surface-card border border-outline text-on-surface font-label text-xs font-bold hover:bg-surface-container cursor-pointer"
                >
                  Export Report
                </button>
                <button
                  type="button"
                  onClick={() => onAddBillToGroup(group.id)}
                  className="px-3 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime transition-colors cursor-pointer"
                >
                  + Add Bill
                </button>
              </div>
            </div>

            {groupBills.map((bill) => {
              const payer = getFriend(bill.paidBy);
              const total = getBillTotal(bill);

              return (
                <div
                  key={bill.id}
                  className="bg-surface-card rounded-[20px] p-3.5 border border-outline flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-title text-sm font-bold text-on-surface truncate">
                      {bill.title}
                      {bill.addedByGuest ? ' (Guest)' : ''}
                    </p>
                    <p className="font-body text-xs text-on-surface-muted truncate">
                      Paid by {payer?.isSelf ? 'You' : payer?.name || 'Member'} •{' '}
                      {bill.date} • {bill.splitMode}
                    </p>
                  </div>
                  <span className="font-title text-sm font-bold tabular-nums text-on-surface shrink-0">
                    {formatINR(total, true)}
                  </span>
                </div>
              );
            })}
          </section>
        </div>

        {/* Right Column: Theme Selector + Live WhatsApp Card Preview & Share Actions */}
        <div
          className={`lg:col-span-6 flex-col gap-3 ${
            mobileTab === 'card' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <section aria-label="Shareable WhatsApp card preview" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-base font-bold text-on-surface">
                WhatsApp Card Preview
              </h2>
              <span className="font-body text-xs text-on-surface-muted">
                PNG ready to share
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
              className={`${activeThemeStyle.containerClass} rounded-[24px] p-6 shadow-lg flex flex-col gap-4 relative overflow-hidden transition-colors`}
            >
              {/* Top Row with Cheering/Nudging Penguin */}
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
                      : 'Tap Pingu to celebrate'}
                  </span>
                </div>

                {/* Cheering / Nudging Penguin */}
                <button
                  type="button"
                  onClick={replayHop}
                  aria-label="Replay penguin double hop"
                  className="w-20 h-20 rounded-[20px] overflow-hidden shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-electric-lime bg-surface-container/10 flex items-center justify-center"
                >
                  {!cheerImgFailed ? (
                    <img
                      key={hopKey}
                      src={settlement.isSettled ? PINGU_IMAGES.cheer : PINGU_IMAGES.wave}
                      alt={
                        settlement.isSettled
                          ? 'Pingu cheering with starry eyes'
                          : 'Pingu gently nudging'
                      }
                      referrerPolicy="no-referrer"
                      onError={() => setCheerImgFailed(true)}
                      className={`w-full h-full object-cover ${
                        settlement.isSettled ? 'animate-pingu-cheer' : 'animate-pingu-bob'
                      }`}
                    />
                  ) : (
                    <span className="material-symbols-outlined text-3xl text-electric-lime">
                      celebration
                    </span>
                  )}
                </button>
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

                {/* Embedded Scannable UPI QR Code Strip */}
                <div className="mt-1 pt-3 border-t border-outline flex items-center justify-between gap-4">
                  <div className="flex flex-col gap-1 min-w-0">
                    <span className="font-label text-xs font-bold text-on-surface-card">
                      Scan &amp; Pay via UPI
                    </span>

                    {editingUpi ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={upiDraft}
                          onChange={(e) => setUpiDraft(e.target.value)}
                          className="w-32 rounded-lg border border-outline bg-surface px-2 py-0.5 font-mono text-xs text-on-surface focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleSaveUpi}
                          className="px-2 py-0.5 rounded-md bg-electric-lime text-on-electric-lime text-[11px] font-bold cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setUpiDraft(collectorUpi);
                          setEditingUpi(true);
                        }}
                        title="Click to edit UPI ID"
                        className="text-left font-mono text-xs font-semibold text-on-surface-muted hover:text-on-surface truncate cursor-pointer"
                      >
                        {collectorUpi || '+ Tap to set UPI ID'}
                      </button>
                    )}

                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="px-2 py-0.5 rounded-[8px] bg-frost-blue text-on-frost-blue font-label text-xs font-bold">
                        GPay
                      </span>
                      <span className="px-2 py-0.5 rounded-[8px] bg-frost-lilac text-on-frost-lilac font-label text-xs font-bold">
                        PhonePe
                      </span>
                      <span className="px-2 py-0.5 rounded-[8px] bg-surface-container text-on-surface-container font-label text-xs font-bold">
                        Paytm
                      </span>
                    </div>
                  </div>

                  {/* Real Scannable UPI QR Code */}
                  <div className="w-20 h-20 p-1 rounded-[16px] bg-surface-card border border-outline shrink-0 flex items-center justify-center overflow-hidden">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`Scannable UPI QR code for ${collectorUpi}`}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="material-symbols-outlined text-2xl text-on-surface-muted">
                        qr_code_2
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Viral Branding Footer */}
              <div className="flex items-center justify-between">
                <span className={`font-body text-xs ${activeThemeStyle.footerClass}`}>
                  Split free with zero login on Pingu
                </span>
                <span className={`font-label text-xs font-bold ${activeThemeStyle.kickerClass}`}>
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
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-4 rounded-full bg-charcoal text-on-charcoal font-label text-sm font-bold shadow-sm transition-transform duration-150 active:scale-95 hover:opacity-95 cursor-pointer"
            >
              <span
                className="material-symbols-outlined text-xl text-electric-lime"
                aria-hidden="true"
              >
                chat
              </span>
              <span>Share Card to WhatsApp</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUpiLink()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-full bg-surface-card text-on-surface border border-outline font-label text-xs font-bold transition-transform duration-150 hover:bg-surface-container active:scale-95 cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  {copiedLink ? 'check' : 'link'}
                </span>
                <span>{copiedLink ? 'UPI Copied!' : 'Copy UPI Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPngOnly()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-full bg-surface-card text-on-surface border border-outline font-label text-xs font-bold transition-transform duration-150 hover:bg-surface-container active:scale-95 cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  download
                </span>
                <span>Save PNG Card</span>
              </button>
            </div>
          </section>
        </div>
      </div>
      </div>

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
    </div>
  );
}
