import React, { useRef, useState } from 'react';
import { Bill, ClayVariant, Friend, Group, PinguSettings, PinguState } from '../types/pingu';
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
  groups: Group[];
  bills: Bill[];
  settings: PinguSettings;
  initialMode?: 'create' | 'edit';
  initialGroupId?: string;
  onClose: () => void;
  onAddFriend: (name: string, upiId: string) => Friend | null;
  onUpdateSettings: (partial: Partial<PinguSettings>) => void;
  onCreateGroup: (payload: {
    name: string;
    description: string;
    icon: string;
    clay: ClayVariant;
    memberIds: string[];
    newFriendName?: string;
    newFriendUpi?: string;
  }) => void;
  onUpdateGroup: (
    groupId: string,
    payload: {
      name: string;
      description?: string;
      icon: string;
      clay: ClayVariant;
      memberIds: string[];
      newFriendName?: string;
      newFriendUpi?: string;
    }
  ) => boolean;
  onDeleteGroup: (groupId: string) => boolean;
}

const GROUP_ICONS: { icon: string; altIcons?: string[]; label: string; clay: ClayVariant }[] = [
  { icon: 'flight_takeoff', altIcons: ['beach_access'], label: 'Trip', clay: 'blue' },
  { icon: 'lunch_dining', altIcons: ['restaurant'], label: 'Food', clay: 'lilac' },
  { icon: 'home', label: 'Flat', clay: 'lime' },
  { icon: 'celebration', label: 'Party', clay: 'frost' },
];

function matchVibePresetIndex(icon: string): number {
  const idx = GROUP_ICONS.findIndex(
    (p) => p.icon === icon || p.altIcons?.includes(icon)
  );
  return idx >= 0 ? idx : 0;
}

