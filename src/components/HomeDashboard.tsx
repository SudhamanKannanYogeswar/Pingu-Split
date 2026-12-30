import { useState } from 'react';
import { PinguMascotId } from '../data/seedData';
import { AuthUserSummary, EntryMode, Friend, Group, PinguState } from '../types/pingu';
import { computeGroupSettlement, formatINR } from '../utils/splitMath';
import { Avatar } from './Avatar';
import { GoogleBackupCard } from './GoogleBackupCard';
import { PinguMascot } from './PinguMascot';

interface HomeDashboardProps {
  state: PinguState;
  authUser: AuthUserSummary;
  onOpenAddBill: (entryMode: EntryMode, groupId?: string) => void;
  onOpenGroupSettlement: (groupId: string) => void;
  onOpenGroupsTab: () => void;
  onOpenNewTrip: () => void;
  onOpenAutoSettle: () => void;
  onOpenTuneSettings: () => void;
  onOpenSettings: () => void;
  onOpenDashboard: () => void;
  onOpenPersonalDashboard: () => void;
  onOpenTutorial: () => void;
  dashboardUnlocked: boolean;
  onSyncCloudTrips: (uid: string) => Promise<number>;
  onDismissBackupNudge: () => void;
  onNotify: (msg: string) => void;
}

const CLAY_CLASSES: Record<Group['clay'], { bg: string; iconText: string }> = {
  blue: { bg: 'clay-blue', iconText: 'text-on-frost-blue' },
  lilac: { bg: 'clay-lilac', iconText: 'text-on-frost-lilac' },
  lime: { bg: 'clay-lime', iconText: 'text-on-electric-lime' },
  frost: { bg: 'clay-frost border border-outline', iconText: 'text-success' },
};

