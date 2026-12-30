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

/**
 * Recursively removes `undefined` object properties (and replaces non-finite numbers)
 * so Firestore SDK never throws `Unsupported field value: undefined`.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (typeof v === 'number' && !Number.isFinite(v)) {
        out[k] = 0;
        continue;
      }
      out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

function getFirestoreErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: string }).code || '').toLowerCase();
  }
  return '';
}

function describeFirestoreError(error: unknown, fallback: string): string {
  const code = getFirestoreErrorCode(error);
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (code === 'permission-denied' || msg.includes('permission') || msg.includes('insufficient')) {
    return 'Permission denied by cloud rules. Make sure this trip belongs to your signed-in account.';
  }
  if (code === 'unauthenticated' || msg.includes('unauthenticated')) {
    return 'Live sync session expired. Tap Retry to reconnect.';
  }
  if (code === 'invalid-argument' || msg.includes('unsupported field value')) {
    return 'One of the trip fields could not be synced. Tap Retry after checking bill details.';
  }
  if (code === 'resource-exhausted' || msg.includes('quota')) {
    return 'Cloud sync quota reached for today. Your data stays safe on this device.';
  }
  if (code === 'failed-precondition') {
    return 'Cloud database setup is incomplete. Check Firebase Firestore rules/database.';
  }
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch')
  ) {
    return 'No internet connection to reach cloud right now. Check connection and tap Retry.';
  }
  if (import.meta.env.DEV) {
    console.warn('Firestore sync error detail:', code || msg, error);
  }
  return fallback;
}

export function mergeTripDocsForPublish(
  localDoc: FirestoreTripDoc,
  remoteDoc: FirestoreTripDoc
): FirestoreTripDoc {
  const localBillIds = new Set((localDoc.expenses || []).map((b) => b.id));
  const remoteGuestBills = (remoteDoc.expenses || []).filter(
    (b) => b && b.id && !localBillIds.has(b.id) && b.addedByGuest
  );
  const mergedExpenses = [...remoteGuestBills, ...(localDoc.expenses || [])].slice(0, 150);

  const mergedPaidKeys = Array.from(
    new Set([...(localDoc.paidTransferKeys || [])])
  ).slice(0, 200);
  const paidSet = new Set(mergedPaidKeys);

  const mergedFlaggedKeys = Array.from(
    new Set([
      ...(localDoc.guestFlaggedTransferKeys || []),
      ...(remoteDoc.guestFlaggedTransferKeys || []),
    ])
  )
    .filter((k) => {
      const base = k.split('#')[0];
      return !paidSet.has(k) && !paidSet.has(base);
    })
    .slice(0, 200);

  const nextUpdatedAt = Math.max(Date.now(), (remoteDoc.updatedAt || 0) + 1);

  return stripUndefined({
    ...localDoc,
    expenses: mergedExpenses,
    paidTransferKeys: mergedPaidKeys,
    guestFlaggedTransferKeys: mergedFlaggedKeys,
    updatedAt: nextUpdatedAt,
  });
}

export function buildTripDocument(
  group: Group,
  state: PinguState,
  organizerUid: string
): FirestoreTripDoc {
  const members = state.friends
    .filter((f) => group.memberIds.includes(f.id))
    .slice(0, 30)
    .map((f) => ({
      id: String(f.id || '').slice(0, 80),
      name: String(f.name || 'Member').slice(0, 80),
      upiId: String(f.upiId || '').slice(0, 120),
    }))
    .filter((f) => f.id.length > 0);

  const expenses = state.bills
    .filter((b) => b.groupId === group.id)
    .slice(0, 150)
    .map((b) => stripUndefined(b));
  const paidTransferKeys = state.paidTransferKeys
    .filter((k) => typeof k === 'string' && k.startsWith(`${group.id}:`))
    .slice(0, 200);
  const guestFlaggedTransferKeys = state.guestFlaggedTransferKeys
    .filter((k) => typeof k === 'string' && k.startsWith(`${group.id}:`))
    .slice(0, 200);

  const serverMeta = knownServerTripMeta.get(group.id);
  const updatedAt = Math.max(Date.now(), (serverMeta?.lastUpdatedAt || 0) + 1);
  const safeName = (group.name || 'Trip').trim().slice(0, 80) || 'Trip';
  const safeIcon = (group.icon || 'receipt_long').trim().slice(0, 40) || 'receipt_long';

  return stripUndefined({
    tripId: group.id,
    organizerUid: (group.organizerUid || organizerUid).slice(0, 128),
    name: safeName,
    icon: safeIcon,
    updatedAt,
    friends: members,
    expenses,
    paidTransferKeys,
    guestFlaggedTransferKeys,
  });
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
  const code = getFirestoreErrorCode(error);
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return code === 'permission-denied' || msg.includes('permission') || msg.includes('insufficient');
}

export async function syncTripDocument(
  group: Group,
  state: PinguState,
  options?: { mergeRemoteFirst?: boolean }
): Promise<{
  mode: 'firestore' | 'local-preview';
  syncedAt: number;
  organizerUid: string;
  ownerMismatch?: boolean;
  mergedRemoteDoc?: FirestoreTripDoc;
  reason?: string;
}> {
  // Silent Anonymous Auth ensures organizerUid is always available when syncing live trips
  const uid = await ensureAnonymousAuth();
  const effectiveUid = group.organizerUid || uid || 'local-device';
  let tripDoc = buildTripDocument(group, state, effectiveUid);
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

  let remoteDoc: FirestoreTripDoc | null = null;
  const shouldCheckRemote =
    Boolean(options?.mergeRemoteFirst) || !knownServerTripMeta.has(tripDoc.tripId);

  if (shouldCheckRemote) {
    try {
      const snap = await getDoc(doc(db, 'trips', tripDoc.tripId));
      if (snap.exists()) {
        remoteDoc = snap.data() as FirestoreTripDoc;
        if (remoteDoc?.organizerUid && remoteDoc?.updatedAt) {
          knownServerTripMeta.set(tripDoc.tripId, {
            organizerUid: remoteDoc.organizerUid,
            lastUpdatedAt: remoteDoc.updatedAt,
          });
        }
      } else {
        knownServerTripMeta.delete(tripDoc.tripId);
      }
    } catch (error) {
      if (import.meta.env.DEV) {
        console.warn('Pre-publish remote read skipped:', getFirestoreErrorCode(error) || error);
      }
    }
  }

  const serverMeta = knownServerTripMeta.get(tripDoc.tripId);
  const remoteOwnerUid =
    remoteDoc?.organizerUid && remoteDoc.organizerUid !== 'local-device'
      ? remoteDoc.organizerUid
      : serverMeta?.organizerUid && serverMeta.organizerUid !== 'local-device'
      ? serverMeta.organizerUid
      : '';

  if (remoteOwnerUid && remoteOwnerUid !== uid) {
    return {
      mode: 'local-preview',
      syncedAt: tripDoc.updatedAt,
      organizerUid: remoteOwnerUid,
      ownerMismatch: true,
      reason:
        'This live link belongs to a different account session. Sign in with that account or create a fresh live link.',
    };
  }

  // If the doc already exists remotely, merge guest additions & payment flags BEFORE writing
  // so cold-boot organizer syncs never wipe out friend updates.
  let mergedRemoteDoc: FirestoreTripDoc | undefined;
  if (remoteDoc) {
    const localBillIds = new Set((tripDoc.expenses || []).map((b) => b.id));
    const hasNewRemoteGuestBills = (remoteDoc.expenses || []).some(
      (b) => b && b.id && !localBillIds.has(b.id) && b.addedByGuest
    );
    const paidSet = new Set(tripDoc.paidTransferKeys || []);
    const localFlagSet = new Set(tripDoc.guestFlaggedTransferKeys || []);
    const hasNewRemoteFlags = (remoteDoc.guestFlaggedTransferKeys || []).some((k) => {
      const base = k.split('#')[0];
      return !paidSet.has(k) && !paidSet.has(base) && !localFlagSet.has(k);
    });

    tripDoc = mergeTripDocsForPublish(tripDoc, remoteDoc);
    if (hasNewRemoteGuestBills || hasNewRemoteFlags) {
      mergedRemoteDoc = tripDoc;
    }
  }

  // Ensure the published document carries the active authenticated UID, not 'local-device' or stale UID
  // when creating a fresh server doc.
  tripDoc.organizerUid = uid.slice(0, 128);
  tripDoc.updatedAt = Math.max(Date.now(), (serverMeta?.lastUpdatedAt || 0) + 1, tripDoc.updatedAt);

  try {
    await setDoc(doc(db, 'trips', tripDoc.tripId), stripUndefined(tripDoc));
    knownServerTripMeta.set(tripDoc.tripId, {
      organizerUid: tripDoc.organizerUid,
      lastUpdatedAt: tripDoc.updatedAt,
    });
    saveLocalLiveCache(tripDoc);
    return {
      mode: 'firestore',
      syncedAt: tripDoc.updatedAt,
      organizerUid: tripDoc.organizerUid,
      mergedRemoteDoc,
    };
  } catch (error) {
    if (import.meta.env.DEV) {
      console.error('Live trip publish failed:', getFirestoreErrorCode(error), error);
    }
    return {
      mode: 'local-preview',
      syncedAt: tripDoc.updatedAt,
      organizerUid: tripDoc.organizerUid,
      ownerMismatch: isPermissionError(error) && Boolean(remoteOwnerUid && remoteOwnerUid !== uid),
      reason: describeFirestoreError(
        error,
        'Could not reach cloud right now. Check internet and tap Retry.'
      ),
    };
  }
}

export type FetchTripResult =
  | { status: 'ok'; source: 'cloud' | 'cache'; doc: FirestoreTripDoc }
  | { status: 'not-found' }
  | { status: 'error'; reason: string };

export async function fetchTripDocumentWithStatus(
  tripId: string
): Promise<FetchTripResult> {
  const db = getDb();
  if (!tripId || !/^[a-zA-Z0-9_-]{6,64}$/.test(tripId)) {
    return { status: 'not-found' };
  }
  if (db) {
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
        return { status: 'ok', source: 'cloud', doc: data };
      }
      return { status: 'not-found' };
    } catch (error) {
      const cached = readLocalLiveCache(tripId);
      if (cached) {
        return { status: 'ok', source: 'cache', doc: cached };
      }
      return {
        status: 'error',
        reason: describeFirestoreError(
          error,
          'Could not reach the live trip right now. Check your internet and tap Retry.'
        ),
      };
    }
  }
  const cached = readLocalLiveCache(tripId);
  if (cached) {
    return { status: 'ok', source: 'cache', doc: cached };
  }
  return { status: 'error', reason: 'Cloud sync is unavailable on this build.' };
}

export async function fetchTripDocument(
  tripId: string
): Promise<FirestoreTripDoc | null> {
  const res = await fetchTripDocumentWithStatus(tripId);
  return res.status === 'ok' ? res.doc : null;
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

export interface GuestWriteResult {
  ok: boolean;
  error?: string;
  updatedAt?: number;
}

/**
 * Unauthenticated guest write (Action 2 in firestore.rules):
 * Appends a single expense and advances `updatedAt` monotonically.
 * Retries once after refreshing `updatedAt` if another update raced ahead.
 */