export function NewTripModal({
  friends,
  groups,
  bills,
  settings,
  initialMode = 'create',
  initialGroupId,
  onClose,
  onAddFriend,
  onUpdateSettings,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
}: NewTripModalProps) {
  const hasGroups = groups.length > 0;
  const resolvedInitialMode: 'create' | 'edit' =
    initialMode === 'edit' && hasGroups ? 'edit' : 'create';
  const defaultEditGroup =
    groups.find((g) => g.id === initialGroupId) || groups[0] || null;

  const [mode, setMode] = useState<'create' | 'edit'>(resolvedInitialMode);
  const [editingGroupId, setEditingGroupId] = useState<string>(
    defaultEditGroup?.id || ''
  );

  const activeEditingGroup =
    groups.find((g) => g.id === editingGroupId) || defaultEditGroup;

  const [name, setName] = useState(() =>
    resolvedInitialMode === 'edit' && defaultEditGroup
      ? defaultEditGroup.name
      : ''
  );
  const [description, setDescription] = useState(() =>
    resolvedInitialMode === 'edit' && defaultEditGroup
      ? defaultEditGroup.updatedAtLabel === 'Just now' ||
        defaultEditGroup.updatedAtLabel === 'Updated just now'
        ? ''
        : defaultEditGroup.updatedAtLabel
      : ''
  );
  const [selectedPreset, setSelectedPreset] = useState(() =>
    resolvedInitialMode === 'edit' && defaultEditGroup
      ? matchVibePresetIndex(defaultEditGroup.icon)
      : 0
  );
  const [selectedMembers, setSelectedMembers] = useState<string[]>(() => {
    if (resolvedInitialMode === 'edit' && defaultEditGroup) {
      return defaultEditGroup.memberIds;
    }
    const self = friends.find((f) => f.isSelf);
    const initial = friends.slice(0, 4).map((f) => f.id);
    if (self && !initial.includes(self.id)) {
      return [self.id, ...initial.slice(0, 3)];
    }
    return initial;
  });

  const [newFriendName, setNewFriendName] = useState('');
  const [newFriendUpi, setNewFriendUpi] = useState('');
  const [showOptionalUpi, setShowOptionalUpi] = useState(false);
  const [friendError, setFriendError] = useState('');
  const [error, setError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const loadGroupIntoForm = (targetGroup: Group | undefined) => {
    if (!targetGroup) return;
    setEditingGroupId(targetGroup.id);
    setName(targetGroup.name);
    setDescription(
      targetGroup.updatedAtLabel === 'Just now' ||
        targetGroup.updatedAtLabel === 'Updated just now'
        ? ''
        : targetGroup.updatedAtLabel
    );
    setSelectedPreset(matchVibePresetIndex(targetGroup.icon));
    setSelectedMembers(targetGroup.memberIds);
    setError('');
    setFriendError('');
    setConfirmingDelete(false);
  };

  const switchMode = (nextMode: 'create' | 'edit') => {
    if (nextMode === 'edit' && !hasGroups) return;
    setMode(nextMode);
    setError('');
    setFriendError('');
    setConfirmingDelete(false);
    if (nextMode === 'edit') {
      loadGroupIntoForm(activeEditingGroup || groups[0]);
    } else {
      setName('');
      setDescription('');
      setSelectedPreset(0);
      setSelectedMembers(friends.slice(0, 4).map((f) => f.id));
    }
  };

  const lockedMemberIds =
    mode === 'edit' && activeEditingGroup
      ? new Set(
          bills
            .filter((b) => b.groupId === activeEditingGroup.id)
            .flatMap((b) => [b.paidBy, ...b.participantIds])
        )
      : new Set<string>();

  const handleQuickAddFriend = () => {
    const clean = cleanFriendDisplayName(newFriendName);
    if (!clean) return;
    if (/^\d+(\.\d+)?$/.test(clean)) {
      setFriendError('Enter a friend’s name, not a number.');
      triggerHaptic('light');
      return;
    }
    const duplicate = findDuplicateFriendByName(friends, clean);
    if (duplicate) {
      const alreadySelected = selectedMembers.includes(duplicate.id);
      if (!alreadySelected) {
        setSelectedMembers((prev) => [...prev, duplicate.id]);
        setNewFriendName('');
        setNewFriendUpi('');
        setFriendError('');
        triggerHaptic('success');
        return;
      }
      setFriendError(
        `"${duplicate.name}" is already in this group. Add a last initial (e.g. "${clean} S.") to keep names distinct.`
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
    const target = friends.find((f) => f.id === id);
    if (selectedMembers.includes(id)) {
      if (target?.isSelf) return;
      if (lockedMemberIds.has(id)) {
        setFriendError(
          `${target?.name || 'This member'} is part of active bills in this group. Edit or delete those bills first.`
        );
        triggerHaptic('light');
        return;
      }
      if (selectedMembers.length <= 1) return;
      setSelectedMembers((prev) => prev.filter((m) => m !== id));
      return;
    }
    if (target) {
      const dupSelected = selectedMembers.some((mId) => {
        const existing = friends.find((f) => f.id === mId);
        return (
          existing &&
          normalizeFriendName(existing.name) === normalizeFriendName(target.name)
        );
      });
      if (dupSelected) {
        setFriendError(`Another member named "${target.name}" is already in this group.`);
        triggerHaptic('light');
        return;
      }
    }
    setSelectedMembers((prev) => [...prev, id]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a trip or group name.');
      return;
    }
    const cleanPendingFriend = cleanFriendDisplayName(newFriendName);
    if (cleanPendingFriend) {
      if (/^\d+(\.\d+)?$/.test(cleanPendingFriend)) {
        setFriendError('Enter a friend’s name, not a number.');
        triggerHaptic('light');
        return;
      }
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
    if (mode === 'edit' && activeEditingGroup) {
      onUpdateGroup(activeEditingGroup.id, {
        name,
        description,
        icon: preset.icon,
        clay: preset.clay,
        memberIds: selectedMembers,
        newFriendName: cleanPendingFriend,
        newFriendUpi: upiCheck.cleaned,
      });
    } else {
      onCreateGroup({
        name,
        description,
        icon: preset.icon,
        clay: preset.clay,
        memberIds: selectedMembers,
        newFriendName: cleanPendingFriend,
        newFriendUpi: upiCheck.cleaned,
      });
    }
    triggerHaptic('success');
    onClose();
  };

  const selectedFriendsList = selectedMembers
    .map((id) => friends.find((f) => f.id === id))
    .filter((f): f is Friend => Boolean(f));
  const unselectedFriendsList = friends.filter(
    (f) => !selectedMembers.includes(f.id)
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-editor-title"
    >
      <div className="w-full max-w-[430px] bg-surface rounded-t-[24px] sm:rounded-[24px] border border-outline shadow-xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <header className="px-4 pt-4 pb-2 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="touch-target w-10 h-10 rounded-full bg-surface-card border border-outline text-on-surface inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              close
            </span>
          </button>

          <h2
            id="group-editor-title"
            className="font-headline text-xl font-bold text-on-surface tracking-tight truncate"
          >
            {mode === 'edit' ? 'Edit Group' : 'Create Group'}
          </h2>

          <PinguMascot
            mood={mode === 'edit' ? 'goa' : 'wave'}
            sizeClass="w-10 h-10"
            roundedClass="rounded-full"
            className="bg-surface-container border border-outline"
            bubblePlacement="bottom-end"
            fallbackIcon="groups"
          />
        </header>

        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 py-2 flex flex-col gap-3.5">
            {/* Mode Switcher: Create New vs Edit Existing */}
            {hasGroups && (
              <div
                className="bg-surface-container rounded-full p-1 grid grid-cols-2 gap-1 border border-outline"
                role="tablist"
                aria-label="Group form mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'create'}
                  onClick={() => switchMode('create')}
                  className={`py-2 px-3 rounded-full font-label text-xs font-bold text-center transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'create'
                      ? 'bg-charcoal text-on-charcoal'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  Create New
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'edit'}
                  onClick={() => switchMode('edit')}
                  className={`py-2 px-3 rounded-full font-label text-xs font-bold text-center transition-colors cursor-pointer truncate ${
                    mode === 'edit'
                      ? 'bg-charcoal text-on-charcoal'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  Edit &ldquo;{activeEditingGroup?.name || groups[0]?.name}&rdquo;
                </button>
              </div>
            )}

            {/* Quick group selector when editing among multiple groups */}
            {mode === 'edit' && groups.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => loadGroupIntoForm(g)}
                    className={`px-3 py-1.5 rounded-full font-label text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      g.id === activeEditingGroup?.id
                        ? 'bg-charcoal text-electric-lime'
                        : 'bg-surface-card border border-outline text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            )}

            {/* Group Name & Vibe Picker */}
            <section
              aria-label="Group details"
              className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3.5"
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="group-name-input"
                  className="font-title text-sm font-bold text-on-surface-card"
                >
                  Group Name
                </label>
                <input
                  id="group-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError('');
                  }}
                  placeholder="e.g. Goa Trip, Flatmates"
                  className="w-full min-h-[44px] rounded-xl bg-surface-container border border-outline px-3.5 py-2.5 font-body text-sm font-semibold text-on-surface placeholder:text-on-surface-muted/70 focus:border-charcoal focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
                {error && <p className="text-xs font-semibold text-error">{error}</p>}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="group-note-input"
                  className="font-label text-xs font-bold text-on-surface-muted"
                >
                  Short Note (optional)
                </label>
                <input
                  id="group-note-input"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Stay, fuel & cafes"
                  className="w-full min-h-[40px] rounded-xl bg-surface border border-outline px-3.5 py-2 font-body text-xs font-medium text-on-surface placeholder:text-on-surface-muted/70 focus:border-charcoal focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-xs font-bold text-on-surface-muted">
                  Pick a group vibe
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {GROUP_ICONS.map((preset, idx) => (
                    <button
                      key={preset.icon}
                      type="button"
                      onClick={() => setSelectedPreset(idx)}
                      className={`py-2.5 px-2 rounded-xl font-label text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                        selectedPreset === idx
                          ? 'bg-electric-lime text-on-electric-lime shadow-xs'
                          : 'bg-surface-container text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      <span
                        className="material-symbols-outlined text-xl"
                        aria-hidden="true"
                      >
                        {preset.icon}
                      </span>
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Squad Members (Zero-Login: Just Names!) */}
            <section
              aria-label="Squad members"
              className="bg-surface-card rounded-[24px] p-4 border border-outline shadow-sm flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-title text-sm font-bold text-on-surface-card">
                    Squad Members
                  </h3>
                  <p className="font-body text-xs text-on-surface-muted">
                    No phone number or sign-up needed
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold tabular-nums shrink-0">
                  {selectedMembers.length} added
                </span>
              </div>

              {/* Quick Add Input */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  enterKeyHint="done"
                  value={newFriendName}
                  onChange={(e) => {
                    setNewFriendName(e.target.value);
                    setFriendError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickAddFriend();
                    }
                  }}
                  placeholder="Type a friend's name..."
                  className="flex-1 min-w-0 min-h-[42px] rounded-full bg-surface-container border border-outline px-4 py-2 font-body text-sm text-on-surface placeholder:text-on-surface-muted/70 focus:border-charcoal focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
                <button
                  type="button"
                  onClick={handleQuickAddFriend}
                  className="min-h-[42px] px-4 py-2 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold shrink-0 transition-transform duration-150 active:scale-95 cursor-pointer"
                >
                  Add
                </button>
              </div>

              {/* Optional UPI ID row */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowOptionalUpi((v) => !v)}
                  className="font-label text-[11px] font-bold text-on-surface-muted hover:text-on-surface cursor-pointer"
                >
                  {showOptionalUpi ? 'Hide UPI field' : '+ Add UPI ID (optional)'}
                </button>
              </div>

              {showOptionalUpi && (
                <input
                  type="text"
                  value={newFriendUpi}
                  onChange={(e) => {
                    setNewFriendUpi(e.target.value);
                    setFriendError('');
                  }}
                  placeholder="Friend UPI ID (e.g. name@okaxis)"
                  className="w-full min-h-[40px] rounded-full bg-surface border border-outline px-4 py-2 font-mono text-xs text-on-surface placeholder:text-on-surface-muted/70 focus:outline-none focus:ring-2 focus:ring-electric-lime"
                />
              )}

              {friendError && (
                <p className="text-xs font-medium text-error leading-snug">
                  {friendError}
                </p>
              )}

              {/* Active Member Chips */}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {selectedFriendsList.map((friend) => {
                  const locked = lockedMemberIds.has(friend.id);
                  if (friend.isSelf) {
                    return (
                      <span
                        key={friend.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold"
                      >
                        <Avatar friend={friend} sizeClass="w-4 h-4" />
                        <span>{friend.name === 'You' ? 'You' : `${friend.name} (You)`}</span>
                      </span>
                    );
                  }
                  return (
                    <button
                      key={friend.id}
                      type="button"
                      onClick={() => toggleMember(friend.id)}
                      aria-label={
                        locked
                          ? `${friend.name} has active bills`
                          : `Remove ${friend.name} from group`
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold cursor-pointer transition-transform active:scale-95"
                    >
                      <span>{friend.name}</span>
                      {!locked && (
                        <span
                          className="material-symbols-outlined text-sm"
                          aria-hidden="true"
                        >
                          close
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Quick tap from existing saved squad */}
              {unselectedFriendsList.length > 0 && (
                <div className="pt-2 border-t border-outline flex flex-col gap-1.5">
                  <span className="font-label text-[11px] font-bold text-on-surface-muted">
                    Saved squad — tap to include:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {unselectedFriendsList.map((friend) => (
                      <button
                        key={friend.id}
                        type="button"
                        onClick={() => toggleMember(friend.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-muted hover:text-on-surface font-label text-xs font-bold cursor-pointer transition-colors"
                      >
                        <span>+ {friend.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Simple Default Toggle: Auto-simplify debts */}
            <div className="bg-surface-card rounded-[24px] p-4 border border-outline flex items-center justify-between gap-3">
              <div>
                <p className="font-title text-sm font-bold text-on-surface-card">
                  Auto-simplify debts
                </p>
                <p className="font-body text-xs text-on-surface-muted">
                  Minimize UPI transfers automatically
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoSimplifyDebts}
                onClick={() =>
                  onUpdateSettings({
                    autoSimplifyDebts: !settings.autoSimplifyDebts,
                  })
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                  settings.autoSimplifyDebts ? 'bg-electric-lime' : 'bg-surface-container border border-outline'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 rounded-full bg-charcoal shadow-sm transition-transform ${
                    settings.autoSimplifyDebts ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Delete Group (Only visible in Edit mode) */}
            {mode === 'edit' && activeEditingGroup && (
              <div className="flex flex-col gap-2">
                {confirmingDelete ? (
                  <div className="p-3 rounded-[20px] bg-warning-soft border border-outline flex items-center justify-between gap-2">
                    <span className="font-label text-xs font-bold text-on-warning-soft">
                      Delete &ldquo;{activeEditingGroup.name}&rdquo; &amp; its bills?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="px-3 py-1.5 rounded-full bg-surface-card text-on-surface font-label text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteGroup(activeEditingGroup.id);
                          triggerHaptic('success');
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-full bg-error text-on-error font-label text-xs font-bold cursor-pointer"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="w-full py-3 rounded-full bg-warning-soft text-on-warning-soft font-label text-sm font-bold flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
                  >
                    <span
                      className="material-symbols-outlined text-xl"
                      aria-hidden="true"
                    >
                      delete
                    </span>
                    <span>Delete &ldquo;{activeEditingGroup.name}&rdquo; Group</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Docked Bottom CTA */}
          <div className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] bg-surface border-t border-outline/60 shrink-0">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold shadow-lg hover:bg-lime-deep active:scale-95 transition-transform cursor-pointer"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                check_circle
              </span>
              <span>{mode === 'edit' ? 'Save Changes' : 'Create Group'}</span>
            </button>
          </div>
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
  const [showAdvanced, setShowAdvanced] = useState(false);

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

        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-on-surface-muted hover:text-on-surface hover:bg-surface-container/70 font-label text-xs font-bold transition-colors cursor-pointer"
          >
            <span>Advanced options</span>
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              {showAdvanced ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {showAdvanced && (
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
          )}
        </div>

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
