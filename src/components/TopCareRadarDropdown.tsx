import React, { useRef, useEffect } from 'react';
import { Bell, ChevronRight, Phone, AlertCircle, Clock, CheckCircle2 } from 'lucide-react';
import { useCareRadar } from '../contexts/CareRadarContext';
import { StatusLegend } from './StatusLegend';

export default function TopCareRadarDropdown() {
  const { enabled, stats, tasks, openDrawer, quickRadarOpen: open, setQuickRadarOpen: setOpen } = useCareRadar();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [setOpen]);

  if (!enabled) return null;

  const alertCount = stats.urgent + stats.soon;
  const topItems = tasks.slice(0, 12);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-tour="care-radar-bell"
        onClick={() => setOpen((p) => !p)}
        className={`relative px-2.5 py-1.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-all ${
          stats.urgent > 0
            ? 'bg-bad-soft border-bad-line text-bad-text hover:bg-bad-soft'
            : alertCount > 0
            ? 'bg-soon/15 border-soon/40 text-soon hover:bg-soon/25'
            : 'glass-2 text-muted hover:text-text'
        }`}
        title="আজকের কেয়ার তালিকা (Care Radar)"
      >
        <Bell className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Care Radar</span>
        {alertCount > 0 && (
          <span className="px-1.5 py-0.2 rounded-full bg-surface-2 text-[10px] font-mono tabular-nums font-bold">
            {alertCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 glass-modal rounded-2xl overflow-hidden z-50 border border-line-2">
          <div className="p-3.5 border-b border-line-1 flex items-center justify-between gap-2">
            <div>
              <div className="eyebrow text-accent">CARE RADAR</div>
              <div className="text-xs font-semibold text-text">আজকের কেয়ার তালিকা</div>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-bad-soft text-bad-text">
                <AlertCircle className="w-2.5 h-2.5" aria-hidden="true" />
                জরুরি: {stats.urgent}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-soon/18 text-soon">
                <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                শীঘ্রই: {stats.soon}
              </span>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-line-1">
            {topItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">
                আজ কোনো বকেয়া কেয়ার রিমাইন্ডার নেই। মাশাআল্লাহ!
              </div>
            ) : (
              topItems.map((t) => {
                const isUrgent = t.urgency === 'urgent';
                const isSoon = t.urgency === 'soon';
                const Icon = isUrgent ? AlertCircle : isSoon ? Clock : CheckCircle2;
                const statusWord = isUrgent ? 'জরুরি' : isSoon ? 'শীঘ্রই' : 'ঠিক আছে';
                const badgeCls = isUrgent
                  ? 'bg-bad-soft text-bad-text border-bad-line'
                  : isSoon
                  ? 'bg-soon/15 text-soon border-soon/35'
                  : 'bg-good-soft text-good-text border-good-line';

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openDrawer(t.contactId);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-surface-2 transition-colors flex items-center justify-between gap-2.5 group"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-medium shrink-0 ${badgeCls}`}>
                          <Icon className="w-2.5 h-2.5" aria-hidden="true" />
                          <span>{statusWord}</span>
                        </span>
                        <span className="text-xs font-semibold text-text group-hover:text-accent-strong truncate">
                          {t.memberName || 'সদস্য'}
                        </span>
                        {t.memberArea && (
                          <span className="text-[10px] text-muted truncate">· {t.memberArea}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-text/80 mt-0.5 truncate">{t.title}</div>
                      <div className="text-[10px] text-muted truncate">{t.reason}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {t.memberPhone && (
                        <Phone className="w-3 h-3 text-accent opacity-75" />
                      )}
                      <ChevronRight className="w-4 h-4 text-faint group-hover:text-accent" />
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3.5 py-2.5 border-t border-line-1 bg-surface-1">
            <StatusLegend />
          </div>
        </div>
      )}
    </div>
  );
}
