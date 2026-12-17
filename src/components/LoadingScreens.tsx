import { useEffect, useRef, useState } from 'react';
import { PINGU_MASCOTS, PinguMascotId } from '../data/seedData';
import { Friend } from '../types/pingu';
import { formatINR } from '../utils/splitMath';
import { Avatar } from './Avatar';

interface AppSplashLoaderProps {
  onComplete: () => void;
  autoDismissMs?: number;
}

const SPLASH_STEPS = [
  { quip: 'Waking up Pingu...', pct: '24%' },
  { quip: 'Warming up offline OCR...', pct: '56%' },
  { quip: 'Zero login, 100% yours...', pct: '84%' },
  { quip: 'Ready to split!', pct: '100%' },
];

export function AppSplashLoader({
  onComplete,
  autoDismissMs = 1750,
}: AppSplashLoaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [barCycle, setBarCycle] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const stepMs = autoDismissMs > 0 ? Math.max(320, Math.floor(autoDismissMs / 4)) : 900;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % SPLASH_STEPS.length);
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [autoDismissMs, barCycle]);

  useEffect(() => {
    if (autoDismissMs <= 0) return;
    const doneTimer = window.setTimeout(onComplete, autoDismissMs);
    return () => window.clearTimeout(doneTimer);
  }, [autoDismissMs, barCycle, onComplete]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      canvas.width = canvas.offsetWidth || 390;
      canvas.height = canvas.offsetHeight || 844;
    };
    resize();
    window.addEventListener('resize', resize);

    const sparks = Array.from({ length: 22 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.5 + Math.random() * 3,
      vy: -0.45 - Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 0.3,
      alpha: 0.25 + Math.random() * 0.65,
    }));

    let rafId = 0;
    const drawFrame = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const s of sparks) {
        s.y += s.vy;
        s.x += s.vx;
        if (s.y < -10) {
          s.y = canvas.height + 10;
          s.x = Math.random() * canvas.width;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(163, 230, 53, ${s.alpha})`;
        ctx.fill();
      }
      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };
    drawFrame();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const replaySplash = () => {
    setStepIdx(0);
    setBarCycle((c) => c + 1);
  };

  const currentStep = SPLASH_STEPS[stepIdx] || SPLASH_STEPS[0];
  const splashMeta = PINGU_MASCOTS.splashZoom;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PinguSplit loading"
      className="fixed inset-0 z-50 bg-charcoal text-on-charcoal flex flex-col overflow-hidden"
    >
      <div className="relative h-full max-w-[430px] w-full mx-auto px-4 py-6 flex flex-col justify-between overflow-hidden">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        />

        <header className="relative z-10 flex items-center justify-between gap-2 pt-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container/10 border border-outline/20 text-electric-lime font-label text-xs font-bold">
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              lock
            </span>
            <span>Offline • 100% Local</span>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={replaySplash}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface-container/10 text-on-charcoal font-label text-xs font-bold transition-transform active:scale-95 cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm text-electric-lime" aria-hidden="true">
                replay
              </span>
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={onComplete}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold transition-transform active:scale-95 cursor-pointer"
            >
              <span>{autoDismissMs > 0 ? 'Skip' : 'Enter App'}</span>
            </button>
          </div>
        </header>

        <main className="relative z-10 flex flex-col items-center justify-center text-center gap-6 my-auto">
          <div className="relative w-52 h-52 flex items-center justify-center">
            <div className="absolute inset-2 rounded-full border-2 border-electric-lime/40 animate-ring-pulse" />
            <div className="absolute inset-6 rounded-full border border-electric-lime/20 animate-ring-pulse" />

            <div className="w-40 h-40 rounded-full overflow-hidden shadow-lg animate-pingu-float bg-[#0C0F0A] flex items-center justify-center">
              {!imgFailed ? (
                <img
                  src={splashMeta.url}
                  alt={splashMeta.alt}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <span className="material-symbols-outlined text-5xl text-electric-lime">
                  cruelty_free
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-center gap-1">
            <h1 className="font-display text-[28px] leading-[34px] font-extrabold tracking-tight text-on-charcoal">
              PinguSplit
            </h1>
            <p className="font-body text-sm font-medium text-electric-lime">
              {currentStep.quip}
            </p>
          </div>
        </main>

        <footer className="relative z-10 flex flex-col gap-2 pb-4">
          <div className="w-full h-2.5 rounded-full bg-surface-container/15 overflow-hidden">
            <div
              key={barCycle}
              className="h-full w-full rounded-full bg-electric-lime animate-progress-loop"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold text-outline">
              ZERO LOGIN • LOCAL VAULT
            </span>
            <span className="font-label text-xs font-bold text-electric-lime tabular-nums">
              {currentStep.pct}
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}

interface OcrScanLoaderProps {
  merchantLabel: string;
  invoiceTag?: string;
  previewItems: { name: string; price: number }[];
  taxAndFee?: number;
  onCancel: () => void;
  onComplete: () => void;
  durationMs?: number;
}

const OCR_SCAN_MESSAGES = [
  'Separating GST & items...',
  'Spotting line-by-line totals...',
  'Checking delivery fee split...',
  'Almost ready to split!',
];

export function OcrScanLoader({
  merchantLabel,
  invoiceTag = 'ON-DEVICE OCR',
  previewItems,
  taxAndFee = 0,
  onCancel,
  onComplete,
  durationMs = 1550,
}: OcrScanLoaderProps) {
  const [msgIdx, setMsgIdx] = useState(0);
  const [laserCycle, setLaserCycle] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setMsgIdx((prev) => (prev + 1) % OCR_SCAN_MESSAGES.length);
    }, 650);
    return () => window.clearInterval(interval);
  }, [laserCycle]);

  useEffect(() => {
    if (durationMs <= 0) return;
    const timer = window.setTimeout(onComplete, durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, laserCycle, onComplete]);

  const handleRescan = () => {
    setMsgIdx(0);
    setLaserCycle((c) => c + 1);
  };

  const shownItems =
    previewItems.length > 0
      ? previewItems.slice(0, 3)
      : [
          { name: 'Truffle Pasta', price: 840 },
          { name: 'Paneer Tikka Pizza', price: 680 },
        ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="On-device OCR scanning"
      className="fixed inset-0 z-50 bg-surface text-on-surface flex flex-col overflow-hidden"
    >
      <div className="h-full max-w-[430px] w-full mx-auto px-4 py-6 flex flex-col justify-between">
        <header className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold">
            <span className="material-symbols-outlined text-sm text-success" aria-hidden="true">
              document_scanner
            </span>
            <span>On-Device OCR</span>
          </span>
          <button
            type="button"
            onClick={handleRescan}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface-card border border-outline text-on-surface font-label text-xs font-bold transition-transform active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              replay
            </span>
            <span>Rescan</span>
          </button>
        </header>

        <main className="flex flex-col items-center gap-6 my-auto">
          <div className="flex items-center gap-4 bg-charcoal text-on-charcoal rounded-2xl p-4 w-full shadow-md">
            <div className="w-16 h-16 rounded-xl overflow-hidden bg-white shrink-0 flex items-center justify-center">
              {!imgFailed ? (
                <img
                  src={PINGU_MASCOTS.scan.url}
                  alt={PINGU_MASCOTS.scan.alt}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover object-center animate-pingu-scan"
                />
              ) : (
                <span className="material-symbols-outlined text-2xl text-on-surface">
                  receipt_long
                </span>
              )}
            </div>
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="font-label text-xs font-bold text-electric-lime">
                PINGU IS READING...
              </span>
              <p className="font-title text-base font-bold text-on-charcoal truncate">
                {OCR_SCAN_MESSAGES[msgIdx]}
              </p>
            </div>
          </div>

          <div className="relative w-full bg-surface-card border-2 border-charcoal rounded-2xl p-6 shadow-lg overflow-hidden">
            <div
              key={laserCycle}
              className="absolute left-3 right-3 top-0 h-1 rounded-full bg-electric-lime shadow-md animate-pingu-laser z-10 pointer-events-none"
            />

            <div className="flex items-center justify-between border-b border-outline pb-2 mb-3 gap-2">
              <span className="font-headline text-lg font-bold text-on-surface truncate">
                {merchantLabel || 'Local Receipt'}
              </span>
              <span className="font-mono text-xs font-semibold text-on-surface-muted shrink-0">
                {invoiceTag}
              </span>
            </div>

            <div className="flex flex-col gap-2.5">
              {shownItems.map((item, idx) => (
                <div key={`${item.name}-${idx}`} className="flex items-center justify-between gap-2">
                  <span className="font-body text-sm text-on-surface truncate">
                    {item.name}
                  </span>
                  <span className="inline-flex items-center gap-1 font-label text-xs font-bold text-success tabular-nums shrink-0">
                    {formatINR(item.price, true)}
                    <span className="material-symbols-outlined text-sm" aria-hidden="true">
                      check_circle
                    </span>
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-sm text-on-surface">
                  GST &amp; Delivery
                </span>
                <span className="inline-flex items-center gap-1 font-label text-xs font-bold text-on-warning-soft bg-warning-soft px-2.5 py-0.5 rounded-full tabular-nums shrink-0">
                  {formatINR(taxAndFee, true)} • Matching...
                </span>
              </div>
            </div>
          </div>
        </main>

        <footer className="flex flex-col items-center gap-2 pb-2">
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-3.5 rounded-full bg-surface-card border border-outline text-on-surface font-label text-sm font-bold transition-transform active:scale-95 cursor-pointer"
          >
            Cancel Scan
          </button>
        </footer>
      </div>
    </div>
  );
}

export interface WaitingTransferEntry {
  id: string;
  fromFriend?: Friend;
  toFriend?: Friend;
  amount: number;
  paid: boolean;
  guestFlagged?: boolean;
}

interface UpiWaitingRadarModalProps {
  groupName: string;
  transfers: WaitingTransferEntry[];
  onClose: () => void;
  onSendNudge: (targetName: string, amount: number, mood: 'chillVibes' | 'puppyEyes' | 'nudge') => void;
}

type WaitMoodOption = {
  id: Extract<PinguMascotId, 'chillVibes' | 'puppyEyes' | 'nudge'>;
  label: string;
  buildCaption: (pendingName: string) => string;
};

const WAIT_MOODS: WaitMoodOption[] = [
  {
    id: 'chillVibes',
    label: 'Chill',
    buildCaption: () => 'Listening for UPI alerts...',
  },
  {
    id: 'puppyEyes',
    label: 'Puppy Eyes',
    buildCaption: (name) => `Pretty please, ${name}?`,
  },
  {
    id: 'nudge',
    label: 'Side-Eye',
    buildCaption: () => "Psst... snacks aren't free!",
  },
];

export function UpiWaitingRadarModal({
  groupName,
  transfers,
  onClose,
  onSendNudge,
}: UpiWaitingRadarModalProps) {
  const [selectedMood, setSelectedMood] =
    useState<Extract<PinguMascotId, 'chillVibes' | 'puppyEyes' | 'nudge'>>('chillVibes');
  const [nudgeSent, setNudgeSent] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const pendingTransfer = transfers.find((t) => !t.paid);
  const pendingName = pendingTransfer?.fromFriend?.name || 'Squad';
  const moodOption = WAIT_MOODS.find((m) => m.id === selectedMood) || WAIT_MOODS[0];
  const moodMeta = PINGU_MASCOTS[selectedMood];

  useEffect(() => {
    setImgFailed(false);
  }, [selectedMood]);

  const handleSendNudge = () => {
    const amount = pendingTransfer?.amount || 0;
    onSendNudge(pendingName, amount, selectedMood);
    setNudgeSent(true);
    window.setTimeout(() => setNudgeSent(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Waiting for squad UPI payments"
      className="fixed inset-0 z-50 bg-charcoal text-on-charcoal flex flex-col overflow-hidden"
    >
      <div className="h-full max-w-[430px] w-full mx-auto px-4 py-6 flex flex-col justify-between">
        <header className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="w-10 h-10 rounded-full bg-surface-container/10 text-on-charcoal inline-flex items-center justify-center shrink-0 cursor-pointer hover:bg-surface-container/20"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              arrow_back
            </span>
          </button>

          <h1 className="font-headline text-lg font-bold text-on-charcoal truncate">
            Waiting for Squad
          </h1>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shrink-0">
            Live Match
          </span>
        </header>

        <main className="flex-1 min-h-0 flex flex-col items-center justify-center gap-5 py-2 overflow-y-auto no-scrollbar">
          <div className="relative w-44 h-44 flex items-center justify-center shrink-0">
            <div className="absolute inset-4 rounded-full border-2 border-electric-lime animate-pingu-radar" />
            <div className="absolute inset-4 rounded-full border-2 border-electric-lime animate-pingu-radar-delay" />

            <div className="w-32 h-32 rounded-full overflow-hidden shadow-lg relative z-10 animate-pingu-sway bg-[#0C0F0A] flex items-center justify-center border border-electric-lime/30">
              {!imgFailed ? (
                <img
                  src={moodMeta.url}
                  alt={moodMeta.alt}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <span className="material-symbols-outlined text-4xl text-electric-lime">
                  notifications_active
                </span>
              )}
            </div>
          </div>

          <div className="text-center flex flex-col gap-1">
            <p className="font-headline text-xl font-bold text-on-charcoal">
              {moodOption.buildCaption(pendingName)}
            </p>
            <span className="font-body text-xs text-outline">
              {groupName} • On-device GPay &amp; PhonePe matcher active
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {WAIT_MOODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMood(m.id)}
                className={`px-3 py-1 rounded-full font-label text-xs font-bold transition-colors cursor-pointer ${
                  selectedMood === m.id
                    ? 'bg-electric-lime text-on-electric-lime'
                    : 'bg-surface-container/15 text-on-charcoal hover:bg-surface-container/25'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="w-full flex flex-col gap-2">
            {transfers.length === 0 ? (
              <div className="bg-surface-card text-on-surface-card rounded-2xl px-4 py-3 flex items-center justify-between">
                <span className="font-title text-sm font-bold text-on-surface-card">
                  Everyone in {groupName} is settled!
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold">
                  Cleared ✓
                </span>
              </div>
            ) : (
              transfers.slice(0, 3).map((t) => (
                <div
                  key={t.id}
                  className="bg-surface-card text-on-surface-card rounded-2xl px-4 py-3 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar friend={t.fromFriend} sizeClass="w-8 h-8" />
                    <span className="font-title text-sm font-bold text-on-surface-card truncate">
                      {t.fromFriend?.isSelf ? 'You' : t.fromFriend?.name || 'Member'} •{' '}
                      {formatINR(t.amount)}
                    </span>
                  </div>
                  {t.paid ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold shrink-0">
                      Paid ✓
                    </span>
                  ) : t.guestFlagged ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold shrink-0">
                      I Paid ✓
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-warning-soft text-on-warning-soft font-label text-xs font-bold shrink-0">
                      Waiting...
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </main>

        <footer className="pt-2 shrink-0">
          <button
            type="button"
            onClick={handleSendNudge}
            className="w-full inline-flex items-center justify-center gap-2 py-4 rounded-full bg-electric-lime text-on-electric-lime font-label text-sm font-bold transition-transform active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              notifications_active
            </span>
            <span>{nudgeSent ? 'Pingu Nudge Sent!' : 'Send Gentle Pingu Nudge'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
