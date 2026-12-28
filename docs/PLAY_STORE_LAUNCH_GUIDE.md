# Pingu: Easy Bill & UPI Split — Android Play Store Launch Guide

This project already gives you the complete React + Vite + PWA app and the Cloudflare Pages Guest Web View (`public/guest/index.html`). To publish **Pingu** on the Google Play Store as an Android `.aab` (Android App Bundle), follow these steps one by one:

---

## Step 1: Firebase Setup (`pingu-split`) — Provisioned
Cloud Firestore (`ai-studio-281181e5-a768-45a7-ad82-04de39a80efd`) and hardened `firestore.rules` are provisioned on project **`pingu-split`** and wired in `firebase-applet-config.json` and `public/guest/index.html`.
- Your registered Android app **`com.pingusplit.app`**: download `google-services.json` from Firebase Console → Project Settings → Your apps → Android (`com.pingusplit.app`) and place it in `android/app/google-services.json` once you add the Android wrapper below.

---

## Step 2: Wrap This Codebase for Android (Choose One Path)

### Option A — Capacitor (Recommended for Play Store + Native Android Features)
Capacitor packages the exact `dist/` output of this React + Vite app into a real Android Studio project (`android/`), and lets you add native Android plugins for **AdMob**, **Google ML Kit OCR**, and **`NotificationListenerService`** (Magic Auto-Settle). `capacitor.config.json` is already pre-configured for **`com.pingusplit.app`**:
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap open android
```
Optional native plugins to install inside the Capacitor project before Play Store submission:
- `@capacitor-community/admob` — already wired in `src/config/admobConfig.ts` (`ca-app-pub-7279678697929131~9542340601` / banner `ca-app-pub-7279678697929131/3990631026`). Add this inside `android/app/src/main/AndroidManifest.xml` under `<application>`:
  ```xml
  <meta-data
    android:name="com.google.android.gms.ads.APPLICATION_ID"
    android:value="ca-app-pub-7279678697929131~9542340601" />
  ```
- `@capacitor-mlkit/text-recognition` (on-device Google ML Kit receipt OCR)
- Custom Android `NotificationListenerService` plugin (strictly on-device UPI alert matching)

### Option B — Trusted Web Activity / Bubblewrap (Fastest, Zero Native Code)
If you want to launch first without native notification listening:
1. Deploy this main web app + `public/guest/` to Cloudflare Pages (HTTPS).
2. Run Bubblewrap against your deployed `manifest.webmanifest`:
   ```bash
   npx @bubblewrap/cli init --manifest https://pingusplit.untoldopinion.com/manifest.webmanifest
   npx @bubblewrap/cli build
   ```
3. Bubblewrap outputs a signed `.aab` ready for Play Console.

---

## Step 3: Host Guest Web View & Privacy Policy on Cloudflare Pages
1. Deploy `public/guest/` to Cloudflare Pages (`pingusplit.untoldopinion.com`).
2. Copy `public/privacy.html` so your Privacy Policy URL (`https://pingusplit.untoldopinion.com/privacy.html`) is live—Google Play Console requires a public Privacy Policy URL.
3. Update `public/guest/.well-known/assetlinks.json` with your Play Console **App Signing SHA-256** fingerprint so Android App Links open `https://pingusplit.untoldopinion.com/trip/...` directly inside the installed Pingu app.

---

## Step 4: Google Play Console Submission Checklist
- **App Name (28/30):** `Pingu: Easy Bill & UPI Split`
- **Short Description (78/80):** `Free group expense & trip splitter. No login needed, receipt scan & UPI cards.`
- **Home Screen Icon Label:** `Pingu`
- **Privacy Policy URL:** `https://pingusplit.untoldopinion.com/privacy.html`
- **Account Deletion URL (Data Safety):** `https://pingusplit.untoldopinion.com/delete-account.html`
- **Terms of Use URL:** `https://pingusplit.untoldopinion.com/terms.html`
- **Data Safety Form:**
  - Account creation: **Not required** (zero login).
  - Receipt/payment photos: **Processed ephemerally on-device** (not collected or uploaded).
  - Shared trip JSON (optional Live Link): **User-initiated opt-in only** (`trips/{tripId}`).
  - Ads: Declare AdMob Advertising ID usage if AdMob SDK is enabled.
- **Release Format:** Build signed `.aab` in Android Studio (**Build → Generate Signed Bundle / APK → Android App Bundle**) and upload to **Internal Testing → Closed Testing → Production**.

---

## Step 5: Automated Pre-Launch Security & Store Compliance Audit
Every PR and release push to `main` runs **`.github/workflows/playstore-audit.yml`**, which checks TypeScript types, ESLint + Firestore rules, production build, dependency advisories, and **`scripts/playstore-audit.mjs`**.

Run locally anytime:
```bash
npm run audit:playstore          # Full checklist report
npm run audit:playstore:strict   # Exits non-zero if any launch blocker fails
```

For deeper AI-agent-led reviews on your local machine before submitting:
```bash
# Cloudflare security audit skill
npx skills add https://github.com/cloudflare/security-audit-skill --skill security-audit

# App Store & Google Play compliance playbook
# Reference / clone locally: https://github.com/mjmirza/app-store-compliance
```
See **`docs/PLAY_STORE_AUDIT_REPORT.md`** for the latest audit findings, fixes already applied, external blockers remaining before submission, and optional UX cleanup items.

---

## Step 6: Push Notifications & SHA-1 / SHA-256 Reference
Push notifications are **not enabled yet** in Pingu (currently only in-app toasts and live trip link syncing exist).

- **Do you need SHA-1 or SHA-256 for push notifications (FCM)?**
  - **No, not for basic push notifications itself.** Android FCM uses `android/app/google-services.json` and the Android 13+ `POST_NOTIFICATIONS` permission.
- **Where you DO need SHA-1 and SHA-256:**
  - **SHA-1** → Required for **Google Sign-In** on native Android. Add both your **local debug/upload SHA-1** and **Play Console App Signing SHA-1** inside *Firebase Console → Project Settings → Your apps → Android (`com.pingusplit.app`)*.
  - **SHA-256** → Required for **Android App Links** (`public/.well-known/assetlinks.json` and `public/guest/.well-known/assetlinks.json`) so `https://pingusplit.untoldopinion.com/trip/...` opens directly in the app. Also recommended in Firebase Console alongside SHA-1.
- **What is needed when you are ready to enable real push notifications:**
  1. **Android (Capacitor):** Install `@capacitor/push-notifications`, place `google-services.json` in `android/app/`, and request notification permission.
  2. **Web (PWA):** Generate a **Web Push VAPID key** in *Firebase Console → Project Settings → Cloud Messaging → Web Push certificates* and add a `firebase-messaging-sw.js` worker.
  3. **Sending server:** Send messages from a trusted backend or Firebase Cloud Function (never from client code), so device tokens and FCM credentials stay secure.


