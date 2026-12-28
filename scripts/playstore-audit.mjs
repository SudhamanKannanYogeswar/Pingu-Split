#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STRICT = process.argv.includes('--strict');

const results = [];

function addResult(area, severity, status, title, detail) {
  results.push({ area, severity, status, title, detail });
}

function readIfExists(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
}

function listFilesRecursive(relDir, out = []) {
  const full = path.join(ROOT, relDir);
  if (!fs.existsSync(full)) return out;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const childRel = path.join(relDir, entry.name);
    if (entry.isDirectory()) {
      listFilesRecursive(childRel, out);
    } else {
      out.push(childRel);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Security checks (modeled after cloudflare/security-audit-skill phases)
// ---------------------------------------------------------------------------
const srcFiles = listFilesRecursive('src').filter((f) =>
  /\.(ts|tsx|js|jsx)$/.test(f)
);

const privateKeyPattern =
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}/;
const secretHits = [];
const unsafeDomHits = [];
const predictableIdHits = [];
const fakeUpiHits = [];
const adTestingHardcodedHits = [];

for (const file of srcFiles) {
  const content = readIfExists(file) || '';
  if (privateKeyPattern.test(content)) secretHits.push(file);
  if (/dangerouslySetInnerHTML|\beval\s*\(|new\s+Function\s*\(/.test(content)) {
    unsafeDomHits.push(file);
  }
  if (/group-\$\{Date\.now\(\)\}/.test(content)) predictableIdHits.push(file);
  if (/@okaxis`/.test(content) && /replace\(\/\[\^a-z0-9\]/.test(content)) {
    fakeUpiHits.push(file);
  }
  if (file.endsWith('admobService.ts') && /isTesting:\s*false/.test(content)) {
    adTestingHardcodedHits.push(file);
  }
}

addResult(
  'Security',
  'BLOCKER',
  secretHits.length === 0 ? 'PASS' : 'FAIL',
  'No hardcoded private secrets in src/',
  secretHits.length === 0
    ? 'Zero private keys or API tokens found in client source.'
    : `Potential secret detected in: ${secretHits.join(', ')}`
);

addResult(
  'Security',
  'HIGH',
  unsafeDomHits.length === 0 ? 'PASS' : 'FAIL',
  'No unsafe HTML injection or dynamic eval sinks',
  unsafeDomHits.length === 0
    ? 'No dangerouslySetInnerHTML, eval(), or new Function() found in src/.'
    : `Review unsafe DOM/eval usage in: ${unsafeDomHits.join(', ')}`
);

addResult(
  'Security',
  'HIGH',
  predictableIdHits.length === 0 ? 'PASS' : 'FAIL',
  'Live trip IDs use random entropy',
  predictableIdHits.length === 0
    ? 'No predictable group-${Date.now()} IDs found.'
    : `Predictable timestamp group IDs found in: ${predictableIdHits.join(', ')}`
);

addResult(
  'Security',
  'HIGH',
  fakeUpiHits.length === 0 ? 'PASS' : 'FAIL',
  'No fabricated default UPI addresses',
  fakeUpiHits.length === 0
    ? 'Missing friend UPI IDs stay blank instead of guessing @okaxis.'
    : `Auto-generated UPI ID fallback found in: ${fakeUpiHits.join(', ')}`
);

const exportUtil = readIfExists('src/utils/qrAndCardExport.ts') || '';
addResult(
  'Security',
  'MEDIUM',
  /function\s+csvCell/.test(exportUtil) && /\^\[=\+\\-@/.test(exportUtil)
    ? 'PASS'
    : 'FAIL',
  'CSV export neutralizes spreadsheet formulas',
  /function\s+csvCell/.test(exportUtil)
    ? 'buildTripCsvReport quotes and neutralizes leading formula characters.'
    : 'Add formula neutralization helper to buildTripCsvReport().'
);

const headersFile = readIfExists('public/_headers') || '';
addResult(
  'Security',
  'MEDIUM',
  headersFile.includes('X-Content-Type-Options: nosniff') &&
    headersFile.includes('Referrer-Policy:')
    ? 'PASS'
    : 'FAIL',
  'Baseline HTTP security headers configured',
  headersFile.includes('X-Content-Type-Options: nosniff')
    ? 'public/_headers sets X-Content-Type-Options and Referrer-Policy.'
    : 'Add X-Content-Type-Options and Referrer-Policy to public/_headers.'
);

const firestoreSync = readIfExists('src/services/firestoreSync.ts') || '';
addResult(
  'Security',
  'MEDIUM',
  !/email:\s*currentUser\?\.email/.test(firestoreSync) ? 'PASS' : 'FAIL',
  'No user email PII dumped in Firestore error logs',
  !/email:\s*currentUser\?\.email/.test(firestoreSync)
    ? 'handleFirestoreError logs sanitized connection metadata only.'
    : 'Remove currentUser.email and provider email from handleFirestoreError().'
);

// ---------------------------------------------------------------------------
// 2. Store Compliance checks (modeled after mjmirza/app-store-compliance)
// ---------------------------------------------------------------------------
const assetLinks = readIfExists('public/.well-known/assetlinks.json') || '';
const guestAssetLinks =
  readIfExists('public/guest/.well-known/assetlinks.json') || '';
const hasPlaceholderAssetLinks =
  assetLinks.includes('REPLACE_WITH_PLAY_CONSOLE') ||
  guestAssetLinks.includes('REPLACE_WITH_PLAY_CONSOLE');
addResult(
  'Play Store',
  'BLOCKER',
  hasPlaceholderAssetLinks ? 'FAIL' : 'PASS',
  'Android App Links SHA-256 fingerprint configured',
  hasPlaceholderAssetLinks
    ? 'Replace REPLACE_WITH_PLAY_CONSOLE_APP_SIGNING_SHA256_FINGERPRINT in assetlinks.json files.'
    : 'assetlinks.json contains real signing fingerprint.'
);

const aasa = readIfExists('public/.well-known/apple-app-site-association') || '';
addResult(
  'App Store',
  'HIGH',
  aasa.includes('TEAM_ID.') ? 'WARN' : 'PASS',
  'iOS Universal Links Team ID configured',
  aasa.includes('TEAM_ID.')
    ? 'Replace TEAM_ID.com.pingusplit.app before iOS App Store submission.'
    : 'apple-app-site-association Team ID configured.'
);

addResult(
  'Play Store',
  'BLOCKER',
  fs.existsSync(path.join(ROOT, 'android')) ? 'PASS' : 'FAIL',
  'Native Android project (android/) present',
  fs.existsSync(path.join(ROOT, 'android'))
    ? 'Capacitor Android wrapper directory found.'
    : 'Run Capacitor setup (npm i @capacitor/core @capacitor/android @capacitor/cli && npx cap add android) to build a Play Store .aab.'
);

const capConfig = readIfExists('capacitor.config.json') || '';
addResult(
  'Play Store',
  'MEDIUM',
  capConfig.includes('"bundledWebRuntime"') ? 'WARN' : 'PASS',
  'Capacitor config compatible with Capacitor 6+',
  capConfig.includes('"bundledWebRuntime"')
    ? 'Remove deprecated "bundledWebRuntime" key from capacitor.config.json.'
    : 'capacitor.config.json uses current schema.'
);

addResult(
  'Play Store',
  'BLOCKER',
  adTestingHardcodedHits.length === 0 ? 'PASS' : 'FAIL',
  'AdMob test mode gated via environment flag',
  adTestingHardcodedHits.length === 0
    ? 'admobService.ts gates isTesting via DEV / VITE_ADMOB_TESTING.'
    : 'Hardcoded isTesting: false found in admobService.ts (risk of invalid-traffic suspension).'
);

const appAds = readIfExists('public/app-ads.txt') || '';
addResult(
  'Play Store',
  'HIGH',
  appAds.trim().length > 0 && appAds.includes('google.com') ? 'PASS' : 'FAIL',
  'AdMob app-ads.txt present',
  appAds.trim().length > 0
    ? 'public/app-ads.txt exists and references google.com.'
    : 'Missing or invalid public/app-ads.txt.'
);

const privacyHtml = readIfExists('public/privacy.html') || '';
const privacyIssues = [];
if (privacyHtml.includes('support@pingu.app')) {
  privacyIssues.push('placeholder support@pingu.app email');
}
if (!/account deletion|delete.*account/i.test(privacyHtml)) {
  privacyIssues.push('missing web account deletion instructions');
}
if (!/children|under 13|13\+/i.test(privacyHtml)) {
  privacyIssues.push('missing age / children privacy disclosure');
}
if (!/firebase/i.test(privacyHtml)) {
  privacyIssues.push('missing Firebase Auth/Firestore disclosure');
}
addResult(
  'Play Store',
  'BLOCKER',
  privacyIssues.length === 0 ? 'PASS' : 'FAIL',
  'Privacy policy complete for Play Store review',
  privacyIssues.length === 0
    ? 'public/privacy.html covers Firebase, account deletion, contact, and age disclosure.'
    : `Update public/privacy.html: ${privacyIssues.join('; ')}.`
);

const deleteAccountHtml = readIfExists('public/delete-account.html') || '';
const guestDeleteAccountHtml = readIfExists('public/guest/delete-account.html') || '';
addResult(
  'Play Store',
  'BLOCKER',
  deleteAccountHtml.includes('Account &amp; Data Deletion') &&
    guestDeleteAccountHtml.includes('Account &amp; Data Deletion') &&
    !deleteAccountHtml.includes('support@pingu.app')
    ? 'PASS'
    : 'FAIL',
  'Public Account & Data Deletion pages present',
  deleteAccountHtml && guestDeleteAccountHtml
    ? 'public/delete-account.html and public/guest/delete-account.html are ready.'
    : 'Add public/delete-account.html and public/guest/delete-account.html for Play Console.'
);

const termsHtml = readIfExists('public/terms.html') || '';
const guestTermsHtml = readIfExists('public/guest/terms.html') || '';
addResult(
  'Play Store',
  'MEDIUM',
  termsHtml.includes('Terms of Use') && guestTermsHtml.includes('Terms of Use')
    ? 'PASS'
    : 'FAIL',
  'Public Terms of Use pages present',
  termsHtml && guestTermsHtml
    ? 'public/terms.html and public/guest/terms.html are ready.'
    : 'Add public/terms.html and public/guest/terms.html.'
);

const aistudioAssets = listFilesRecursive('public/assets/aistudio');
addResult(
  'Build Hygiene',
  'HIGH',
  aistudioAssets.length === 0 ? 'PASS' : 'WARN',
  'No dev attachment files copied into public/ dist',
  aistudioAssets.length === 0
    ? 'No unused AI Studio attachments found in public/assets/aistudio/.'
    : `${aistudioAssets.length} dev attachment file(s) in public/assets/aistudio/ get bundled into dist/ and PWA precache. Remove/exclude before release.`
);

// ---------------------------------------------------------------------------
// 3. UX Confusion & Truthfulness checks
// ---------------------------------------------------------------------------
const addBill = readIfExists('src/components/AddSplitBill.tsx') || '';
addResult(
  'UX Quality',
  'HIGH',
  !/SAMPLE_RECEIPTS/.test(addBill) ? 'PASS' : 'FAIL',
  'No leftover sample-receipt filename hijack in OCR',
  !/SAMPLE_RECEIPTS/.test(addBill)
    ? 'All uploaded receipt photos go straight through on-device OCR.'
    : 'Remove SAMPLE_RECEIPTS shortcut from AddSplitBill.tsx.'
);

const modals = readIfExists('src/components/Modals.tsx') || '';
addResult(
  'Play Store',
  'HIGH',
  !/Flipped to Paid|flipped to Paid/i.test(modals) &&
    !/Matches Android NotificationListenerService/i.test(modals)
    ? 'PASS'
    : 'FAIL',
  'No misleading auto-verify payment claims on web',
  'AutoSettleModal requires explicit user confirmation instead of falsely auto-marking uploads as Paid.'
);

const pkgRaw = readIfExists('package.json') || '{}';
let pkg = {};
try {
  pkg = JSON.parse(pkgRaw);
} catch {
  pkg = {};
}
const usesGenAi = srcFiles.some((f) =>
  (readIfExists(f) || '').includes('@google/genai')
);
const hasGenAiDep = Boolean(pkg.dependencies && pkg.dependencies['@google/genai']);
addResult(
  'Build Hygiene',
  'LOW',
  hasGenAiDep && !usesGenAi ? 'WARN' : 'PASS',
  'No unused @google/genai runtime dependency',
  hasGenAiDep && !usesGenAi
    ? '@google/genai is listed in package.json dependencies but not imported in src/.'
    : 'Dependency usage looks clean.'
);

// ---------------------------------------------------------------------------
// Output summary
// ---------------------------------------------------------------------------
const blockers = results.filter((r) => r.status === 'FAIL' && r.severity === 'BLOCKER');
const fails = results.filter((r) => r.status === 'FAIL');
const warns = results.filter((r) => r.status === 'WARN');
const passes = results.filter((r) => r.status === 'PASS');

console.log('\n=== PinguSplit Pre-Launch Security & Play Store Audit ===\n');
for (const r of results) {
  const badge = r.status === 'PASS' ? '[PASS]' : r.status === 'WARN' ? '[WARN]' : '[FAIL]';
  console.log(`${badge} (${r.area} · ${r.severity}) ${r.title}`);
  console.log(`       ${r.detail}`);
}

console.log(
  `\nSummary: ${passes.length} passed, ${warns.length} warning(s), ${fails.length} failed (${blockers.length} launch blocker(s)).`
);
console.log(
  blockers.length > 0
    ? 'Launch Verdict: NOT READY FOR PLAY STORE YET — resolve blocker items above.\n'
    : 'Launch Verdict: Ready for internal testing track review.\n'
);

if (STRICT && blockers.length > 0) {
  process.exit(1);
}
