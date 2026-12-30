import React, { useEffect, useState } from 'react';
import { isFirebaseConfigured } from '../config/firebaseConfig';
import { AuthUserSummary, FirestoreTripDoc, PinguSettings, PinguState } from '../types/pingu';
import { isNativePushAvailable } from '../services/pushNotifications';
import {
  isContactPickerSupported,
  pickDeviceContacts,
  triggerHaptic,
} from '../utils/mobileFeedback';
import {
  cleanFriendDisplayName,
  computeGroupSettlement,
  findDuplicateFriendByName,
  formatINR,
  normalizeFriendName,
  validateUpiId,
} from '../utils/splitMath';
import { Avatar } from './Avatar';
import { GoogleBackupCard } from './GoogleBackupCard';
import { PinguMascot } from './PinguMascot';
import { PWAInstallButton } from './PWAInstallBanner';
import { ReferFriendBanner } from './ReferFriendBanner';

interface GroupsViewProps {
  state: PinguState;
  onOpenGroupSettlement: (groupId: string) => void;
  onOpenDashboard: (groupId: string | 'all') => void;
  dashboardUnlocked: boolean;
  onOpenAddBill: (groupId: string) => void;
  onOpenNewTrip: () => void;
  onEditGroup: (groupId: string) => void;
  onRenameGroup: (groupId: string, newName: string) => boolean;
  onPreviewTripByCode: (
    rawInput: string
  ) => Promise<
    { ok: true; trip: FirestoreTripDoc } | { ok: false; error: string }
  >;
  onJoinTripByCode: (
    rawInput: string,
    claimedMemberId?: string
  ) => Promise<
    { ok: true; groupId: string; name: string } | { ok: false; error: string }
  >;
  onNotify: (msg: string) => void;
}

