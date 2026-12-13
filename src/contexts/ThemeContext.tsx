import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { apiFetch } from '../lib/api';

export type ThemeChoice = 'forest' | 'ivory' | 'orchid';
export type ThemePreference = ThemeChoice | 'auto';
export type TextScale = 'sm' | 'md' | 'lg';

export interface ThemeOptionMeta {
  id: ThemePreference;
  labelBn: string;
  shortBn: string;
  descBn: string;
  swatchBg: string;
  swatchAccent: string;
}

export const THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: 'forest',
    labelBn: 'মিডনাইট ফরেস্ট',
    shortBn: 'ফরেস্ট',
    descBn: 'গভীর ডার্ক গ্লাস',
    swatchBg: '#050807',
    swatchAccent: '#34D399',
  },
  {
    id: 'ivory',
    labelBn: 'ক্লিন আইভরি',
    shortBn: 'আইভরি',
    descBn: 'উষ্ণ সলিড লাইট',
    swatchBg: '#F7F5F0',
    swatchAccent: '#047857',
  },
  {
    id: 'orchid',
    labelBn: 'সফট অর্কিড',
    shortBn: 'অর্কিড',
    descBn: 'স্নিগ্ধ বেগুনি লাইট',
    swatchBg: '#F5F1FA',
    swatchAccent: '#6D28D9',
  },
  {
    id: 'auto',
    labelBn: 'সিস্টেম অটো',
    shortBn: 'অটো',
    descBn: 'ডিভাইস অনুযায়ী',
    swatchBg: '#050807',
    swatchAccent: '#F7F5F0',
  },
];

export interface ThemePalette {
  bg: string;
  surfaceSolid: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  accentStrong: string;
  accentDeep: string;
  soon: string;
  copper: string;
  gold: string;
  good: string;
  bad: string;
  chartGrid: string;
  chartAxis: string;
  tooltipBg: string;
  tooltipBorder: string;
  isDark: boolean;
}

const PALETTES: Record<ThemeChoice, ThemePalette> = {
  forest: {
    bg: '#050807',
    surfaceSolid: '#0A1210',
    text: '#EDF4F0',
    muted: '#93ABA1',
    faint: '#7F968D',
    accent: '#34D399',
    accentStrong: '#B6F5D8',
    accentDeep: '#0E9F6E',
    soon: '#F4A85E',
    copper: '#DD7B3C',
    gold: '#E8CD92',
    good: '#34D399',
    bad: '#FB7185',
    chartGrid: 'rgba(255, 255, 255, 0.08)',
    chartAxis: '#93ABA1',
    tooltipBg: 'rgba(10, 18, 16, 0.96)',
    tooltipBorder: 'rgba(255, 255, 255, 0.16)',
    isDark: true,
  },
  ivory: {
    bg: '#F7F5F0',
    surfaceSolid: '#FFFFFF',
    text: '#13221B',
    muted: '#42584E',
    faint: '#53665D',
    accent: '#047857',
    accentStrong: '#065F46',
    accentDeep: '#064E3B',
    soon: '#B45309',
    copper: '#C2410C',
    gold: '#854D0E',
    good: '#047857',
    bad: '#BE123C',
    chartGrid: 'rgba(19, 34, 27, 0.10)',
    chartAxis: '#42584E',
    tooltipBg: '#FFFFFF',
    tooltipBorder: 'rgba(19, 34, 27, 0.16)',
    isDark: false,
  },
  orchid: {
    bg: '#F5F1FA',
    surfaceSolid: '#FFFFFF',
    text: '#231433',
    muted: '#534168',
    faint: '#635178',
    accent: '#6D28D9',
    accentStrong: '#5B21B6',
    accentDeep: '#4C1D95',
    soon: '#B45309',
    copper: '#C2410C',
    gold: '#854D0E',
    good: '#047857',
    bad: '#BE123C',
    chartGrid: 'rgba(35, 20, 51, 0.10)',
    chartAxis: '#534168',
    tooltipBg: '#FFFFFF',
    tooltipBorder: 'rgba(35, 20, 51, 0.16)',
    isDark: false,
  },
};

const THEME_PREF_KEY = 'kotbari_theme_pref';
const TEXT_SCALE_KEY = 'kotbari_text_scale';
const LEGACY_THEME_KEY = 'kotbari_app_theme';

function isValidThemePref(v: unknown): v is ThemePreference {
  return v === 'forest' || v === 'ivory' || v === 'orchid' || v === 'auto';
}

function isValidTextScale(v: unknown): v is TextScale {
  return v === 'sm' || v === 'md' || v === 'lg';
}

function readSystemPrefersLight(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: light)').matches;
}

function resolveThemeChoice(pref: ThemePreference, systemLight: boolean): ThemeChoice {
  if (pref === 'auto') {
    return systemLight ? 'ivory' : 'forest';
  }
  return pref;
}

function readStoredThemePref(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_PREF_KEY);
    if (isValidThemePref(saved)) return saved;
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'light') return 'ivory';
    if (legacy === 'dark') return 'forest';
  } catch {
    // ignore
  }
  return 'forest';
}

