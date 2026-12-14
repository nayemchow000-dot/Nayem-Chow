import { useNavigate, useSearchParams } from 'react-router';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, Badge, Button, Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose, Input, Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui';
import { Calendar, Plus, Search, Sunrise, Moon, BookOpen, Users, Phone, MapPin, CheckSquare, Edit2, Target } from 'lucide-react';
import { Contact } from '../types';
import { apiFetch } from '../lib/api';
import PageChrome from '../components/PageChrome';


const BENGALI_STAGES = [
  { title: "নতুন পরিচিতি", icon: Users },
  { title: "দাওয়াহ দেওয়া হয়েছে", icon: Edit2 },
  { title: "ইতিবাচক সাড়া", icon: CheckSquare },
  { title: "নিয়মিত যোগাযোগ", icon: Phone },
  { title: "সালাতের উন্নতি", icon: Sunrise },
  { title: "মসজিদের সাথে সংযোগ", icon: MapPin },
  { title: "জামাতে অংশগ্রহণ", icon: Users },
  { title: "ফজরের সাথে সংযোগ", icon: Sunrise },
  { title: "কুরআন ও দ্বীনি শিক্ষা", icon: BookOpen },
  { title: "ইলমি মুহাজারা / পাঠচক্র", icon: BookOpen },
  { title: "দাওয়াহ মুভমেন্টের সাথে সংযোগ", icon: Target },
  { title: "ফজর ক্যাম্পেইনে অংশগ্রহণ", icon: Sunrise },
  { title: "ব্যক্তিগত আমলের উন্নতি", icon: Target },
  { title: "চরিত্র ও পারিবারিক উন্নতি", icon: Users },
  { title: "দাওয়াহ কাজে অংশগ্রহণ", icon: Edit2 },
  { title: "সক্রিয় দাওয়াহ কর্মী", icon: Target }
];

