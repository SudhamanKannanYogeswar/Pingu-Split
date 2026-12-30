import { useCallback, useEffect, useState } from 'react';
import { AdBanner } from './components/AdBanner';
import { AddSplitBill } from './components/AddSplitBill';
import { AppTab, BottomNav } from './components/BottomNav';
import { ExpenseDetailDashboard } from './components/ExpenseDetailDashboard';
import { GuestTripPreview } from './components/GuestTripPreview';
import { HomeDashboard } from './components/HomeDashboard';
import { AppSplashLoader } from './components/LoadingScreens';
import { AutoSettleModal, NewTripModal, TuneModal } from './components/Modals';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { QuickTutorialModal } from './components/QuickTutorialModal';
import { RewardedAdModal } from './components/RewardedAdModal';
import { ActivityView, GroupsView, SettingsView } from './components/SecondaryViews';
import { SmartSettlement } from './components/SmartSettlement';
import { SpendDashboard } from './components/SpendDashboard';
import { usePinguStore } from './hooks/usePinguStore';
import { maybeShowPolicySafeInterstitial } from './services/admobService';
import {
  removeUserDevicePushToken,
  saveUserDevicePushToken,
} from './services/firestoreSync';
import {
  getStoredPushToken,
  isNativePushAvailable,
  registerNativePushNotifications,
  unregisterNativePushNotifications,
} from './services/pushNotifications';
import { Bill, EntryMode } from './types/pingu';
import { registerNativeBackHandler, triggerHaptic } from './utils/mobileFeedback';

const DASHBOARD_UNLOCK_KEY = 'pingu_dashboard_unlocked_until';
const DASHBOARD_UNLOCK_DURATION_MS = 30 * 60 * 1000;
const TUTORIAL_SEEN_KEY = 'pingu_tutorial_seen_v1';

