/**
 * Pingu: Easy Bill & UPI Split — Firebase Project Configuration
 *
 * Provisioned Firebase Project: pingu-split (Project #786260870406)
 * Storage Bucket (kept unused for receipt images to stay $0 free): pingu-split.firebasestorage.app
 *
 * Config values are loaded from the provisioned firebase-applet-config.json
 * and can optionally be overridden via VITE_FIREBASE_* environment variables.
 */
import firebaseAppletConfig from '../../firebase-applet-config.json';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseAppletConfig.apiKey,
  authDomain: firebaseAppletConfig.authDomain,
  projectId: firebaseAppletConfig.projectId,
  storageBucket: firebaseAppletConfig.storageBucket,
  messagingSenderId: firebaseAppletConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseAppletConfig.appId,
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ||
    firebaseAppletConfig.measurementId ||
    '',
  firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId,
};

export function isFirebaseConfigured(): boolean {
  return (
    Boolean(firebaseConfig.projectId) &&
    Boolean(firebaseConfig.apiKey) &&
    !firebaseConfig.apiKey.startsWith('PASTE_') &&
    Boolean(firebaseConfig.appId) &&
    !firebaseConfig.appId.startsWith('PASTE_')
  );
}