export default function Activities() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activities, setActivities] = useState<any[]>([]);
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'sectors' | 'logs'>('sectors');
  const [logDialogOpen, setLogDialogOpen] = useState(false);

  // Form states for new activity
  const [activityType, setActivityType] = useState('Mosque Visit');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [actRes, contRes] = await Promise.all([
        apiFetch('/api/activities'),
        apiFetch('/api/contacts')
      ]);
      if (!actRes.ok || !contRes.ok) throw new Error('API request failed');
      const actData = await actRes.json();
      const contData = await contRes.json();
      setActivities(Array.isArray(actData) ? actData : []);
      setAllContacts(Array.isArray(contData) ? contData : []);
    } catch (err: any) {
      console.error("Error loading activities:", err);
      setError("Unable to load activities. Please check your database connection or backend deployment.");
      setActivities([]);
      setAllContacts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setActiveTab('logs');
      setLogDialogOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleAddActivity = async () => {
    await apiFetch('/api/activities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activityType, date, notes })
    });
    fetchData();
    setNotes('');
    setLogDialogOpen(false);
  };

  const toggleContactTarget = async (contact: Contact, targetKey: string, currentValue: boolean) => {
    await apiFetch(`/api/contacts/${contact.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [targetKey]: !currentValue })
    });
    fetchData();
  };

  const filteredActs = activities.filter(a => a.activityType?.toLowerCase().includes(search.toLowerCase()) || a.notes?.toLowerCase().includes(search.toLowerCase()));

  const TargetList = ({ title, icon: Icon, targetKey, description, colorClass }: { title: string, icon: any, targetKey: keyof Contact, description: string, colorClass: string }) => {
    const list = allContacts.filter(c => c[targetKey]);
    
    return (
      <Card className="flex flex-col h-full">
        <CardHeader className="flex flex-row items-center justify-between border-b border-line-1 pb-4">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${colorClass} bg-opacity-10`}>
              <Icon className={`w-5 h-5 ${colorClass.replace('bg-', 'text-')}`} />
            </div>
            <div>
              <CardTitle className="text-sm font-semibold">{title}</CardTitle>
              <p className="text-[10px] text-faint uppercase tracking-wider">{list.length} Members</p>
            </div>
          </div>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-2 text-xs">
                <Edit2 className="w-3 h-3" /> Manage
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md max-h-[80vh] flex flex-col">
              <DialogHeader>
                <DialogTitle>Manage {title}</DialogTitle>
                <DialogDescription>{description}</DialogDescription>
              </DialogHeader>
              <div className="overflow-y-auto py-4 space-y-2 flex-1 pr-2">
                {allContacts.map(contact => (
                  <div key={contact.id} className="flex items-center justify-between p-3 rounded-lg border border-line-1 bg-surface-1 hover:bg-surface-1 transition-colors">
                    <div>
                      <p className="text-sm font-medium text-text">{contact.name}</p>
                      <p className="text-xs text-faint">{contact.area}</p>
                    </div>
                    <Button 
                      variant={contact[targetKey] ? "default" : "outline"} 
                      size="sm"
                      className={`h-7 w-20 text-xs ${contact[targetKey] ? 'bg-accent text-accent-ink hover:brightness-105' : ''}`}
                      onClick={() => toggleContactTarget(contact, targetKey as string, contact[targetKey] as boolean)}
                    >
                      {contact[targetKey] ? 'Added' : 'Add'}
                    </Button>
                  </div>
                ))}
              </div>
              <div className="flex justify-end pt-4 border-t border-line-1">
                <DialogClose asChild>
                  <Button>Done</Button>
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent className="p-0 flex-1 overflow-y-auto">
          {list.length === 0 ? (
            <div className="p-8 text-center text-faint text-sm">No members added yet.</div>
          ) : (
            <div className="divide-y divide-line-1">
              {list.map(contact => (
                <div key={contact.id} className="p-4 flex items-center justify-between group hover:bg-surface-1 transition-colors">
                  <div>
                    <p className="text-sm font-medium text-text">{contact.name}</p>
                    <div className="flex items-center gap-2 text-xs text-faint mt-1">
                      <MapPin className="w-3 h-3" /> {contact.area || 'Unknown Area'}
                    </div>
                  </div>
                  {contact.phone ? (
                    <Button variant="outline" size="sm" className="gap-2 bg-good-soft border-good-line text-good-text hover:bg-accent/20" asChild>
                      <a href={`tel:${contact.phone}`}>
                        <Phone className="w-3 h-3" /> Call
                      </a>
                    </Button>
                  ) : (
                    <span className="text-xs text-faint italic">No phone</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-12">
      <PageChrome
        onPageAction={(actionId) => {
          if (actionId === 'log_activity') {
            setActiveTab('logs');
            setLogDialogOpen(true);
          }
        }}
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="eyebrow text-accent mb-1">FIELD & CIRCLE EFFORTS</div>
          <h1 className="text-3xl font-serif italic tracking-tight text-text">দাওয়াতি কার্যক্রম</h1>
          <p className="text-muted text-sm mt-1">দৈনিক মজলিস, জামাত, তালীম ও দাওয়াহ কাজের লগ পরিচালনা করুন।</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v === 'logs' ? 'logs' : 'sectors')} className="w-full">
        <TabsList data-tour="activities-tabs" className="mb-4">
          <TabsTrigger value="sectors" className="gap-2"><Target className="w-4 h-4" /> My Dawah Priority</TabsTrigger>
          <TabsTrigger value="logs" className="gap-2"><CheckSquare className="w-4 h-4" /> Activity Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="sectors" className="mt-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {BENGALI_STAGES.map((stage, idx) => {
              const stageMembers = allContacts.filter(c => c.currentStage === idx + 1);
              const Icon = stage.icon;
              return (
                <Card key={idx} className="flex flex-col h-full hover:border-accent/35 transition-all">
                  <CardHeader className="flex flex-row items-center gap-3 border-b border-line-1 pb-4 px-4 pt-4">
                    <div className="p-2.5 rounded-xl bg-accent/14 border border-accent/30 text-accent">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <CardTitle className="text-sm font-bold text-text">{stage.title}</CardTitle>
                      <p className="text-[11px] text-muted font-mono tabular-nums mt-0.5">{stageMembers.length} জন সদস্য</p>
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1 p-0 flex flex-col">
                    <div className="flex-1 p-2 space-y-1 max-h-[250px] overflow-y-auto custom-scrollbar">
                      {stageMembers.length === 0 ? (
                        <p className="text-center text-faint text-xs py-6">কোনো সদস্য নেই</p>
                      ) : (
                        stageMembers.map(member => (
                          <div
                            key={member.id}
                            onClick={() => navigate('/contacts/' + member.id)}
                            className="flex items-center gap-2 p-2 rounded-xl hover:bg-surface-2 cursor-pointer transition-colors group"
                          >
                            <div className="w-1.5 h-1.5 rounded-full bg-accent/60 group-hover:bg-accent" />
                            <span className="text-xs text-text/80 group-hover:text-accent-strong transition-colors">{member.name}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="logs" className="mt-0 space-y-6">
          <div className="flex justify-end">
            <Dialog open={logDialogOpen} onOpenChange={setLogDialogOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2">
                  <Plus className="w-4 h-4" />
                  কার্যক্রম লগ করুন
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Log New Dawah Activity</DialogTitle>
                  <DialogDescription>Record a recent Dawah effort or visit.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <label className="text-xs text-muted">Activity Type</label>
                    <select
                      className="w-full h-10 rounded-xl forest-input px-3 py-2 text-sm text-text"
                      value={activityType}
                      onChange={(e) => setActivityType(e.target.value)}
                    >
                      <option value="Mosque Visit" className="bg-surface-solid">Mosque Visit</option>
                      <option value="Tea Table Dawah" className="bg-surface-solid">Tea Table Dawah</option>
                      <option value="Halaka" className="bg-surface-solid">Halaka / Study Circle</option>
                      <option value="Individual Meeting" className="bg-surface-solid">Individual Meeting</option>
                      <option value="Literature Distribution" className="bg-surface-solid">Literature Distribution</option>
                      <option value="Other" className="bg-surface-solid">Other</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-muted">Date</label>
                    <Input type="date" value={date} onChange={e => setDate(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-muted">Notes / Outcomes</label>
                    <textarea
                      className="flex w-full rounded-xl forest-input px-3 py-2 text-sm placeholder:text-faint text-text min-h-[100px]"
                      placeholder="Summarize the discussion or outcome..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <DialogClose asChild>
                    <Button variant="ghost">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button onClick={handleAddActivity}>Save Activity</Button>
                  </DialogClose>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-0">
              <div className="p-4 border-b border-line-1 bg-surface-1">
                <div className="relative max-w-md">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
                  <Input
                    className="pl-10"
                    placeholder="Search activities or notes..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse whitespace-nowrap">
                  <thead className="bg-surface-1 border-b border-line-1 text-muted text-[10px] font-mono uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-4 font-medium w-40">Date</th>
                      <th className="px-6 py-4 font-medium w-64">Activity Type</th>
                      <th className="px-6 py-4 font-medium">Notes & Outcomes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-1">
                    {loading ? (
                      <tr>
                        <td colSpan={3} className="px-6 py-8 text-center text-muted">Loading...</td>
                      </tr>
                    ) : error ? (
                      <tr>
                        <td colSpan={3} className="px-6 py-8 text-center text-bad bg-bad-soft">{error}</td>
                      </tr>
                    ) : filteredActs.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-6 py-8 text-center text-muted">No activities found.</td>
                      </tr>
                    ) : (
                      filteredActs.map((activity, idx) => (
                        <tr key={idx} className="hover:bg-surface-1 transition-colors group">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2 text-muted font-mono tabular-nums">
                              <Calendar className="w-4 h-4 text-accent" />
                              <span>{new Date(activity.date).toLocaleDateString()}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <Badge variant="success">
                              {activity.activityType}
                            </Badge>
                          </td>
                          <td className="px-6 py-4">
                            <p className="text-text/80 truncate max-w-lg" title={activity.notes}>
                              {activity.notes || <span className="italic text-faint">No notes provided</span>}
                            </p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
