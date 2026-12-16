import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  Database,
  Globe,
  FileUp,
  AlertOctagon,
  CheckCircle2,
  Trash2,
  Plus,
  RefreshCw,
  BookOpen,
  ShieldCheck,
  BarChart3,
  ExternalLink,
} from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
} from '../components/ui';
import PageChrome from '../components/PageChrome';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { toBanglaDigits } from '../lib/dhakaTime';
import type {
  IslamicPassageRecord,
  IslamicSourceRecord,
  QaFeedbackQueueItem,
  QaUsageMetrics,
  TrustedDomainRecord,
  VerifiedAnswerRecord,
} from '../types';

export default function AdminKnowledgeBase() {
  const { isAdmin, hasPermission, featureFlags } = useAuth();
  const canAnswerScholar = isAdmin || hasPermission('answerQuestions');
  const hasAccess = isAdmin || Boolean(featureFlags.featureIslamicQa);
  const [tab, setTab] = useState<'sources' | 'passages' | 'domains' | 'feedback' | 'faq'>('sources');
  const [metrics, setMetrics] = useState<QaUsageMetrics | null>(null);
  const [quota, setQuota] = useState<{ quickRemaining: number; quickLimit: number; deepRemaining: number; deepLimit: number } | null>(null);
  const [sources, setSources] = useState<Array<IslamicSourceRecord & { isMine?: boolean }>>([]);
  const [passages, setPassages] = useState<Array<IslamicPassageRecord & { isMine?: boolean }>>([]);
  const [domains, setDomains] = useState<TrustedDomainRecord[]>([]);
  const [feedbackQueue, setFeedbackQueue] = useState<QaFeedbackQueueItem[]>([]);
  const [verifiedFaqs, setVerifiedFaqs] = useState<VerifiedAnswerRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add Source Form
  const [srcTitle, setSrcTitle] = useState('');
  const [srcTitleBn, setSrcTitleBn] = useState('');
  const [srcType, setSrcType] = useState<'fiqh' | 'hadith' | 'fatwa' | 'tafsir' | 'dawah' | 'custom_doc'>('fiqh');
  const [srcLicense, setSrcLicense] = useState('CC BY-SA 4.0');
  const [srcMadhhab, setSrcMadhhab] = useState('hanafi');

  // Upload Document Form
  const [docTitle, setDocTitle] = useState('');
  const [docLicense, setDocLicense] = useState('Kotbari Curated Document');
  const [docTopic, setDocTopic] = useState('fiqh');
  const [docText, setDocText] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Add Passage Form
  const [pasSourceId, setPasSourceId] = useState('');
  const [pasRef, setPasRef] = useState('');
  const [pasArabic, setPasArabic] = useState('');
  const [pasBangla, setPasBangla] = useState('');
  const [pasKeywords, setPasKeywords] = useState('');
  const [pasSearch, setPasSearch] = useState('');

  // Add Domain Form
  const [newDomain, setNewDomain] = useState('');
  const [newDomainLabel, setNewDomainLabel] = useState('');
  const [newDomainMadhhab, setNewDomainMadhhab] = useState('all');

  // Add Verified FAQ Form
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqShortAnswer, setFaqShortAnswer] = useState('');

  const loadAll = async () => {
    try {
      if (isAdmin) {
        const [mRes, sRes, pRes, dRes, fRes, vRes, oRes] = await Promise.all([
          apiFetch('/api/admin/qa/metrics'),
          apiFetch('/api/admin/qa/sources'),
          apiFetch(`/api/admin/qa/passages?q=${encodeURIComponent(pasSearch)}`),
          apiFetch('/api/admin/qa/domains'),
          apiFetch('/api/admin/qa/feedback-queue'),
          apiFetch('/api/admin/qa/verified-answers'),
          apiFetch('/api/qa/overview'),
        ]);
        if (mRes.ok) setMetrics(await mRes.json());
        if (oRes.ok) {
          const ov = await oRes.json();
          if (ov.quota) setQuota(ov.quota);
        }
        if (sRes.ok) {
          const list = await sRes.json();
          setSources(list);
          if (!pasSourceId && list[0]?.id) setPasSourceId(list[0].id);
        }
        if (pRes.ok) setPassages(await pRes.json());
        if (dRes.ok) setDomains(await dRes.json());
        if (fRes.ok) setFeedbackQueue(await fRes.json());
        if (vRes.ok) setVerifiedFaqs(await vRes.json());
      } else {
        const [ovRes, kbRes, faqRes] = await Promise.all([
          apiFetch('/api/qa/overview'),
          apiFetch(`/api/qa/knowledge-browse?q=${encodeURIComponent(pasSearch)}&limit=300`),
          apiFetch('/api/qa/faq'),
        ]);
        if (ovRes.ok) {
          const ov = await ovRes.json();
          if (ov.metrics) setMetrics(ov.metrics);
          if (ov.quota) setQuota(ov.quota);
          if (Array.isArray(ov.domains)) setDomains(ov.domains);
          if (Array.isArray(ov.myFeedback)) setFeedbackQueue(ov.myFeedback);
        }
        if (kbRes.ok) {
          const kb = await kbRes.json();
          const srcs = Array.isArray(kb.sources) ? kb.sources : [];
          setSources(srcs);
          if (!pasSourceId && srcs[0]?.id) setPasSourceId(srcs[0].id);
          setPassages(Array.isArray(kb.passages) ? kb.passages : []);
        }
        if (faqRes.ok) {
          setVerifiedFaqs(await faqRes.json());
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (hasAccess) loadAll();
  }, [isAdmin, hasAccess]);

  if (!hasAccess) {
    return (
      <div className="p-8 text-center">
        <Card className="max-w-md mx-auto p-6">
          <p className="text-sm text-bad-text">জ্ঞানভান্ডার ও প্রশ্নোত্তর ফিচারটি বর্তমানে বন্ধ রয়েছে।</p>
        </Card>
      </div>
    );
  }

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcTitle.trim() || !srcLicense.trim()) return;
    const endpoint = isAdmin ? '/api/admin/qa/sources' : '/api/qa/kb/sources';
    const res = await apiFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: srcTitle.trim(),
        titleBn: srcTitleBn.trim() || srcTitle.trim(),
        type: srcType,
        license: srcLicense.trim(),
        madhhab: srcMadhhab,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setSrcTitle('');
      setSrcTitleBn('');
      setStatusMsg('নতুন সূত্র সংরক্ষিত হয়েছে ✓');
      loadAll();
    } else {
      setStatusMsg(d.error || 'সূত্র যোগ করা যায়নি');
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || (!docText.trim() && !docFile)) return;
    setUploadingDoc(true);
    try {
      const form = new FormData();
      form.append('title', docTitle.trim());
      form.append('license', docLicense.trim() || 'Kotbari Curated Document');
      form.append('topicTag', docTopic);
      if (docText.trim()) form.append('text', docText.trim());
      if (docFile) form.append('file', docFile);

      const endpoint = isAdmin ? '/api/admin/qa/upload-document' : '/api/qa/kb/upload-document';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আপলোড ব্যর্থ হয়েছে');
      setDocTitle('');
      setDocText('');
      setDocFile(null);
      setStatusMsg(`ডকুমেন্ট থেকে ${toBanglaDigits(data.insertedPassages)}টি প্যাসেজ যুক্ত হয়েছে ✓`);
      loadAll();
    } catch (err: any) {
      setStatusMsg(err?.message || 'আপলোড ত্রুটি');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleAddPassage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasRef.trim() || !pasBangla.trim()) return;
    const endpoint = isAdmin ? '/api/admin/qa/passages' : '/api/qa/kb/passages';
    const res = await apiFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceId: pasSourceId || undefined,
        ref: pasRef.trim(),
        arabicText: pasArabic.trim() || null,
        banglaText: pasBangla.trim(),
        keywords: pasKeywords.trim() || null,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setPasRef('');
      setPasArabic('');
      setPasBangla('');
      setPasKeywords('');
      setStatusMsg('নতুন প্যাসেজ যুক্ত হয়েছে ✓');
      loadAll();
    } else {
      setStatusMsg(d.error || 'প্যাসেজ যোগ করা যায়নি');
    }
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    const endpoint = isAdmin ? '/api/admin/qa/domains' : '/api/qa/kb/domains';
    const res = await apiFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: newDomain.trim(),
        labelBn: newDomainLabel.trim() || newDomain.trim(),
        madhhab: newDomainMadhhab,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setNewDomain('');
      setNewDomainLabel('');
      setStatusMsg('নিরাপদ ডোমেইন যুক্ত হয়েছে ✓');
      loadAll();
    } else {
      setStatusMsg(d.error || 'ডোমেইন যোগ করা যায়নি');
    }
  };

  const handleAddVerifiedFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faqQuestion.trim() || !faqShortAnswer.trim()) return;
    const res = await apiFetch('/api/admin/qa/verified-answers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questionDisplay: faqQuestion.trim(),
        shortAnswer: faqShortAnswer.trim(),
        madhhab: 'hanafi',
      }),
    });
    if (res.ok) {
      setFaqQuestion('');
      setFaqShortAnswer('');
      setStatusMsg('যাচাইকৃত FAQ যুক্ত হয়েছে ✓');
      loadAll();
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <PageChrome />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="eyebrow">KNOWLEDGE BASE &amp; VERIFICATION</span>
          <h1 className="text-2xl sm:text-3xl font-serif italic tracking-tight text-text mt-1">
            {isAdmin ? 'ইসলামি জ্ঞানভান্ডার ও FAQ প্রশাসন' : 'ইসলামি জ্ঞানভান্ডার ও দলিল কেন্দ্র'}
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            উন্মুক্ত-লাইসেন্স সূত্র, ডকুমেন্ট ইনডেক্সিং, নির্ভরযোগ্য ওয়েব ডোমেইন, ভুল রিপোর্ট ও কোটা পর্যবেক্ষণ।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {quota && (
            <Badge variant="outline" className="text-[11px] py-1 px-2.5">
              আজকের বাকি প্রশ্ন: {toBanglaDigits(quota.quickRemaining)}/{toBanglaDigits(quota.quickLimit)} · গবেষণা: {toBanglaDigits(quota.deepRemaining)}/{toBanglaDigits(quota.deepLimit)}
            </Badge>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              await apiFetch(isAdmin ? '/api/admin/qa/cache/clear' : '/api/qa/kb/cache/clear', { method: 'POST' });
              setStatusMsg('প্রশ্নোত্তর ক্যাশ পরিষ্কার করা হয়েছে ✓');
            }}
            className="text-xs gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            ক্যাশ রিসেট
          </Button>
          <Button type="button" size="sm" asChild className="text-xs gap-1.5">
            <Link to="/islamic-qa">
              প্রশ্নোত্তর পাতায় যান <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-2xl bg-good-soft border border-good-line text-xs text-good-text flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="underline text-[11px]">
            বন্ধ করুন
          </button>
        </div>
      )}

      {/* Metrics Cards */}
      {metrics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="p-3.5 rounded-2xl glass">
            <div className="text-[11px] text-muted">মোট সূত্র</div>
            <div className="text-2xl font-serif italic text-text mt-1">{toBanglaDigits(metrics.totalSources)}</div>
          </div>
          <div className="p-3.5 rounded-2xl glass">
            <div className="text-[11px] text-muted">মোট প্যাসেজ</div>
            <div className="text-2xl font-serif italic text-accent mt-1">{toBanglaDigits(metrics.totalPassages)}</div>
          </div>
          <div className="p-3.5 rounded-2xl glass">
            <div className="text-[11px] text-muted">যাচাইকৃত FAQ</div>
            <div className="text-2xl font-serif italic text-good mt-1">{toBanglaDigits(metrics.verifiedFaqCount)}</div>
          </div>
          <div className="p-3.5 rounded-2xl glass">
            <div className="text-[11px] text-muted">মোট প্রশ্ন</div>
            <div className="text-2xl font-serif italic text-text mt-1">{toBanglaDigits(metrics.totalQuestions)}</div>
          </div>
          <div className="p-3.5 rounded-2xl glass">
            <div className="text-[11px] text-muted">গড় সময়</div>
            <div className="text-2xl font-serif italic text-text mt-1">
              {toBanglaDigits((metrics.avgLatencyMs / 1000).toFixed(1))}সে
            </div>
          </div>
          <div className="p-3.5 rounded-2xl glass">
            <div className="text-[11px] text-muted">মাসিক ওয়েব সার্চ</div>
            <div className="text-xl font-serif italic text-accent-strong mt-1">
              {toBanglaDigits(metrics.monthlySearchCount)}/{toBanglaDigits(metrics.monthlySearchLimit)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl glass">
            <div className="text-[11px] text-muted">রিপোর্ট / আলেম কিউ</div>
            <div className="text-xl font-serif italic text-soon mt-1">
              {toBanglaDigits(metrics.unresolvedWrongReports)} / {toBanglaDigits(metrics.openScholarQuestions)}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'sources', label: 'সূত্র ও ডকুমেন্ট আপলোড', icon: FileUp },
          { key: 'passages', label: 'প্যাসেজ ভান্ডার', icon: Database },
          { key: 'domains', label: 'নির্ভরযোগ্য ডোমেইন', icon: Globe },
          { key: 'feedback', label: 'ভুল রিপোর্ট কিউ (👎)', icon: AlertOctagon },
          { key: 'faq', label: 'যাচাইকৃত FAQ', icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <Button
              key={t.key}
              type="button"
              size="sm"
              variant={tab === t.key ? 'default' : 'outline'}
              onClick={() => setTab(t.key as any)}
              className="gap-1.5 text-xs"
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </Button>
          );
        })}
      </div>

      {/* TAB 1: SOURCES & UPLOAD */}
      {tab === 'sources' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FileUp className="w-4 h-4 text-accent" />
                ডকুমেন্ট আপলোড (PDF / TXT / MD / পাঠ্য)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUploadDocument} className="space-y-3 text-xs">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="নথির শিরোনাম (যেমন: কোটবাড়ি দাওয়াহ ফিকহ নোট)"
                  className="w-full rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={docLicense}
                    onChange={(e) => setDocLicense(e.target.value)}
                    placeholder="লাইসেন্স"
                    className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                  />
                  <select
                    value={docTopic}
                    onChange={(e) => setDocTopic(e.target.value)}
                    className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                  >
                    <option value="salah">সালাত</option>
                    <option value="wudu">ওযু</option>
                    <option value="fasting">রোজা</option>
                    <option value="zakat">যাকাত</option>
                    <option value="dawah">দাওয়াহ</option>
                    <option value="fiqh">সাধারণ ফিকহ</option>
                  </select>
                </div>
                <input
                  type="file"
                  accept=".txt,.md,.csv,.pdf"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-line-2 file:bg-surface-2 file:text-text"
                />
                <textarea
                  rows={4}
                  value={docText}
                  onChange={(e) => setDocText(e.target.value)}
                  placeholder="অথবা সরাসরি এখানে অনুচ্ছেদভিত্তিক পাঠ্য পেস্ট করুন (স্বয়ংক্রিয়ভাবে খণ্ডে বিভক্ত হবে)..."
                  className="w-full rounded-xl bg-surface-1 border border-line-2 p-3 text-text"
                />
                <Button type="submit" disabled={uploadingDoc} className="w-full gap-1.5">
                  {uploadingDoc ? 'প্রক্রিয়াকরণ চলছে...' : 'আপলোড ও ইনডেক্স করুন'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Plus className="w-4 h-4 text-accent" />
                নতুন উৎস (Source) নিবন্ধন ও তালিকা
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddSource} className="space-y-2 text-xs pb-3 border-b border-line-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={srcTitle}
                    onChange={(e) => setSrcTitle(e.target.value)}
                    placeholder="উৎসের নাম (English/Arabic)"
                    className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                    required
                  />
                  <input
                    type="text"
                    value={srcTitleBn}
                    onChange={(e) => setSrcTitleBn(e.target.value)}
                    placeholder="বাংলা শিরোনাম"
                    className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={srcType}
                    onChange={(e) => setSrcType(e.target.value as any)}
                    className="rounded-xl bg-surface-1 border border-line-2 px-2 py-2 text-text"
                  >
                    <option value="fiqh">ফিকহ</option>
                    <option value="hadith">হাদিস</option>
                    <option value="tafsir">তাফসির</option>
                    <option value="dawah">দাওয়াহ</option>
                    <option value="fatwa">ফতোয়া</option>
                    <option value="custom_doc">নথি</option>
                  </select>
                  <select
                    value={srcMadhhab}
                    onChange={(e) => setSrcMadhhab(e.target.value)}
                    className="rounded-xl bg-surface-1 border border-line-2 px-2 py-2 text-text"
                  >
                    <option value="hanafi">হানাফি</option>
                    <option value="all">সর্বজনীন</option>
                    <option value="shafii">শাফেয়ি</option>
                    <option value="maliki">মালেকি</option>
                    <option value="hanbali">হাম্বলি</option>
                  </select>
                  <input
                    type="text"
                    value={srcLicense}
                    onChange={(e) => setSrcLicense(e.target.value)}
                    placeholder="লাইসেন্স"
                    className="rounded-xl bg-surface-1 border border-line-2 px-2 py-2 text-text"
                    required
                  />
                </div>
                <Button type="submit" size="sm" className="gap-1">
                  <Plus className="w-3.5 h-3.5" />
                  সূত্র যোগ করুন
                </Button>
              </form>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1 text-xs">
                {sources.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl glass-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-text truncate">{s.titleBn || s.title}</div>
                      <div className="text-[10px] text-muted truncate">
                        {s.type} · Tier {toBanglaDigits(s.trustTier)} · {toBanglaDigits(s.passageCount || 0)}টি প্যাসেজ · {s.license}
                      </div>
                    </div>
                    {(isAdmin || s.isMine) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={s.isActive ? 'outline' : 'ghost'}
                        className="h-7 text-[10px] shrink-0"
                        onClick={async () => {
                          await apiFetch(
                            isAdmin ? `/api/admin/qa/sources/${s.id}` : `/api/qa/kb/sources/${s.id}`,
                            {
                              method: 'PUT',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ isActive: !s.isActive }),
                            }
                          );
                          loadAll();
                        }}
                      >
                        {s.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                      </Button>
                    ) : (
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        {s.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: PASSAGES */}
      {tab === 'passages' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">নতুন যাচাইকৃত প্যাসেজ / দলিল যোগ করুন</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddPassage} className="space-y-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={pasSourceId}
                    onChange={(e) => setPasSourceId(e.target.value)}
                    className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                  >
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.titleBn || s.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={pasRef}
                    onChange={(e) => setPasRef(e.target.value)}
                    placeholder="রেফারেন্স (যেমন: সহিহ বুখারী ১)"
                    className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                    required
                  />
                </div>
                <input
                  type="text"
                  dir="rtl"
                  value={pasArabic}
                  onChange={(e) => setPasArabic(e.target.value)}
                  placeholder="আরবি মূল পাঠ (ঐচ্ছিক)"
                  className="w-full rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text text-right font-serif"
                />
                <textarea
                  rows={3}
                  value={pasBangla}
                  onChange={(e) => setPasBangla(e.target.value)}
                  placeholder="বাংলা অনুবাদ ও সারমর্ম..."
                  className="w-full rounded-xl bg-surface-1 border border-line-2 p-3 text-text"
                  required
                />
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={pasKeywords}
                    onChange={(e) => setPasKeywords(e.target.value)}
                    placeholder="খোঁজার কীওয়ার্ড (কমা বা স্পেস)"
                    className="flex-1 rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                  />
                  <Button type="submit" size="sm">সংরক্ষণ করুন</Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">প্যাসেজ তালিকা ({toBanglaDigits(passages.length)})</CardTitle>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={pasSearch}
                    onChange={(e) => setPasSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadAll()}
                    placeholder="খুঁজুন..."
                    className="rounded-xl bg-surface-1 border border-line-2 px-3 py-1.5 text-xs text-text"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={loadAll}>
                    খুঁজুন
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 max-h-96 overflow-y-auto">
              {passages.map((p) => (
                <div key={p.id} className="p-3 rounded-xl glass-2 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-accent-strong">{p.ref}</div>
                    <p className="text-text/90 line-clamp-2">{p.banglaText}</p>
                  </div>
                  {(isAdmin || p.isMine) && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-muted hover:text-bad shrink-0"
                      onClick={async () => {
                        await apiFetch(
                          isAdmin ? `/api/admin/qa/passages/${p.id}` : `/api/qa/kb/passages/${p.id}`,
                          { method: 'DELETE' }
                        );
                        loadAll();
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: TRUSTED DOMAINS */}
      {tab === 'domains' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">নিরাপদ ইসলামি ওয়েব ডোমেইন হোয়াইটলিস্ট</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddDomain} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <input
                type="text"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="ডোমেইন (যেমন: alkawsar.com)"
                className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                required
              />
              <input
                type="text"
                value={newDomainLabel}
                onChange={(e) => setNewDomainLabel(e.target.value)}
                placeholder="বাংলা নাম"
                className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
              />
              <select
                value={newDomainMadhhab}
                onChange={(e) => setNewDomainMadhhab(e.target.value)}
                className="rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
              >
                <option value="all">সব মত</option>
                <option value="hanafi">হানাফি</option>
              </select>
              <Button type="submit" size="sm" className="gap-1">
                <Plus className="w-3.5 h-3.5" />
                ডোমেইন যোগ করুন
              </Button>
            </form>

            <div className="space-y-2 text-xs">
              {domains.map((d) => (
                <div key={d.id} className="p-3 rounded-xl glass-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-text">
                      {d.domain} <span className="text-muted font-normal">— {d.labelBn}</span>
                    </div>
                    {d.notes && <div className="text-[11px] text-muted">{d.notes}</div>}
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={d.isActive ? 'outline' : 'ghost'}
                        className="h-7 text-[11px]"
                        onClick={async () => {
                          await apiFetch(`/api/admin/qa/domains/${d.id}`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ isActive: !d.isActive }),
                          });
                          loadAll();
                        }}
                      >
                        {d.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted hover:text-bad"
                        onClick={async () => {
                          await apiFetch(`/api/admin/qa/domains/${d.id}`, { method: 'DELETE' });
                          loadAll();
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 4: WRONG FEEDBACK QUEUE */}
      {tab === 'feedback' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {isAdmin ? 'ভুল বা অসম্পূর্ণ উত্তরের রিপোর্ট কিউ (👎)' : 'আমার ভুল বা অসম্পূর্ণ উত্তরের রিপোর্টসমূহ (👎)'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {feedbackQueue.length === 0 ? (
              <div className="text-muted py-4">কোনো ভুল রিপোর্ট নেই।</div>
            ) : (
              feedbackQueue.map((fb) => (
                <div key={fb.id} className="p-3.5 rounded-2xl glass-2 border border-line-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-text">প্রশ্ন: {fb.question}</div>
                    <Badge variant={fb.resolved ? 'success' : 'warning'}>
                      {fb.resolved ? 'সমাধান হয়েছে ✓' : 'অমীমাংসিত'}
                    </Badge>
                  </div>
                  {fb.reason && <div className="text-bad-text">কারণ: {fb.reason}</div>}
                  <div className="text-muted line-clamp-2">উত্তর: {fb.shortAnswer}</div>
                  {isAdmin && !fb.resolved && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] gap-1"
                      onClick={async () => {
                        await apiFetch(`/api/admin/qa/feedback-queue/${fb.id}/resolve`, {
                          method: 'POST',
                        });
                        loadAll();
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-good" />
                      সমাধান হয়েছে চিহ্নিত করুন
                    </Button>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 5: VERIFIED FAQ */}
      {tab === 'faq' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">যাচাইকৃত FAQ ব্যবস্থাপনা</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {canAnswerScholar && (
              <form onSubmit={handleAddVerifiedFaq} className="space-y-2 pb-3 border-b border-line-1">
                <input
                  type="text"
                  value={faqQuestion}
                  onChange={(e) => setFaqQuestion(e.target.value)}
                  placeholder="সাধারণ প্রশ্ন..."
                  className="w-full rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-text"
                  required
                />
                <textarea
                  rows={3}
                  value={faqShortAnswer}
                  onChange={(e) => setFaqShortAnswer(e.target.value)}
                  placeholder="আলেমের চূড়ান্ত যাচাইকৃত উত্তর..."
                  className="w-full rounded-xl bg-surface-1 border border-line-2 p-3 text-text"
                  required
                />
                <Button type="submit" size="sm">FAQ যোগ করুন</Button>
              </form>
            )}

            <div className="space-y-2">
              {verifiedFaqs.map((v) => (
                <div key={v.id} className="p-3 rounded-xl glass-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-text">{v.questionDisplay}</div>
                    <div className="text-muted mt-0.5">{v.shortAnswer}</div>
                  </div>
                  {isAdmin && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-muted hover:text-bad shrink-0"
                      onClick={async () => {
                        await apiFetch(`/api/admin/qa/verified-answers/${v.id}`, { method: 'DELETE' });
                        loadAll();
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
