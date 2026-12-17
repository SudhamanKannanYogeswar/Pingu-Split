import { useCallback, useEffect, useRef, useState } from 'react';
import { DEMO_STATE, INITIAL_STATE } from '../data/seedData';
import {
  ensureAnonymousAuth,
  getFirebaseAuth,
  subscribeAuthUser,
} from '../services/firebaseAuth';
import {
  fetchOrganizerTrips,
  fetchTripDocument,
  submitGuestExpense,
  submitGuestFlagPaid,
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
import { getBillTotal, getTransferKey } from '../utils/splitMath';

const STORAGE_KEY = 'pingusplit_state_v2';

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

    const groupIdx = nextGroups.findIndex((g) => g.id === remoteDoc.tripId);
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
    } else if (remoteDoc.organizerUid && !nextGroups[groupIdx].organizerUid) {
      nextGroups[groupIdx] = {
        ...nextGroups[groupIdx],
        organizerUid: remoteDoc.organizerUid,
      };
      changed = true;
    }

    const newBills = (remoteDoc.expenses || []).filter(
      (exp) => !existingBillIds.has(exp.id)
    );
    if (newBills.length > 0) {
      newBills.forEach((b) => existingBillIds.add(b.id));
      nextBills = [...newBills, ...nextBills];
      changed = true;
    }

    for (const paidKey of remoteDoc.paidTransferKeys || []) {
      if (!nextPaid.includes(paidKey)) {
        nextPaid.push(paidKey);
        changed = true;
      }
    }

    for (const flagKey of remoteDoc.guestFlaggedTransferKeys || []) {
      if (!nextPaid.includes(flagKey) && !nextFlagged.includes(flagKey)) {
        nextFlagged.push(flagKey);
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

  const cleanedFlagged = nextFlagged.filter((k) => !nextPaid.includes(k));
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

export function usePinguStore() {
  const [state, setState] = useState<PinguState>(() => loadState());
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
  const liveSyncIdsRef = useRef<string[]>(state.liveSyncGroupIds);
  const groupsRef = useRef<Group[]>(state.groups);

  useEffect(() => {
    liveSyncIdsRef.current = state.liveSyncGroupIds;
    groupsRef.current = state.groups;
  }, [state.liveSyncGroupIds, state.groups]);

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

  // Automatically restore backed-up cloud trips when a user signs in with Google on a device
  useEffect(() => {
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
  }, [authUser.ready, authUser.uid, authUser.isGoogleLinked, restoreOrganizerTrips]);

  // Keep any live-shared organizer groups synced in background when toggled ON
  useEffect(() => {
    if (!authUser.ready) return;

    state.liveSyncGroupIds.forEach((groupId) => {
      const group = state.groups.find((g) => g.id === groupId);
      if (!group) return;
      if (group.organizerUid && group.organizerUid !== authUser.uid) return;

      const sig = getGroupSyncSignature(group, state);
      if (lastSyncedSigRef.current.get(groupId) === sig) return;
      lastSyncedSigRef.current.set(groupId, sig);

      void syncTripDocument(group, state)
        .then((res) => {
          if (res.mode === 'firestore' && res.organizerUid && !group.organizerUid) {
            setState((prev) => ({
              ...prev,
              groups: prev.groups.map((g) =>
                g.id === groupId && !g.organizerUid
                  ? { ...g, organizerUid: res.organizerUid }
                  : g
              ),
            }));
          }
        })
        .catch(() => {
          // Graceful fallback: local state remains primary when offline or unconfigured
        });
    });
  }, [
    authUser.ready,
    authUser.uid,
    state.liveSyncGroupIds,
    state.groups,
    state.bills,
    state.paidTransferKeys,
    state.guestFlaggedTransferKeys,
    state.friends,
  ]);

  const addBill = useCallback((billInput: Omit<Bill, 'id' | 'createdAt'>) => {
    const now = Date.now();
    const targetGroupId = billInput.groupId?.trim() || `group-${now}`;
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
      if (payload.newFriendName && payload.newFriendName.trim().length > 0) {
        const cleanName = payload.newFriendName.trim();
        extraFriend = {
          id: `friend-${now}`,
          name: cleanName,
          upiId:
            payload.newFriendUpi?.trim() ||
            `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '')}@okaxis`,
        };
      }

      const memberIds = extraFriend
        ? Array.from(new Set([...payload.memberIds, extraFriend.id]))
        : payload.memberIds;

      const newGroup: Group = {
        id: `group-${now}`,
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

      setState((prev) => ({
        ...prev,
        friends: extraFriend ? [...prev.friends, extraFriend] : prev.friends,
        groups: [newGroup, ...prev.groups],
        activities: [activity, ...prev.activities],
      }));

      return newGroup;
    },
    []
  );

  const toggleTransferPaid = useCallback(
    (groupId: string, fromId: string, toId: string, amount: number) => {
      const key = getTransferKey(groupId, fromId, toId);
      const now = Date.now();

      setState((prev) => {
        const alreadyPaid = prev.paidTransferKeys.includes(key);
        const nextPaid = alreadyPaid
          ? prev.paidTransferKeys.filter((k) => k !== key)
          : [...prev.paidTransferKeys, key];
        const nextFlagged = prev.guestFlaggedTransferKeys.filter((k) => k !== key);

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
        const remainingFlagged = prev.guestFlaggedTransferKeys.filter(
          (k) => !transferKeys.includes(k)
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
      return { ...prev, liveSyncGroupIds: nextIds };
    });
  }, []);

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
        f.id === friendId ? { ...f, upiId: upiId.trim() || f.upiId } : f
      ),
    }));
  }, []);

  const addFriend = useCallback((name: string, upiId: string) => {
    const cleanName = name.trim();
    if (!cleanName) return null;
    const now = Date.now();
    const friend: Friend = {
      id: `friend-${now}`,
      name: cleanName,
      upiId:
        upiId.trim() ||
        `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '')}@okaxis`,
    };
    setState((prev) => ({
      ...prev,
      friends: [...prev.friends, friend],
    }));
    return friend;
  }, []);

  const updateSettings = useCallback((partial: Partial<PinguSettings>) => {
    setState((prev) => {
      const nextSettings = { ...prev.settings, ...partial };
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

  const pullTripUpdates = useCallback(async (groupId: string) => {
    try {
      const remoteDoc = await fetchTripDocument(groupId);
      if (!remoteDoc) return false;
      const currentUid = getFirebaseAuth()?.currentUser?.uid ?? null;
      setState((prev) => mergeTripDocsIntoState(prev, [remoteDoc], currentUid));
      return true;
    } catch {
      return false;
    }
  }, []);

  const guestAddExpense = useCallback(
    (billInput: Omit<Bill, 'id' | 'createdAt'>) => {
      const created = addBill(billInput);
      const targetGroup = groupsRef.current.find((g) => g.id === created.groupId);
      if (!liveSyncIdsRef.current.includes(created.groupId)) {
        void submitGuestExpense(created.groupId, created, targetGroup?.updatedAt || 0);
      }
      return created;
    },
    [addBill]
  );

  const guestFlagTransferPaid = useCallback(
    (groupId: string, fromId: string, toId: string, amount: number) => {
      flagTransferByGuest(groupId, fromId, toId, amount);
      const key = getTransferKey(groupId, fromId, toId);
      const targetGroup = groupsRef.current.find((g) => g.id === groupId);
      if (!liveSyncIdsRef.current.includes(groupId)) {
        void submitGuestFlagPaid(groupId, key, targetGroup?.updatedAt || 0);
      }
    },
    [flagTransferByGuest]
  );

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
    createGroup,
    toggleTransferPaid,
    flagTransferByGuest,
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
  };
}
