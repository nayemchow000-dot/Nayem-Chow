import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, Badge, Button, Input, Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from '../components/ui';
import { Contact, STAGES } from '../types';
import { Search, UserPlus, Trash2, Mic, ChevronLeft, ChevronRight } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useCareRadar } from '../contexts/CareRadarContext';
import VoiceDawahModal from '../components/VoiceDawahModal';
import CareRadarBell from '../components/CareRadarBell';
import PageChrome from '../components/PageChrome';
import AdminCirclesTab from '../components/AdminCirclesTab';
import { toBanglaDigits } from '../lib/dhakaTime';

export default function Contacts() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isAdmin, isCoordinator, hasPermission } = useAuth();
  const { enabled: careEnabled, summaries: careSummaries, refreshRadar } = useCareRadar();
  const canVoiceForContact = (c: Contact) =>
    isAdmin ||
    (isCoordinator && hasPermission('useVoiceUpdate')) ||
    (!!user && (c.id === user.contactId || c.createdByAccountId === user.id));
  const [voiceMember, setVoiceMember] = useState<Contact | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [filterSource, setFilterSource] = useState<string>(() => {
    if (searchParams.get('review') === 'pending') return 'pending_review';
    if (searchParams.get('addedBy') === 'member') return 'member_added';
    if (searchParams.get('duplicate') === 'true') return 'duplicate';
    return 'all';
  });
  
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [savingAdd, setSavingAdd] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newPriority, setNewPriority] = useState('growing');
  const [contactToDelete, setContactToDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeTab = isCoordinator && searchParams.get('tab') === 'supervisors' ? 'supervisors' : 'members';

  const fetchContacts = async () => {
    try {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      for (const k of ['addedBy', 'supervisor', 'review', 'unassigned', 'duplicate']) {
        const val = searchParams.get(k);
        if (val) qs.set(k, val);
      }
      const queryStr = qs.toString();
      const res = await apiFetch(queryStr ? `/api/contacts?${queryStr}` : '/api/contacts');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'API request failed');
      }
      const data = await res.json();
      if (Array.isArray(data)) {
        setContacts(data);
      } else {
        throw new Error('Invalid data format');
      }
    } catch (err: any) {
      console.error("Error loading contacts:", err);
      setError(err?.message || "Unable to load members. Please check your database connection.");
      setContacts([]);
    } finally {
      setLoading(false);
    }
  };


  useEffect(() => {
    fetchContacts();
  }, [searchParams]);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setAddDialogOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const canDeleteContact = (_c: Contact) => {
    return isAdmin;
  };

  const handleAddBrother = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newName.trim()) {
      setAddError('অনুগ্রহ করে ভাইয়ের নাম লিখুন।');
      return;
    }

    try {
      setSavingAdd(true);
      setAddError(null);
      const res = await apiFetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          phone: newPhone.trim(),
          area: newArea.trim(),
          priorityLevel: newPriority,
          firstContactDate: new Date().toISOString().split('T')[0]
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAddError(data.error || 'নতুন ভাই সংরক্ষণ করতে সমস্যা হয়েছে।');
        return;
      }

      setNewName('');
      setNewPhone('');
      setNewArea('');
      setNewPriority('growing');
      setAddDialogOpen(false);
      await fetchContacts();
    } catch (err: any) {
      console.error("Error adding brother:", err);
      setAddError(err?.message || 'সার্ভারে সংরক্ষণ করতে ব্যর্থ হয়েছে।');
    } finally {
      setSavingAdd(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setDeleting(true);
      setActionError(null);
      const res = await apiFetch(`/api/contacts/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || 'মেম্বার ডিলিট করা যায়নি।');
        setContactToDelete(null);
        return;
      }
      setContactToDelete(null);
      await fetchContacts();
    } catch (err: any) {
      setActionError(err?.message || 'ডিলিট করতে সমস্যা হয়েছে।');
      setContactToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const filtered = contacts
    .filter(c => {
      const matchesSearch = c.name.toLowerCase().includes(search.toLowerCase()) || (c.area || '').toLowerCase().includes(search.toLowerCase());
      if (!matchesSearch) return false;
      if (filterSource === 'member_added' && c.addedVia !== 'member') return false;
      if (filterSource === 'pending_review' && c.reviewStatus !== 'pending') return false;
      if (filterSource === 'duplicate' && !(c.duplicateOpenCount && c.duplicateOpenCount > 0)) return false;
      if (filterPriority === 'needs_care') {
        const u = careSummaries[c.id]?.urgency;
        return u === 'urgent' || u === 'soon';
      }
      return filterPriority === 'all' || c.priorityLevel === filterPriority;
    })
    .sort((a, b) => {
      if (filterPriority === 'needs_care') {
        const rank: Record<string, number> = { urgent: 3, soon: 2, ok: 1 };
        const ra = rank[careSummaries[a.id]?.urgency || 'ok'] || 1;
        const rb = rank[careSummaries[b.id]?.urgency || 'ok'] || 1;
        if (ra !== rb) return rb - ra;
      }
      return 0;
    });

  useEffect(() => {
    setPage(1);
  }, [search, filterPriority, filterSource]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const PriorityBadge = ({ level }: { level: string }) => {
    const props = {
      growing: { variant: 'success', label: 'Growing' },
      stable: { variant: 'secondary', label: 'Stable' },
      needs_attention: { variant: 'warning', label: 'Attention' },
      high_priority: { variant: 'destructive', label: 'High Priority' }
    }[level] || { variant: 'secondary', label: level };
    
    // @ts-ignore
    return <Badge variant={props.variant}>{props.label}</Badge>;
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-12">
      <PageChrome
        onPageAction={(actionId) => {
          if (actionId === 'new_member') {
            setAddDialogOpen(true);
          } else if (actionId === 'filter_members') {
            document.getElementById('contacts-search-input')?.focus();
          }
        }}
      />
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="eyebrow text-accent mb-1">MEMBER DIRECTORY</div>
          <h1 className="text-3xl font-serif italic tracking-tight text-text">সদস্য ও পরিচিতজন</h1>
          <p className="text-muted mt-1 text-sm">দাওয়াহ তালিকার সকল সদস্যের অবস্থা, সালাত ও গ্রোথ যাত্রা পরিচালনা করুন।</p>
        </div>

        <Dialog
          open={addDialogOpen}
          onOpenChange={(open) => {
            setAddDialogOpen(open);
            if (!open) setAddError(null);
          }}
        >
          <DialogTrigger asChild>
            <Button data-tour="contacts-add-btn" className="gap-2 rounded-xl">
              <UserPlus className="w-4 h-4" />
              নতুন সদস্য যোগ
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add New Brother</DialogTitle>
              <DialogDescription>Add a new contact to your Dawah list.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleAddBrother} className="space-y-4 py-2">
              {addError && (
                <div className="p-3 rounded-xl bg-bad-soft border border-bad-line text-bad-text text-xs">
                  {addError}
                </div>
              )}
              <div className="space-y-2">
                <label className="text-xs text-muted">Name</label>
                <Input
                  placeholder="e.g. Abdullah"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs text-muted">Phone</label>
                <Input
                  placeholder="e.g. 01700000000"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs text-muted">Area</label>
                <Input
                  placeholder="e.g. Mirpur, Dhaka"
                  value={newArea}
                  onChange={(e) => setNewArea(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs text-muted">Priority Level</label>
                <select
                  className="w-full h-10 rounded-xl forest-input px-3 py-2 text-sm text-text"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value)}
                >
                  <option value="growing" className="bg-surface-solid">Growing</option>
                  <option value="stable" className="bg-surface-solid">Stable</option>
                  <option value="needs_attention" className="bg-surface-solid">Needs Attention</option>
                  <option value="high_priority" className="bg-surface-solid">High Priority</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setAddDialogOpen(false)} disabled={savingAdd}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingAdd}>
                  {savingAdd ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-bad-soft border border-bad-line text-bad-text text-xs flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-bad-text hover:text-bad-text underline underline-offset-2 shrink-0"
          >
            বন্ধ করুন
          </button>
        </div>
      )}

      {isCoordinator && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.delete('tab');
              setSearchParams(next, { replace: true });
            }}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
              activeTab === 'members'
                ? 'bg-accent/18 border-accent/40 text-accent-strong font-semibold'
                : 'glass-2 text-muted hover:text-text'
            }`}
          >
            সদস্য তালিকা ({toBanglaDigits(contacts.length)})
          </button>
          <button
            type="button"
            data-tour="contacts-supervisors-tab"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.set('tab', 'supervisors');
              setSearchParams(next, { replace: true });
            }}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
              activeTab === 'supervisors'
                ? 'bg-accent/18 border-accent/40 text-accent-strong font-semibold'
                : 'glass-2 text-muted hover:text-text'
            }`}
          >
            তত্ত্বাবধায়ক ও নেটওয়ার্ক
          </button>
        </div>
      )}

      {activeTab === 'supervisors' && isCoordinator ? (
        <AdminCirclesTab
          initialSupervisorId={searchParams.get('supervisorAccountId') || searchParams.get('supervisor')}
          onMutated={fetchContacts}
        />
      ) : (
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div data-tour="contacts-toolbar" className="p-4 border-b border-line-1 flex gap-3 bg-surface-1 flex-col sm:flex-row flex-wrap">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
              <Input
                id="contacts-search-input"
                placeholder="নাম বা এলাকা দিয়ে খুঁজুন..."
                className="pl-10"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="h-10 rounded-xl forest-input px-3 py-2 text-sm text-text"
                value={filterPriority}
                onChange={(e) => setFilterPriority(e.target.value)}
              >
                <option value="all" className="bg-surface-solid">All Priorities</option>
                {isCoordinator && careEnabled && (
                  <option value="needs_care" className="bg-surface-solid">Care Radar (কেয়ার প্রয়োজন)</option>
                )}
                <option value="high_priority" className="bg-surface-solid">High Priority</option>
                <option value="needs_attention" className="bg-surface-solid">Needs Attention</option>
                <option value="growing" className="bg-surface-solid">Growing</option>
                <option value="stable" className="bg-surface-solid">Stable</option>
              </select>
              {isCoordinator && (
                <select
                  className="h-10 rounded-xl forest-input px-3 py-2 text-xs text-text"
                  value={filterSource}
                  onChange={(e) => setFilterSource(e.target.value)}
                >
                  <option value="all" className="bg-surface-solid">সব উৎস</option>
                  <option value="member_added" className="bg-surface-solid">সদস্য কর্তৃক যোগকৃত</option>
                  <option value="pending_review" className="bg-surface-solid">অনুমোদনের অপেক্ষায়</option>
                  {isAdmin && <option value="duplicate" className="bg-surface-solid">ডুপ্লিকেট সতর্কতা</option>}
                </select>
              )}
            </div>
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse whitespace-nowrap">
              <thead className="bg-surface-1 border-b border-line-1 text-muted text-[10px] font-mono uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-4 font-medium">সদস্যের নাম</th>
                  <th className="px-5 py-4 font-medium">ফোন ও ঠিকানা</th>
                  <th className="px-5 py-4 font-medium">গ্রোথ স্টেজ (Growth Stage)</th>
                  <th className="px-5 py-4 font-medium text-center">অগ্রগতি স্কোর</th>
                  <th className="px-5 py-4 font-medium text-center">প্রায়োরিটি</th>
                  <th className="px-5 py-4 font-medium text-right">অ্যাকশন বাটন সমূহ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-1">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-muted">Loading contacts...</td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-bad bg-bad-soft">{error}</td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-muted">কোনো মেম্বার পাওয়া যায়নি।</td>
                  </tr>
                ) : (
                  paginated.map(contact => (
                    <tr key={contact.id} className="hover:bg-surface-1 transition-colors group">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link to={`/contacts/${contact.id}`} className="font-semibold text-text hover:text-accent-strong transition-colors">
                            {contact.name}
                          </Link>
                          <CareRadarBell contactId={contact.id} compact />
                          {contact.addedVia === 'member' && (
                            <Badge variant="success">নতুন (সদস্য কর্তৃক)</Badge>
                          )}
                          {contact.reviewStatus === 'pending' && (
                            <Badge variant="warning">অনুমোদনের অপেক্ষায়</Badge>
                          )}
                          {isAdmin && (contact.duplicateOpenCount || 0) > 0 && (
                            <Badge variant="destructive">ডুপ্লিকেট</Badge>
                          )}
                        </div>
                        <div className="text-muted text-[11px] mt-0.5 font-mono tabular-nums">
                          যুক্ত: {contact.firstContactDate || '২০২৬'}
                          {contact.supervisorName ? ` · তত্ত্বাবধায়ক: ${contact.supervisorName}` : contact.addedByName ? ` · যোগ: ${contact.addedByName}` : ''}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-text/90 font-mono text-xs tabular-nums">{contact.phone || '—'}</div>
                        <div className="text-accent text-[11px] mt-0.5">{contact.area || 'এলাকা অনির্ধারিত'}</div>
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-accent/12 border border-accent/30 rounded-full text-xs text-accent-strong font-medium max-w-xs truncate">
                          {STAGES[contact.currentStage - 1] || `স্টেজ ${contact.currentStage}`}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-center">
                        <div className="inline-flex flex-col items-center">
                          <span className="font-bold text-text text-xs font-mono tabular-nums">{contact.growthScore || 0}%</span>
                          <div className="w-16 bg-surface-2 h-1.5 rounded-full overflow-hidden mt-1">
                            <div
                              className="bg-gradient-to-r from-accent-deep to-accent h-full rounded-full"
                              style={{ width: `${Math.min(100, Math.max(5, contact.growthScore || 0))}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-center">
                        <PriorityBadge level={contact.priorityLevel} />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <CareRadarBell contactId={contact.id} />
                          {canVoiceForContact(contact) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2.5 text-[11px] bg-accent/15 hover:bg-accent/25 text-accent-strong border border-accent/35 rounded-lg gap-1"
                              onClick={() => setVoiceMember(contact)}
                              title="AI ভয়েস নোট"
                            >
                              <Mic className="w-3 h-3 text-accent" />
                              Voice
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 text-[11px] bg-surface-1 hover:bg-accent/20 hover:text-accent-strong text-text/80 border border-line-1 rounded-lg"
                            onClick={() => navigate(`/contacts/${contact.id}?tab=overview`)}
                          >
                            Overview
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 text-[11px] bg-surface-1 hover:bg-accent/20 hover:text-accent-strong text-text/80 border border-line-1 rounded-lg"
                            onClick={() => navigate(`/contacts/${contact.id}?tab=journey`)}
                          >
                            Growth Journey
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 text-[11px] bg-surface-1 hover:bg-accent/20 hover:text-accent-strong text-text/80 border border-line-1 rounded-lg"
                            onClick={() => navigate(`/contacts/${contact.id}?tab=salah`)}
                          >
                            Salah Tracking
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 text-[11px] bg-surface-1 hover:bg-surface-2 text-text/80 border border-line-1 rounded-lg"
                            onClick={() => navigate(`/contacts/${contact.id}?tab=edit`)}
                          >
                            Edit
                          </Button>
                          {canDeleteContact(contact) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-bad hover:text-bad-text hover:bg-bad-soft rounded-lg ml-1"
                              onClick={() => setContactToDelete(contact.id)}
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="md:hidden flex flex-col divide-y divide-line-1">
            {loading ? (
              <div className="p-8 text-center text-muted">Loading contacts...</div>
            ) : error ? (
              <div className="p-8 text-center text-bad bg-bad-soft">{error}</div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center text-muted">কোনো মেম্বার পাওয়া যায়নি।</div>
            ) : (
              paginated.map(contact => (
                <div
                  key={contact.id}
                  className="p-4 flex flex-col gap-3"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <div className="font-semibold text-text text-base flex items-center gap-2">
                        <span>{contact.name}</span>
                        <CareRadarBell contactId={contact.id} compact />
                      </div>
                      <div className="text-accent text-xs font-mono mt-0.5">{contact.phone || 'ফোন নেই'} • {contact.area || 'এলাকা নেই'}</div>
                    </div>
                    <PriorityBadge level={contact.priorityLevel} />
                  </div>

                  <div className="p-3 rounded-2xl glass-2 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-muted">গ্রোথ স্টেজ:</div>
                      <div className="text-xs font-medium text-accent-strong">
                        {STAGES[contact.currentStage - 1] || `স্টেজ ${contact.currentStage}`}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-muted">অগ্রগতি:</div>
                      <div className="text-xs font-bold text-text font-mono tabular-nums">{contact.growthScore || 0}%</div>
                    </div>
                  </div>

                  {/* Mobile Action Buttons */}
                  <div className={`grid ${canVoiceForContact(contact) ? 'grid-cols-5' : 'grid-cols-4'} gap-1.5 pt-1`}>
                    <button
                      type="button"
                      className="py-1.5 px-2 text-[11px] font-medium glass-2 hover:border-accent/35 rounded-xl text-text text-center"
                      onClick={() => navigate(`/contacts/${contact.id}?tab=overview`)}
                    >
                      Overview
                    </button>
                    <button
                      type="button"
                      className="py-1.5 px-2 text-[11px] font-medium glass-2 hover:border-accent/35 rounded-xl text-text text-center"
                      onClick={() => navigate(`/contacts/${contact.id}?tab=journey`)}
                    >
                      Journey
                    </button>
                    <button
                      type="button"
                      className="py-1.5 px-2 text-[11px] font-medium glass-2 hover:border-accent/35 rounded-xl text-text text-center"
                      onClick={() => navigate(`/contacts/${contact.id}?tab=salah`)}
                    >
                      Salah
                    </button>
                    <button
                      type="button"
                      className="py-1.5 px-2 text-[11px] font-medium glass-2 hover:border-line-2 rounded-xl text-text text-center"
                      onClick={() => navigate(`/contacts/${contact.id}?tab=edit`)}
                    >
                      Edit
                    </button>
                    {canVoiceForContact(contact) && (
                      <button
                        type="button"
                        className="py-1.5 px-2 text-[11px] font-medium bg-accent/15 border border-accent/35 hover:bg-accent/25 rounded-xl text-accent-strong text-center inline-flex items-center justify-center gap-1"
                        onClick={() => setVoiceMember(contact)}
                        title="ভয়েস নোট রেকর্ড করুন"
                      >
                        <Mic className="w-3 h-3" />
                        Voice
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {totalPages > 1 && (
            <div className="p-4 border-t border-line-1 flex items-center justify-between text-xs text-muted">
              <span className="tabular-nums">
                মোট {filtered.length} জন · পৃষ্ঠা {safePage} / {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5 gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  আগের
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5 gap-1"
                >
                  পরের
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

        </CardContent>
      </Card>
      )}

      <Dialog open={!!contactToDelete} onOpenChange={(open) => !open && setContactToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Brother</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this brother? This action cannot be undone and will remove all their records.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="ghost" onClick={() => setContactToDelete(null)} disabled={deleting}>Cancel</Button>
            <Button variant="destructive" onClick={() => contactToDelete && handleDelete(contactToDelete)} disabled={deleting}>
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {voiceMember && canVoiceForContact(voiceMember) && (
        <VoiceDawahModal
          open={!!voiceMember}
          onOpenChange={(open) => {
            if (!open) setVoiceMember(null);
          }}
          member={{
            id: voiceMember.id,
            name: voiceMember.name,
            currentStage: voiceMember.currentStage,
            priorityLevel: voiceMember.priorityLevel,
            categoryTags: voiceMember.categoryTags,
          }}
          onApproved={() => {
            setVoiceMember(null);
            fetchContacts();
            refreshRadar();
          }}
        />
      )}
    </div>
  );
}
