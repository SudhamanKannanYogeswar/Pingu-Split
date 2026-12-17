import React, { useState } from 'react';
import { ADMOB_CONFIG } from '../config/admobConfig';
import { isFirebaseConfigured } from '../config/firebaseConfig';
import { AuthUserSummary, PinguSettings, PinguState } from '../types/pingu';
import { computeGroupSettlement, formatINR } from '../utils/splitMath';
import { AdBanner } from './AdBanner';
import { Avatar } from './Avatar';
import { GoogleBackupCard } from './GoogleBackupCard';
import { PWAInstallButton } from './PWAInstallBanner';

interface GroupsViewProps {
  state: PinguState;
  onOpenGroupSettlement: (groupId: string) => void;
  onOpenAddBill: (groupId: string) => void;
  onOpenNewTrip: () => void;
}

export function GroupsView({
  state,
  onOpenGroupSettlement,
  onOpenAddBill,
  onOpenNewTrip,
}: GroupsViewProps) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [query, setQuery] = useState('');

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
      <header className="pt-3 flex items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface">
            Groups
          </h1>
          <p className="font-body text-xs text-on-surface-muted">
            Trips, flatmates, and food orders
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewTrip}
          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shadow-sm hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">add</span>
          New Group
        </button>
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
            <span className="material-symbols-outlined text-3xl text-on-surface-muted">
              groups
            </span>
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
                className="bg-surface-card rounded-[22px] p-3.5 border border-outline shadow-sm flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-[14px] clay-blue flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-lg text-on-frost-blue">
                        {group.icon}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-title text-sm font-bold text-on-surface truncate">
                        {group.name}
                      </h2>
                      <p className="font-body text-[11px] text-on-surface-muted truncate">
                        {group.memberIds.length} member
                        {group.memberIds.length === 1 ? '' : 's'} • {group.updatedAtLabel}
                      </p>
                    </div>
                  </div>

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

                <div className="flex items-center justify-between pt-1.5 border-t border-outline">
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
                  <span className="font-headline text-base font-bold tabular-nums text-on-surface">
                    {formatINR(settlement.totalSpent)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAddBill(group.id)}
                    className="py-1.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime transition-colors cursor-pointer"
                  >
                    + Add Bill
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenGroupSettlement(group.id)}
                    className="py-1.5 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Settle &amp; Share
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <AdBanner />
    </div>
  );
}

interface ActivityViewProps {
  state: PinguState;
  onOpenGroupSettlement: (groupId: string) => void;
}

