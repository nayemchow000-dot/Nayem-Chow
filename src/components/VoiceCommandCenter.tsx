import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router';
import {
  Mic,
  Square,
  X,
  Send,
  Loader2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Volume2,
  VolumeX,
  Sparkles,
  AlertTriangle,
  History,
  RefreshCw,
  ArrowUpRight,
  Radio,
} from 'lucide-react';
import { Button } from './ui';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, type ThemePreference } from '../contexts/ThemeContext';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { apiFetch } from '../lib/api';
import {
  getVoicePreferences,
  saveVoicePreferences,
} from '../lib/voicePrefs';
import { toBanglaDigits } from '../lib/dhakaTime';
import { isTourDemoActive } from '../tour/demoInterceptor';

interface MemberCandidate {
  id: string;
  name: string;
  phone?: string | null;
  area?: string | null;
  currentStage: number;
  score: number;
  matchReason: string;
}

interface VoiceClientAction {
  type: 'navigate' | 'set_theme' | 'open_voice_observation' | 'refresh_data' | 'tour_control';
  route?: string;
  theme?: 'forest' | 'ivory' | 'orchid' | 'auto' | 'dark' | 'light' | 'toggle';
  contactId?: string;
  contactName?: string;
  noteText?: string;
  tourAction?: 'start' | 'next' | 'prev' | 'skip';
}

interface VoiceCommandResult {
  logId: string;
  transcript: string;
  intent: string;
  entities: Record<string, any>;
  confidence: number;
  status: 'executed' | 'pending_confirm' | 'ambiguous' | 'refused' | 'cancelled' | 'undone' | 'error';
  needsConfirmation: boolean;
  spokenReply: string;
  actionPreview?: string;
  candidates?: MemberCandidate[];
  clientAction?: VoiceClientAction | null;
  undoAvailable?: boolean;
  data?: any;
  latencyMs: number;
  transcribeModel?: string;
}

interface VoiceHistoryRow {
  id: string;
  transcript: string;
  intent: string;
  status: string;
  replyText?: string | null;
  latencyMs?: number | null;
  createdAt: string;
}

function speakBengaliReply(text: string, enabled: boolean, onDone?: () => void) {
  if (!enabled || !text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'bn-BD';
    utter.rate = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const bnVoice = voices.find((v) => v.lang.toLowerCase().startsWith('bn'));
    if (bnVoice) utter.voice = bnVoice;
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        onDone?.();
      }
    };
    utter.onend = finish;
    utter.onerror = finish;
    window.speechSynthesis.speak(utter);
    // Safety timer in case mobile browsers never fire onend
    setTimeout(finish, Math.min(10_000, Math.max(2000, text.length * 85)));
  } catch {
    onDone?.();
  }
}

