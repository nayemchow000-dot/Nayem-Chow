import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router';
import {
  Smartphone,
  Clock,
  Sparkles,
  CheckCircle2,
  Calendar,
  Info,
  Loader2,
  ArrowRight,
  Save,
  Upload,
  Camera,
  Bell,
  Trash2,
  ShieldAlert,
  Target,
  X,
  Plus,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  MemberReminder,
  ScreenTimeCategories,
  ScreenTimeCategoryKey,
  ScreenTimeDataSource,
  ScreenTimeTopApp,
} from '../types';
import {
  getDhakaDateStr,
  formatMinutesBn,
  formatMinutesCompactBn,
  formatDhakaShortDateBn,
  toBanglaDigits,
} from '../lib/dhakaTime';
import { useThemePalette } from '../contexts/ThemeContext';
import { Button, Card, CardContent, CardHeader, CardTitle, Input } from '../components/ui';
import ScreenTimeComparisonCard, {
  getScreenTimeSourceLabelBn,
} from '../components/ScreenTimeComparisonCard';
import PageChrome from '../components/PageChrome';

const SCREEN_TIME_PRESETS = [
  { label: '১ ঘ.', minutes: 60 },
  { label: '২ ঘ.', minutes: 120 },
  { label: '৩ ঘ.', minutes: 180 },
  { label: '৪ ঘ. ৩০ মি.', minutes: 270 },
  { label: '৫ ঘ.', minutes: 300 },
  { label: '৬ ঘ.', minutes: 360 },
];

const CATEGORY_ORDER: ScreenTimeCategoryKey[] = ['social', 'video', 'games', 'islamic', 'other'];

const CATEGORY_LABELS_BN: Record<ScreenTimeCategoryKey, string> = {
  social: 'সোশ্যাল',
  video: 'ভিডিও',
  games: 'গেম',
  islamic: 'ইসলামিক',
  other: 'অন্যান্য',
};

const GOAL_PRESETS = [120, 180, 240, 300];
const SCREENSHOT_REMINDER_KEY = 'screen_time_screenshot_reminder';

function formatSecondsBn(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds || 0));
  if (sec < 60) return `${toBanglaDigits(sec)} সেকেন্ড`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) {
    return remSec > 0
      ? `${toBanglaDigits(mins)} মি. ${toBanglaDigits(remSec)} সে.`
      : `${toBanglaDigits(mins)} মিনিট`;
  }
  return formatMinutesBn(mins);
}

function getSourceBadgeVariant(source?: ScreenTimeDataSource | string | null) {
  if (source === 'companion_sync' || source === 'android_usage_access' || source === 'ios_screen_time') {
    return {
      shortLabel: 'অটো',
      className: 'bg-accent/15 border-accent/35 text-accent-strong',
    };
  }
  if (source === 'screenshot') {
    return {
      shortLabel: 'স্ক্রিনশট',
      className: 'bg-soon/15 border-soon/35 text-soon',
    };
  }
  return {
    shortLabel: 'হাতে লেখা',
    className: 'bg-surface-2 border-line-2 text-muted',
  };
}

interface ScreenshotPreviewState {
  recordDate: string;
  hours: number;
  minutes: number;
  pickups: string;
  categories: Record<ScreenTimeCategoryKey, number>;
  apps: ScreenTimeTopApp[];
  confidence: number;
  detectedPlatform: string;
  notes: string;
  existingSource?: string | null;
  wouldBeBlockedByPrecedence?: boolean;
}

