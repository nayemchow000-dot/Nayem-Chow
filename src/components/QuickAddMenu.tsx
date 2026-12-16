import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import {
  Plus, ChevronDown, Users, UserPlus, CalendarPlus, CalendarHeart, Mic, Tags, ShieldCheck,
  CheckSquare, Clock, Compass, X, Loader2, Home, HelpCircle, Sparkles, Lock, User, BarChart3, Eye, Activity, Settings, LayoutDashboard, BookOpen, Database
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTour } from '../tour/TourProvider';
import { apiFetch } from '../lib/api';
import { getDhakaDateStr } from '../lib/dhakaTime';
import {
  GLOBAL_QUICK_ADD_ITEMS,
  COORDINATOR_LAUNCHER_GROUPS,
  MEMBER_LAUNCHER_ROOMS,
  isAllowedByAuth,
  type MenuIconName,
  type QuickAddItem,
} from '../lib/menuConfig';
import { cn } from '../lib/utils';
import type { Contact } from '../types';

export function renderMenuIcon(name: MenuIconName, className = 'w-4 h-4') {
  switch (name) {
    case 'home': return <Home className={className} />;
    case 'today': return <LayoutDashboard className={className} />;
    case 'contacts': return <Users className={className} />;
    case 'categories': return <Tags className={className} />;
    case 'activities': return <CalendarHeart className={className} />;
    case 'ai': return <Sparkles className={className} />;
    case 'monitoring': return <Eye className={className} />;
    case 'analytics': return <Activity className={className} />;
    case 'admin': return <ShieldCheck className={className} />;
    case 'settings': return <Settings className={className} />;
    case 'help': return <HelpCircle className={className} />;
    case 'my_track': return <CheckSquare className={className} />;
    case 'my_circle': return <UserPlus className={className} />;
    case 'my_dawah': return <Compass className={className} />;
    case 'my_time': return <Clock className={className} />;
    case 'my_reports': return <BarChart3 className={className} />;
    case 'my_privacy': return <Lock className={className} />;
    case 'my_profile': return <User className={className} />;
    case 'care': return <Compass className={className} />;
    case 'voice': return <Mic className={className} />;
    case 'followup': return <CalendarPlus className={className} />;
    case 'plus': return <Plus className={className} />;
    case 'islamic_qa': return <BookOpen className={className} />;
    case 'knowledge_base': return <Database className={className} />;
    default: return <Compass className={className} />;
  }
}

