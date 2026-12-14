import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import {
  Users, UserCheck, AlertTriangle, CheckCircle2, XCircle,
  ArrowRightLeft, Lock, Eye, Search, Loader2, Shield, Sparkles,
  ExternalLink, GitMerge
} from 'lucide-react';
import {
  Button,
  Card,
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './ui';
import { apiFetch } from '../lib/api';
import { formatDhakaShortDateBn, toBanglaDigits } from '../lib/dhakaTime';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../lib/utils';
import type { AdminCircleSupervisorRow, PersonDuplicateFlag } from '../types';

interface AdminCirclesResponse {
  summary: {
    totalSupervisors: number;
    totalAccounts: number;
    totalSupervisedPeople: number;
    newAdded7Days: number;
    pendingApprovalsCount: number;
    openDuplicatesCount: number;
    unassignedRemovedCount: number;
  };
  supervisors: AdminCircleSupervisorRow[];
  unassignedRemoved: Array<{
    id: string;
    name: string;
    area?: string | null;
    phone?: string | null;
    removedAt?: string | null;
    removedReason?: string | null;
    addedByName: string;
  }>;
  pendingApprovals: Array<{
    id: string;
    name: string;
    phone?: string | null;
    area?: string | null;
    relationshipLabel?: string | null;
    addedByAccountId?: string | null;
    addedByName: string;
    createdAt: string;
  }>;
  openDuplicates: PersonDuplicateFlag[];
}

interface SupervisorProfileDetail {
  supervisor: {
    accountId: string;
    username: string;
    name: string;
    role: string;
    phone?: string | null;
    contactId?: string | null;
    canAddPeople: boolean;
    maxPeopleLimit: number;
  };
  ownProgress: {
    hasLinkedContact: boolean;
    monitoringEnabled: boolean;
    todayDoneCount: number | null;
    todayTotalCount: number | null;
    streak: number | null;
    series30: Array<{ date: string; pct: number }>;
  };
  circleSummary: {
    totalSupervised: number;
    activeThisWeek: number;
    needsFollowupCount: number;
    recordedTodayCount: number;
    avgCompletionPct: number;
    weeklyTrend: Array<{ date: string; pct: number }>;
  };
  supervisedPeople: Array<{
    id: string;
    name: string;
    phone?: string | null;
    area?: string | null;
    relationshipLabel?: string | null;
    reviewStatus?: string | null;
    todayDone: number;
    todayTotal: number;
    latestPct: number;
    weeklyAvgPct: number;
    lastRecordDate?: string | null;
    urgency: string;
  }>;
}

export default function AdminCirclesTab({
  initialSupervisorId,
  onMutated,
}: {
  initialSupervisorId?: string | null;
  onMutated?: () => void;
}) {
  const { user, isAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AdminCirclesResponse | null>(null);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Supervisor Drawer State
  const [selectedSupId, setSelectedSupId] = useState<string | null>(initialSupervisorId || null);
  const [supDetail, setSupDetail] = useState<SupervisorProfileDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Supervisor Permission / Limit Form inside Drawer
  const [permAddPeople, setPermAddPeople] = useState(true);
  const [permMaxLimit, setPermMaxLimit] = useState<number>(50);
  const [savingPerms, setSavingPerms] = useState(false);

  // Transfer Dialog State (for whole circle, single contact, or unassigned soft-removed contact)
  const [transferModal, setTransferModal] = useState<{
    fromAccountId: string;
    contactId?: string;
    title: string;
  } | null>(null);
  const [transferToId, setTransferToId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferring, setTransferring] = useState(false);

  const fetchCircles = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch('/api/admin/circles');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'তত্ত্বাবধায়ক তথ্য লোড করা যায়নি।');
      }
      setData(await res.json());
    } catch (err: any) {
      setError(err.message || 'তথ্য লোড করতে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSupervisorDetail = useCallback(async (accountId: string) => {
    try {
      setLoadingDetail(true);
      setSupDetail(null);
      const res = await apiFetch(`/api/admin/circles/${accountId}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'প্রোফাইল লোড হয়নি।');
      }
      const d: SupervisorProfileDetail = await res.json();
      setSupDetail(d);
      setPermAddPeople(d.supervisor.canAddPeople);
      setPermMaxLimit(d.supervisor.maxPeopleLimit || 50);
    } catch (err: any) {
      setError(err.message || 'তত্ত্বাবধায়ক প্রোফাইল লোড করা যায়নি।');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    fetchCircles();
  }, [fetchCircles]);

  useEffect(() => {
    if (initialSupervisorId) {
      setSelectedSupId(initialSupervisorId);
    }
  }, [initialSupervisorId]);

  useEffect(() => {
    if (selectedSupId) {
      loadSupervisorDetail(selectedSupId);
    } else {
      setSupDetail(null);
    }
  }, [selectedSupId, loadSupervisorDetail]);

  const handleReviewPerson = async (contactId: string, decision: 'approve' | 'reject') => {
    try {
      setBusyId(contactId);
      const res = await apiFetch(`/api/admin/people/${contactId}/${decision}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        await fetchCircles();
        onMutated?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveDuplicate = async (
    flagId: string,
    resolution: 'merged' | 'co_supervised' | 'dismissed'
  ) => {
    try {
      setBusyId(flagId);
      const res = await apiFetch(`/api/admin/duplicates/${flagId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolution }),
      });
      if (res.ok) {
        await fetchCircles();
        onMutated?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSupervisorPerms = async () => {
    if (!supDetail || !isAdmin) return;
    try {
      setSavingPerms(true);
      const accRes = await apiFetch(`/api/admin/accounts/${supDetail.supervisor.accountId}`);
      const allAccs = accRes.ok ? await accRes.json() : null;
      const existingPerms = allAccs?.permissions || {};
      const res = await apiFetch(`/api/admin/accounts/${supDetail.supervisor.accountId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          permissions: {
            ...existingPerms,
            addPeople: permAddPeople,
            maxPeopleLimit: Math.max(1, Math.min(200, Number(permMaxLimit) || 50)),
          },
        }),
      });
      if (res.ok) {
        await Promise.all([fetchCircles(), loadSupervisorDetail(supDetail.supervisor.accountId)]);
      }
    } finally {
      setSavingPerms(false);
    }
  };

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModal || !transferToId) return;
    try {
      setTransferring(true);
      const res = await apiFetch(`/api/admin/circles/${transferModal.fromAccountId}/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toAccountId: transferToId,
          contactId: transferModal.contactId,
          reason: transferReason.trim() || undefined,
        }),
      });
      if (res.ok) {
        setTransferModal(null);
        setTransferToId('');
        setTransferReason('');
        await fetchCircles();
        if (selectedSupId) await loadSupervisorDetail(selectedSupId);
        onMutated?.();
      }
    } finally {
      setTransferring(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex justify-center">
        <div className="glass px-5 py-3 rounded-2xl flex items-center gap-2.5 text-xs text-muted">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span>তত্ত্বাবধায়ক নেটওয়ার্ক লোড হচ্ছে...</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6 text-center space-y-3">
        <p className="text-sm text-bad-text">{error || 'তথ্য পাওয়া যায়নি।'}</p>
        <Button type="button" variant="outline" size="sm" onClick={fetchCircles}>
          পুনরায় চেষ্টা করুন
        </Button>
      </Card>
    );
  }

  const filteredSupervisors = data.supervisors.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.username.toLowerCase().includes(q) ||
      (s.phone || '').includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Network KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="p-3.5">
          <div className="text-[11px] text-muted">সক্রিয় তত্ত্বাবধায়ক</div>
          <div className="text-xl font-bold text-text mt-1 tabular-nums">
            {toBanglaDigits(data.summary.totalSupervisors)}
            <span className="text-xs font-normal text-faint"> / {toBanglaDigits(data.summary.totalAccounts)}</span>
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-muted">নেটওয়ার্কভুক্ত সদস্য</div>
          <div className="text-xl font-bold text-accent-strong mt-1 tabular-nums">
            {toBanglaDigits(data.summary.totalSupervisedPeople)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-muted">৭ দিনে নতুন যুক্ত</div>
          <div className="text-xl font-bold text-good-text mt-1 tabular-nums">
            {toBanglaDigits(data.summary.newAdded7Days)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-muted">অপেক্ষমাণ অনুমোদন</div>
          <div className="text-xl font-bold text-soon mt-1 tabular-nums">
            {toBanglaDigits(data.summary.pendingApprovalsCount)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-muted">সম্ভাব্য ডুপ্লিকেট</div>
          <div className="text-xl font-bold text-bad-text mt-1 tabular-nums">
            {toBanglaDigits(data.summary.openDuplicatesCount)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-muted">তত্ত্বাবধায়কহীন</div>
          <div className="text-xl font-bold text-text mt-1 tabular-nums">
            {toBanglaDigits(data.summary.unassignedRemovedCount)}
          </div>
        </Card>
      </div>

      {/* Pending Approvals Queue */}
      {isAdmin && data.pendingApprovals.length > 0 && (
        <Card className="p-4 border border-soon/35 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-soon flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              <span>নতুন সদস্য অনুমোদনের অপেক্ষায় ({toBanglaDigits(data.pendingApprovals.length)})</span>
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {data.pendingApprovals.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-surface-1 border border-line-1 p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <Link
                    to={`/contacts/${p.id}`}
                    className="text-sm font-semibold text-text hover:text-accent-strong truncate block"
                  >
                    {p.name}
                  </Link>
                  <div className="text-[11px] text-muted">
                    যোগ করেছেন: {p.addedByName} {p.area ? `· ${p.area}` : ''} {p.phone ? `· ${p.phone}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === p.id}
                    onClick={() => handleReviewPerson(p.id, 'approve')}
                    className="h-8 px-2.5 text-xs gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    অনুমোদন
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busyId === p.id}
                    onClick={() => handleReviewPerson(p.id, 'reject')}
                    className="h-8 px-2.5 text-xs gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    বাতিল
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Open Duplicate Flags Resolver */}
      {isAdmin && data.openDuplicates.length > 0 && (
        <Card className="p-4 border border-bad-line space-y-3">
          <h3 className="text-sm font-semibold text-bad-text flex items-center gap-2">
            <GitMerge className="w-4 h-4" />
            <span>সম্ভাব্য ডুপ্লিকেট সতর্কতা ({toBanglaDigits(data.openDuplicates.length)})</span>
          </h3>
          <div className="space-y-2.5">
            {data.openDuplicates.map((flag) => (
              <div
                key={flag.id}
                className="rounded-xl bg-surface-1 border border-line-1 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 text-xs">
                  <div className="text-text font-medium">
                    নতুন: <span className="text-accent-strong">{flag.newContact?.name || 'অজানা'}</span>{' '}
                    ({flag.newContact?.phone || 'ফোন নেই'}) — অনুরোধকারী: {flag.requestedByName}
                  </div>
                  <div className="text-muted">
                    বিদ্যমান: <span className="text-text font-medium">{flag.existingContact?.name || 'অজানা'}</span>{' '}
                    ({flag.existingContact?.phone || 'ফোন নেই'}) — বর্তমান তত্ত্বাবধায়ক:{' '}
                    {flag.existingContact?.supervisorName || 'অ্যাডমিন'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === flag.id}
                    onClick={() => handleResolveDuplicate(flag.id, 'merged')}
                    className="h-8 text-xs"
                  >
                    একত্রিত করুন
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === flag.id}
                    onClick={() => handleResolveDuplicate(flag.id, 'co_supervised')}
                    className="h-8 text-xs"
                  >
                    যৌথ তত্ত্বাবধান
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === flag.id}
                    onClick={() => handleResolveDuplicate(flag.id, 'dismissed')}
                    className="h-8 text-xs"
                  >
                    আলাদা ব্যক্তি
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Unassigned Soft-Removed People */}
      {isAdmin && data.unassignedRemoved.length > 0 && (
        <Card className="p-4 border border-line-2 space-y-3">
          <h3 className="text-sm font-semibold text-text flex items-center gap-2">
            <Users className="w-4 h-4 text-soon" />
            <span>তত্ত্বাবধায়কহীন সদস্য — পুনঃঅ্যাসাইন প্রয়োজন ({toBanglaDigits(data.unassignedRemoved.length)})</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {data.unassignedRemoved.map((u) => (
              <div
                key={u.id}
                className="rounded-xl bg-surface-1 border border-line-1 p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <Link
                    to={`/contacts/${u.id}`}
                    className="text-sm font-semibold text-text hover:text-accent-strong truncate block"
                  >
                    {u.name}
                  </Link>
                  <div className="text-[11px] text-muted truncate">
                    {u.removedReason || 'পূর্বের তত্ত্বাবধায়ক সরিয়েছেন'}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTransferToId('');
                    setTransferReason('');
                    setTransferModal({
                      fromAccountId: user?.id || data.supervisors[0]?.accountId || '',
                      contactId: u.id,
                      title: `${u.name}-কে নতুন তত্ত্বাবধায়কের অধীনে দিন`,
                    });
                  }}
                  className="h-8 text-xs gap-1 shrink-0"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  অ্যাসাইন করুন
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Neutral Supervisors Table */}
      <Card data-tour="admin-circles-table" className="overflow-hidden">
        <div className="p-4 border-b border-line-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-text flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-accent" />
              <span>তত্ত্বাবধায়ক ও নেটওয়ার্ক তালিকা</span>
            </h3>
            <p className="text-[11px] text-muted mt-0.5">
              যেকোনো তত্ত্বাবধায়কের নামে ক্লিক করে তাঁর নিজের আমল (সম্মতি সাপেক্ষে) এবং তত্ত্বাবধানের অগ্রগতি দেখুন
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="তত্ত্বাবধায়ক খুঁজুন..."
              className="forest-input w-full pl-9 pr-3 py-2 rounded-xl text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
            <thead className="bg-surface-1 border-b border-line-1 text-muted uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-4 py-3 font-medium">তত্ত্বাবধায়ক</th>
                <th className="px-4 py-3 font-medium text-center">ভূমিকা</th>
                <th className="px-4 py-3 font-medium text-center">তত্ত্বাবধানে</th>
                <th className="px-4 py-3 font-medium text-center">সপ্তাহে সক্রিয়</th>
                <th className="px-4 py-3 font-medium text-center">গড় আমল</th>
                <th className="px-4 py-3 font-medium text-center">ফলোআপ বাকি</th>
                <th className="px-4 py-3 font-medium text-right">বিস্তারিত</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-1">
              {filteredSupervisors.map((sup) => (
                <tr
                  key={sup.accountId}
                  onClick={() => setSelectedSupId(sup.accountId)}
                  className="hover:bg-surface-1 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-3.5">
                    <div className="font-semibold text-text">{sup.name}</div>
                    <div className="text-[11px] text-muted">@{sup.username}</div>
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    <Badge variant={sup.role === 'responsible' ? 'warning' : 'secondary'}>
                      {sup.role === 'responsible' ? 'দায়িত্বশীল' : 'সদস্য'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-center font-semibold tabular-nums text-text">
                    {toBanglaDigits(sup.supervisedCount)} জন
                  </td>
                  <td className="px-4 py-3.5 text-center tabular-nums text-good-text">
                    {toBanglaDigits(sup.activeThisWeekCount)} জন
                  </td>
                  <td className="px-4 py-3.5 text-center tabular-nums text-accent-strong font-medium">
                    {toBanglaDigits(sup.avgCompletionPct)}%
                  </td>
                  <td className="px-4 py-3.5 text-center tabular-nums">
                    {sup.needsFollowupCount > 0 ? (
                      <Badge variant="warning">{toBanglaDigits(sup.needsFollowupCount)} জন</Badge>
                    ) : (
                      <span className="text-muted">০</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSupId(sup.accountId);
                      }}
                      className="h-8 text-xs"
                    >
                      প্রোফাইল দেখুন
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Supervisor Profile Drawer / Modal */}
      <Dialog open={Boolean(selectedSupId)} onOpenChange={(open) => !open && setSelectedSupId(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg text-text flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-accent" />
              <span>
                তত্ত্বাবধায়ক প্রোফাইল: {supDetail?.supervisor.name || 'লোড হচ্ছে...'}
              </span>
            </DialogTitle>
          </DialogHeader>

          {loadingDetail || !supDetail ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-accent" />
            </div>
          ) : (
            <div className="space-y-5">
              {/* Section (a): Own Amal Progress STRICTLY gated by monitoring consent */}
              <div className="rounded-2xl glass-2 p-4 border border-line-2 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-accent-strong flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-accent" />
                    <span>(ক) তত্ত্বাবধায়কের নিজের আমল অগ্রগতি</span>
                  </h4>
                  {supDetail.supervisor.contactId && (
                    <Link
                      to={`/contacts/${supDetail.supervisor.contactId}`}
                      className="text-[11px] text-accent hover:underline flex items-center gap-1"
                    >
                      মূল প্রোফাইল <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                {!supDetail.ownProgress.hasLinkedContact ? (
                  <p className="text-xs text-muted">এই অ্যাকাউন্টের সাথে কোনো কন্টাক্ট প্রোফাইল যুক্ত নেই।</p>
                ) : !supDetail.ownProgress.monitoringEnabled ? (
                  <div className="rounded-xl bg-surface-1 border border-line-1 px-3.5 py-3 text-xs text-muted flex items-center gap-2">
                    <Lock className="w-4 h-4 text-soon shrink-0" />
                    <span>মনিটরিং বন্ধ আছে — সদস্যের নিজস্ব আমল সম্মতি ছাড়া দেখা যাবে না।</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2.5 text-xs">
                      <div className="rounded-xl bg-surface-1 p-2.5 border border-line-1">
                        <div className="text-[10px] text-muted">আজকের আমল</div>
                        <div className="text-base font-bold text-text mt-0.5 tabular-nums">
                          {toBanglaDigits(supDetail.ownProgress.todayDoneCount ?? 0)} /{' '}
                          {toBanglaDigits(supDetail.ownProgress.todayTotalCount ?? 0)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-surface-1 p-2.5 border border-line-1">
                        <div className="text-[10px] text-muted">ধারাবাহিকতা</div>
                        <div className="text-base font-bold text-accent-strong mt-0.5 tabular-nums">
                          {toBanglaDigits(supDetail.ownProgress.streak ?? 0)} দিন
                        </div>
                      </div>
                      <div className="rounded-xl bg-surface-1 p-2.5 border border-line-1">
                        <div className="text-[10px] text-muted">সম্মতি অবস্থা</div>
                        <div className="text-xs font-semibold text-good-text mt-1 flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" /> মনিটরিং চালু
                        </div>
                      </div>
                    </div>

                    {supDetail.ownProgress.series30.length > 0 && (
                      <div className="flex items-end gap-1 h-14 pt-1">
                        {supDetail.ownProgress.series30.slice(-14).map((pt) => (
                          <div
                            key={pt.date}
                            title={`${pt.date}: ${pt.pct}%`}
                            className="flex-1 rounded-t bg-accent/70 min-h-[4px]"
                            style={{ height: `${Math.max(10, pt.pct)}%` }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Section (b): Supervised People */}
              <div className="rounded-2xl glass-2 p-4 border border-line-2 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-text flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-accent" />
                    <span>
                      (খ) তত্ত্বাবধানে থাকা {toBanglaDigits(supDetail.circleSummary.totalSupervised)} জন সদস্য
                    </span>
                  </h4>
                  {isAdmin && supDetail.circleSummary.totalSupervised > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setTransferToId('');
                        setTransferReason('');
                        setTransferModal({
                          fromAccountId: supDetail.supervisor.accountId,
                          title: `${supDetail.supervisor.name}-এর সকল সদস্য অন্যের অধীনে স্থানান্তর`,
                        });
                      }}
                      className="h-8 text-xs gap-1"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      পুরো তালিকা স্থানান্তর
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded-xl bg-surface-1 p-2.5 border border-line-1">
                    <div className="text-[10px] text-muted">সপ্তাহে সক্রিয়</div>
                    <div className="font-bold text-text tabular-nums">
                      {toBanglaDigits(supDetail.circleSummary.activeThisWeek)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-1 p-2.5 border border-line-1">
                    <div className="text-[10px] text-muted">আজ রেকর্ড</div>
                    <div className="font-bold text-good-text tabular-nums">
                      {toBanglaDigits(supDetail.circleSummary.recordedTodayCount)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-1 p-2.5 border border-line-1">
                    <div className="text-[10px] text-muted">গড় পূর্ণতা</div>
                    <div className="font-bold text-accent-strong tabular-nums">
                      {toBanglaDigits(supDetail.circleSummary.avgCompletionPct)}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-1 p-2.5 border border-line-1">
                    <div className="text-[10px] text-muted">খোঁজ প্রয়োজন</div>
                    <div className="font-bold text-soon tabular-nums">
                      {toBanglaDigits(supDetail.circleSummary.needsFollowupCount)}
                    </div>
                  </div>
                </div>

                {supDetail.supervisedPeople.length === 0 ? (
                  <p className="text-xs text-muted">এখনো কাউকে তত্ত্বাবধানে যুক্ত করেননি।</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {supDetail.supervisedPeople.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl bg-surface-1 border border-line-1 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <Link
                            to={`/contacts/${p.id}`}
                            className="font-semibold text-text hover:text-accent-strong"
                          >
                            {p.name}
                          </Link>
                          <div className="text-[11px] text-muted">
                            {p.relationshipLabel ? `${p.relationshipLabel} · ` : ''}
                            {p.area || 'এলাকা অনির্ধারিত'} · শেষ:{' '}
                            {p.lastRecordDate ? formatDhakaShortDateBn(p.lastRecordDate) : 'নেই'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="tabular-nums text-accent-strong font-medium">
                            আজ {toBanglaDigits(p.todayDone)}/{toBanglaDigits(p.todayTotal)} · সপ্তাহ {toBanglaDigits(p.weeklyAvgPct)}%
                          </span>
                          {isAdmin && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setTransferToId('');
                                setTransferReason('');
                                setTransferModal({
                                  fromAccountId: supDetail.supervisor.accountId,
                                  contactId: p.id,
                                  title: `${p.name}-কে অন্য তত্ত্বাবধায়কের অধীনে স্থানান্তর`,
                                });
                              }}
                              className="h-7 px-2 text-[11px]"
                              title="স্থানান্তর করুন"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Admin Permissions & Limit Control */}
              {isAdmin && (
                <div className="rounded-2xl bg-surface-1 border border-line-1 p-4 space-y-3 text-xs">
                  <div className="font-semibold text-text">তত্ত্বাবধায়ক সীমা ও অনুমতি</div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permAddPeople}
                        onChange={(e) => setPermAddPeople(e.target.checked)}
                        className="w-4 h-4 accent-accent"
                      />
                      <span>নতুন সদস্য যোগ করতে পারবেন</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-muted">সর্বোচ্চ সীমা:</span>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={permMaxLimit}
                        onChange={(e) => setPermMaxLimit(Number(e.target.value) || 50)}
                        className="forest-input w-20 px-2.5 py-1.5 rounded-lg text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={savingPerms}
                        onClick={handleSaveSupervisorPerms}
                        className="h-8 text-xs"
                      >
                        {savingPerms ? 'সেভ হচ্ছে...' : 'সংরক্ষণ'}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Transfer / Reassign Dialog */}
      <Dialog open={Boolean(transferModal)} onOpenChange={(open) => !open && setTransferModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-base text-text">
              {transferModal?.title}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleExecuteTransfer} className="space-y-3 text-xs">
            <div>
              <label className="block text-muted mb-1">নতুন তত্ত্বাবধায়ক নির্বাচন করুন *</label>
              <select
                required
                value={transferToId}
                onChange={(e) => setTransferToId(e.target.value)}
                className="forest-input w-full px-3 py-2.5 rounded-xl text-sm"
              >
                <option value="">-- তত্ত্বাবধায়ক বেছে নিন --</option>
                {data.supervisors
                  .filter((s) => s.accountId !== transferModal?.fromAccountId)
                  .map((s) => (
                    <option key={s.accountId} value={s.accountId} className="bg-surface-solid">
                      {s.name} (@{s.username} · {s.role === 'responsible' ? 'দায়িত্বশীল' : 'সদস্য'})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-muted mb-1">কারণ / নোট (ঐচ্ছিক)</label>
              <input
                type="text"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="যেমন: দায়িত্ব পুনর্বণ্টন"
                className="forest-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setTransferModal(null)}>
                বাতিল
              </Button>
              <Button type="submit" disabled={transferring || !transferToId}>
                {transferring ? 'স্থানান্তর হচ্ছে...' : 'স্থানান্তর নিশ্চিত করুন'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
