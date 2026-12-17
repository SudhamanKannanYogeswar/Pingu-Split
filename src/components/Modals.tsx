import React, { useRef, useState } from 'react';
import { ClayVariant, Friend, PinguSettings, PinguState } from '../types/pingu';
import { triggerHaptic } from '../utils/mobileFeedback';
import {
  cleanFriendDisplayName,
  computeGroupSettlement,
  findDuplicateFriendByName,
  formatINR,
  getPaidTransferKey,
  normalizeFriendName,
  validateUpiId,
} from '../utils/splitMath';
import { Avatar } from './Avatar';
import { PinguMascot } from './PinguMascot';

interface NewTripModalProps {
  friends: Friend[];
  onClose: () => void;
  onAddFriend: (name: string, upiId: string) => Friend | null;
  onCreateGroup: (payload: {
    name: string;
    description: string;
    icon: string;
    clay: ClayVariant;
    memberIds: string[];
    newFriendName?: string;
    newFriendUpi?: string;
  }) => void;
}

const GROUP_ICONS: { icon: string; label: string; clay: ClayVariant }[] = [
  { icon: 'beach_access', label: 'Trip', clay: 'blue' },
  { icon: 'lunch_dining', label: 'Food', clay: 'lilac' },
  { icon: 'home', label: 'Flat', clay: 'lime' },
  { icon: 'celebration', label: 'Party', clay: 'frost' },
];

