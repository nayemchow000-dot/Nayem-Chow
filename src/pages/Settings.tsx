import { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle, Button, Input } from '../components/ui';
import {
  Settings as SettingsIcon,
  Download,
  Save,
  Shield,
  Moon,
  Bell,
  Image as ImageIcon,
  LayoutTemplate,
  Sliders,
  ListChecks,
  Plus,
  Trash2,
  BookOpen,
  Printer,
  Mic,
  Activity,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useBranding } from '../contexts/BrandingContext';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, THEME_OPTIONS, type ThemePreference, type TextScale } from '../contexts/ThemeContext';
import { apiFetch } from '../lib/api';
import { DEFAULT_LOGO_URL } from '../components/BrandLogo';
import { PortalSettings, TrackerItem, AdminTourStats } from '../types';
import {
  getVoicePreferences,
  saveVoicePreferences,
  isAndroidBrowser,
} from '../lib/voicePrefs';
import { toBanglaDigits } from '../lib/dhakaTime';
import PageChrome from '../components/PageChrome';

export default function Settings() {
  const [exporting, setExporting] = useState(false);
  const [saved, setSaved] = useState(false);
  const { user, isAdmin, refreshUser, refreshFeatureFlags } = useAuth();
  const { themePref, textScale, setThemePref, setTextScale } = useTheme();
  const [askTourOnLogin, setAskTourOnLogin] = useState<boolean>(user?.askTourOnLogin ?? true);
  const [savingTourPref, setSavingTourPref] = useState(false);
  const [tourStats, setTourStats] = useState<AdminTourStats | null>(null);
  const [loadingTourStats, setLoadingTourStats] = useState(false);

  // Existing Preferences State
  const [notifications, setNotifications] = useState(true);
  const [voicePrefs, setVoicePrefs] = useState(() => getVoicePreferences());
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthReport, setHealthReport] = useState<{
    ok: boolean;
    checkedAt: string;
    diagnostics: {
      apiKeyConfigured: boolean;
      discoveredCount: number;
      discoveredModelIds: string[];
    };
    models: Array<{
      model: string;
      roles: string[];
      existsInList: boolean;
      ok: boolean;
      latencyMs: number;
      error: string | null;
    }>;
    audioTest: {
      ok: boolean;
      modelUsed: string | null;
      latencyMs: number;
      transcript: string;
      error: string | null;
    };
    vocabularyCount: number;
  } | null>(null);

  // Branding State
  const { branding, refreshBranding } = useBranding();
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingSaved, setBrandingSaved] = useState(false);
  const [brandingForm, setBrandingForm] = useState({
    primaryLogo: '',
    mobileLogo: '',
    favicon: '',
    heroBackground: '',
    cornerImage: ''
  });

  // Portal Settings & Care Radar Thresholds
  const [portalForm, setPortalForm] = useState<PortalSettings>({
    featureMyDawahTrack: true,
    featureCareRadar: true,
    featureCareScreenTimeSignal: false,
    careNoContactSoonDays: 7,
    careNoContactUrgentDays: 14,
    careStalledStageDays: 30,
    featureMemberAddPeople: true,
    maxPeoplePerMember: 50,
    requireApprovalForMemberAdded: false,
    requireMonitoringForSupervisor: false,
    featureIslamicQa: true,
    islamicQaQuickDailyLimit: 20,
    islamicQaDeepDailyLimit: 5,
    islamicQaRetentionDays: 90,
    islamicQaSearchMonthlyLimit: 4000,
  });
  const [savingPortal, setSavingPortal] = useState(false);
  const [portalSaved, setPortalSaved] = useState(false);

  // Tracker Items Manager
  const [trackerItems, setTrackerItems] = useState<TrackerItem[]>([]);
  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemGroup, setNewItemGroup] = useState<'amal' | 'dawah'>('amal');
  const [newItemAudience, setNewItemAudience] = useState<'self' | 'circle' | 'both'>('both');

  const fetchPortalAndTracker = async () => {
    try {
      const [pRes, tRes] = await Promise.all([
        apiFetch('/api/portal/settings'),
        apiFetch('/api/admin/tracker-items'),
      ]);
      if (pRes.ok) {
        setPortalForm(await pRes.json());
      }
      if (tRes.ok) {
        const items = await tRes.json();
        setTrackerItems(Array.isArray(items) ? items : []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setAskTourOnLogin(user?.askTourOnLogin ?? true);
  }, [user?.askTourOnLogin]);

  const fetchTourStats = async () => {
    if (!isAdmin) return;
    try {
      setLoadingTourStats(true);
      const res = await apiFetch('/api/admin/tour-stats');
      if (res.ok) {
        setTourStats(await res.json());
      }
    } catch {
      // ignore
    } finally {
      setLoadingTourStats(false);
    }
  };

  useEffect(() => {
    fetchPortalAndTracker();
    fetchTourStats();
    const onVoicePrefsChanged = () => setVoicePrefs(getVoicePreferences());
    window.addEventListener('voice-prefs-changed', onVoicePrefsChanged);
    return () => {
      window.removeEventListener('voice-prefs-changed', onVoicePrefsChanged);
    };
  }, [isAdmin]);

  const handleToggleAskTour = async (nextVal: boolean) => {
    setAskTourOnLogin(nextVal);
    setSavingTourPref(true);
    try {
      const res = await apiFetch('/api/me/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ askTourOnLogin: nextVal }),
      });
      if (res.ok) {
        await refreshUser();
      }
    } finally {
      setSavingTourPref(false);
    }
  };

  const handleRunHealthCheck = async () => {
    try {
      setCheckingHealth(true);
      setHealthError(null);
      const res = await apiFetch('/api/ai/health');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'সিস্টেম চেক ব্যর্থ হয়েছে।');
      }
      setHealthReport(data);
    } catch (err: any) {
      setHealthError(err.message || 'সিস্টেম চেক ব্যর্থ হয়েছে।');
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    if (branding) {
      setBrandingForm({
        primaryLogo: branding.primaryLogo || DEFAULT_LOGO_URL,
        mobileLogo: branding.mobileLogo || DEFAULT_LOGO_URL,
        favicon: branding.favicon || DEFAULT_LOGO_URL,
        heroBackground: branding.heroBackground || '',
        cornerImage: branding.cornerImage || ''
      });
    }
  }, [branding]);

  const handleExport = async () => {
    try {
      setExporting(true);
      const res = await apiFetch('/api/contacts');
      const data = await res.json();

      if (data && data.length > 0) {
        const headers = Object.keys(data[0]).join(',');
        const csvRows = data.map((row: any) => {
          return Object.values(row).map(val => {
            if (val === null || val === undefined) return '""';
            const str = String(val).replace(/"/g, '""');
            return `"${str}"`;
          }).join(',');
        });

        const csvContent = [headers, ...csvRows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `dawah_contacts_export_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (err) {
      console.error("Failed to export data:", err);
    } finally {
      setExporting(false);
    }
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleSaveBranding = async () => {
    try {
      setSavingBranding(true);
      const res = await apiFetch('/api/branding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(brandingForm)
      });
      if (res.ok) {
        setBrandingSaved(true);
        refreshBranding();
        setTimeout(() => setBrandingSaved(false), 3000);
      }
    } catch (error) {
      console.error("Failed to save branding:", error);
    } finally {
      setSavingBranding(false);
    }
  };

  const handleSavePortalSettings = async () => {
    try {
      setSavingPortal(true);
      const res = await apiFetch('/api/portal/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(portalForm),
      });
      if (res.ok) {
        setPortalSaved(true);
        refreshFeatureFlags();
        setTimeout(() => setPortalSaved(false), 3000);
      }
    } finally {
      setSavingPortal(false);
    }
  };

  const handleAddTrackerItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemLabel.trim()) return;
    const res = await apiFetch('/api/admin/tracker-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        banglaLabel: newItemLabel.trim(),
        group: newItemGroup,
        audience: newItemAudience,
        displayOrder: trackerItems.length + 1,
      }),
    });
    if (res.ok) {
      setNewItemLabel('');
      fetchPortalAndTracker();
    }
  };

  const handleToggleTrackerItem = async (item: TrackerItem) => {
    const res = await apiFetch(`/api/admin/tracker-items/${item.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !item.isActive }),
    });
    if (res.ok) fetchPortalAndTracker();
  };

  const handleChangeTrackerAudience = async (item: TrackerItem, audience: 'self' | 'circle' | 'both') => {
    const res = await apiFetch(`/api/admin/tracker-items/${item.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audience }),
    });
    if (res.ok) fetchPortalAndTracker();
  };

  const handleDeleteTrackerItem = async (id: string) => {
    await apiFetch(`/api/admin/tracker-items/${id}`, { method: 'DELETE' });
    fetchPortalAndTracker();
  };

  const renderImagePreview = (url: string, label: string, isLogo = false) => {
    if (!url) return (
      <div className="h-16 w-16 flex-shrink-0 rounded-xl glass-2 flex items-center justify-center text-[10px] text-faint text-center p-1">
        No Image
      </div>
    );
    return (
      <div className={`h-16 w-16 flex-shrink-0 rounded-xl p-1 flex items-center justify-center ${isLogo ? 'bg-white/95 border border-line-2' : 'glass-2'}`}>
        <img src={url} alt={label} className="max-h-full max-w-full object-contain" />
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-12">
      <PageChrome />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="eyebrow">PREFERENCES, TRACKER & BRANDING</span>
          <h1 className="text-2xl sm:text-3xl font-serif italic text-text flex items-center gap-3 mt-1">
            <SettingsIcon className="w-6 h-6 text-accent" />
            System Settings
          </h1>
          <p className="text-muted mt-1 text-sm">Manage portal feature flags, tracker items, Care Radar thresholds, and branding</p>
        </div>

        <Link
          to="/monitoring"
          className="px-4 py-2 rounded-xl glass-2 hover:border-accent/40 text-xs text-accent-strong flex items-center gap-2 self-start sm:self-auto"
        >
          <Printer className="w-4 h-4 text-accent" />
          <span>প্রিন্টযোগ্য মনিটরিং সারাংশ</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Feature Flags & Care Radar Thresholds */}
        <Card data-tour="admin-settings-flags">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Sliders className="w-5 h-5 text-accent" />
              Portal Features & Care Radar Thresholds
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center justify-between p-3.5 rounded-2xl glass-2 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-text">My Dawah Track সক্রিয় রাখুন</div>
                <div className="text-xs text-muted">সদস্যদের দৈনিক আমল ও দাওয়াহ ট্র্যাকার পেজ</div>
              </div>
              <input
                type="checkbox"
                checked={portalForm.featureMyDawahTrack}
                onChange={(e) => setPortalForm((p) => ({ ...p, featureMyDawahTrack: e.target.checked }))}
                className="w-4 h-4 accent-accent"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-2xl glass-2 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-text">Care Radar সক্রিয় রাখুন</div>
                <div className="text-xs text-muted">অ্যাডমিন ও দায়িত্বশীলদের জন্য কেয়ার সতর্কতা ও করণীয়</div>
              </div>
              <input
                type="checkbox"
                checked={portalForm.featureCareRadar}
                onChange={(e) => setPortalForm((p) => ({ ...p, featureCareRadar: e.target.checked }))}
                className="w-4 h-4 accent-accent"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-2xl glass-2 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-text">Care Radar: স্ক্রিন টাইম বৃদ্ধি সংকেত (ঐচ্ছিক)</div>
                <div className="text-xs text-muted">ডিফল্ট বন্ধ — চালু করলে শুধুমাত্র সম্মতিপ্রাপ্ত সদস্যের স্ক্রিন টাইম অস্বাভাবিক বাড়লে সৌজন্যমূলক সিগন্যাল দেখাবে</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(portalForm.featureCareScreenTimeSignal)}
                onChange={(e) => setPortalForm((p) => ({ ...p, featureCareScreenTimeSignal: e.target.checked }))}
                className="w-4 h-4 accent-accent"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div>
                <label className="block text-[11px] text-muted mb-1">যোগাযোগ নেই (শীঘ্রই - দিন)</label>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={portalForm.careNoContactSoonDays}
                  onChange={(e) => setPortalForm((p) => ({ ...p, careNoContactSoonDays: Number(e.target.value) || 7 }))}
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted mb-1">যোগাযোগ নেই (জরুরি - দিন)</label>
                <Input
                  type="number"
                  min={2}
                  max={90}
                  value={portalForm.careNoContactUrgentDays}
                  onChange={(e) => setPortalForm((p) => ({ ...p, careNoContactUrgentDays: Number(e.target.value) || 14 }))}
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted mb-1">একই ধাপে স্থির (দিন)</label>
                <Input
                  type="number"
                  min={5}
                  max={180}
                  value={portalForm.careStalledStageDays}
                  onChange={(e) => setPortalForm((p) => ({ ...p, careStalledStageDays: Number(e.target.value) || 30 }))}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-line-1 space-y-2.5">
              <div className="text-xs font-semibold text-accent-strong">
                আমার তত্ত্বাবধানে (My Circle) সেটিংস
              </div>

              <label className="flex items-center justify-between p-3 rounded-2xl glass-2 cursor-pointer gap-3">
                <div>
                  <div className="text-xs font-medium text-text">সদস্যদের নতুন ব্যক্তি যোগ ও তত্ত্বাবধান সক্রিয় রাখুন</div>
                  <div className="text-[11px] text-muted">চালু থাকলে সদস্যরা নিজের দাওয়াতি সাথীদের আমল ট্র্যাক করতে পারবেন</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(portalForm.featureMemberAddPeople ?? true)}
                  onChange={(e) => setPortalForm((p) => ({ ...p, featureMemberAddPeople: e.target.checked }))}
                  className="w-4 h-4 accent-accent shrink-0"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-2xl glass-2 cursor-pointer gap-3">
                <div>
                  <div className="text-xs font-medium text-text">নতুন সদস্য অ্যাডমিন অনুমোদন সাপেক্ষ করুন</div>
                  <div className="text-[11px] text-muted">চালু করলে সদস্য কর্তৃক যোগকৃত ব্যক্তিরা প্রাথমিক অবস্থায় অপেক্ষমাণ থাকবেন</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(portalForm.requireApprovalForMemberAdded)}
                  onChange={(e) => setPortalForm((p) => ({ ...p, requireApprovalForMemberAdded: e.target.checked }))}
                  className="w-4 h-4 accent-accent shrink-0"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-2xl glass-2 cursor-pointer gap-3">
                <div>
                  <div className="text-xs font-medium text-text">তত্ত্বাবধায়কের জন্য নিজস্ব মনিটরিং শর্ত</div>
                  <div className="text-[11px] text-muted">চালু থাকলে তত্ত্বাবধায়কদের নিজের মনিটরিং চালু রাখার পরামর্শ দেওয়া হবে</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(portalForm.requireMonitoringForSupervisor)}
                  onChange={(e) => setPortalForm((p) => ({ ...p, requireMonitoringForSupervisor: e.target.checked }))}
                  className="w-4 h-4 accent-accent shrink-0"
                />
              </label>

              <div className="flex items-center justify-between gap-3 p-3 rounded-2xl glass-2">
                <div>
                  <div className="text-xs font-medium text-text">প্রতি সদস্যের সর্বোচ্চ তত্ত্বাবধান সীমা</div>
                  <div className="text-[11px] text-muted">১ থেকে ২০০ জন পর্যন্ত</div>
                </div>
                <Input
                  type="number"
                  min={1}
                  max={200}
                  value={portalForm.maxPeoplePerMember ?? 50}
                  onChange={(e) =>
                    setPortalForm((p) => ({
                      ...p,
                      maxPeoplePerMember: Math.max(1, Math.min(200, Number(e.target.value) || 50)),
                    }))
                  }
                  className="w-24"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-line-1 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-accent-strong">
                  মাসআলা ও প্রশ্নোত্তর (দলিলভিত্তিক এআই)
                </div>
                <Link
                  to="/admin/knowledge-base"
                  className="text-[11px] text-accent hover:underline flex items-center gap-1"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>জ্ঞানভান্ডার ও ডোমেইন</span>
                </Link>
              </div>

              <label className="flex items-center justify-between p-3 rounded-2xl glass-2 cursor-pointer gap-3">
                <div>
                  <div className="text-xs font-medium text-text">মাসআলা ও প্রশ্নোত্তর ফিচার চালু রাখুন</div>
                  <div className="text-[11px] text-muted">সদস্য ও দায়িত্বশীলরা কুরআন-হাদিসের দলিলসহ প্রশ্ন করতে পারবেন</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(portalForm.featureIslamicQa ?? true)}
                  onChange={(e) => setPortalForm((p) => ({ ...p, featureIslamicQa: e.target.checked }))}
                  className="w-4 h-4 accent-accent shrink-0"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl glass-2 space-y-1">
                  <label className="block text-[11px] text-muted">দৈনিক দ্রুত উত্তর সীমা (প্রতি ইউজার)</label>
                  <Input
                    type="number"
                    min={1}
                    max={200}
                    value={portalForm.islamicQaQuickDailyLimit ?? 20}
                    onChange={(e) =>
                      setPortalForm((p) => ({
                        ...p,
                        islamicQaQuickDailyLimit: Math.max(1, Math.min(200, Number(e.target.value) || 20)),
                      }))
                    }
                  />
                </div>
                <div className="p-3 rounded-2xl glass-2 space-y-1">
                  <label className="block text-[11px] text-muted">দৈনিক গভীর গবেষণা সীমা (প্রতি ইউজার)</label>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={portalForm.islamicQaDeepDailyLimit ?? 5}
                    onChange={(e) =>
                      setPortalForm((p) => ({
                        ...p,
                        islamicQaDeepDailyLimit: Math.max(1, Math.min(50, Number(e.target.value) || 5)),
                      }))
                    }
                  />
                </div>
                <div className="p-3 rounded-2xl glass-2 space-y-1">
                  <label className="block text-[11px] text-muted">চ্যাট হিস্ট্রি সংরক্ষণ মেয়াদ (দিন)</label>
                  <Input
                    type="number"
                    min={7}
                    max={365}
                    value={portalForm.islamicQaRetentionDays ?? 90}
                    onChange={(e) =>
                      setPortalForm((p) => ({
                        ...p,
                        islamicQaRetentionDays: Math.max(7, Math.min(365, Number(e.target.value) || 90)),
                      }))
                    }
                  />
                </div>
                <div className="p-3 rounded-2xl glass-2 space-y-1">
                  <label className="block text-[11px] text-muted">মাসিক ওয়েব সার্চ কোটা (সকল ইউজার)</label>
                  <Input
                    type="number"
                    min={50}
                    max={50000}
                    value={portalForm.islamicQaSearchMonthlyLimit ?? 4000}
                    onChange={(e) =>
                      setPortalForm((p) => ({
                        ...p,
                        islamicQaSearchMonthlyLimit: Math.max(50, Math.min(50000, Number(e.target.value) || 4000)),
                      }))
                    }
                  />
                </div>
              </div>
            </div>

            <Button onClick={handleSavePortalSettings} disabled={savingPortal} className="w-full gap-2">
              <Save className="w-4 h-4" />
              {portalSaved ? 'সংরক্ষিত হয়েছে!' : savingPortal ? 'সংরক্ষণ হচ্ছে...' : 'ফিচার ও থ্রেশহোল্ড সেভ করুন'}
            </Button>
          </CardContent>
        </Card>

        {/* Tracker Items Manager */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <ListChecks className="w-5 h-5 text-accent" />
              My Dawah Track আইটেম তালিকা
            </CardTitle>
            <p className="text-xs text-soon">
              নমুনা তালিকা — চূড়ান্ত তালিকা অ্যাডমিন নির্ধারণ করবেন
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddTrackerItem} className="flex flex-col sm:flex-row gap-2">
              <Input
                value={newItemLabel}
                onChange={(e) => setNewItemLabel(e.target.value)}
                placeholder="নতুন আমল বা দাওয়াহ আইটেম লিখুন..."
                className="flex-1"
              />
              <select
                value={newItemGroup}
                onChange={(e) => setNewItemGroup(e.target.value as 'amal' | 'dawah')}
                className="h-10 rounded-xl forest-input px-3 text-xs text-text"
              >
                <option value="amal" className="bg-surface-solid">ব্যক্তিগত আমল</option>
                <option value="dawah" className="bg-surface-solid">দাওয়াহ ও জামাআত</option>
              </select>
              <select
                value={newItemAudience}
                onChange={(e) => setNewItemAudience(e.target.value as 'self' | 'circle' | 'both')}
                className="h-10 rounded-xl forest-input px-3 text-xs text-text"
              >
                <option value="both" className="bg-surface-solid">উভয় (নিজে + তত্ত্বাবধান)</option>
                <option value="self" className="bg-surface-solid">শুধু নিজের</option>
                <option value="circle" className="bg-surface-solid">শুধু তত্ত্বাবধান</option>
              </select>
              <Button type="submit" size="sm" className="gap-1 shrink-0 h-10 px-4">
                <Plus className="w-4 h-4" />
                যোগ
              </Button>
            </form>

            <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
              {trackerItems.map((it) => (
                <div key={it.id} className="p-3 rounded-xl glass-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className={`font-medium truncate ${it.isActive ? 'text-text' : 'text-faint line-through'}`}>
                      {it.banglaLabel}
                    </div>
                    <div className="text-[10px] text-muted">
                      {it.group === 'amal' ? 'ব্যক্তিগত আমল' : 'দাওয়াহ ও জামাআত'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={it.audience || 'both'}
                      onChange={(e) =>
                        handleChangeTrackerAudience(it, e.target.value as 'self' | 'circle' | 'both')
                      }
                      className="h-7 rounded-lg forest-input px-2 text-[10px] text-text"
                      aria-label="প্রযোজ্য ক্ষেত্র"
                    >
                      <option value="both" className="bg-surface-solid">উভয়</option>
                      <option value="self" className="bg-surface-solid">নিজের</option>
                      <option value="circle" className="bg-surface-solid">তত্ত্বাবধান</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleToggleTrackerItem(it)}
                      className={`px-2.5 py-1 rounded-full text-[10px] border ${
                        it.isActive
                          ? 'bg-accent/15 border-accent/35 text-accent-strong'
                          : 'glass-2 text-muted'
                      }`}
                    >
                      {it.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTrackerItem(it.id)}
                      className="p-1.5 rounded-lg text-bad hover:text-bad-text"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Website Branding Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <LayoutTemplate className="w-5 h-5 text-accent" />
              Website Branding
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted mb-4">
              Upload your logos directly from your device.
            </p>

            {['primaryLogo', 'mobileLogo', 'favicon'].map((field) => (
              <div key={field} className="flex gap-4 items-start">
                {renderImagePreview(brandingForm[field as keyof typeof brandingForm], field, true)}
                <div className="flex-1">
                  <label className="block text-xs font-medium text-muted mb-1 capitalize">
                    {field.replace(/([A-Z])/g, ' $1').trim()}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setBrandingForm(prev => ({ ...prev, [field]: reader.result as string }));
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="w-full forest-input rounded-xl text-sm px-3 py-2 file:mr-4 file:py-1 file:px-3 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-accent/15 file:text-accent-strong hover:file:bg-accent/25"
                  />
                </div>
              </div>
            ))}

            <Button
              onClick={handleSaveBranding}
              disabled={savingBranding}
              className="w-full mt-4 flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" />
              {brandingSaved ? 'Saved!' : 'Save Branding'}
            </Button>
          </CardContent>
        </Card>

        {/* Visual Assets Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-accent" />
              Visual Assets
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted mb-4">
              Upload decorative images for backgrounds and corners across the app.
            </p>

            {['heroBackground', 'cornerImage'].map((field) => (
              <div key={field} className="flex gap-4 items-start">
                {renderImagePreview(brandingForm[field as keyof typeof brandingForm], field)}
                <div className="flex-1">
                  <label className="block text-xs font-medium text-muted mb-1 capitalize">
                    {field.replace(/([A-Z])/g, ' $1').trim()}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setBrandingForm(prev => ({ ...prev, [field]: reader.result as string }));
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="w-full forest-input rounded-xl text-sm px-3 py-2 file:mr-4 file:py-1 file:px-3 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-accent/15 file:text-accent-strong hover:file:bg-accent/25"
                  />
                </div>
              </div>
            ))}

            <Button
              onClick={handleSaveBranding}
              disabled={savingBranding}
              className="w-full mt-4 flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" />
              {brandingSaved ? 'Saved!' : 'Save Visual Assets'}
            </Button>
          </CardContent>
        </Card>

        {/* Data Management Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Shield className="w-5 h-5 text-accent" />
              Data Management
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted mb-4">
              Export your Dawah members data for backup or offline analysis.
            </p>
            <Button
              variant="outline"
              onClick={handleExport}
              disabled={exporting}
              className="w-full flex items-center justify-center gap-2 border-accent/30 text-accent-strong hover:bg-accent/15"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Exporting...' : 'Export Contacts (CSV)'}
            </Button>
          </CardContent>
        </Card>

        {/* Preferences Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <SettingsIcon className="w-5 h-5 text-accent" />
              Preferences
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <Moon className="w-5 h-5 text-muted" />
                <div>
                  <div className="text-sm font-medium text-text">Theme (থিম)</div>
                  <div className="text-xs text-muted">Application appearance across devices</div>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {THEME_OPTIONS.map((opt) => {
                  const active = themePref === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setThemePref(opt.id as ThemePreference)}
                      aria-pressed={active}
                      className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2 cursor-pointer ${
                        active
                          ? 'bg-accent/15 border-accent text-text'
                          : 'bg-surface-1 border-line-1 text-muted hover:text-text hover:bg-surface-2'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full shrink-0 border border-line-2"
                        style={{
                          background: `linear-gradient(135deg, ${opt.swatchBg} 50%, ${opt.swatchAccent} 50%)`,
                        }}
                      />
                      <span className="text-xs font-medium truncate">{opt.shortBn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-text">লেখার আকার (Text Scale)</div>
                <div className="text-xs text-muted">পড়ার সুবিধার্থে ফন্টের আকার</div>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-1 border border-line-1">
                {(
                  [
                    { value: 'sm', label: 'A−' },
                    { value: 'md', label: 'A' },
                    { value: 'lg', label: 'A+' },
                  ] as Array<{ value: TextScale; label: string }>
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setTextScale(item.value)}
                    aria-pressed={textScale === item.value}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      textScale === item.value
                        ? 'bg-accent text-accent-ink'
                        : 'text-muted hover:text-text hover:bg-surface-2'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Bell className="w-5 h-5 text-muted" />
                <div>
                  <div className="text-sm font-medium text-text">Notifications</div>
                  <div className="text-xs text-muted">In-app alerts and reminders</div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={notifications}
                  onChange={(e) => setNotifications(e.target.checked)}
                />
                <div className="w-11 h-6 bg-surface-3 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent"></div>
              </label>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-2xl glass-2 cursor-pointer gap-3">
              <div>
                <div className="text-sm font-medium text-text">প্রতিবার অ্যাপ খুললে ট্যুরের কথা জিজ্ঞেস করুন</div>
                <div className="text-xs text-muted">বন্ধ করলে লগইনের সময় আর ট্যুর পপআপ দেখাবে না</div>
              </div>
              <input
                type="checkbox"
                checked={askTourOnLogin}
                disabled={savingTourPref}
                onChange={(e) => handleToggleAskTour(e.target.checked)}
                className="w-4 h-4 accent-accent"
              />
            </label>

            <div className="pt-4 border-t border-line-1">
              <Button
                onClick={handleSave}
                className="w-full flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                {saved ? 'Saved!' : 'Save Preferences'}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Voice Command & Privacy Limits Card ("ভয়েস") */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Mic className="w-5 h-5 text-accent" />
              ভয়েস কমান্ড ও প্রাইভেসি সীমা
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-3.5 rounded-2xl glass-hot text-xs text-text/90 leading-relaxed">
              <div className="font-semibold text-soon mb-1">ব্রাউজার সীমাবদ্ধতা (সৎ তথ্য)</div>
              ওয়েব অ্যাপ ব্রাউজারের ব্যাকগ্রাউন্ডে বা “ওয়েক ওয়ার্ড” শুনে নিজে থেকে চালু হতে পারে না। শুধুমাত্র মাইক বোতামে ট্যাপ করলে বা <span className="font-mono">Ctrl/⌘+Shift+V</span> চাপলে শোনা শুরু হয় এবং ধারাবাহিক মোড শুধু প্যানেল খোলা থাকা পর্যন্তই চালু থাকে।
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-2xl glass-2 cursor-pointer gap-3">
              <div>
                <div className="text-sm font-medium text-text">ভয়েস উত্তর (Text-to-Speech)</div>
                <div className="text-xs text-muted">কমান্ড সম্পন্ন হলে বাংলায় সংক্ষিপ্ত মৌখিক উত্তর শোনাবে</div>
              </div>
              <input
                type="checkbox"
                checked={voicePrefs.spokenReplyEnabled}
                onChange={(e) => {
                  const updated = saveVoicePreferences({ spokenReplyEnabled: e.target.checked });
                  setVoicePrefs(updated);
                }}
                className="w-4 h-4 accent-accent"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-2xl glass-2 cursor-pointer gap-3">
              <div>
                <div className="text-sm font-medium text-text">
                  ঐচ্ছিক লাইভ প্রিভিউ (ব্রাউজার স্পিচ)
                </div>
                <div className="text-xs text-muted">
                  রেকর্ডিংয়ের সময় খসড়া লেখা দেখায় (মূল রূপান্তর সবসময় Gemini করে)।{' '}
                  {isAndroidBrowser() && (
                    <span className="text-soon">Android-এ মাইক কনফ্লিক্ট এড়াতে ডিফল্ট বন্ধ রাখা হয়েছে।</span>
                  )}
                </div>
              </div>
              <input
                type="checkbox"
                checked={voicePrefs.livePreviewEnabled}
                onChange={(e) => {
                  const updated = saveVoicePreferences({ livePreviewEnabled: e.target.checked });
                  setVoicePrefs(updated);
                }}
                className="w-4 h-4 accent-accent"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-2xl glass-2 cursor-pointer gap-3">
              <div>
                <div className="text-sm font-medium text-text">দীর্ঘ নোটে নীরবতায় অটো-স্টপ</div>
                <div className="text-xs text-muted">চালু থাকলে ১.৫ সেকেন্ড চুপ থাকলেই পর্যবেক্ষণ রেকর্ডিং থেমে যাবে</div>
              </div>
              <input
                type="checkbox"
                checked={voicePrefs.vadAutoStopForNotes}
                onChange={(e) => {
                  const updated = saveVoicePreferences({ vadAutoStopForNotes: e.target.checked });
                  setVoicePrefs(updated);
                }}
                className="w-4 h-4 accent-accent"
              />
            </label>
          </CardContent>
        </Card>

        {/* AI / Voice System Health Check Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Activity className="w-5 h-5 text-accent" />
                AI / ভয়েস সিস্টেম চেক
              </CardTitle>
              <Button
                type="button"
                size="sm"
                onClick={handleRunHealthCheck}
                disabled={checkingHealth}
                className="gap-1.5"
              >
                {checkingHealth ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    চেক হচ্ছে...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    এখনই চেক করুন
                  </>
                )}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-muted">
              Gemini API Key, ডিসকভার্ড মডেল তালিকা, এবং ২ সেকেন্ডের নমুনা অডিও ট্রান্সক্রিপশন লাইভ যাচাই করে।
            </p>

            {healthError && (
              <div className="p-3 rounded-xl glass-alert text-bad-text">{healthError}</div>
            )}

            {healthReport && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-xl glass-2">
                    <div className="text-[10px] text-muted">API Key</div>
                    <div className={`font-semibold ${healthReport.diagnostics.apiKeyConfigured ? 'text-accent' : 'text-bad'}`}>
                      {healthReport.diagnostics.apiKeyConfigured ? 'সক্রিয় ✓' : 'নেই ✗'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl glass-2">
                    <div className="text-[10px] text-muted">মডেল তালিকা</div>
                    <div className="font-mono font-semibold text-text">
                      {healthReport.diagnostics.discoveredCount} টি
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl glass-2">
                    <div className="text-[10px] text-muted">বাংলা শব্দভাণ্ডার</div>
                    <div className="font-mono font-semibold text-text">
                      {healthReport.vocabularyCount} শব্দ
                    </div>
                  </div>
                </div>

                {/* 2-second Audio Probe Result */}
                <div className={`p-3 rounded-xl border ${healthReport.audioTest.ok ? 'bg-accent/10 border-accent/30' : 'glass-alert'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-text flex items-center gap-1.5">
                      {healthReport.audioTest.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-accent" />
                      ) : (
                        <XCircle className="w-4 h-4 text-bad" />
                      )}
                      ২ সেকেন্ড টেস্ট অডিও প্রোব
                    </span>
                    <span className="font-mono text-[11px] text-accent-strong">
                      {healthReport.audioTest.modelUsed || '—'} · {healthReport.audioTest.latencyMs}ms
                    </span>
                  </div>
                  {healthReport.audioTest.error && (
                    <div className="text-[11px] text-bad-text mt-1">{healthReport.audioTest.error}</div>
                  )}
                </div>

                {/* Per-model probes */}
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {healthReport.models.map((m) => (
                    <div key={m.model} className="p-2.5 rounded-xl glass-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-text truncate">
                          {m.model}
                        </div>
                        <div className="text-[10px] text-muted">
                          roles: {m.roles.join(', ')} · inList: {m.existsInList ? 'yes' : 'no'}
                        </div>
                        {m.error && <div className="text-[10px] text-bad truncate">{m.error}</div>}
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5 font-mono text-[11px]">
                        <span className="text-muted">{m.latencyMs}ms</span>
                        {m.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-accent" />
                        ) : (
                          <XCircle className="w-4 h-4 text-bad" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Admin Tour Analytics Card ("ট্যুর পরিসংখ্যান") */}
        {isAdmin && (
          <Card data-tour="admin-tour-stats" className="xl:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Activity className="w-5 h-5 text-accent" />
                  ট্যুর পরিসংখ্যান (Guided Tour Analytics)
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={fetchTourStats}
                  disabled={loadingTourStats}
                  className="gap-1.5 text-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingTourStats ? 'animate-spin' : ''}`} />
                  রিফ্রেশ
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {loadingTourStats && !tourStats ? (
                <div className="text-xs text-muted py-4">ট্যুর পরিসংখ্যান লোড হচ্ছে...</div>
              ) : tourStats ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className="p-3 rounded-2xl glass-2">
                      <div className="text-[11px] text-muted">সক্রিয় অ্যাকাউন্ট</div>
                      <div className="text-2xl font-serif italic text-text mt-1 tabular-nums">
                        {toBanglaDigits(tourStats.totalAccounts)}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl glass-2">
                      <div className="text-[11px] text-muted">সম্পন্ন করেছে</div>
                      <div className="text-2xl font-serif italic text-accent mt-1 tabular-nums">
                        {toBanglaDigits(tourStats.completedCount)}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl glass-2">
                      <div className="text-[11px] text-muted">চলমান (থেমে আছে)</div>
                      <div className="text-2xl font-serif italic text-soon mt-1 tabular-nums">
                        {toBanglaDigits(tourStats.inProgressCount)}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl glass-2">
                      <div className="text-[11px] text-muted">বাদ দিয়েছে</div>
                      <div className="text-2xl font-serif italic text-muted mt-1 tabular-nums">
                        {toBanglaDigits(tourStats.skippedCount)}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl glass-2">
                      <div className="text-[11px] text-muted">শুরু করেনি</div>
                      <div className="text-2xl font-serif italic text-text/80 mt-1 tabular-nums">
                        {toBanglaDigits(tourStats.notStartedCount)}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-accent/10 border border-accent/30">
                      <div className="text-[11px] text-accent-strong">সম্পন্নতার হার</div>
                      <div className="text-2xl font-serif italic text-accent-strong mt-1 tabular-nums">
                        {toBanglaDigits(tourStats.completionRatePct)}%
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    {(
                      [
                        { role: 'admin', label: 'অ্যাডমিন (Admin)' },
                        { role: 'responsible', label: 'দায়িত্বশীল (Responsible)' },
                        { role: 'member', label: 'সদস্য (Member)' },
                      ] as const
                    ).map(({ role, label }) => {
                      const info = tourStats.byRole[role] || { total: 0, completed: 0 };
                      return (
                        <div key={role} className="p-3.5 rounded-2xl glass-2 flex items-center justify-between gap-2">
                          <span className="font-medium text-text">{label}</span>
                          <span className="font-mono text-accent-strong tabular-nums">
                            {toBanglaDigits(info.completed)} / {toBanglaDigits(info.total)} সম্পন্ন
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="text-xs text-muted">ট্যুর পরিসংখ্যান পাওয়া যায়নি।</div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Bengali Admin Guide Card ("নির্দেশিকা") */}
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-accent" />
              নির্দেশিকা (Admin & Coordinator Quick Guide)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-text/85 leading-relaxed">
            <div className="p-4 rounded-2xl glass-2 space-y-1.5">
              <div className="font-semibold text-accent-strong">১. Self Report ও সম্মতি নীতি</div>
              <p className="text-muted">
                প্রতিটি সদস্যের My Dawah Track রিপোর্ট ডিফল্টভাবে ব্যক্তিগত। সদস্য Privacy ট্যাব থেকে মনিটরিং চালু না করলে অ্যাডমিন বা দায়িত্বশীল তা দেখতে পাবেন না।
              </p>
            </div>
            <div className="p-4 rounded-2xl glass-2 space-y-1.5">
              <div className="font-semibold text-soon">২. Care Radar ও চক্রাকার ফলো-আপ</div>
              <p className="text-muted">
                সদস্য তালিকায় লাল/হলুদ বেল আইকনে ক্লিক করলে কেয়ার প্ল্যান ড্রয়ার খুলবে। “করেছি — আপডেট দিন” চাপলে ফলাফল সেভ হয়ে স্বয়ংক্রিয়ভাবে পরবর্তী ধাপ তৈরি হবে।
              </p>
            </div>
            <div className="p-4 rounded-2xl glass-2 space-y-1.5">
              <div className="font-semibold text-accent">৩. দায়িত্বশীল ও ভয়েস আপডেট</div>
              <p className="text-muted">
                মেম্বার অ্যাকাউন্টস পেজ থেকে যেকোনো সদস্যকে “দায়িত্বশীল” রোল এবং নির্দিষ্ট ভাইদের দায়িত্ব দেওয়া যায়। ভয়েস নোট অ্যাডমিনের অনুমোদন ছাড়া সংরক্ষিত হয় না।
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
