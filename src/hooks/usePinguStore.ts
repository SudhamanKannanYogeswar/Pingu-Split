import { useCallback, useEffect, useRef, useState } from 'react';
import { DEMO_STATE, INITIAL_STATE } from '../data/seedData';
import {
  deleteSignedInFirebaseAccount,
  ensureAnonymousAuth,
  getFirebaseAuth,
  subscribeAuthUser,
} from '../services/firebaseAuth';
import {
  deleteAllOrganizerCloudTrips,
  fetchOrganizerTrips,
  fetchTripDocument,
  fetchTripDocumentWithStatus,
  FetchTripResult,
  GuestWriteResult,
  submitGuestExpense,
  submitGuestFlagPaid,
  subscribeToTripDocument,
  syncTripDocument,
} from '../services/firestoreSync';
import {
  ActivityEntry,
  AuthUserSummary,
  Bill,
  ClayVariant,
  FirestoreTripDoc,
  Friend,
  Group,
  PinguSettings,
  PinguState,
  ShareCardTheme,
} from '../types/pingu';
import {
  cleanFriendDisplayName,
  computeGroupSettlement,
  extractTripIdFromInput,
  findDuplicateFriendByName,
  getBillTotal,
  getPaidTransferKey,
  getTransferKey,
  normalizeFriendName,
} from '../utils/splitMath';

const STORAGE_KEY = 'pingusplit_state_v2';
const STALE_LIVE_SYNC_MS = 30 * 24 * 60 * 60 * 1000;
const SETTLED_LIVE_SYNC_MS = 7 * 24 * 60 * 60 * 1000;

function getLastGroupActivityAt(group: Group, bills: Bill[]): number {
  let latest = group.updatedAt || 0;
  for (const bill of bills) {
    if (bill.groupId === group.id && (bill.createdAt || 0) > latest) {
      latest = bill.createdAt || 0;
    }
  }
  return latest;
}

function generateSafeSuffix(length = 12): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  }
  return Array.from({ length }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

function loadState(): PinguState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<PinguState>;
    if (!parsed || !Array.isArray(parsed.groups) || !Array.isArray(parsed.bills)) {
      return INITIAL_STATE;
    }
    return {
      friends: parsed.friends?.length ? parsed.friends : INITIAL_STATE.friends,
      groups: parsed.groups,
      bills: parsed.bills,
      paidTransferKeys: Array.isArray(parsed.paidTransferKeys)
        ? parsed.paidTransferKeys
        : [],
      guestFlaggedTransferKeys: Array.isArray(parsed.guestFlaggedTransferKeys)
        ? parsed.guestFlaggedTransferKeys
        : [],
      liveSyncGroupIds: Array.isArray(parsed.liveSyncGroupIds)
        ? parsed.liveSyncGroupIds
        : [],
      unlockedCardThemes: Array.isArray(parsed.unlockedCardThemes)
        ? parsed.unlockedCardThemes
        : ['dark'],
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      settings: {
        ...INITIAL_STATE.settings,
        ...(parsed.settings || {}),
        customSubdomain:
          !parsed.settings?.customSubdomain ||
          parsed.settings.customSubdomain === 'split.yourdomain.com'
            ? 'pingusplit.untoldopinion.com'
            : parsed.settings.customSubdomain,
      },
    };
  } catch {
    return INITIAL_STATE;
  }
}

function mergeTripDocsIntoState(
  prev: PinguState,
  remoteDocs: FirestoreTripDoc[],
  currentAuthUid: string | null = null
): PinguState {
  if (remoteDocs.length === 0) return prev;
  const activeUid = currentAuthUid ?? getFirebaseAuth()?.currentUser?.uid ?? null;

  let nextFriends = [...prev.friends];
  let nextGroups = [...prev.groups];
  let nextBills = [...prev.bills];
  let nextPaid = [...prev.paidTransferKeys];
  let nextFlagged = [...prev.guestFlaggedTransferKeys];
  let nextLiveIds = [...prev.liveSyncGroupIds];
  let changed = false;

  const existingFriendIds = new Set(nextFriends.map((f) => f.id));
  const existingBillIds = new Set(nextBills.map((b) => b.id));

  for (const remoteDoc of remoteDocs) {
    for (const rf of remoteDoc.friends || []) {
      if (!rf?.id) continue;
      if (!existingFriendIds.has(rf.id)) {
        existingFriendIds.add(rf.id);
        nextFriends.push({
          id: rf.id,
          name: rf.name,
          upiId: rf.upiId || '',
        });
        changed = true;
      }
    }

    const newBills = (remoteDoc.expenses || []).filter(
      (exp) => exp && exp.id && !existingBillIds.has(exp.id)
    );
    if (newBills.length > 0) {
      newBills.forEach((b) => existingBillIds.add(b.id));
      nextBills = [...newBills, ...nextBills];
      changed = true;
    }

    let addedFlagForGroup = false;
    for (const paidKey of remoteDoc.paidTransferKeys || []) {
      if (!nextPaid.includes(paidKey)) {
        nextPaid.push(paidKey);
        changed = true;
      }
    }

    for (const flagKey of remoteDoc.guestFlaggedTransferKeys || []) {
      const baseKey = flagKey.split('#')[0];
      if (
        !nextPaid.includes(flagKey) &&
        !nextPaid.includes(baseKey) &&
        !nextFlagged.includes(flagKey)
      ) {
        nextFlagged.push(flagKey);
        addedFlagForGroup = true;
        changed = true;
      }
    }

    const groupIdx = nextGroups.findIndex((g) => g.id === remoteDoc.tripId);
    const isOrganizerOwned =
      (activeUid && remoteDoc.organizerUid === activeUid) ||
      nextLiveIds.includes(remoteDoc.tripId);

    if (groupIdx === -1) {
      nextGroups = [
        {
          id: remoteDoc.tripId,
          name: remoteDoc.name,
          subtitle: `${(remoteDoc.friends || []).length} members • Synced from cloud`,
          icon: remoteDoc.icon || 'beach_access',
          clay: 'blue',
          memberIds: (remoteDoc.friends || []).map((f) => f.id),
          updatedAtLabel: 'Live',
          updatedAt: remoteDoc.updatedAt || Date.now(),
          organizerUid: remoteDoc.organizerUid,
        },
        ...nextGroups,
      ];
      changed = true;
    } else {
      const existingGroup = nextGroups[groupIdx];
      let nextGroup = existingGroup;
      let groupChanged = false;

      if (remoteDoc.organizerUid && !existingGroup.organizerUid) {
        nextGroup = { ...nextGroup, organizerUid: remoteDoc.organizerUid };
        groupChanged = true;
      }

      if (!isOrganizerOwned && (remoteDoc.updatedAt || 0) > (existingGroup.updatedAt || 0)) {
        const remoteMemberIds = Array.from(
          new Set((remoteDoc.friends || []).map((f) => f.id).filter(Boolean))
        );
        const mergedMemberIds =
          remoteMemberIds.length > 0 ? remoteMemberIds : existingGroup.memberIds;
        nextGroup = {
          ...nextGroup,
          name: remoteDoc.name || existingGroup.name,
          icon: remoteDoc.icon || existingGroup.icon,
          memberIds: mergedMemberIds,
          subtitle: `${mergedMemberIds.length} member${mergedMemberIds.length === 1 ? '' : 's'} • Synced live`,
          updatedAtLabel: 'Live',
          updatedAt: remoteDoc.updatedAt || existingGroup.updatedAt,
        };
        groupChanged = true;
      } else if (newBills.length > 0 || addedFlagForGroup) {
        nextGroup = {
          ...nextGroup,
          updatedAtLabel: 'Updated live',
          updatedAt: Math.max(existingGroup.updatedAt || 0, remoteDoc.updatedAt || Date.now()),
        };
        groupChanged = true;
      }

      if (groupChanged) {
        nextGroups[groupIdx] = nextGroup;
        changed = true;
      }
    }

    if (
      activeUid &&
      remoteDoc.organizerUid === activeUid &&
      !nextLiveIds.includes(remoteDoc.tripId)
    ) {
      nextLiveIds.push(remoteDoc.tripId);
      changed = true;
    }
  }

  const cleanedFlagged = nextFlagged.filter((k) => {
    const base = k.split('#')[0];
    return !nextPaid.includes(k) && !nextPaid.includes(base);
  });
  if (cleanedFlagged.length !== nextFlagged.length) {
    nextFlagged = cleanedFlagged;
    changed = true;
  }

  if (!changed) return prev;

  return {
    ...prev,
    friends: nextFriends,
    groups: nextGroups,
    bills: nextBills,
    paidTransferKeys: nextPaid,
    guestFlaggedTransferKeys: nextFlagged,
    liveSyncGroupIds: nextLiveIds,
  };
}