export default function MyTime() {
  const palette = useThemePalette();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [range, setRange] = useState<'week' | 'month'>('week');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  const todayDhaka = getDhakaDateStr(0);
  const minDateDhaka = getDhakaDateStr(-6);

  // Manual entry form
  const [recordDate, setRecordDate] = useState(todayDhaka);
  const [hoursInput, setHoursInput] = useState('0');
  const [minutesInput, setMinutesInput] = useState('0');
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Daily Goal (stored in localStorage for member convenience)
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(() => {
    const raw = Number(localStorage.getItem('kotbari_screen_time_goal_min') || 240);
    return Number.isFinite(raw) && raw >= 30 && raw <= 720 ? raw : 240;
  });

  // Screenshot Import state (never auto-saves)
  const [extractingShot, setExtractingShot] = useState(false);
  const [shotPreview, setShotPreview] = useState<ScreenshotPreviewState | null>(null);
  const [savingShot, setSavingShot] = useState(false);
  const [newAppName, setNewAppName] = useState('');
  const [newAppMinutes, setNewAppMinutes] = useState('');
  const [newAppCat, setNewAppCat] = useState<ScreenTimeCategoryKey>('other');

  // Night screenshot reminder ("রাতে ১টা স্ক্রিনশট দিন")
  const [screenshotReminder, setScreenshotReminder] = useState<MemberReminder | null>(null);
  const [reminderTime, setReminderTime] = useState('21:30');
  const [savingReminder, setSavingReminder] = useState(false);

  // Delete member data ("আমার ডেটা মুছুন")
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingData, setDeletingData] = useState(false);

  const fetchSummary = useCallback(
    async (targetRange: 'week' | 'month') => {
      try {
        setLoading(true);
        const [sumRes, remRes] = await Promise.all([
          apiFetch(`/api/my-time/summary?range=${targetRange}`),
          apiFetch('/api/my-track/reminders'),
        ]);
        if (sumRes.ok) {
          const json = await sumRes.json();
          setData(json);
          const existingToday = (json.screenTime?.history || []).find(
            (h: any) => h.recordDate === todayDhaka
          );
          if (existingToday && recordDate === todayDhaka) {
            const m = Number(existingToday.minutes) || 0;
            setHoursInput(String(Math.floor(m / 60)));
            setMinutesInput(String(m % 60));
            setNoteInput(existingToday.note || '');
          }
        }
        if (remRes.ok) {
          const rems: MemberReminder[] = await remRes.json();
          const found = rems.find((r) => r.itemKey === SCREENSHOT_REMINDER_KEY) || null;
          setScreenshotReminder(found);
          if (found?.time) setReminderTime(found.time);
        }
      } finally {
        setLoading(false);
      }
    },
    [todayDhaka, recordDate]
  );

  useEffect(() => {
    fetchSummary(range);
  }, [range]);

  const handleGoalChange = (mins: number) => {
    setDailyGoalMinutes(mins);
    localStorage.setItem('kotbari_screen_time_goal_min', String(mins));
  };

  const handleDateChange = (nextDate: string) => {
    setRecordDate(nextDate);
    const match = (data?.screenTime?.history || []).find((h: any) => h.recordDate === nextDate);
    if (match) {
      const m = Number(match.minutes) || 0;
      setHoursInput(String(Math.floor(m / 60)));
      setMinutesInput(String(m % 60));
      setNoteInput(match.note || '');
    } else {
      setHoursInput('0');
      setMinutesInput('0');
      setNoteInput('');
    }
  };

  const applyPreset = (mins: number) => {
    setHoursInput(String(Math.floor(mins / 60)));
    setMinutesInput(String(mins % 60));
  };

  const totalEnteredMinutes = Math.min(
    1440,
    Math.max(
      0,
      (parseInt(hoursInput || '0', 10) || 0) * 60 + (parseInt(minutesInput || '0', 10) || 0)
    )
  );

  const handleSaveManualScreenTime = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setToast(null);
    try {
      setSaving(true);
      const res = await apiFetch('/api/my-time/screen-time', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordDate,
          minutes: totalEnteredMinutes,
          dataSource: 'manual',
          note: noteInput.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'স্ক্রিন টাইম সংরক্ষণ করা যায়নি।');
        return;
      }
      if (json.skippedByPrecedence) {
        setErrorMsg(
          `এই তারিখে ইতিমধ্যে "${getScreenTimeSourceLabelBn(
            json.existingSource
          )}" থেকে উচ্চ-অগ্রাধিকারের ডেটা রয়েছে, তাই হাতে লেখা মান দিয়ে তা পরিবর্তন করা হয়নি।`
        );
        return;
      }
      setToast(
        `${formatDhakaShortDateBn(recordDate)}-এর স্ক্রিন টাইম (${formatMinutesBn(
          totalEnteredMinutes
        )}) সংরক্ষিত হয়েছে।`
      );
      await fetchSummary(range);
    } catch {
      setErrorMsg('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  const handleScreenshotSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setToast(null);
    try {
      setExtractingShot(true);
      const formData = new FormData();
      formData.append('screenshot', file);

      const res = await apiFetch('/api/my-time/screenshot', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'স্ক্রিনশট পড়া যায়নি।');
        return;
      }
      const p = json.preview;
      const total = Math.max(0, Number(p.totalMinutes) || 0);
      setShotPreview({
        recordDate: p.recordDate || todayDhaka,
        hours: Math.floor(total / 60),
        minutes: total % 60,
        pickups: p.pickups !== null && p.pickups !== undefined ? String(p.pickups) : '',
        categories: {
          social: Number(p.categories?.social) || 0,
          video: Number(p.categories?.video) || 0,
          games: Number(p.categories?.games) || 0,
          islamic: Number(p.categories?.islamic) || 0,
          other: Number(p.categories?.other) || 0,
        },
        apps: Array.isArray(p.apps) ? p.apps : [],
        confidence: Number(p.confidence) || 0.75,
        detectedPlatform: String(p.detectedPlatform || 'other'),
        notes: String(p.notes || ''),
        existingSource: p.existingSource || null,
        wouldBeBlockedByPrecedence: Boolean(p.wouldBeBlockedByPrecedence),
      });
    } catch {
      setErrorMsg('স্ক্রিনশট বিশ্লেষণে সংযোগ সমস্যা হয়েছে।');
    } finally {
      setExtractingShot(false);
    }
  };

  const handleConfirmScreenshotSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shotPreview) return;
    setErrorMsg(null);
    setToast(null);
    const totalMins = Math.min(
      1440,
      Math.max(0, (Number(shotPreview.hours) || 0) * 60 + (Number(shotPreview.minutes) || 0))
    );
    const pickupsNum =
      shotPreview.pickups.trim() !== '' && Number.isFinite(Number(shotPreview.pickups))
        ? Math.max(0, Math.round(Number(shotPreview.pickups)))
        : null;

    try {
      setSavingShot(true);
      const res = await apiFetch('/api/my-time/screen-time', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordDate: shotPreview.recordDate,
          minutes: totalMins,
          dataSource: 'screenshot',
          sourceDetail: shotPreview.detectedPlatform,
          pickups: pickupsNum,
          categories: shotPreview.categories,
          topApps: shotPreview.apps,
          confidence: shotPreview.confidence,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'স্ক্রিনশট ডেটা সেভ করা যায়নি।');
        return;
      }
      if (json.skippedByPrecedence) {
        setErrorMsg(
          `এই তারিখে ইতিমধ্যে "${getScreenTimeSourceLabelBn(
            json.existingSource
          )}" থেকে অটো ডেটা রয়েছে, তাই স্ক্রিনশট দিয়ে তা পরিবর্তন করা হয়নি।`
        );
        setShotPreview(null);
        return;
      }
      setToast(
        `${formatDhakaShortDateBn(shotPreview.recordDate)}-এর স্ক্রিনশট ডেটা (${formatMinutesBn(
          totalMins
        )}) নিশ্চিত করে সংরক্ষিত হয়েছে।`
      );
      setShotPreview(null);
      await fetchSummary(range);
    } catch {
      setErrorMsg('সার্ভারে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSavingShot(false);
    }
  };

  const handleAddPreviewApp = () => {
    if (!shotPreview) return;
    const name = newAppName.trim();
    const mins = Math.max(0, Math.round(Number(newAppMinutes) || 0));
    if (!name || mins <= 0) return;
    setShotPreview((prev) =>
      prev
        ? {
            ...prev,
            apps: [...prev.apps, { appName: name, minutes: mins, category: newAppCat }],
          }
        : prev
    );
    setNewAppName('');
    setNewAppMinutes('');
  };

  const handleToggleScreenshotReminder = async () => {
    try {
      setSavingReminder(true);
      setErrorMsg(null);
      if (screenshotReminder) {
        const nextActive = !screenshotReminder.isActive;
        const res = await apiFetch(`/api/my-track/reminders/${screenshotReminder.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive: nextActive, time: reminderTime }),
        });
        if (res.ok) {
          const updated = await res.json();
          setScreenshotReminder(updated);
          setToast(
            nextActive
              ? `রাত ${reminderTime}-এ স্ক্রিনশট রিমাইন্ডার চালু হয়েছে।`
              : 'স্ক্রিনশট রিমাইন্ডার বন্ধ করা হয়েছে।'
          );
        }
      } else {
        const res = await apiFetch('/api/my-track/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemKey: SCREENSHOT_REMINDER_KEY,
            title: 'রাতে ১টা স্ক্রিনশট দিন (My Time)',
            time: reminderTime,
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            isActive: true,
          }),
        });
        if (res.ok) {
          const created = await res.json();
          setScreenshotReminder(created);
          setToast(`রাত ${reminderTime}-এ “রাতে ১টা স্ক্রিনশট দিন” রিমাইন্ডার সেট হয়েছে।`);
        }
      }
    } finally {
      setSavingReminder(false);
    }
  };

  const handleUpdateReminderTime = async (nextTime: string) => {
    setReminderTime(nextTime);
    if (screenshotReminder) {
      const res = await apiFetch(`/api/my-track/reminders/${screenshotReminder.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ time: nextTime }),
      });
      if (res.ok) {
        setScreenshotReminder(await res.json());
      }
    }
  };

  const handleDeleteMyData = async () => {
    try {
      setDeletingData(true);
      setErrorMsg(null);
      const res = await apiFetch('/api/my-time/data?scope=all', { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'ডেটা মুছতে সমস্যা হয়েছে।');
        return;
      }
      setConfirmDeleteOpen(false);
      setShotPreview(null);
      setHoursInput('0');
      setMinutesInput('0');
      setNoteInput('');
      setToast('আপনার সকল স্ক্রিন টাইম ও পোর্টাল ব্যবহারের ডেটা নিরাপদে মুছে ফেলা হয়েছে।');
      await fetchSummary(range);
    } finally {
      setDeletingData(false);
    }
  };

  const st = data?.screenTime || {};
  const pt = data?.productiveTime || {};
  const inApp = data?.inAppUsage || {};

  // Goal Ring math
  const todayMinutes = st.todayMinutes !== null && st.todayMinutes !== undefined ? Number(st.todayMinutes) : null;
  const ringRatio = todayMinutes !== null ? Math.min(1.25, todayMinutes / Math.max(30, dailyGoalMinutes)) : 0;
  const ringPctDisplay = todayMinutes !== null ? Math.round((todayMinutes / Math.max(30, dailyGoalMinutes)) * 100) : 0;
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - Math.min(1, ringRatio));
  const ringStrokeColor =
    todayMinutes === null
      ? palette.chartAxis
      : todayMinutes <= dailyGoalMinutes * 0.85
      ? palette.accent
      : todayMinutes <= dailyGoalMinutes
      ? palette.soon
      : palette.bad;

  // Today or range categories
  const activeCategories: ScreenTimeCategories =
    st.todayCategories || st.rangeCategoryTotals || {};
  const categorySum = CATEGORY_ORDER.reduce((s, k) => s + (Number(activeCategories[k]) || 0), 0);
  const todayTopApps: ScreenTimeTopApp[] = Array.isArray(st.todayTopApps) ? st.todayTopApps : [];

  const categoryColor = (cat: ScreenTimeCategoryKey) => {
    switch (cat) {
      case 'islamic':
        return palette.accent;
      case 'social':
        return palette.soon;
      case 'video':
        return palette.bad;
      case 'games':
        return palette.gold;
      default:
        return palette.chartAxis;
    }
  };

  return (
    <div data-tour="my-time-main" className="space-y-6 max-w-6xl mx-auto pb-12">
      <PageChrome />
      {/* Header */}
      <div data-tour="my-time-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="eyebrow text-accent mb-1">MY TIME · SCREEN & PRODUCTIVE</div>
          <h1 className="text-2xl sm:text-3xl font-serif italic text-text">
            My Time · সময় ও স্ক্রিন টাইম
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            {data?.displayDateBn || 'বাংলাদেশ সময় (Asia/Dhaka)'} · মোবাইল স্ক্রিন টাইম, পোর্টালে সক্রিয় সময় ও প্রোডাক্টিভ সময়
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="flex rounded-xl glass-2 p-1">
            <button
              type="button"
              onClick={() => setRange('week')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                range === 'week' ? 'forest-btn-primary' : 'text-muted hover:text-text'
              }`}
            >
              ৭ দিন (Weekly)
            </button>
            <button
              type="button"
              onClick={() => setRange('month')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                range === 'month' ? 'forest-btn-primary' : 'text-muted hover:text-text'
              }`}
            >
              ৩০ দিন (Monthly)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConfirmDeleteOpen((v) => !v)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-bad-soft border border-bad-line text-bad-text hover:brightness-105 text-xs font-medium flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>আমার ডেটা মুছুন</span>
          </button>
        </div>
      </div>

      {/* Inline Delete Confirmation Banner (No window.confirm) */}
      {confirmDeleteOpen && (
        <div className="p-4 rounded-2xl bg-bad-soft border border-bad-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-bad-text">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">সতর্কতা: আপনার সকল স্ক্রিন টাইম ও পোর্টাল সেশন মুছে ফেলা হবে</div>
              <p className="opacity-85 mt-0.5">
                এতে আপনার ডেইলি আমল চেকলিস্ট বা প্রোফাইল তথ্য মুছবে না — শুধুমাত্র স্ক্রিন টাইম রেকর্ড, লগ এবং পোর্টালে কাটানো সময়ের রেকর্ড মুছবে।
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmDeleteOpen(false)}
              className="text-xs"
            >
              বাতিল
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={deletingData}
              onClick={handleDeleteMyData}
              className="bg-bad text-white hover:brightness-110 text-xs"
            >
              {deletingData ? 'মুছছে...' : 'হ্যাঁ, সব মুছুন'}
            </Button>
          </div>
        </div>
      )}

      {toast && (
        <div className="p-3.5 rounded-2xl bg-accent/15 border border-accent/35 text-accent-strong text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-bad-soft border border-bad-line text-bad-text text-xs">
          {errorMsg}
        </div>
      )}

      {loading && !data ? (
        <div className="glass rounded-[22px] p-12 text-center text-xs text-muted flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span>সময়ের তথ্য লোড হচ্ছে...</span>
        </div>
      ) : (
        <>
          {/* Goal Ring + Today Overview + In-App Time Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Today's Screen Time + Goal SVG Ring */}
            <div className="lg:col-span-5 glass rounded-[22px] p-5 flex items-center gap-5">
              <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                <svg className="w-28 h-28 -rotate-90" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke={palette.chartGrid}
                    strokeWidth="10"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke={ringStrokeColor}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-base font-serif italic text-text tabular-nums">
                    {todayMinutes !== null ? `${toBanglaDigits(ringPctDisplay)}%` : '—'}
                  </span>
                  <span className="text-[10px] text-muted">লক্ষ্যের</span>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-soon" />
                    আজকের ফোন স্ক্রিন টাইম
                  </span>
                  {todayMinutes !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${
                        getSourceBadgeVariant(st.todayDataSource).className
                      }`}
                    >
                      {getSourceBadgeVariant(st.todayDataSource).shortLabel}
                    </span>
                  )}
                </div>

                <div className="text-2xl font-serif italic text-soon tabular-nums">
                  {todayMinutes !== null ? formatMinutesBn(todayMinutes) : 'আজ এখনো লগ হয়নি'}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted tabular-nums">
                  <span className="flex items-center gap-1">
                    <Target className="w-3 h-3 text-accent" />
                    দৈনিক লক্ষ্য: {formatMinutesCompactBn(dailyGoalMinutes)}
                  </span>
                  {st.todayPickups !== null && st.todayPickups !== undefined && (
                    <span className="px-2 py-0.5 rounded-full bg-surface-1 border border-line-1 text-text">
                      আনলক: {toBanglaDigits(st.todayPickups)} বার
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {GOAL_PRESETS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleGoalChange(g)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] border transition-colors ${
                        dailyGoalMinutes === g
                          ? 'bg-accent/15 border-accent/40 text-accent-strong font-semibold'
                          : 'bg-surface-1 border-line-1 text-muted hover:text-text'
                      }`}
                    >
                      {formatMinutesCompactBn(g)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 3 Companion KPI Cards + Separate "এই পোর্টালে সময়" Card */}
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {/* Separate In-App Usage Card */}
              <div className="glass rounded-[20px] p-4 flex flex-col justify-between gap-2 border border-accent/25">
                <div className="text-xs text-muted flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 font-medium text-accent-strong">
                    <Clock className="w-3.5 h-3.5 text-accent" /> এই পোর্টালে সময়
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-accent/15 text-accent text-[9px]">
                    অটো
                  </span>
                </div>
                <div className="text-xl font-serif italic text-accent tabular-nums">
                  {formatSecondsBn(inApp.todaySeconds || 0)}
                </div>
                <div className="text-[11px] text-muted space-y-0.5 tabular-nums">
                  <div>৭ দিন: {formatSecondsBn(inApp.weeklySeconds || 0)}</div>
                  <div className="text-[10px] opacity-80">
                    ফোন স্ক্রিন টাইম থেকে আলাদা · ট্যাব লুকানো/২মি নিষ্ক্রিয় থাকলে বিরতি নেয়
                  </div>
                </div>
              </div>

              {/* Weekly Avg Screen Time */}
              <div className="glass rounded-[20px] p-4 flex flex-col justify-between gap-2">
                <div className="text-xs text-muted flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-gold" /> সাপ্তাহিক গড় স্ক্রিন টাইম
                </div>
                <div className="text-xl font-serif italic text-gold tabular-nums">
                  {st.weeklyAverageMinutes > 0 ? formatMinutesBn(st.weeklyAverageMinutes) : '০ মিনিট'}
                </div>
                <div className="text-[11px] text-muted tabular-nums">
                  রেকর্ডকৃত দিন: {toBanglaDigits(st.recordedDaysInWeek || 0)}/৭ দিন
                </div>
              </div>

              {/* Today & Monthly Productive Time */}
              <div className="glass rounded-[20px] p-4 flex flex-col justify-between gap-2">
                <div className="text-xs text-muted flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-accent" /> Productive Time
                </div>
                <div className="text-xl font-serif italic text-accent tabular-nums">
                  {formatMinutesBn(pt.todayMinutes || 0)}
                </div>
                <div className="text-[11px] text-muted tabular-nums">
                  ৭ দিন: {formatMinutesCompactBn(pt.weekMinutes || 0)} · ৩০ দিন:{' '}
                  {formatMinutesCompactBn(pt.monthMinutes || 0)}
                </div>
              </div>
            </div>
          </div>

          {/* Screenshot Import + Manual Logger */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Screenshot Import & Editable Preview Card */}
            <Card className="lg:col-span-6">
              <CardHeader className="border-b border-line-1 pb-3.5 flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm sm:text-base flex items-center gap-2">
                    <Camera className="w-4 h-4 text-accent" />
                    <span>স্ক্রিনশট থেকে স্ক্রিন টাইম যোগ (Android / iOS)</span>
                  </CardTitle>
                  <p className="text-[11px] text-muted mt-0.5">
                    Digital Wellbeing বা Screen Time স্ক্রিনশট আপলোড করুন — প্রিভিউ দেখে নিশ্চিত করলে তবেই সংরক্ষণ হবে
                  </p>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleScreenshotSelected}
                  className="hidden"
                />

                {!shotPreview ? (
                  <div className="space-y-4">
                    <button
                      type="button"
                      disabled={extractingShot}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full p-6 rounded-2xl border-2 border-dashed border-line-2 hover:border-accent/50 bg-surface-1 hover:bg-surface-2 transition-all flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
                    >
                      {extractingShot ? (
                        <>
                          <Loader2 className="w-7 h-7 animate-spin text-accent" />
                          <div className="text-xs font-semibold text-text">
                            AI দিয়ে স্ক্রিনশটের সময় ও ক্যাটাগরি পড়া হচ্ছে...
                          </div>
                        </>
                      ) : (
                        <>
                          <Upload className="w-7 h-7 text-accent" />
                          <div className="text-xs font-semibold text-text">
                            স্ক্রিনশট ছবি নির্বাচন করুন (PNG / JPG / WebP)
                          </div>
                          <div className="text-[11px] text-muted">
                            Android Digital Wellbeing, iOS Screen Time বা বাংলা স্ক্রিনশট সমর্থিত (সর্বোচ্চ ৫ MB)
                          </div>
                        </>
                      )}
                    </button>

                    {/* Daily Optional Night Screenshot Reminder Toggle */}
                    <div className="p-3.5 rounded-2xl glass-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <Bell className="w-4 h-4 text-soon shrink-0 mt-0.5" />
                        <div>
                          <div className="text-xs font-semibold text-text">
                            রাতে ১টা স্ক্রিনশট দিন (ঐচ্ছিক রিমাইন্ডার)
                          </div>
                          <div className="text-[11px] text-muted">
                            প্রতিদিন রাতে আপনার পছন্দের সময়ে রিমাইন্ডার তালিকাভুক্ত থাকবে
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="time"
                          value={reminderTime}
                          onChange={(e) => handleUpdateReminderTime(e.target.value)}
                          className="h-9 px-2 rounded-xl forest-input text-xs font-mono text-text"
                          aria-label="রিমাইন্ডারের সময়"
                        />
                        <button
                          type="button"
                          disabled={savingReminder}
                          onClick={handleToggleScreenshotReminder}
                          className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-medium transition-colors ${
                            screenshotReminder?.isActive
                              ? 'bg-accent/15 border-accent/40 text-accent-strong'
                              : 'bg-surface-1 border-line-2 text-muted hover:text-text'
                          }`}
                        >
                          {screenshotReminder?.isActive ? 'চালু আছে ✓' : 'চালু করুন'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleConfirmScreenshotSave} className="space-y-4">
                    <div className="p-3 rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-accent-strong">
                          স্ক্রিনশট প্রিভিউ (সংরক্ষণের আগে যাচাই করুন)
                        </div>
                        <div className="text-[11px] text-muted mt-0.5">{shotPreview.notes}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-surface-2 text-[10px] font-mono text-text shrink-0">
                        আস্থা: {toBanglaDigits(Math.round(shotPreview.confidence * 100))}%
                      </span>
                    </div>

                    {shotPreview.wouldBeBlockedByPrecedence && (
                      <div className="p-3 rounded-xl bg-soon/15 border border-soon/40 text-soon text-[11px]">
                        লক্ষ্য করুন: {shotPreview.recordDate} তারিখে ইতিমধ্যে{' '}
                        <strong>{getScreenTimeSourceLabelBn(shotPreview.existingSource)}</strong> ডেটা রয়েছে। অটো সিংক ডেটা স্ক্রিনশট দিয়ে ওভাররাইট করা হবে না।
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="col-span-2 sm:col-span-1">
                        <label className="block text-[11px] text-muted mb-1">তারিখ</label>
                        <Input
                          type="date"
                          min={minDateDhaka}
                          max={todayDhaka}
                          value={shotPreview.recordDate}
                          onChange={(e) =>
                            setShotPreview((p) => (p ? { ...p, recordDate: e.target.value } : p))
                          }
                          className="font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-muted mb-1">ঘণ্টা</label>
                        <Input
                          type="number"
                          min={0}
                          max={24}
                          value={shotPreview.hours}
                          onChange={(e) =>
                            setShotPreview((p) =>
                              p ? { ...p, hours: Math.max(0, Number(e.target.value) || 0) } : p
                            )
                          }
                          className="font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-muted mb-1">মিনিট</label>
                        <Input
                          type="number"
                          min={0}
                          max={59}
                          value={shotPreview.minutes}
                          onChange={(e) =>
                            setShotPreview((p) =>
                              p ? { ...p, minutes: Math.min(59, Math.max(0, Number(e.target.value) || 0)) } : p
                            )
                          }
                          className="font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-muted mb-1">আনলক (বার)</label>
                        <Input
                          type="number"
                          min={0}
                          max={2000}
                          placeholder="—"
                          value={shotPreview.pickups}
                          onChange={(e) =>
                            setShotPreview((p) => (p ? { ...p, pickups: e.target.value } : p))
                          }
                          className="font-mono text-xs"
                        />
                      </div>
                    </div>

                    {/* Editable Category Split */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-muted">ক্যাটাগরি অনুযায়ী সময় (মিনিট):</div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {CATEGORY_ORDER.map((cat) => (
                          <div key={cat} className="p-2 rounded-xl glass-2">
                            <label className="block text-[10px] text-muted mb-1">
                              {CATEGORY_LABELS_BN[cat]}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1440}
                              value={shotPreview.categories[cat]}
                              onChange={(e) => {
                                const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                setShotPreview((p) =>
                                  p
                                    ? { ...p, categories: { ...p.categories, [cat]: val } }
                                    : p
                                );
                              }}
                              className="w-full bg-surface-1 border border-line-1 rounded-lg px-2 py-1 text-xs font-mono text-text"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Editable Extracted Apps */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-muted">শনাক্তকৃত অ্যাপ ({shotPreview.apps.length}টি):</div>
                      <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                        {shotPreview.apps.map((app, idx) => (
                          <div
                            key={idx}
                            className="px-2.5 py-1.5 rounded-xl glass-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="truncate font-medium text-text">{app.appName}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-1 text-muted">
                                {CATEGORY_LABELS_BN[app.category]}
                              </span>
                              <span className="font-mono text-soon tabular-nums">
                                {formatMinutesCompactBn(app.minutes)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setShotPreview((p) =>
                                    p ? { ...p, apps: p.apps.filter((_, i) => i !== idx) } : p
                                  )
                                }
                                className="text-muted hover:text-bad"
                                aria-label="Remove app"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={newAppName}
                          onChange={(e) => setNewAppName(e.target.value)}
                          placeholder="অ্যাপ নাম"
                          className="flex-1 min-w-[100px] h-8 rounded-lg forest-input px-2.5 text-xs"
                        />
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          value={newAppMinutes}
                          onChange={(e) => setNewAppMinutes(e.target.value)}
                          placeholder="মি."
                          className="w-16 h-8 rounded-lg forest-input px-2 text-xs font-mono"
                        />
                        <select
                          value={newAppCat}
                          onChange={(e) => setNewAppCat(e.target.value as ScreenTimeCategoryKey)}
                          className="h-8 rounded-lg forest-input px-2 text-xs"
                        >
                          {CATEGORY_ORDER.map((c) => (
                            <option key={c} value={c} className="bg-surface-solid">
                              {CATEGORY_LABELS_BN[c]}
                            </option>
                          ))}
                        </select>
                        <Button type="button" size="sm" variant="outline" onClick={handleAddPreviewApp} className="h-8 px-2 text-xs">
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShotPreview(null)}
                        className="text-xs"
                      >
                        বাতিল
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={savingShot}
                        className="gap-1.5 text-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {savingShot ? 'সংরক্ষণ হচ্ছে...' : 'নিশ্চিত করে সংরক্ষণ করুন'}
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>

            {/* Manual Screen Time Entry Form */}
            <Card className="lg:col-span-6">
              <CardHeader className="border-b border-line-1 pb-3.5">
                <CardTitle className="text-sm sm:text-base flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-soon" />
                  <span>হাতে লিখে মোবাইল স্ক্রিন টাইম যোগ করুন</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <form onSubmit={handleSaveManualScreenTime} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-muted mb-1">তারিখ (বাংলাদেশ সময়)</label>
                      <Input
                        type="date"
                        min={minDateDhaka}
                        max={todayDhaka}
                        value={recordDate}
                        onChange={(e) => handleDateChange(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col justify-end">
                      <div className="h-10 px-3 rounded-xl glass-2 flex items-center justify-between text-xs">
                        <span className="text-muted">উৎস:</span>
                        <span className="px-2 py-0.5 rounded-full bg-surface-1 border border-line-1 text-text text-[11px]">
                          হাতে লেখা (Manual)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-muted mb-1.5">দ্রুত নির্বাচন:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {SCREEN_TIME_PRESETS.map((p) => (
                        <button
                          key={p.minutes}
                          type="button"
                          onClick={() => applyPreset(p.minutes)}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl glass-2 hover:border-soon/40 text-xs text-text transition-colors"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-muted mb-1">ঘণ্টা (০–২৪)</label>
                      <Input
                        type="number"
                        min={0}
                        max={24}
                        value={hoursInput}
                        onChange={(e) => setHoursInput(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-muted mb-1">মিনিট (০–৫৯)</label>
                      <Input
                        type="number"
                        min={0}
                        max={59}
                        value={minutesInput}
                        onChange={(e) => setMinutesInput(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-muted mb-1">সংক্ষিপ্ত মন্তব্য (ঐচ্ছিক)</label>
                    <Input
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="যেমন: আজ ক্লাস/কাজের জন্য ফোন বেশি ব্যবহার হয়েছে"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-soon font-medium tabular-nums">
                      মোট: {formatMinutesBn(totalEnteredMinutes)}
                    </span>
                    <Button type="submit" disabled={saving} className="gap-1.5 text-xs min-h-[42px]">
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'সংরক্ষণ হচ্ছে...' : 'স্ক্রিন টাইম সেভ করুন'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* Category Split + Today's Top Apps + Productive Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-6">
              <CardHeader className="border-b border-line-1 pb-3.5">
                <CardTitle className="text-sm sm:text-base">
                  ক্যাটাগরি বিভাজন ({st.todayCategories ? 'আজ' : `গত ${range === 'week' ? '৭' : '৩০'} দিন`})
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                {categorySum === 0 ? (
                  <p className="text-xs text-muted py-6 text-center">
                    এখনো ক্যাটাগরি ডেটা যুক্ত হয়নি। স্ক্রিনশট ইমপোর্ট বা Android Companion সিংক ব্যবহার করলে এখানে সোশ্যাল, ভিডিও, গেম ও ইসলামিক ব্যবহারের বিভাজন দেখা যাবে।
                  </p>
                ) : (
                  <div className="space-y-3">
                    {CATEGORY_ORDER.map((cat) => {
                      const mins = Number(activeCategories[cat]) || 0;
                      const pct = categorySum > 0 ? Math.round((mins / categorySum) * 100) : 0;
                      return (
                        <div key={cat} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-text">{CATEGORY_LABELS_BN[cat]}</span>
                            <span className="font-mono text-muted tabular-nums">
                              {formatMinutesCompactBn(mins)} ({toBanglaDigits(pct)}%)
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-surface-2 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: categoryColor(cat),
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {todayTopApps.length > 0 && (
                  <div className="pt-3 border-t border-line-1 space-y-2">
                    <div className="text-xs font-semibold text-text">আজকের শীর্ষ অ্যাপ</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {todayTopApps.slice(0, 6).map((app, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-xl glass-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-text truncate">{app.appName}</div>
                            <div className="text-[10px] text-muted">
                              {CATEGORY_LABELS_BN[app.category] || 'অন্যান্য'}
                            </div>
                          </div>
                          <span className="font-mono text-soon tabular-nums shrink-0">
                            {formatMinutesCompactBn(app.minutes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Today's Productive Time Breakdown */}
            <Card className="lg:col-span-6">
              <CardHeader className="border-b border-line-1 pb-3.5 flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-sm sm:text-base flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-accent" />
                  <span>আজকের আমলভিত্তিক Productive Time</span>
                </CardTitle>
                <Link
                  to="/my-track"
                  className="text-xs text-accent hover:text-accent-strong flex items-center gap-1"
                >
                  <span>সময় যোগ/সম্পাদনা</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="pt-4 space-y-2.5">
                {(pt.todayBreakdown || []).length === 0 ? (
                  <div className="py-8 text-center space-y-2">
                    <p className="text-xs text-muted">
                      আজ এখনো কোনো সম্পন্ন আমল বা সময় যুক্ত করা হয়নি।
                    </p>
                    <Link
                      to="/my-track"
                      className="inline-flex items-center gap-1.5 text-xs text-accent hover:underline"
                    >
                      My Dawah Track-এ যান <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ) : (
                  (pt.todayBreakdown || []).map((item: any) => (
                    <div
                      key={item.key}
                      className="p-3 rounded-xl glass-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-text truncate">
                          {item.checked ? '✓ ' : '○ '}
                          {item.banglaLabel}
                        </div>
                        {!item.checked && item.rawMinutes ? (
                          <div className="text-[11px] text-soon mt-0.5">
                            চেক করা হয়নি — মোট Productive Time-এ গণনা হয়নি
                          </div>
                        ) : item.checked && !item.minutes ? (
                          <div className="text-[11px] text-muted mt-0.5">
                            সময় উল্লেখ করা হয়নি (অনুমান যোগ করা হয়নি)
                          </div>
                        ) : null}
                      </div>
                      <span
                        className={`font-mono shrink-0 tabular-nums px-2.5 py-1 rounded-full border text-[11px] ${
                          item.checked && item.minutes > 0
                            ? 'bg-accent/15 border-accent/35 text-accent-strong'
                            : 'border-line-1 text-muted'
                        }`}
                      >
                        {item.checked && item.minutes > 0
                          ? formatMinutesCompactBn(item.minutes)
                          : item.rawMinutes
                          ? `${formatMinutesCompactBn(item.rawMinutes)} (অসম্পন্ন)`
                          : 'সময় নেই'}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* 7 / 30 Day Comparison Chart */}
          <ScreenTimeComparisonCard
            todayScreenMinutes={st.todayMinutes ?? null}
            todayScreenSource={st.todayDataSource}
            weeklyAvgScreenMinutes={st.weeklyAverageMinutes || 0}
            todayProductiveMinutes={pt.todayMinutes || 0}
            weeklyProductiveMinutes={pt.weekMinutes || 0}
            series={data?.comparisonSeries || []}
          />

          {/* Daily Screen Time History + Honest Platform & Companion Info */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-7">
              <CardHeader className="border-b border-line-1 pb-3.5">
                <CardTitle className="text-sm">দৈনিক স্ক্রিন টাইম ইতিহাস</CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2">
                {(st.history || []).length === 0 ? (
                  <p className="text-xs text-muted text-center py-6">
                    এই সময়কালে কোনো স্ক্রিন টাইম রেকর্ড নেই।
                  </p>
                ) : (
                  (st.history || []).map((rec: any) => {
                    const badge = getSourceBadgeVariant(rec.dataSource);
                    return (
                      <div
                        key={rec.id}
                        className="p-3 rounded-xl glass-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-text tabular-nums">{rec.recordDate}</span>
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] ${badge.className}`}>
                              {badge.shortLabel}
                            </span>
                            {rec.pickups !== null && rec.pickups !== undefined && (
                              <span className="text-[10px] text-muted tabular-nums">
                                আনলক: {toBanglaDigits(rec.pickups)}
                              </span>
                            )}
                          </div>
                          {rec.note && <p className="text-[11px] text-muted truncate">{rec.note}</p>}
                        </div>
                        <span className="font-mono font-semibold text-soon tabular-nums shrink-0">
                          {formatMinutesBn(rec.minutes)}
                        </span>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader className="border-b border-line-1 pb-3.5">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Info className="w-4 h-4 text-accent" />
                  স্বয়ংক্রিয় সিংক, অগ্রাধিকার ও প্রাইভেসি
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2.5 text-xs text-muted leading-relaxed">
                <p>
                  ওয়েব ব্রাউজারের নিরাপত্তা বিধির কারণে কোনো ওয়েবসাইট সরাসরি ফোনের অন্যান্য অ্যাপের স্ক্রিন টাইম পড়তে পারে না। তাই ৩টি সৎ পথ রয়েছে:
                </p>
                <p>
                  • <strong className="text-text">অটো (Android Companion):</strong> আলাদা <span className="font-mono text-accent-strong">android-companion</span> Capacitor অ্যাপে <span className="font-mono text-accent-strong">UsageStatsManager</span> অনুমতি দিলে ব্যাকগ্রাউন্ডে দৈনিক মোট মিনিট, আনলক ও ক্যাটাগরি সিংক হয়।
                </p>
                <p>
                  • <strong className="text-text">স্ক্রিনশট ইমপোর্ট:</strong> Digital Wellbeing বা iOS Screen Time-এর স্ক্রিনশট আপলোড করে প্রিভিউ দেখে নিশ্চিত করলে সংরক্ষণ হয়।
                </p>
                <p>
                  • <strong className="text-text">উৎস অগ্রাধিকার:</strong> অটো &gt; স্ক্রিনশট &gt; হাতে লেখা। কম অগ্রাধিকারের মান অটো সিংক ডেটাকে মুছে দেয় না।
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
