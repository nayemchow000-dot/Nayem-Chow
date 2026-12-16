import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Plus,
  Search,
  Mic,
  ArrowRight,
  Bell,
  FileText,
  Sparkles,
  CheckCircle2,
  Clock,
  Flame,
  HelpCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCareRadar } from '../contexts/CareRadarContext';
import { useTour } from '../tour/TourProvider';
import { apiFetch } from '../lib/api';
import { toBanglaDigits, formatMinutesCompactBn } from '../lib/dhakaTime';
import {
  COORDINATOR_LAUNCHER_GROUPS,
  MEMBER_LAUNCHER_ROOMS,
  isAllowedByAuth,
  type LauncherChip,
  type LauncherRoom,
} from '../lib/menuConfig';
import { renderMenuIcon } from '../components/QuickAddMenu';
import MemberHome from './MemberHome';
import { cn } from '../lib/utils';

interface HomeSummaryPayload {
  role: string;
  todayDate: string;
  // Coordinator
  urgentCareCount?: number;
  soonCareCount?: number;
  newReportsTodayCount?: number;
  pendingVoiceReviewsCount?: number;
  totalContactsCount?: number;
  // Member
  completedItemsCount?: number;
  totalItemsCount?: number;
  productiveMinutes?: number;
  screenTimeMinutes?: number | null;
  remindersCount?: number;
  streak?: number;
  reportStatus?: string;
}

const ACCENT_MAP: Record<string, string> = {
  emerald: 'border-accent/25',
  sky: 'border-line-2',
  amber: 'border-soon/25',
  violet: 'border-line-2',
};

