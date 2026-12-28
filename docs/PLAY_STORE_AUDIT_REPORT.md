# PinguSplit — Security, Google Play Compliance & UX Launch Audit

**Status:** All code, security, legal policy, hygiene, and UX items we can fix inside this repository are **now complete**. Only **external console/keystore actions** (Play Console signing key, Android Studio `.aab` build, and Google Cloud API key restriction) remain before publishing to Google Play.

Run anytime:
```bash
npm run audit:playstore          # Full checklist report
npm run audit:playstore:strict   # Exits non-zero if any launch blocker fails
```

---

## Completed in This Repo
- **Legal & Store Policy Pages (`sudruk02@gmail.com`, `pingusplit.untoldopinion.com`):**
  - `public/privacy.html` & `public/guest/privacy.html` — complete Google Play & App Store Privacy Policy (local-first storage, on-device OCR, optional Firebase Auth/Firestore live links, AdMob/ATT consent, security/retention, children under 13, contact email, and removed unimplemented notification-listener claims).
  - `public/delete-account.html` & `public/guest/delete-account.html` — dedicated public **Account & Data Deletion** URL required by Google Play Data Safety.
  - `public/terms.html` & `public/guest/terms.html` — public **Terms of Use** clarifying Pingu does not process payments or hold funds.
  - Linked all three pages from the in-app Settings Privacy modal and the Guest Web View footer.
- **Security & Real-Money Safety:**
  - Neutralized CSV formula injection and escaped every cell in `src/utils/qrAndCardExport.ts`.
  - Stopped fabricating default `name@okaxis` UPI IDs when omitted (`src/hooks/usePinguStore.ts`).
  - Replaced predictable timestamp group IDs with random `crypto.getRandomValues` entropy.
  - Stripped email/provider PII from `handleFirestoreError()` logs and thrown errors (`src/services/firestoreSync.ts`).
  - Added strict URL scheme allowlist to `openExternalUriSafe()` (`src/utils/mobileFeedback.ts`).
  - Hardened guest expense input lengths, decimal amounts, finite bounds, and UPI validation (`public/guest/index.html`).
  - Gated AdMob `isTesting` mode via `import.meta.env.DEV || import.meta.env.VITE_ADMOB_TESTING === 'true'`.
  - Added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` to `public/_headers`, plus disabled `x-powered-by` in `server.ts`.
- **Build Hygiene & UX Cleanup:**
  - Removed all 22 unused dev attachment files from `public/assets/aistudio/` (no longer bundled into `dist/`, Cloudflare, PWA precache, or `.aab`).
  - Removed unused `@google/genai` dependency from `package.json`.
  - Removed deprecated `"bundledWebRuntime"` from `capacitor.config.json`.
  - Removed leftover sample-receipt filename hijack in `AddSplitBill.tsx`.
  - Replaced misleading screenshot auto-Paid flip in `AutoSettleModal` with honest local preview + manual confirm.
  - Added inline confirmation before `Clear All Data` in Settings.
  - Cleaned up `"Ad · Stats"` / `"Ad · Insights"` / technical IDs / jargon labels across the UI.

## What You Need to Complete Externally (Store Consoles & Local Build)
1. **Build the Android `.aab` (requires Android Studio + your private upload keystore):**
   - Run `npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor-community/admob`, then `npm run build && npx cap add android && npx cap open android` (steps in `docs/PLAY_STORE_LAUNCH_GUIDE.md`).
2. **Share Your Signing Fingerprint so App Links Verify:**
   - Upload your first `.aab` to Google Play Internal Testing, then copy **App Signing SHA-256** from *Play Console → Release → Setup → App integrity*.
   - Replace `REPLACE_WITH_PLAY_CONSOLE_APP_SIGNING_SHA256_FINGERPRINT` in both `public/.well-known/assetlinks.json` and `public/guest/.well-known/assetlinks.json` (or send it to me and I'll update both files).
   - For iOS later, replace `TEAM_ID.com.pingusplit.app` in `public/.well-known/apple-app-site-association`.
3. **Restrict Your Firebase Web API Key (Google Cloud Console):**
   - Restrict by HTTP referrer (`pingusplit.untoldopinion.com/*` and your Firebase Auth domain) and allowed APIs.
4. **Paste These URLs into Google Play Console:**
   - **Privacy Policy URL:** `https://pingusplit.untoldopinion.com/privacy.html`
   - **Account Deletion URL (Data Safety):** `https://pingusplit.untoldopinion.com/delete-account.html`
   - **Terms URL:** `https://pingusplit.untoldopinion.com/terms.html`
