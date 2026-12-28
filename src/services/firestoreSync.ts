import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  Firestore,
} from 'firebase/firestore';
import { firebaseConfig } from '../config/firebaseConfig';
import { Bill, FirestoreTripDoc, Group, PinguState } from '../types/pingu';
import {
  ensureAnonymousAuth,
  getFirebaseApp,
  getFirebaseAuth,
  getLastAnonAuthError,
} from './firebaseAuth';
import { getSafeDeviceIdFromToken } from './pushNotifications';

const LOCAL_LIVE_CACHE_KEY = 'pingusplit_live_trips_v1';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let cachedDb: Firestore | null = null;
const knownServerTripMeta = new Map<
  string,
  { organizerUid: string; lastUpdatedAt: number }
>();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = getFirebaseAuth()?.currentUser;
  const safeErrorMessage = error instanceof Error ? error.message : 'Unexpected sync error';
  const errInfo = {
    error: safeErrorMessage,
    authInfo: {
      signedIn: Boolean(currentUser),
      isAnonymous: Boolean(currentUser?.isAnonymous),
      providerIds:
        currentUser?.providerData?.map((provider) => provider.providerId).filter(Boolean) || [],
    },
    operationType,
    path,
  };
  if (import.meta.env.DEV) {
    console.error('Firestore Error:', errInfo);
  }
  throw new Error(safeErrorMessage);
}

function getDb(): Firestore | null {
  const app = getFirebaseApp();
  if (!app) {
    return null;
  }
  if (!cachedDb) {
    cachedDb = firebaseConfig.firestoreDatabaseId
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
  }
  return cachedDb;
}

export function buildTripDocument(
  group: Group,
  state: PinguState,
  organizerUid: string
): FirestoreTripDoc {
  const members = state.friends
    .filter((f) => group.memberIds.includes(f.id))
    .slice(0, 30)
    .map((f) => ({ id: f.id, name: f.name, upiId: f.upiId }));

  const expenses = state.bills
    .filter((b) => b.groupId === group.id)
    .slice(0, 150);
  const paidTransferKeys = state.paidTransferKeys
    .filter((k) => k.startsWith(`${group.id}:`))
    .slice(0, 200);
  const guestFlaggedTransferKeys = state.guestFlaggedTransferKeys
    .filter((k) => k.startsWith(`${group.id}:`))
    .slice(0, 200);

  const serverMeta = knownServerTripMeta.get(group.id);
  const updatedAt = Math.max(Date.now(), (serverMeta?.lastUpdatedAt || 0) + 1);

  return {
    tripId: group.id,
    organizerUid: (group.organizerUid || organizerUid).slice(0, 128),
    name: (group.name || 'Trip').slice(0, 80),
    icon: (group.icon || 'receipt_long').slice(0, 40),
    updatedAt,
    friends: members,
    expenses,
    paidTransferKeys,
    guestFlaggedTransferKeys,
  };
}

function saveLocalLiveCache(tripDoc: FirestoreTripDoc) {
  try {
    const raw = window.localStorage.getItem(LOCAL_LIVE_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, FirestoreTripDoc>) : {};
    map[tripDoc.tripId] = tripDoc;
    window.localStorage.setItem(LOCAL_LIVE_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function readLocalLiveCache(tripId: string): FirestoreTripDoc | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_LIVE_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, FirestoreTripDoc>;
    return map[tripId] || null;
  } catch {
    return null;
  }
}

function isPermissionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('permission') || msg.includes('insufficient');
}