export default function HomeLauncher() {
  const navigate = useNavigate();
  const { user, isCoordinator, featureFlags } = useAuth();
  const { stats: careStats, openQuickRadar } = useCareRadar();
  const { startTour } = useTour();
  const [summary, setSummary] = useState<HomeSummaryPayload | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const res = await apiFetch('/api/portal/home-summary');
      if (res.ok) {
        setSummary(await res.json());
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSummary();
    const onMutate = () => loadSummary();
    window.addEventListener('voice-data-mutated', onMutate);
    return () => window.removeEventListener('voice-data-mutated', onMutate);
  }, [loadSummary]);

  if (!user) return null;

  const authCtx = {
    role: user.role,
    permissions: user.permissions,
    featureFlags,
  };

  const handleChipOrQuickAction = (target: {
    route?: string;
    actionEvent?: 'open_followup_modal' | 'open_voice_center' | 'open_care_drawer' | 'start_tour';
  }) => {
    if (target.actionEvent === 'open_care_drawer') {
      openQuickRadar();
    } else if (target.actionEvent === 'open_voice_center') {
      window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'));
    } else if (target.actionEvent === 'open_followup_modal') {
      window.dispatchEvent(new CustomEvent('kotbari-open-followup-modal'));
    } else if (target.actionEvent === 'start_tour') {
      startTour();
    } else if (target.route) {
      navigate(target.route);
    }
  };

  const focusCommandSearch = () => {
    window.dispatchEvent(new CustomEvent('kotbari-open-global-search'));
  };

  const getRoomBadgeCount = (room: LauncherRoom): number => {
    if (room.badgeType === 'care') {
      return (summary?.urgentCareCount ?? careStats.urgent ?? 0) + (summary?.soonCareCount ?? careStats.soon ?? 0);
    }
    if (room.badgeType === 'reports') {
      return summary?.newReportsTodayCount ?? 0;
    }
    if (room.badgeType === 'voice') {
      return summary?.pendingVoiceReviewsCount ?? 0;
    }
    return 0;
  };

  // ==========================================
  // MEMBER HOME LAUNCHER
  // ==========================================
  if (!isCoordinator) {
    const completed = summary?.completedItemsCount ?? 0;
    const total = summary?.totalItemsCount ?? 0;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const visibleRooms = MEMBER_LAUNCHER_ROOMS.filter((r) => isAllowedByAuth(r, authCtx));
    const radius = 32;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference - (pct / 100) * circumference;

    return (
      <div className="space-y-6 max-w-6xl mx-auto pb-8">
        {/* Hero Progress Ring + Quick Actions */}
        <section
          data-tour="member-home-overview"
          className="glass rounded-[26px] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border border-line-2"
        >
          <div className="flex items-center gap-4 sm:gap-5">
            <div data-tour="member-progress-ring" className="relative w-20 h-20 shrink-0 flex items-center justify-center">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="7"
                  className="text-surface-3"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="text-accent transition-all duration-500"
                />
              </svg>
              <span className="absolute text-sm font-bold text-text tabular-nums">
                {toBanglaDigits(pct)}%
              </span>
            </div>

            <div className="min-w-0">
              <div className="eyebrow text-accent">আমার দাওয়াহ ঘর</div>
              <h1 className="text-xl sm:text-2xl font-serif italic text-text mt-0.5 truncate">
                আসসালামু আলাইকুম, {user.contact?.name || user.username}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted mt-1.5 tabular-nums">
                <span>
                  আমল সম্পন্ন: <strong className="text-text">{toBanglaDigits(completed)}/{toBanglaDigits(total)}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-soon" />
                  স্ট্রিক {toBanglaDigits(summary?.streak ?? 0)} দিন
                </span>
                <span aria-hidden="true">·</span>
                <span className="flex items-center gap-1">
                  <Bell className="w-3.5 h-3.5 text-accent" />
                  রিমাইন্ডার {toBanglaDigits(summary?.remindersCount ?? 0)}টি
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/my-track"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-accent text-bg hover:bg-accent-strong font-semibold text-xs flex items-center gap-1.5 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>আজকের আমল আপডেট</span>
            </Link>
            <Link
              to="/my-time"
              className="min-h-[42px] px-3.5 py-2 rounded-xl glass-2 hover:border-accent/40 text-xs font-medium text-text flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 text-accent" />
              <span>
                সময়:{' '}
                {summary?.screenTimeMinutes !== null && summary?.screenTimeMinutes !== undefined
                  ? formatMinutesCompactBn(summary.screenTimeMinutes)
                  : 'লিখুন'}
              </span>
            </Link>
            <Link
              to="/islamic-qa"
              className="min-h-[42px] px-3.5 py-2 rounded-xl glass-2 hover:border-accent/40 text-xs font-medium text-text flex items-center gap-1.5"
            >
              {renderMenuIcon('islamic_qa', 'w-3.5 h-3.5 text-accent')}
              <span>মাসআলা ও FAQ</span>
            </Link>
            <button
              type="button"
              onClick={() => startTour()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl glass-2 hover:border-accent/40 text-xs font-medium text-accent-strong flex items-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>ট্যুর দেখুন</span>
            </button>
          </div>
        </section>

        {/* Member 6 Rooms ("ঘর ঘর" লঞ্চার) */}
        <section aria-label="আপনার কাজের ঘরসমূহ" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-text">সব কাজের ঘর</h2>
            <span className="text-xs text-muted">যেকোনো ঘরে ট্যাপ করে সরাসরি কাজ শুরু করুন</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleRooms.map((room) => {
              const allowedChips = room.chips.filter((c) => isAllowedByAuth(c, authCtx));
              const showQuickAdd = room.quickAdd && isAllowedByAuth(room.quickAdd, authCtx);
              return (
                <div
                  key={room.id}
                  data-tour={`launcher-${room.id}`}
                  className="glass rounded-[22px] p-4 border border-line-1 hover:border-accent/35 transition-all flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <Link to={room.route} className="flex items-center gap-2.5 min-w-0 group">
                        <span className="w-9 h-9 rounded-xl bg-accent/14 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                          {renderMenuIcon(room.iconName, 'w-4 h-4')}
                        </span>
                        <span className="text-sm font-bold text-text group-hover:text-accent-strong transition-colors truncate">
                          {room.titleBn}
                        </span>
                      </Link>
                      {showQuickAdd && room.quickAdd && (
                        <button
                          type="button"
                          onClick={() => handleChipOrQuickAction(room.quickAdd!)}
                          title={room.quickAdd.label}
                          aria-label={room.quickAdd.label}
                          className="w-8 h-8 rounded-full bg-accent text-bg hover:bg-accent-strong flex items-center justify-center shrink-0 shadow-sm cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-muted leading-relaxed">{room.descriptionBn}</p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {allowedChips.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => handleChipOrQuickAction(chip)}
                        className="min-h-[30px] px-2.5 py-1 rounded-full bg-surface-2 hover:bg-accent/15 border border-line-2 hover:border-accent/40 text-[11px] font-medium text-text transition-colors cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Interactive Checklist & Screen Time Comparison embedded cleanly */}
        <MemberHome compactLauncherMode />
      </div>
    );
  }

  // ==========================================
  // COORDINATOR (ADMIN / RESPONSIBLE) "ঘর ঘর" LAUNCHER
  // ==========================================
  const urgentCount = summary?.urgentCareCount ?? careStats.urgent ?? 0;
  const soonCount = summary?.soonCareCount ?? careStats.soon ?? 0;
  const newReports = summary?.newReportsTodayCount ?? 0;
  const pendingVoice = summary?.pendingVoiceReviewsCount ?? 0;

  const visibleGroups = COORDINATOR_LAUNCHER_GROUPS.filter((g) => isAllowedByAuth(g, authCtx))
    .map((g) => ({
      ...g,
      rooms: g.rooms.filter((r) => isAllowedByAuth(r, authCtx)),
    }))
    .filter((g) => g.rooms.length > 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-10">
      {/* Top Launcher Header & Concise Live Summary Strip */}
      <section
        data-tour="home-launcher-header"
        className="glass rounded-[26px] p-5 sm:p-6 border border-line-2 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="eyebrow text-accent">KOTBARI DAWAH PORTAL · HOME LAUNCHER</div>
            <h1 className="text-2xl sm:text-3xl font-serif italic text-text mt-0.5">
              আসসালামু আলাইকুম, {user.contact?.name || user.username}
            </h1>
            <p className="text-xs sm:text-sm text-muted mt-1">
              সব কাজের ঘর এখানে সাজানো আছে — যেকোনো ঘর বা সবুজ <strong className="text-accent">+</strong> বাটনে চাপ দিয়ে সরাসরি শুরু করুন।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={focusCommandSearch}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line-2 text-xs font-medium text-text flex items-center gap-2 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-accent" />
              <span>কী করতে চান? (⌘K)</span>
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'))}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-accent/15 hover:bg-accent/22 border border-accent/35 text-xs font-semibold text-accent-strong flex items-center gap-1.5 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5 text-accent" />
              <span>ভয়েসে বলুন</span>
            </button>
            <Link
              to="/today"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-accent text-bg hover:bg-accent-strong text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <span>আজকের কাজ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Concise Clickable Summary Line */}
        <div
          data-tour="home-summary-strip"
          className="pt-3 border-t border-line-1 flex flex-wrap items-center gap-2.5 text-xs"
        >
          <button
            type="button"
            onClick={() => openQuickRadar()}
            className={cn(
              'min-h-[36px] px-3 py-1.5 rounded-xl border flex items-center gap-2 transition-colors cursor-pointer tabular-nums',
              urgentCount > 0
                ? 'bg-bad-soft border-bad-line text-bad-text font-semibold'
                : 'bg-surface-2/80 border-line-1 text-text hover:border-accent/40'
            )}
          >
            <Bell className="w-3.5 h-3.5 shrink-0" />
            <span>
              জরুরি কেয়ার: <strong>{toBanglaDigits(urgentCount)}</strong>
              {soonCount > 0 ? ` · শীঘ্রই ${toBanglaDigits(soonCount)}` : ''}
            </span>
          </button>

          <Link
            to="/monitoring"
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-surface-2/80 hover:border-accent/40 border border-line-1 text-text flex items-center gap-2 transition-colors tabular-nums"
          >
            <FileText className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>
              আজ নতুন রিপোর্ট: <strong>{toBanglaDigits(newReports)}টি</strong>
            </span>
          </Link>

          <Link
            to="/ai-dashboard"
            className={cn(
              'min-h-[36px] px-3 py-1.5 rounded-xl border flex items-center gap-2 transition-colors tabular-nums',
              pendingVoice > 0
                ? 'bg-soon/15 border-soon/35 text-soon font-semibold'
                : 'bg-surface-2/80 border-line-1 text-text hover:border-accent/40'
            )}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              পেন্ডিং ভয়েস রিভিউ: <strong>{toBanglaDigits(pendingVoice)}টি</strong>
            </span>
          </Link>

          {typeof summary?.totalContactsCount === 'number' && (
            <Link
              to="/contacts"
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-surface-2/80 hover:border-accent/40 border border-line-1 text-muted hover:text-text flex items-center gap-1.5 transition-colors tabular-nums"
            >
              <span>মোট সদস্য: {toBanglaDigits(summary.totalContactsCount)} জন</span>
            </Link>
          )}
        </div>
      </section>

      {/* 6 Group Cards -> Each with 2 Rooms, 3 Action Chips & Green '+' Quick Button */}
      <section data-tour="home-launcher-groups" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {visibleGroups.map((group) => (
          <div
            key={group.id}
            data-tour={`group-${group.id}`}
            className={cn(
              'glass rounded-[24px] p-4 sm:p-5 border space-y-4',
              ACCENT_MAP[group.accentTone] || 'border-line-1'
            )}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-line-1">
              <div>
                <h2 className="text-base font-bold text-text">{group.titleBn}</h2>
                <p className="text-xs text-muted mt-0.5">{group.subtitleBn}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {group.rooms.map((room) => {
                const badgeCount = getRoomBadgeCount(room);
                const allowedChips = room.chips.filter((c) => isAllowedByAuth(c, authCtx));
                const showQuickAdd = room.quickAdd && isAllowedByAuth(room.quickAdd, authCtx);

                return (
                  <div
                    key={room.id}
                    data-tour={`room-${room.id}`}
                    className="rounded-2xl bg-surface-2/75 border border-line-1 hover:border-accent/35 p-3.5 flex flex-col justify-between gap-3 transition-all"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <Link to={room.route} className="flex items-center gap-2 min-w-0 group">
                          <span className="w-8 h-8 rounded-xl bg-accent/14 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                            {renderMenuIcon(room.iconName, 'w-4 h-4')}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-bold text-text group-hover:text-accent-strong transition-colors leading-snug">
                              {room.titleBn}
                            </span>
                          </span>
                        </Link>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {badgeCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-bad-soft border border-bad-line text-bad-text text-[11px] font-bold tabular-nums">
                              {toBanglaDigits(badgeCount)}
                            </span>
                          )}
                          {showQuickAdd && room.quickAdd && (
                            <button
                              type="button"
                              onClick={() => handleChipOrQuickAction(room.quickAdd!)}
                              title={room.quickAdd.label}
                              aria-label={room.quickAdd.label}
                              className="w-8 h-8 rounded-full bg-accent text-bg hover:bg-accent-strong flex items-center justify-center shadow-sm cursor-pointer transition-transform active:scale-95"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-muted leading-snug">{room.descriptionBn}</p>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {allowedChips.map((chip: LauncherChip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => handleChipOrQuickAction(chip)}
                          className="min-h-[30px] px-2.5 py-1 rounded-full bg-surface-1 hover:bg-accent/15 border border-line-2 hover:border-accent/40 text-[11px] font-medium text-text transition-colors cursor-pointer text-left"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