export function ActivityView({ state, onOpenGroupSettlement }: ActivityViewProps) {
  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <header className="pt-3 shrink-0">
        <h1 className="font-headline text-xl font-bold tracking-tight text-on-surface">
          Activity
        </h1>
        <p className="font-body text-xs text-on-surface-muted">
          Recent scans, itemized splits, and UPI settlements
        </p>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
        {state.activities.length === 0 ? (
          <div className="h-full bg-surface-card rounded-[22px] p-6 border border-outline flex flex-col items-center justify-center text-center gap-2">
            <span className="material-symbols-outlined text-3xl text-on-surface-muted">
              bolt
            </span>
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
                  : act.type === 'guest_flagged'
                  ? 'notifications_active'
                  : 'receipt_long';
              const clay =
                act.type === 'settlement_paid'
                  ? 'clay-lime text-on-electric-lime'
                  : act.type === 'group_created'
                  ? 'clay-lilac text-on-frost-lilac'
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
  onSyncCloudTrips: (uid: string) => Promise<number>;
  onResetDemoData: () => void;
  onLoadDemoData: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  state,
  authUser,
  onUpdateSettings,
  onAddFriend,
  onSyncCloudTrips,
  onResetDemoData,
  onLoadDemoData,
  onNotify,
}: SettingsViewProps) {
  const [section, setSection] = useState<'profile' | 'friends' | 'data'>('profile');
  const [nameDraft, setNameDraft] = useState(state.settings.userName);
  const [upiDraft, setUpiDraft] = useState(state.settings.userUpiId);
  const [domainDraft, setDomainDraft] = useState(state.settings.customSubdomain);
  const [friendName, setFriendName] = useState('');
  const [friendUpi, setFriendUpi] = useState('');
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      userName: nameDraft.trim() || 'You',
      userUpiId: upiDraft.trim(),
      customSubdomain: domainDraft.trim() || 'pingusplit.untoldopinion.com',
    });
    onNotify('Preferences saved locally.');
  };

  const handleQuickAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    onAddFriend(friendName.trim(), friendUpi.trim());
    onNotify(`Added ${friendName.trim()}!`);
    setFriendName('');
    setFriendUpi('');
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
      <header className="pt-3 flex items-center justify-between gap-2 shrink-0">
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

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start overflow-hidden">
        {/* Profile, UPI & Cloudflare Subdomain */}
        <form
          onSubmit={handleSaveProfile}
          className={`bg-surface-card rounded-[22px] p-4 border border-outline flex-col gap-3 ${
            section === 'profile' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <h2 className="font-title text-sm font-bold text-on-surface">
            Your Profile, UPI &amp; Live Link Domain
          </h2>
          <div>
            <label className="block font-label text-xs font-bold text-on-surface-muted mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="e.g. Sudhaman"
              className="w-full rounded-xl border border-outline bg-surface px-3 py-2 text-sm font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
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
              className="w-full rounded-xl border border-outline bg-surface px-3 py-2 text-sm font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
            />
          </div>
          <div>
            <label className="block font-label text-xs font-bold text-on-surface-muted mb-1">
              Guest Web Link Domain
            </label>
            <input
              type="text"
              value={domainDraft}
              onChange={(e) => setDomainDraft(e.target.value)}
              className="w-full rounded-xl border border-outline bg-surface px-3 py-2 text-sm font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
          >
            Save Preferences
          </button>
          <PWAInstallButton />
        </form>

        {/* Right column / Friends + Google Backup & Data Status */}
        <div className="flex flex-col gap-3 min-h-0 h-full">
          <form
            onSubmit={handleQuickAddFriend}
            className={`bg-surface-card rounded-[22px] p-4 border border-outline flex-col gap-2.5 ${
              section === 'friends' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <h2 className="font-title text-sm font-bold text-on-surface">
              Friends ({state.friends.length}) — Zero Account Needed
            </h2>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto no-scrollbar">
              {state.friends.map((f) => (
                <span
                  key={f.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container text-xs font-bold"
                >
                  <Avatar friend={f} sizeClass="w-4 h-4" />
                  <span>{f.name}</span>
                </span>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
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
            <button
              type="submit"
              className="w-full py-2.5 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold cursor-pointer"
            >
              + Quick-Add Friend
            </button>
          </form>

          <div
            className={`flex-col gap-2.5 min-h-0 overflow-y-auto no-scrollbar pb-1 ${
              section === 'data' ? 'flex flex-1' : 'hidden lg:flex'
            }`}
          >
            <GoogleBackupCard
              authUser={authUser}
              onSyncNow={onSyncCloudTrips}
              onNotify={onNotify}
              variant="settings"
            />

            <div className="bg-surface-card rounded-[22px] p-4 border border-outline flex flex-col gap-2.5 shrink-0">
              <h2 className="font-title text-sm font-bold text-on-surface">
                Cloud Sync, AdMob &amp; Data
              </h2>
              <p className="font-body text-xs text-on-surface-muted leading-relaxed">
                Firebase: <strong>pingu-split</strong> •{' '}
                {isFirebaseConfigured() ? 'Live Firestore active' : 'Offline local mode'}.
                <br />
                AdMob Banner:{' '}
                <span className="font-mono text-[11px]">{ADMOB_CONFIG.bannerUnitId}</span>
              </p>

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

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData();
                    onNotify('Cleared all local trips and bills.');
                  }}
                  className="py-2 rounded-full bg-warning-soft text-on-warning-soft font-label text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  Clear All Data
                </button>

                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(true)}
                  className="py-2 rounded-full bg-surface-container text-on-surface font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
                >
                  Privacy Policy
                </button>
              </div>

              <div className="pt-1 border-t border-outline flex items-center justify-between text-[11px] text-on-surface-muted">
                <span>Android Bundle:</span>
                <span className="font-mono font-bold text-on-surface">com.pingusplit.app</span>
              </div>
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
          <div className="bg-surface-card w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] p-6 border border-outline shadow-xl max-h-[85vh] overflow-y-auto flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2
                  id="privacy-modal-title"
                  className="font-headline text-lg font-bold text-on-surface"
                >
                  Pingu Privacy &amp; Store Safety
                </h2>
                <p className="font-body text-xs text-on-surface-muted">
                  Zero-login, local-first bill splitting
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                aria-label="Close privacy policy"
                className="w-9 h-9 rounded-full bg-surface-container text-on-surface flex items-center justify-center font-bold cursor-pointer"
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
                  2. Receipt Scans &amp; Payment Alerts Stay Local
                </p>
                <p>
                  Receipt OCR scans and Magic Auto-Settle screenshot/notification checks run on-device. Receipt images are never uploaded to cloud storage.
                </p>
              </div>
              <div className="rounded-2xl bg-surface p-3.5 border border-outline">
                <p className="font-title font-bold text-on-surface mb-1">
                  3. Optional Live Trip Link (Firebase)
                </p>
                <p>
                  Only groups where you explicitly turn on &ldquo;Share Live Link&rdquo; sync as a single JSON document to Firebase (<span className="font-mono">pingu-split</span>) so friends can view and log expenses without installing the app.
                </p>
              </div>
              <div className="rounded-2xl bg-surface p-3.5 border border-outline">
                <p className="font-title font-bold text-on-surface mb-1">
                  4. Play Store &amp; AdMob Configuration
                </p>
                <p>
                  Android bundle ID <span className="font-mono">com.pingusplit.app</span>, AdMob Banner <span className="font-mono">{ADMOB_CONFIG.bannerUnitId}</span>, and public privacy endpoint <span className="font-mono">/privacy.html</span> are active.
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
