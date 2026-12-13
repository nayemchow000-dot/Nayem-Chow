import React from 'react';
import { CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';

export function StatusLegend({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 text-[11px] text-muted',
        className
      )}
      aria-label="রঙের অর্থ"
    >
      <span className="font-semibold text-text">রঙের অর্থ:</span>
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-good-soft border border-good-line text-good-text font-medium">
        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>সবুজ ঠিক আছে</span>
      </span>
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-soon/15 border border-soon/35 text-soon font-medium">
        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>হলুদ শীঘ্রই</span>
      </span>
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-bad-soft border border-bad-line text-bad-text font-medium">
        <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>লাল জরুরি</span>
      </span>
    </div>
  );
}