function readStoredTextScale(): TextScale {
  try {
    const saved = localStorage.getItem(TEXT_SCALE_KEY);
    if (isValidTextScale(saved)) return saved;
  } catch {
    // ignore
  }
  return 'md';
}

function applyDomTheme(resolved: ThemeChoice, scale: TextScale) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.textScale = scale;
  root.classList.remove('theme-light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute(
      'content',
      resolved === 'ivory' ? '#F7F5F0' : resolved === 'orchid' ? '#F5F1FA' : '#050807'
    );
  }
}

interface ThemeContextValue {
  themePref: ThemePreference;
  resolvedTheme: ThemeChoice;
  textScale: TextScale;
  palette: ThemePalette;
  needsFirstLoginPrompt: boolean;
  setThemePref: (pref: ThemePreference) => void;
  setTextScale: (scale: TextScale) => void;
  dismissFirstLoginPrompt: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();

  const [themePref, setThemePrefState] = useState<ThemePreference>(() => readStoredThemePref());
  const [textScale, setTextScaleState] = useState<TextScale>(() => readStoredTextScale());
  const [systemLight, setSystemLight] = useState<boolean>(() => readSystemPrefersLight());
  const [promptDismissed, setPromptDismissed] = useState<boolean>(false);

  const resolvedTheme = useMemo(
    () => resolveThemeChoice(themePref, systemLight),
    [themePref, systemLight]
  );

  // Sync system prefers-color-scheme listener
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (e: MediaQueryListEvent) => setSystemLight(e.matches);
    setSystemLight(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Sync DOM attributes whenever resolvedTheme or textScale changes
  useEffect(() => {
    applyDomTheme(resolvedTheme, textScale);
  }, [resolvedTheme, textScale]);

  // Sync user's DB preferences when signed-in user loads/changes
  useEffect(() => {
    if (!user) {
      setPromptDismissed(false);
      return;
    }
    if (isValidThemePref(user.themePreference)) {
      setThemePrefState(user.themePreference);
      try {
        localStorage.setItem(THEME_PREF_KEY, user.themePreference);
      } catch {}
    }
    if (isValidTextScale(user.textScale)) {
      setTextScaleState(user.textScale);
      try {
        localStorage.setItem(TEXT_SCALE_KEY, user.textScale);
      } catch {}
    }
    try {
      const dismissed = localStorage.getItem(`kotbari_theme_prompt_dismissed_${user.id}`);
      setPromptDismissed(dismissed === '1' || Boolean(user.themePreference));
    } catch {
      setPromptDismissed(Boolean(user.themePreference));
    }
  }, [user?.id, user?.themePreference, user?.textScale]);

  const persistToServer = useCallback(
    async (payload: { themePreference?: ThemePreference; textScale?: TextScale }) => {
      if (!token && !localStorage.getItem('kotbari_auth_token')) return;
      try {
        await apiFetch('/api/me/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        // localStorage already updated immediately; ignore network blip
      }
    },
    [token]
  );

  const dismissFirstLoginPrompt = useCallback(() => {
    setPromptDismissed(true);
    if (user?.id) {
      try {
        localStorage.setItem(`kotbari_theme_prompt_dismissed_${user.id}`, '1');
      } catch {}
    }
  }, [user?.id]);

  const setThemePref = useCallback(
    (pref: ThemePreference) => {
      if (!isValidThemePref(pref)) return;
      setThemePrefState(pref);
      try {
        localStorage.setItem(THEME_PREF_KEY, pref);
        localStorage.setItem(
          LEGACY_THEME_KEY,
          resolveThemeChoice(pref, readSystemPrefersLight()) === 'forest' ? 'dark' : 'light'
        );
      } catch {}
      dismissFirstLoginPrompt();
      void persistToServer({ themePreference: pref });
    },
    [dismissFirstLoginPrompt, persistToServer]
  );

  const setTextScale = useCallback(
    (scale: TextScale) => {
      if (!isValidTextScale(scale)) return;
      setTextScaleState(scale);
      try {
        localStorage.setItem(TEXT_SCALE_KEY, scale);
      } catch {}
      void persistToServer({ textScale: scale });
    },
    [persistToServer]
  );

  // Listen to voice command theme events
  useEffect(() => {
    const onVoiceTheme = (e: Event) => {
      const next = (e as CustomEvent).detail;
      if (isValidThemePref(next)) {
        setThemePref(next);
      } else if (next === 'light') {
        setThemePref('ivory');
      } else if (next === 'dark') {
        setThemePref('forest');
      }
    };
    window.addEventListener('app-theme-changed', onVoiceTheme);
    return () => window.removeEventListener('app-theme-changed', onVoiceTheme);
  }, [setThemePref]);

  const needsFirstLoginPrompt = Boolean(user && !user.themePreference && !promptDismissed);

  const value: ThemeContextValue = {
    themePref,
    resolvedTheme,
    textScale,
    palette: PALETTES[resolvedTheme],
    needsFirstLoginPrompt,
    setThemePref,
    setTextScale,
    dismissFirstLoginPrompt,
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}

export function useThemePalette(): ThemePalette {
  const { palette } = useTheme();
  return palette;
}
