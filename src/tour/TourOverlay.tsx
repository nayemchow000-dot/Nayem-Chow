import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  SkipForward,
  X,
  CheckCircle2,
  Eye,
  Hand,
  ShieldAlert,
  Sparkles,
  RotateCcw,
  Loader2,
  Volume2,
  Square,
  FlaskConical,
} from 'lucide-react';
import { useTour } from './TourProvider';
import { toBanglaDigits } from '../lib/dhakaTime';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export default function TourOverlay() {
  const {
    isTourActive,
    isTourDemo,
    mode,
    steps,
    currentStepIndex,
    currentStep,
    targetElement,
    resolvingTarget,
    stepCompleted,
    setMode,
    nextStep,
    prevStep,
    skipStep,
    pauseAndExitTour,
    endTour,
    restartTour,
  } = useTour();

  const [rect, setRect] = useState<RectBox | null>(null);
  const [hasExternalDialog, setHasExternalDialog] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const handleToggleSpeak = useCallback(() => {
    if (!currentStep || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    if (isSpeaking) {
      stopSpeech();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const text =
        currentStep.ttsTextBn ||
        `${currentStep.title}। ${currentStep.description}। ${currentStep.actionHint}`;
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'bn-BD';
      utter.rate = 0.98;
      const voices = window.speechSynthesis.getVoices();
      const bnVoice = voices.find((v) => v.lang.toLowerCase().startsWith('bn'));
      if (bnVoice) utter.voice = bnVoice;
      utter.onend = () => setIsSpeaking(false);
      utter.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utter);
    } catch {
      setIsSpeaking(false);
    }
  }, [currentStep, isSpeaking, stopSpeech]);

  // Stop speech & reset exit confirmation whenever step changes or tour ends
  useEffect(() => {
    stopSpeech();
    setConfirmExitOpen(false);
    return () => {
      stopSpeech();
    };
  }, [currentStepIndex, isTourActive, stopSpeech]);

  const requestCloseTour = useCallback(() => {
    if (!currentStep || currentStep.isIntro || currentStep.isOutro || currentStepIndex === 0) {
      endTour(false, Boolean(currentStep?.isOutro));
    } else {
      setConfirmExitOpen(true);
    }
  }, [currentStep, currentStepIndex, endTour]);

  // Esc opens inline mid-tour confirmation (or closes confirm if already open)
  useEffect(() => {
    if (!isTourActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmExitOpen) {
          setConfirmExitOpen(false);
        } else {
          requestCloseTour();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmExitOpen, isTourActive, requestCloseTour]);

  // Track external practical dialogs/panels so scrim doesn't block user interaction inside modals opened during Practice Mode
  useEffect(() => {
    if (!isTourActive) {
      setHasExternalDialog(false);
      return;
    }
    const checkDialogs = () => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      const nonTourDialog = dialogs.some(
        (d) => !d.closest('[data-tour-ui="true"]') && window.getComputedStyle(d).display !== 'none'
      );
      setHasExternalDialog(nonTourDialog);
    };
    checkDialogs();
    const obs = new MutationObserver(checkDialogs);
    obs.observe(document.body, { childList: true, subtree: true, attributes: true });
    return () => obs.disconnect();
  }, [isTourActive]);

  // Measure target bounding box and update on scroll/resize/mutation
  useEffect(() => {
    if (!isTourActive || !targetElement) {
      setRect(null);
      return;
    }

    const measure = () => {
      if (!document.body.contains(targetElement)) {
        setRect(null);
        return;
      }
      const r = targetElement.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) {
        setRect(null);
        return;
      }
      const pad = 6;
      const top = Math.max(4, r.top - pad);
      const left = Math.max(4, r.left - pad);
      const right = Math.min(window.innerWidth - 4, r.right + pad);
      const bottom = Math.min(window.innerHeight - 4, r.bottom + pad);
      setRect({
        top,
        left,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
      });
    };

    measure();
    const raf1 = window.requestAnimationFrame(measure);
    const settleTimer = window.setTimeout(measure, 320);

    const resizeObs = new ResizeObserver(measure);
    resizeObs.observe(targetElement);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);

    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(settleTimer);
      resizeObs.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [isTourActive, targetElement, currentStepIndex]);

  // Keep focus inside tour card for intro/outro modals
  useEffect(() => {
    if (!isTourActive || !currentStep) return;
    if (currentStep.isIntro || currentStep.isOutro) {
      const t = window.setTimeout(() => {
        tooltipRef.current?.querySelector<HTMLButtonElement>('button[data-tour-focus-default]')?.focus();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [isTourActive, currentStep]);

  if (!isTourActive || !currentStep || typeof document === 'undefined') return null;

  const totalSteps = steps.length;
  const progressPct = totalSteps > 0 ? Math.round(((currentStepIndex + 1) / totalSteps) * 100) : 0;
  const isCenteredCard = Boolean(currentStep.isIntro || currentStep.isOutro || (!rect && !resolvingTarget));
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const getDesktopTooltipStyle = (): React.CSSProperties => {
    if (!rect || isCenteredCard || isMobile) return {};
    const cardW = Math.min(410, window.innerWidth - 32);
    const estH = 330;
    const gap = 14;

    const spaceBelow = window.innerHeight - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const spaceRight = window.innerWidth - (rect.left + rect.width);

    let top: number;
    let left = rect.left;

    if (spaceBelow >= estH + gap) {
      top = rect.top + rect.height + gap;
    } else if (spaceAbove >= estH + gap) {
      top = rect.top - estH - gap;
    } else if (spaceRight >= cardW + gap + 16) {
      left = rect.left + rect.width + gap;
      top = Math.max(64, Math.min(window.innerHeight - estH - 16, rect.top + 24));
    } else {
      top = Math.max(56, Math.min(window.innerHeight - estH - 16, rect.top + 16));
    }

    if (left + cardW > window.innerWidth - 16) {
      left = window.innerWidth - cardW - 16;
    }
    if (left < 16) left = 16;

    return {
      position: 'fixed',
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      width: `${cardW}px`,
    };
  };

  const mobileBottomPlacement =
    rect && rect.top + rect.height / 2 < window.innerHeight * 0.48;

  const allowClickThroughTarget =
    mode === 'practice' && !currentStep.dangerousExplainOnly && !hasExternalDialog;

  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  return createPortal(
    <div
      data-tour-ui="true"
      className="fixed inset-0 pointer-events-none z-[100] no-print"
    >
      {/* Top Visible Mode Pill */}
      {isTourDemo && (
        <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[110] pointer-events-auto max-w-[calc(100vw-1rem)]">
          <div
            className={`px-3.5 py-1.5 rounded-full glass-modal shadow-lg flex items-center gap-2 text-[11px] font-medium ${
              mode === 'practice'
                ? 'border border-soon/50 text-soon'
                : 'border border-accent/45 text-text'
            }`}
          >
            {mode === 'practice' ? (
              <FlaskConical className="w-3.5 h-3.5 text-soon shrink-0" />
            ) : (
              <span
                className={`w-2 h-2 rounded-full bg-accent shrink-0 ${
                  reducedMotion ? '' : 'animate-pulse'
                }`}
              />
            )}
            <span className="truncate font-semibold">
              {mode === 'practice'
                ? 'প্র্যাকটিস মোড — কিছুই সংরক্ষণ হচ্ছে না'
                : 'গাইডেড ট্যুর — আপনার আসল ডেটা নিরাপদ'}
            </span>
            <button
              type="button"
              onClick={requestCloseTour}
              className="ml-1 px-2 py-0.5 rounded-full bg-surface-2 hover:bg-bad-soft text-[10px] text-muted hover:text-bad-text transition-colors shrink-0 cursor-pointer"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      {/* Dimming Scrim Layer */}
      {!hasExternalDialog && (
        isCenteredCard || !rect ? (
          <div className="fixed inset-0 bg-scrim backdrop-blur-[2px] pointer-events-auto transition-opacity" />
        ) : (
          <>
            <div
              className="fixed left-0 right-0 top-0 bg-scrim pointer-events-auto transition-all duration-200"
              style={{ height: `${rect.top}px` }}
            />
            <div
              className="fixed left-0 right-0 bottom-0 bg-scrim pointer-events-auto transition-all duration-200"
              style={{ top: `${rect.top + rect.height}px` }}
            />
            <div
              className="fixed left-0 bg-scrim pointer-events-auto transition-all duration-200"
              style={{
                top: `${rect.top}px`,
                height: `${rect.height}px`,
                width: `${rect.left}px`,
              }}
            />
            <div
              className="fixed right-0 bg-scrim pointer-events-auto transition-all duration-200"
              style={{
                top: `${rect.top}px`,
                height: `${rect.height}px`,
                left: `${rect.left + rect.width}px`,
              }}
            />
            {!allowClickThroughTarget && (
              <div
                className="fixed pointer-events-auto"
                style={{
                  top: `${rect.top}px`,
                  left: `${rect.left}px`,
                  width: `${rect.width}px`,
                  height: `${rect.height}px`,
                }}
              />
            )}
          </>
        )
      )}

      {/* Glowing Spotlight Ring + Numbered Bengali Step Badge (১, ২...) */}
      {rect && !isCenteredCard && !hasExternalDialog && (
        <>
          <div
            aria-hidden="true"
            className="fixed rounded-[18px] pointer-events-none transition-all duration-200 z-[102]"
            style={{
              top: `${rect.top}px`,
              left: `${rect.left}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              border: currentStep.dangerousExplainOnly
                ? '2px solid var(--bad)'
                : '2px solid var(--accent)',
              boxShadow: currentStep.dangerousExplainOnly
                ? '0 0 0 4px var(--bad-soft), 0 0 28px var(--bad-soft)'
                : '0 0 0 4px color-mix(in oklab, var(--accent) 22%, transparent), 0 0 26px color-mix(in oklab, var(--accent) 32%, transparent)',
            }}
          />
          <div
            aria-hidden="true"
            className="fixed z-[104] pointer-events-none w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shadow-lg border border-bg"
            style={{
              top: `${Math.max(8, rect.top - 12)}px`,
              left: `${Math.max(8, rect.left - 10)}px`,
              backgroundColor: currentStep.dangerousExplainOnly ? 'var(--bad)' : 'var(--accent)',
              color: '#06110b',
            }}
          >
            {toBanglaDigits(currentStepIndex + 1)}
          </div>
        </>
      )}

      {/* Loading Indicator while resolving cross-route target */}
      {resolvingTarget && !rect && !currentStep.isIntro && !currentStep.isOutro && (
        <div className="fixed inset-0 flex items-center justify-center z-[105] pointer-events-none">
          <div className="glass-modal px-4 py-2.5 rounded-2xl flex items-center gap-2 text-xs text-text border border-line-2">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            <span>পরবর্তী অংশ প্রস্তুত হচ্ছে...</span>
          </div>
        </div>
      )}

      {/* Tooltip / Card Dialog */}
      {!resolvingTarget && (
        <div
          ref={tooltipRef}
          role="dialog"
          aria-modal={isCenteredCard ? 'true' : undefined}
          aria-live="polite"
          aria-label={currentStep.title}
          style={!isCenteredCard && !isMobile && !hasExternalDialog ? getDesktopTooltipStyle() : undefined}
          className={
            hasExternalDialog
              ? 'fixed top-12 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-md z-[108] pointer-events-auto glass-modal rounded-[20px] border border-accent/45 p-3.5 shadow-2xl space-y-2'
              : isCenteredCard
              ? 'fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-md z-[106] pointer-events-auto glass-modal rounded-[24px] border border-line-2 p-5 sm:p-6 shadow-2xl space-y-4'
              : isMobile
              ? `fixed left-3 right-3 z-[106] pointer-events-auto glass-modal rounded-[22px] border border-line-2 p-4 shadow-2xl space-y-3 ${
                  mobileBottomPlacement ? 'bottom-[70px]' : 'top-12'
                }`
              : 'z-[106] pointer-events-auto glass-modal rounded-[22px] border border-line-2 p-4 sm:p-5 shadow-2xl space-y-3'
          }
        >
          {/* Top Progress Bar */}
          <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-accent-deep to-accent transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Step Header + Counter + Voice Listen + Close */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-accent/15 border border-accent/35 text-accent-strong text-[11px] font-mono tabular-nums font-semibold">
                  {toBanglaDigits(currentStepIndex + 1)} / {toBanglaDigits(totalSteps)}
                </span>

                {!currentStep.isIntro && !currentStep.isOutro && (
                  <button
                    type="button"
                    onClick={() => setMode(mode === 'watch' ? 'practice' : 'watch')}
                    className="px-2 py-0.5 rounded-full bg-surface-1 hover:bg-surface-2 border border-line-1 text-[10px] font-medium text-muted hover:text-text inline-flex items-center gap-1 transition-colors cursor-pointer"
                    title="শেখার ধরন বদলান"
                  >
                    {mode === 'watch' ? (
                      <>
                        <Eye className="w-3 h-3 text-accent" />
                        <span>দেখে শিখি</span>
                      </>
                    ) : (
                      <>
                        <Hand className="w-3 h-3 text-soon" />
                        <span>প্র্যাকটিস মোড</span>
                      </>
                    )}
                  </button>
                )}

                {ttsSupported && (
                  <button
                    type="button"
                    onClick={handleToggleSpeak}
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      isSpeaking
                        ? 'bg-accent/20 border-accent/45 text-accent-strong'
                        : 'bg-surface-1 hover:bg-surface-2 border-line-1 text-muted hover:text-text'
                    }`}
                    title="বাংলায় শুনুন"
                  >
                    {isSpeaking ? (
                      <>
                        <Square className="w-2.5 h-2.5 fill-current" />
                        <span>থামান</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3 h-3 text-accent" />
                        <span>শুনুন</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <h3 className="text-sm sm:text-base font-semibold text-text leading-snug flex items-center gap-1.5">
                {currentStep.isOutro && <Sparkles className="w-4 h-4 text-accent shrink-0" />}
                <span>{currentStep.title}</span>
              </h3>
            </div>

            <button
              type="button"
              onClick={requestCloseTour}
              aria-label="ট্যুর বন্ধ করুন"
              title="ট্যুর বন্ধ করুন (Esc)"
              className="min-w-[40px] min-h-[40px] rounded-xl text-muted hover:text-text hover:bg-surface-2 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mid-tour Exit Confirmation Strip */}
          {confirmExitOpen ? (
            <div className="p-3.5 rounded-2xl bg-surface-1 border border-soon/40 space-y-2.5">
              <div className="text-xs font-semibold text-text">
                পরে চালিয়ে যাবেন?
              </div>
              <p className="text-[11px] text-muted leading-relaxed">
                আপনি এখন ধাপ {toBanglaDigits(currentStepIndex + 1)}-এ আছেন। চাইলে এই ধাপ সংরক্ষণ করে পরে এখান থেকেই আবার শুরু করতে পারেন।
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={pauseAndExitTour}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl forest-btn-primary text-xs font-semibold cursor-pointer"
                >
                  হ্যাঁ, পরে চালিয়ে যাব
                </button>
                <button
                  type="button"
                  onClick={() => endTour(false, false)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-bad-line bg-bad-soft text-bad-text text-xs font-medium cursor-pointer"
                >
                  ট্যুর শেষ করুন
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmExitOpen(false)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-surface-2 text-xs text-muted hover:text-text cursor-pointer"
                >
                  ফিরে যান
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Description */}
              {!hasExternalDialog && (
                <p className="text-xs sm:text-[13px] text-text/90 leading-relaxed">
                  {currentStep.description}
                </p>
              )}

              {/* Action Hint ("কী করবেন") */}
              <div
                className={`p-2.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2 ${
                  stepCompleted
                    ? 'bg-good-soft border-good-line text-good-text'
                    : currentStep.dangerousExplainOnly
                    ? 'bg-bad-soft border-bad-line text-bad-text'
                    : 'bg-surface-1 border-line-1 text-text'
                }`}
              >
                {stepCompleted ? (
                  <CheckCircle2 className="w-4 h-4 text-good shrink-0 mt-0.5" />
                ) : currentStep.dangerousExplainOnly ? (
                  <ShieldAlert className="w-4 h-4 text-bad shrink-0 mt-0.5" />
                ) : (
                  <Sparkles className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="font-semibold">
                    {stepCompleted ? 'সম্পন্ন হয়েছে: ' : 'কী করবেন: '}
                  </span>
                  <span>
                    {stepCompleted
                      ? 'চমৎকার! পরের ধাপে যাওয়া হচ্ছে...'
                      : currentStep.actionHint}
                  </span>
                </div>
              </div>

              {/* Practical Mode Prompt Waiting Indicator */}
              {mode === 'practice' &&
                currentStep.practicalAction &&
                !stepCompleted &&
                !currentStep.dangerousExplainOnly && (
                  <div className="text-[11px] text-soon flex items-center gap-1.5">
                    <Hand className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {currentStep.practicalAction.waitingLabel ||
                        'নির্দেশ অনুযায়ী স্ক্রিনে ক্লিক বা ইনপুট দিয়ে অনুশীলন করুন'}
                    </span>
                  </div>
                )}

              {/* Controls */}
              {currentStep.isOutro ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="button"
                    onClick={restartTour}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-line-2 bg-surface-1 hover:bg-surface-2 text-xs font-medium text-text flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-accent" />
                    <span>ট্যুর আবার দেখুন</span>
                  </button>
                  <button
                    type="button"
                    data-tour-focus-default
                    onClick={() => endTour(true, true)}
                    className="flex-1 min-h-[44px] px-4 py-2 rounded-xl forest-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>অ্যাপে যান</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={prevStep}
                      disabled={currentStepIndex === 0}
                      className="min-h-[44px] px-3 py-2 rounded-xl border border-line-2 bg-surface-1 hover:bg-surface-2 disabled:opacity-40 text-xs font-medium text-text inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>আগের ধাপ</span>
                    </button>

                    <button
                      type="button"
                      data-tour-focus-default
                      onClick={nextStep}
                      className="min-h-[44px] px-4 py-2 rounded-xl forest-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ml-auto"
                    >
                      <span>{currentStepIndex === 0 ? 'শুরু করি' : 'পরের ধাপ'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={skipStep}
                      className="min-h-[44px] px-2.5 text-muted hover:text-text inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      <span>এই ধাপ স্কিপ</span>
                    </button>

                    <button
                      type="button"
                      onClick={requestCloseTour}
                      className="min-h-[44px] px-2.5 text-muted hover:text-bad-text transition-colors cursor-pointer"
                    >
                      ট্যুর বন্ধ করুন
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
