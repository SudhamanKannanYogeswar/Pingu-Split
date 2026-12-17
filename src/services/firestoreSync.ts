import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  setDoc,
  Firestore,
} from 'firebase/firestore';
import { firebaseConfig, isFirebaseConfigured } from '../config/firebaseConfig';
import { FirestoreTripDoc, Group, PinguState } from '../types/pingu';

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

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;
let connectionTested = false;

function getAppInstance(): FirebaseApp | null {
  if (!isFirebaseConfigured()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

function getAuthInstance(): Auth | null {
  const app = getAppInstance();
  if (!app) return null;
  if (!cachedAuth) {
    cachedAuth = getAuth(app);
  }
  return cachedAuth;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = getAuthInstance()?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function getDb(): Firestore | null {
  const app = getAppInstance();
  if (!app) {
    return null;
  }
  if (!cachedDb) {
    cachedDb = firebaseConfig.firestoreDatabaseId
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
  }
  if (!connectionTested) {
    connectionTested = true;
    void testConnection(cachedDb);
  }
  return cachedDb;
}

async function testConnection(db: Firestore): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function buildTripDocument(group: Group, state: PinguState): FirestoreTripDoc {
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

  return {
    tripId: group.id,
    name: group.name.slice(0, 80),
    icon: (group.icon || 'receipt_long').slice(0, 40),
    updatedAt: Date.now(),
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
): Promise<{ mode: 'firestore' | 'local-preview'; syncedAt: number }> {
  const tripDoc = buildTripDocument(group, state);
  saveLocalLiveCache(tripDoc);

  const db = getDb();
  if (!db) {
    return { mode: 'local-preview', syncedAt: tripDoc.updatedAt };
  }

  const docPath = `trips/${tripDoc.tripId}`;
  try {
    await setDoc(doc(db, 'trips', tripDoc.tripId), tripDoc);
    return { mode: 'firestore', syncedAt: tripDoc.updatedAt };
  } catch (error) {
    if (isPermissionError(error)) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
    return { mode: 'local-preview', syncedAt: tripDoc.updatedAt };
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