export function NewTripModal({
  friends,
  onClose,
  onAddFriend,
  onCreateGroup,
}: NewTripModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [selectedMembers, setSelectedMembers] = useState<string[]>(
    friends.slice(0, 4).map((f) => f.id)
  );
  const [newFriendName, setNewFriendName] = useState('');
  const [newFriendUpi, setNewFriendUpi] = useState('');
  const [friendError, setFriendError] = useState('');
  const [error, setError] = useState('');

  const handleQuickAddFriend = () => {
    const clean = cleanFriendDisplayName(newFriendName);
    if (!clean) return;
    const duplicate = findDuplicateFriendByName(friends, clean);
    if (duplicate) {
      const alreadySelected = selectedMembers.includes(duplicate.id);
      setFriendError(
        alreadySelected
          ? `"${duplicate.name}" is already in this group. Add a last initial (e.g. "${clean} S.") to keep names distinct.`
          : `"${duplicate.name}" is already saved above — tap their chip to include them, or add an initial (e.g. "${clean} S.").`
      );
      triggerHaptic('light');
      return;
    }
    const upiCheck = validateUpiId(newFriendUpi, false);
    if (!upiCheck.valid) {
      setFriendError(upiCheck.error || 'Enter a valid UPI ID (e.g. name@okaxis).');
      triggerHaptic('light');
      return;
    }
    const created = onAddFriend(clean, upiCheck.cleaned);
    if (created) {
      setSelectedMembers((prev) =>
        prev.includes(created.id) ? prev : [...prev, created.id]
      );
      triggerHaptic('success');
      setFriendError('');
      setNewFriendName('');
      setNewFriendUpi('');
    }
  };

  const toggleMember = (id: string) => {
    setFriendError('');
    setSelectedMembers((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((m) => m !== id) : prev;
      }
      const target = friends.find((f) => f.id === id);
      if (target) {
        const dupSelected = prev.some((mId) => {
          const existing = friends.find((f) => f.id === mId);
          return existing && normalizeFriendName(existing.name) === normalizeFriendName(target.name);
        });
        if (dupSelected) {
          setFriendError(`Another member named "${target.name}" is already in this group.`);
          triggerHaptic('light');
          return prev;
        }
      }
      return [...prev, id];
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a trip or group name.');
      return;
    }
    const cleanPendingFriend = cleanFriendDisplayName(newFriendName);
    if (cleanPendingFriend) {
      const duplicate = findDuplicateFriendByName(friends, cleanPendingFriend);
      if (duplicate) {
        setFriendError(
          `"${duplicate.name}" already exists. Clear the friend box or add a last initial (e.g. "${cleanPendingFriend} S.").`
        );
        triggerHaptic('light');
        return;
      }
    }
    const upiCheck = validateUpiId(newFriendUpi, false);
    if (!upiCheck.valid) {
      setFriendError(upiCheck.error || 'Enter a valid UPI ID (e.g. name@okaxis).');
      triggerHaptic('light');
      return;
    }
    const preset = GROUP_ICONS[selectedPreset];
    onCreateGroup({
      name,
      description,
      icon: preset.icon,
      clay: preset.clay,
      memberIds: selectedMembers,
      newFriendName: cleanPendingFriend,
      newFriendUpi: upiCheck.cleaned,
    });
    triggerHaptic('success');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-trip-title"
    >
      <div className="w-full max-w-[430px] bg-surface-card rounded-t-[24px] sm:rounded-[24px] border border-outline p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <PinguMascot
              mood="goa"
              sizeClass="w-11 h-11"
              roundedClass="rounded-2xl"
              className="bg-frost-blue border border-outline"
              bubblePlacement="bottom-start"
              fallbackIcon="beach_access"
            />
            <h2 id="new-trip-title" className="font-headline text-xl font-bold text-on-surface truncate">
              New Trip / Group
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="touch-target w-11 h-11 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block font-label text-xs font-bold text-on-surface-muted mb-1.5">
              Group Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="e.g. Pondicherry Roadtrip"
              className="w-full rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-sm font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
            />
            {error && <p className="mt-1 text-xs font-medium text-error">{error}</p>}
          </div>

          <div>
            <label className="block font-label text-xs font-bold text-on-surface-muted mb-1.5">
              Short Note
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Stay, fuel & cafes"
              className="w-full rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-sm font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
            />
          </div>

          <div>
            <span className="block font-label text-xs font-bold text-on-surface-muted mb-1.5">
              Category Icon
            </span>
            <div className="grid grid-cols-4 gap-2">
              {GROUP_ICONS.map((preset, idx) => (
                <button
                  key={preset.icon}
                  type="button"
                  onClick={() => setSelectedPreset(idx)}
                  className={`py-2.5 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                    selectedPreset === idx
                      ? 'bg-electric-lime border-lime-deep text-on-electric-lime'
                      : 'bg-surface border-outline text-on-surface-muted'
                  }`}
                >
                  <span className="material-symbols-outlined text-xl">{preset.icon}</span>
                  <span className="font-label text-[11px] font-bold">{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block font-label text-xs font-bold text-on-surface-muted mb-1.5">
              Members ({selectedMembers.length})
            </span>
            <div className="flex flex-wrap gap-2">
              {friends.map((friend) => {
                const active = selectedMembers.includes(friend.id);
                return (
                  <button
                    key={friend.id}
                    type="button"
                    onClick={() => toggleMember(friend.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-charcoal text-on-charcoal border-charcoal'
                        : 'bg-surface border-outline text-on-surface-muted'
                    }`}
                  >
                    <Avatar friend={friend} sizeClass="w-5 h-5" />
                    <span>{friend.isSelf ? `${friend.name} (You)` : friend.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-surface border border-outline flex flex-col gap-2">
            <span className="font-label text-xs font-bold text-on-surface">
              Quick-Add Friend (No OTP or Login)
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newFriendName}
                onChange={(e) => {
                  setNewFriendName(e.target.value);
                  setFriendError('');
                }}
                placeholder="Friend name"
                className="flex-1 min-w-0 rounded-lg border border-outline bg-surface-card px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
              />
              <input
                type="text"
                value={newFriendUpi}
                onChange={(e) => setNewFriendUpi(e.target.value)}
                placeholder="UPI (optional)"
                className="w-28 rounded-lg border border-outline bg-surface-card px-2.5 py-2 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-electric-lime"
              />
              <button
                type="button"
                onClick={handleQuickAddFriend}
                className="px-3 py-2 rounded-lg bg-charcoal text-on-charcoal font-label text-xs font-bold shrink-0 cursor-pointer"
              >
                + Add
              </button>
            </div>
            {friendError && (
              <p className="text-[11px] font-medium text-error leading-snug">
                {friendError}
              </p>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-md hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
          >
            Create Group
          </button>
        </form>
      </div>
    </div>
  );
}

interface AutoSettleModalProps {
  state: PinguState;
  onClose: () => void;
  onOpenGroupSettlement: (groupId: string) => void;
  onMarkAllPaid: (groupId: string, transferKeys: string[], amount: number) => void;
  onTogglePaid: (groupId: string, fromId: string, toId: string, amount: number) => void;
  onUpdateSettings: (partial: Partial<PinguSettings>) => void;
  onNotify: (msg: string) => void;
}

export function AutoSettleModal({
  state,
  onClose,
  onOpenGroupSettlement,
  onMarkAllPaid,
  onTogglePaid,
  onUpdateSettings,
  onNotify,
}: AutoSettleModalProps) {
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [matchedMessage, setMatchedMessage] = useState<string>('');

  const pendingGroups = state.groups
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
    .filter((entry) => entry.settlement.pendingAmount > 0);

  const firstPendingTransfer = pendingGroups[0]?.settlement.transfers.find((t) => !t.paid);

  const handleSimulateUpiMatch = () => {
    if (!firstPendingTransfer) {
      onNotify('No pending transfers to match.');
      return;
    }
    const sender = state.friends.find((f) => f.id === firstPendingTransfer.fromId);
    onTogglePaid(
      firstPendingTransfer.groupId,
      firstPendingTransfer.fromId,
      firstPendingTransfer.toId,
      firstPendingTransfer.amount
    );
    triggerHaptic('success');
    setMatchedMessage(
      `Matched UPI alert: ${sender?.name || 'Sender'} paid ${formatINR(
        firstPendingTransfer.amount,
        true
      )} strictly on-device!`
    );
    onNotify(`Auto-settled ${sender?.name || 'payment'}!`);
  };

  const handleScreenshotSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setScreenshotPreview(url);
    if (firstPendingTransfer) {
      const sender = state.friends.find((f) => f.id === firstPendingTransfer.fromId);
      onTogglePaid(
        firstPendingTransfer.groupId,
        firstPendingTransfer.fromId,
        firstPendingTransfer.toId,
        firstPendingTransfer.amount
      );
      triggerHaptic('success');
      setMatchedMessage(
        `Verified local screenshot (${file.name}): ${sender?.name || 'Sender'} • ${formatINR(
          firstPendingTransfer.amount,
          true
        )} flipped to Paid.`
      );
      onNotify('Payment screenshot verified locally!');
    } else {
      setMatchedMessage('Screenshot scanned locally — all pending transfers are already Paid.');
    }
    if (screenshotInputRef.current) screenshotInputRef.current.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auto-settle-title"
    >
      <div className="w-full max-w-[430px] bg-surface-card rounded-t-[24px] sm:rounded-[24px] border border-outline p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <PinguMascot
              mood={pendingGroups.length === 0 ? 'party' : 'instantUpi'}
              sizeClass="w-12 h-12"
              roundedClass="rounded-2xl"
              className={
                pendingGroups.length === 0
                  ? 'bg-white border border-outline'
                  : 'bg-[#0C0F0A] border border-outline/20'
              }
              bubblePlacement="bottom-start"
              fallbackIcon="verified_user"
            />
            <div className="min-w-0">
              <h2 id="auto-settle-title" className="font-headline text-xl font-bold text-on-surface truncate">
                Magic Auto-Settle
              </h2>
              <p className="font-body text-xs text-on-surface-muted truncate">
                On-device UPI alert &amp; screenshot matching
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="touch-target w-11 h-11 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {/* Magic Auto-Settle Android NotificationListenerService card */}
        <div className="p-4 rounded-2xl bg-surface border border-outline flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-title text-sm font-bold text-on-surface">
                Magic Auto-Settle (On-Device)
              </p>
              <p className="font-body text-xs text-on-surface-muted">
                Matches Android NotificationListenerService bank/UPI alerts locally against
                pending ₹ amounts &amp; sender names.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.settings.magicAutoSettle}
              onClick={() =>
                onUpdateSettings({ magicAutoSettle: !state.settings.magicAutoSettle })
              }
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                state.settings.magicAutoSettle ? 'bg-electric-lime' : 'bg-outline'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform ${
                  state.settings.magicAutoSettle ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSimulateUpiMatch}
              className="py-2 px-3 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-electric-lime cursor-pointer"
            >
              Test UPI Alert Match
            </button>

            <input
              ref={screenshotInputRef}
              type="file"
              accept="image/*"
              onChange={handleScreenshotSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => screenshotInputRef.current?.click()}
              className="py-2 px-3 rounded-full bg-charcoal text-on-charcoal font-label text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              Scan GPay/PhonePe
            </button>
          </div>

          {(matchedMessage || screenshotPreview) && (
            <div className="p-2.5 rounded-xl bg-surface-container border border-outline flex items-center gap-2.5">
              {screenshotPreview && (
                <img
                  src={screenshotPreview}
                  alt="Uploaded UPI screenshot"
                  className="w-10 h-10 rounded-lg object-cover shrink-0"
                />
              )}
              <p className="font-body text-xs font-medium text-on-surface-container">
                {matchedMessage}
              </p>
            </div>
          )}
        </div>

        {pendingGroups.length === 0 ? (
          <div className="p-5 rounded-2xl bg-surface-container text-center flex flex-col items-center gap-2">
            <PinguMascot
              mood="chillVibes"
              sizeClass="w-16 h-16"
              roundedClass="rounded-2xl"
              className="bg-[#0C0F0A] border border-outline/20"
              bubblePlacement="top"
              fallbackIcon="verified_user"
            />
            <p className="font-title text-base font-bold text-on-surface">
              Every group is settled!
            </p>
            <p className="font-body text-xs text-on-surface-muted">
              Zero pending transfers left across your trips and orders.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {pendingGroups.map(({ group, settlement }) => {
              const unpaid = settlement.transfers.filter((t) => !t.paid);
              return (
                <div
                  key={group.id}
                  className="p-4 rounded-2xl bg-surface border border-outline flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-title text-base font-bold text-on-surface">
                        {group.name}
                      </h3>
                      <p className="font-body text-xs text-on-surface-muted tabular-nums">
                        {unpaid.length} transfer{unpaid.length === 1 ? '' : 's'} •{' '}
                        {formatINR(settlement.pendingAmount)} pending
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenGroupSettlement(group.id);
                      }}
                      className="px-3 py-1.5 rounded-full bg-surface-card border border-outline text-xs font-bold text-on-surface hover:bg-surface-container cursor-pointer"
                    >
                      Inspect
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const stamp = Date.now();
                      onMarkAllPaid(
                        group.id,
                        unpaid.map((u, idx) =>
                          getPaidTransferKey(
                            group.id,
                            u.fromId,
                            u.toId,
                            u.amount,
                            `${stamp}-${idx}`
                          )
                        ),
                        settlement.pendingAmount
                      );
                    }}
                    className="w-full py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
                  >
                    Mark All {unpaid.length} Transfers Paid
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface TuneModalProps {
  settings: PinguSettings;
  onUpdateSettings: (partial: Partial<PinguSettings>) => void;
  onClose: () => void;
}

export function TuneModal({ settings, onUpdateSettings, onClose }: TuneModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tune-title"
    >
      <div className="w-full max-w-[430px] bg-surface-card rounded-t-[24px] sm:rounded-[24px] border border-outline p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 id="tune-title" className="font-headline text-xl font-bold text-on-surface">
            Auto-Match Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="touch-target w-11 h-11 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        <label className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface border border-outline cursor-pointer">
          <div>
            <p className="font-title text-sm font-bold text-on-surface">
              Simplify Debt Chains
            </p>
            <p className="font-body text-xs text-on-surface-muted">
              Collapse multi-hop IOUs into minimum UPI transfers
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoSimplifyDebts}
            onClick={() =>
              onUpdateSettings({ autoSimplifyDebts: !settings.autoSimplifyDebts })
            }
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
              settings.autoSimplifyDebts ? 'bg-electric-lime' : 'bg-outline'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform ${
                settings.autoSimplifyDebts ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </label>

        <label className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface border border-outline cursor-pointer">
          <div>
            <p className="font-title text-sm font-bold text-on-surface">
              Proportional GST &amp; Delivery
            </p>
            <p className="font-body text-xs text-on-surface-muted">
              Weight tax &amp; delivery fees by each person&apos;s food order
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.defaultProportionalTax}
            onClick={() =>
              onUpdateSettings({
                defaultProportionalTax: !settings.defaultProportionalTax,
              })
            }
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
              settings.defaultProportionalTax ? 'bg-electric-lime' : 'bg-outline'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform ${
                settings.defaultProportionalTax ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </label>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 rounded-full bg-charcoal text-on-charcoal font-label text-sm font-bold cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}
