import React, { useState } from 'react';
import { Check, Palette, Sparkles, X } from 'lucide-react';
import {
  useTheme,
  THEME_OPTIONS,
  type ThemePreference,
  type TextScale,
} from '../contexts/ThemeContext';
import { cn } from '../lib/utils';

function TwoToneSwatch({
  bg,
  accent,
  size = 'sm',
}: {
  bg: string;
  accent: string;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'md' ? 'w-5 h-5' : 'w-3.5 h-3.5';
  return (
    <span
      className={cn(
        dim,
        'rounded-full inline-block shrink-0 border border-line-2 shadow-inner'
      )}
      style={{
        background: `linear-gradient(135deg, ${bg} 50%, ${accent} 50%)`,
      }}
      aria-hidden="true"
    />
  );
}

const SCALE_ITEMS: Array<{ value: TextScale; label: string; title: string }> = [
  { value: 'sm', label: 'A−', title: 'ছোট লেখা (14px)' },
  { value: 'md', label: 'A', title: 'সাধারণ লেখা (16px)' },
  { value: 'lg', label: 'A+', title: 'বড় লেখা (18px)' },
];

export function ThemeSwitcher({ showScaleOnDesktop = true }: { showScaleOnDesktop?: boolean }) {
  const { themePref, resolvedTheme, textScale, setThemePref, setTextScale } = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);

  const activeMeta =
    THEME_OPTIONS.find((t) => t.id === themePref) || THEME_OPTIONS[0];
  const resolvedMeta =
    THEME_OPTIONS.find((t) => t.id === resolvedTheme) || THEME_OPTIONS[0];

  return (
    <>
      {/* Desktop Segmented Theme Picker + Text Scale */}
      <div data-tour="theme-switcher" className="hidden md:flex items-center gap-1.5 shrink-0">
        <div
          role="group"
          aria-label="থিম নির্বাচন"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-surface-1 border border-line-1"
        >
          {THEME_OPTIONS.map((opt) => {
            const active = themePref === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setThemePref(opt.id)}
                aria-pressed={active}
                title={`${opt.labelBn} — ${opt.descBn}`}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-medium transition-all cursor-pointer',
                  active
                    ? 'bg-accent text-accent-ink shadow-sm'
                    : 'text-muted hover:text-text hover:bg-surface-2'
                )}
              >
                <TwoToneSwatch bg={opt.swatchBg} accent={opt.swatchAccent} />
                <span className="hidden 2xl:inline">{opt.shortBn}</span>
              </button>
            );
          })}
        </div>

        {showScaleOnDesktop && (
          <div
            role="group"
            aria-label="লেখার আকার"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-surface-1 border border-line-1"
          >
            {SCALE_ITEMS.map((item) => {
              const active = textScale === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTextScale(item.value)}
                  aria-pressed={active}
                  title={item.title}
                  className={cn(
                    'px-2 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer',
                    active
                      ? 'bg-accent/18 text-accent-strong border border-accent/35'
                      : 'text-muted hover:text-text hover:bg-surface-2 border border-transparent'
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mobile Compact Trigger Button */}
      <button
        type="button"
        data-tour="theme-switcher"
        onClick={() => setSheetOpen(true)}
        aria-label="থিম ও লেখার আকার"
        title="থিম ও লেখার আকার পরিবর্তন"
        className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-surface-1 border border-line-1 text-text hover:bg-surface-2 transition-colors shrink-0"
      >
        <TwoToneSwatch
          bg={themePref === 'auto' ? resolvedMeta.swatchBg : activeMeta.swatchBg}
          accent={themePref === 'auto' ? resolvedMeta.swatchAccent : activeMeta.swatchAccent}
        />
        <Palette className="w-3.5 h-3.5 text-accent" />
      </button>

      {/* Mobile Bottom Sheet Picker */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="থিম ও টেক্সট সাইজ"
        >
          <div
            className="fixed inset-0 bg-scrim"
            onClick={() => setSheetOpen(false)}
          />
          <div className="relative z-10 w-full glass-modal rounded-t-[24px] p-5 pb-7 space-y-4 border-t border-line-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="eyebrow">APPEARANCE</div>
                <h3 className="text-base font-semibold text-text">থিম ও লেখার আকার</h3>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="p-2 rounded-xl text-muted hover:text-text hover:bg-surface-2"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {THEME_OPTIONS.map((opt) => {
                const active = themePref === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setThemePref(opt.id)}
                    aria-pressed={active}
                    className={cn(
                      'p-3 rounded-2xl border text-left transition-all flex items-start gap-2.5',
                      active
                        ? 'border-accent bg-accent/14'
                        : 'border-line-1 bg-surface-1 hover:bg-surface-2'
                    )}
                  >
                    <TwoToneSwatch bg={opt.swatchBg} accent={opt.swatchAccent} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-text flex items-center justify-between gap-1">
                        <span className="truncate">{opt.labelBn}</span>
                        {active && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">{opt.descBn}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-1">
              <div className="text-xs font-medium text-muted mb-2">লেখার আকার (Text Scale)</div>
              <div className="grid grid-cols-3 gap-2">
                {SCALE_ITEMS.map((item) => {
                  const active = textScale === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setTextScale(item.value)}
                      aria-pressed={active}
                      className={cn(
                        'py-2.5 rounded-xl border text-xs font-semibold transition-all',
                        active
                          ? 'bg-accent text-accent-ink border-accent'
                          : 'bg-surface-1 text-text border-line-1 hover:bg-surface-2'
                      )}
                    >
                      {item.label} · {item.value === 'sm' ? 'ছোট' : item.value === 'lg' ? 'বড়' : 'সাধারণ'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function FirstLoginThemePrompt() {
  const {
    needsFirstLoginPrompt,
    themePref,
    setThemePref,
    dismissFirstLoginPrompt,
  } = useTheme();

  if (!needsFirstLoginPrompt) return null;

  return (
    <div
      role="region"
      aria-label="প্রথম লগইনে থিম পছন্দ"
      className="mb-4 glass rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-accent/35 no-print"
    >
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-accent/15 border border-accent/35 flex items-center justify-center text-accent shrink-0">
          <Sparkles className="w-4 h-4" />
        </div>
        <div>
          <div className="text-xs font-semibold text-text">আপনার পছন্দের থিম বেছে নিন</div>
          <p className="text-[11px] text-muted mt-0.5">
            একবার পছন্দ করলে আপনার সব ডিভাইসে এই থিম সংরক্ষিত থাকবে।
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {THEME_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setThemePref(opt.id as ThemePreference)}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-medium transition-all cursor-pointer',
              themePref === opt.id
                ? 'bg-accent text-accent-ink border-accent'
                : 'bg-surface-1 border-line-1 text-text hover:bg-surface-2'
            )}
          >
            <TwoToneSwatch bg={opt.swatchBg} accent={opt.swatchAccent} />
            <span>{opt.shortBn}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={dismissFirstLoginPrompt}
          className="px-2.5 py-1.5 rounded-full text-[11px] text-muted hover:text-text hover:bg-surface-2 transition-colors"
        >
          পরে
        </button>
      </div>
    </div>
  );
}
