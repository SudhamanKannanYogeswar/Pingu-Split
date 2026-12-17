import { useEffect, useState } from 'react';
import { PinguMascotId } from '../data/seedData';
import { triggerHaptic } from '../utils/mobileFeedback';
import { PinguMascot } from './PinguMascot';

interface QuickTutorialModalProps {
  onClose: () => void;
  onStartBill?: () => void;
  onLoadDemo?: () => void;
  hasGroups?: boolean;
}

interface TutorialStep {
  badge: string;
  title: string;
  description: string;
  tip: string;
  mood: PinguMascotId;
  icon: string;
  accentClass: string;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    badge: 'Step 1 of 4',
    title: 'Add or Scan Any Bill in Seconds',
    description:
      'Snap a receipt photo (100% private on your phone) or type an amount. Split equally, by exact ₹, by percentage, or item-by-item.',
    tip: 'Tap the bright + button anytime to split food, trips, or rent.',
    mood: 'scan',
    icon: 'receipt_long',
    accentClass: 'clay-lime text-on-electric-lime',
  },
  {
    badge: 'Step 2 of 4',
    title: 'Fewer Payments ("Who Pays Whom")',
    description:
      'Pingu adds up every bill in a group and cancels out overlapping back-and-forth debts so friends only make the fewest possible UPI transfers.',
    tip: 'Even across 10+ bills, everyone usually settles in 1 or 2 taps.',
    mood: 'chai',
    icon: 'swap_horiz',
    accentClass: 'clay-blue text-on-frost-blue',
  },
  {
    badge: 'Step 3 of 4',
    title: 'Pay with Any UPI App & Share on WhatsApp',
    description:
      'Share a WhatsApp summary with clickable links, download a neat settlement PNG card, or scan the UPI QR with GPay, PhonePe, or Paytm.',
    tip: 'Tap Pay UPI to pick your preferred UPI app directly.',
    mood: 'goa',
    icon: 'qr_code_2',
    accentClass: 'clay-lilac text-on-frost-lilac',
  },
  {
    badge: 'Step 4 of 4',
    title: 'Friends Never Need to Install or Log In',
    description:
      'Turn on "Share Live Web Link" inside any group. Friends open the link in Chrome or Safari to view balances, add bills, or tap "I Paid".',
    tip: 'You can replay this guide anytime from the ? button on Home.',
    mood: 'party',
    icon: 'public',
    accentClass: 'clay-frost text-success border border-outline',
  },
];

export function QuickTutorialModal({
  onClose,
  onStartBill,
  onLoadDemo,
  hasGroups = true,
}: QuickTutorialModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const current = TUTORIAL_STEPS[stepIndex];
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-tutorial-title"
    >
      <div className="w-full sm:max-w-md bg-surface-card rounded-t-[28px] sm:rounded-[28px] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] border border-outline shadow-2xl flex flex-col gap-4">
        {/* Top Row: Step Badge & Skip */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-xs font-bold text-success bg-surface-container px-3 py-1 rounded-full tabular-nums">
            {current.badge}
          </span>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-[36px] px-3 py-1 rounded-full text-on-surface-muted hover:text-on-surface hover:bg-surface-container font-label text-xs font-bold cursor-pointer"
          >
            Skip
          </button>
        </div>

        {/* Visual Showcase */}
        <div className="bg-charcoal text-on-charcoal rounded-[24px] p-4 flex items-center gap-3.5 shadow-sm">
          <PinguMascot
            mood={current.mood}
            sizeClass="w-16 h-16"
            roundedClass="rounded-[18px]"
            className="border border-electric-lime/40 shrink-0"
            bubblePlacement="bottom-start"
            fallbackIcon={current.icon}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1">
              <span
                className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ${current.accentClass}`}
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  {current.icon}
                </span>
              </span>
              <span className="font-label text-[11px] font-bold text-electric-lime uppercase tracking-wider">
                Quick Guide
              </span>
            </div>
            <h2
              id="quick-tutorial-title"
              className="font-headline text-base font-bold text-on-charcoal leading-snug"
            >
              {current.title}
            </h2>
          </div>
        </div>

        {/* Explanation & Tip */}
        <div className="flex flex-col gap-2.5">
          <p className="font-body text-sm text-on-surface leading-relaxed">
            {current.description}
          </p>
          <div className="rounded-2xl bg-surface-container px-3.5 py-2.5 border border-outline flex items-start gap-2">
            <span
              className="material-symbols-outlined text-base text-success shrink-0 mt-0.5"
              aria-hidden="true"
            >
              lightbulb
            </span>
            <p className="font-body text-xs text-on-surface-muted leading-snug">
              {current.tip}
            </p>
          </div>
        </div>

        {/* Progress Dots */}
        <div className="flex items-center justify-center gap-1.5" aria-label="Tutorial progress">
          {TUTORIAL_STEPS.map((s, idx) => (
            <button
              key={s.badge}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setStepIndex(idx);
              }}
              aria-label={`Go to ${s.badge}`}
              className={`h-2 rounded-full transition-all cursor-pointer ${
                idx === stepIndex
                  ? 'w-6 bg-charcoal'
                  : 'w-2 bg-outline hover:bg-on-surface-muted'
              }`}
            />
          ))}
        </div>

        {/* Navigation Footer */}
        <div className="flex items-center gap-2">
          {stepIndex > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setStepIndex((i) => Math.max(0, i - 1));
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-full bg-surface-container text-on-surface-container font-label text-xs font-bold hover:bg-outline/40 cursor-pointer shrink-0"
            >
              Back
            </button>
          )}

          {isLast ? (
            <div className="flex-1 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                {onStartBill && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('success');
                      onClose();
                      onStartBill();
                    }}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-full bg-charcoal text-electric-lime font-label text-xs font-bold hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    + Split First Bill
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    onClose();
                  }}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep cursor-pointer whitespace-nowrap"
                >
                  {hasGroups ? 'Got It!' : 'Start Fresh'}
                </button>
              </div>
              {!hasGroups && onLoadDemo && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onLoadDemo();
                    onClose();
                  }}
                  className="w-full min-h-[40px] px-4 py-2 rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  Or Try Sample Goa Trip Demo
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setStepIndex((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1));
              }}
              className="flex-1 min-h-[44px] px-5 py-2.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold hover:bg-lime-deep inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>Next Tip</span>
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
