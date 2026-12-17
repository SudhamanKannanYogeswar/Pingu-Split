import { useEffect, useRef, useState } from 'react';
import { PINGU_MASCOTS, PinguMascotId, PinguMascotMeta } from '../data/seedData';

export type BubblePlacement = 'top' | 'bottom' | 'bottom-start' | 'bottom-end' | 'left';

interface PinguMascotProps {
  mood: PinguMascotId;
  sizeClass?: string;
  roundedClass?: string;
  className?: string;
  bubbleText?: string;
  bubblePlacement?: BubblePlacement;
  interactive?: boolean;
  fallbackIcon?: string;
  triggerKey?: number;
  onTap?: () => void;
}

const BUBBLE_POSITION_CLASSES: Record<BubblePlacement, string> = {
  top: '-top-3 left-1/2 -translate-x-1/2',
  bottom: '-bottom-8 left-1/2 -translate-x-1/2',
  'bottom-start': 'top-full mt-1.5 left-0',
  'bottom-end': 'top-full mt-1.5 right-0',
  left: 'right-full mr-2 top-1/2 -translate-y-1/2',
};

export function PinguMascot({
  mood,
  sizeClass = 'w-10 h-10',
  roundedClass = 'rounded-full',
  className = '',
  bubbleText,
  bubblePlacement = 'top',
  interactive = true,
  fallbackIcon = 'cruelty_free',
  triggerKey = 0,
  onTap,
}: PinguMascotProps) {
  const meta = PINGU_MASCOTS[mood] || PINGU_MASCOTS.wave;
  const [imgFailed, setImgFailed] = useState(false);
  const [popping, setPopping] = useState(false);
  const [showBubble, setShowBubble] = useState(false);
  const [popCycle, setPopCycle] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [mood]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const triggerReaction = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setPopping(false);
    setShowBubble(false);
    window.requestAnimationFrame(() => {
      setPopCycle((c) => c + 1);
      setPopping(true);
      setShowBubble(true);
    });
    timerRef.current = window.setTimeout(() => {
      setPopping(false);
      setShowBubble(false);
    }, 2200);
  };

  useEffect(() => {
    if (triggerKey > 0) {
      triggerReaction();
    }
  }, [triggerKey]);

  const bubbleClasses =
    meta.tone === 'dark'
      ? 'bg-electric-lime text-on-electric-lime'
      : 'bg-charcoal text-on-charcoal';

  const baseToneBg = meta.tone === 'dark' ? 'bg-[#0C0F0A]' : 'bg-white';

  const content = (
    <div
      className={`${sizeClass} ${roundedClass} ${baseToneBg} overflow-hidden flex items-center justify-center shrink-0 ${className}`}
    >
      {!imgFailed ? (
        <img
          key={`${mood}-${popCycle}`}
          src={meta.url}
          alt={meta.alt}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover object-center ${
            popping ? 'animate-pingu-pop' : meta.animClass
          }`}
        />
      ) : (
        <span
          className="material-symbols-outlined text-xl text-on-surface-container"
          aria-hidden="true"
        >
          {fallbackIcon}
        </span>
      )}
    </div>
  );

  if (!interactive) {
    return (
      <div className={`relative inline-flex shrink-0 ${className.includes('w-full') ? 'w-full' : ''}`}>
        {content}
        {showBubble && (
          <span
            key={`bubble-${popCycle}`}
            role="status"
            className={`pointer-events-none absolute z-30 px-2.5 py-1 rounded-full font-label text-[11px] font-bold whitespace-nowrap shadow-md animate-pingu-bubble ${bubbleClasses} ${BUBBLE_POSITION_CLASSES[bubblePlacement]}`}
          >
            {bubbleText || meta.bubbleText}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={() => {
          triggerReaction();
          onTap?.();
        }}
        aria-label={`${meta.label}: ${bubbleText || meta.bubbleText}`}
        className={`relative ${roundedClass} cursor-pointer focus-visible:outline-2 focus-visible:outline-electric-lime transition-transform duration-150 active:scale-95`}
      >
        {content}
      </button>

      {showBubble && (
        <span
          key={`bubble-${popCycle}`}
          role="status"
          className={`pointer-events-none absolute z-30 px-2.5 py-1 rounded-full font-label text-[11px] font-bold whitespace-nowrap shadow-md animate-pingu-bubble ${bubbleClasses} ${BUBBLE_POSITION_CLASSES[bubblePlacement]}`}
        >
          {bubbleText || meta.bubbleText}
        </span>
      )}
    </div>
  );
}

interface PinguMoodGalleryModalProps {
  onClose: () => void;
  onPreviewLoader?: (loader: 'splash' | 'ocr' | 'radar') => void;
}

const TONE_CARD_CLASSES: Record<PinguMascotMeta['tone'], { card: string; title: string; sub: string }> = {
  dark: {
    card: 'bg-charcoal border-outline/20 hover:border-electric-lime',
    title: 'text-on-charcoal',
    sub: 'text-electric-lime',
  },
  container: {
    card: 'bg-surface-container border-outline hover:border-lime-deep',
    title: 'text-on-surface',
    sub: 'text-on-surface-muted',
  },
  card: {
    card: 'bg-surface border-outline hover:border-lime-deep',
    title: 'text-on-surface',
    sub: 'text-on-surface-muted',
  },
  lilac: {
    card: 'bg-frost-lilac border-outline hover:border-lime-deep',
    title: 'text-on-frost-lilac',
    sub: 'text-on-frost-lilac',
  },
  warning: {
    card: 'bg-warning-soft border-outline hover:border-lime-deep',
    title: 'text-on-warning-soft',
    sub: 'text-on-warning-soft',
  },
  blue: {
    card: 'bg-frost-blue border-outline hover:border-lime-deep',
    title: 'text-on-frost-blue',
    sub: 'text-on-frost-blue',
  },
};

export function PinguMoodGalleryModal({
  onClose,
  onPreviewLoader,
}: PinguMoodGalleryModalProps) {
  const allMascots = Object.values(PINGU_MASCOTS);
  const darkEdition = allMascots.filter((m) => m.darkGlow);
  const classicEdition = allMascots.filter((m) => !m.darkGlow);
  const [animateTriggers, setAnimateTriggers] = useState<Record<string, number>>({});

  const triggerSingle = (id: PinguMascotId) => {
    setAnimateTriggers((prev) => ({
      ...prev,
      [id]: (prev[id] || 0) + 1,
    }));
  };

  const playAllReactions = () => {
    allMascots.forEach((m, idx) => {
      window.setTimeout(() => {
        triggerSingle(m.id);
      }, idx * 110);
    });
  };

  const renderCard = (meta: PinguMascotMeta) => {
    const tone = TONE_CARD_CLASSES[meta.tone];
    const triggerKey = animateTriggers[meta.id] || 0;

    return (
      <button
        key={meta.id}
        type="button"
        onClick={() => triggerSingle(meta.id)}
        className={`relative border rounded-2xl p-2.5 flex flex-col items-center gap-1.5 text-center transition-transform duration-150 active:scale-95 cursor-pointer ${tone.card}`}
      >
        <PinguMascot
          mood={meta.id}
          sizeClass="w-full aspect-square"
          roundedClass="rounded-xl"
          interactive={false}
          triggerKey={triggerKey}
          bubblePlacement="top"
          className="w-full"
        />
        <span className={`font-title text-xs font-bold leading-tight ${tone.title}`}>
          {meta.label}
        </span>
        <span className={`font-body text-[10px] leading-tight ${tone.sub}`}>
          {meta.subtitle}
        </span>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pingu-gallery-title"
    >
      <div className="w-full max-w-[540px] bg-surface-card rounded-t-[24px] sm:rounded-[24px] border border-outline p-5 shadow-xl flex flex-col gap-4 h-[85vh] sm:max-h-[85vh]">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2
              id="pingu-gallery-title"
              className="font-headline text-lg font-bold text-on-surface truncate"
            >
              Pingu Mascot &amp; Animation Pack
            </h2>
            <p className="font-body text-xs text-on-surface-muted">
              Tap any Pingu to preview its reaction and speech nudge.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={playAllReactions}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-electric-lime text-on-electric-lime font-label text-xs font-bold active:scale-95 transition-transform cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                play_arrow
              </span>
              <span>Animate All</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Pingu gallery"
              className="w-8 h-8 rounded-full bg-surface-container text-on-surface flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>
        </div>

        {onPreviewLoader && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            <span className="font-label text-[11px] font-bold text-on-surface-muted shrink-0">
              Loaders:
            </span>
            <button
              type="button"
              onClick={() => onPreviewLoader('splash')}
              className="px-2.5 py-1 rounded-full bg-charcoal text-electric-lime font-label text-[11px] font-bold whitespace-nowrap cursor-pointer"
            >
              Launch Splash
            </button>
            <button
              type="button"
              onClick={() => onPreviewLoader('ocr')}
              className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold whitespace-nowrap hover:bg-electric-lime cursor-pointer"
            >
              OCR Laser
            </button>
            <button
              type="button"
              onClick={() => onPreviewLoader('radar')}
              className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-container font-label text-[11px] font-bold whitespace-nowrap hover:bg-electric-lime cursor-pointer"
            >
              Waiting Radar
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-3 pt-4">
          <div className="bg-charcoal rounded-2xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-[11px] font-bold text-electric-lime">
                DARK &amp; LIME GLOW EDITION
              </span>
              <span className="font-body text-[11px] text-outline">
                {darkEdition.length} signature moods
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {darkEdition.map(renderCard)}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pb-1">
            {classicEdition.map(renderCard)}
          </div>
        </div>
      </div>
    </div>
  );
}