export async function submitGuestExpense(
  tripId: string,
  bill: Bill,
  knownUpdatedAt = 0
): Promise<GuestWriteResult> {
  const db = getDb();
  if (!db || !tripId) {
    return { ok: false, error: 'Cloud sync is unavailable on this build.' };
  }

  const cleanBill = stripUndefined(bill);
  const runWrite = async (baseUpdatedAt: number): Promise<number> => {
    const nextUpdatedAt = Math.max(Date.now(), baseUpdatedAt + 1);
    await updateDoc(doc(db, 'trips', tripId), {
      expenses: arrayUnion(cleanBill),
      updatedAt: nextUpdatedAt,
    });
    return nextUpdatedAt;
  };

  const serverMeta = knownServerTripMeta.get(tripId);
  const initialBase = Math.max(serverMeta?.lastUpdatedAt || 0, knownUpdatedAt || 0);

  try {
    const nextUpdatedAt = await runWrite(initialBase);
    knownServerTripMeta.set(tripId, {
      organizerUid: serverMeta?.organizerUid || '',
      lastUpdatedAt: nextUpdatedAt,
    });
    return { ok: true, updatedAt: nextUpdatedAt };
  } catch (error) {
    // Retry once after fetching latest server `updatedAt` (handles clock skew / concurrent guest write)
    try {
      const snap = await getDoc(doc(db, 'trips', tripId));
      if (!snap.exists()) {
        return {
          ok: false,
          error: 'This live trip is no longer online. Ask the organizer to turn on Share Live Web Link.',
        };
      }
      const fresh = snap.data() as FirestoreTripDoc;
      const freshUpdatedAt = fresh.updatedAt || 0;
      const nextUpdatedAt = await runWrite(Math.max(initialBase, freshUpdatedAt));
      knownServerTripMeta.set(tripId, {
        organizerUid: fresh.organizerUid || serverMeta?.organizerUid || '',
        lastUpdatedAt: nextUpdatedAt,
      });
      return { ok: true, updatedAt: nextUpdatedAt };
    } catch (retryError) {
      if (import.meta.env.DEV) {
        console.warn('Could not sync guest expense to Firestore:', getFirestoreErrorCode(retryError), error, retryError);
      }
      return {
        ok: false,
        error: describeFirestoreError(
          retryError,
          'Could not save expense to live trip right now. Check internet and try again.'
        ),
      };
    }
  }
}

