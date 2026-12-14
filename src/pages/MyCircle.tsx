import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  UserPlus, Users, CheckCircle2, Clock, AlertCircle, Search,
  Mic, Square, Loader2, Sparkles, Calendar, MessageSquarePlus,
  ChevronRight, BellOff, Bell, HelpCircle, ShieldCheck, Check, X, RotateCcw
} from 'lucide-react';
import PageChrome from '../components/PageChrome';
import {
  Button,
  Card,
  CardContent,
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui';
import { apiFetch } from '../lib/api';
import { getDhakaDateStr, formatDhakaShortDateBn, toBanglaDigits } from '../lib/dhakaTime';
import { useAuth } from '../contexts/AuthContext';
import { useTour } from '../tour/TourProvider';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { cn } from '../lib/utils';
import type { CirclePersonCard, CircleSummaryResponse, TrackerItem } from '../types';

const REMINDER_OPT_OUT_KEY = 'kotbari_circle_reminders_hidden_v1';

interface VoiceAnalysisPreview {
  contactId: string;
  personName: string;
  checkedKeys: string[];
  uncheckedKeys: string[];
  extractedNote: string;
  summary: string;
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const safeTotal = Math.max(total, 1);
  const pct = Math.min(100, Math.round((done / safeTotal) * 100));
  const r = 18;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  return (
    <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
      <svg className="w-12 h-12 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          className="text-line-2"
        />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="text-accent transition-all duration-300"
        />
      </svg>
      <span className="absolute text-[11px] font-bold text-text tabular-nums">
        {toBanglaDigits(done)}/{toBanglaDigits(total)}
      </span>
    </div>
  );
}

export default function MyCircle() {
  const { user, featureFlags } = useAuth();
  const { startTour } = useTour();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<CircleSummaryResponse | null>(null);
  const [people, setPeople] = useState<CirclePersonCard[]>([]);
  const [trackerItems, setTrackerItems] = useState<TrackerItem[]>([]);

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'amal_pending' | 'needs_care'>(() => {
    const f = searchParams.get('filter');
    if (f === 'followup') return 'needs_care';
    if (f === 'amal') return 'amal_pending';
    return 'all';
  });

  const [remindersHidden, setRemindersHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem(REMINDER_OPT_OUT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [dismissedReminderIds, setDismissedReminderIds] = useState<string[]>([]);

  // Add Person Modal State
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addArea, setAddArea] = useState('');
  const [addRelation, setAddRelation] = useState('');
  const [addNote, setAddNote] = useState('');
  const [addConsent, setAddConsent] = useState(false);
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    person: { id: string; name: string };
    duplicateWarning?: string | null;
    requiresApproval?: boolean;
  } | null>(null);

  // Amal Modal State
  const [amalPerson, setAmalPerson] = useState<CirclePersonCard | null>(null);
  const [amalDate, setAmalDate] = useState(getDhakaDateStr(0));
  const [amalChecked, setAmalChecked] = useState<Record<string, boolean>>({});
  const [amalNote, setAmalNote] = useState('');
  const [amalLoading, setAmalLoading] = useState(false);
  const [amalSaving, setAmalSaving] = useState(false);
  const [amalSavedMsg, setAmalSavedMsg] = useState<string | null>(null);
  const [amalSource, setAmalSource] = useState<'supervisor' | 'voice'>('supervisor');

  // Voice Analysis Review State (never auto-saves)
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceAnalyzing, setVoiceAnalyzing] = useState(false);
  const [voicePreview, setVoicePreview] = useState<VoiceAnalysisPreview | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Follow-up Modal State
  const [fuPerson, setFuPerson] = useState<CirclePersonCard | null>(null);
  const [fuTopic, setFuTopic] = useState('');
  const [fuResponse, setFuResponse] = useState('');
  const [fuNextAction, setFuNextAction] = useState('');
  const [fuNextDate, setFuNextDate] = useState('');
  const [fuSaving, setFuSaving] = useState(false);
  const [fuError, setFuError] = useState<string | null>(null);

  const voiceRecorder = useVoiceRecorder({
    mode: 'note',
    maxDurationSec: 120,
    onTranscribed: ({ transcription }) => {
      setVoiceTranscript(transcription);
      setVoiceError(null);
    },
  });

  const last7Dates = useMemo(() => {
    const out: Array<{ value: string; label: string }> = [];
    for (let i = 0; i <= 7; i++) {
      const d = getDhakaDateStr(-i);
      const label = i === 0 ? 'আজ' : i === 1 ? 'গতকাল' : formatDhakaShortDateBn(d);
      out.push({ value: d, label });
    }
    return out;
  }, []);

  const fetchCircleData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [sumRes, listRes] = await Promise.all([
        apiFetch('/api/my-circle/summary'),
        apiFetch('/api/my-circle'),
      ]);
      if (!sumRes.ok || !listRes.ok) {
        const errJson = await (sumRes.ok ? listRes : sumRes).json().catch(() => ({}));
        throw new Error(errJson.error || 'তথ্য লোড করতে সমস্যা হয়েছে।');
      }
      const sumData: CircleSummaryResponse = await sumRes.json();
      const listData: { items: TrackerItem[]; people: CirclePersonCard[] } = await listRes.json();
      setSummary(sumData);
      setTrackerItems(Array.isArray(listData.items) ? listData.items : []);
      setPeople(Array.isArray(listData.people) ? listData.people : []);
    } catch (err: any) {
      setError(err.message || 'তথ্য লোড করতে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCircleData();
    const reload = () => fetchCircleData();
    window.addEventListener('voice-data-mutated', reload);
    return () => window.removeEventListener('voice-data-mutated', reload);
  }, [fetchCircleData]);

  // Open ?action=new cleanly
  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setCreatedResult(null);
      setAddError(null);
      setAddOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const loadAmalForDate = useCallback(async (personId: string, dateStr: string) => {
    try {
      setAmalLoading(true);
      setAmalSavedMsg(null);
      const res = await apiFetch(`/api/my-circle/${personId}/amal?date=${encodeURIComponent(dateStr)}`);
      if (!res.ok) throw new Error('আমল তথ্য লোড হয়নি');
      const data = await res.json();
      const items: TrackerItem[] = Array.isArray(data.trackerItems) ? data.trackerItems : [];
      if (items.length > 0) setTrackerItems(items);
      const map: Record<string, boolean> = {};
      for (const it of items) map[it.key] = false;
      if (data.record?.items && Array.isArray(data.record.items)) {
        for (const recIt of data.record.items) {
          map[recIt.key] = Boolean(recIt.done);
        }
      }
      setAmalChecked(map);
      setAmalNote(data.record?.note || '');
      setAmalSource(data.record?.source === 'voice' ? 'voice' : 'supervisor');
    } catch {
      // ignore
    } finally {
      setAmalLoading(false);
    }
  }, []);

  const openAmalModal = (person: CirclePersonCard) => {
    const today = getDhakaDateStr(0);
    setAmalPerson(person);
    setAmalDate(today);
    setVoiceTranscript('');
    setVoicePreview(null);
    setVoiceError(null);
    voiceRecorder.resetAudio();
    loadAmalForDate(person.id, today);
  };

  const handleAmalDateChange = (nextDate: string) => {
    setAmalDate(nextDate);
    if (amalPerson) {
      loadAmalForDate(amalPerson.id, nextDate);
    }
  };

  const handleAnalyzeVoiceForPerson = async () => {
    if (!amalPerson) return;
    const text = voiceTranscript.trim();
    if (!text) {
      setVoiceError('প্রথমে ভয়েস রেকর্ড করুন অথবা নিচে বাংলায় লিখুন।');
      return;
    }
    try {
      setVoiceAnalyzing(true);
      setVoiceError(null);
      const res = await apiFetch('/api/my-circle/analyze-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: amalPerson.id, transcription: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'ভয়েস বিশ্লেষণে সমস্যা হয়েছে।');
      setVoicePreview(data as VoiceAnalysisPreview);
    } catch (err: any) {
      setVoiceError(err.message || 'ভয়েস বিশ্লেষণে সমস্যা হয়েছে।');
    } finally {
      setVoiceAnalyzing(false);
    }
  };

  const applyVoicePreviewToChecklist = () => {
    if (!voicePreview) return;
    setAmalChecked((prev) => {
      const next = { ...prev };
      for (const k of voicePreview.checkedKeys || []) next[k] = true;
      for (const k of voicePreview.uncheckedKeys || []) next[k] = false;
      return next;
    });
    if (voicePreview.extractedNote) {
      setAmalNote((prev) =>
        prev && !prev.includes(voicePreview.extractedNote)
          ? `${prev} | ${voicePreview.extractedNote}`
          : voicePreview.extractedNote
      );
    }
    setAmalSource('voice');
    setVoicePreview(null);
    setAmalSavedMsg('বিশ্লেষণের ফলাফল চেকলিস্টে বসানো হয়েছে — যাচাই করে সংরক্ষণ করুন।');
  };

  const handleSaveAmal = async () => {
    if (!amalPerson) return;
    try {
      setAmalSaving(true);
      setAmalSavedMsg(null);
      const payloadItems = trackerItems.map((it) => ({
        key: it.key,
        done: Boolean(amalChecked[it.key]),
      }));
      const res = await apiFetch(`/api/my-circle/${amalPerson.id}/amal`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordDate: amalDate,
          items: payloadItems,
          note: amalNote.trim() || null,
          source: amalSource,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'আমল সংরক্ষণ করা যায়নি।');
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      await fetchCircleData();
      setAmalPerson(null);
    } catch (err: any) {
      setVoiceError(err.message || 'সংরক্ষণে সমস্যা হয়েছে।');
    } finally {
      setAmalSaving(false);
    }
  };

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim()) {
      setAddError('সদস্যের নাম লিখুন।');
      return;
    }
    if (!addConsent) {
      setAddError('সম্মতির ঘরটি টিক দেওয়া আবশ্যক।');
      return;
    }
    try {
      setAddSubmitting(true);
      setAddError(null);
      const res = await apiFetch('/api/my-circle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: addName.trim(),
          phone: addPhone.trim() || undefined,
          area: addArea.trim() || undefined,
          relationshipLabel: addRelation.trim() || undefined,
          initialNote: addNote.trim() || undefined,
          consentAccepted: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'নতুন সদস্য যোগ করা যায়নি।');

      setCreatedResult({
        person: data.person,
        duplicateWarning: data.duplicateWarning,
        requiresApproval: data.requiresApproval,
      });
      setAddName('');
      setAddPhone('');
      setAddArea('');
      setAddRelation('');
      setAddNote('');
      setAddConsent(false);
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      await fetchCircleData();
    } catch (err: any) {
      setAddError(err.message || 'সদস্য যোগ করতে সমস্যা হয়েছে।');
    } finally {
      setAddSubmitting(false);
    }
  };

  const handleCreateFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuPerson) return;
    if (!fuTopic.trim()) {
      setFuError('আলোচনার বিষয় লিখুন।');
      return;
    }
    try {
      setFuSaving(true);
      setFuError(null);
      const res = await apiFetch(`/api/my-circle/${fuPerson.id}/follow-ups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: fuTopic.trim(),
          response: fuResponse.trim() || undefined,
          nextAction: fuNextAction.trim() || undefined,
          nextActionDate: fuNextDate || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'ফলোআপ সংরক্ষণ করা যায়নি।');
      setFuPerson(null);
      setFuTopic('');
      setFuResponse('');
      setFuNextAction('');
      setFuNextDate('');
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      await fetchCircleData();
    } catch (err: any) {
      setFuError(err.message || 'ফলোআপ সংরক্ষণ করা যায়নি।');
    } finally {
      setFuSaving(false);
    }
  };

  const toggleRemindersOptOut = (hide: boolean) => {
    setRemindersHidden(hide);
    try {
      localStorage.setItem(REMINDER_OPT_OUT_KEY, hide ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const canAddNow = Boolean(
    summary?.canAddPeople !== false &&
      featureFlags.featureMemberAddPeople !== false &&
      (user?.role === 'admin' ||
        (summary ? summary.totalPeople < summary.maxPeopleLimit : true))
  );

  const visibleReminders = (summary?.reminders || []).filter(
    (r) => !dismissedReminderIds.includes(r.id)
  );

  const filteredPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      if (filterMode === 'amal_pending' && p.lastRecordDate === getDhakaDateStr(0)) {
        return false;
      }
      if (filterMode === 'needs_care' && p.careStatus === 'ok' && !p.hasPendingFollowup) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.area || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.relationshipLabel || '').toLowerCase().includes(q)
      );
    });
  }, [people, filterMode, search]);

  const itemLabelMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of trackerItems) m.set(it.key, it.banglaLabel);
    return m;
  }, [trackerItems]);

  return (
    <div className="space-y-5">
      <PageChrome
        onPageAction={(actionId) => {
          if (actionId === 'circle_new') {
            setCreatedResult(null);
            setAddError(null);
            setAddOpen(true);
          }
        }}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-semibold text-text flex items-center gap-2">
            <Users className="w-6 h-6 text-accent shrink-0" />
            <span>আমার তত্ত্বাবধানে</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            আপনার ব্যক্তিগত দাওয়াতি সাথী ও পরিচিতদের আমল এবং সৌজন্যমূলক খোঁজখবর এক জায়গায় রাখুন
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {remindersHidden && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => toggleRemindersOptOut(false)}
              className="min-h-[42px] gap-1.5 text-xs"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>স্মরণিকা চালু করুন</span>
            </Button>
          )}
          <Button
            type="button"
            data-tour="my-circle-add-btn"
            disabled={!canAddNow}
            onClick={() => {
              setCreatedResult(null);
              setAddError(null);
              setAddOpen(true);
            }}
            className="min-h-[44px] px-4 gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>+ নতুন সদস্য</span>
          </Button>
        </div>
      </div>

      {!canAddNow && summary && (
        <div className="glass-2 rounded-2xl px-4 py-3 border border-soon/35 flex items-start gap-2.5 text-xs text-soon">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {summary.canAddPeople === false
              ? 'আপনার অ্যাকাউন্টের জন্য নতুন সদস্য যোগ করার অনুমতি বর্তমানে বন্ধ আছে।'
              : `আপনি নির্ধারিত সীমা (${toBanglaDigits(summary.maxPeopleLimit)} জন) পূর্ণ করেছেন। সীমা বাড়াতে অ্যাডমিনের সাথে যোগাযোগ করুন।`}
          </span>
        </div>
      )}

      {/* 4-Card KPI Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="text-[11px] text-muted">মোট তত্ত্বাবধানে</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-text tabular-nums">
              {toBanglaDigits(summary?.totalPeople ?? people.length)}
            </span>
            {summary && (
              <span className="text-xs text-faint tabular-nums">
                / {toBanglaDigits(summary.maxPeopleLimit)} জন
              </span>
            )}
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-muted">এই সপ্তাহে সক্রিয়</div>
          <div className="mt-1 text-2xl font-bold text-good-text tabular-nums">
            {toBanglaDigits(summary?.activeThisWeek ?? 0)}
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-muted">আজ আমল রেকর্ড বাকি</div>
          <div className="mt-1 text-2xl font-bold text-soon tabular-nums">
            {toBanglaDigits(summary?.pendingTodayAmal ?? 0)}
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-muted">ফলোআপ বাকি</div>
          <div className="mt-1 text-2xl font-bold text-accent-strong tabular-nums">
            {toBanglaDigits(summary?.pendingFollowups ?? 0)}
          </div>
        </Card>
      </div>

      {/* Gentle Dismissible Reminders Strip */}
      {!remindersHidden && visibleReminders.length > 0 && (
        <div className="glass-2 rounded-2xl p-3.5 border border-accent/25 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-accent-strong flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              <span>নরম স্মরণিকা</span>
            </span>
            <button
              type="button"
              onClick={() => toggleRemindersOptOut(true)}
              className="text-[11px] text-muted hover:text-text flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-surface-2 cursor-pointer"
            >
              <BellOff className="w-3 h-3" />
              <span>স্মরণিকা বন্ধ রাখুন</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {visibleReminders.map((rem) => (
              <div
                key={rem.id}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-2 border border-line-1 text-xs text-text"
              >
                {rem.contactId ? (
                  <Link
                    to={`/my-circle/${rem.contactId}`}
                    className="hover:text-accent-strong transition-colors"
                  >
                    {rem.text}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setFilterMode(rem.kind === 'amal' ? 'amal_pending' : 'needs_care')}
                    className="hover:text-accent-strong transition-colors cursor-pointer"
                  >
                    {rem.text}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="বন্ধ করুন"
                  onClick={() => setDismissedReminderIds((prev) => [...prev, rem.id])}
                  className="text-faint hover:text-text p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="নাম, এলাকা বা সম্পর্ক খুঁজুন..."
            className="forest-input w-full pl-9 pr-3 py-2.5 rounded-xl text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'সবাই' },
              { id: 'amal_pending', label: 'আজ রেকর্ড বাকি' },
              { id: 'needs_care', label: 'খোঁজ নিন' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={cn(
                'min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer border',
                filterMode === tab.id
                  ? 'bg-accent/18 border-accent/40 text-accent-strong font-semibold'
                  : 'bg-surface-1 border-line-1 text-muted hover:text-text hover:bg-surface-2'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="py-12 flex items-center justify-center">
          <div className="glass px-5 py-3 rounded-2xl flex items-center gap-2.5 text-xs text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            <span>তালিকা লোড হচ্ছে...</span>
          </div>
        </div>
      ) : error ? (
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-bad-text">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={fetchCircleData}>
            আবার চেষ্টা করুন
          </Button>
        </Card>
      ) : people.length === 0 ? (
        <Card className="p-8 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-accent/15 border border-accent/30 flex items-center justify-center text-accent">
            <Users className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base sm:text-lg font-semibold text-text">
              এখনো কাউকে যোগ করেননি — প্রথম সদস্য যোগ করুন
            </h2>
            <p className="text-xs sm:text-sm text-muted">
              আপনার পরিবার, বন্ধু, সহপাঠী বা মহল্লার যাদের দাওয়াত ও আমলের খোঁজ রাখেন তাদের এখানে যুক্ত করে প্রতিদিন সহজে রেকর্ড রাখতে পারবেন।
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Button
              type="button"
              disabled={!canAddNow}
              onClick={() => {
                setCreatedResult(null);
                setAddError(null);
                setAddOpen(true);
              }}
              className="min-h-[44px] gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>প্রথম সদস্য যোগ করুন</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => startTour()}
              className="min-h-[44px] gap-2"
            >
              <HelpCircle className="w-4 h-4" />
              <span>ট্যুর দেখুন</span>
            </Button>
          </div>
        </Card>
      ) : filteredPeople.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">
          এই ফিল্টারে কোনো সদস্য পাওয়া যায়নি।
        </Card>
      ) : (
        <div
          data-tour="my-circle-list"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
        >
          {filteredPeople.map((person, idx) => {
            const careBadge =
              person.careStatus === 'urgent'
                ? {
                    variant: 'destructive' as const,
                    icon: AlertCircle,
                    text: 'খোঁজ নিন',
                  }
                : person.careStatus === 'soon'
                ? {
                    variant: 'warning' as const,
                    icon: Clock,
                    text: 'শীঘ্রই খেয়াল করুন',
                  }
                : {
                    variant: 'success' as const,
                    icon: CheckCircle2,
                    text: 'ঠিক আছে',
                  };
            const CareIcon = careBadge.icon;

            return (
              <Card key={person.id} className="p-4 flex flex-col justify-between gap-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        to={`/my-circle/${person.id}`}
                        className="text-base font-semibold text-text hover:text-accent-strong transition-colors truncate"
                      >
                        {person.name}
                      </Link>
                      {person.reviewStatus === 'pending' && (
                        <Badge variant="warning">অনুমোদনের অপেক্ষায়</Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {person.relationshipLabel && <span>{person.relationshipLabel}</span>}
                      {person.relationshipLabel && person.area && <span>·</span>}
                      {person.area && <span>{person.area}</span>}
                      {!person.relationshipLabel && !person.area && (
                        <span>যোগ: {formatDhakaShortDateBn(person.firstContactDate)}</span>
                      )}
                    </div>
                  </div>
                  <ProgressRing done={person.todayDoneCount} total={person.todayTotalCount} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <Badge variant={careBadge.variant} className="gap-1">
                    <CareIcon className="w-3 h-3" />
                    <span>{careBadge.text}</span>
                  </Badge>
                  <span className="text-muted">
                    শেষ রেকর্ড:{' '}
                    {person.lastRecordDate ? formatDhakaShortDateBn(person.lastRecordDate) : 'এখনো নেই'}
                  </span>
                </div>

                {person.careHint && (
                  <p className="text-xs text-muted bg-surface-1 rounded-xl px-3 py-2 border border-line-1">
                    {person.careHint}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    data-tour={idx === 0 ? 'my-circle-amal-btn' : undefined}
                    onClick={() => openAmalModal(person)}
                    className="flex-1 min-h-[42px] gap-1.5 text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>আজকের আমল</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFuPerson(person);
                      setFuTopic('');
                      setFuResponse('');
                      setFuNextAction('');
                      setFuNextDate('');
                      setFuError(null);
                    }}
                    className="min-h-[42px] gap-1.5 text-xs"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>ফলোআপ</span>
                  </Button>
                  <Link
                    to={`/my-circle/${person.id}`}
                    className="min-h-[42px] px-3 rounded-xl border border-line-2 bg-surface-1 hover:bg-surface-2 text-xs font-medium text-text flex items-center gap-1 transition-colors"
                  >
                    <span>বিস্তারিত</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Person Modal */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setCreatedResult(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg text-text flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-accent" />
              <span>নতুন সদস্য তত্ত্বাবধানে যোগ করুন</span>
            </DialogTitle>
          </DialogHeader>

          {createdResult ? (
            <div className="space-y-4 py-2">
              <div className="rounded-2xl bg-good-soft border border-good-line p-4 space-y-1.5">
                <div className="text-sm font-semibold text-good-text flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{createdResult.person.name} সফলভাবে আপনার তত্ত্বাবধানে যুক্ত হয়েছেন</span>
                </div>
                {createdResult.requiresApproval && (
                  <p className="text-xs text-muted">
                    প্রাথমিক অবস্থায় অনুমোদনের অপেক্ষায় রয়েছে — আপনি এখনই আমল রেকর্ড শুরু করতে পারেন।
                  </p>
                )}
              </div>

              {createdResult.duplicateWarning && (
                <div className="rounded-2xl bg-soon/15 border border-soon/35 p-3.5 text-xs text-soon flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{createdResult.duplicateWarning}</span>
                </div>
              )}

              <div className="flex flex-wrap gap-2 justify-end pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setAddOpen(false);
                    setCreatedResult(null);
                  }}
                >
                  তালিকায় ফিরুন
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    const target = people.find((p) => p.id === createdResult.person.id);
                    setAddOpen(false);
                    setCreatedResult(null);
                    if (target) openAmalModal(target);
                  }}
                  className="gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>আজকের আমল রেকর্ড করুন</span>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreatePerson} className="space-y-3.5">
              {addError && (
                <div className="rounded-xl bg-bad-soft border border-bad-line px-3.5 py-2.5 text-xs text-bad-text">
                  {addError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  নাম <span className="text-bad">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="যেমন: মো. রাকিব হাসান"
                  className="forest-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">ফোন নম্বর (ঐচ্ছিক)</label>
                  <input
                    type="tel"
                    value={addPhone}
                    onChange={(e) => setAddPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="forest-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">এলাকা / বিভাগ (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={addArea}
                    onChange={(e) => setAddArea(e.target.value)}
                    placeholder="যেমন: কোটবাড়ি / হল ৩"
                    className="forest-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted mb-1">পরিচয় / সম্পর্ক (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={addRelation}
                  onChange={(e) => setAddRelation(e.target.value)}
                  placeholder="যেমন: সহপাঠী / প্রতিবেশী / আত্মীয়"
                  className="forest-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted mb-1">প্রাথমিক নোট (ঐচ্ছিক)</label>
                <textarea
                  rows={2}
                  value={addNote}
                  onChange={(e) => setAddNote(e.target.value)}
                  placeholder="পরিচয়ের প্রেক্ষাপট বা দাওয়াতি কাজের নোট..."
                  className="forest-input w-full px-3.5 py-2 rounded-xl text-sm"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-1 border border-line-2 cursor-pointer text-xs text-text">
                <input
                  type="checkbox"
                  checked={addConsent}
                  onChange={(e) => setAddConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-accent shrink-0"
                />
                <span className="leading-relaxed">
                  আমি জানি আমার যোগ করা সদস্য ও তাদের আমলের তথ্য অ্যাডমিন দেখতে পাবেন এবং ব্যক্তিটি এ বিষয়ে অবগত।
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  বাতিল
                </Button>
                <Button type="submit" disabled={addSubmitting} className="min-h-[44px] gap-2">
                  {addSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>সদস্য যোগ করুন</span>
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Daily Amal & Voice Review Modal */}
      <Dialog open={Boolean(amalPerson)} onOpenChange={(open) => !open && setAmalPerson(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg text-text flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-accent" />
              <span>{amalPerson?.name}-এর দৈনিক আমল রেকর্ড</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {/* Date Picker (today..7 days ago) */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <Calendar className="w-4 h-4 text-muted shrink-0" />
              {last7Dates.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => handleAmalDateChange(d.value)}
                  className={cn(
                    'min-h-[36px] px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer border',
                    amalDate === d.value
                      ? 'bg-accent text-bg border-accent font-semibold'
                      : 'bg-surface-1 border-line-1 text-muted hover:text-text'
                  )}
                >
                  {d.label}
                </button>
              ))}
            </div>

            {/* Voice Assisted Update (Always Review-Confirm before save!) */}
            <div className="rounded-2xl glass-2 p-3.5 border border-line-2 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-text flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-accent" />
                  <span>ভয়েসে আমল আপডেট (সংরক্ষণের আগে যাচাই বাধ্যতামূলক)</span>
                </span>
                {voiceRecorder.isRecording ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={voiceRecorder.stopRecording}
                    className="gap-1.5 text-xs"
                  >
                    <Square className="w-3 h-3" />
                    <span>থামুন ({toBanglaDigits(voiceRecorder.recordingSeconds)} সে.)</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={voiceRecorder.isTranscribing}
                    onClick={voiceRecorder.startRecording}
                    className="gap-1.5 text-xs"
                  >
                    {voiceRecorder.isTranscribing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Mic className="w-3.5 h-3.5 text-accent" />
                    )}
                    <span>{voiceRecorder.isTranscribing ? 'টেক্সট হচ্ছে...' : 'ভয়েস রেকর্ড'}</span>
                  </Button>
                )}
              </div>

              {(voiceRecorder.error || voiceError) && (
                <div className="text-xs text-bad-text bg-bad-soft border border-bad-line rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                  <span>{voiceRecorder.error?.message || voiceError}</span>
                  {voiceRecorder.recordedBlobs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => voiceRecorder.retryTranscription()}
                      className="underline font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      পুনঃচেষ্টা
                    </button>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  placeholder="যেমন: আজ ফজর জামাতে পড়েছে, কুরআন তিলাওয়াত করেছে কিন্তু এশরাক মিস হয়েছে..."
                  className="forest-input flex-1 px-3 py-2 rounded-xl text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={voiceAnalyzing || !voiceTranscript.trim()}
                  onClick={handleAnalyzeVoiceForPerson}
                  className="shrink-0 gap-1 text-xs"
                >
                  {voiceAnalyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-accent" />
                  )}
                  <span>বিশ্লেষণ</span>
                </Button>
              </div>

              {voicePreview && (
                <div className="rounded-xl bg-accent/10 border border-accent/35 p-3 space-y-2">
                  <div className="text-xs font-semibold text-accent-strong flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>যাচাই করুন (এখনো সেভ হয়নি): {voicePreview.summary}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {voicePreview.checkedKeys.map((k) => (
                      <span
                        key={`c-${k}`}
                        className="px-2 py-0.5 rounded-full bg-good-soft border border-good-line text-good-text inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        {itemLabelMap.get(k) || k}
                      </span>
                    ))}
                    {voicePreview.uncheckedKeys.map((k) => (
                      <span
                        key={`u-${k}`}
                        className="px-2 py-0.5 rounded-full bg-bad-soft border border-bad-line text-bad-text inline-flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />
                        {itemLabelMap.get(k) || k}
                      </span>
                    ))}
                  </div>
                  {voicePreview.extractedNote && (
                    <p className="text-[11px] text-muted">নোট: {voicePreview.extractedNote}</p>
                  )}
                  <div className="flex gap-2 justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setVoicePreview(null)}
                    >
                      বাতিল
                    </Button>
                    <Button type="button" size="sm" onClick={applyVoicePreviewToChecklist}>
                      চেকলিস্টে প্রয়োগ করুন
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {amalSavedMsg && (
              <div className="rounded-xl bg-good-soft border border-good-line px-3 py-2 text-xs text-good-text">
                {amalSavedMsg}
              </div>
            )}

            {/* Tracker Items Checklist */}
            {amalLoading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-accent" />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {trackerItems.map((it) => {
                  const checked = Boolean(amalChecked[it.key]);
                  return (
                    <label
                      key={it.key}
                      className={cn(
                        'min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl border cursor-pointer transition-all text-xs',
                        checked
                          ? 'bg-good-soft border-good-line text-good-text font-medium'
                          : 'bg-surface-1 border-line-1 text-text hover:bg-surface-2'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setAmalSource('supervisor');
                          setAmalChecked((prev) => ({ ...prev, [it.key]: e.target.checked }));
                        }}
                        className="w-4 h-4 accent-accent shrink-0"
                      />
                      <span className="truncate">{it.banglaLabel}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-muted mb-1">দৈনিক নোট (ঐচ্ছিক)</label>
              <textarea
                rows={2}
                value={amalNote}
                onChange={(e) => setAmalNote(e.target.value)}
                placeholder="আমল বা সাক্ষাতের সংক্ষিপ্ত নোট..."
                className="forest-input w-full px-3.5 py-2 rounded-xl text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setAmalPerson(null)}>
                বন্ধ করুন
              </Button>
              <Button
                type="button"
                disabled={amalSaving || Boolean(voicePreview)}
                onClick={handleSaveAmal}
                className="min-h-[44px] gap-2"
              >
                {amalSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>আমল সংরক্ষণ করুন</span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Quick Follow-up Modal */}
      <Dialog open={Boolean(fuPerson)} onOpenChange={(open) => !open && setFuPerson(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg text-text flex items-center gap-2">
              <MessageSquarePlus className="w-5 h-5 text-accent" />
              <span>{fuPerson?.name}-এর সাথে ফলোআপ নোট</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateFollowup} className="space-y-3">
            {fuError && (
              <div className="rounded-xl bg-bad-soft border border-bad-line px-3 py-2 text-xs text-bad-text">
                {fuError}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-muted mb-1">
                আলোচনার বিষয় / যোগাযোগ <span className="text-bad">*</span>
              </label>
              <input
                type="text"
                required
                value={fuTopic}
                onChange={(e) => setFuTopic(e.target.value)}
                placeholder="যেমন: ফোনে সালাম ও নামাজের খোঁজ নেওয়া"
                className="forest-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">প্রতিক্রিয়া / মন্তব্য</label>
              <textarea
                rows={2}
                value={fuResponse}
                onChange={(e) => setFuResponse(e.target.value)}
                placeholder="তাঁর সাড়া বা অবস্থা..."
                className="forest-input w-full px-3.5 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-muted mb-1">পরবর্তী করণীয়</label>
                <input
                  type="text"
                  value={fuNextAction}
                  onChange={(e) => setFuNextAction(e.target.value)}
                  placeholder="যেমন: জুমায় দেখা করা"
                  className="forest-input w-full px-3 py-2 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">পরবর্তী তারিখ</label>
                <input
                  type="date"
                  value={fuNextDate}
                  onChange={(e) => setFuNextDate(e.target.value)}
                  className="forest-input w-full px-3 py-2 rounded-xl text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFuPerson(null)}>
                বাতিল
              </Button>
              <Button type="submit" disabled={fuSaving} className="min-h-[44px] gap-2">
                {fuSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>সংরক্ষণ করুন</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
