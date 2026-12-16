import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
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
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  const actionMatches = useMemo(() => {
    if (!user) return [];
    return searchMenuActions(query, {
      role: user.role,
      permissions: user.permissions,
      featureFlags,
    });
  }, [query, user, featureFlags]);

  const openSearchUI = () => {
    if (window.innerWidth < 640) {
      setMobileModalOpen(true);
      setIsOpen(true);
      setTimeout(() => mobileInputRef.current?.focus(), 40);
    } else {
      inputRef.current?.focus();
      setIsOpen(true);
    }
  };

  // Keyboard shortcut Cmd/Ctrl+K and custom mobile-friendly open event
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearchUI();
      } else if (e.key === 'Escape') {
        setIsOpen(false);
        setMobileModalOpen(false);
        inputRef.current?.blur();
        mobileInputRef.current?.blur();
      }
    };
    const handleCustomOpen = () => openSearchUI();
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('kotbari-open-global-search', handleCustomOpen);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('kotbari-open-global-search', handleCustomOpen);
    };
  }, []);

  // Close desktop dropdown on outside click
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
    if (!isOpen && !mobileModalOpen && !query.trim()) return;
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
  }, [query, isOpen, mobileModalOpen, isCoordinator]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [query, isOpen, mobileModalOpen]);

  const handleSelectAction = (action: SearchableMenuAction) => {
    setIsOpen(false);
    setMobileModalOpen(false);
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
    setMobileModalOpen(false);
    setQuery('');
    navigate(`/contacts/${id}`);
  };

  const totalOptions = actionMatches.length + (isCoordinator ? results.length : 0);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((!isOpen && !mobileModalOpen) || totalOptions === 0) return;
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

  const renderResultsList = () => (
    <>
      {/* Quick Actions & Rooms from menuConfig */}
      {actionMatches.length > 0 && (
        <div>
          <div className="px-4 py-2 text-[11px] font-semibold text-muted bg-surface-2/80 border-b border-line-1">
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
                    <div className="text-[11px] text-text/70 truncate">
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
          <div className="px-4 py-2 text-[11px] font-semibold text-muted bg-surface-2/80 border-y border-line-1">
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
                  <div
                    key={item.id}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 transition-colors group pr-3',
                      activeIndex === optionIdx ? 'bg-accent/15' : 'hover:bg-surface-2'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectMember(item.id)}
                      className="min-w-0 flex-1 text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-text group-hover:text-accent-strong transition-colors truncate">
                          {item.name}
                        </div>
                        <div className="text-xs text-text/70 flex flex-wrap items-center gap-1.5 mt-0.5">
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
                    <CareRadarBell contactId={item.id} compact />
                  </div>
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
    </>
  );

  return (
    <div ref={containerRef} data-tour="global-search-bar" className="relative shrink-0 sm:shrink sm:min-w-0 sm:flex-1 sm:w-full sm:max-w-xs xl:max-w-sm">
      {/* Compact Mobile Search Trigger (< sm) so header icons never get squeezed */}
      <button
        type="button"
        onClick={openSearchUI}
        aria-label="কী করতে চান? কাজ বা সদস্য খুঁজুন"
        title="অনুসন্ধান"
        className="sm:hidden w-10 h-10 rounded-xl bg-surface-2/85 border border-line-2 flex items-center justify-center text-text/85 hover:text-accent hover:border-accent/40 transition-colors cursor-pointer"
      >
        <Search className="w-4 h-4" />
      </button>

      {/* Desktop & Tablet Inline Search Input (>= sm) */}
      <div className="hidden sm:flex relative items-center">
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
          <kbd className="hidden md:inline-block text-[10px] font-mono text-muted px-1.5 py-0.5 border border-line-2 bg-surface-1 rounded-md">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* Desktop Search Results Dropdown */}
      {isOpen && !mobileModalOpen && (
        <div className="hidden sm:block absolute left-0 right-0 mt-2 bg-surface-solid glass-modal rounded-2xl overflow-hidden z-50 max-h-[28rem] overflow-y-auto border border-line-2 shadow-2xl">
          {renderResultsList()}
        </div>
      )}

      {/* Clean Full-Width Floating Mobile Search Modal (< sm) */}
      {mobileModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="sm:hidden fixed inset-0 z-[95] bg-scrim backdrop-blur-sm p-3 pt-4 flex flex-col"
            onClick={() => {
              setMobileModalOpen(false);
              setIsOpen(false);
            }}
          >
            <div
              className="w-full max-w-lg mx-auto bg-surface-solid rounded-2xl border border-line-2 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-2.5 border-b border-line-1 flex items-center gap-2">
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-muted absolute left-3 pointer-events-none" />
                  <input
                    ref={mobileInputRef}
                    type="text"
                    value={query}
                    onKeyDown={handleInputKeyDown}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="কী করতে চান? কাজ বা সদস্য খুঁজুন..."
                    aria-label="মোবাইল অনুসন্ধান"
                    className="w-full h-10 pl-9 pr-16 rounded-xl forest-input text-sm text-text placeholder:text-faint"
                  />
                  <div className="absolute right-1.5 flex items-center gap-0.5">
                    {loading && <Loader2 className="w-3.5 h-3.5 text-accent animate-spin mr-1" />}
                    {query && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery('');
                          mobileInputRef.current?.focus();
                        }}
                        className="p-1.5 text-muted hover:text-text rounded-lg"
                        aria-label="মুছুন"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMobileModalOpen(false);
                        setIsOpen(false);
                        window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'));
                      }}
                      className="p-1.5 rounded-lg text-accent hover:bg-accent/15"
                      aria-label="ভয়েস কমান্ড"
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileModalOpen(false);
                    setIsOpen(false);
                  }}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-surface-2 border border-line-1 text-text/80 hover:text-text flex items-center justify-center shrink-0"
                  aria-label="অনুসন্ধান বন্ধ করুন"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="overflow-y-auto flex-1">
                {renderResultsList()}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
