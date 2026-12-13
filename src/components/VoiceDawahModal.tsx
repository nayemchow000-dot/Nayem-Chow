import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Button,
} from './ui';
import {
  Mic,
  Square,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Edit3,
  XCircle,
  Loader2,
  Check,
  Volume2,
  RotateCcw,
  Upload,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { AiVoiceEntry, CustomCategory, STAGES, Priority } from '../types';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { isAndroidBrowser } from '../lib/voicePrefs';

interface VoiceDawahModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: {
    id: string;
    name: string;
    currentStage?: number;
    priorityLevel?: string;
    categoryTags?: string[];
  };
  initialPendingEntry?: AiVoiceEntry | null;
  initialTranscription?: string | null;
  allCategories?: CustomCategory[];
  onApproved?: () => void;
}

export default function VoiceDawahModal({
  open,
  onOpenChange,
  member,
  initialPendingEntry = null,
  initialTranscription = null,
  allCategories: providedCategories,
  onApproved,
}: VoiceDawahModalProps) {
  const { user } = useAuth();
  // Workflow steps: 'record' -> 'transcribed' -> 'review' -> 'done'
  const [step, setStep] = useState<'record' | 'transcribed' | 'review' | 'done'>('record');

  // Transcription & AI state
  const [originalTranscription, setOriginalTranscription] = useState('');
  const [editedTranscription, setEditedTranscription] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [savingApproval, setSavingApproval] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [transcribeMeta, setTranscribeMeta] = useState<string | null>(null);

  // Review screen state
  const [pendingEntry, setPendingEntry] = useState<AiVoiceEntry | null>(null);
  const [categories, setCategories] = useState<CustomCategory[]>(providedCategories || []);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(new Set());
  const [editableObservations, setEditableObservations] = useState<string[]>([]);
  const [applyStage, setApplyStage] = useState<number | ''>('');
  const [applyPriority, setApplyPriority] = useState<Priority | ''>('');
  const [isEditingInReview, setIsEditingInReview] = useState(false);
  const [selfVsAdminComparison, setSelfVsAdminComparison] = useState<string | null>(null);
  const [monitoringConsented, setMonitoringConsented] = useState<boolean>(false);

  const recorder = useVoiceRecorder({
    mode: 'note',
    maxDurationSec: 300,
    onTranscribed: ({ transcription, modelUsed, latencyMs }) => {
      setOriginalTranscription(transcription);
      setEditedTranscription(transcription);
      setTranscribeMeta(
        modelUsed ? `Gemini (${modelUsed}${latencyMs ? ` · ${(latencyMs / 1000).toFixed(1)}s` : ''})` : null
      );
      setStep('transcribed');
    },
  });

  // Reset or load initial pending entry when modal opens
  useEffect(() => {
    if (!open) {
      if (recorder.isRecording) recorder.stopRecording();
      return;
    }
    setLocalError(null);
    recorder.clearError();
    setTranscribeMeta(null);

    if (initialPendingEntry) {
      setPendingEntry(initialPendingEntry);
      setOriginalTranscription(initialPendingEntry.originalTranscription);
      setEditedTranscription(initialPendingEntry.editedTranscription);
      setEditableObservations(initialPendingEntry.aiObservations || []);
      setSelectedCategoryIds(
        new Set((initialPendingEntry.suggestedIndicators || []).map((s) => s.categoryId))
      );
      setApplyStage(initialPendingEntry.indicatorUpdates?.suggestedStage || '');
      setApplyPriority((initialPendingEntry.indicatorUpdates?.suggestedPriority as Priority) || '');
      setStep('review');
      if (!providedCategories || providedCategories.length === 0) {
        apiFetch('/api/custom-categories')
          .then((r) => (r.ok ? r.json() : []))
          .then((cats) => setCategories(Array.isArray(cats) ? cats : []))
          .catch(() => {});
      }
    } else if (initialTranscription && initialTranscription.trim()) {
      setStep('transcribed');
      setPendingEntry(null);
      setOriginalTranscription(initialTranscription.trim());
      setEditedTranscription(initialTranscription.trim());
      recorder.resetAudio();
    } else {
      setStep('record');
      setPendingEntry(null);
      setOriginalTranscription('');
      setEditedTranscription('');
      recorder.resetAudio();
      setSelectedCategoryIds(new Set());
      setEditableObservations([]);
      setApplyStage('');
      setApplyPriority('');
      setIsEditingInReview(false);
      setSelfVsAdminComparison(null);
      setMonitoringConsented(false);
    }
  }, [open, initialPendingEntry, initialTranscription]);

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    recorder.transcribeUploadedFile(file);
    e.target.value = '';
  };

  const handleAnalyzeText = async () => {
    if (!editedTranscription.trim()) {
      setLocalError('অনুগ্রহ করে বাংলা পর্যবেক্ষণ নোট লিখুন বা ভয়েস রেকর্ড করুন।');
      return;
    }
    try {
      setAnalyzing(true);
      setLocalError(null);
      const res = await apiFetch('/api/ai/analyze-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId: member.id,
          transcription: editedTranscription.trim(),
          originalTranscription: (originalTranscription || editedTranscription).trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI বিশ্লেষণ ব্যর্থ হয়েছে');

      const entry: AiVoiceEntry = data.entry;
      setPendingEntry(entry);
      if (Array.isArray(data.allCategories)) {
        setCategories(data.allCategories);
      }
      setEditableObservations(entry.aiObservations || []);
      // Only auto-check high-confidence suggested indicators; NEVER auto-check uncertain ones!
      setSelectedCategoryIds(
        new Set((entry.suggestedIndicators || []).map((s) => s.categoryId))
      );
      setApplyStage(entry.indicatorUpdates?.suggestedStage || '');
      setApplyPriority((entry.indicatorUpdates?.suggestedPriority as Priority) || '');
      setSelfVsAdminComparison(data.selfVsAdminComparison || null);
      setMonitoringConsented(Boolean(data.monitoringConsented));
      setStep('review');
    } catch (err: any) {
      setLocalError(err.message || 'AI বিশ্লেষণ করতে সমস্যা হয়েছে।');
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  };

  const handleApproveAndSave = async () => {
    if (!pendingEntry) return;
    try {
      setSavingApproval(true);
      setLocalError(null);
      const updates = pendingEntry.indicatorUpdates || {};
      const res = await apiFetch(`/api/ai/voice-entries/${pendingEntry.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editedTranscription,
          approvedCategoryIds: Array.from(selectedCategoryIds),
          approvedObservations: editableObservations.filter((o) => o.trim()),
          applyStage: applyStage ? Number(applyStage) : undefined,
          applyPriority: applyPriority || undefined,
          fajrTarget: updates.fajrTarget ?? undefined,
          jummahTarget: updates.jummahTarget ?? undefined,
          deeniyatTarget: updates.deeniyatTarget ?? undefined,
          tafseerTarget: updates.tafseerTarget ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সংরক্ষণ ব্যর্থ হয়েছে');

      setStep('done');
      if (onApproved) onApproved();
    } catch (err: any) {
      setLocalError(err.message || 'অনুমোদন সংরক্ষণে সমস্যা হয়েছে।');
    } finally {
      setSavingApproval(false);
    }
  };

  const handleCancelPending = async () => {
    if (pendingEntry && pendingEntry.status === 'pending') {
      try {
        await apiFetch(`/api/ai/voice-entries/${pendingEntry.id}/cancel`, {
          method: 'POST',
        });
      } catch {
        // ignore cancel failure
      }
    }
    onOpenChange(false);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const displayError = localError || recorder.error?.message || null;
  const android = isAndroidBrowser();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg text-text">
            <Mic className="w-5 h-5 text-accent" />
            <span>AI ভয়েস নোট ও প্রোফাইল আপডেট</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted">
            সদস্য: <span className="text-accent-strong font-medium">{member.name}</span> · ID:{' '}
            <span className="font-mono">{member.id.slice(0, 8)}</span>
          </DialogDescription>
        </DialogHeader>

        {displayError && (
          <div className="p-3 rounded-xl bg-bad-soft border border-bad-line text-bad text-xs flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2 flex-1 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayError}</span>
            </div>
            {recorder.recordedBlobs.length > 0 && !recorder.isTranscribing && (
              <button
                type="button"
                onClick={() => recorder.retryTranscription()}
                className="px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 text-text text-[11px] flex items-center gap-1 shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                আবার চেষ্টা করুন
              </button>
            )}
          </div>
        )}

        <div className="p-3 rounded-xl bg-accent/10 border border-accent/25 text-accent-strong text-[11px] leading-relaxed">
          {user?.role === 'member'
            ? 'আপনার ভয়েস নোট বিশ্লেষণের পর আপনার চূড়ান্ত অনুমোদন ছাড়া কোনো তথ্য পরিবর্তন হবে না।'
            : 'সদস্যের Self Report এবং Admin Observation আলাদা রাখা হয়েছে। অনুমোদনের আগে কোনো তথ্য পরিবর্তন হবে না।'}
        </div>

        {/* STEP 1 & 2: RECORD & EDIT TRANSCRIPTION */}
        {(step === 'record' || step === 'transcribed') && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl glass-2 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-medium text-text">১. বাংলায় ভয়েস নোট রেকর্ড করুন</h4>
                  <p className="text-xs text-muted mt-0.5">
                    সর্বোচ্চ ৫ মিনিট · সদস্যের সালাহ, মসজিদ, ইলমি মুহাজারা বা যোগাযোগ সম্পর্কে বলুন।
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!recorder.isRecording ? (
                    <>
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-surface-2 hover:bg-surface-2 border border-line-1 text-text cursor-pointer min-h-[40px] transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        অডিও ফাইল
                        <input
                          type="file"
                          accept="audio/*"
                          onChange={handleAudioFileUpload}
                          className="hidden"
                        />
                      </label>
                      <Button
                        type="button"
                        onClick={() => recorder.startRecording()}
                        className="gap-2 min-h-[40px]"
                      >
                        <Mic className="w-4 h-4" />
                        রেকর্ডিং শুরু
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => recorder.stopRecording()}
                      variant="destructive"
                      className="gap-2 min-h-[40px]"
                    >
                      <Square className="w-4 h-4" />
                      থামান ({formatTimer(recorder.recordingSeconds)})
                    </Button>
                  )}
                </div>
              </div>

              {!android && (
                <label className="inline-flex items-center gap-2 text-[11px] text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recorder.livePreviewEnabled}
                    onChange={(e) => recorder.setLivePreviewEnabled(e.target.checked)}
                    disabled={recorder.isRecording}
                    className="accent-accent"
                  />
                  <span>লাইভ প্রিভিউ (SpeechRecognition) — চূড়ান্ত টেক্সট Gemini থেকে আসবে</span>
                </label>
              )}

              {recorder.isRecording && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs text-bad font-mono tabular-nums">
                      রেকর্ডিং চলছে: {formatTimer(recorder.recordingSeconds)} / 05:00
                    </div>
                    <div className="flex items-end gap-1 h-6" aria-hidden="true">
                      {[0.45, 0.7, 1, 0.8, 0.6, 0.35].map((mult, i) => {
                        const h = Math.max(4, Math.round((0.18 + recorder.audioLevel * mult) * 22));
                        return (
                          <span
                            key={i}
                            className="w-1 rounded-full bg-accent transition-all duration-75"
                            style={{ height: `${h}px` }}
                          />
                        );
                      })}
                    </div>
                  </div>
                  {recorder.livePreviewText && (
                    <div className="text-[11px] text-muted italic truncate">
                      লাইভ প্রিভিউ: {recorder.livePreviewText}
                    </div>
                  )}
                </div>
              )}

              {recorder.audioUrl && !recorder.isRecording && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-line-1">
                  <div className="flex items-center gap-2 flex-1">
                    <Volume2 className="w-4 h-4 text-accent shrink-0" />
                    <audio controls src={recorder.audioUrl} className="h-9 w-full" />
                  </div>
                  <Button
                    type="button"
                    onClick={() => recorder.retryTranscription()}
                    disabled={recorder.isTranscribing}
                    variant="outline"
                    className="gap-2 shrink-0 min-h-[40px]"
                  >
                    {recorder.isTranscribing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        রূপান্তর হচ্ছে...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-accent" />
                        টেক্সটে রূপান্তর করুন
                      </>
                    )}
                  </Button>
                </div>
              )}

              {recorder.offlineQueue.length > 0 && (
                <div className="p-2.5 rounded-xl bg-soon/10 border border-soon/30 flex items-center justify-between gap-2 text-[11px] text-soon">
                  <span className="flex items-center gap-1.5">
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    অফলাইন কিউ-তে {recorder.offlineQueue.length}টি অডিও জমা আছে
                  </span>
                  <button
                    type="button"
                    onClick={() => recorder.retryOfflineItem(recorder.offlineQueue[0].id)}
                    className="px-2 py-1 rounded-lg bg-soon/20 hover:bg-soon/30 text-text font-medium"
                  >
                    এখন পাঠান
                  </button>
                </div>
              )}
            </div>

            {/* Editable Bengali Transcription Box (visible before AI analysis) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-muted">
                  ২. বাংলা ট্রান্সক্রিপশন (বিশ্লেষণের আগে সম্পাদনা করতে পারবেন)
                </label>
                {recorder.isTranscribing ? (
                  <span className="text-[11px] text-accent flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    বাংলায় রূপান্তর হচ্ছে...
                  </span>
                ) : step === 'transcribed' ? (
                  <span className="text-[11px] text-accent">
                    {transcribeMeta ? `সম্পন্ন · ${transcribeMeta}` : 'ট্রান্সক্রিপশন সম্পন্ন'}
                  </span>
                ) : null}
              </div>
              <textarea
                rows={4}
                value={editedTranscription}
                onChange={(e) => {
                  setEditedTranscription(e.target.value);
                  if (!originalTranscription) setOriginalTranscription(e.target.value);
                }}
                placeholder="উদাহরণ: এই ভাই এখন নিয়মিত মসজিদে আসে, ইলমি মুহাজারায় মাঝে মাঝে আসে, বয়ানে উপস্থিত হয় এবং ফোন দিলে কথা বলা যায়।"
                className="w-full rounded-xl forest-input p-3 text-sm text-text placeholder:text-faint"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                বাতিল
              </Button>
              <Button
                type="button"
                onClick={handleAnalyzeText}
                disabled={analyzing || !editedTranscription.trim()}
                className="gap-2 min-h-[40px]"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    AI বিশ্লেষণ চলছে...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    AI বিশ্লেষণ ও রিভিউ দেখুন
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: AI REVIEW & EXPLICIT ADMIN APPROVAL */}
        {step === 'review' && pendingEntry && (
          <div className="space-y-5">
            {/* Member & Transcription Summary */}
            <div className="p-4 rounded-2xl glass-2 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted">মূল ভয়েস ট্রান্সক্রিপশন</span>
                <button
                  type="button"
                  onClick={() => setIsEditingInReview(!isEditingInReview)}
                  className="text-xs text-accent hover:underline flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {isEditingInReview ? 'সম্পাদনা শেষ' : 'সম্পাদনা (Edit)'}
                </button>
              </div>
              {isEditingInReview ? (
                <textarea
                  rows={3}
                  value={editedTranscription}
                  onChange={(e) => setEditedTranscription(e.target.value)}
                  className="w-full rounded-xl forest-input p-2.5 text-sm text-text"
                />
              ) : (
                <p className="text-sm text-text leading-relaxed">“{editedTranscription}”</p>
              )}
            </div>

            {monitoringConsented && selfVsAdminComparison && (
              <div className="p-4 rounded-2xl bg-accent/10 border border-accent/30 space-y-1.5">
                <div className="eyebrow text-accent">Self Report ↔ Admin Observation</div>
                <p className="text-xs text-text/90 leading-relaxed">{selfVsAdminComparison}</p>
              </div>
            )}

            {/* AI-Understood Observations */}
            <div className="space-y-2">
              <h4 className="eyebrow text-muted">
                AI-অনুধাবিত পর্যবেক্ষণ (Observations)
              </h4>
              <div className="space-y-1.5">
                {editableObservations.map((obs, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    {isEditingInReview ? (
                      <input
                        value={obs}
                        onChange={(e) => {
                          const next = [...editableObservations];
                          next[idx] = e.target.value;
                          setEditableObservations(next);
                        }}
                        className="flex-1 rounded-xl forest-input px-3 py-1.5 text-xs text-text"
                      />
                    ) : (
                      <div className="text-xs text-text/90 glass-2 rounded-xl px-3 py-2 w-full">
                        • {obs}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Existing Indicators */}
            <div className="space-y-1.5">
              <h4 className="eyebrow text-muted">
                বিদ্যমান ইনডিকেটর (Existing Indicators)
              </h4>
              <div className="text-xs text-muted">
                {(pendingEntry.existingIndicators || []).length > 0
                  ? pendingEntry.existingIndicators.map((c) => c.banglaName || c.name).join(' · ')
                  : 'এখনো কোনো ক্যাটাগরি যুক্ত নেই'}
              </div>
            </div>

            {/* Newly Suggested Indicators */}
            <div className="space-y-2">
              <h4 className="eyebrow text-accent">
                নতুন প্রস্তাবিত ইনডিকেটর (ডাটাবেস ক্যাটাগরি আইডিসহ)
              </h4>
              {(pendingEntry.suggestedIndicators || []).length === 0 ? (
                <p className="text-xs text-muted">কোনো নিশ্চিত নতুন ক্যাটাগরি প্রস্তাবিত হয়নি।</p>
              ) : (
                <div className="space-y-2">
                  {pendingEntry.suggestedIndicators.map((sug) => {
                    const checked = selectedCategoryIds.has(sug.categoryId);
                    return (
                      <label
                        key={sug.categoryId}
                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                          checked
                            ? 'bg-accent/12 border-accent/40'
                            : 'glass-2 hover:border-line-2'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCategory(sug.categoryId)}
                          className="mt-1 accent-accent"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-medium text-text">
                              {sug.banglaName || sug.name}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-muted">
                              ID: {sug.categoryId.slice(0, 8)} · {Math.round((sug.confidence || 0.85) * 100)}%
                            </span>
                          </div>
                          <p className="text-xs text-muted mt-0.5">{sug.reason}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Uncertain Observations (Requires Confirmation, NOT auto-selected) */}
            {(pendingEntry.uncertainObservations || []).length > 0 && (
              <div className="space-y-2">
                <h4 className="eyebrow text-soon flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  নিশ্চিতকরণ প্রয়োজন (Uncertain Observations — স্বয়ংক্রিয়ভাবে নির্বাচিত নয়)
                </h4>
                <div className="space-y-2">
                  {pendingEntry.uncertainObservations.map((u, idx) => {
                    const checked = u.possibleCategoryId ? selectedCategoryIds.has(u.possibleCategoryId) : false;
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl glass-hot space-y-1.5"
                      >
                        <div className="text-xs text-gold font-medium">“{u.statement}”</div>
                        <div className="text-xs text-muted">{u.question}</div>
                        {u.possibleCategoryId && (
                          <label className="inline-flex items-center gap-2 text-xs text-soon cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCategory(u.possibleCategoryId!)}
                              className="accent-soon"
                            />
                            <span>সম্ভাব্য ক্যাটাগরি যুক্ত করুন: {u.possibleCategoryName}</span>
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Manual/Additional Category Picker when Editing */}
            {isEditingInReview && categories.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-line-1">
                <h4 className="text-xs font-semibold text-muted">সব ক্যাটাগরি থেকে নির্বাচন/সংশোধন</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-1">
                  {categories.map((cat) => (
                    <label
                      key={cat.id}
                      className="flex items-center gap-2 text-xs text-text/85 p-2 rounded-xl glass-2 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedCategoryIds.has(cat.id)}
                        onChange={() => toggleCategory(cat.id)}
                        className="accent-accent"
                      />
                      <span className="truncate">{cat.banglaName || cat.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Stage & Priority Suggested Updates */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl glass-2">
              <div className="space-y-1">
                <label className="text-[11px] text-muted">গ্রোথ স্টেজ আপডেট (ঐচ্ছিক)</label>
                <select
                  value={applyStage}
                  onChange={(e) => setApplyStage(e.target.value ? Number(e.target.value) : '')}
                  className="w-full h-9 rounded-xl forest-input px-2.5 text-xs text-text"
                >
                  <option value="" className="bg-surface-solid">বর্তমান স্টেজ অপরিবর্তিত ({member.currentStage || 1})</option>
                  {STAGES.map((s, idx) => (
                    <option key={idx} value={idx + 1} className="bg-surface-solid">
                      {idx + 1}. {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted">প্রায়োরিটি লেভেল (ঐচ্ছিক)</label>
                <select
                  value={applyPriority}
                  onChange={(e) => setApplyPriority((e.target.value as Priority) || '')}
                  className="w-full h-9 rounded-xl forest-input px-2.5 text-xs text-text"
                >
                  <option value="" className="bg-surface-solid">অপরিবর্তিত</option>
                  <option value="growing" className="bg-surface-solid">Growing</option>
                  <option value="stable" className="bg-surface-solid">Stable</option>
                  <option value="needs_attention" className="bg-surface-solid">Needs Attention</option>
                  <option value="high_priority" className="bg-surface-solid">High Priority</option>
                </select>
              </div>
            </div>

            {/* 3 Explicit Action Buttons: Approve, Edit, Cancel */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line-1">
              <Button
                type="button"
                variant="destructive"
                onClick={handleCancelPending}
                className="gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                Cancel
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditingInReview(!isEditingInReview)}
                  className="gap-1.5"
                >
                  <Edit3 className="w-4 h-4" />
                  {isEditingInReview ? 'Done Editing' : 'Edit'}
                </Button>

                <Button
                  type="button"
                  onClick={handleApproveAndSave}
                  disabled={savingApproval}
                  className="gap-1.5 min-h-[40px]"
                >
                  {savingApproval ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      সংরক্ষণ হচ্ছে...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Approve & Save
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: DONE */}
        {step === 'done' && (
          <div className="py-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-accent/18 border border-accent/35 text-accent flex items-center justify-center mx-auto">
              <Check className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-semibold text-text">
                অনুমোদিত তথ্য ও AI গ্যাপ অ্যানালাইসিস সংরক্ষিত হয়েছে
              </h4>
              <p className="text-xs text-muted">
                {member.name}-এর প্রোফাইল, অডিট লগ এবং পরবর্তী দাওয়াহ গাইডেন্স সফলভাবে আপডেট হয়েছে।
              </p>
            </div>
            <div className="flex justify-center gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStep('record');
                  setOriginalTranscription('');
                  setEditedTranscription('');
                  setTranscribeMeta(null);
                  recorder.resetAudio();
                }}
                className="gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                আরেকটি ভয়েস নোট দিন
              </Button>
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
              >
                সম্পন্ন
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