export function QuickFollowupModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactId, setContactId] = useState('');
  const [topic, setTopic] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [nextActionDate, setNextActionDate] = useState(() => getDhakaDateStr(1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuccessMsg(null);
    setLoadingContacts(true);
    apiFetch('/api/contacts')
      .then((res) => (res.ok ? res.json() : []))
      .then((rows) => {
        if (Array.isArray(rows)) {
          setContacts(rows);
          if (rows.length > 0 && !contactId) {
            setContactId(rows[0].id);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingContacts(false));
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactId) {
      setError('অনুগ্রহ করে একজন সদস্য নির্বাচন করুন।');
      return;
    }
    if (!topic.trim() && !nextAction.trim()) {
      setError('আলোচনার বিষয় বা পরবর্তী করণীয় লিখুন।');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/contacts/${contactId}/follow-ups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: getDhakaDateStr(0),
          topic: topic.trim() || 'দাওয়াহ ফলোআপ',
          nextAction: nextAction.trim() || topic.trim(),
          nextActionDate: nextActionDate || getDhakaDateStr(1),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'ফলোআপ সংরক্ষণ করা যায়নি।');
        return;
      }
      setSuccessMsg('ফলোআপ সফলভাবে যোগ হয়েছে।');
      window.dispatchEvent(new CustomEvent('voice-data-mutated'));
      setTimeout(() => {
        setTopic('');
        setNextAction('');
        onClose();
      }, 650);
    } catch {
      setError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-scrim backdrop-blur-sm no-print">
      <div className="w-full max-w-md glass-modal rounded-3xl p-5 sm:p-6 border border-line-2 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-text">দ্রুত ফলোআপ যোগ করুন</h3>
            <p className="text-xs text-muted mt-0.5">সদস্যের সাথে পরবর্তী যোগাযোগের সময় ও বিষয় সেট করুন</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-muted hover:text-text hover:bg-surface-2"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-muted mb-1">সদস্য নির্বাচন করুন</label>
            {loadingContacts ? (
              <div className="h-10 rounded-xl forest-input px-3 flex items-center gap-2 text-xs text-muted">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" /> লোড হচ্ছে...
              </div>
            ) : (
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl forest-input text-sm text-text"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.area ? `(${c.area})` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">বিষয় / কী নিয়ে কথা হয়েছে</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="যেমন: ফজরের জামাত ও তালীমে দাওয়াত"
              className="w-full h-10 px-3 rounded-xl forest-input text-sm text-text"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">পরবর্তী করণীয়</label>
              <input
                type="text"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="যেমন: কল করে খোঁজ নেওয়া"
                className="w-full h-10 px-3 rounded-xl forest-input text-sm text-text"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">পরবর্তী তারিখ</label>
              <input
                type="date"
                value={nextActionDate}
                onChange={(e) => setNextActionDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl forest-input text-sm text-text"
              />
            </div>
          </div>

          {error && <div className="text-xs text-bad-text bg-bad-soft border border-bad-line px-3 py-2 rounded-xl">{error}</div>}
          {successMsg && <div className="text-xs text-accent-strong bg-accent/15 border border-accent/30 px-3 py-2 rounded-xl">{successMsg}</div>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-xl text-xs font-medium text-muted hover:text-text hover:bg-surface-2"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving || loadingContacts}
              className="min-h-[40px] px-4 rounded-xl text-xs font-semibold bg-accent text-bg hover:bg-accent-strong disabled:opacity-50 flex items-center gap-1.5"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>সংরক্ষণ করুন</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function QuickAddMenu() {
  const navigate = useNavigate();
  const { user, featureFlags } = useAuth();
  const [open, setOpen] = useState(false);
  const [followupOpen, setFollowupOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOpenFollowup = () => setFollowupOpen(true);
    window.addEventListener('kotbari-open-followup-modal', onOpenFollowup);
    return () => window.removeEventListener('kotbari-open-followup-modal', onOpenFollowup);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (!user) return null;

  const authCtx = { role: user.role, permissions: user.permissions, featureFlags };
  const items = GLOBAL_QUICK_ADD_ITEMS.filter((it) => isAllowedByAuth(it, authCtx));

  if (items.length === 0) return null;

  const handleSelect = (item: QuickAddItem) => {
    setOpen(false);
    if (item.actionEvent === 'open_followup_modal') {
      setFollowupOpen(true);
      return;
    }
    if (item.actionEvent === 'open_voice_center') {
      window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'));
      return;
    }
    if (item.route) {
      navigate(item.route);
    }
  };

  return (
    <>
      <div ref={wrapRef} className="relative shrink-0">
        <button
          type="button"
          data-tour="global-quick-add"
          onClick={() => setOpen((v) => !v)}
          className="min-h-[36px] px-2.5 sm:px-3.5 py-1.5 rounded-full bg-accent text-bg hover:bg-accent-strong font-semibold text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer whitespace-nowrap"
          aria-expanded={open}
          aria-haspopup="menu"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">নতুন যোগ করুন</span>
          <span className="md:hidden">যোগ</span>
          <ChevronDown className={cn('w-3 h-3 transition-transform shrink-0', open && 'rotate-180')} />
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-72 glass-modal rounded-2xl p-1.5 border border-line-2 shadow-2xl z-50"
          >
            <div className="px-3 py-1.5 text-[11px] font-semibold text-muted border-b border-line-1 mb-1">
              নতুন কী যোগ করতে চান?
            </div>
            <div className="space-y-0.5 max-h-80 overflow-y-auto">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelect(item)}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-surface-2 transition-colors flex items-start gap-2.5 group cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-xl bg-accent/14 border border-accent/25 text-accent flex items-center justify-center shrink-0 mt-0.5">
                    {renderMenuIcon(item.iconName, 'w-4 h-4')}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-text group-hover:text-accent-strong">
                      {item.labelBn}
                    </span>
                    <span className="block text-[11px] text-muted leading-snug mt-0.5">
                      {item.subtitleBn}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <QuickFollowupModal open={followupOpen} onClose={() => setFollowupOpen(false)} />
    </>
  );
}

export function MobileQuickAddSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { user, featureFlags } = useAuth();
  if (!open || !user) return null;

  const authCtx = { role: user.role, permissions: user.permissions, featureFlags };
  const items = GLOBAL_QUICK_ADD_ITEMS.filter((it) => isAllowedByAuth(it, authCtx));

  return (
    <div className="lg:hidden fixed inset-0 z-[80] flex items-end justify-center bg-scrim backdrop-blur-sm no-print" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-surface-solid rounded-t-3xl px-5 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] border-t border-line-2 shadow-[0_-14px_40px_rgba(0,0,0,0.45)] space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-line-2 mx-auto" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-text">দ্রুত নতুন যোগ করুন</h3>
            <p className="text-[11px] text-text/70 mt-0.5">এক ট্যাপেই নতুন কাজ শুরু করুন</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-text/75 hover:text-text hover:bg-surface-2"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2 max-h-[60vh] overflow-y-auto pr-0.5">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onClose();
                if (item.actionEvent === 'open_followup_modal') {
                  window.dispatchEvent(new CustomEvent('kotbari-open-followup-modal'));
                } else if (item.actionEvent === 'open_voice_center') {
                  window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'));
                } else if (item.route) {
                  navigate(item.route);
                }
              }}
              className="min-h-[54px] w-full text-left px-3.5 py-2.5 rounded-2xl bg-surface-2 hover:bg-surface-3 border border-line-2 hover:border-accent/35 active:scale-[0.99] transition-all flex items-center gap-3 cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-accent/16 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                {renderMenuIcon(item.iconName, 'w-4 h-4')}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-text leading-snug">{item.labelBn}</span>
                <span className="block text-[11px] text-text/75 leading-snug mt-0.5">{item.subtitleBn}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MobileLauncherSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { user, featureFlags } = useAuth();
  const { startTour } = useTour();

  if (!open || !user) return null;

  const authCtx = { role: user.role, permissions: user.permissions, featureFlags };

  const rooms =
    user.role === 'member'
      ? MEMBER_LAUNCHER_ROOMS.filter((r) => isAllowedByAuth(r, authCtx))
      : COORDINATOR_LAUNCHER_GROUPS.filter((g) => isAllowedByAuth(g, authCtx)).flatMap((g) =>
          g.rooms.filter((r) => isAllowedByAuth(r, authCtx))
        );

  return (
    <div className="lg:hidden fixed inset-0 z-[80] flex items-end justify-center bg-scrim backdrop-blur-sm no-print" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-surface-solid rounded-t-3xl px-5 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] border-t border-line-2 shadow-[0_-14px_40px_rgba(0,0,0,0.45)] space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-line-2 mx-auto" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-text">সব ঘর ও কাজ (লঞ্চার)</h3>
            <p className="text-[11px] text-text/70 mt-0.5">যেকোনো কাজের ঘরে সরাসরি চলে যান</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-text/75 hover:text-text hover:bg-surface-2"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto pr-0.5">
          {rooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => {
                onClose();
                navigate(room.route);
              }}
              className="min-h-[76px] text-left p-3 rounded-2xl bg-surface-2 hover:bg-surface-3 border border-line-2 hover:border-accent/35 active:scale-[0.99] transition-all flex flex-col justify-between gap-1.5 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-accent/15 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                  {renderMenuIcon(room.iconName, 'w-3.5 h-3.5')}
                </span>
                <span className="text-[12.5px] font-bold text-text leading-tight line-clamp-2">
                  {room.titleBn}
                </span>
              </div>
              <p className="text-[11px] text-text/70 leading-snug line-clamp-2">{room.descriptionBn}</p>
            </button>
          ))}
        </div>

        <div className="pt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              startTour();
            }}
            className="flex-1 min-h-[44px] rounded-2xl bg-accent/18 border border-accent/35 text-accent-strong text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span>অ্যাপ গাইডেড ট্যুর</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate('/help');
            }}
            className="min-h-[44px] px-4 rounded-2xl bg-surface-2 border border-line-2 text-text text-xs font-semibold cursor-pointer"
          >
            সাহায্য
          </button>
        </div>
      </div>
    </div>
  );
}