function hasSeenTutorialBefore(): boolean {
  try {
    return window.localStorage.getItem(TUTORIAL_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

function markTutorialSeen() {
  try {
    window.localStorage.setItem(TUTORIAL_SEEN_KEY, '1');
  } catch {
    // Ignore storage error
  }
}

function readInitialDashboardUnlock(): number {
  try {
    const raw = window.sessionStorage.getItem(DASHBOARD_UNLOCK_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) ? num : 0;
  } catch {
    return 0;
  }
}

type ActiveScreen =
  | { kind: 'tab'; tab: AppTab }
  | { kind: 'add-bill'; entryMode: EntryMode; groupId?: string; editingBill?: Bill }
  | { kind: 'settlement'; groupId: string; returnTab?: AppTab }
  | {
      kind: 'dashboard';
      groupId: string | 'all';
      initialMode?: 'group' | 'personal';
      returnTab?: AppTab;
    }
  | {
      kind: 'expense-detail';
      billId: string;
      returnGroupId: string | 'all';
      returnTab?: AppTab;
    }
  | { kind: 'guest-preview'; groupId: string };

function getInitialScreen(): ActiveScreen {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const tripParam = params.get('trip');
    if (tripParam) {
      return { kind: 'guest-preview', groupId: tripParam };
    }
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (parts[0] === 'trip' && parts[1]) {
      return { kind: 'guest-preview', groupId: parts[1] };
    }
  }
  return { kind: 'tab', tab: 'home' };
}

export default function App() {
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 3000);
  }, []);

  const handleLiveChange = useCallback(
    (msg: string) => {
      triggerHaptic('light');
      notify(msg);
    },
    [notify]
  );

  const [screen, setScreen] = useState<ActiveScreen>(() => getInitialScreen());
  const activeTripId =
    screen.kind === 'settlement' || screen.kind === 'guest-preview'
      ? screen.groupId
      : '';

  const {
    state,
    authUser,
    addBill,
    updateBill,
    deleteBill,
    cloneRecurringBill,
    createGroup,
    renameGroup,
    updateGroup,
    deleteGroup,
    toggleTransferPaid,
    guestAddExpense,
    guestFlagTransferPaid,
    markAllGroupTransfersPaid,
    toggleGroupLiveSync,
    retryGroupLiveSync,
    regenerateGroupLiveLink,
    liveSyncStatus,
    pullTripUpdates,
    pullTripUpdatesWithStatus,
    previewTripByCode,
    joinTripByCode,
    restoreOrganizerTrips,
    deleteCloudAccountAndData,
    unlockCardTheme,
    updateFriendUpi,
    addFriend,
    removeFriend,
    updateSettings,
    resetDemoData,
    loadDemoData,
  } = usePinguStore({
    onLiveChange: handleLiveChange,
    activeTripId,
    forceListenActiveTrip: screen.kind === 'guest-preview',
  });

  const [showSplash, setShowSplash] = useState<boolean>(
    () => getInitialScreen().kind !== 'guest-preview'
  );
  const [groupModal, setGroupModal] = useState<{
    mode: 'create' | 'edit';
    groupId?: string;
  } | null>(null);
  const [showAutoSettle, setShowAutoSettle] = useState(false);
  const [showTuneModal, setShowTuneModal] = useState(false);
  const [showTutorial, setShowTutorial] = useState<boolean>(
    () => getInitialScreen().kind !== 'guest-preview' && !hasSeenTutorialBefore()
  );
  const [dashboardUnlockedUntil, setDashboardUnlockedUntil] = useState<number>(() =>
    readInitialDashboardUnlock()
  );
  const [pendingDashboardTarget, setPendingDashboardTarget] = useState<{
    groupId: string | 'all';
    initialMode?: 'group' | 'personal';
    billId?: string;
    returnTab?: AppTab;
  } | null>(null);
  const isDashboardUnlocked = Date.now() < dashboardUnlockedUntil;
  const pushEnabled = state.settings.pushNotificationsEnabled !== false;
  const [guestPreviewLoading, setGuestPreviewLoading] = useState<boolean>(
    () => getInitialScreen().kind === 'guest-preview'
  );
  const [guestLoadError, setGuestLoadError] = useState<string>('');
  const activeGuestGroupId = screen.kind === 'guest-preview' ? screen.groupId : '';

  useEffect(() => {
    if (!activeGuestGroupId) {
      setGuestPreviewLoading(false);
      setGuestLoadError('');
      return;
    }
    let cancelled = false;
    setGuestPreviewLoading(true);
    setGuestLoadError('');
    void pullTripUpdatesWithStatus(activeGuestGroupId)
      .then((res) => {
        if (cancelled) return;
        if (res.status === 'not-found') {
          setGuestLoadError(
            'This trip link was not found in the cloud. Ask the organizer to turn on "Share Live Web Link" and wait until it shows Live online.'
          );
        } else if (res.status === 'error') {
          setGuestLoadError(res.reason);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGuestLoadError('Could not reach cloud right now. Check your internet and tap Retry.');
        }
      })
      .finally(() => {
        if (!cancelled) setGuestPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeGuestGroupId, pullTripUpdatesWithStatus]);

  // Register native Android/iOS push notifications only (no web push prompt).
  useEffect(() => {
    if (!isNativePushAvailable()) return;

    if (!pushEnabled) {
      const existingToken = getStoredPushToken();
      if (existingToken && authUser.uid) {
        void removeUserDevicePushToken(authUser.uid, existingToken);
      }
      void unregisterNativePushNotifications();
      return;
    }

    let activeCleanup = () => {};
    let disposed = false;

    void registerNativePushNotifications({
      onToken: (token, platform) => {
        if (authUser.uid) {
          void saveUserDevicePushToken(authUser.uid, token, platform, true);
        }
      },
      onNotificationReceived: (notification) => {
        const message = notification.title
          ? `${notification.title}${notification.body ? ` • ${notification.body}` : ''}`
          : notification.body || 'Group update received';
        triggerHaptic('light');
        notify(message);
      },
      onNotificationOpened: (tripId) => {
        if (tripId) {
          void pullTripUpdates(tripId);
          setScreen({ kind: 'settlement', groupId: tripId, returnTab: 'groups' });
        }
      },
      onError: (reason) => {
        if (import.meta.env.DEV) {
          console.warn('Push setup note:', reason);
        }
      },
    }).then(({ cleanup }) => {
      if (disposed) {
        cleanup();
      } else {
        activeCleanup = cleanup;
      }
    });

    return () => {
      disposed = true;
      activeCleanup();
    };
  }, [pushEnabled, authUser.uid, notify, pullTripUpdates]);

  useEffect(() => {
    return registerNativeBackHandler(() => {
      if (showTutorial) {
        markTutorialSeen();
        setShowTutorial(false);
        return true;
      }
      if (pendingDashboardTarget) {
        setPendingDashboardTarget(null);
        return true;
      }
      if (groupModal) {
        setGroupModal(null);
        return true;
      }
      if (showAutoSettle) {
        setShowAutoSettle(false);
        return true;
      }
      if (showTuneModal) {
        setShowTuneModal(false);
        return true;
      }
      if (screen.kind === 'add-bill') {
        if (screen.editingBill) {
          setScreen({ kind: 'settlement', groupId: screen.editingBill.groupId });
        } else if (screen.groupId) {
          setScreen({ kind: 'settlement', groupId: screen.groupId });
        } else {
          setScreen({ kind: 'tab', tab: 'home' });
        }
        return true;
      }
      if (screen.kind === 'expense-detail') {
        setScreen({
          kind: 'dashboard',
          groupId: screen.returnGroupId,
          returnTab: screen.returnTab,
        });
        return true;
      }
      if (screen.kind === 'dashboard') {
        setScreen({ kind: 'tab', tab: screen.returnTab || 'home' });
        return true;
      }
      if (screen.kind === 'guest-preview') {
        setScreen({ kind: 'settlement', groupId: screen.groupId });
        return true;
      }
      if (screen.kind === 'settlement') {
        setScreen({ kind: 'tab', tab: screen.returnTab || 'home' });
        return true;
      }
      if (screen.kind === 'tab' && screen.tab !== 'home') {
        setScreen({ kind: 'tab', tab: 'home' });
        return true;
      }
      return false;
    });
  }, [screen, groupModal, showAutoSettle, showTuneModal, showTutorial, pendingDashboardTarget]);

  const openAddBill = (
    entryMode: EntryMode = 'manual',
    groupId?: string,
    editingBill?: Bill
  ) => {
    setScreen({ kind: 'add-bill', entryMode, groupId, editingBill });
  };

  const openSettlement = (groupId: string, returnTab?: AppTab) => {
    setScreen({ kind: 'settlement', groupId, returnTab });
  };

  const navigateToDashboardTarget = (target: {
    groupId: string | 'all';
    initialMode?: 'group' | 'personal';
    billId?: string;
    returnTab?: AppTab;
  }) => {
    if (target.billId) {
      setScreen({
        kind: 'expense-detail',
        billId: target.billId,
        returnGroupId: target.groupId,
        returnTab: target.returnTab,
      });
      return;
    }
    setScreen({
      kind: 'dashboard',
      groupId: target.groupId,
      initialMode: target.initialMode,
      returnTab: target.returnTab,
    });
  };

  const requestOpenDashboard = (target: {
    groupId: string | 'all';
    initialMode?: 'group' | 'personal';
    billId?: string;
    returnTab?: AppTab;
  }) => {
    if (Date.now() < dashboardUnlockedUntil) {
      navigateToDashboardTarget(target);
      return;
    }
    setPendingDashboardTarget(target);
  };

  const currentTab: AppTab = screen.kind === 'tab' ? screen.tab : 'home';
  const hasBlockingOverlay =
    showSplash ||
    showTutorial ||
    Boolean(groupModal) ||
    showAutoSettle ||
    showTuneModal ||
    Boolean(pendingDashboardTarget);
  const showPersistentBanner = screen.kind !== 'add-bill' && !hasBlockingOverlay;

  return (
    <div className="h-dvh overflow-hidden bg-surface text-on-surface font-body flex flex-col">
      <OfflineIndicator />

      <div
        className={`flex-1 min-h-0 max-w-[430px] lg:max-w-5xl w-full mx-auto px-4 sm:px-6 flex flex-col relative overflow-hidden ${
          showPersistentBanner ? 'pb-1' : 'pb-safe'
        }`}
      >
        {screen.kind === 'tab' && screen.tab === 'home' && (
          <HomeDashboard
            state={state}
            authUser={authUser}
            onOpenAddBill={(mode, gId) => openAddBill(mode, gId)}
            onOpenGroupSettlement={openSettlement}
            onOpenGroupsTab={() => setScreen({ kind: 'tab', tab: 'groups' })}
            onOpenNewTrip={() => setGroupModal({ mode: 'create' })}
            onOpenAutoSettle={() => setShowAutoSettle(true)}
            onOpenTuneSettings={() => setShowTuneModal(true)}
            onOpenSettings={() => setScreen({ kind: 'tab', tab: 'settings' })}
            onOpenDashboard={() =>
              requestOpenDashboard({ groupId: 'all', returnTab: 'home' })
            }
            onOpenPersonalDashboard={() =>
              requestOpenDashboard({
                groupId: 'all',
                initialMode: 'personal',
                returnTab: 'home',
              })
            }
            onOpenTutorial={() => setShowTutorial(true)}
            dashboardUnlocked={isDashboardUnlocked}
            onSyncCloudTrips={restoreOrganizerTrips}
            onDismissBackupNudge={() =>
              updateSettings({ backupNudgeDismissed: true })
            }
            onNotify={notify}
          />
        )}

        {screen.kind === 'tab' && screen.tab === 'groups' && (
          <GroupsView
            state={state}
            onOpenGroupSettlement={(gId) => openSettlement(gId, 'groups')}
            onOpenDashboard={(gId) =>
              requestOpenDashboard({ groupId: gId, returnTab: 'groups' })
            }
            dashboardUnlocked={isDashboardUnlocked}
            onOpenAddBill={(gId) => openAddBill('manual', gId)}
            onOpenNewTrip={() => setGroupModal({ mode: 'create' })}
            onEditGroup={(gId) => setGroupModal({ mode: 'edit', groupId: gId })}
            onRenameGroup={renameGroup}
            onPreviewTripByCode={previewTripByCode}
            onJoinTripByCode={joinTripByCode}
            onNotify={notify}
          />
        )}

        {screen.kind === 'tab' && screen.tab === 'activity' && (
          <ActivityView
            state={state}
            onOpenGroupSettlement={(gId) => openSettlement(gId, 'activity')}
            onOpenDashboard={() =>
              requestOpenDashboard({
                groupId: 'all',
                initialMode: 'personal',
                returnTab: 'activity',
              })
            }
            dashboardUnlocked={isDashboardUnlocked}
          />
        )}

        {screen.kind === 'tab' && screen.tab === 'settings' && (
          <SettingsView
            state={state}
            authUser={authUser}
            onUpdateSettings={updateSettings}
            onAddFriend={addFriend}
            onRemoveFriend={removeFriend}
            onSyncCloudTrips={restoreOrganizerTrips}
            onDeleteCloudAccount={deleteCloudAccountAndData}
            onResetDemoData={resetDemoData}
            onLoadDemoData={loadDemoData}
            onOpenTutorial={() => setShowTutorial(true)}
            onNotify={notify}
          />
        )}

        {screen.kind === 'add-bill' && (
          <AddSplitBill
            state={state}
            initialEntryMode={screen.entryMode}
            initialGroupId={screen.groupId}
            editingBill={screen.editingBill}
            onBack={() =>
              screen.editingBill
                ? setScreen({ kind: 'settlement', groupId: screen.editingBill.groupId })
                : screen.groupId && state.groups.some((g) => g.id === screen.groupId)
                ? setScreen({ kind: 'settlement', groupId: screen.groupId })
                : setScreen({ kind: 'tab', tab: 'home' })
            }
            onAddFriend={addFriend}
            onCreateGroup={(payload) => {
              const created = createGroup(payload);
              notify(`Created "${created.name}"`);
              return created;
            }}
            onSaveAndSettle={(billInput) => {
              if (screen.editingBill) {
                updateBill(screen.editingBill.id, billInput);
                const targetGroupId =
                  billInput.groupId || screen.editingBill.groupId;
                notify(`Updated ${billInput.title}`);
                setScreen({ kind: 'settlement', groupId: targetGroupId });
              } else {
                const created = addBill(billInput);
                notify(`Added ${created.title}`);
                setScreen({ kind: 'settlement', groupId: created.groupId });
              }
            }}
          />
        )}

        {screen.kind === 'settlement' && (
          <SmartSettlement
            state={state}
            authUser={authUser}
            groupId={screen.groupId}
            onBack={() => {
              setScreen({ kind: 'tab', tab: screen.returnTab || 'home' });
              void maybeShowPolicySafeInterstitial('settlement_exit');
            }}
            onAddBillToGroup={(gId) => openAddBill('manual', gId)}
            onEditBill={(bill) => openAddBill(bill.entryMode, bill.groupId, bill)}
            onDeleteBill={deleteBill}
            onCloneRecurringBill={(billId) => {
              cloneRecurringBill(billId);
            }}
            onEditGroup={(gId) => setGroupModal({ mode: 'edit', groupId: gId })}
            onRenameGroup={renameGroup}
            onTogglePaid={(gId, fromId, toId, amount, existingTransferId) => {
              toggleTransferPaid(gId, fromId, toId, amount, existingTransferId);
            }}
            onToggleLiveSync={toggleGroupLiveSync}
            liveSyncStatus={liveSyncStatus[screen.groupId]}
            onRetryLiveSync={retryGroupLiveSync}
            onRegenerateLiveLink={(gId) => {
              const nextId = regenerateGroupLiveLink(gId);
              if (nextId) {
                notify('Created fresh live link — publishing now!');
                setScreen({ kind: 'settlement', groupId: nextId, returnTab: screen.returnTab });
              }
            }}
            onPullTripUpdates={async (gId) => {
              const ok = await pullTripUpdates(gId);
              notify(
                ok
                  ? 'Synced latest guest updates!'
                  : 'Trip is up to date locally.'
              );
            }}
            onSyncCloudTrips={restoreOrganizerTrips}
            onDismissBackupNudge={() =>
              updateSettings({ backupNudgeDismissed: true })
            }
            onUnlockTheme={unlockCardTheme}
            onOpenGuestPreview={(gId) =>
              setScreen({ kind: 'guest-preview', groupId: gId })
            }
            onOpenDashboard={(gId) =>
              requestOpenDashboard({ groupId: gId, returnTab: 'groups' })
            }
            onOpenExpenseBreakdown={(billId) =>
              requestOpenDashboard({
                billId,
                groupId: screen.groupId,
                returnTab: 'groups',
              })
            }
            onUpdateFriendUpi={updateFriendUpi}
            onNotify={notify}
          />
        )}

        {screen.kind === 'dashboard' && (
          <SpendDashboard
            state={state}
            initialGroupId={screen.groupId}
            initialMode={screen.initialMode}
            onBack={() =>
              setScreen({ kind: 'tab', tab: screen.returnTab || 'home' })
            }
            onSelectBill={(billId, scopeGroupId) =>
              setScreen({
                kind: 'expense-detail',
                billId,
                returnGroupId: scopeGroupId,
                returnTab: screen.returnTab,
              })
            }
            onOpenSettle={(gId) => openSettlement(gId)}
            onOpenAddBill={(gId) => openAddBill('manual', gId)}
            onOpenNewTrip={() => setGroupModal({ mode: 'create' })}
            onNotify={notify}
          />
        )}

        {screen.kind === 'expense-detail' && (
          <ExpenseDetailDashboard
            state={state}
            billId={screen.billId}
            onBack={() =>
              setScreen({
                kind: 'dashboard',
                groupId: screen.returnGroupId,
                returnTab: screen.returnTab,
              })
            }
            onEditBill={(bill) => openAddBill(bill.entryMode, bill.groupId, bill)}
            onTogglePaid={(gId, fromId, toId, amount, existingTransferId) =>
              toggleTransferPaid(gId, fromId, toId, amount, existingTransferId)
            }
            onOpenGroupSettlement={(gId) => openSettlement(gId)}
            onNotify={notify}
          />
        )}

        {screen.kind === 'guest-preview' && (
          <GuestTripPreview
            state={state}
            groupId={screen.groupId}
            isLoading={guestPreviewLoading}
            loadError={guestLoadError}
            onExitPreview={() =>
              setScreen({ kind: 'settlement', groupId: screen.groupId })
            }
            onGoHome={() => {
              try {
                window.history.replaceState(null, '', '/');
              } catch {
                // Ignore history errors
              }
              setScreen({ kind: 'tab', tab: 'home' });
            }}
            onRetrySync={async () => {
              const res = await pullTripUpdatesWithStatus(screen.groupId);
              if (res.status === 'ok') {
                setGuestLoadError('');
                return true;
              }
              if (res.status === 'not-found') {
                setGuestLoadError(
                  'This trip link was not found in the cloud. Ask the organizer to turn on "Share Live Web Link" and wait until it shows Live online.'
                );
              } else {
                setGuestLoadError(res.reason);
              }
              return false;
            }}
            onGuestAddExpense={(billInput) => {
              const created = guestAddExpense(billInput, (res) => {
                if (res.ok) {
                  notify(`Synced ${created.title} to live trip!`);
                } else {
                  notify(res.error || 'Could not sync expense — saved locally only.');
                }
              });
              notify(`Saving ${created.title}...`);
            }}
            onGuestFlagPaid={(gId, fromId, toId, amount) => {
              guestFlagTransferPaid(gId, fromId, toId, amount, (res) => {
                if (res.ok) {
                  notify('Flagged as paid — organizer notified!');
                } else {
                  notify(res.error || 'Could not notify organizer right now.');
                }
              });
              notify('Sending "I Paid" update...');
            }}
          />
        )}
      </div>

      {/* Bottom Navigation Bar on Primary Tabs */}
      {screen.kind === 'tab' && (
        <BottomNav
          activeTab={currentTab}
          onSelectTab={(tab) => setScreen({ kind: 'tab', tab })}
          onOpenAddBill={() => openAddBill('manual')}
        />
      )}

      {/* Single Persistent Sticky Bottom Ad Banner (hidden on Add Bill & overlays) */}
      {showPersistentBanner && <AdBanner variant="docked" />}

      {/* Modals */}
      {groupModal && (
        <NewTripModal
          friends={state.friends}
          groups={state.groups}
          bills={state.bills}
          settings={state.settings}
          initialMode={groupModal.mode}
          initialGroupId={groupModal.groupId}
          onClose={() => setGroupModal(null)}
          onAddFriend={addFriend}
          onUpdateSettings={updateSettings}
          onCreateGroup={(payload) => {
            const created = createGroup(payload);
            notify(`Created ${created.name}`);
            void maybeShowPolicySafeInterstitial('trip_created');
          }}
          onUpdateGroup={(gId, payload) => {
            const ok = updateGroup(gId, payload);
            if (ok) {
              notify(`Updated "${payload.name.trim()}"`);
            }
            return ok;
          }}
          onDeleteGroup={(gId) => {
            const targetName = state.groups.find((g) => g.id === gId)?.name || 'Group';
            const ok = deleteGroup(gId);
            if (ok) {
              notify(`Deleted "${targetName}"`);
              if (
                (screen.kind === 'settlement' && screen.groupId === gId) ||
                (screen.kind === 'dashboard' && screen.groupId === gId)
              ) {
                setScreen({ kind: 'tab', tab: 'groups' });
              }
            }
            return ok;
          }}
        />
      )}

      {showAutoSettle && (
        <AutoSettleModal
          state={state}
          onClose={() => setShowAutoSettle(false)}
          onOpenGroupSettlement={openSettlement}
          onMarkAllPaid={(gId, keys, amt) => {
            markAllGroupTransfersPaid(gId, keys, amt);
            notify('Marked all pending transfers as paid!');
            void maybeShowPolicySafeInterstitial('auto_settle_done');
          }}
          onTogglePaid={toggleTransferPaid}
          onUpdateSettings={updateSettings}
          onNotify={notify}
        />
      )}

      {showTuneModal && (
        <TuneModal
          settings={state.settings}
          onUpdateSettings={updateSettings}
          onClose={() => setShowTuneModal(false)}
        />
      )}

      {pendingDashboardTarget && (
        <RewardedAdModal
          kind="dashboard"
          onClose={() => setPendingDashboardTarget(null)}
          onComplete={() => {
            const nextUnlock = Date.now() + DASHBOARD_UNLOCK_DURATION_MS;
            setDashboardUnlockedUntil(nextUnlock);
            try {
              window.sessionStorage.setItem(DASHBOARD_UNLOCK_KEY, String(nextUnlock));
            } catch {
              // Ignore storage restrictions
            }
            const target = pendingDashboardTarget;
            setPendingDashboardTarget(null);
            triggerHaptic('success');
            notify('Spend Dashboards unlocked for 30 min!');
            navigateToDashboardTarget(target);
          }}
        />
      )}

      {showTutorial && !showSplash && (
        <QuickTutorialModal
          hasGroups={state.groups.length > 0}
          onLoadDemo={() => {
            loadDemoData();
            notify('Loaded Goa & Zomato sample demo!');
          }}
          onClose={() => {
            markTutorialSeen();
            setShowTutorial(false);
          }}
          onStartBill={() => {
            markTutorialSeen();
            setShowTutorial(false);
            openAddBill('manual');
          }}
        />
      )}

      {showSplash && (
        <AppSplashLoader
          autoDismissMs={1700}
          onComplete={() => setShowSplash(false)}
        />
      )}

      {/* Subtle Floating Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold shadow-lg border border-outline/20 flex items-center gap-2 whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-base text-electric-lime">
            check_circle
          </span>
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