function getGroupSyncSignature(group: Group, state: PinguState): string {
  const bills = state.bills
    .filter((b) => b.groupId === group.id)
    .map((b) => ({
      id: b.id,
      createdAt: b.createdAt,
      title: b.title,
      paidBy: b.paidBy,
      subtotal: b.subtotal,
      taxAndFee: b.taxAndFee,
      splitMode: b.splitMode,
      proportionalTax: b.proportionalTax,
      items: b.items,
      exactAmounts: b.exactAmounts,
      percentShares: b.percentShares,
      participantIds: b.participantIds,
    }));
  const paid = state.paidTransferKeys.filter((k) => k.startsWith(`${group.id}:`));
  const flagged = state.guestFlaggedTransferKeys.filter((k) =>
    k.startsWith(`${group.id}:`)
  );
  const memberUpiKey = state.friends
    .filter((f) => group.memberIds.includes(f.id))
    .map((f) => `${f.id}:${f.name}:${f.upiId}`)
    .join(',');
  return JSON.stringify({
    name: group.name,
    icon: group.icon,
    memberUpiKey,
    bills,
    paid,
    flagged,
  });
}

export interface LiveSyncStatus {
  status: 'idle' | 'syncing' | 'synced' | 'error';
  message?: string;
  syncedAt?: number;
  ownerMismatch?: boolean;
}

