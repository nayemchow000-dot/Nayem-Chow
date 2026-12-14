import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router';
import {
  ArrowLeft, Phone, MapPin, Pencil, UserMinus, CheckCircle2,
  Calendar, MessageSquarePlus, Sparkles, Loader2, AlertCircle
} from 'lucide-react';
import PageChrome from '../components/PageChrome';
import {
  Button,
  Card,
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui';
import { apiFetch } from '../lib/api';
import { formatDhakaShortDateBn, toBanglaDigits } from '../lib/dhakaTime';
import { cn } from '../lib/utils';
import type { ContactAmalRecord, FollowUp, TrackerItem } from '../types';

interface PersonDetailResponse {
  person: {
    id: string;
    name: string;
    phone?: string | null;
    area?: string | null;
    relationshipLabel?: string | null;
    reviewStatus?: string | null;
    firstContactDate: string;
    careStatus: 'ok' | 'soon' | 'urgent';
    careHint?: string | null;
  };
  trackerItems: TrackerItem[];
  amalRecords: ContactAmalRecord[];
  followUps: FollowUp[];
  gentleSteps: Array<{ title: string; detail: string; actionType: 'amal' | 'followup' }>;
}

interface AmalSummaryResponse {
  range: 'week' | 'month';
  daysRecorded: number;
  avgCompletionPct: number;
  series: Array<{
    date: string;
    doneCount: number;
    totalCount: number;
    pct: number;
    note?: string | null;
    source: string;
  }>;
}

export default function MyCirclePerson() {
  const { contactId } = useParams<{ contactId: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<PersonDetailResponse | null>(null);
  const [range, setRange] = useState<'week' | 'month'>('week');
  const [summary, setSummary] = useState<AmalSummaryResponse | null>(null);

  // Limited Edit Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editRel, setEditRel] = useState('');
  const [editSuggestedCat, setEditSuggestedCat] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Soft Remove Dialog
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeReason, setRemoveReason] = useState('');
  const [removing, setRemoving] = useState(false);

  // Add Followup Modal
  const [fuOpen, setFuOpen] = useState(false);
  const [fuTopic, setFuTopic] = useState('');
  const [fuResponse, setFuResponse] = useState('');
  const [fuNextAction, setFuNextAction] = useState('');
  const [fuNextDate, setFuNextDate] = useState('');
  const [fuSaving, setFuSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    if (!contactId) return;
    try {
      setLoading(true);
      setError(null);
      const [detRes, sumRes] = await Promise.all([
        apiFetch(`/api/my-circle/${contactId}`),
        apiFetch(`/api/my-circle/${contactId}/amal/summary?range=${range}`),
      ]);
      if (!detRes.ok) {
        const err = await detRes.json().catch(() => ({}));
        throw new Error(err.error || 'সদস্যের তথ্য পাওয়া যায়নি।');
      }
      const detData: PersonDetailResponse = await detRes.json();
      setDetail(detData);
      if (sumRes.ok) {
        setSummary(await sumRes.json());
      }
    } catch (err: any) {
      setError(err.message || 'তথ্য লোড করতে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  }, [contactId, range]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const openEditModal = () => {
    if (!detail) return;
    setEditName(detail.person.name);
    setEditPhone(detail.person.phone || '');
    setEditArea(detail.person.area || '');
    setEditRel(detail.person.relationshipLabel || '');
    setEditSuggestedCat('');
    setEditNote('');
    setEditError(null);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactId || !editName.trim()) {
      setEditError('নাম খালি রাখা যাবে না।');
      return;
    }
    try {
      setEditSaving(true);
      setEditError(null);
      const res = await apiFetch(`/api/my-circle/${contactId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          phone: editPhone.trim() || null,
          area: editArea.trim() || null,
          relationshipLabel: editRel.trim() || null,
          suggestedCategory: editSuggestedCat.trim() || undefined,
          note: editNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'সম্পাদনা সংরক্ষণ করা যায়নি।');
      setEditOpen(false);
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      await fetchAll();
    } catch (err: any) {
      setEditError(err.message || 'সম্পাদনা করতে সমস্যা হয়েছে।');
    } finally {
      setEditSaving(false);
    }
  };

  const handleSoftRemove = async () => {
    if (!contactId) return;
    try {
      setRemoving(true);
      const res = await apiFetch(`/api/my-circle/${contactId}/remove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: removeReason.trim() || undefined }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'সরানো যায়নি।');
      }
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      navigate('/my-circle', { replace: true });
    } catch (err: any) {
      setError(err.message || 'সরাতে সমস্যা হয়েছে।');
      setRemoveOpen(false);
    } finally {
      setRemoving(false);
    }
  };

  const handleSaveFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactId || !fuTopic.trim()) return;
    try {
      setFuSaving(true);
      const res = await apiFetch(`/api/my-circle/${contactId}/follow-ups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: fuTopic.trim(),
          response: fuResponse.trim() || undefined,
          nextAction: fuNextAction.trim() || undefined,
          nextActionDate: fuNextDate || undefined,
        }),
      });
      if (res.ok) {
        setFuOpen(false);
        setFuTopic('');
        setFuResponse('');
        setFuNextAction('');
        setFuNextDate('');
        window.dispatchEvent(new CustomEvent('voice-data-mutated'));
        await fetchAll();
      }
    } finally {
      setFuSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <PageChrome />
        <div className="py-16 flex justify-center">
          <div className="glass px-5 py-3 rounded-2xl flex items-center gap-2 text-xs text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            <span>তথ্য লোড হচ্ছে...</span>
          </div>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <PageChrome />
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-bad-text">{error || 'সদস্য পাওয়া যায়নি।'}</p>
          <Button type="button" variant="outline" onClick={() => navigate('/my-circle')}>
            তালিকায় ফিরে যান
          </Button>
        </Card>
      </div>
    );
  }

  const { person, trackerItems, amalRecords, followUps, gentleSteps } = detail;
  const itemLabelMap = new Map(trackerItems.map((it) => [it.key, it.banglaLabel]));

  return (
    <div className="space-y-5">
      <PageChrome extraBreadcrumb={person.name} />

      {/* Header Card */}
      <Card className="p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                to="/my-circle"
                className="min-h-[36px] min-w-[36px] rounded-xl border border-line-2 bg-surface-1 hover:bg-surface-2 flex items-center justify-center text-muted hover:text-text"
                aria-label="তালিকায় ফিরুন"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <h1 className="text-xl sm:text-2xl font-serif font-semibold text-text">
                {person.name}
              </h1>
              {person.reviewStatus === 'pending' && (
                <Badge variant="warning">অনুমোদনের অপেক্ষায়</Badge>
              )}
              <Badge
                variant={
                  person.careStatus === 'urgent'
                    ? 'destructive'
                    : person.careStatus === 'soon'
                    ? 'warning'
                    : 'success'
                }
              >
                {person.careStatus === 'urgent'
                  ? 'খোঁজ নিন'
                  : person.careStatus === 'soon'
                  ? 'শীঘ্রই খেয়াল করুন'
                  : 'ঠিক আছে'}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              {person.relationshipLabel && <span>সম্পর্ক: {person.relationshipLabel}</span>}
              {person.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-accent" />
                  {toBanglaDigits(person.phone)}
                </span>
              )}
              {person.area && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-accent" />
                  {person.area}
                </span>
              )}
              <span>যুক্ত তারিখ: {formatDhakaShortDateBn(person.firstContactDate)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={openEditModal}
              className="min-h-[44px] gap-1.5 text-xs"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>তথ্য সম্পাদনা</span>
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => setRemoveOpen(true)}
              className="min-h-[44px] gap-1.5 text-xs"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span>আমার তত্ত্বাবধান থেকে সরান</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Non-judgmental Next Steps */}
      {gentleSteps.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {gentleSteps.map((step, i) => (
            <Card key={i} className="p-4 border border-accent/25 bg-accent/5 space-y-1.5">
              <div className="text-xs font-semibold text-accent-strong flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                <span>পরবর্তী ধাপ: {step.title}</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">{step.detail}</p>
            </Card>
          ))}
        </div>
      )}

      {/* Trend & Summary */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-text flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-accent" />
              <span>আমল ধারাবাহিকতা</span>
            </h2>
            {summary && (
              <p className="text-xs text-muted mt-0.5 tabular-nums">
                রেকর্ডকৃত দিন: {toBanglaDigits(summary.daysRecorded)} · গড় পূর্ণতা:{' '}
                {toBanglaDigits(summary.avgCompletionPct)}%
              </p>
            )}
          </div>

          <div className="flex gap-1.5">
            {(
              [
                { id: 'week', label: '৭ দিন' },
                { id: 'month', label: '৩০ দিন' },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={cn(
                  'min-h-[38px] px-3 py-1 rounded-xl text-xs font-medium border transition-colors cursor-pointer',
                  range === r.id
                    ? 'bg-accent/18 border-accent/40 text-accent-strong font-semibold'
                    : 'bg-surface-1 border-line-1 text-muted hover:text-text'
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {summary && summary.series.length > 0 ? (
          <div className="space-y-2">
            {summary.series.slice(-10).map((row) => (
              <div key={row.date} className="flex items-center gap-3 text-xs">
                <span className="w-20 shrink-0 text-muted">
                  {formatDhakaShortDateBn(row.date)}
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent transition-all"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
                <span className="w-20 text-right tabular-nums text-text font-medium">
                  {toBanglaDigits(row.doneCount)}/{toBanglaDigits(row.totalCount)} ({toBanglaDigits(row.pct)}%)
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted">এই সময়সীমায় এখনো আমল রেকর্ড যুক্ত হয়নি।</p>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Amal Records */}
        <Card className="p-5 space-y-3">
          <h2 className="text-base font-semibold text-text flex items-center gap-2">
            <Calendar className="w-4 h-4 text-accent" />
            <span>সাম্প্রতিক আমল তালিকা</span>
          </h2>
          {amalRecords.length === 0 ? (
            <p className="text-xs text-muted">এখনো কোনো আমল রেকর্ড নেই।</p>
          ) : (
            <div className="space-y-2.5">
              {amalRecords.slice(0, 10).map((rec) => {
                const doneItems = (rec.items || []).filter((i) => i.done);
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl bg-surface-1 border border-line-1 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-text">
                        {formatDhakaShortDateBn(rec.recordDate)}
                      </span>
                      <Badge variant="outline">
                        {rec.source === 'voice' ? 'ভয়েস নোট' : 'তত্ত্বাবধায়ক রেকর্ড'} ·{' '}
                        {toBanglaDigits(doneItems.length)}টি সম্পন্ন
                      </Badge>
                    </div>
                    {doneItems.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {doneItems.map((it) => (
                          <span
                            key={it.key}
                            className="px-2 py-0.5 rounded-full bg-good-soft border border-good-line text-[11px] text-good-text"
                          >
                            {itemLabelMap.get(it.key) || it.key}
                          </span>
                        ))}
                      </div>
                    )}
                    {rec.note && <p className="text-xs text-muted">{rec.note}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Follow-up Timeline */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-text flex items-center gap-2">
              <MessageSquarePlus className="w-4 h-4 text-accent" />
              <span>ফলোআপ ও যোগাযোগ ইতিহাস</span>
            </h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setFuOpen(true)}
              className="gap-1.5 text-xs"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>যোগ করুন</span>
            </Button>
          </div>
          {followUps.length === 0 ? (
            <p className="text-xs text-muted">এখনো কোনো ফলোআপ নোট নেই।</p>
          ) : (
            <div className="space-y-2.5">
              {followUps.map((f) => (
                <div
                  key={f.id}
                  className="rounded-xl bg-surface-1 border border-line-1 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-text">{f.topic}</span>
                    <span className="text-muted">{formatDhakaShortDateBn(f.date)}</span>
                  </div>
                  {f.response && <p className="text-xs text-muted">{f.response}</p>}
                  {f.nextAction && (
                    <p className="text-[11px] text-accent-strong">
                      পরবর্তী করণীয়: {f.nextAction}
                      {f.nextActionDate ? ` (${formatDhakaShortDateBn(f.nextActionDate)})` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Limited Edit Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg text-text">সদস্যের তথ্য সম্পাদনা</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-3">
            {editError && (
              <div className="rounded-xl bg-bad-soft border border-bad-line px-3 py-2 text-xs text-bad-text">
                {editError}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-muted mb-1">নাম *</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-muted mb-1">ফোন</label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="forest-input w-full px-3 py-2 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">এলাকা</label>
                <input
                  type="text"
                  value={editArea}
                  onChange={(e) => setEditArea(e.target.value)}
                  className="forest-input w-full px-3 py-2 rounded-xl text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">সম্পর্ক</label>
              <input
                type="text"
                value={editRel}
                onChange={(e) => setEditRel(e.target.value)}
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">
                প্রস্তাবিত ক্যাটাগরি/মন্তব্য (অ্যাডমিনের জন্য)
              </label>
              <input
                type="text"
                value={editSuggestedCat}
                onChange={(e) => setEditSuggestedCat(e.target.value)}
                placeholder="যেমন: ছাত্র / প্রাথমিক সাথী"
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">অতিরিক্ত নোট</label>
              <textarea
                rows={2}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                বাতিল
              </Button>
              <Button type="submit" disabled={editSaving}>
                {editSaving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Soft Remove Confirmation Modal (NEVER hard deletes) */}
      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg text-bad-text flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              <span>আমার তত্ত্বাবধান থেকে সরান</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs text-muted">
            <p className="leading-relaxed">
              সদস্যটিকে আপনার তালিকা থেকে সরানো হবে, তবে তাঁর পূর্বের আমল ও যোগাযোগের রেকর্ড ডাটাবেসে সুরক্ষিত থাকবে এবং অ্যাডমিনকে পুনঃঅ্যাসাইনের জন্য জানানো হবে।
            </p>
            <div>
              <label className="block font-medium text-text mb-1">কারণ (ঐচ্ছিক)</label>
              <input
                type="text"
                value={removeReason}
                onChange={(e) => setRemoveReason(e.target.value)}
                placeholder="যেমন: অন্য হল/এলাকায় স্থানান্তর"
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setRemoveOpen(false)}>
                ফিরে যান
              </Button>
              <Button type="button" variant="destructive" disabled={removing} onClick={handleSoftRemove}>
                {removing ? 'সরানো হচ্ছে...' : 'নিশ্চিত করে সরান'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Followup Modal */}
      <Dialog open={fuOpen} onOpenChange={setFuOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg text-text">নতুন ফলোআপ নোট</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveFollowup} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">আলোচনার বিষয় *</label>
              <input
                type="text"
                required
                value={fuTopic}
                onChange={(e) => setFuTopic(e.target.value)}
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">প্রতিক্রিয়া</label>
              <textarea
                rows={2}
                value={fuResponse}
                onChange={(e) => setFuResponse(e.target.value)}
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-muted mb-1">পরবর্তী করণীয়</label>
                <input
                  type="text"
                  value={fuNextAction}
                  onChange={(e) => setFuNextAction(e.target.value)}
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
              <Button type="button" variant="outline" onClick={() => setFuOpen(false)}>
                বাতিল
              </Button>
              <Button type="submit" disabled={fuSaving}>
                {fuSaving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
