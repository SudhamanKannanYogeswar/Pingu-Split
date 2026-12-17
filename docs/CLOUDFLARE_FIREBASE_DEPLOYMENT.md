# Pingu: Easy Bill & UPI Split — Cloudflare Pages & Firebase Deployment Checklist

## 1. Firebase Project Setup (`pingu-split` / #786260870406)
1. Firestore database `ai-studio-281181e5-a768-45a7-ad82-04de39a80efd` and Web config are provisioned in `firebase-applet-config.json` and wired into `src/config/firebaseConfig.ts` and `public/guest/index.html`.
2. Keep **Firebase Storage** (`pingu-split.firebasestorage.app`) unused — receipt images stay 100% local on-device.
3. `firestore.rules` restricts single-document access to `trips/{tripId}` (blocking collection listing and shadow fields).
4. In **Firebase Console → Authentication → Settings → Authorized Domains**, add your Cloudflare Pages custom subdomain (`pingusplit.untoldopinion.com`) and `*.pages.dev`.

## 2. Cloudflare Pages Hosting (`public/guest/index.html`)
1. Create a Cloudflare Pages project connected to your repo or upload the `public/guest` folder directly (`wrangler pages deploy public/guest --project-name=pingu-guest`).
2. Attach custom domain: **`pingusplit.untoldopinion.com`** in **Cloudflare Pages → Custom Domains**.
3. Copy `public/.well-known/assetlinks.json` to `public/guest/.well-known/assetlinks.json` and add a Cloudflare `_redirects` rule:
   ```
   /trip/*  /index.html  200
   ```
4. Replace `REPLACE_WITH_PLAY_CONSOLE_APP_SIGNING_SHA256_FINGERPRINT` in `.well-known/assetlinks.json` with your Google Play App Signing SHA-256 certificate so Android App Links open Pingu directly when installed.

## 3. Single-Document Firestore Schema (`trips/{tripId}`)
Each shared trip syncs as **1 document** (~2–5 KB JSON) with zero subcollections so every guest page open costs **1 Firestore read**:
- `tripId`: string
- `name`: string
- `icon`: string
- `updatedAt`: epoch ms
- `friends`: `[{ id, name, upiId }]`
- `expenses`: `[Bill]`
- `paidTransferKeys`: `["tripId:fromId->toId"]`
- `guestFlaggedTransferKeys`: `["tripId:fromId->toId"]`
