import React, { useState, useEffect, useRef } from 'react';
import { Compass, Eye, Hand, Play, ArrowRight, Clock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTour } from './TourProvider';
import { TourMode } from './types';

export default function TourPrompt() {
  const { user } = useAuth();
  const { promptVisible, mode, startTour, dismissPrompt } = useTour();
  const [selectedMode, setSelectedMode] = useState<TourMode>(mode);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!promptVisible) return;
    // Focus primary CTA for screen-reader and keyboard accessibility
    const timer = window.setTimeout(() => {
      const btn = dialogRef.current?.querySelector<HTMLButtonElement>('[data-tour-primary-start]');
      btn?.focus();
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissPrompt();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [promptVisible, dismissPrompt]);

  if (!promptVisible || !user) return null;

  const displayName = user.contact?.name || user.username || 'ভাই';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-prompt-title"
      data-tour-ui="true"
    >
      <div
        className="fixed inset-0 bg-scrim backdrop-blur-sm"
        onClick={dismissPrompt}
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
            <div className="eyebrow text-accent mb-1">APP GUIDE · ট্রায়াল গাইড</div>
            <h2
              id="tour-prompt-title"
              className="text-base sm:text-lg font-semibold text-text leading-snug"
            >
              আসসালামু আলাইকুম, {displayName}! অ্যাপটি কীভাবে ব্যবহার করবেন তা কি এখন একটু ট্রায়াল দিয়ে দেখে নিতে চান?
            </h2>
          </div>
        </div>

        <p className="text-xs text-muted leading-relaxed">
          এই গাইডে আপনার আসল কোনো তথ্য বদলাবে না — নিরাপদ ডেমো মোডে সব অপশন ঘুরে দেখতে ও অনুশীলন করতে পারবেন।
        </p>

        {/* Two learning modes */}
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="ট্যুরের ধরন">
          <button
            type="button"
            onClick={() => setSelectedMode('watch')}
            aria-checked={selectedMode === 'watch'}
            role="radio"
            className={`min-h-[44px] p-2.5 rounded-2xl border text-left transition-all flex items-center gap-2 cursor-pointer ${
              selectedMode === 'watch'
                ? 'bg-accent/16 border-accent/50 text-text'
                : 'glass-2 text-muted hover:text-text'
            }`}
          >
            <Eye className={`w-4 h-4 shrink-0 ${selectedMode === 'watch' ? 'text-accent' : ''}`} />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">দেখে শিখি</div>
              <div className="text-[10px] opacity-80 truncate">সহজ পরিচিতি</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedMode('practice')}
            aria-checked={selectedMode === 'practice'}
            role="radio"
            className={`min-h-[44px] p-2.5 rounded-2xl border text-left transition-all flex items-center gap-2 cursor-pointer ${
              selectedMode === 'practice'
                ? 'bg-accent/16 border-accent/50 text-text'
                : 'glass-2 text-muted hover:text-text'
            }`}
          >
            <Hand className={`w-4 h-4 shrink-0 ${selectedMode === 'practice' ? 'text-accent' : ''}`} />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">হাতে-কলমে করি</div>
              <div className="text-[10px] opacity-80 truncate">প্র্যাকটিক্যাল ডেমো</div>
            </div>
          </button>
        </div>

        {/* Exact 3 Required Action Buttons (>= 44px touch targets) */}
        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            data-tour-primary-start
            onClick={() => startTour(selectedMode)}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl forest-btn-primary text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>হ্যাঁ, ট্রায়াল শুরু করুন</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={dismissPrompt}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-line-2 bg-surface-1 hover:bg-surface-2 text-xs font-medium text-text flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>এখন না, সরাসরি অ্যাপে যাই</span>
              <ArrowRight className="w-3.5 h-3.5 text-muted" />
            </button>

            <button
              type="button"
              onClick={dismissPrompt}
              className="min-h-[44px] px-3 py-2 rounded-xl glass-2 hover:border-line-2 text-xs font-medium text-muted hover:text-text flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>পরে দেখব</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