export async function syncTripDocument(
  group: Group,
  state: PinguState
): Promise<{
  mode: 'firestore' | 'local-preview';
  syncedAt: number;
  organizerUid: string;
  reason?: string;
}> {
  // Silent Anonymous Auth ensures organizerUid is always available when syncing live trips
  const uid = await ensureAnonymousAuth();
  const effectiveUid = group.organizerUid || uid || 'local-device';
  const tripDoc = buildTripDocument(group, state, effectiveUid);
  saveLocalLiveCache(tripDoc);

  const db = getDb();
  if (!db) {
    return {
      mode: 'local-preview',
      syncedAt: tripDoc.updatedAt,
      organizerUid: tripDoc.organizerUid,
      reason: 'Cloud sync is unavailable on this build.',
    };
  }
  if (!uid) {
    return {
      mode: 'local-preview',
      syncedAt: tripDoc.updatedAt,
      organizerUid: tripDoc.organizerUid,
      reason: getLastAnonAuthError() || 'Could not start live sync session. Check connection.',
    };
  }

  const storedOwnerUid =
    group.organizerUid && group.organizerUid !== 'local-device'
      ? group.organizerUid
      : '';
  const serverMeta = knownServerTripMeta.get(tripDoc.tripId);
  const ownerMismatch =
    (storedOwnerUid && storedOwnerUid !== uid) ||
    (serverMeta?.organizerUid &&
      serverMeta.organizerUid !== 'local-device' &&
      serverMeta.organizerUid !== uid);
  if (ownerMismatch) {
    return {
      mode: 'local-preview',
      syncedAt: tripDoc.updatedAt,
      organizerUid: storedOwnerUid || serverMeta?.organizerUid || '',
      reason: 'Only the original organizer account can update this live link.',
    };
  }

  // Ensure the published document carries the active authenticated UID, not 'local-device'.
  tripDoc.organizerUid = uid.slice(0, 128);

  try {
    await setDoc(doc(db, 'trips', tripDoc.tripId), tripDoc);
    knownServerTripMeta.set(tripDoc.tripId, {
      organizerUid: tripDoc.organizerUid,
      lastUpdatedAt: tripDoc.updatedAt,
    });
    return {
      mode: 'firestore',
      syncedAt: tripDoc.updatedAt,
      organizerUid: tripDoc.organizerUid,
    };
  } catch (error) {
    if (isPermissionError(error)) {
      return {
        mode: 'local-preview',
        syncedAt: tripDoc.updatedAt,
        organizerUid: tripDoc.organizerUid,
        reason: 'Permission denied while publishing live trip.',
      };
    }
    return {
      mode: 'local-preview',
      syncedAt: tripDoc.updatedAt,
      organizerUid: tripDoc.organizerUid,
      reason: 'Could not reach cloud right now. Check internet and tap Retry.',
    };
  }
}

export async function fetchTripDocument(
  tripId: string
): Promise<FirestoreTripDoc | null> {
  const db = getDb();
  if (db) {
    const docPath = `trips/${tripId}`;
    try {
      const snap = await getDoc(doc(db, 'trips', tripId));
      if (snap.exists()) {
        const data = snap.data() as FirestoreTripDoc;
        if (data.organizerUid && data.updatedAt) {
          knownServerTripMeta.set(tripId, {
            organizerUid: data.organizerUid,
            lastUpdatedAt: data.updatedAt,
          });
        }
        saveLocalLiveCache(data);
        return data;
      }
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.GET, docPath);
      }
      // Fallback to local live cache when offline
    }
  }
  return readLocalLiveCache(tripId);
}

/**
 * Fetches all live trips owned by the authenticated organizer UID
 * (used when signing into Google on a new device to restore backups).
 */
export async function fetchOrganizerTrips(
  organizerUid: string
): Promise<FirestoreTripDoc[]> {
  const db = getDb();
  if (!db || !organizerUid) return [];

  try {
    const q = query(
      collection(db, 'trips'),
      where('organizerUid', '==', organizerUid),
      limit(50)
    );
    const snap = await getDocs(q);
    const docs: FirestoreTripDoc[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as FirestoreTripDoc;
      if (data?.tripId) {
        knownServerTripMeta.set(data.tripId, {
          organizerUid: data.organizerUid || organizerUid,
          lastUpdatedAt: data.updatedAt || Date.now(),
        });
        saveLocalLiveCache(data);
        docs.push(data);
      }
    });
    return docs;
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.LIST, 'trips');
    }
    return [];
  }
}

/**
 * Unauthenticated guest write (Action 2 in firestore.rules):
 * Appends a single expense and advances `updatedAt` monotonically.
 */
export async function submitGuestExpense(
  tripId: string,
  bill: Bill,
  knownUpdatedAt = 0
): Promise<boolean> {
  const db = getDb();
  if (!db || !tripId) return false;

  const serverMeta = knownServerTripMeta.get(tripId);
  const nextUpdatedAt = Math.max(
    Date.now(),
    (serverMeta?.lastUpdatedAt || knownUpdatedAt || 0) + 1
  );

  try {
    await updateDoc(doc(db, 'trips', tripId), {
      expenses: arrayUnion(bill),
      updatedAt: nextUpdatedAt,
    });
    if (serverMeta) {
      knownServerTripMeta.set(tripId, {
        ...serverMeta,
        lastUpdatedAt: nextUpdatedAt,
      });
    }
    return true;
  } catch (error) {
    console.warn('Could not sync guest expense to Firestore:', error);
    return false;
  }
}

