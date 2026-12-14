import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch } from '../lib/api';
import { TourMode, TourStep, TourType } from './types';
import { TourProgressRecord, TourStatus } from '../types';
import { getTourStepsForAuth, TOUR_VERSION } from '../lib/tours';
import {
  setTourDemoState,
  onTourPracticeAction,
} from './demoInterceptor';

const PROMPT_SEEN_PREFIX = 'kotbari_tour_prompt_seen_';

export function clearTourPromptSessionFlags(): void {
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PROMPT_SEEN_PREFIX)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export type StartTourOptions =
  | TourMode
  | {
      practice?: boolean;
      fromBeginning?: boolean;
      startIndex?: number;
    };

interface TourContextValue {
  isTourActive: boolean;
  isTourDemo: boolean;
  promptVisible: boolean;
  mode: TourMode;
  activeTourId: TourType;
  steps: TourStep[];
  currentStepIndex: number;
  currentStep: TourStep | null;
  targetElement: HTMLElement | null;
  resolvingTarget: boolean;
  stepCompleted: boolean;
  primaryProgress: TourProgressRecord | null;
  hasPausedTour: boolean;
  hasWhatsNew: boolean;
  askTourOnLogin: boolean;
  setMode: (mode: TourMode) => void;
  startTour: (opts?: StartTourOptions) => void;
  resumeTour: (practice?: boolean) => void;
  startWhatsNewTour: (practice?: boolean) => void;
  resetTourProgress: () => Promise<void>;
  dismissPrompt: (markSkipped?: boolean) => void;
  nextStep: () => void;
  prevStep: () => void;
  skipStep: () => void;
  pauseAndExitTour: () => void;
  endTour: (goHome?: boolean, completed?: boolean) => void;
  restartTour: () => void;
}

const TourContext = createContext<TourContextValue | undefined>(undefined);

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isElementVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resolveSelectorForViewport(step: TourStep): string | undefined {
  if (typeof window !== 'undefined' && window.innerWidth < 1024 && step.mobileTargetSelector) {
    return step.mobileTargetSelector;
  }
  return step.targetSelector;
}

