import { useCallback, useEffect, useState } from 'react';
import { INITIAL_STATE } from '../data/seedData';
import { fetchTripDocument, syncTripDocument } from '../services/firestoreSync';
import {
  ActivityEntry,
  Bill,
  ClayVariant,
  Friend,
  Group,
  PinguSettings,
  PinguState,
  ShareCardTheme,
} from '../types/pingu';
import { getBillTotal, getTransferKey } from '../utils/splitMath';

const STORAGE_KEY = 'pingusplit_state_v1';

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
        : ['goa-trip'],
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

export function usePinguStore() {
  const [state, setState] = useState<PinguState>(() => loadState());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Keep any live-shared groups synced in background when toggled ON
  useEffect(() => {
    state.liveSyncGroupIds.forEach((groupId) => {
      const group = state.groups.find((g) => g.id === groupId);
      if (group) {
        void syncTripDocument(group, state).catch(() => {
          // Graceful fallback: local state remains primary when offline
        });
      }
    });
  }, [state.liveSyncGroupIds, state.groups, state.bills, state.paidTransferKeys, state.guestFlaggedTransferKeys, state.friends]);

  const addBill = useCallback((billInput: Omit<Bill, 'id' | 'createdAt'>) => {
    const now = Date.now();
    const newBill: Bill = {
      ...billInput,
      id: `bill-${now}`,
      createdAt: now,
    };
    const total = getBillTotal(newBill);

    setState((prev) => {
      const updatedGroups = prev.groups.map((g) => {
        if (g.id !== newBill.groupId) return g;
        const mergedMembers = Array.from(
          new Set([...g.memberIds, ...newBill.participantIds, newBill.paidBy])
        );
        return {
          ...g,
          memberIds: mergedMembers,
          subtitle: `${mergedMembers.length} members • ${newBill.merchant}`,
          updatedAtLabel: 'Just now',
          updatedAt: now,
        };
      });

      const activity: ActivityEntry = {
        id: `act-${now}`,
        type: newBill.addedByGuest ? 'guest_flagged' : 'bill_added',
        groupId: newBill.groupId,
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
      setState((prev) => {
        const existingFriendIds = new Set(prev.friends.map((f) => f.id));
        const newFriends: Friend[] = (remoteDoc.friends || [])
          .filter((rf) => !existingFriendIds.has(rf.id))
          .map((rf) => ({
            id: rf.id,
            name: rf.name,
            upiId: rf.upiId || '',
          }));

        const hasGroup = prev.groups.some((g) => g.id === remoteDoc.tripId);
        const nextGroups: Group[] = hasGroup
          ? prev.groups
          : [
              {
                id: remoteDoc.tripId,
                name: remoteDoc.name,
                subtitle: `${(remoteDoc.friends || []).length} members • Shared live link`,
                icon: remoteDoc.icon || 'beach_access',
                clay: 'blue',
                memberIds: (remoteDoc.friends || []).map((f) => f.id),
                updatedAtLabel: 'Live',
                updatedAt: remoteDoc.updatedAt || Date.now(),
              },
              ...prev.groups,
            ];

        const existingBillIds = new Set(prev.bills.map((b) => b.id));
        const newGuestBills = (remoteDoc.expenses || []).filter(
          (exp) => !existingBillIds.has(exp.id)
        );
        const mergedPaid = Array.from(
          new Set([
            ...prev.paidTransferKeys,
            ...(remoteDoc.paidTransferKeys || []),
          ])
        );
        const mergedFlagged = Array.from(
          new Set([
            ...prev.guestFlaggedTransferKeys,
            ...(remoteDoc.guestFlaggedTransferKeys || []),
          ])
        ).filter((k) => !mergedPaid.includes(k));

        const nextLiveIds = prev.liveSyncGroupIds.includes(remoteDoc.tripId)
          ? prev.liveSyncGroupIds
          : [...prev.liveSyncGroupIds, remoteDoc.tripId];

        if (
          hasGroup &&
          newFriends.length === 0 &&
          newGuestBills.length === 0 &&
          mergedPaid.length === prev.paidTransferKeys.length &&
          mergedFlagged.length === prev.guestFlaggedTransferKeys.length
        ) {
          return prev;
        }

        return {
          ...prev,
          friends: newFriends.length ? [...prev.friends, ...newFriends] : prev.friends,
          groups: nextGroups,
          bills: [...newGuestBills, ...prev.bills],
          paidTransferKeys: mergedPaid,
          guestFlaggedTransferKeys: mergedFlagged,
          liveSyncGroupIds: nextLiveIds,
        };
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetDemoData = useCallback(() => {
    setState(INITIAL_STATE);
  }, []);

  return {
    state,
    addBill,
    createGroup,
    toggleTransferPaid,
    flagTransferByGuest,
    markAllGroupTransfersPaid,
    toggleGroupLiveSync,
    pullTripUpdates,
    unlockCardTheme,
    updateFriendUpi,
    addFriend,
    updateSettings,
    resetDemoData,
  };
}
