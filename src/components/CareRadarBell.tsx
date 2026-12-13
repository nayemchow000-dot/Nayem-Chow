import React from 'react';
import { Bell, AlertCircle, Clock, CheckCircle2 } from 'lucide-react';
import { useCareRadar } from '../contexts/CareRadarContext';
import { cn } from '../lib/utils';

interface CareRadarBellProps {
  contactId: string;
  compact?: boolean;
  className?: string;
}

export default function CareRadarBell({ contactId, compact = false, className }: CareRadarBellProps) {
  const { enabled, summaries, openDrawer } = useCareRadar();

  if (!enabled) return null;

  const summary = summaries[contactId];
  const urgency = summary?.urgency || 'ok';
  const count = summary?.openTaskCount || 0;

  if (compact && count === 0) {
    return null;
  }

  const badgeStyle =
    urgency === 'urgent'
      ? 'bg-bad-soft text-bad-text border-bad-line hover:bg-bad-soft'
      : urgency === 'soon'
      ? 'bg-soon/18 text-soon border-soon/45 hover:bg-soon/28'
      : 'bg-good-soft text-good-text border-good-line hover:bg-good-soft';

  const shortWord =
    urgency === 'urgent'
      ? 'জরুরি'
      : urgency === 'soon'
      ? 'শীঘ্রই'
      : 'ঠিক আছে';

  const label =
    urgency === 'urgent'
      ? 'জরুরি কেয়ার প্রয়োজন'
      : urgency === 'soon'
      ? 'শীঘ্রই খোঁজ নিন'
      : 'স্বাভাবিক অবস্থা';

  const StatusIcon =
    urgency === 'urgent' ? AlertCircle : urgency === 'soon' ? Clock : CheckCircle2;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openDrawer(contactId);
      }}
      title={`Care Radar: ${label}${count > 0 ? ` (${count}টি ধাপ)` : ''}`}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border transition-all cursor-pointer shrink-0',
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]',
        badgeStyle,
        className
      )}
    >
      <StatusIcon className={cn(compact ? 'w-3 h-3' : 'w-3.5 h-3.5')} aria-hidden="true" />
      <span className="font-medium">{shortWord}</span>
      {count > 0 && <span className="font-mono font-semibold tabular-nums">({count})</span>}
    </button>
  );
}
