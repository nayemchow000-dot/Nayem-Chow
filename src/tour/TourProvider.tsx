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
import { TourMode, TourStep } from './types';
import { MEMBER_TOUR_STEPS } from './steps.member';
import { COORDINATOR_TOUR_STEPS } from './steps.coordinator';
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

interface TourContextValue {
  isTourActive: boolean;
  isTourDemo: boolean;
  promptVisible: boolean;
  mode: TourMode;
  steps: TourStep[];
  currentStepIndex: number;
  currentStep: TourStep | null;
  targetElement: HTMLElement | null;
  resolvingTarget: boolean;
  stepCompleted: boolean;
  setMode: (mode: TourMode) => void;
  startTour: (chosenMode?: TourMode) => void;
  dismissPrompt: () => void;
  nextStep: () => void;
  prevStep: () => void;
  skipStep: () => void;
  endTour: (goHome?: boolean) => void;
  restartTour: () => void;
}

const TourContext = createContext<TourContextValue | undefined>(undefined);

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
  const { user, isAdmin, isCoordinator, hasPermission, featureFlags } = useAuth();
  const { needsFirstLoginPrompt } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [promptDismissed, setPromptDismissed] = useState(true);
  const [isTourActive, setIsTourActive] = useState(false);
  const [mode, setMode] = useState<TourMode>('watch');
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [targetElement, setTargetElement] = useState<HTMLElement | null>(null);
  const [resolvingTarget, setResolvingTarget] = useState(false);
  const [stepCompleted, setStepCompleted] = useState(false);
  const [firstContactId, setFirstContactId] = useState<string | null | undefined>(undefined);

  const directionRef = useRef<'next' | 'prev'>('next');
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const sessionKey = user ? `${PROMPT_SEEN_PREFIX}${user.id}` : '';

  // Check per-session prompt visibility whenever user changes
  useEffect(() => {
    if (!user || !sessionKey) {
      setPromptDismissed(true);
      return;
    }
    try {
      const seen = sessionStorage.getItem(sessionKey) === '1';
      setPromptDismissed(seen);
    } catch {
      setPromptDismissed(false);
    }
  }, [user, sessionKey]);

  // Build role-filtered steps dynamically
  const steps = useMemo<TourStep[]>(() => {
    if (!user) return [];
    const base = isCoordinator ? COORDINATOR_TOUR_STEPS : MEMBER_TOUR_STEPS;
    const canAiCenter = isAdmin || user.role === 'member' || hasPermission('useVoiceUpdate');

    return base.filter((step) => {
      if (step.requiresAdmin && !isAdmin) return false;
      if (step.requiresCoordinator && !isCoordinator) return false;
      if (step.requiresPermission && !hasPermission(step.requiresPermission)) return false;
      if (step.requiresAiCenter && !canAiCenter) return false;
      if (step.requiresFeature === 'featureMyDawahTrack' && !featureFlags.featureMyDawahTrack) {
        return false;
      }
      if (step.requiresFeature === 'featureCareRadar' && !featureFlags.featureCareRadar) {
        return false;
      }
      return true;
    });
  }, [user, isCoordinator, isAdmin, hasPermission, featureFlags]);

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

  const dismissPrompt = useCallback(() => {
    markPromptSeen();
  }, [markPromptSeen]);

  const endTour = useCallback(
    (goHome = false) => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      setTourDemoState(false, false);
      setIsTourActive(false);
      setTargetElement(null);
      setResolvingTarget(false);
      setStepCompleted(false);
      onSetMobileMenuOpen(false);
      // Reload clean real server data after simulated demo actions
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      if (goHome && location.pathname !== '/') {
        navigate('/');
      }
    },
    [location.pathname, navigate, onSetMobileMenuOpen]
  );

  const startTour = useCallback(
    (chosenMode?: TourMode) => {
      markPromptSeen();
      if (chosenMode) setMode(chosenMode);
      directionRef.current = 'next';
      setStepCompleted(false);
      setCurrentStepIndex(0);
      setIsTourActive(true);
    },
    [markPromptSeen]
  );

  const restartTour = useCallback(() => {
    directionRef.current = 'next';
    setStepCompleted(false);
    setCurrentStepIndex(0);
    setIsTourActive(true);
  }, []);

  const advanceBy = useCallback(
    (delta: 1 | -1) => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      directionRef.current = delta > 0 ? 'next' : 'prev';
      setStepCompleted(false);
      setCurrentStepIndex((idx) => {
        const nextIdx = idx + delta;
        if (nextIdx >= steps.length) {
          return steps.length - 1;
        }
        if (nextIdx < 0) return 0;
        return nextIdx;
      });
    },
    [steps.length]
  );

  const nextStep = useCallback(() => {
    if (currentStepIndex >= steps.length - 1) {
      endTour(true);
      return;
    }
    advanceBy(1);
  }, [advanceBy, currentStepIndex, endTour, steps.length]);

  const prevStep = useCallback(() => {
    advanceBy(-1);
  }, [advanceBy]);

  const skipStep = useCallback(() => {
    if (currentStepIndex >= steps.length - 1) {
      endTour(true);
      return;
    }
    advanceBy(1);
  }, [advanceBy, currentStepIndex, endTour, steps.length]);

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
        // Wait until firstContactId loads
        setResolvingTarget(true);
        return;
      }
      if (!firstContactId) {
        // No contacts exist — skip this step gracefully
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
      // Intro / Outro card without DOM target
      setTargetElement(null);
      setResolvingTarget(false);
      return;
    }

    setResolvingTarget(true);
    setTargetElement(null);

    const tryFind = (): HTMLElement | null => {
      const candidate = document.querySelector(selector) as HTMLElement | null;
      return isElementVisible(candidate) ? candidate : null;
    };

    const immediate = tryFind();
    if (immediate) {
      setTargetElement(immediate);
      setResolvingTarget(false);
      immediate.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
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
        found.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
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
        found.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }, 140);

    // Timeout after 2.6s -> skip missing / disabled step cleanly
    const timeoutId = window.setTimeout(() => {
      if (cancelled) return;
      observer.disconnect();
      window.clearInterval(pollInterval);
      setResolvingTarget(false);
      if (currentStepIndex >= steps.length - 1) {
        endTour(false);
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

  // Keyboard shortcuts while tour is active: ArrowRight, ArrowLeft, Escape
  useEffect(() => {
    if (!isTourActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === 'Escape') {
        e.preventDefault();
        endTour(false);
      } else if (!isTyping && e.key === 'ArrowRight') {
        e.preventDefault();
        nextStep();
      } else if (!isTyping && e.key === 'ArrowLeft') {
        e.preventDefault();
        prevStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTourActive, endTour, nextStep, prevStep]);

  const promptVisible =
    Boolean(user) && !promptDismissed && !needsFirstLoginPrompt && !isTourActive;

  const value: TourContextValue = {
    isTourActive,
    isTourDemo: isTourActive,
    promptVisible,
    mode,
    steps,
    currentStepIndex,
    currentStep,
    targetElement,
    resolvingTarget,
    stepCompleted,
    setMode,
    startTour,
    dismissPrompt,
    nextStep,
    prevStep,
    skipStep,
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
