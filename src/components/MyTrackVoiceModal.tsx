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
  Loader2,
  Check,
  Volume2,
  Upload,
  RotateCcw,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { TrackerItem } from '../types';
import { apiFetch } from '../lib/api';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { isAndroidBrowser } from '../lib/voicePrefs';

interface ExtractedLog {
  targetName: string | null;
  description: string;
  outcome: string | null;
}

interface MyTrackVoiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reportDate: string;
  trackerItems: TrackerItem[];
  currentCheckedMap: Record<string, boolean>;
  currentNote: string;
  onApplyUpdates: (payload: {
    mergedItems: Record<string, boolean>;
    dawahLogsToAdd: ExtractedLog[];
    noteToAppend: string | null;
  }) => Promise<void>;
}

export default function MyTrackVoiceModal({
  open,
  onOpenChange,
  reportDate,
  trackerItems,
  currentCheckedMap,
  currentNote,
  onApplyUpdates,
}: MyTrackVoiceModalProps) {
  const [step, setStep] = useState<'record' | 'review' | 'done'>('record');
  const [transcription, setTranscription] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [transcribeMeta, setTranscribeMeta] = useState<string | null>(null);

  // Review state
  const [summary, setSummary] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [dawahLogs, setDawahLogs] = useState<ExtractedLog[]>([]);
  const [extractedNote, setExtractedNote] = useState('');
  const [includeNote, setIncludeNote] = useState(true);

  const recorder = useVoiceRecorder({
    mode: 'note',
    maxDurationSec: 300,
    onTranscribed: ({ transcription: text, modelUsed, latencyMs }) => {
      setTranscription(text);
      setTranscribeMeta(
        modelUsed ? `Gemini (${modelUsed}${latencyMs ? ` · ${(latencyMs / 1000).toFixed(1)}s` : ''})` : null
      );
    },
  });

  useEffect(() => {
    if (!open) {
      if (recorder.isRecording) recorder.stopRecording();
      return;
    }
    setStep('record');
    setLocalError(null);
    recorder.clearError();
    recorder.resetAudio();
    setTranscribeMeta(null);
    setTranscription('');
    setSummary('');
    setSelectedKeys(new Set());
    setDawahLogs([]);
    setExtractedNote('');
    setIncludeNote(true);
  }, [open]);

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    recorder.transcribeUploadedFile(file);
    e.target.value = '';
  };

  const handleAnalyze = async () => {
    if (!transcription.trim()) {
      setLocalError('অনুগ্রহ করে বাংলায় বলুন অথবা লিখুন।');
      return;
    }
    try {
      setAnalyzing(true);
      setLocalError(null);
      const res = await apiFetch('/api/my-track/analyze-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcription: transcription.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'AI বিশ্লেষণ ব্যর্থ হয়েছে');

      setSelectedKeys(new Set(Array.isArray(data.matchedItemKeys) ? data.matchedItemKeys : []));
      setDawahLogs(Array.isArray(data.extractedDawahLogs) ? data.extractedDawahLogs : []);
      setExtractedNote(data.extractedNote || '');
      setIncludeNote(Boolean(data.extractedNote));
      setSummary(data.summary || '');
      setStep('review');
    } catch (err: any) {
      setLocalError(err?.message || 'AI বিশ্লেষণে সমস্যা হয়েছে।');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApply = async () => {
    try {
      setApplying(true);
      setLocalError(null);
      const mergedItems: Record<string, boolean> = { ...currentCheckedMap };
      selectedKeys.forEach((k) => {
        mergedItems[k] = true;
      });
      await onApplyUpdates({
        mergedItems,
        dawahLogsToAdd: dawahLogs.filter((l) => l.description.trim()),
        noteToAppend:
          includeNote && extractedNote.trim()
            ? currentNote.trim()
              ? `${currentNote.trim()}\n${extractedNote.trim()}`
              : extractedNote.trim()
            : null,
      });
      setStep('done');
    } catch (err: any) {
      setLocalError(err?.message || 'আপডেট সেভ করতে সমস্যা হয়েছে।');
    } finally {
      setApplying(false);
    }
  };

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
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
            <span>AI ভয়েস — আমার দৈনিক আমল ও দাওয়াহ আপডেট</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted">
            তারিখ: <span className="font-mono text-accent-strong">{reportDate}</span> · আপনার কথা থেকেই AI স্বয়ংক্রিয়ভাবে আমল ও দাওয়াহ তালিকা সাজিয়ে দেবে।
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

        {step === 'record' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl glass-2 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-medium text-text">১. বাংলায় আজকের আমল ও দাওয়াহ বলুন</h4>
                  <p className="text-xs text-muted mt-0.5">
                    সর্বোচ্চ ৫ মিনিট · যেমন: “আজ ফজর জামাতে পড়েছি, কুরআন তিলাওয়াত করেছি এবং এক ভাইকে দাওয়াত দিয়েছি।”
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!recorder.isRecording ? (
                    <>
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-surface-2 hover:bg-surface-2 border border-line-1 text-text cursor-pointer min-h-[40px]">
                        <Upload className="w-3.5 h-3.5" />
                        অডিও ফাইল
                        <input type="file" accept="audio/*" onChange={handleAudioFileUpload} className="hidden" />
                      </label>
                      <Button type="button" onClick={() => recorder.startRecording()} className="gap-2 min-h-[40px]">
                        <Mic className="w-4 h-4" />
                        রেকর্ডিং শুরু
                      </Button>
                    </>
                  ) : (
                    <Button type="button" onClick={() => recorder.stopRecording()} variant="destructive" className="gap-2 min-h-[40px]">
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
                        আবার টেক্সটে রূপান্তর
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

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-muted">
                  ২. বাংলা লেখা (বিশ্লেষণের আগে সম্পাদনা করতে পারবেন)
                </label>
                {recorder.isTranscribing ? (
                  <span className="text-[11px] text-accent flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    বাংলায় রূপান্তর হচ্ছে...
                  </span>
                ) : transcribeMeta ? (
                  <span className="text-[11px] text-accent">{transcribeMeta}</span>
                ) : null}
              </div>
              <textarea
                rows={4}
                value={transcription}
                onChange={(e) => setTranscription(e.target.value)}
                placeholder="ভয়েসে বললে এখানে লেখা আসবে, অথবা আপনি নিজেও বাংলায় লিখতে পারেন..."
                className="w-full rounded-xl forest-input p-3 text-sm text-text placeholder:text-faint"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                বাতিল
              </Button>
              <Button
                type="button"
                onClick={handleAnalyze}
                disabled={analyzing || recorder.isTranscribing || !transcription.trim()}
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

        {step === 'review' && (
          <div className="space-y-4">
            {summary && (
              <div className="p-3.5 rounded-xl bg-accent/12 border border-accent/30 text-xs text-accent-strong">
                {summary}
              </div>
            )}

            <div className="p-4 rounded-2xl glass-2 space-y-2.5">
              <h4 className="text-sm font-semibold text-text">শনাক্তকৃত দৈনিক আমল ও দাওয়াহ আইটেম</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {trackerItems.map((item) => {
                  const checked = selectedKeys.has(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleKey(item.key)}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl text-left text-xs border transition-all ${
                        checked
                          ? 'bg-accent/15 border-accent/40 text-text'
                          : 'bg-surface-1 border-line-1 text-muted'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                          checked ? 'bg-accent text-accent-ink' : 'border border-line-2'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <span>{item.banglaLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {dawahLogs.length > 0 && (
              <div className="p-4 rounded-2xl glass-2 space-y-2">
                <h4 className="text-sm font-semibold text-text">শনাক্তকৃত দাওয়াহ কার্যক্রম ({dawahLogs.length})</h4>
                <div className="space-y-2">
                  {dawahLogs.map((log, i) => (
                    <div key={i} className="p-3 rounded-xl bg-surface-1 border border-line-1 space-y-1.5">
                      <input
                        type="text"
                        value={log.description}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDawahLogs((prev) => prev.map((x, idx) => (idx === i ? { ...x, description: v } : x)));
                        }}
                        className="w-full rounded-lg forest-input px-2.5 py-1.5 text-xs text-text"
                      />
                      {log.targetName && (
                        <div className="text-[11px] text-accent">ব্যক্তি: {log.targetName}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="p-4 rounded-2xl glass-2 space-y-2">
              <label className="flex items-center gap-2 text-xs text-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeNote}
                  onChange={(e) => setIncludeNote(e.target.checked)}
                  className="accent-accent"
                />
                <span>আজকের ব্যক্তিগত নোটে নিচের অংশটুকু যুক্ত করুন</span>
              </label>
              {includeNote && (
                <textarea
                  rows={2}
                  value={extractedNote}
                  onChange={(e) => setExtractedNote(e.target.value)}
                  className="w-full rounded-xl forest-input p-2.5 text-xs text-text"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setStep('record')} className="gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                পিছনে যান
              </Button>
              <Button type="button" onClick={handleApply} disabled={applying} className="gap-2 min-h-[40px]">
                {applying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    সংরক্ষণ হচ্ছে...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    অনুমোদন ও সেভ করুন
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {step === 'done' && (
          <div className="py-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-accent/20 border border-accent/40 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-accent" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-text">জাযাকাল্লাহু খাইরান! আপডেট সম্পন্ন হয়েছে</h3>
              <p className="text-xs text-muted mt-1">
                আপনার আমল তালিকা ও দাওয়াহ কার্যক্রম সংরক্ষিত হয়েছে।
              </p>
            </div>
            <Button type="button" onClick={() => onOpenChange(false)}>
              বন্ধ করুন
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
