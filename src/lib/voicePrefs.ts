export interface VoicePreferences {
  livePreviewEnabled: boolean;
  spokenReplyEnabled: boolean;
  vadAutoStopForNotes: boolean;
}

const VOICE_PREFS_KEY = 'kotbari_voice_prefs_v1';
const THEME_PREF_KEY = 'kotbari_theme_pref';
const LEGACY_THEME_KEY = 'kotbari_app_theme';

export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

export function getVoicePreferences(): VoicePreferences {
  const defaults: VoicePreferences = {
    livePreviewEnabled: false, // Always default OFF (especially Android Chrome) so Gemini stays primary
    spokenReplyEnabled: true,
    vadAutoStopForNotes: false,
  };
  try {
    const raw = localStorage.getItem(VOICE_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      livePreviewEnabled: isAndroidBrowser() ? Boolean(parsed.livePreviewEnabled && parsed.androidExplicitLive) : Boolean(parsed.livePreviewEnabled),
      spokenReplyEnabled: parsed.spokenReplyEnabled !== false,
      vadAutoStopForNotes: Boolean(parsed.vadAutoStopForNotes),
    };
  } catch {
    return defaults;
  }
}

export function saveVoicePreferences(next: Partial<VoicePreferences>): VoicePreferences {
  const current = getVoicePreferences();
  const merged: VoicePreferences = { ...current, ...next };
  try {
    localStorage.setItem(
      VOICE_PREFS_KEY,
      JSON.stringify({
        ...merged,
        androidExplicitLive: isAndroidBrowser() ? merged.livePreviewEnabled : undefined,
      })
    );
    window.dispatchEvent(new CustomEvent('voice-prefs-changed', { detail: merged }));
  } catch {
    // ignore storage errors
  }
  return merged;
}

export type VoiceThemeTarget = 'forest' | 'ivory' | 'orchid' | 'auto' | 'dark' | 'light';

export function getAppTheme(): 'forest' | 'ivory' | 'orchid' | 'auto' {
  try {
    const pref = localStorage.getItem(THEME_PREF_KEY);
    if (pref === 'forest' || pref === 'ivory' || pref === 'orchid' || pref === 'auto') {
      return pref;
    }
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    return legacy === 'light' ? 'ivory' : 'forest';
  } catch {
    return 'forest';
  }
}

export function applyAppTheme(theme: VoiceThemeTarget): 'forest' | 'ivory' | 'orchid' | 'auto' {
  const normalized: 'forest' | 'ivory' | 'orchid' | 'auto' =
    theme === 'ivory' || theme === 'light'
      ? 'ivory'
      : theme === 'orchid'
      ? 'orchid'
      : theme === 'auto'
      ? 'auto'
      : 'forest';

  const resolved: 'forest' | 'ivory' | 'orchid' =
    normalized === 'auto'
      ? (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches
          ? 'ivory'
          : 'forest')
      : normalized;

  try {
    localStorage.setItem(THEME_PREF_KEY, normalized);
    localStorage.setItem(LEGACY_THEME_KEY, resolved === 'forest' ? 'dark' : 'light');
  } catch {
    // ignore
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.classList.remove('theme-light');
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app-theme-changed', { detail: normalized }));
  }
  return normalized;
}
