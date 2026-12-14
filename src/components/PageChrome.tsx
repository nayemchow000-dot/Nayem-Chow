import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCareRadar } from '../contexts/CareRadarContext';
import { useTour } from '../tour/TourProvider';
import { getBreadcrumbs, getPageActionBar, type PageActionChip } from '../lib/menuConfig';
import { cn } from '../lib/utils';

interface PageChromeProps {
  extraBreadcrumb?: string | null;
  onPageAction?: (actionId: string) => void;
  className?: string;
}

export default function PageChrome({ extraBreadcrumb, onPageAction, className }: PageChromeProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, featureFlags } = useAuth();
  const { openQuickRadar } = useCareRadar();
  const { startTour } = useTour();

  if (!user) return null;

  const authCtx = {
    role: user.role,
    permissions: user.permissions,
    featureFlags,
  };

  const breadcrumbs = getBreadcrumbs(location.pathname, location.search, extraBreadcrumb);
  const actionBar = getPageActionBar(location.pathname, authCtx);

  const handleAction = (chip: PageActionChip) => {
    if (chip.actionEvent === 'open_care_drawer') {
      openQuickRadar();
      return;
    }
    if (chip.actionEvent === 'open_voice_center') {
      window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'));
      return;
    }
    if (chip.actionEvent === 'open_followup_modal') {
      window.dispatchEvent(new CustomEvent('kotbari-open-followup-modal'));
      return;
    }
    if (chip.actionEvent === 'start_tour') {
      startTour();
      return;
    }
    if (onPageAction && (chip.actionEvent === 'page_new' || chip.actionEvent === 'page_filter' || chip.actionEvent === 'page_import' || chip.actionEvent === 'page_voice')) {
      onPageAction(chip.id);
      return;
    }
    if (chip.route) {
      navigate(chip.route);
    }
  };

  return (
    <div className={cn('space-y-2.5 mb-4 no-print', className)}>
      {/* Breadcrumb */}
      {breadcrumbs.length > 1 && (
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.label}-${idx}`}>
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-faint shrink-0" />}
                {crumb.route && !isLast ? (
                  <Link
                    to={crumb.route}
                    className="hover:text-accent-strong transition-colors font-medium"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={cn(isLast ? 'text-text font-semibold' : '')}>{crumb.label}</span>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      )}

      {/* Page Action Bar */}
      {actionBar && (
        <div
          data-tour="page-action-bar"
          className="glass-2 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center gap-2 border border-line-1"
        >
          <span className="text-xs font-medium text-muted shrink-0 mr-1">
            এখানে আপনি করতে পারবেন:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {actionBar.actions.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => handleAction(chip)}
                className={cn(
                  'min-h-[34px] px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap',
                  chip.variant === 'accent'
                    ? 'bg-accent text-bg hover:bg-accent-strong shadow-sm font-semibold'
                    : 'bg-surface-2 hover:bg-surface-3 text-text border border-line-2 hover:border-accent/40'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
