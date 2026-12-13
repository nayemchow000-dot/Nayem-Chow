import { Capacitor, registerPlugin } from '@capacitor/core';

export interface CompanionCategoryBreakdown {
  social: number;
  video: number;
  games: number;
  islamic: number;
  other: number;
}

export interface CompanionTopApp {
  appName: string;
  packageName?: string | null;
  minutes: number;
  category: keyof CompanionCategoryBreakdown;
}

export interface DailyUsageSnapshot {
  recordDate: string;
  minutes: number;
  pickups: number;
  categories: CompanionCategoryBreakdown;
  topApps: CompanionTopApp[];
  sourceDetail: string;
}

export interface UsageAccessPlugin {
  isGranted(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
  isIgnoringBatteryOptimizations(): Promise<{ ignoring: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
  getDailyUsage(options?: { date?: string }): Promise<DailyUsageSnapshot>;
  configureSync(options: {
    apiBaseUrl: string;
    token: string;
    enabled: boolean;
  }): Promise<{ saved: boolean }>;
  syncNow(): Promise<{ synced: boolean; statusCode?: number; message?: string }>;
}

const NativeUsageAccess = registerPlugin<UsageAccessPlugin>('UsageAccess');

function getTodayDhakaStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export const UsageAccess: UsageAccessPlugin = {
  async isGranted() {
    if (!Capacitor.isNativePlatform()) {
      return { granted: false };
    }
    return NativeUsageAccess.isGranted();
  },
  async openSettings() {
    if (!Capacitor.isNativePlatform()) return;
    return NativeUsageAccess.openSettings();
  },
  async isIgnoringBatteryOptimizations() {
    if (!Capacitor.isNativePlatform()) {
      return { ignoring: true };
    }
    return NativeUsageAccess.isIgnoringBatteryOptimizations();
  },
  async requestIgnoreBatteryOptimizations() {
    if (!Capacitor.isNativePlatform()) return;
    return NativeUsageAccess.requestIgnoreBatteryOptimizations();
  },
  async getDailyUsage(options) {
    if (!Capacitor.isNativePlatform()) {
      return {
        recordDate: options?.date || getTodayDhakaStr(),
        minutes: 0,
        pickups: 0,
        categories: { social: 0, video: 0, games: 0, islamic: 0, other: 0 },
        topApps: [],
        sourceDetail: 'web_preview_unavailable',
      };
    }
    return NativeUsageAccess.getDailyUsage(options);
  },
  async configureSync(options) {
    if (!Capacitor.isNativePlatform()) {
      return { saved: true };
    }
    return NativeUsageAccess.configureSync(options);
  },
  async syncNow() {
    if (!Capacitor.isNativePlatform()) {
      return {
        synced: false,
        message: 'শুধুমাত্র Android ডিভাইসে UsageStats সিংক চালু হয়।',
      };
    }
    return NativeUsageAccess.syncNow();
  },
};