export function usePinguStore(options?: {
  onLiveChange?: (message: string, groupId: string) => void;
  activeTripId?: string;
  forceListenActiveTrip?: boolean;
}) {
  const [state, setState] = useState<PinguState>(() => loadState());
  const [liveSyncStatus, setLiveSyncStatus] = useState<Record<string, LiveSyncStatus>>({});
  const [syncRetryTick, setSyncRetryTick] = useState(0);
  const prunedOnBootRef = useRef(false);
  const [authUser, setAuthUser] = useState<AuthUserSummary>({
    ready: false,
    uid: null,
    isAnonymous: false,
    isGoogleLinked: false,
    displayName: null,
    email: null,
    photoURL: null,
  });

  const lastSyncedSigRef = useRef<Map<string, string>>(new Map());
  const restoredGoogleUidRef = useRef<string | null>(null);
  const pulledLiveOnBootRef = useRef(false);
  const liveSyncIdsRef = useRef<string[]>(state.liveSyncGroupIds);
  const joinedIdsRef = useRef<string[]>(state.joinedGroupIds || []);
  const groupsRef = useRef<Group[]>(state.groups);
  const friendsRef = useRef<Friend[]>(state.friends);
  const stateRef = useRef<PinguState>(state);
  const onLiveChangeRef = useRef(options?.onLiveChange);

  useEffect(() => {
    onLiveChangeRef.current = options?.onLiveChange;
  }, [options?.onLiveChange]);

  useEffect(() => {
    liveSyncIdsRef.current = state.liveSyncGroupIds;
    joinedIdsRef.current = state.joinedGroupIds || [];
    groupsRef.current = state.groups;
    friendsRef.current = state.friends;
    stateRef.current = state;
  }, [state]);

  // Auto-pause live sync once on startup for trips inactive 30+ days or settled for 7+ days (data stays on device).
  useEffect(() => {
    if (prunedOnBootRef.current) return;
    prunedOnBootRef.current = true;
    const now = Date.now();
    setState((prev) => {
      if (prev.liveSyncGroupIds.length === 0) return prev;
      const toPause: string[] = [];
      for (const groupId of prev.liveSyncGroupIds) {
        const group = prev.groups.find((g) => g.id === groupId);
        if (!group) {
          toPause.push(groupId);
          continue;
        }
        const lastActive = getLastGroupActivityAt(group, prev.bills);
        if (lastActive === 0) continue;
        const idleMs = now - lastActive;
        const groupBills = prev.bills.filter((b) => b.groupId === groupId);
        const settlement = computeGroupSettlement(
          group,
          prev.bills,
          prev.friends,
          prev.paidTransferKeys,
          prev.guestFlaggedTransferKeys
        );
        const isStale = idleMs > STALE_LIVE_SYNC_MS;
        const isLongSettled =
          groupBills.length > 0 && settlement.isSettled && idleMs > SETTLED_LIVE_SYNC_MS;
        if (isStale || isLongSettled) {
          toPause.push(groupId);
        }
      }
      if (toPause.length === 0) return prev;
      const pauseSet = new Set(toPause);
      return {
        ...prev,
        liveSyncGroupIds: prev.liveSyncGroupIds.filter((id) => !pauseSet.has(id)),
      };
    });
  }, []);

  // Free-tier optimization: attach a single real-time listener ONLY for the currently open trip.
  const activeTripId = options?.activeTripId || '';
  const shouldListenActiveTrip =
    Boolean(activeTripId) &&
    (Boolean(options?.forceListenActiveTrip) ||
      state.liveSyncGroupIds.includes(activeTripId) ||
      (state.joinedGroupIds || []).includes(activeTripId));
  const watchedTripId = shouldListenActiveTrip ? activeTripId : '';

  // Merge a remote snapshot into state and emit an alert toast if new guest items arrived.
  const ingestRemoteTripSnapshot = useCallback(
    (remoteDoc: FirestoreTripDoc, notifyChanges: boolean) => {
      const currentUid = getFirebaseAuth()?.currentUser?.uid ?? null;
      let alertMsg: string | null = null;
      setState((prev) => {
        const prevBillIds = new Set(prev.bills.map((b) => b.id));
        const prevFlagged = new Set(prev.guestFlaggedTransferKeys);
        const merged = mergeTripDocsIntoState(prev, [remoteDoc], currentUid);
        if (merged === prev) return prev;
        const mergedGroup = merged.groups.find((g) => g.id === remoteDoc.tripId);
        if (mergedGroup) {
          lastSyncedSigRef.current.set(
            remoteDoc.tripId,
            getGroupSyncSignature(mergedGroup, merged)
          );
        }
        if (notifyChanges) {
          const addedBills = (remoteDoc.expenses || []).filter(
            (exp) => exp && exp.id && !prevBillIds.has(exp.id)
          );
          const addedFlags = (remoteDoc.guestFlaggedTransferKeys || []).filter((k) => {
            const base = k.split('#')[0];
            return (
              !prevFlagged.has(k) &&
              !prev.paidTransferKeys.includes(k) &&
              !prev.paidTransferKeys.includes(base)
            );
          });
          const now = Date.now();
          const newActivities: ActivityEntry[] = [];
          if (addedBills.length > 0) {
            const latest = addedBills[0];
            alertMsg = `${remoteDoc.name}: ${latest.title} added`;
            newActivities.push({
              id: `act-live-${now}-${generateSafeSuffix(4)}`,
              type: 'bill_added',
              groupId: remoteDoc.tripId,
              title: `New bill in ${remoteDoc.name}`,
              detail: latest.title,
              amount: getBillTotal(latest),
              timestamp: now,
            });
          } else if (addedFlags.length > 0) {
            alertMsg = `${remoteDoc.name}: someone tapped "I Paid"`;
            newActivities.push({
              id: `act-flag-${now}-${generateSafeSuffix(4)}`,
              type: 'guest_flagged',
              groupId: remoteDoc.tripId,
              title: `Payment flagged in ${remoteDoc.name}`,
              detail: 'Tap to review & mark Paid',
              timestamp: now,
            });
          }
          if (newActivities.length > 0) {
            return {
              ...merged,
              activities: [...newActivities, ...merged.activities].slice(0, 120),
            };
          }
        }
        return merged;
      });
      if (alertMsg) {
        onLiveChangeRef.current?.(alertMsg, remoteDoc.tripId);
      }
    },
    []
  );

  // Quota-safe one-time pull for active live/joined trips (on boot, app resume, and reconnect).
  const refreshAllLiveTrips = useCallback(async () => {
    const ids = Array.from(
      new Set([...liveSyncIdsRef.current, ...joinedIdsRef.current])
    )
      .filter((id) => Boolean(id) && id !== watchedTripId)
      .slice(0, 10);
    if (ids.length === 0) return 0;

    let updated = 0;
    await Promise.all(
      ids.map(async (tripId) => {
        try {
          const remoteDoc = await fetchTripDocument(tripId);
          if (remoteDoc) {
            updated += 1;
            ingestRemoteTripSnapshot(remoteDoc, true);
          }
        } catch {
          // Ignore offline errors per trip
        }
      })
    );
    return updated;
  }, [watchedTripId, ingestRemoteTripSnapshot]);

  useEffect(() => {
    if (!watchedTripId) return;
    let isFirst = true;
    const unsub = subscribeToTripDocument(watchedTripId, (remoteDoc) => {
      const firstSnapshot = isFirst;
      isFirst = false;
      ingestRemoteTripSnapshot(remoteDoc, !firstSnapshot);
    });
    return () => {
      unsub();
    };
  }, [watchedTripId, ingestRemoteTripSnapshot]);

  // Event-driven auto-retry & pull when the device reconnects or returns to the app (zero polling).
  useEffect(() => {
    if (!pulledLiveOnBootRef.current) {
      pulledLiveOnBootRef.current = true;
      void refreshAllLiveTrips();
    }
    const bumpRetry = () => {
      setSyncRetryTick((t) => t + 1);
      void refreshAllLiveTrips();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        bumpRetry();
      }
    };
    window.addEventListener('online', bumpRetry);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', bumpRetry);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [refreshAllLiveTrips]);

  useEffect(() => {
    const unsubscribe = subscribeAuthUser((summary) => {
      setAuthUser(summary);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  const restoreOrganizerTrips = useCallback(async (uid: string) => {
    try {
      const docs = await fetchOrganizerTrips(uid);
      if (docs.length > 0) {
        setState((prev) => mergeTripDocsIntoState(prev, docs, uid));
      }
      return docs.length;
    } catch {
      return 0;
    }
  }, []);

  // Auto-populate profile display name from Google account when still default ("You"/blank)
  // and restore backed-up cloud trips when a user signs in with Google on a device.
  useEffect(() => {
    if (authUser.ready && authUser.isGoogleLinked && authUser.displayName) {
      const cleanGoogleName = cleanFriendDisplayName(authUser.displayName);
      if (cleanGoogleName) {
        setState((prev) => {
          const currentName = (prev.settings.userName || '').trim();
          if (currentName && currentName.toLowerCase() !== 'you') {
            return prev;
          }
          const selfFriend = prev.friends.find((f) => f.isSelf);
          if (findDuplicateFriendByName(prev.friends, cleanGoogleName, selfFriend?.id)) {
            return prev;
          }
          return {
            ...prev,
            settings: {
              ...prev.settings,
              userName: cleanGoogleName,
            },
            friends: prev.friends.map((f) =>
              f.isSelf ? { ...f, name: cleanGoogleName } : f
            ),
          };
        });
      }
    }

    if (
      authUser.ready &&
      authUser.uid &&
      authUser.isGoogleLinked &&
      restoredGoogleUidRef.current !== authUser.uid
    ) {
      restoredGoogleUidRef.current = authUser.uid;
      void restoreOrganizerTrips(authUser.uid);
    } else if (authUser.ready && !authUser.uid) {
      restoredGoogleUidRef.current = null;
    }
  }, [
    authUser.ready,
    authUser.uid,
    authUser.isGoogleLinked,
    authUser.displayName,
    restoreOrganizerTrips,
  ]);

  // Keep any live-shared organizer groups auto-synced in the background (debounced for free-tier quota safety).
  useEffect(() => {
    if (!authUser.ready) return;

    const timers: number[] = [];

    state.liveSyncGroupIds.forEach((groupId) => {
      const group = state.groups.find((g) => g.id === groupId);
      if (!group) return;

      const sig = getGroupSyncSignature(group, state);
      if (lastSyncedSigRef.current.get(groupId) === sig) return;

      const isFirstPublish = !lastSyncedSigRef.current.has(groupId);
      // First publish merges remote guest updates first so cold-boot never wipes friend changes.
      const delayMs = isFirstPublish ? 400 : 1500;
      const timerId = window.setTimeout(() => {
        if (lastSyncedSigRef.current.get(groupId) === sig) return;
        lastSyncedSigRef.current.set(groupId, sig);

        setLiveSyncStatus((prev) => ({
          ...prev,
          [groupId]: { status: 'syncing', message: 'Publishing live link online...' },
        }));

        const latestState = stateRef.current;
        const latestGroup =
          latestState.groups.find((g) => g.id === groupId) || group;

        void syncTripDocument(latestGroup, latestState, {
          mergeRemoteFirst: isFirstPublish,
        })
          .then((res) => {
            if (res.mode === 'firestore') {
              if (res.mergedRemoteDoc) {
                ingestRemoteTripSnapshot(res.mergedRemoteDoc, true);
              }
              setLiveSyncStatus((prev) => ({
                ...prev,
                [groupId]: {
                  status: 'synced',
                  message: 'Live online — friends can view & mark paid',
                  syncedAt: res.syncedAt,
                },
              }));
              if (
                res.organizerUid &&
                (!latestGroup.organizerUid || latestGroup.organizerUid === 'local-device')
              ) {
                setState((prev) => ({
                  ...prev,
                  groups: prev.groups.map((g) =>
                    g.id === groupId && (!g.organizerUid || g.organizerUid === 'local-device')
                      ? { ...g, organizerUid: res.organizerUid }
                      : g
                  ),
                }));
              }
            } else {
              // Clear signature so reconnect/focus/retry re-attempts publishing.
              lastSyncedSigRef.current.delete(groupId);
              setLiveSyncStatus((prev) => ({
                ...prev,
                [groupId]: {
                  status: 'error',
                  ownerMismatch: res.ownerMismatch,
                  message: res.reason || 'Saved locally only — tap Retry to publish online.',
                },
              }));
            }
          })
          .catch(() => {
            lastSyncedSigRef.current.delete(groupId);
            setLiveSyncStatus((prev) => ({
              ...prev,
              [groupId]: {
                status: 'error',
                message: 'Could not reach cloud right now. Check internet and tap Retry.',
              },
            }));
          });
      }, delayMs);

      timers.push(timerId);
    });

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [
    authUser.ready,
    authUser.uid,
    syncRetryTick,
    ingestRemoteTripSnapshot,
    state.liveSyncGroupIds,
    state.groups,
    state.bills,
    state.paidTransferKeys,
    state.guestFlaggedTransferKeys,
    state.friends,
  ]);

  const addBill = useCallback((billInput: Omit<Bill, 'id' | 'createdAt'>) => {
    const now = Date.now();
    const targetGroupId = billInput.groupId?.trim() || `group-${generateSafeSuffix(14)}`;
    const newBill: Bill = {
      ...billInput,
      groupId: targetGroupId,
      id: `bill-${now}`,
      createdAt: now,
    };
    const total = getBillTotal(newBill);

    setState((prev) => {
      const hasExistingGroup = prev.groups.some((g) => g.id === targetGroupId);
      const mergedMembers = Array.from(
        new Set([...newBill.participantIds, newBill.paidBy].filter(Boolean))
      );

      const updatedGroups: Group[] = hasExistingGroup
        ? prev.groups.map((g) => {
            if (g.id !== targetGroupId) return g;
            const nextMembers = Array.from(
              new Set([...g.memberIds, ...mergedMembers])
            );
            return {
              ...g,
              memberIds: nextMembers,
              subtitle: `${nextMembers.length} member${nextMembers.length === 1 ? '' : 's'} • ${newBill.merchant}`,
              updatedAtLabel: 'Just now',
              updatedAt: now,
            };
          })
        : [
            {
              id: targetGroupId,
              name: newBill.title || newBill.merchant || 'Quick Split',
              subtitle: `${mergedMembers.length} member${mergedMembers.length === 1 ? '' : 's'} • ${newBill.merchant}`,
              icon: newBill.entryMode === 'ocr' ? 'receipt_long' : 'payments',
              clay: 'blue',
              memberIds: mergedMembers,
              updatedAtLabel: 'Just now',
              updatedAt: now,
            },
            ...prev.groups,
          ];

      const activity: ActivityEntry = {
        id: `act-${now}`,
        type: newBill.addedByGuest ? 'guest_flagged' : 'bill_added',
        groupId: targetGroupId,
        title: newBill.addedByGuest
          ? `Guest logged ${newBill.title}`
          : `Added ${newBill.title}`,
        detail:
          newBill.entryMode === 'ocr'
            ? `Scanned ${newBill.merchant} • ${newBill.splitMode} split`
            : `${newBill.merchant} • ${newBill.splitMode} split`,
        amount: total,
        timestamp: now,
      };

      return {
        ...prev,
        groups: updatedGroups,
        bills: [newBill, ...prev.bills],
        paidTransferKeys: prev.paidTransferKeys.filter(
          (k) => !(k.startsWith(`${targetGroupId}:`) && !k.includes('#'))
        ),
        activities: [activity, ...prev.activities],
      };
    });

    return newBill;
  }, []);

  const createGroup = useCallback(
    (payload: {
      name: string;
      description: string;
      icon: string;
      clay: ClayVariant;
      memberIds: string[];
      newFriendName?: string;
      newFriendUpi?: string;
    }) => {
      const now = Date.now();
      let extraFriend: Friend | null = null;
      const rawNewName = payload.newFriendName
        ? cleanFriendDisplayName(payload.newFriendName)
        : '';
      if (rawNewName.length > 0 && !findDuplicateFriendByName(friendsRef.current, rawNewName)) {
        extraFriend = {
          id: `friend-${now}-${generateSafeSuffix(6)}`,
          name: rawNewName,
          upiId: payload.newFriendUpi?.trim() || '',
        };
      }

      const rawMemberIds = extraFriend
        ? Array.from(new Set([...payload.memberIds, extraFriend.id]))
        : Array.from(new Set(payload.memberIds));
      const allKnownFriends = extraFriend
        ? [...friendsRef.current, extraFriend]
        : friendsRef.current;
      const seenNames = new Set<string>();
      const memberIds = rawMemberIds.filter((id) => {
        const match = allKnownFriends.find((f) => f.id === id);
        if (!match) return true;
        const norm = normalizeFriendName(match.name);
        if (seenNames.has(norm)) return false;
        seenNames.add(norm);
        return true;
      });

      const newGroup: Group = {
        id: `group-${generateSafeSuffix(14)}`,
        name: payload.name.trim(),
        subtitle: `${memberIds.length} members • ${payload.description.trim() || 'Just created'}`,
        icon: payload.icon,
        clay: payload.clay,
        memberIds,
        updatedAtLabel: payload.description.trim() || 'Just now',
        updatedAt: now,
      };

      const activity: ActivityEntry = {
        id: `act-${now}`,
        type: 'group_created',
        groupId: newGroup.id,
        title: `Created ${newGroup.name}`,
        detail: `${memberIds.length} members added`,
        timestamp: now,
      };

      if (extraFriend) {
        friendsRef.current = [...friendsRef.current, extraFriend];
      }

      setState((prev) => {
        const safeExtra =
          extraFriend && !findDuplicateFriendByName(prev.friends, extraFriend.name)
            ? extraFriend
            : null;
        return {
          ...prev,
          friends: safeExtra ? [...prev.friends, safeExtra] : prev.friends,
          groups: [newGroup, ...prev.groups],
          activities: [activity, ...prev.activities],
        };
      });

      return newGroup;
    },
    []
  );

  const renameGroup = useCallback((groupId: string, newName: string) => {
    const clean = newName.trim().slice(0, 80);
    if (!clean) return false;
    const now = Date.now();
    lastSyncedSigRef.current.delete(groupId);
    setState((prev) => {
      const target = prev.groups.find((g) => g.id === groupId);
      if (!target || target.name === clean) return prev;
      const activity: ActivityEntry = {
        id: `act-${now}`,
        type: 'group_renamed',
        groupId,
        title: `Renamed group to ${clean}`,
        detail: `Previously "${target.name}"`,
        timestamp: now,
      };
      return {
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId
            ? { ...g, name: clean, updatedAtLabel: 'Just now', updatedAt: now }
            : g
        ),
        activities: [activity, ...prev.activities],
      };
    });
    return true;
  }, []);

  const updateGroup = useCallback(
    (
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
    ): boolean => {
      const cleanName = payload.name.trim().slice(0, 80);
      if (!cleanName) return false;
      const now = Date.now();
      lastSyncedSigRef.current.delete(groupId);

      let extraFriend: Friend | null = null;
      const rawNewName = payload.newFriendName
        ? cleanFriendDisplayName(payload.newFriendName)
        : '';
      if (
        rawNewName.length > 0 &&
        !findDuplicateFriendByName(friendsRef.current, rawNewName)
      ) {
        extraFriend = {
          id: `friend-${now}-${generateSafeSuffix(6)}`,
          name: rawNewName,
          upiId: payload.newFriendUpi?.trim() || '',
        };
      }

      if (extraFriend) {
        friendsRef.current = [...friendsRef.current, extraFriend];
      }

      setState((prev) => {
        const target = prev.groups.find((g) => g.id === groupId);
        if (!target) return prev;

        const safeExtra =
          extraFriend && !findDuplicateFriendByName(prev.friends, extraFriend.name)
            ? extraFriend
            : null;
        const nextFriends = safeExtra ? [...prev.friends, safeExtra] : prev.friends;

        // Protect any member already involved in existing bills for this group
        const billParticipantIds = new Set<string>();
        prev.bills
          .filter((b) => b.groupId === groupId)
          .forEach((b) => {
            if (b.paidBy) billParticipantIds.add(b.paidBy);
            b.participantIds.forEach((id) => billParticipantIds.add(id));
          });

        const rawIds = Array.from(
          new Set([
            ...payload.memberIds,
            ...(safeExtra ? [safeExtra.id] : []),
            ...Array.from(billParticipantIds),
          ])
        );

        const seenNames = new Set<string>();
        const memberIds = rawIds.filter((id) => {
          const match = nextFriends.find((f) => f.id === id);
          if (!match) return false;
          const norm = normalizeFriendName(match.name);
          if (seenNames.has(norm)) return false;
          seenNames.add(norm);
          return true;
        });

        const finalMemberIds =
          memberIds.length > 0 ? memberIds : target.memberIds;
        const note = payload.description?.trim();
        const subtitle = note
          ? `${finalMemberIds.length} member${finalMemberIds.length === 1 ? '' : 's'} • ${note}`
          : `${finalMemberIds.length} member${finalMemberIds.length === 1 ? '' : 's'} • Updated`;

        const activity: ActivityEntry = {
          id: `act-${now}`,
          type: 'group_renamed',
          groupId,
          title:
            target.name !== cleanName
              ? `Updated & renamed "${cleanName}"`
              : `Updated ${cleanName}`,
          detail: `${finalMemberIds.length} members`,
          timestamp: now,
        };

        return {
          ...prev,
          friends: nextFriends,
          groups: prev.groups.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  name: cleanName,
                  icon: payload.icon,
                  clay: payload.clay,
                  memberIds: finalMemberIds,
                  subtitle,
                  updatedAtLabel: note || 'Updated just now',
                  updatedAt: now,
                }
              : g
          ),
          activities: [activity, ...prev.activities],
        };
      });

      return true;
    },
    []
  );

  const deleteGroup = useCallback((groupId: string): boolean => {
    lastSyncedSigRef.current.delete(groupId);
    setState((prev) => {
      const target = prev.groups.find((g) => g.id === groupId);
      if (!target) return prev;
      return {
        ...prev,
        groups: prev.groups.filter((g) => g.id !== groupId),
        bills: prev.bills.filter((b) => b.groupId !== groupId),
        paidTransferKeys: prev.paidTransferKeys.filter(
          (k) => !k.startsWith(`${groupId}:`)
        ),
        guestFlaggedTransferKeys: prev.guestFlaggedTransferKeys.filter(
          (k) => !k.startsWith(`${groupId}:`)
        ),
        liveSyncGroupIds: prev.liveSyncGroupIds.filter((id) => id !== groupId),
        activities: prev.activities.filter((a) => a.groupId !== groupId),
      };
    });
    return true;
  }, []);

  const updateBill = useCallback(
    (billId: string, billInput: Omit<Bill, 'id' | 'createdAt'>): void => {
      const now = Date.now();
      setState((prev) => {
        const existing = prev.bills.find((b) => b.id === billId);
        if (!existing) return prev;
        const targetGroupId = billInput.groupId?.trim() || existing.groupId;
        const merged: Bill = {
          ...existing,
          ...billInput,
          id: existing.id,
          createdAt: existing.createdAt,
          groupId: targetGroupId,
        };
        const total = getBillTotal(merged);
        const mergedMembers = Array.from(
          new Set([...merged.participantIds, merged.paidBy].filter(Boolean))
        );
        const activity: ActivityEntry = {
          id: `act-${now}`,
          type: 'bill_updated',
          groupId: targetGroupId,
          title: `Edited ${merged.title}`,
          detail: `${merged.merchant} • ${merged.splitMode} split`,
          amount: total,
          timestamp: now,
        };
        return {
          ...prev,
          groups: prev.groups.map((g) =>
            g.id === targetGroupId
              ? {
                  ...g,
                  memberIds: Array.from(new Set([...g.memberIds, ...mergedMembers])),
                  updatedAtLabel: 'Updated just now',
                  updatedAt: now,
                }
              : g
          ),
          bills: prev.bills.map((b) => (b.id === billId ? merged : b)),
          paidTransferKeys: prev.paidTransferKeys.filter(
            (k) => !(k.startsWith(`${targetGroupId}:`) && !k.includes('#'))
          ),
          activities: [activity, ...prev.activities],
        };
      });
    },
    []
  );

  const deleteBill = useCallback((billId: string) => {
    const now = Date.now();
    setState((prev) => {
      const target = prev.bills.find((b) => b.id === billId);
      if (!target) return prev;
      const activity: ActivityEntry = {
        id: `act-${now}`,
        type: 'bill_deleted',
        groupId: target.groupId,
        title: `Deleted ${target.title}`,
        detail: `${target.merchant} removed`,
        amount: getBillTotal(target),
        timestamp: now,
      };
      return {
        ...prev,
        bills: prev.bills.filter((b) => b.id !== billId),
        paidTransferKeys: prev.paidTransferKeys.filter(
          (k) => !(k.startsWith(`${target.groupId}:`) && !k.includes('#'))
        ),
        activities: [activity, ...prev.activities],
      };
    });
  }, []);

  const cloneRecurringBill = useCallback((billId: string): void => {
    const now = Date.now();
    const todayLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    setState((prev) => {
      const source = prev.bills.find((b) => b.id === billId);
      if (!source) return prev;
      const nextBill: Bill = {
        ...source,
        id: `bill-${now}`,
        date: todayLabel,
        createdAt: now,
        addedByGuest: false,
      };
      const total = getBillTotal(nextBill);
      const activity: ActivityEntry = {
        id: `act-${now}`,
        type: 'bill_added',
        groupId: nextBill.groupId,
        title: `Logged recurring ${nextBill.title}`,
        detail: `${nextBill.merchant} • ${todayLabel}`,
        amount: total,
        timestamp: now,
      };
      return {
        ...prev,
        bills: [nextBill, ...prev.bills],
        paidTransferKeys: prev.paidTransferKeys.filter(
          (k) => !(k.startsWith(`${nextBill.groupId}:`) && !k.includes('#'))
        ),
        groups: prev.groups.map((g) =>
          g.id === nextBill.groupId
            ? { ...g, updatedAtLabel: 'Just now', updatedAt: now }
            : g
        ),
        activities: [activity, ...prev.activities],
      };
    });
  }, []);

  const toggleTransferPaid = useCallback(
    (
      groupId: string,
      fromId: string,
      toId: string,
      amount: number,
      existingTransferId?: string
    ) => {
      const baseKey = getTransferKey(groupId, fromId, toId);
      const now = Date.now();

      setState((prev) => {
        const matchedExistingKey =
          existingTransferId && prev.paidTransferKeys.includes(existingTransferId)
            ? existingTransferId
            : prev.paidTransferKeys.includes(baseKey)
            ? baseKey
            : null;
        const alreadyPaid = matchedExistingKey !== null;
        const nextPaid = alreadyPaid
          ? prev.paidTransferKeys.filter((k) => k !== matchedExistingKey)
          : [
              ...prev.paidTransferKeys,
              getPaidTransferKey(groupId, fromId, toId, amount, String(now)),
            ];
        const nextFlagged = prev.guestFlaggedTransferKeys.filter(
          (k) => k !== baseKey && !k.startsWith(`${baseKey}#`)
        );

        const fromName = prev.friends.find((f) => f.id === fromId)?.name || 'Member';
        const toName = prev.friends.find((f) => f.id === toId)?.name || 'Member';

        const activity: ActivityEntry = {
          id: `act-${now}`,
          type: 'settlement_paid',
          groupId,
          title: alreadyPaid
            ? `Reopened ${fromName} → ${toName}`
            : `${fromName} paid ${toName}`,
          detail: alreadyPaid ? 'Marked back as pending' : 'Settled via UPI',
          amount,
          timestamp: now,
        };

        return {
          ...prev,
          paidTransferKeys: nextPaid,
          guestFlaggedTransferKeys: nextFlagged,
          activities: [activity, ...prev.activities],
        };
      });
    },
    []
  );

  const flagTransferByGuest = useCallback(
    (groupId: string, fromId: string, toId: string, amount: number) => {
      const key = getTransferKey(groupId, fromId, toId);
      const now = Date.now();
      setState((prev) => {
        if (
          prev.paidTransferKeys.includes(key) ||
          prev.guestFlaggedTransferKeys.includes(key)
        ) {
          return prev;
        }
        const fromName = prev.friends.find((f) => f.id === fromId)?.name || 'Guest';
        const activity: ActivityEntry = {
          id: `act-${now}`,
          type: 'guest_flagged',
          groupId,
          title: `${fromName} tapped "I Paid"`,
          detail: 'Waiting for organizer 1-tap approval',
          amount,
          timestamp: now,
        };
        return {
          ...prev,
          guestFlaggedTransferKeys: [...prev.guestFlaggedTransferKeys, key],
          activities: [activity, ...prev.activities],
        };
      });
    },
    []
  );

  const markAllGroupTransfersPaid = useCallback(
    (groupId: string, transferKeys: string[], totalAmount: number) => {
      const now = Date.now();
      setState((prev) => {
        const merged = Array.from(new Set([...prev.paidTransferKeys, ...transferKeys]));
        const baseKeysToClear = new Set(
          transferKeys.map((k) => k.split('#')[0])
        );
        const remainingFlagged = prev.guestFlaggedTransferKeys.filter(
          (k) => !baseKeysToClear.has(k.split('#')[0])
        );
        const groupName = prev.groups.find((g) => g.id === groupId)?.name || 'Group';
        const activity: ActivityEntry = {
          id: `act-${now}`,
          type: 'settlement_paid',
          groupId,
          title: `${groupName} auto-settled`,
          detail: `${transferKeys.length} simplified transfers marked as paid`,
          amount: totalAmount,
          timestamp: now,
        };
        return {
          ...prev,
          paidTransferKeys: merged,
          guestFlaggedTransferKeys: remainingFlagged,
          activities: [activity, ...prev.activities],
        };
      });
    },
    []
  );

  const toggleGroupLiveSync = useCallback((groupId: string) => {
    lastSyncedSigRef.current.delete(groupId);
    // Trigger silent Anonymous Auth in background as soon as live sync is toggled on
    void ensureAnonymousAuth();
    setState((prev) => {
      const enabled = prev.liveSyncGroupIds.includes(groupId);
      const nextIds = enabled
        ? prev.liveSyncGroupIds.filter((id) => id !== groupId)
        : [...prev.liveSyncGroupIds, groupId];
      if (enabled) {
        setLiveSyncStatus((curr) => {
          const next = { ...curr };
          delete next[groupId];
          return next;
        });
      }
      return { ...prev, liveSyncGroupIds: nextIds };
    });
  }, []);

  const retryGroupLiveSync = useCallback(
    async (groupId: string): Promise<{ ok: boolean; message: string }> => {
      const latestState = stateRef.current;
      const group = latestState.groups.find((g) => g.id === groupId);
      if (!group) {
        return { ok: false, message: 'Group not found on this device.' };
      }
      lastSyncedSigRef.current.delete(groupId);
      setLiveSyncStatus((prev) => ({
        ...prev,
        [groupId]: { status: 'syncing', message: 'Publishing live link online...' },
      }));
      try {
        const res = await syncTripDocument(group, latestState, { mergeRemoteFirst: true });
        if (res.mode === 'firestore') {
          if (res.mergedRemoteDoc) {
            ingestRemoteTripSnapshot(res.mergedRemoteDoc, true);
          }
          lastSyncedSigRef.current.set(groupId, getGroupSyncSignature(group, latestState));
          setLiveSyncStatus((prev) => ({
            ...prev,
            [groupId]: {
              status: 'synced',
              message: 'Live online — friends can view & mark paid',
              syncedAt: res.syncedAt,
            },
          }));
          if (res.organizerUid && (!group.organizerUid || group.organizerUid === 'local-device')) {
            setState((prev) => ({
              ...prev,
              groups: prev.groups.map((g) =>
                g.id === groupId && (!g.organizerUid || g.organizerUid === 'local-device')
                  ? { ...g, organizerUid: res.organizerUid }
                  : g
              ),
            }));
          }
          return { ok: true, message: 'Live link is published online!' };
        }
        const msg = res.reason || 'Saved locally only — check connection and try again.';
        setLiveSyncStatus((prev) => ({
          ...prev,
          [groupId]: { status: 'error', ownerMismatch: res.ownerMismatch, message: msg },
        }));
        return { ok: false, message: msg };
      } catch {
        const msg = 'Could not reach cloud right now. Check internet and tap Retry.';
        setLiveSyncStatus((prev) => ({
          ...prev,
          [groupId]: { status: 'error', message: msg },
        }));
        return { ok: false, message: msg };
      }
    },
    [ingestRemoteTripSnapshot]
  );

  // Atomically moves a group to a fresh live link ID owned by the currently signed-in account.
  const regenerateGroupLiveLink = useCallback(
    (oldGroupId: string): string | null => {
      const target = stateRef.current.groups.find((g) => g.id === oldGroupId);
      if (!target) return null;
      const newGroupId = `group-${generateSafeSuffix(14)}`;
      const now = Date.now();
      const activeUid = getFirebaseAuth()?.currentUser?.uid || undefined;
      lastSyncedSigRef.current.delete(oldGroupId);

      const remapKey = (key: string) =>
        key.startsWith(`${oldGroupId}:`)
          ? `${newGroupId}:${key.slice(oldGroupId.length + 1)}`
          : key;

      setState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === oldGroupId
            ? {
                ...g,
                id: newGroupId,
                organizerUid: activeUid,
                updatedAt: now,
                updatedAtLabel: 'New live link',
              }
            : g
        ),
        bills: prev.bills.map((b) =>
          b.groupId === oldGroupId ? { ...b, groupId: newGroupId } : b
        ),
        paidTransferKeys: prev.paidTransferKeys.map(remapKey),
        guestFlaggedTransferKeys: prev.guestFlaggedTransferKeys.map(remapKey),
        activities: prev.activities.map((a) =>
          a.groupId === oldGroupId ? { ...a, groupId: newGroupId } : a
        ),
        liveSyncGroupIds: Array.from(
          new Set([
            ...prev.liveSyncGroupIds.filter((id) => id !== oldGroupId),
            newGroupId,
          ])
        ),
      }));

      setLiveSyncStatus((prev) => {
        const next = { ...prev };
        delete next[oldGroupId];
        next[newGroupId] = {
          status: 'syncing',
          message: 'Creating fresh live link...',
        };
        return next;
      });
      return newGroupId;
    },
    []
  );

  const unlockCardTheme = useCallback((theme: ShareCardTheme) => {
    setState((prev) => ({
      ...prev,
      unlockedCardThemes: prev.unlockedCardThemes.includes(theme)
        ? prev.unlockedCardThemes
        : [...prev.unlockedCardThemes, theme],
    }));
  }, []);

  const updateFriendUpi = useCallback((friendId: string, upiId: string) => {
    setState((prev) => ({
      ...prev,
      friends: prev.friends.map((f) =>
        f.id === friendId ? { ...f, upiId: upiId.trim() } : f
      ),
    }));
  }, []);

  const addFriend = useCallback((name: string, upiId: string) => {
    const cleanName = cleanFriendDisplayName(name);
    if (!cleanName) return null;
    if (findDuplicateFriendByName(friendsRef.current, cleanName)) {
      return null;
    }
    const now = Date.now();
    const friend: Friend = {
      id: `friend-${now}-${generateSafeSuffix(6)}`,
      name: cleanName,
      upiId: upiId.trim(),
    };
    friendsRef.current = [...friendsRef.current, friend];
    setState((prev) => {
      if (findDuplicateFriendByName(prev.friends, cleanName)) {
        return prev;
      }
      return {
        ...prev,
        friends: [...prev.friends, friend],
      };
    });
    return friend;
  }, []);

  const updateSettings = useCallback((partial: Partial<PinguSettings>) => {
    setState((prev) => {
      const candidateUserName =
        typeof partial.userName === 'string'
          ? cleanFriendDisplayName(partial.userName) || 'You'
          : prev.settings.userName;
      const selfFriend = prev.friends.find((f) => f.isSelf);
      const hasNameCollision = Boolean(
        typeof partial.userName === 'string' &&
          findDuplicateFriendByName(prev.friends, candidateUserName, selfFriend?.id)
      );
      const safeUserName = hasNameCollision ? prev.settings.userName : candidateUserName;
      const nextSettings: PinguSettings = {
        ...prev.settings,
        ...partial,
        userName: safeUserName,
      };
      const nextFriends = prev.friends.map((f) =>
        f.isSelf
          ? {
              ...f,
              name: nextSettings.userName,
              upiId: nextSettings.userUpiId,
            }
          : f
      );
      return {
        ...prev,
        settings: nextSettings,
        friends: nextFriends,
      };
    });
  }, []);

  const applyRemoteTripDoc = useCallback((remoteDoc: FirestoreTripDoc) => {
    const currentUid = getFirebaseAuth()?.currentUser?.uid ?? null;
    setState((prev) => {
      const merged = mergeTripDocsIntoState(prev, [remoteDoc], currentUid);
      if (merged === prev) return prev;
      const mergedGroup = merged.groups.find((g) => g.id === remoteDoc.tripId);
      if (mergedGroup) {
        lastSyncedSigRef.current.set(
          remoteDoc.tripId,
          getGroupSyncSignature(mergedGroup, merged)
        );
      }
      return merged;
    });
  }, []);

  const pullTripUpdates = useCallback(async (groupId: string) => {
    try {
      const remoteDoc = await fetchTripDocument(groupId);
      if (!remoteDoc) return false;
      applyRemoteTripDoc(remoteDoc);
      return true;
    } catch {
      return false;
    }
  }, [applyRemoteTripDoc]);

  const pullTripUpdatesWithStatus = useCallback(
    async (groupId: string): Promise<FetchTripResult> => {
      try {
        const res = await fetchTripDocumentWithStatus(groupId);
        if (res.status === 'ok') {
          applyRemoteTripDoc(res.doc);
        }
        return res;
      } catch {
        return {
          status: 'error',
          reason: 'Could not reach the live trip right now. Check internet and try again.',
        };
      }
    },
    [applyRemoteTripDoc]
  );

  const previewTripByCode = useCallback(async (rawInput: string) => {
    const tripId = extractTripIdFromInput(rawInput);
    if (!tripId) {
      return { ok: false as const, error: 'Paste a valid Pingu trip link or group code.' };
    }
    try {
      const remoteDoc = await fetchTripDocument(tripId);
      if (!remoteDoc) {
        return {
          ok: false as const,
          error:
            'Group not found. Make sure the organizer turned on "Share Live Web Link" and check your internet.',
        };
      }
      return { ok: true as const, trip: remoteDoc };
    } catch {
      return {
        ok: false as const,
        error: 'Could not reach the group right now. Check your connection and retry.',
      };
    }
  }, []);

  const joinTripByCode = useCallback(
    async (rawInput: string, claimedMemberId?: string) => {
      const tripId = extractTripIdFromInput(rawInput);
      if (!tripId) {
        return { ok: false as const, error: 'Paste a valid Pingu trip link or group code.' };
      }
      const remoteDoc = await fetchTripDocument(tripId);
      if (!remoteDoc) {
        return {
          ok: false as const,
          error: 'Group not found or live sharing is turned off.',
        };
      }
      const currentUid = getFirebaseAuth()?.currentUser?.uid ?? null;
      const now = Date.now();
      setState((prev) => {
        const merged = mergeTripDocsIntoState(prev, [remoteDoc], currentUid);
        const claimedFriend = claimedMemberId
          ? (remoteDoc.friends || []).find((f) => f.id === claimedMemberId)
          : null;
        const nextJoined = Array.from(
          new Set([...(merged.joinedGroupIds || []), remoteDoc.tripId])
        );
        const nextGroups = merged.groups.map((g) =>
          g.id === remoteDoc.tripId
            ? {
                ...g,
                selfMemberId: claimedFriend?.id || g.selfMemberId,
                updatedAtLabel: 'Joined live',
              }
            : g
        );
        const activity: ActivityEntry = {
          id: `act-join-${now}-${generateSafeSuffix(4)}`,
          type: 'trip_joined',
          groupId: remoteDoc.tripId,
          title: `Joined ${remoteDoc.name}`,
          detail: claimedFriend
            ? `Linked as ${claimedFriend.name} • Live updates active`
            : 'Synced bills & live updates active',
          timestamp: now,
        };
        return {
          ...merged,
          groups: nextGroups,
          joinedGroupIds: nextJoined,
          activities: [activity, ...merged.activities].slice(0, 120),
        };
      });
      return { ok: true as const, groupId: remoteDoc.tripId, name: remoteDoc.name };
    },
    []
  );

  const guestAddExpense = useCallback(
    (
      billInput: Omit<Bill, 'id' | 'createdAt'>,
      onSyncResult?: (res: GuestWriteResult) => void
    ) => {
      const created = addBill(billInput);
      const targetGroup = groupsRef.current.find((g) => g.id === created.groupId);
      if (!liveSyncIdsRef.current.includes(created.groupId)) {
        void submitGuestExpense(
          created.groupId,
          created,
          targetGroup?.updatedAt || 0
        ).then((res) => {
          if (!res.ok) {
            onSyncResult?.(res);
          } else {
            onSyncResult?.(res);
          }
        });
      } else {
        onSyncResult?.({ ok: true });
      }
      return created;
    },
    [addBill]
  );

  const guestFlagTransferPaid = useCallback(
    (
      groupId: string,
      fromId: string,
      toId: string,
      amount: number,
      onSyncResult?: (res: GuestWriteResult) => void
    ) => {
      flagTransferByGuest(groupId, fromId, toId, amount);
      const key = getTransferKey(groupId, fromId, toId);
      const targetGroup = groupsRef.current.find((g) => g.id === groupId);
      if (!liveSyncIdsRef.current.includes(groupId)) {
        void submitGuestFlagPaid(groupId, key, targetGroup?.updatedAt || 0).then(
          (res) => {
            onSyncResult?.(res);
          }
        );
      } else {
        onSyncResult?.({ ok: true });
      }
    },
    [flagTransferByGuest]
  );

  const removeFriend = useCallback(
    (friendId: string): { ok: boolean; reason?: string } => {
      const target = state.friends.find((f) => f.id === friendId);
      if (!target || target.isSelf) {
        return { ok: false, reason: 'Cannot remove your own profile.' };
      }
      const inBills = state.bills.some(
        (b) => b.paidBy === friendId || b.participantIds.includes(friendId)
      );
      if (inBills) {
        return {
          ok: false,
          reason: `${target.name} is in active bills. Edit or delete those bills first.`,
        };
      }
      setState((prev) => ({
        ...prev,
        friends: prev.friends.filter((f) => f.id !== friendId),
        groups: prev.groups.map((g) => ({
          ...g,
          memberIds: g.memberIds.filter((id) => id !== friendId),
        })),
      }));
      return { ok: true };
    },
    [state.friends, state.bills]
  );

  const deleteCloudAccountAndData = useCallback(async (): Promise<{
    status: 'deleted' | 'cancelled' | 'error';
    deletedTrips: number;
    message?: string;
  }> => {
    const uid = getFirebaseAuth()?.currentUser?.uid;
    let deletedTrips = 0;
    try {
      if (uid) {
        deletedTrips = await deleteAllOrganizerCloudTrips(uid);
      }
      const authRes = await deleteSignedInFirebaseAccount();
      if (authRes.status !== 'deleted') {
        return {
          status: authRes.status,
          deletedTrips,
          message: authRes.message,
        };
      }
      lastSyncedSigRef.current.clear();
      setState((prev) => ({
        ...prev,
        liveSyncGroupIds: [],
        groups: prev.groups.map((g) => ({ ...g, organizerUid: undefined })),
      }));
      return { status: 'deleted', deletedTrips };
    } catch (err) {
      return {
        status: 'error',
        deletedTrips,
        message: err instanceof Error ? err.message : 'Failed to delete cloud data.',
      };
    }
  }, []);

  const resetDemoData = useCallback(() => {
    lastSyncedSigRef.current.clear();
    setState(INITIAL_STATE);
  }, []);

  const loadDemoData = useCallback(() => {
    lastSyncedSigRef.current.clear();
    setState(DEMO_STATE);
  }, []);

  return {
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
    flagTransferByGuest,
    guestAddExpense,
    guestFlagTransferPaid,
    markAllGroupTransfersPaid,
    toggleGroupLiveSync,
    retryGroupLiveSync,
    regenerateGroupLiveLink,
    liveSyncStatus,
    applyRemoteTripDoc,
    pullTripUpdates,
    pullTripUpdatesWithStatus,
    refreshAllLiveTrips,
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
  };
}