export function HomeDashboard({
  state,
  authUser,
  onOpenAddBill,
  onOpenGroupSettlement,
  onOpenGroupsTab,
  onOpenNewTrip,
  onOpenAutoSettle,
  onOpenTuneSettings,
  onOpenSettings,
  onOpenDashboard,
  onOpenPersonalDashboard,
  onOpenTutorial,
  dashboardUnlocked,
  onSyncCloudTrips,
  onDismissBackupNudge,
  onNotify,
}: HomeDashboardProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  const groupSummaries = state.groups.map((group) => ({
    group,
    settlement: computeGroupSettlement(
      group,
      state.bills,
      state.friends,
      state.paidTransferKeys,
      state.guestFlaggedTransferKeys
    ),
  }));

  const totalPending = groupSummaries.reduce(
    (sum, g) => sum + g.settlement.pendingAmount,
    0
  );
  const totalVolume = groupSummaries.reduce(
    (sum, g) => sum + g.settlement.totalSpent,
    0
  );
  const totalSettled = Math.max(0, totalVolume - totalPending);
  const clearedPct =
    totalVolume > 0 ? Math.min(100, Math.round((totalSettled / totalVolume) * 100)) : 100;

  const pendingTransfersCount = groupSummaries.reduce(
    (sum, g) => sum + g.settlement.transfers.filter((t) => !t.paid).length,
    0
  );

  const settledGroupsCount = groupSummaries.filter(
    (g) =>
      g.settlement.isSettled &&
      state.bills.some((b) => b.groupId === g.group.id)
  ).length;
  const pendingGroupsCount = groupSummaries.filter((g) => !g.settlement.isSettled).length;
  const showPostSettlementNudge =
    settledGroupsCount > 0 &&
    !authUser.isGoogleLinked &&
    !state.settings.backupNudgeDismissed;
  const visibleGroups = groupSummaries.slice(0, showPostSettlementNudge ? 1 : 2);

  const friendLookup = (id: string): Friend | undefined =>
    state.friends.find((f) => f.id === id);

  const googleFirstName = authUser.displayName?.trim().split(/\s+/)[0] || '';
  const emailPrefix = authUser.email ? authUser.email.split('@')[0] : '';
  const greetingName =
    state.settings.userName && state.settings.userName !== 'You'
      ? state.settings.userName
      : googleFirstName || emailPrefix || 'there';
  const accountInitial = (googleFirstName || emailPrefix || 'P').charAt(0).toUpperCase();

  const headerMood: PinguMascotId =
    state.groups.length === 0
      ? 'sleepy'
      : pendingTransfersCount === 0
      ? 'chillVibes'
      : 'wave';

  return (
    <div className="h-full flex flex-col justify-between gap-2.5 overflow-hidden">
      {/* Top Header */}
      <header className="pt-safe pb-0.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <PinguMascot
            mood={headerMood}
            sizeClass="w-10 h-10"
            roundedClass="rounded-full"
            className="border border-outline"
            bubblePlacement="bottom-start"
          />

          <div className="flex flex-col min-w-0">
            <span className="font-body text-[11px] leading-tight text-on-surface-muted truncate">
              Hey, {greetingName}!
            </span>
            <h1 className="font-headline text-lg leading-5 font-bold tracking-tight text-on-surface truncate">
              Pingu
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {authUser.isGoogleLinked ? (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={`Signed in as ${authUser.displayName || authUser.email || 'Google User'}. Open settings`}
              title={`${authUser.displayName || 'Google User'}${authUser.email ? ` (${authUser.email})` : ''}`}
              className="touch-target h-10 pl-1 pr-2.5 rounded-full bg-surface-card border border-outline inline-flex items-center gap-1.5 shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer max-w-[140px]"
            >
              {authUser.photoURL && !avatarFailed ? (
                <img
                  src={authUser.photoURL}
                  alt={greetingName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-7 h-7 rounded-full object-cover border border-lime-deep shrink-0"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full bg-electric-lime text-on-electric-lime font-headline text-xs font-extrabold flex items-center justify-center shrink-0"
                >
                  {accountInitial}
                </span>
              )}
              <span className="font-label text-[11px] font-bold text-on-surface truncate hidden sm:inline">
                {greetingName}
              </span>
              <span className="w-2 h-2 rounded-full bg-success shrink-0 sm:hidden" aria-hidden="true" />
            </button>
          ) : (
            <span
              role="status"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold whitespace-nowrap"
            >
              <span
                className="material-symbols-outlined text-xs text-success"
                aria-hidden="true"
              >
                lock
              </span>
              <span>Saved Locally</span>
            </span>
          )}

          <button
            type="button"
            onClick={onOpenTutorial}
            aria-label="How Pingu works tutorial"
            title="Quick Guide"
            className="touch-target w-11 h-11 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              help
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenTuneSettings}
            aria-label="Auto-match settings"
            className="touch-target w-11 h-11 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              tune
            </span>
          </button>
        </div>
      </header>

      {/* Main Responsive Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-6 items-stretch overflow-hidden">
        {/* Left Column: Hero Balance Summary + Quick Actions */}
        <div className="lg:col-span-5 flex flex-col gap-3 shrink-0">
          {/* Hero Dark Charcoal Card */}
          <section aria-label="Group balance summary">
            <article className="bg-charcoal text-on-charcoal rounded-[22px] p-4 shadow-md flex flex-col gap-2.5">
              <header className="flex items-center justify-between gap-2">
                <span className="font-body text-xs text-electric-lime font-medium">
                  Total to collect
                </span>
                <button
                  type="button"
                  onClick={onOpenAutoSettle}
                  className="inline-flex items-center gap-1 font-label text-[11px] font-bold bg-electric-lime text-on-electric-lime px-2.5 py-1 rounded-full whitespace-nowrap transition-transform duration-150 active:scale-95 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xs" aria-hidden="true">
                    {pendingTransfersCount > 0 ? 'fastfood' : 'verified'}
                  </span>
                  {pendingTransfersCount > 0
                    ? `${pendingTransfersCount} transfer${
                        pendingTransfersCount === 1 ? '' : 's'
                      } pending`
                    : state.groups.length === 0
                    ? 'Ready to split'
                    : 'All settled up!'}
                </button>
              </header>

              <div className="flex items-baseline justify-between gap-2">
                <p className="font-display text-[26px] leading-8 font-extrabold tracking-tight text-on-charcoal tabular-nums">
                  {formatINR(totalPending)}
                </p>
                <span className="font-body text-xs text-outline tabular-nums">
                  of {formatINR(totalVolume)} total
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <div className="w-full h-2.5 rounded-full bg-surface-container/20 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-electric-lime transition-all duration-300"
                    style={{ width: `${clearedPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-body text-[11px] text-electric-lime tabular-nums">
                    {formatINR(totalSettled)} settled · {clearedPct}% cleared
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onOpenPersonalDashboard}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-on-charcoal font-label text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                    >
                      <span className="material-symbols-outlined text-xs text-electric-lime" aria-hidden="true">
                        monitoring
                      </span>
                      <span>My Stats</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenDashboard}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-electric-lime font-label text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                    >
                      <span className="material-symbols-outlined text-xs" aria-hidden="true">
                        analytics
                      </span>
                      <span>{dashboardUnlocked ? 'Dashboard' : 'Insights'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </section>

          {/* Quick Action Row */}
          <section aria-label="Quick actions" className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => onOpenAddBill('ocr')}
              className="flex flex-col items-center gap-1 group active:scale-95 transition-transform duration-150 cursor-pointer"
            >
              <div className="w-12 h-12 rounded-[16px] clay-lime flex items-center justify-center">
                <span
                  className="material-symbols-outlined text-xl text-on-electric-lime"
                  aria-hidden="true"
                >
                  qr_code_scanner
                </span>
              </div>
              <span className="font-label text-[11px] font-bold text-on-surface text-center leading-tight">
                Scan Bill
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenAddBill('manual')}
              className="flex flex-col items-center gap-1 group active:scale-95 transition-transform duration-150 cursor-pointer"
            >
              <div className="w-12 h-12 rounded-[16px] clay-blue flex items-center justify-center">
                <span
                  className="material-symbols-outlined text-xl text-on-frost-blue"
                  aria-hidden="true"
                >
                  receipt_long
                </span>
              </div>
              <span className="font-label text-[11px] font-bold text-on-surface text-center leading-tight">
                Add Expense
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenNewTrip}
              className="flex flex-col items-center gap-1 group active:scale-95 transition-transform duration-150 cursor-pointer"
            >
              <div className="w-12 h-12 rounded-[16px] clay-lilac flex items-center justify-center">
                <span
                  className="material-symbols-outlined text-xl text-on-frost-lilac"
                  aria-hidden="true"
                >
                  flight_takeoff
                </span>
              </div>
              <span className="font-label text-[11px] font-bold text-on-surface text-center leading-tight">
                New Trip
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenAutoSettle}
              className="flex flex-col items-center gap-1 group active:scale-95 transition-transform duration-150 cursor-pointer"
            >
              <div className="w-12 h-12 rounded-[16px] clay-frost border border-outline flex items-center justify-center">
                <span
                  className="material-symbols-outlined text-xl text-success"
                  aria-hidden="true"
                >
                  verified_user
                </span>
              </div>
              <span className="font-label text-[11px] font-bold text-on-surface text-center leading-tight">
                Auto-Settle
              </span>
            </button>
          </section>

          {/* Desktop Zero-Login Info Card */}
          <div className="hidden lg:flex bg-surface-card rounded-[20px] p-4 border border-outline items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <PinguMascot
                mood="chai"
                sizeClass="w-12 h-12"
                roundedClass="rounded-2xl"
                className="bg-warning-soft border border-outline"
                bubblePlacement="top"
              />
              <div className="flex flex-col gap-1 min-w-0">
                <span className="font-label text-xs font-bold text-success">
                  Split bills freely. Only you need the app.
                </span>
                <p className="font-body text-xs text-on-surface-muted leading-relaxed">
                  Zero forced sign-ups or paywalls.{' '}
                  {state.groups.length === 0
                    ? 'Start your first group or scan a receipt.'
                    : pendingGroupsCount > 0
                    ? `${pendingGroupsCount} group${pendingGroupsCount > 1 ? 's' : ''} ready to settle.`
                    : 'Every group is currently cleared.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="px-4 py-2 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold whitespace-nowrap shrink-0 hover:opacity-90 cursor-pointer inline-flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-sm text-electric-lime" aria-hidden="true">
                analytics
              </span>
              <span>{dashboardUnlocked ? 'Open Dashboard' : 'Insights'}</span>
            </button>
          </div>
        </div>

        {/* Right Column: Active Groups / Clean Empty State + AdMob Banner */}
        <section
          aria-label="Active groups and trips"
          className="lg:col-span-7 flex-1 min-h-0 flex flex-col justify-between gap-2.5 overflow-hidden"
        >
          <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
            <div className="flex items-center justify-between shrink-0">
              <h2 className="font-headline text-base font-bold tracking-tight text-on-surface">
                Active Groups
              </h2>
              {state.groups.length > 2 ? (
                <button
                  type="button"
                  onClick={onOpenGroupsTab}
                  className="font-label text-xs font-bold text-success hover:underline cursor-pointer"
                >
                  View all ({state.groups.length}) →
                </button>
              ) : (
                <span className="font-label text-xs font-bold text-on-surface-muted">
                  {state.groups.length} group{state.groups.length === 1 ? '' : 's'}
                </span>
              )}
            </div>

            {state.groups.length === 0 ? (
              <div className="flex-1 min-h-0 bg-surface-card rounded-[22px] p-4 border border-outline flex flex-col items-center justify-center text-center gap-2.5">
                <PinguMascot
                  mood="sleepy"
                  sizeClass="w-16 h-16"
                  roundedClass="rounded-[18px]"
                  className="bg-frost-lilac border border-outline"
                  bubblePlacement="top"
                  fallbackIcon="group_add"
                />
                <div className="flex flex-col gap-0.5 max-w-xs">
                  <h3 className="font-title text-sm font-bold text-on-surface">
                    No active trips or splits yet
                  </h3>
                  <p className="font-body text-xs text-on-surface-muted leading-snug">
                    Split bills freely. Only you need the app—friends join via web link with zero login.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onOpenNewTrip}
                    className="px-4 py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
                  >
                    + New Group
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAddBill('manual')}
                    className="px-4 py-2 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold active:scale-95 transition-transform cursor-pointer"
                  >
                    Split a Bill
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                {visibleGroups.map(({ group, settlement }) => {
                  const clayStyle = CLAY_CLASSES[group.clay] || CLAY_CLASSES.blue;
                  const isSettled = settlement.isSettled;
                  const visibleMembers = group.memberIds.slice(0, 4);
                  const isLive = state.liveSyncGroupIds.includes(group.id);

                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => onOpenGroupSettlement(group.id)}
                      className="w-full text-left block bg-surface-card text-on-surface-card rounded-[20px] p-3 border border-outline shadow-sm transition-transform duration-150 active:scale-[0.98] hover:border-lime-deep cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-[14px] ${clayStyle.bg} flex items-center justify-center shrink-0`}
                          >
                            <span
                              className={`material-symbols-outlined text-lg ${clayStyle.iconText}`}
                              aria-hidden="true"
                            >
                              {group.icon}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-title text-sm font-bold text-on-surface-card truncate">
                              {group.name}
                            </h3>
                            <p className="font-body text-[11px] text-on-surface-muted truncate">
                              {group.memberIds.length} member
                              {group.memberIds.length === 1 ? '' : 's'} • {group.updatedAtLabel}
                              {isLive ? ' • Live link' : ''}
                            </p>
                          </div>
                        </div>

                        {isSettled ? (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-[11px] font-bold shrink-0"
                          >
                            <span
                              className="material-symbols-outlined text-xs"
                              aria-hidden="true"
                            >
                              check_circle
                            </span>
                            <span>Settled</span>
                          </span>
                        ) : (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-warning-soft text-on-warning-soft font-label text-[11px] font-bold shrink-0"
                          >
                            <span>Pending</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-outline">
                        <div className="flex -space-x-2">
                          {visibleMembers.map((memberId) => (
                            <Avatar
                              key={memberId}
                              friend={friendLookup(memberId)}
                              sizeClass="w-6 h-6"
                              className="border-2 border-surface-card"
                            />
                          ))}
                          {group.memberIds.length > 4 && (
                            <div className="w-6 h-6 rounded-full bg-surface-container text-on-surface-container border-2 border-surface-card text-[10px] font-bold flex items-center justify-center">
                              +{group.memberIds.length - 4}
                            </div>
                          )}
                        </div>

                        <div className="text-right flex items-center gap-2">
                          {!isSettled && settlement.pendingAmount > 0 && (
                            <span className="font-body text-[11px] text-on-surface-muted tabular-nums">
                              {formatINR(settlement.pendingAmount)} due
                            </span>
                          )}
                          <span className="font-headline text-base font-bold text-on-surface-card tabular-nums">
                            {formatINR(settlement.totalSpent)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {showPostSettlementNudge && (
            <GoogleBackupCard
              authUser={authUser}
              onSyncNow={onSyncCloudTrips}
              onNotify={onNotify}
              variant="nudge"
              onDismissNudge={onDismissBackupNudge}
            />
          )}

        </section>
      </div>
    </div>
  );
}
