import { useEffect, useState } from 'react';
import { AddSplitBill } from './components/AddSplitBill';
import { AppTab, BottomNav } from './components/BottomNav';
import { GuestTripPreview } from './components/GuestTripPreview';
import { HomeDashboard } from './components/HomeDashboard';
import { AutoSettleModal, NewTripModal, TuneModal } from './components/Modals';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { ActivityView, GroupsView, SettingsView } from './components/SecondaryViews';
import { SmartSettlement } from './components/SmartSettlement';
import { usePinguStore } from './hooks/usePinguStore';
import { EntryMode } from './types/pingu';

type ActiveScreen =
  | { kind: 'tab'; tab: AppTab }
  | { kind: 'add-bill'; entryMode: EntryMode; groupId?: string }
  | { kind: 'settlement'; groupId: string }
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
  const {
    state,
    authUser,
    addBill,
    createGroup,
    toggleTransferPaid,
    guestAddExpense,
    guestFlagTransferPaid,
    markAllGroupTransfersPaid,
    toggleGroupLiveSync,
    pullTripUpdates,
    restoreOrganizerTrips,
    unlockCardTheme,
    updateFriendUpi,
    addFriend,
    updateSettings,
    resetDemoData,
    loadDemoData,
  } = usePinguStore();

  const [screen, setScreen] = useState<ActiveScreen>(() => getInitialScreen());
  const [showNewTrip, setShowNewTrip] = useState(false);
  const [showAutoSettle, setShowAutoSettle] = useState(false);
  const [showTuneModal, setShowTuneModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (screen.kind === 'guest-preview') {
      void pullTripUpdates(screen.groupId);
    }
  }, [screen, pullTripUpdates]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 2800);
  };

  const openAddBill = (entryMode: EntryMode = 'ocr', groupId?: string) => {
    setScreen({ kind: 'add-bill', entryMode, groupId });
  };

  const openSettlement = (groupId: string) => {
    setScreen({ kind: 'settlement', groupId });
  };

  const currentTab: AppTab = screen.kind === 'tab' ? screen.tab : 'home';

  return (
    <div className="h-dvh overflow-hidden bg-surface text-on-surface font-body flex flex-col">
      <OfflineIndicator />

      <div
        className={`flex-1 min-h-0 max-w-[430px] lg:max-w-5xl w-full mx-auto px-4 sm:px-6 flex flex-col relative overflow-hidden ${
          screen.kind === 'tab' ? 'pb-20' : 'pb-2'
        }`}
      >
        {screen.kind === 'tab' && screen.tab === 'home' && (
          <HomeDashboard
            state={state}
            authUser={authUser}
            onOpenAddBill={(mode, gId) => openAddBill(mode, gId)}
            onOpenGroupSettlement={openSettlement}
            onOpenGroupsTab={() => setScreen({ kind: 'tab', tab: 'groups' })}
            onOpenNewTrip={() => setShowNewTrip(true)}
            onOpenAutoSettle={() => setShowAutoSettle(true)}
            onOpenTuneSettings={() => setShowTuneModal(true)}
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
            onOpenGroupSettlement={openSettlement}
            onOpenAddBill={(gId) => openAddBill('manual', gId)}
            onOpenNewTrip={() => setShowNewTrip(true)}
          />
        )}

        {screen.kind === 'tab' && screen.tab === 'activity' && (
          <ActivityView state={state} onOpenGroupSettlement={openSettlement} />
        )}

        {screen.kind === 'tab' && screen.tab === 'settings' && (
          <SettingsView
            state={state}
            authUser={authUser}
            onUpdateSettings={updateSettings}
            onAddFriend={addFriend}
            onSyncCloudTrips={restoreOrganizerTrips}
            onResetDemoData={resetDemoData}
            onLoadDemoData={loadDemoData}
            onNotify={notify}
          />
        )}

        {screen.kind === 'add-bill' && (
          <AddSplitBill
            state={state}
            initialEntryMode={screen.entryMode}
            initialGroupId={screen.groupId}
            onBack={() => setScreen({ kind: 'tab', tab: 'home' })}
            onAddFriend={addFriend}
            onSaveAndSettle={(billInput) => {
              const created = addBill(billInput);
              notify(`Added ${created.title}`);
              setScreen({ kind: 'settlement', groupId: created.groupId });
            }}
          />
        )}

        {screen.kind === 'settlement' && (
          <SmartSettlement
            state={state}
            authUser={authUser}
            groupId={screen.groupId}
            onBack={() => setScreen({ kind: 'tab', tab: 'home' })}
            onAddBillToGroup={(gId) => openAddBill('ocr', gId)}
            onTogglePaid={(gId, fromId, toId, amount) => {
              toggleTransferPaid(gId, fromId, toId, amount);
            }}
            onToggleLiveSync={toggleGroupLiveSync}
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
            onUpdateFriendUpi={updateFriendUpi}
            onNotify={notify}
          />
        )}

        {screen.kind === 'guest-preview' && (
          <GuestTripPreview
            state={state}
            groupId={screen.groupId}
            onExitPreview={() =>
              setScreen({ kind: 'settlement', groupId: screen.groupId })
            }
            onGuestAddExpense={(billInput) => {
              const created = guestAddExpense(billInput);
              notify(`Guest logged ${created.title}`);
            }}
            onGuestFlagPaid={(gId, fromId, toId, amount) => {
              guestFlagTransferPaid(gId, fromId, toId, amount);
              notify('Flagged as paid — awaiting organizer approval!');
            }}
          />
        )}
      </div>

      {/* Floating Bottom Navigation Bar on Primary Tabs */}
      {screen.kind === 'tab' && (
        <BottomNav
          activeTab={currentTab}
          onSelectTab={(tab) => setScreen({ kind: 'tab', tab })}
          onOpenAddBill={() => openAddBill('ocr')}
        />
      )}

      {/* Modals */}
      {showNewTrip && (
        <NewTripModal
          friends={state.friends}
          onClose={() => setShowNewTrip(false)}
          onAddFriend={addFriend}
          onCreateGroup={(payload) => {
            const created = createGroup(payload);
            notify(`Created ${created.name}`);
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