export function TourProvider({
  children,
  onSetMobileMenuOpen,
}: {
  children: React.ReactNode;
  onSetMobileMenuOpen: (open: boolean) => void;
}) {
  const { user, isCoordinator, featureFlags } = useAuth();
  const { needsFirstLoginPrompt } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [promptDismissed, setPromptDismissed] = useState(true);
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [progressRecords, setProgressRecords] = useState<TourProgressRecord[]>([]);
  const [askTourOnLogin, setAskTourOnLogin] = useState<boolean>(true);
  const [latestVersion, setLatestVersion] = useState<number>(TOUR_VERSION);

  const [isTourActive, setIsTourActive] = useState(false);
  const [mode, setMode] = useState<TourMode>('watch');
  const [activeTourId, setActiveTourId] = useState<TourType>(
    isCoordinator ? 'coordinator' : 'member'
  );
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [targetElement, setTargetElement] = useState<HTMLElement | null>(null);
  const [resolvingTarget, setResolvingTarget] = useState(false);
  const [stepCompleted, setStepCompleted] = useState(false);
  const [firstContactId, setFirstContactId] = useState<string | null | undefined>(undefined);

  const directionRef = useRef<'next' | 'prev'>('next');
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const primaryTourId: TourType = isCoordinator ? 'coordinator' : 'member';
  const sessionKey = user ? `${PROMPT_SEEN_PREFIX}${user.id}` : '';

  const primaryProgress = useMemo(() => {
    return progressRecords.find((r) => r.tourId === primaryTourId) || null;
  }, [progressRecords, primaryTourId]);

  const whatsNewProgress = useMemo(() => {
    return progressRecords.find((r) => r.tourId === 'whats_new') || null;
  }, [progressRecords]);

  const hasPausedTour = Boolean(
    primaryProgress &&
      primaryProgress.status === 'in_progress' &&
      (primaryProgress.lastStep || 0) > 0
  );

  const hasWhatsNew = Boolean(
    latestVersion > 1 &&
      (!whatsNewProgress || (whatsNewProgress.version || 0) < latestVersion) &&
      (!primaryProgress ||
        primaryProgress.status === 'completed' ||
        primaryProgress.status === 'skipped' ||
        (primaryProgress.version || 1) < latestVersion)
  );

  // Sync session prompt dismissal + load server progress on user login
  useEffect(() => {
    if (!user || !sessionKey) {
      setPromptDismissed(true);
      setProgressRecords([]);
      setProgressLoaded(false);
      setAskTourOnLogin(true);
      return;
    }

    let seen = false;
    try {
      seen = sessionStorage.getItem(sessionKey) === '1';
    } catch {
      seen = false;
    }
    setPromptDismissed(seen);
    setAskTourOnLogin(user.askTourOnLogin ?? true);

    let cancelled = false;
    apiFetch('/api/tour/progress')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (typeof data.askTourOnLogin === 'boolean') {
          setAskTourOnLogin(data.askTourOnLogin);
        }
        if (typeof data.latestVersion === 'number') {
          setLatestVersion(data.latestVersion);
        }
        if (Array.isArray(data.progress)) {
          setProgressRecords(data.progress);
        }
        setProgressLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setProgressLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.askTourOnLogin, sessionKey]);

  const authCtx = useMemo(
    () =>
      user
        ? {
            role: user.role,
            permissions: user.permissions,
            featureFlags,
          }
        : null,
    [user, featureFlags]
  );

  const steps = useMemo<TourStep[]>(() => {
    if (!authCtx) return [];
    return getTourStepsForAuth(
      authCtx,
      activeTourId === 'whats_new' ? 'whats_new' : 'primary'
    );
  }, [authCtx, activeTourId]);

  const currentStep = isTourActive ? steps[currentStepIndex] ?? null : null;

  // Keep global demo interceptor synced with tour state
  useEffect(() => {
    setTourDemoState(isTourActive, mode === 'practice');
    return () => {
      setTourDemoState(false, false);
    };
  }, [isTourActive, mode]);

  // Pre-fetch first contact ID once for coordinator contact-profile tour step
  useEffect(() => {
    if (!isTourActive || !isCoordinator || firstContactId !== undefined) return;
    let cancelled = false;
    apiFetch('/api/contacts')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (!cancelled) {
          setFirstContactId(Array.isArray(list) && list[0]?.id ? String(list[0].id) : null);
        }
      })
      .catch(() => {
        if (!cancelled) setFirstContactId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isTourActive, isCoordinator, firstContactId]);

  const saveProgress = useCallback(
    async (payload: {
      tourId: TourType;
      lastStep?: number;
      status?: TourStatus;
      incrementOpen?: boolean;
    }) => {
      if (!user) return;
      try {
        const res = await apiFetch('/api/tour/progress', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tourId: payload.tourId,
            version: TOUR_VERSION,
            lastStep: payload.lastStep,
            status: payload.status,
            incrementOpen: payload.incrementOpen,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.progress)) {
            setProgressRecords(json.progress);
          }
        }
      } catch {
        // ignore background progress save failure
      }
    },
    [user]
  );

  const markPromptSeen = useCallback(() => {
    setPromptDismissed(true);
    if (sessionKey) {
      try {
        sessionStorage.setItem(sessionKey, '1');
      } catch {
        // ignore
      }
    }
  }, [sessionKey]);

  const dismissPrompt = useCallback(
    (markSkipped = false) => {
      markPromptSeen();
      if (markSkipped && primaryProgress?.status !== 'completed') {
        void saveProgress({
          tourId: primaryTourId,
          lastStep: primaryProgress?.lastStep ?? 0,
          status: 'skipped',
        });
      }
    },
    [markPromptSeen, primaryProgress, primaryTourId, saveProgress]
  );

  const closeTourOverlay = useCallback(
    (goHome = false) => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setTourDemoState(false, false);
      setIsTourActive(false);
      setTargetElement(null);
      setResolvingTarget(false);
      setStepCompleted(false);
      onSetMobileMenuOpen(false);
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      if (goHome && location.pathname !== '/') {
        navigate('/');
      }
    },
    [location.pathname, navigate, onSetMobileMenuOpen]
  );

  const endTour = useCallback(
    (goHome = false, completedFlag?: boolean) => {
      const isDone =
        completedFlag ??
        Boolean(currentStep?.isOutro || currentStepIndex >= Math.max(0, steps.length - 1));
      const tourToSave = activeTourId;
      const existing = progressRecords.find((r) => r.tourId === tourToSave);

      if (isDone) {
        void saveProgress({
          tourId: tourToSave,
          lastStep: Math.max(0, steps.length - 1),
          status: 'completed',
        });
      } else if (existing?.status !== 'completed') {
        void saveProgress({
          tourId: tourToSave,
          lastStep: currentStepIndex,
          status: 'skipped',
        });
      }
      closeTourOverlay(goHome);
    },
    [
      activeTourId,
      closeTourOverlay,
      currentStep?.isOutro,
      currentStepIndex,
      progressRecords,
      saveProgress,
      steps.length,
    ]
  );

  const pauseAndExitTour = useCallback(() => {
    void saveProgress({
      tourId: activeTourId,
      lastStep: currentStepIndex,
      status: 'in_progress',
    });
    closeTourOverlay(false);
  }, [activeTourId, closeTourOverlay, currentStepIndex, saveProgress]);

  const startTour = useCallback(
    (opts?: StartTourOptions) => {
      markPromptSeen();
      let chosenMode: TourMode = 'watch';
      let startIdx = 0;

      if (typeof opts === 'string') {
        chosenMode = opts;
      } else if (opts && typeof opts === 'object') {
        chosenMode = opts.practice ? 'practice' : 'watch';
        if (typeof opts.startIndex === 'number') {
          startIdx = Math.max(0, opts.startIndex);
        } else if (!opts.fromBeginning && hasPausedTour && primaryProgress) {
          startIdx = Math.max(0, primaryProgress.lastStep || 0);
        }
      }

      setActiveTourId(primaryTourId);
      setMode(chosenMode);
      directionRef.current = 'next';
      setStepCompleted(false);
      setCurrentStepIndex(startIdx);
      setIsTourActive(true);
      void saveProgress({
        tourId: primaryTourId,
        lastStep: startIdx,
        status: 'in_progress',
        incrementOpen: true,
      });
    },
    [hasPausedTour, markPromptSeen, primaryProgress, primaryTourId, saveProgress]
  );

  const resumeTour = useCallback(
    (practice = false) => {
      markPromptSeen();
      const idx = Math.max(0, primaryProgress?.lastStep ?? 0);
      setActiveTourId(primaryTourId);
      setMode(practice ? 'practice' : 'watch');
      directionRef.current = 'next';
      setStepCompleted(false);
      setCurrentStepIndex(idx);
      setIsTourActive(true);
      void saveProgress({
        tourId: primaryTourId,
        lastStep: idx,
        status: 'in_progress',
        incrementOpen: true,
      });
    },
    [markPromptSeen, primaryProgress?.lastStep, primaryTourId, saveProgress]
  );

  const startWhatsNewTour = useCallback(
    (practice = false) => {
      markPromptSeen();
      setActiveTourId('whats_new');
      setMode(practice ? 'practice' : 'watch');
      directionRef.current = 'next';
      setStepCompleted(false);
      setCurrentStepIndex(0);
      setIsTourActive(true);
      void saveProgress({
        tourId: 'whats_new',
        lastStep: 0,
        status: 'in_progress',
        incrementOpen: true,
      });
    },
    [markPromptSeen, saveProgress]
  );

  const resetTourProgress = useCallback(async () => {
    try {
      if (sessionKey) sessionStorage.removeItem(sessionKey);
    } catch {
      // ignore
    }
    setPromptDismissed(false);
    await saveProgress({
      tourId: primaryTourId,
      lastStep: 0,
      status: 'in_progress',
    });
  }, [primaryTourId, saveProgress, sessionKey]);

  const restartTour = useCallback(() => {
    directionRef.current = 'next';
    setStepCompleted(false);
    setCurrentStepIndex(0);
    setIsTourActive(true);
    void saveProgress({
      tourId: activeTourId,
      lastStep: 0,
      status: 'in_progress',
      incrementOpen: true,
    });
  }, [activeTourId, saveProgress]);

  const advanceBy = useCallback(
    (delta: 1 | -1) => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      directionRef.current = delta > 0 ? 'next' : 'prev';
      setStepCompleted(false);
      setCurrentStepIndex((idx) => {
        const nextIdx = Math.min(Math.max(0, idx + delta), Math.max(0, steps.length - 1));
        void saveProgress({
          tourId: activeTourId,
          lastStep: nextIdx,
          status: 'in_progress',
        });
        return nextIdx;
      });
    },
    [activeTourId, saveProgress, steps.length]
  );

  const nextStep = useCallback(() => {
    if (currentStepIndex >= steps.length - 1) {
      endTour(true, true);
      return;
    }
    advanceBy(1);
  }, [advanceBy, currentStepIndex, endTour, steps.length]);

  const prevStep = useCallback(() => {
    advanceBy(-1);
  }, [advanceBy]);

  const skipStep = useCallback(() => {
    if (currentStepIndex >= steps.length - 1) {
      endTour(true, true);
      return;
    }
    advanceBy(1);
  }, [advanceBy, currentStepIndex, endTour, steps.length]);

  // Voice command tour controller listener
  useEffect(() => {
    const onVoiceTourControl = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (action === 'start') {
        startTour({ fromBeginning: true });
      } else if (action === 'next' && isTourActive) {
        nextStep();
      } else if (action === 'prev' && isTourActive) {
        prevStep();
      } else if (action === 'skip' && isTourActive) {
        endTour(false, false);
      }
    };
    window.addEventListener('kotbari-tour-control', onVoiceTourControl);
    return () => window.removeEventListener('kotbari-tour-control', onVoiceTourControl);
  }, [endTour, isTourActive, nextStep, prevStep, startTour]);

  // Step navigation, mobile drawer sync & target DOM resolution
  useEffect(() => {
    if (!isTourActive || !currentStep) {
      setTargetElement(null);
      setResolvingTarget(false);
      return;
    }

    let cancelled = false;
    setStepCompleted(false);

    // Handle mobile sidebar opening/closing
    const isMobileViewport = window.innerWidth < 1024;
    if (isMobileViewport && currentStep.mobileSidebar) {
      onSetMobileMenuOpen(true);
    } else if (isMobileViewport) {
      onSetMobileMenuOpen(false);
    }

    // Resolve step route (supporting __FIRST_CONTACT__)
    let targetRoute = currentStep.route;
    if (targetRoute === '__FIRST_CONTACT__') {
      if (firstContactId === undefined) {
        setResolvingTarget(true);
        return;
      }
      if (!firstContactId) {
        advanceBy(directionRef.current === 'prev' ? -1 : 1);
        return;
      }
      targetRoute = `/contacts/${firstContactId}`;
    }

    if (targetRoute && location.pathname !== targetRoute) {
      navigate(targetRoute);
    }

    const selector = resolveSelectorForViewport(currentStep);
    if (!selector) {
      setTargetElement(null);
      setResolvingTarget(false);
      return;
    }

    setResolvingTarget(true);
    setTargetElement(null);

    const scrollBehaviour: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';

    const tryFind = (): HTMLElement | null => {
      const candidate = document.querySelector(selector) as HTMLElement | null;
      return isElementVisible(candidate) ? candidate : null;
    };

    const immediate = tryFind();
    if (immediate) {
      setTargetElement(immediate);
      setResolvingTarget(false);
      immediate.scrollIntoView({ behavior: scrollBehaviour, block: 'center', inline: 'nearest' });
      return;
    }

    const observer = new MutationObserver(() => {
      if (cancelled) return;
      const found = tryFind();
      if (found) {
        observer.disconnect();
        window.clearTimeout(timeoutId);
        setTargetElement(found);
        setResolvingTarget(false);
        found.scrollIntoView({ behavior: scrollBehaviour, block: 'center', inline: 'nearest' });
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });

    const pollInterval = window.setInterval(() => {
      if (cancelled) return;
      const found = tryFind();
      if (found) {
        observer.disconnect();
        window.clearInterval(pollInterval);
        window.clearTimeout(timeoutId);
        setTargetElement(found);
        setResolvingTarget(false);
        found.scrollIntoView({ behavior: scrollBehaviour, block: 'center', inline: 'nearest' });
      }
    }, 140);

    // Timeout after 2.6s -> log warning & skip missing / disabled step cleanly
    const timeoutId = window.setTimeout(() => {
      if (cancelled) return;
      observer.disconnect();
      window.clearInterval(pollInterval);
      setResolvingTarget(false);
      console.warn('[Tour] Target not found, skipping:', currentStep.id, selector);
      if (currentStepIndex >= steps.length - 1) {
        endTour(false, true);
      } else {
        advanceBy(directionRef.current === 'prev' ? -1 : 1);
      }
    }, 2600);

    return () => {
      cancelled = true;
      observer.disconnect();
      window.clearInterval(pollInterval);
      window.clearTimeout(timeoutId);
    };
  }, [
    isTourActive,
    currentStep,
    currentStepIndex,
    steps.length,
    firstContactId,
    location.pathname,
    navigate,
    onSetMobileMenuOpen,
    advanceBy,
    endTour,
  ]);

  // Practical-mode listener: detect real completion events & auto-advance with check confirmation
  useEffect(() => {
    if (!isTourActive || mode !== 'practice' || !currentStep?.practicalAction) return;
    const expectedKey = currentStep.practicalAction.actionKey;

    const unsub = onTourPracticeAction((firedKey) => {
      const matched =
        firedKey === expectedKey ||
        (expectedKey === 'voice-or-chat-demo' &&
          (firedKey === 'voice-command-demo' || firedKey === 'chatbot-demo')) ||
        (expectedKey === 'my-track-submit' &&
          (firedKey === 'my-track-submit' || firedKey === 'my-track-item')) ||
        (expectedKey === 'my-track-item' &&
          (firedKey === 'my-track-item' || firedKey === 'my-track-time'));

      if (matched) {
        setStepCompleted(true);
        if (autoAdvanceTimerRef.current) {
          window.clearTimeout(autoAdvanceTimerRef.current);
        }
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          advanceBy(1);
        }, 950);
      }
    });

    return unsub;
  }, [isTourActive, mode, currentStep, advanceBy]);

  // Keyboard shortcuts while tour is active: ArrowRight, ArrowLeft (Escape is handled in TourOverlay for mid-tour pause confirmation)
  useEffect(() => {
    if (!isTourActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (!isTyping && e.key === 'ArrowRight') {
        e.preventDefault();
        nextStep();
      } else if (!isTyping && e.key === 'ArrowLeft') {
        e.preventDefault();
        prevStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTourActive, nextStep, prevStep]);

  const shouldOfferTourOnLogin =
    askTourOnLogin &&
    progressLoaded &&
    (!primaryProgress ||
      primaryProgress.status !== 'completed' ||
      (primaryProgress.version || 1) < latestVersion ||
      hasPausedTour ||
      hasWhatsNew);

  const promptVisible =
    Boolean(user) &&
    shouldOfferTourOnLogin &&
    !promptDismissed &&
    !needsFirstLoginPrompt &&
    !isTourActive;

  const value: TourContextValue = {
    isTourActive,
    isTourDemo: isTourActive,
    promptVisible,
    mode,
    activeTourId,
    steps,
    currentStepIndex,
    currentStep,
    targetElement,
    resolvingTarget,
    stepCompleted,
    primaryProgress,
    hasPausedTour,
    hasWhatsNew,
    askTourOnLogin,
    setMode,
    startTour,
    resumeTour,
    startWhatsNewTour,
    resetTourProgress,
    dismissPrompt,
    nextStep,
    prevStep,
    skipStep,
    pauseAndExitTour,
    endTour,
    restartTour,
  };

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

export function useTour() {
  const ctx = useContext(TourContext);
  if (!ctx) {
    throw new Error('useTour must be used within a TourProvider');
  }
  return ctx;
}
