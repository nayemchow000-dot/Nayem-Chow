import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Search, X, ArrowRight, Loader2, Mic } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useCareRadar } from '../contexts/CareRadarContext';
import { useTour } from '../tour/TourProvider';
import { searchMenuActions, type SearchableMenuAction } from '../lib/menuConfig';
import { renderMenuIcon } from './QuickAddMenu';
import CareRadarBell from './CareRadarBell';
import { cn } from '../lib/utils';

interface SearchResult {
  id: string;
  name: string;
  area?: string | null;
  phone?: string | null;
  currentStage: number;
  stageName: string;
  priorityLevel: string;
  categories: string[];
}

export default function GlobalSearchBar() {
  const navigate = useNavigate();
  const { user, isCoordinator, featureFlags } = useAuth();
  const { openQuickRadar } = useCareRadar();
  const { startTour } = useTour();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const actionMatches = useMemo(() => {
    if (!user) return [];
    return searchMenuActions(query, {
      role: user.role,
      permissions: user.permissions,
      featureFlags,
    });
  }, [query, user, featureFlags]);

  // Keyboard shortcut Cmd/Ctrl+K or '/'
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced member/category search fetch (coordinators only)
  useEffect(() => {
    if (!isCoordinator) {
      setResults([]);
      return;
    }
    if (!isOpen && !query.trim()) return;
    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        const res = await apiFetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setResults(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, isOpen, isCoordinator]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [query, isOpen]);

  const handleSelectAction = (action: SearchableMenuAction) => {
    setIsOpen(false);
    setQuery('');
    if (action.actionEvent === 'open_care_drawer') {
      openQuickRadar();
    } else if (action.actionEvent === 'open_voice_center') {
      window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'));
    } else if (action.actionEvent === 'open_followup_modal') {
      window.dispatchEvent(new CustomEvent('kotbari-open-followup-modal'));
    } else if (action.actionEvent === 'start_tour') {
      startTour();
    } else if (action.route) {
      navigate(action.route);
    }
  };

  const handleSelectMember = (id: string) => {
    setIsOpen(false);
    setQuery('');
    navigate(`/contacts/${id}`);
  };

  const totalOptions = actionMatches.length + (isCoordinator ? results.length : 0);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || totalOptions === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalOptions);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      if (activeIndex < actionMatches.length) {
        handleSelectAction(actionMatches[activeIndex]);
      } else {
        const member = results[activeIndex - actionMatches.length];
        if (member) handleSelectMember(member.id);
      }
    }
  };

  return (
    <div ref={containerRef} data-tour="global-search-bar" className="relative w-full max-w-md">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-muted absolute left-3.5 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleInputKeyDown}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder="কী করতে চান? কাজ বা সদস্য খুঁজুন..."
          aria-label="কী করতে চান? কাজ, সদস্য বা ক্যাটাগরি খুঁজুন"
          className="w-full h-10 pl-10 pr-24 rounded-xl forest-input text-xs sm:text-sm text-text placeholder:text-faint transition-all"
        />
        <div className="absolute right-2 flex items-center gap-1">
          {loading && <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" />}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1 text-muted hover:text-text rounded transition-colors"
              aria-label="অনুসন্ধান মুছুন"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'));
            }}
            title="ভয়েসে বলুন"
            aria-label="ভয়েস কমান্ড"
            className="p-1.5 rounded-lg text-accent hover:bg-accent/15 transition-colors cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
          </button>
          <kbd className="hidden sm:inline-block text-[10px] font-mono text-muted px-1.5 py-0.5 border border-line-2 bg-surface-1 rounded-md">
            ⌘K
          </kbd>
        </div>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-2 glass-modal rounded-2xl overflow-hidden z-50 max-h-[28rem] overflow-y-auto border border-line-2 shadow-2xl">
          {/* Quick Actions & Rooms from menuConfig */}
          {actionMatches.length > 0 && (
            <div>
              <div className="px-4 py-2 text-[11px] font-semibold text-muted bg-surface-2/60 border-b border-line-1">
                {query.trim() ? 'কাজ ও মেনু' : 'দ্রুত কাজ (কী করতে চান?)'}
              </div>
              <div className="divide-y divide-line-1">
                {actionMatches.map((act, idx) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => handleSelectAction(act)}
                    className={cn(
                      'w-full text-left px-4 py-2.5 transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                      activeIndex === idx ? 'bg-accent/15' : 'hover:bg-surface-2'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-accent/14 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                        {renderMenuIcon(act.iconName, 'w-3.5 h-3.5')}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-text group-hover:text-accent-strong truncate">
                          {act.titleBn}
                        </div>
                        <div className="text-[11px] text-muted truncate">
                          {act.groupLabel} · {act.subtitleBn}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-faint group-hover:text-accent shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Member & Category Search Results for Coordinators */}
          {isCoordinator && (
            <div>
              <div className="px-4 py-2 text-[11px] font-semibold text-muted bg-surface-2/60 border-y border-line-1">
                সদস্য ও ক্যাটাগরি
              </div>
              {loading && results.length === 0 ? (
                <div className="p-4 text-xs text-muted text-center">সদস্য খোঁজা হচ্ছে...</div>
              ) : results.length === 0 ? (
                <div className="p-4 text-xs text-muted text-center">
                  {actionMatches.length === 0
                    ? 'কোনো কাজ, সদস্য বা ক্যাটাগরি পাওয়া যায়নি'
                    : 'এই নামে কোনো সদস্য পাওয়া যায়নি'}
                </div>
              ) : (
                <div className="divide-y divide-line-1">
                  {results.map((item, idx) => {
                    const optionIdx = actionMatches.length + idx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectMember(item.id)}
                        className={cn(
                          'w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                          activeIndex === optionIdx ? 'bg-accent/15' : 'hover:bg-surface-2'
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-text group-hover:text-accent-strong transition-colors truncate flex items-center gap-2">
                            <span className="truncate">{item.name}</span>
                            <CareRadarBell contactId={item.id} compact />
                          </div>
                          <div className="text-xs text-muted flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="tabular-nums">স্টেজ {item.currentStage}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{item.stageName}</span>
                            {item.area && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{item.area}</span>
                              </>
                            )}
                          </div>
                          {item.categories.length > 0 && (
                            <div className="text-[11px] text-accent mt-1 truncate">
                              {item.categories.join(' · ')}
                            </div>
                          )}
                        </div>
                        <ArrowRight className="w-4 h-4 text-faint group-hover:text-accent shrink-0 transition-colors" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {!isCoordinator && actionMatches.length === 0 && (
            <div className="p-4 text-xs text-muted text-center">
              এই নামে কোনো কাজ বা মেনু পাওয়া যায়নি
            </div>
          )}
        </div>
      )}
    </div>
  );
}