export function GroupsView({
  state,
  onOpenGroupSettlement,
  onOpenDashboard,
  dashboardUnlocked,
  onOpenAddBill,
  onOpenNewTrip,
  onEditGroup,
  onRenameGroup,
  onPreviewTripByCode,
  onJoinTripByCode,
  onNotify,
}: GroupsViewProps) {
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [query, setQuery] = useState('');
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [previewTrip, setPreviewTrip] = useState<FirestoreTripDoc | null>(null);
  const [claimedMemberId, setClaimedMemberId] = useState<string>('');

  const handleFindJoinTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');
    setJoinBusy(true);
    try {
      const res = await onPreviewTripByCode(joinInput);
      if (!res.ok) {
        setJoinError(res.error);
        setPreviewTrip(null);
      } else {
        setPreviewTrip(res.trip);
        setClaimedMemberId(res.trip.friends?.[0]?.id || '');
      }
    } finally {
      setJoinBusy(false);
    }
  };

  const handleConfirmJoin = async () => {
    if (!previewTrip) return;
    setJoinBusy(true);
    setJoinError('');
    try {
      const res = await onJoinTripByCode(previewTrip.tripId, claimedMemberId || undefined);
      if (!res.ok) {
        setJoinError(res.error);
        return;
      }
      triggerHaptic('success');
      onNotify(`Joined "${res.name}"!`);
      setShowJoinModal(false);
      setJoinInput('');
      setPreviewTrip(null);
      setClaimedMemberId('');
      onOpenGroupSettlement(res.groupId);
    } finally {
      setJoinBusy(false);
    }
  };

  const items = state.groups
    .map((group) => ({
      group,
      settlement: computeGroupSettlement(
        group,
        state.bills,
        state.friends,
        state.paidTransferKeys,
        state.guestFlaggedTransferKeys
      ),
    }))
    .filter(({ group, settlement }) => {
      if (filter === 'pending' && settlement.isSettled) return false;
      if (filter === 'settled' && !settlement.isSettled) return false;
      if (query.trim()) {
        return group.name.toLowerCase().includes(query.trim().toLowerCase());
      }
      return true;
    });

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <header className="pt-safe flex items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface">
            Groups
          </h1>
          <p className="font-body text-xs text-on-surface-muted">
            Trips, flatmates, and food orders
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenDashboard('all')}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold shadow-sm hover:opacity-90 active:scale-95 transition-transform cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              analytics
            </span>
            <span>{dashboardUnlocked ? 'Dashboard' : 'Stats'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setJoinError('');
              setPreviewTrip(null);
              setShowJoinModal(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-surface-card border border-outline text-on-surface font-label text-xs font-bold shadow-sm hover:bg-surface-container active:scale-95 transition-transform cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              link
            </span>
            <span>Join</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewTrip}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shadow-sm hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">add</span>
            New
          </button>
        </div>
      </header>

      <div className="flex flex-col sm:flex-row gap-2 shrink-0">
        <div className="relative flex-1">
          <span className="material-symbols-outlined text-lg text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search groups..."
            className="w-full rounded-full border border-outline bg-surface-card pl-10 pr-4 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
          />
        </div>

        <div className="inline-flex p-1 rounded-full bg-surface-container border border-outline self-start">
          {(['all', 'pending', 'settled'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1 rounded-full font-label text-xs font-bold capitalize transition-colors cursor-pointer ${
                filter === tab
                  ? 'bg-charcoal text-on-charcoal'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
        {items.length === 0 ? (
          <div className="h-full bg-surface-card rounded-[22px] p-6 border border-outline flex flex-col items-center justify-center text-center gap-3">
            <PinguMascot
              mood="sleepy"
              sizeClass="w-16 h-16"
              roundedClass="rounded-2xl"
              className="bg-frost-lilac border border-outline"
              bubblePlacement="top"
              fallbackIcon="groups"
            />
            <div>
              <p className="font-title text-sm font-bold text-on-surface">
                {state.groups.length === 0 ? 'No groups yet' : 'No matching groups'}
              </p>
              <p className="font-body text-xs text-on-surface-muted mt-0.5">
                Create a group for a trip, flat, or dinner split.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenNewTrip}
              className="px-4 py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer"
            >
              + Create First Group
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {items.map(({ group, settlement }) => (
              <div
                key={group.id}
                className="bg-surface-card rounded-[22px] p-3.5 border border-outline shadow-sm hover:border-lime-deep transition-colors flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  {renamingGroupId === group.id ? (
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-[14px] clay-blue flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-lg text-on-frost-blue" aria-hidden="true">
                          {group.icon}
                        </span>
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (onRenameGroup(group.id, renameDraft)) {
                            triggerHaptic('success');
                            onNotify(`Renamed group to "${renameDraft.trim()}"`);
                          }
                          setRenamingGroupId(null);
                        }}
                        className="flex items-center gap-1 min-w-0 flex-1"
                      >
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          aria-label="New group name"
                          autoFocus
                          className="min-w-0 flex-1 rounded-lg border border-outline bg-surface px-2 py-1 text-base sm:text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                        />
                        <button
                          type="submit"
                          className="px-2 py-1 rounded-lg bg-electric-lime text-on-electric-lime font-label text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingGroupId(null)}
                          className="px-1.5 py-1 rounded-lg bg-surface-container text-on-surface-muted font-label text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          Cancel
                        </button>
                      </form>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onOpenGroupSettlement(group.id);
                      }}
                      aria-label={`Open group ${group.name}`}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-charcoal"
                    >
                      <div className="w-10 h-10 rounded-[14px] clay-blue flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-lg text-on-frost-blue" aria-hidden="true">
                          {group.icon}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="font-title text-sm font-bold text-on-surface truncate">
                          {group.name}
                        </h2>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {group.memberIds.length} member
                          {group.memberIds.length === 1 ? '' : 's'} • {group.updatedAtLabel}
                        </p>
                      </div>
                    </button>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditGroup(group.id)}
                      aria-label={`Edit ${group.name}`}
                      className="w-8 h-8 rounded-full text-on-surface-muted hover:text-on-surface hover:bg-surface-container inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        edit
                      </span>
                    </button>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-bold shrink-0 ${
                        settlement.isSettled
                          ? 'bg-electric-lime text-on-electric-lime'
                          : 'bg-warning-soft text-on-warning-soft'
                      }`}
                    >
                      {settlement.isSettled ? 'Settled' : 'Pending'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenGroupSettlement(group.id);
                  }}
                  aria-label={`View ${group.name} bills and settlements`}
                  className="flex items-center justify-between pt-1.5 border-t border-outline w-full text-left cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-charcoal"
                >
                  <div className="flex -space-x-2">
                    {group.memberIds.slice(0, 4).map((mId) => (
                      <Avatar
                        key={mId}
                        friend={state.friends.find((f) => f.id === mId)}
                        sizeClass="w-6 h-6"
                        className="border-2 border-surface-card"
                      />
                    ))}
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <span className="font-headline text-base font-bold tabular-nums text-on-surface">
                      {formatINR(settlement.totalSpent)}
                    </span>
                    <span
                      className="material-symbols-outlined text-base text-on-surface-muted"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </div>
                </button>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenAddBill(group.id)}
                    className="min-h-[38px] py-1.5 px-2 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime transition-colors cursor-pointer whitespace-nowrap"
                  >
                    + Bill
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDashboard(group.id)}
                    className="min-h-[38px] py-1.5 px-2 rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-xs" aria-hidden="true">
                      analytics
                    </span>
                    <span>Stats</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenGroupSettlement(group.id)}
                    className="min-h-[38px] py-1.5 px-2 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <span>View Group</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showJoinModal && (
        <div
          className="fixed inset-0 z-50 bg-charcoal/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="join-group-title"
        >
          <div className="w-full max-w-[430px] bg-surface-card rounded-t-[24px] sm:rounded-[24px] border border-outline p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl flex flex-col gap-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="join-group-title" className="font-headline text-lg font-bold text-on-surface">
                  Join Existing Group
                </h2>
                <p className="font-body text-xs text-on-surface-muted">
                  Used Pingu on the web? Paste your trip link or code to pull it right in.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                aria-label="Close join group"
                className="touch-target w-10 h-10 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {!previewTrip ? (
              <form onSubmit={(e) => void handleFindJoinTrip(e)} className="flex flex-col gap-3">
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => {
                    setJoinInput(e.target.value);
                    setJoinError('');
                  }}
                  placeholder="https://pingusplit.untoldopinion.com/trip/... or group code"
                  className="w-full min-h-[44px] rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
                {joinError && (
                  <p className="text-xs font-medium text-error leading-snug">{joinError}</p>
                )}
                <button
                  type="submit"
                  disabled={joinBusy || !joinInput.trim()}
                  className="w-full min-h-[44px] rounded-full bg-charcoal text-electric-lime font-label text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {joinBusy ? 'Finding group...' : 'Find Group'}
                </button>
              </form>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="p-3.5 rounded-2xl bg-surface border border-outline">
                  <p className="font-title text-base font-bold text-on-surface">
                    {previewTrip.name}
                  </p>
                  <p className="font-body text-xs text-on-surface-muted">
                    {(previewTrip.friends || []).length} members •{' '}
                    {(previewTrip.expenses || []).length} bills synced
                  </p>
                </div>

                {(previewTrip.friends || []).length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-xs font-bold text-on-surface-muted">
                      Which person were you on the web?
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(previewTrip.friends || []).map((friend) => (
                        <button
                          key={friend.id}
                          type="button"
                          onClick={() => setClaimedMemberId(friend.id)}
                          className={`px-3 py-1.5 rounded-full font-label text-xs font-bold cursor-pointer transition-colors ${
                            claimedMemberId === friend.id
                              ? 'bg-electric-lime text-on-electric-lime'
                              : 'bg-surface-container text-on-surface-muted hover:text-on-surface'
                          }`}
                        >
                          {friend.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {joinError && (
                  <p className="text-xs font-medium text-error leading-snug">{joinError}</p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewTrip(null)}
                    className="min-h-[42px] rounded-full bg-surface-container text-on-surface font-label text-xs font-bold cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={joinBusy}
                    onClick={() => void handleConfirmJoin()}
                    className="min-h-[42px] rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {joinBusy ? 'Joining...' : 'Join Group'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface ActivityViewProps {
  state: PinguState;
  onOpenGroupSettlement: (groupId: string) => void;
  onOpenDashboard: () => void;
  dashboardUnlocked: boolean;
}

export function ActivityView({
  state,
  onOpenGroupSettlement,
  onOpenDashboard,
  dashboardUnlocked,
}: ActivityViewProps) {
  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <header className="pt-safe flex items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface">
            Activity
          </h1>
          <p className="font-body text-xs text-on-surface-muted">
            Recent scans, itemized splits, and UPI settlements
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDashboard}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold shadow-sm hover:opacity-90 active:scale-95 transition-transform cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-sm" aria-hidden="true">
            analytics
          </span>
          <span>My Insights</span>
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
        {state.activities.length === 0 ? (
          <div className="h-full bg-surface-card rounded-[22px] p-6 border border-outline flex flex-col items-center justify-center text-center gap-2">
            <PinguMascot
              mood="sleepy"
              sizeClass="w-16 h-16"
              roundedClass="rounded-2xl"
              className="bg-frost-lilac border border-outline"
              bubblePlacement="top"
              fallbackIcon="bolt"
            />
            <p className="font-title text-sm font-bold text-on-surface">
              No activity yet
            </p>
            <p className="font-body text-xs text-on-surface-muted max-w-xs">
              Add a bill or scan a receipt to see every split and UPI settlement logged here.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {state.activities.map((act) => {
              const group = state.groups.find((g) => g.id === act.groupId);
              const icon =
                act.type === 'settlement_paid'
                  ? 'verified'
                  : act.type === 'group_created'
                  ? 'group_add'
                  : act.type === 'group_renamed'
                  ? 'drive_file_rename_outline'
                  : act.type === 'bill_updated'
                  ? 'edit_note'
                  : act.type === 'bill_deleted'
                  ? 'delete_outline'
                  : act.type === 'guest_flagged'
                  ? 'notifications_active'
                  : act.type === 'trip_joined'
                  ? 'link'
                  : 'receipt_long';
              const clay =
                act.type === 'settlement_paid'
                  ? 'clay-lime text-on-electric-lime'
                  : act.type === 'group_created' || act.type === 'group_renamed' || act.type === 'trip_joined'
                  ? 'clay-lilac text-on-frost-lilac'
                  : act.type === 'bill_deleted'
                  ? 'bg-warning-soft text-on-warning-soft'
                  : 'clay-blue text-on-frost-blue';

              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => group && onOpenGroupSettlement(group.id)}
                  className="w-full text-left bg-surface-card rounded-[18px] p-3.5 border border-outline flex items-center justify-between gap-3 hover:border-lime-deep transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-[12px] ${clay} flex items-center justify-center shrink-0`}
                    >
                      <span className="material-symbols-outlined text-lg">{icon}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="font-title text-sm font-bold text-on-surface truncate">
                        {act.title}
                      </p>
                      <p className="font-body text-xs text-on-surface-muted truncate">
                        {group ? `${group.name} • ` : ''}
                        {act.detail}
                      </p>
                    </div>
                  </div>

                  {typeof act.amount === 'number' && (
                    <span className="font-title text-sm font-bold tabular-nums text-on-surface shrink-0">
                      {formatINR(act.amount)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface SettingsViewProps {
  state: PinguState;
  authUser: AuthUserSummary;
  onUpdateSettings: (partial: Partial<PinguSettings>) => void;
  onAddFriend: (name: string, upiId: string) => void;
  onRemoveFriend: (friendId: string) => { ok: boolean; reason?: string };
  onSyncCloudTrips: (uid: string) => Promise<number>;
  onDeleteCloudAccount: () => Promise<{
    status: 'deleted' | 'cancelled' | 'error';
    deletedTrips: number;
    message?: string;
  }>;
  onResetDemoData: () => void;
  onLoadDemoData: () => void;
  onOpenTutorial: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  state,
  authUser,
  onUpdateSettings,
  onAddFriend,
  onRemoveFriend,
  onSyncCloudTrips,
  onDeleteCloudAccount,
  onResetDemoData,
  onLoadDemoData,
  onOpenTutorial,
  onNotify,
}: SettingsViewProps) {
  const [section, setSection] = useState<'profile' | 'friends' | 'data'>('profile');
  const [nameDraft, setNameDraft] = useState(state.settings.userName);
  const [nameDirty, setNameDirty] = useState(false);
  const [upiDraft, setUpiDraft] = useState(state.settings.userUpiId);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [friendName, setFriendName] = useState('');
  const [friendUpi, setFriendUpi] = useState('');
  const [profileError, setProfileError] = useState('');
  const [friendError, setFriendError] = useState('');
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    if (!nameDirty) {
      setNameDraft(state.settings.userName);
    }
  }, [state.settings.userName, nameDirty]);

  const signedInName =
    authUser.displayName?.trim() ||
    (state.settings.userName && state.settings.userName !== 'You'
      ? state.settings.userName
      : '') ||
    (authUser.email ? authUser.email.split('@')[0] : '') ||
    'Google User';
  const signedInInitial = signedInName.charAt(0).toUpperCase() || 'G';

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = cleanFriendDisplayName(nameDraft) || 'You';
    const selfFriend = state.friends.find((f) => f.isSelf);
    const duplicate = findDuplicateFriendByName(state.friends, cleanName, selfFriend?.id);
    if (duplicate) {
      setProfileError(
        `"${duplicate.name}" is already a friend in your groups. Add a last initial or nickname so names stay unique.`
      );
      triggerHaptic('light');
      return;
    }
    const upiCheck = validateUpiId(upiDraft, false);
    if (!upiCheck.valid) {
      setProfileError(upiCheck.error || 'Enter a valid UPI ID.');
      triggerHaptic('light');
      return;
    }
    setProfileError('');
    setNameDirty(false);
    onUpdateSettings({
      userName: cleanName,
      userUpiId: upiCheck.cleaned,
    });
    triggerHaptic('success');
    onNotify('Preferences saved locally.');
  };

  const handleQuickAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cleanFriendDisplayName(friendName);
    if (!clean) return;
    const duplicate = findDuplicateFriendByName(state.friends, clean);
    if (duplicate) {
      setFriendError(
        `"${duplicate.name}" already exists. Add a last initial or nickname (e.g. "${clean} S.") so names never collide in a group.`
      );
      triggerHaptic('light');
      return;
    }
    const upiCheck = validateUpiId(friendUpi, false);
    if (!upiCheck.valid) {
      setFriendError(upiCheck.error || 'Enter a valid UPI ID.');
      triggerHaptic('light');
      return;
    }
    onAddFriend(clean, upiCheck.cleaned);
    triggerHaptic('success');
    onNotify(`Added ${clean}!`);
    setFriendError('');
    setFriendName('');
    setFriendUpi('');
  };

  const handleImportContacts = async () => {
    const res = await pickDeviceContacts();
    if (!res.supported) {
      onNotify('Contact picker works on Android Chrome & installed mobile apps.');
      return;
    }
    if (res.contacts.length === 0) return;
    const seenNormalized = new Set(
      state.friends.map((f) => normalizeFriendName(f.name))
    );
    let added = 0;
    for (const c of res.contacts) {
      const clean = cleanFriendDisplayName(c.name);
      const norm = normalizeFriendName(clean);
      if (clean && !seenNormalized.has(norm)) {
        seenNormalized.add(norm);
        onAddFriend(clean, '');
        added++;
      }
    }
    if (added > 0) {
      triggerHaptic('success');
      onNotify(`Imported ${added} friend${added === 1 ? '' : 's'} from contacts!`);
    } else {
      onNotify('Selected contacts already have matching names in your squad.');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pingu-local-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported local Pingu backup.');
  };

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <header className="pt-safe flex items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface">
            Settings
          </h1>
          <p className="font-body text-xs text-on-surface-muted">
            Split bills freely. Only you need the app.
          </p>
        </div>
        <PWAInstallButton compact />
      </header>

      {/* Compact Account Identity Bar (visible across all Settings tabs) */}
      <div className="bg-surface-card border border-outline rounded-[18px] px-3 py-2 flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {authUser.isGoogleLinked && authUser.photoURL && !avatarFailed ? (
            <img
              src={authUser.photoURL}
              alt={signedInName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-9 h-9 rounded-full object-cover border border-lime-deep shrink-0"
            />
          ) : (
            <div
              aria-hidden="true"
              className={`w-9 h-9 rounded-full font-headline text-sm font-extrabold flex items-center justify-center shrink-0 ${
                authUser.isGoogleLinked
                  ? 'bg-electric-lime text-on-electric-lime'
                  : 'bg-surface-container text-on-surface-muted'
              }`}
            >
              {authUser.isGoogleLinked ? (
                signedInInitial
              ) : (
                <span className="material-symbols-outlined text-lg">person</span>
              )}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-title text-xs font-bold text-on-surface truncate">
              {authUser.isGoogleLinked
                ? signedInName
                : state.settings.userName && state.settings.userName !== 'You'
                ? state.settings.userName
                : 'Guest Mode'}
            </p>
            <p className="font-body text-[11px] text-on-surface-muted truncate">
              {authUser.isGoogleLinked
                ? authUser.email || 'Signed in with Google'
                : 'Local only — optional Google sign-in'}
            </p>
          </div>
        </div>
        {authUser.isGoogleLinked ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-[10px] font-bold shrink-0">
            <span className="material-symbols-outlined text-xs" aria-hidden="true">
              verified
            </span>
            <span>Signed In</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setSection('data')}
            className="px-2.5 py-1 rounded-full bg-charcoal text-electric-lime font-label text-[10px] font-bold shrink-0 cursor-pointer"
          >
            Sign In
          </button>
        )}
      </div>

      {/* Mobile Compact Tab Switcher so zero scroll is needed */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="grid grid-cols-3 p-1 rounded-full bg-surface-container border border-outline shrink-0 lg:hidden"
      >
        {(
          [
            { id: 'profile', label: 'Profile & UPI' },
            { id: 'friends', label: `Friends (${state.friends.length})` },
            { id: 'data', label: 'Sync & Privacy' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={section === tab.id}
            onClick={() => setSection(tab.id)}
            className={`py-1.5 px-2 rounded-full font-label text-xs font-bold transition-colors cursor-pointer ${
              section === tab.id
                ? 'bg-charcoal text-on-charcoal'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-1">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {/* Left column: Profile & UPI + Refer a Friend Banner */}
          <div
            className={`flex-col gap-3 min-h-0 ${
              section === 'profile' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <form
              onSubmit={handleSaveProfile}
              className="bg-surface-card rounded-[22px] p-3.5 border border-outline flex flex-col gap-2.5"
            >
              <h2 className="font-title text-sm font-bold text-on-surface">
                Your Profile &amp; UPI
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-label text-xs font-bold text-on-surface-muted mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => {
                      setNameDirty(true);
                      setNameDraft(e.target.value);
                      setProfileError('');
                    }}
                    placeholder="e.g. Sudhaman"
                    className="w-full rounded-xl border border-outline bg-surface px-3 py-1.5 text-sm font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                  />
                </div>
                <div>
                  <label className="block font-label text-xs font-bold text-on-surface-muted mb-1">
                    Default UPI ID
                  </label>
                  <input
                    type="text"
                    value={upiDraft}
                    onChange={(e) => setUpiDraft(e.target.value)}
                    placeholder="yourname@okaxis"
                    className="w-full rounded-xl border border-outline bg-surface px-3 py-1.5 text-sm font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                  />
                </div>
              </div>
              {profileError && (
                <p className="text-[11px] font-medium text-error leading-snug">
                  {profileError}
                </p>
              )}
              <button
                type="submit"
                className="w-full py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
              >
                Save Preferences
              </button>
            </form>

            <ReferFriendBanner
              onNotify={onNotify}
              className={section === 'profile' ? 'flex' : 'hidden lg:flex'}
            />
          </div>

          {/* Right column: Friends + Social Sign-In + Cloud Sync & Data */}
          <div className="flex flex-col gap-3 min-h-0">
            <form
              onSubmit={handleQuickAddFriend}
              className={`bg-surface-card rounded-[22px] p-4 border border-outline flex-col gap-2.5 ${
                section === 'friends' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-sm font-bold text-on-surface">
                  Friends ({state.friends.length}) — Zero Account Needed
                </h2>
                {isContactPickerSupported() && (
                  <button
                    type="button"
                    onClick={() => void handleImportContacts()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-frost-blue text-on-frost-blue font-label text-[11px] font-bold hover:opacity-90 cursor-pointer shrink-0"
                  >
                    <span className="material-symbols-outlined text-xs">contacts</span>
                    <span>Contacts</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto no-scrollbar">
                {state.friends.map((f) => (
                  <span
                    key={f.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container text-xs font-bold"
                  >
                    <Avatar friend={f} sizeClass="w-4 h-4" />
                    <span>{f.name}</span>
                    {!f.isSelf && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = onRemoveFriend(f.id);
                          if (res.ok) {
                            triggerHaptic('light');
                            onNotify(`Removed ${f.name}`);
                          } else if (res.reason) {
                            onNotify(res.reason);
                          }
                        }}
                        aria-label={`Remove ${f.name}`}
                        className="w-4 h-4 rounded-full text-on-surface-muted hover:text-error inline-flex items-center justify-center cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-xs">close</span>
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={friendName}
                  onChange={(e) => {
                    setFriendName(e.target.value);
                    setFriendError('');
                  }}
                  placeholder="Friend name"
                  className="rounded-xl border border-outline bg-surface px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
                <input
                  type="text"
                  value={friendUpi}
                  onChange={(e) => setFriendUpi(e.target.value)}
                  placeholder="UPI ID (optional)"
                  className="rounded-xl border border-outline bg-surface px-3 py-2 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
              </div>
              {friendError && (
                <p className="text-[11px] font-medium text-error leading-snug">
                  {friendError}
                </p>
              )}
              <button
                type="submit"
                className="w-full py-2.5 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold cursor-pointer"
              >
                + Quick-Add Friend
              </button>
            </form>

            <GoogleBackupCard
              authUser={authUser}
              onSyncNow={onSyncCloudTrips}
              onDeleteCloudAccount={onDeleteCloudAccount}
              onNotify={onNotify}
              variant="settings"
              className={section === 'profile' || section === 'data' ? 'flex' : 'hidden lg:flex'}
            />

            <div
              className={`bg-surface-card rounded-[22px] p-4 border border-outline flex-col gap-2 shrink-0 ${
                section === 'profile' || section === 'data' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-title text-sm font-bold text-on-surface">
                    App Push Notifications
                  </h2>
                  <p className="font-body text-xs text-on-surface-muted leading-snug mt-0.5">
                    {isNativePushAvailable()
                      ? 'Alerts when friends add expenses or tap "I Paid" in your live groups.'
                      : 'Activates in the Android/iOS app. While open here, live group changes update automatically.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Toggle app push notifications"
                  aria-checked={state.settings.pushNotificationsEnabled !== false}
                  onClick={() => {
                    const next = state.settings.pushNotificationsEnabled === false;
                    onUpdateSettings({ pushNotificationsEnabled: next });
                    triggerHaptic('light');
                    onNotify(
                      next
                        ? 'App push notifications enabled.'
                        : 'App push notifications paused.'
                    );
                  }}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                    state.settings.pushNotificationsEnabled !== false
                      ? 'bg-electric-lime'
                      : 'bg-outline'
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform ${
                      state.settings.pushNotificationsEnabled !== false
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div
              className={`bg-surface-card rounded-[22px] p-4 border border-outline flex-col gap-2.5 shrink-0 ${
                section === 'data' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-sm font-bold text-on-surface">
                  Help, Backups &amp; Privacy
                </h2>
                <span className="font-label text-[11px] font-bold text-success">
                  {isFirebaseConfigured() ? 'Live Link Ready' : 'Offline Mode'}
                </span>
              </div>
              <p className="font-body text-xs text-on-surface-muted leading-relaxed">
                Your splits and receipt scans stay privately on your phone unless you choose to share a live link or enable Google backup.
              </p>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenTutorial();
                }}
                className="w-full min-h-[42px] py-2 px-3 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  help
                </span>
                <span>Watch 20-Sec App Quick Guide</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="py-2 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
                >
                  Export Backup
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onLoadDemoData();
                    onNotify('Sample Goa & Zomato demo loaded.');
                  }}
                  className="py-2 rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  Load Sample Demo
                </button>
              </div>

              {confirmClearAll ? (
                <div className="p-3 rounded-2xl bg-warning-soft border border-outline flex items-center justify-between gap-2">
                  <span className="font-label text-xs font-bold text-on-warning-soft">
                    Clear all trips and bills?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-3 py-1.5 rounded-full bg-surface-card text-on-surface font-label text-xs font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onResetDemoData();
                        setConfirmClearAll(false);
                        onNotify('Cleared all local trips and bills.');
                      }}
                      className="px-3 py-1.5 rounded-full bg-error text-on-error font-label text-xs font-bold cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="py-2 rounded-full bg-warning-soft text-on-warning-soft font-label text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    Clear All Data
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPrivacyModal(true)}
                    className="py-2 rounded-full bg-surface-container text-on-surface font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
                  >
                    Privacy &amp; Safety
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showPrivacyModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-modal-title"
        >
          <div className="bg-surface-card w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] border border-outline shadow-xl max-h-[85vh] overflow-y-auto flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2
                  id="privacy-modal-title"
                  className="font-headline text-lg font-bold text-on-surface"
                >
                  Pingu Privacy &amp; Safety
                </h2>
                <p className="font-body text-xs text-on-surface-muted">
                  Zero-login, local-first bill splitting
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                aria-label="Close privacy policy"
                className="touch-target w-11 h-11 rounded-full bg-surface-container text-on-surface flex items-center justify-center font-bold cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="flex flex-col gap-3 font-body text-xs text-on-surface-muted leading-relaxed">
              <div className="rounded-2xl bg-surface p-3.5 border border-outline">
                <p className="font-title font-bold text-on-surface mb-1">
                  1. Zero Login &amp; On-Device Storage
                </p>
                <p>
                  Groups, friends, optional UPI IDs, and expenses stay locally on your device. No phone number, email, OTP, or account sign-up is required.
                </p>
              </div>
              <div className="rounded-2xl bg-surface p-3.5 border border-outline">
                <p className="font-title font-bold text-on-surface mb-1">
                  2. Receipt Scans Stay Local
                </p>
                <p>
                  Receipt scans run on your device. Photos are never uploaded to cloud storage.
                </p>
              </div>
              <div className="rounded-2xl bg-surface p-3.5 border border-outline">
                <p className="font-title font-bold text-on-surface mb-1">
                  3. Optional Live Trip Link &amp; Backup
                </p>
                <p>
                  Only groups where you turn on &ldquo;Share Live Link&rdquo; sync to the cloud so friends can view and add expenses without installing the app. You can delete your cloud account and data anytime from Settings.
                </p>
              </div>
              <div className="rounded-2xl bg-surface p-3.5 border border-outline">
                <p className="font-title font-bold text-on-surface mb-1">
                  4. Free &amp; Ad-Supported
                </p>
                <p>
                  Optional ads help keep Pingu free with no paywalls. Read our full privacy policy anytime at{' '}
                  <a
                    href="/privacy.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold text-on-surface"
                  >
                    Privacy Policy
                  </a>
                  {' · '}
                  <a
                    href="/delete-account.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold text-on-surface"
                  >
                    Delete Data
                  </a>
                  {' · '}
                  <a
                    href="/terms.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold text-on-surface"
                  >
                    Terms
                  </a>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPrivacyModal(false)}
              className="w-full py-3 rounded-full bg-charcoal text-on-charcoal font-label text-sm font-bold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