/**
 * Unauthenticated guest write (Action 3 in firestore.rules):
 * Flags a transfer as paid ("I Paid") and advances `updatedAt` monotonically.
 * Retries once after refreshing `updatedAt` if another update raced ahead.
 */
export async function submitGuestFlagPaid(
  tripId: string,
  transferKey: string,
  knownUpdatedAt = 0
): Promise<GuestWriteResult> {
  const db = getDb();
  if (!db || !tripId || !transferKey) {
    return { ok: false, error: 'Cloud sync is unavailable on this build.' };
  }

  const runWrite = async (baseUpdatedAt: number): Promise<number> => {
    const nextUpdatedAt = Math.max(Date.now(), baseUpdatedAt + 1);
    await updateDoc(doc(db, 'trips', tripId), {
      guestFlaggedTransferKeys: arrayUnion(transferKey),
      updatedAt: nextUpdatedAt,
    });
    return nextUpdatedAt;
  };

  const serverMeta = knownServerTripMeta.get(tripId);
  const initialBase = Math.max(serverMeta?.lastUpdatedAt || 0, knownUpdatedAt || 0);

  try {
    const nextUpdatedAt = await runWrite(initialBase);
    knownServerTripMeta.set(tripId, {
      organizerUid: serverMeta?.organizerUid || '',
      lastUpdatedAt: nextUpdatedAt,
    });
    return { ok: true, updatedAt: nextUpdatedAt };
  } catch (error) {
    try {
      const snap = await getDoc(doc(db, 'trips', tripId));
      if (!snap.exists()) {
        return {
          ok: false,
          error: 'This live trip is no longer online. Ask the organizer to turn on Share Live Web Link.',
        };
      }
      const fresh = snap.data() as FirestoreTripDoc;
      const nextUpdatedAt = await runWrite(Math.max(initialBase, fresh.updatedAt || 0));
      knownServerTripMeta.set(tripId, {
        organizerUid: fresh.organizerUid || serverMeta?.organizerUid || '',
        lastUpdatedAt: nextUpdatedAt,
      });
      return { ok: true, updatedAt: nextUpdatedAt };
    } catch (retryError) {
      if (import.meta.env.DEV) {
        console.warn('Could not sync guest payment flag to Firestore:', getFirestoreErrorCode(retryError), error, retryError);
      }
      return {
        ok: false,
        error: describeFirestoreError(
          retryError,
          'Could not notify organizer right now. Check internet and try again.'
        ),
      };
    }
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
  onUpdate: (docData: FirestoreTripDoc) => void,
  onError?: (reason: string) => void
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
        console.warn('Live trip listener paused:', getFirestoreErrorCode(error), error?.message || error);
      }
      onError?.(
        describeFirestoreError(
          error,
          'Live updates paused — check your connection.'
        )
      );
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