export default function VoiceCommandCenter() {
  const navigate = useNavigate();
  const { user, isCoordinator } = useAuth();
  const { themePref, resolvedTheme, setThemePref } = useTheme();

  const [isOpen, setIsOpen] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [editableTranscript, setEditableTranscript] = useState('');
  const [processingCommand, setProcessingCommand] = useState(false);
  const [confirmingAction, setConfirmingAction] = useState(false);
  const [undoingAction, setUndoingAction] = useState(false);
  const [commandResult, setCommandResult] = useState<VoiceCommandResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [undoSecondsLeft, setUndoSecondsLeft] = useState(0);
  const [spokenEnabled, setSpokenEnabled] = useState(() => getVoicePreferences().spokenReplyEnabled);
  const [showHistory, setShowHistory] = useState(false);
  const [historyRows, setHistoryRows] = useState<VoiceHistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const isOpenRef = useRef(isOpen);
  const continuousRef = useRef(continuousMode);
  const commandResultRef = useRef(commandResult);
  const spokenEnabledRef = useRef(spokenEnabled);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);
  useEffect(() => {
    continuousRef.current = continuousMode;
  }, [continuousMode]);
  useEffect(() => {
    commandResultRef.current = commandResult;
  }, [commandResult]);
  useEffect(() => {
    spokenEnabledRef.current = spokenEnabled;
  }, [spokenEnabled]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && typeof detail.spokenReplyEnabled === 'boolean') {
        setSpokenEnabled(detail.spokenReplyEnabled);
      } else {
        setSpokenEnabled(getVoicePreferences().spokenReplyEnabled);
      }
    };
    window.addEventListener('voice-prefs-changed', handler);
    return () => window.removeEventListener('voice-prefs-changed', handler);
  }, []);

  // Undo 10-second countdown timer
  useEffect(() => {
    if (!commandResult?.undoAvailable || commandResult.status !== 'executed') {
      setUndoSecondsLeft(0);
      return;
    }
    setUndoSecondsLeft(10);
    const interval = setInterval(() => {
      setUndoSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [commandResult?.logId, commandResult?.status, commandResult?.undoAvailable]);

  const applyClientAction = useCallback(
    (action?: VoiceClientAction | null, shouldRefresh?: boolean) => {
      if (shouldRefresh) {
        window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      }
      if (!action) return;

      if (action.type === 'navigate' && action.route) {
        navigate(action.route);
      } else if (action.type === 'set_theme') {
        const reqTheme = action.theme;
        const nextTheme: ThemePreference =
          reqTheme === 'toggle'
            ? resolvedTheme === 'forest'
              ? 'ivory'
              : 'forest'
            : reqTheme === 'light' || reqTheme === 'ivory'
            ? 'ivory'
            : reqTheme === 'orchid'
            ? 'orchid'
            : reqTheme === 'auto'
            ? 'auto'
            : 'forest';
        setThemePref(nextTheme);
      } else if (action.type === 'open_voice_observation' && action.contactId) {
        navigate(`/contacts/${action.contactId}`, {
          state: {
            openVoiceObservation: true,
            voiceNoteText: action.noteText || '',
          },
        });
      } else if (action.type === 'refresh_data') {
        window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      } else if (action.type === 'tour_control' && action.tourAction) {
        window.dispatchEvent(
          new CustomEvent('kotbari-tour-control', { detail: action.tourAction })
        );
      }
    },
    [navigate, resolvedTheme, setThemePref]
  );

  const scheduleNextContinuousListenRef = useRef<() => void>(() => {});

  const handleConfirmDecision = useCallback(
    async (logId: string, confirm: boolean) => {
      try {
        setConfirmingAction(true);
        setLocalError(null);
        const res = await apiFetch('/api/voice/command/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logId, confirm }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'নিশ্চিত করতে সমস্যা হয়েছে।');
        }
        setCommandResult(data);
        applyClientAction(data.clientAction, data.status === 'executed');
        speakBengaliReply(data.spokenReply, spokenEnabledRef.current, () => {
          scheduleNextContinuousListenRef.current();
        });
      } catch (err: any) {
        setLocalError(err.message || 'নিশ্চিত করতে সমস্যা হয়েছে।');
      } finally {
        setConfirmingAction(false);
      }
    },
    [applyClientAction]
  );

  const runVoiceTextCommand = useCallback(
    async (text: string, resolvedContactId?: string | null) => {
      const cleaned = text.trim();
      if (!cleaned) {
        setLocalError('অনুগ্রহ করে একটি কমান্ড বলুন বা লিখুন।');
        return;
      }

      // Check if we're waiting on a confirmation and user spoke "হ্যাঁ"/"না"
      const currentPending = commandResultRef.current;
      if (
        !resolvedContactId &&
        currentPending?.status === 'pending_confirm' &&
        currentPending.logId
      ) {
        const lower = cleaned.toLowerCase();
        if (/^(হ্যাঁ|হ্যা|হা|জি|জ্বী|ঠিক আছে|কনফার্ম|নিশ্চিত|করো|করুন|yes|ok|confirm)$/i.test(lower)) {
          await handleConfirmDecision(currentPending.logId, true);
          return;
        }
        if (/^(না|নাহ|বাদ|বাতিল|থাক|cancel|no)$/i.test(lower)) {
          await handleConfirmDecision(currentPending.logId, false);
          return;
        }
      }

      try {
        setProcessingCommand(true);
        setLocalError(null);
        const res = await apiFetch('/api/voice/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: cleaned,
            ...(resolvedContactId ? { resolvedContactId } : {}),
            currentTheme: themePref,
          }),
        });
        const data: VoiceCommandResult & { error?: string } = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'ভয়েস কমান্ড প্রক্রিয়াকরণ ব্যর্থ হয়েছে।');
        }
        setCommandResult(data);
        setEditableTranscript(data.transcript || cleaned);
        applyClientAction(data.clientAction, data.status === 'executed');

        speakBengaliReply(data.spokenReply, spokenEnabledRef.current, () => {
          // Only auto-continue when executed/refused/cancelled (don't auto-listen over pending confirm unless user taps)
          if (data.status === 'executed') {
            scheduleNextContinuousListenRef.current();
          }
        });
      } catch (err: any) {
        setLocalError(err.message || 'ভয়েস কমান্ড চালাতে সমস্যা হয়েছে।');
      } finally {
        setProcessingCommand(false);
      }
    },
    [applyClientAction, handleConfirmDecision, themePref]
  );

  const recorder = useVoiceRecorder({
    mode: 'command',
    maxDurationSec: 90,
    vadAutoStop: true,
    vadSilenceMs: 1500,
    onTranscribed: ({ transcription }) => {
      setEditableTranscript(transcription);
      runVoiceTextCommand(transcription);
    },
  });

  scheduleNextContinuousListenRef.current = () => {
    if (isTourDemoActive()) return;
    if (isOpenRef.current && continuousRef.current && !recorder.isRecording && !recorder.isTranscribing) {
      setTimeout(() => {
        if (isOpenRef.current && continuousRef.current) {
          recorder.startRecording();
        }
      }, 650);
    }
  };

  // Global shortcut: Ctrl/Cmd + Shift + V
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        if (isTourDemoActive()) {
          setIsOpen(true);
          const sample = isCoordinator
            ? 'কেয়ার রাডার দেখাও'
            : 'আজ তিলাওয়াত করেছি ও ফজর জামাতে পড়েছি';
          setEditableTranscript((prev) => prev || sample);
          return;
        }
        if (!isOpenRef.current) {
          setIsOpen(true);
          setTimeout(() => {
            recorder.startRecording();
          }, 80);
        } else if (recorder.isRecording) {
          recorder.stopRecording();
        } else {
          recorder.startRecording();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [recorder, isCoordinator]);

  // Listen to global open-voice-center event dispatched by HomeLauncher, ⌘K Bar, QuickAdd, PageChrome, Help
  useEffect(() => {
    const onOpenVoiceCenter = () => {
      setIsOpen(true);
      setLocalError(null);
    };
    window.addEventListener('kotbari-open-voice-center', onOpenVoiceCenter);
    return () => window.removeEventListener('kotbari-open-voice-center', onOpenVoiceCenter);
  }, []);

  // Stop speech & recording when panel closes
  const handleClosePanel = () => {
    if (recorder.isRecording) recorder.stopRecording();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setContinuousMode(false);
    setIsOpen(false);
  };

  const handleToggleMic = async () => {
    setLocalError(null);
    recorder.clearError();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (isTourDemoActive()) {
      const sample = isCoordinator
        ? 'কেয়ার রাডার দেখাও'
        : 'আজ তিলাওয়াত করেছি ও ফজর জামাতে পড়েছি';
      if (!isOpen) {
        setIsOpen(true);
        setEditableTranscript((prev) => prev || sample);
        return;
      }
      await runVoiceTextCommand(editableTranscript.trim() || sample);
      return;
    }
    if (!isOpen) {
      setIsOpen(true);
      await recorder.startRecording();
      return;
    }
    if (recorder.isRecording) {
      recorder.stopRecording();
    } else {
      await recorder.startRecording();
    }
  };

  const handleUndo = async () => {
    if (!commandResult?.logId) return;
    try {
      setUndoingAction(true);
      setLocalError(null);
      const res = await apiFetch(`/api/voice/undo/${commandResult.logId}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'আনডু করা সম্ভব হয়নি।');
      }
      setCommandResult(data);
      setUndoSecondsLeft(0);
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      speakBengaliReply(data.spokenReply, spokenEnabledRef.current);
    } catch (err: any) {
      setLocalError(err.message || 'আনডু করতে সমস্যা হয়েছে।');
    } finally {
      setUndoingAction(false);
    }
  };

  const loadHistory = async () => {
    try {
      setLoadingHistory(true);
      const res = await apiFetch('/api/voice/history');
      if (res.ok) {
        const rows = await res.json();
        setHistoryRows(Array.isArray(rows) ? rows : []);
      }
    } finally {
      setLoadingHistory(false);
    }
  };

  const toggleSpokenReply = () => {
    const next = !spokenEnabled;
    setSpokenEnabled(next);
    saveVoicePreferences({ spokenReplyEnabled: next });
    if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  if (!user) return null;

  const isListening = recorder.isRecording;
  const isUnderstanding = recorder.isTranscribing || processingCommand || confirmingAction;

  const statusBadge = isListening
    ? { label: 'শুনছি…', cls: 'bg-bad-soft text-bad-text border-bad-line' }
    : isUnderstanding
    ? { label: 'বুঝছি…', cls: 'bg-accent/18 text-accent-strong border-accent/40' }
    : commandResult?.status === 'pending_confirm'
    ? { label: 'নিশ্চিত করুন', cls: 'bg-soon/20 text-soon border-soon/40' }
    : commandResult?.status === 'executed'
    ? { label: 'হয়ে গেছে ✓', cls: 'bg-accent/20 text-accent-strong border-accent/45' }
    : commandResult?.status === 'ambiguous'
    ? { label: 'সদস্য বেছে নিন', cls: 'bg-soon/20 text-soon border-soon/40' }
    : null;

  const sampleCommands = isCoordinator
    ? [
        'কেয়ার রাডার দেখাও',
        'নতুন ভাই যোগ করো: হাসান, এলাকা কোটবাড়ি',
        'আজ তারেক ভাইকে ফলো-আপ দিয়েছি',
        'মাসআলা: সফরে নামাজ কসর কখন পড়ব?',
      ]
    : [
        'নতুন সদস্য যোগ করো, নাম রাকিব, এলাকা রামপুর',
        'রাকিবের আজ ফজরের জামাত হয়েছে',
        'আজ কার আমল রেকর্ড বাকি?',
        'মাসআলা: সফরে নামাজ কসর কখন পড়ব?',
      ];

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${toBanglaDigits(String(m).padStart(2, '0'))}:${toBanglaDigits(String(s).padStart(2, '0'))}`;
  };

  return (
    <>
      {/* Floating Mic Trigger Button (Left-docked above Mobile Nav and below Sidebar/Sheets) */}
      <div className="fixed bottom-[74px] left-3 lg:bottom-5 lg:left-[288px] z-30 no-print flex items-center gap-2">
        <button
          type="button"
          data-tour="floating-voice-btn"
          onClick={handleToggleMic}
          title="ভয়েস কমান্ড সেন্টার (Ctrl/⌘ + Shift + V)"
          aria-label="ভয়েস কমান্ড সেন্টার"
          className={`group relative h-11 sm:h-12 px-3.5 sm:px-4 rounded-full flex items-center gap-2 text-xs font-semibold transition-all shadow-lg cursor-pointer ${
            isListening
              ? 'bg-rose-600 text-white border border-bad-line shadow-[0_0_24px_rgba(244,63,94,0.45)]'
              : isOpen
              ? 'forest-btn-primary border border-accent-strong/50'
              : 'max-lg:bg-surface-solid/95 lg:glass border border-accent/45 text-text hover:border-accent/75 hover:bg-accent/18'
          }`}
        >
          {isListening && (
            <span className="absolute -inset-1 rounded-full border border-bad-line animate-ping pointer-events-none" />
          )}
          <Mic className={`w-4 h-4 shrink-0 ${isListening ? 'text-white' : isOpen ? 'text-accent-ink' : 'text-accent'}`} />
          <span className="hidden sm:inline">
            {isListening ? 'শুনছি…' : 'ভয়েস কমান্ড'}
          </span>
        </button>
      </div>

      {/* Voice Command Glass Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="ভয়েস কমান্ড সেন্টার"
          className="fixed bottom-[128px] left-3 right-3 sm:left-4 sm:right-auto sm:w-[430px] lg:bottom-20 lg:left-[288px] z-[75] no-print glass-modal rounded-[24px] flex flex-col max-h-[75vh] sm:max-h-[80vh] overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-line-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-accent/18 border border-accent/35 flex items-center justify-center text-accent shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-text flex items-center gap-2">
                  <span className="truncate">ভয়েস কমান্ড সেন্টার</span>
                  {statusBadge && (
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border whitespace-nowrap ${statusBadge.cls}`}>
                      {statusBadge.label}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-muted">
                  শর্টকাট: Ctrl/⌘ + Shift + V
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleSpokenReply}
                title={spokenEnabled ? 'ভয়েস উত্তর বন্ধ করুন' : 'ভয়েস উত্তর চালু করুন'}
                className="p-2 rounded-xl text-muted hover:text-text hover:bg-surface-2 transition-colors"
              >
                {spokenEnabled ? <Volume2 className="w-4 h-4 text-accent" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showHistory;
                  setShowHistory(next);
                  if (next) loadHistory();
                }}
                title="সাম্প্রতিক কমান্ড"
                className={`p-2 rounded-xl transition-colors ${
                  showHistory ? 'bg-accent/18 text-accent-strong' : 'text-muted hover:text-text hover:bg-surface-2'
                }`}
              >
                <History className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleClosePanel}
                title="বন্ধ করুন"
                className="p-2 rounded-xl text-muted hover:text-text hover:bg-surface-2 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="p-4 space-y-3 overflow-y-auto">
            {/* Honest Browser Limitation Notice + Continuous Mode Switch */}
            <div className="px-3 py-2 rounded-xl glass-2 flex items-center justify-between gap-2 text-[11px] text-muted">
              <span className="leading-snug">
                মাইক ট্যাপ বা শর্টকাটে চলে (ব্যাকগ্রাউন্ডে শোনা হয় না)
              </span>
              <label className="flex items-center gap-1.5 shrink-0 cursor-pointer text-accent-strong">
                <input
                  type="checkbox"
                  checked={continuousMode}
                  onChange={(e) => setContinuousMode(e.target.checked)}
                  className="w-3.5 h-3.5 accent-accent"
                />
                <span className="whitespace-nowrap flex items-center gap-1">
                  <Radio className="w-3 h-3 text-accent" />
                  ধারাবাহিক
                </span>
              </label>
            </div>

            {/* History Drawer */}
            {showHistory && (
              <div className="p-3 rounded-2xl glass-2 space-y-2 max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-[11px] font-medium text-accent-strong">
                  <span>সাম্প্রতিক ভয়েস কমান্ড</span>
                  {loadingHistory && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </div>
                {historyRows.length === 0 && !loadingHistory ? (
                  <p className="text-[11px] text-muted">এখনো কোনো ভয়েস কমান্ড ইতিহাস নেই।</p>
                ) : (
                  historyRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => {
                        setEditableTranscript(row.transcript);
                        setShowHistory(false);
                      }}
                      className="w-full text-left p-2 rounded-xl bg-surface-1 hover:bg-surface-2 border border-line-1 text-[11px] space-y-0.5 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-text font-medium truncate">“{row.transcript}”</span>
                        <span className="text-[10px] text-muted font-mono shrink-0">{row.status}</span>
                      </div>
                      {row.replyText && (
                        <div className="text-[10px] text-muted truncate">{row.replyText}</div>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}

            {/* Mic Wave / Record Trigger Bar */}
            <div className="p-3.5 rounded-2xl glass-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleToggleMic}
                disabled={isUnderstanding}
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-all ${
                  isListening
                    ? 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.45)]'
                    : 'forest-btn-primary'
                }`}
              >
                {isListening ? (
                  <Square className="w-5 h-5 fill-current" />
                ) : isUnderstanding ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>

              <div className="flex-1 min-w-0">
                {isListening ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-bad-text font-medium">কথা বলুন (চুপ হলে নিজেই থামবে)</span>
                      <span className="font-mono tabular-nums text-text">
                        {formatTimer(recorder.recordingSeconds)}
                      </span>
                    </div>
                    {/* Real WebAudio Level Bars */}
                    <div className="flex items-end gap-1 h-6">
                      {[0.45, 0.75, 1, 0.85, 0.65, 0.95, 0.7, 0.5, 0.88, 0.6, 0.8, 0.45].map((weight, i) => {
                        const heightPct = Math.max(18, Math.min(100, Math.round((recorder.audioLevel * weight * 145) + 18)));
                        return (
                          <div
                            key={i}
                            className="flex-1 rounded-full bg-gradient-to-t from-accent to-rose-400 transition-all duration-75"
                            style={{ height: `${heightPct}%` }}
                          />
                        );
                      })}
                    </div>
                    {recorder.livePreviewText && (
                      <div className="text-[11px] text-muted truncate">
                        প্রিভিউ: {recorder.livePreviewText}
                      </div>
                    )}
                  </div>
                ) : isUnderstanding ? (
                  <div className="flex items-center gap-2 text-xs text-accent-strong">
                    <Loader2 className="w-4 h-4 animate-spin text-accent" />
                    <span>
                      {recorder.isTranscribing
                        ? 'Gemini বাংলা কথা রূপান্তর করছে…'
                        : confirmingAction
                        ? 'আপডেট সংরক্ষণ হচ্ছে…'
                        : 'কমান্ড বিশ্লেষণ চলছে…'}
                    </span>
                  </div>
                ) : (
                  <div>
                    <div className="text-xs font-medium text-text">
                      মাইকে ট্যাপ করে বাংলায় বলুন
                    </div>
                    <div className="text-[11px] text-muted">
                      নীরবতা পেলে অটো-থামবে অথবা নিচে লিখে পাঠান
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Editable Transcript / Typing Fallback */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runVoiceTextCommand(editableTranscript);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={editableTranscript}
                onChange={(e) => setEditableTranscript(e.target.value)}
                placeholder="বাংলা কমান্ড লিখুন বা সম্পাদনা করুন..."
                className="flex-1 h-10 rounded-xl forest-input px-3 text-xs text-text placeholder:text-faint"
              />
              <Button
                type="submit"
                size="sm"
                disabled={isListening || isUnderstanding || !editableTranscript.trim()}
                className="h-10 px-3.5 shrink-0 gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                চালান
              </Button>
            </form>

            {/* Recorder / API Errors */}
            {(recorder.error || localError) && (
              <div className="p-3 rounded-2xl glass-alert text-xs text-bad-text space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-bad shrink-0 mt-0.5" />
                  <span>{localError || recorder.error?.message}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {recorder.error?.code === 'model' && recorder.hasBrowserSpeechSupport && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        recorder.listenWithBrowserSpeech((text) => {
                          setEditableTranscript(text);
                          runVoiceTextCommand(text);
                        })
                      }
                      disabled={recorder.isTranscribing || processingCommand}
                      className="h-7 text-[11px] gap-1 border-accent/45 text-accent-strong"
                    >
                      <Mic className={`w-3 h-3 ${recorder.isBrowserListening ? 'animate-pulse text-rose-400' : ''}`} />
                      {recorder.isBrowserListening ? 'শুনছি… (থামাতে চাপুন)' : 'ব্রাউজার ভয়েসে বলুন'}
                    </Button>
                  )}
                  {recorder.recordedBlobs.length > 0 && recorder.error && !recorder.error.serverKeyMissing && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => recorder.retryTranscription()}
                      disabled={recorder.isTranscribing}
                      className="h-7 text-[11px] gap-1 border-bad-line text-bad-text"
                    >
                      <RefreshCw className="w-3 h-3" />
                      আবার রূপান্তর চেষ্টা করুন (রেকর্ড ছাড়াই)
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Ambiguous Candidate Disambiguation (< 0.75 or multiple matches) */}
            {commandResult?.status === 'ambiguous' && commandResult.candidates && commandResult.candidates.length > 0 && (
              <div className="p-3.5 rounded-2xl glass-hot space-y-2.5">
                <div className="text-xs font-medium text-soon">
                  {commandResult.spokenReply}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {commandResult.candidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => runVoiceTextCommand(commandResult.transcript, cand.id)}
                      className="px-3 py-1.5 rounded-xl bg-surface-2 hover:bg-accent/20 border border-soon/35 hover:border-accent/50 text-left transition-colors"
                    >
                      <div className="text-xs font-semibold text-text">{cand.name}</div>
                      <div className="text-[10px] text-muted">
                        {cand.area || 'এলাকা নেই'} · {cand.matchReason}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Pending Write Confirmation */}
            {commandResult?.status === 'pending_confirm' && (
              <div className="p-3.5 rounded-2xl glass-hot space-y-3">
                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-wider font-mono text-soon">
                    নিশ্চিতকরণ প্রয়োজন
                  </div>
                  <div className="text-xs font-semibold text-text">
                    {commandResult.actionPreview || commandResult.spokenReply}
                  </div>
                  <div className="text-[11px] text-muted">
                    চাইলে মাইকে “হ্যাঁ” অথবা “না” বলতে পারেন।
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleConfirmDecision(commandResult.logId, true)}
                    disabled={confirmingAction}
                    className="flex-1 gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    হ্যাঁ, নিশ্চিত করুন
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleConfirmDecision(commandResult.logId, false)}
                    disabled={confirmingAction}
                    className="gap-1.5 border-bad-line text-bad-text hover:bg-bad-soft"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    না, বাতিল
                  </Button>
                </div>
              </div>
            )}

            {/* Executed Result + Optional Care Radar / Member Links + 10s Undo */}
            {commandResult && !['pending_confirm', 'ambiguous'].includes(commandResult.status) && (
              <div
                className={`p-3.5 rounded-2xl space-y-2.5 ${
                  commandResult.status === 'refused' || commandResult.status === 'error'
                    ? 'glass-alert'
                    : commandResult.status === 'undone' || commandResult.status === 'cancelled'
                    ? 'glass-2'
                    : 'bg-accent/10 border border-accent/30'
                }`}
              >
                <div className="text-xs text-text leading-relaxed">
                  {commandResult.spokenReply}
                </div>

                {/* Care Radar inline items */}
                {Array.isArray(commandResult.data?.tasks) && commandResult.data.tasks.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {commandResult.data.tasks.slice(0, 5).map((t: any) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => navigate(`/contacts/${t.contactId}`)}
                        className="w-full p-2 rounded-xl bg-surface-2 hover:bg-surface-2 border border-line-1 flex items-center justify-between gap-2 text-left text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-text truncate">
                            {t.memberName || 'সদস্য'} · {t.urgency === 'urgent' ? 'জরুরি' : 'শীঘ্রই'}
                          </div>
                          <div className="text-[10px] text-muted truncate">{t.reasonBn}</div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-accent shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Member search inline results */}
                {Array.isArray(commandResult.data?.contacts) && commandResult.data.contacts.length > 1 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {commandResult.data.contacts.slice(0, 5).map((c: any) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => navigate(`/contacts/${c.id}`)}
                        className="px-2.5 py-1 rounded-full bg-surface-2 hover:bg-accent/20 text-[11px] text-text flex items-center gap-1"
                      >
                        <span>{c.name}</span>
                        <ArrowUpRight className="w-3 h-3 text-accent" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Islamic QA compact preview card */}
                {commandResult.data?.qaAnswer && (
                  <div className="p-2.5 rounded-xl bg-surface-1 border border-line-1 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-accent/15 text-accent-strong border border-accent/30">
                        {commandResult.data.qaAnswer.verificationStatus === 'scholar_verified'
                          ? 'আলেম যাচাইকৃত'
                          : commandResult.data.qaAnswer.verificationStatus === 'verified'
                          ? 'দলিল যাচাইকৃত'
                          : commandResult.data.qaAnswer.verificationStatus === 'partial'
                          ? 'আংশিক যাচাইকৃত'
                          : commandResult.data.qaAnswer.verificationStatus === 'crisis'
                          ? 'জরুরি সহায়তা'
                          : commandResult.data.qaAnswer.verificationStatus === 'refused'
                          ? 'নিরাপত্তা নীতি'
                          : 'আরও দলিল প্রয়োজন'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          navigate(commandResult.data?.route || '/islamic-qa');
                        }}
                        className="text-[11px] text-accent-strong hover:underline flex items-center gap-1 font-medium"
                      >
                        <span>বিস্তারিত দলিল দেখুন</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                    {((Array.isArray(commandResult.data.qaAnswer.evidence) &&
                      commandResult.data.qaAnswer.evidence.length > 0) ||
                      (Array.isArray(commandResult.data.qaAnswer.citedSources) &&
                        commandResult.data.qaAnswer.citedSources.length > 0)) && (
                      <div className="flex flex-wrap gap-1">
                        {(commandResult.data.qaAnswer.evidence || []).slice(0, 2).map((ev: any, idx: number) => (
                          <span
                            key={`ev-${idx}`}
                            className="text-[10px] px-2 py-0.5 rounded-md bg-surface-2 text-muted border border-line-1"
                          >
                            {ev.ref}
                          </span>
                        ))}
                        {(commandResult.data.qaAnswer.citedSources || []).slice(0, 3).map((cs: any, idx: number) => (
                          <span
                            key={`cs-${idx}`}
                            className="text-[10px] px-2 py-0.5 rounded-md bg-surface-2 text-muted border border-line-1"
                          >
                            {cs.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 10-second Undo Bar */}
                {commandResult.status === 'executed' && commandResult.undoAvailable && undoSecondsLeft > 0 && (
                  <div className="pt-2 border-t border-line-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-accent-strong font-mono tabular-nums">
                      আনডু সময়: {toBanglaDigits(undoSecondsLeft)} সে.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleUndo}
                      disabled={undoingAction}
                      className="h-7 px-2.5 text-[11px] gap-1 border-accent/40 text-accent-strong"
                    >
                      {undoingAction ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                      আনডু করুন
                    </Button>
                  </div>
                )}

                <div className="flex items-center justify-between text-[10px] text-muted pt-0.5">
                  <span className="font-mono">
                    {commandResult.intent} · {Math.round((commandResult.confidence || 0) * 100)}%
                  </span>
                  <span className="font-mono tabular-nums">
                    {commandResult.latencyMs}ms
                  </span>
                </div>
              </div>
            )}

            {/* Quick Sample Chips */}
            {!commandResult && !isListening && (
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider font-mono text-muted">
                  উদাহরণ কমান্ড
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sampleCommands.map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => {
                        setEditableTranscript(cmd);
                        runVoiceTextCommand(cmd);
                      }}
                      className="px-2.5 py-1 rounded-full glass-2 hover:border-accent/45 text-[11px] text-accent-strong transition-colors text-left"
                    >
                      “{cmd}”
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