/**
 * Unauthenticated guest write (Action 3 in firestore.rules):
 * Flags a transfer as paid ("I Paid") and advances `updatedAt` monotonically.
 */
export async function submitGuestFlagPaid(
  tripId: string,
  transferKey: string,
  knownUpdatedAt = 0
): Promise<boolean> {
  const db = getDb();
  if (!db || !tripId || !transferKey) return false;

  const serverMeta = knownServerTripMeta.get(tripId);
  const nextUpdatedAt = Math.max(
    Date.now(),
    (serverMeta?.lastUpdatedAt || knownUpdatedAt || 0) + 1
  );

  try {
    await updateDoc(doc(db, 'trips', tripId), {
      guestFlaggedTransferKeys: arrayUnion(transferKey),
      updatedAt: nextUpdatedAt,
    });
    if (serverMeta) {
      knownServerTripMeta.set(tripId, {
        ...serverMeta,
        lastUpdatedAt: nextUpdatedAt,
      });
    }
    return true;
  } catch (error) {
    console.warn('Could not sync guest payment flag to Firestore:', error);
    return false;
  }
}

/**
 * Deletes all live shared trips owned by the authenticated organizer UID.
 * Supports App Store & Google Play mandatory in-app cloud data deletion.
 */
export async function deleteAllOrganizerCloudTrips(
  organizerUid: string
): Promise<number> {
  const db = getDb();
  if (!db || !organizerUid) return 0;

  let deletedCount = 0;
  try {
    const q = query(
      collection(db, 'trips'),
      where('organizerUid', '==', organizerUid),
      limit(50)
    );
    const snap = await getDocs(q);
    for (const docSnap of snap.docs) {
      await deleteDoc(docSnap.ref);
      knownServerTripMeta.delete(docSnap.id);
      deletedCount += 1;
    }
    try {
      const raw = window.localStorage.getItem(LOCAL_LIVE_CACHE_KEY);
      if (raw) {
        const map = JSON.parse(raw) as Record<string, FirestoreTripDoc>;
        for (const docSnap of snap.docs) {
          delete map[docSnap.id];
        }
        window.localStorage.setItem(LOCAL_LIVE_CACHE_KEY, JSON.stringify(map));
      }
    } catch {
      // Ignore cache cleanup errors
    }
    return deletedCount;
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.DELETE, 'trips');
    }
    throw error;
  }
}

/**
 * Real-time listener for a single live-shared or joined trip document.
 * Immediately reflects friend expense additions and payment flags while the app is open.
 */
export function subscribeToTripDocument(
  tripId: string,
  onUpdate: (docData: FirestoreTripDoc) => void
): () => void {
  const db = getDb();
  if (!db || !tripId || !/^[a-zA-Z0-9_-]{6,64}$/.test(tripId)) {
    return () => {};
  }

  return onSnapshot(
    doc(db, 'trips', tripId),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as FirestoreTripDoc;
      if (!data?.tripId) return;
      knownServerTripMeta.set(data.tripId, {
        organizerUid: data.organizerUid || '',
        lastUpdatedAt: data.updatedAt || 0,
      });
      saveLocalLiveCache(data);
      onUpdate(data);
    },
    (error) => {
      if (import.meta.env.DEV) {
        console.warn('Live trip listener paused:', error?.message || error);
      }
    }
  );
}

/**
 * Stores a native mobile FCM token strictly under `/users/{uid}/devices/{deviceId}`
 * so device tokens are never exposed inside public `/trips/{tripId}` documents.
 */
export async function saveUserDevicePushToken(
  uid: string,
  token: string,
  platform: 'android' | 'ios',
  enabled = true
): Promise<boolean> {
  const db = getDb();
  if (!db || !uid || !token || token.length < 16) return false;
  const deviceId = getSafeDeviceIdFromToken(token);
  const path = `users/${uid}/devices/${deviceId}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'devices', deviceId),
      {
        token: token.slice(0, 4096),
        platform,
        enabled,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
    return true;
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    return false;
  }
}

export async function removeUserDevicePushToken(
  uid: string,
  token: string
): Promise<void> {
  const db = getDb();
  if (!db || !uid || !token) return;
  const deviceId = getSafeDeviceIdFromToken(token);
  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', deviceId));
  } catch {
    // Ignore cleanup errors when offline or already removed
  }
}
