import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Compass, Play, FlaskConical, Sparkles, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTour } from './TourProvider';
import { toBanglaDigits } from '../lib/dhakaTime';

export default function TourPrompt() {
  const { user } = useAuth();
  const {
    promptVisible,
    primaryProgress,
    hasPausedTour,
    hasWhatsNew,
    startTour,
    resumeTour,
    startWhatsNewTour,
    dismissPrompt,
  } = useTour();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!promptVisible) return;
    const timer = window.setTimeout(() => {
      const btn = dialogRef.current?.querySelector<HTMLButtonElement>('[data-tour-primary-start]');
      btn?.focus();
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissPrompt(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [promptVisible, dismissPrompt]);

  if (!promptVisible || !user || typeof document === 'undefined') return null;

  const displayName = user.contact?.name || user.username || 'ভাই';

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-prompt-title"
      data-tour-ui="true"
    >
      <div
        className="fixed inset-0 bg-scrim backdrop-blur-sm"
        onClick={() => dismissPrompt(true)}
      />

      <div
        ref={dialogRef}
        className="relative z-10 w-full sm:max-w-md glass-modal rounded-t-[26px] sm:rounded-[26px] border border-line-2 p-5 sm:p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-accent/18 border border-accent/35 flex items-center justify-center text-accent shrink-0">
            <Compass className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="eyebrow text-accent mb-1">APP GUIDE · গাইডেড ট্যুর</div>
            <h2
              id="tour-prompt-title"
              className="text-base sm:text-lg font-semibold text-text leading-snug"
            >
              অ্যাপটি কীভাবে ব্যবহার করবেন, দেখে নিতে চান?
            </h2>
            <p className="text-xs text-muted mt-0.5">
              আসসালামু আলাইকুম, {displayName}! নিরাপদ ডেমো মোডে সব অপশন ঘুরে ও অনুশীলন করে দেখতে পারবেন।
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          {hasPausedTour && primaryProgress && (
            <button
              type="button"
              data-tour-primary-start
              onClick={() => resumeTour(false)}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl forest-btn-primary text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                আগের জায়গা থেকে চালিয়ে যান (ধাপ {toBanglaDigits((primaryProgress.lastStep || 0) + 1)})
              </span>
            </button>
          )}

          <button
            type="button"
            {...(!hasPausedTour ? { 'data-tour-primary-start': true } : {})}
            onClick={() => startTour({ practice: false, fromBeginning: true })}
            className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${
              hasPausedTour
                ? 'border border-line-2 bg-surface-1 hover:bg-surface-2 text-text'
                : 'forest-btn-primary'
            }`}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>হ্যাঁ, ট্যুর শুরু করুন (~৩ মিনিট)</span>
          </button>

          <button
            type="button"
            onClick={() => startTour({ practice: true, fromBeginning: true })}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-accent/40 bg-accent/10 hover:bg-accent/18 text-accent-strong text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FlaskConical className="w-4 h-4 text-accent" />
            <span>প্র্যাকটিস মোডে করে দেখি</span>
          </button>

          {hasWhatsNew && (
            <button
              type="button"
              onClick={() => startWhatsNewTour(false)}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl glass-2 hover:border-soon/45 text-xs font-medium text-soon flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>নতুন কী এলো (১ মিনিট)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => dismissPrompt(true)}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line-2 bg-surface-1 hover:bg-surface-2 text-xs font-medium text-muted hover:text-text flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>এখন না</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-[11px] text-faint text-center">
          প্র্যাকটিস মোডে কোনো আসল ডেটা পরিবর্তন বা মুছে ফেলা হয় না · পরে “সাহায্য ও ট্যুর” থেকে আবার চালাতে পারবেন।
        </p>
      </div>
    </div>,
    document.body
  );
}
