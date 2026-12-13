import { db } from '../db/db';
import {
  memberScreenTimeRecords,
  memberScreenTimeLog,
  memberSharingSettings,
} from '../db/schema';
import { and, eq } from 'drizzle-orm';
import type {
  ScreenTimeCategories,
  ScreenTimeCategoryKey,
  ScreenTimeDataSource,
  ScreenTimeDetailLevel,
  ScreenTimeTopApp,
} from '../types';

export const SCREEN_TIME_SOURCE_RANK: Record<string, number> = {
  companion_sync: 3,
  android_usage_access: 3,
  ios_screen_time: 3,
  screenshot: 2,
  manual: 1,
};

export function getScreenTimeSourceRank(source?: string | null): number {
  return SCREEN_TIME_SOURCE_RANK[String(source || 'manual')] ?? 1;
}

export const CATEGORY_LABELS_BN: Record<ScreenTimeCategoryKey, string> = {
  social: 'সোশ্যাল',
  video: 'ভিডিও',
  games: 'গেম',
  islamic: 'ইসলামিক',
  other: 'অন্যান্য',
};

const VALID_CATEGORY_KEYS: ScreenTimeCategoryKey[] = ['social', 'video', 'games', 'islamic', 'other'];

export function categorizeAppName(appOrPackage: string): ScreenTimeCategoryKey {
  const s = String(appOrPackage || '').toLowerCase();
  if (
    /quran|muslim|hadith|athan|adhan|prayer|namaz|deen|islam|dua|sunnah|altaqwa|hisnul|alquran|greentech|tawhid|dawateislami|zakir|কুরআন|কোরআন|হাদিস|নামাজ|দোয়া|ইসলাম|মুসলিম/.test(
      s
    )
  ) {
    return 'islamic';
  }
  if (
    /youtube|tiktok|netflix|reels|vimeo|twitch|dailymotion|bongo|chorki|hoichoi|toffee|mxplayer|vlc|video|ইউটিউব|টিকটক|ভিডিও/.test(
      s
    )
  ) {
    return 'video';
  }
  if (
    /facebook|fb|instagram|whatsapp|messenger|telegram|snapchat|twitter|x\.com|reddit|discord|imo|viber|linkedin|threads|pinterest|social|ফেসবুক|হোয়াটসঅ্যাপ|ইনস্টাগ্রাম|মেসেঞ্জার|টেলিগ্রাম|ইমো/.test(
      s
    )
  ) {
    return 'social';
  }
  if (
    /pubg|free fire|freefire|clash|candy|roblox|minecraft|ludo|chess|fifa|efootball|pes|cod|call of duty|mobile legends|game|play|গেম|লুডু|পাবজি/.test(
      s
    )
  ) {
    return 'games';
  }
  return 'other';
}

export function sanitizeCategories(raw: any): ScreenTimeCategories | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: ScreenTimeCategories = {};
  let hasAny = false;
  for (const key of VALID_CATEGORY_KEYS) {
    const val = Number((raw as any)[key]);
    if (Number.isFinite(val) && val >= 0) {
      out[key] = Math.min(1440, Math.round(val));
      hasAny = true;
    }
  }
  return hasAny ? out : null;
}

export function sanitizeTopApps(raw: any): ScreenTimeTopApp[] | null {
  if (!Array.isArray(raw)) return null;
  const cleaned: ScreenTimeTopApp[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const appName = String(item.appName || item.name || '').trim().slice(0, 80);
    const minutes = Number(item.minutes);
    if (!appName || !Number.isFinite(minutes) || minutes < 0) continue;
    const catRaw = String(item.category || '').toLowerCase();
    const category: ScreenTimeCategoryKey = VALID_CATEGORY_KEYS.includes(catRaw as ScreenTimeCategoryKey)
      ? (catRaw as ScreenTimeCategoryKey)
      : categorizeAppName(`${appName} ${item.packageName || ''}`);
    cleaned.push({
      appName,
      packageName: item.packageName ? String(item.packageName).trim().slice(0, 120) : null,
      minutes: Math.min(1440, Math.round(minutes)),
      category,
    });
  }
  return cleaned.length > 0 ? cleaned.sort((a, b) => b.minutes - a.minutes) : null;
}

export function deriveCategoriesFromApps(
  apps: ScreenTimeTopApp[] | null,
  explicitCategories?: ScreenTimeCategories | null
): ScreenTimeCategories | null {
  if (explicitCategories) return explicitCategories;
  if (!apps || apps.length === 0) return null;
  const agg: ScreenTimeCategories = {
    social: 0,
    video: 0,
    games: 0,
    islamic: 0,
    other: 0,
  };
  for (const a of apps) {
    agg[a.category] = (agg[a.category] || 0) + a.minutes;
  }
  return agg;
}

export interface SaveScreenTimeInput {
  memberAccountId: string;
  contactId?: string | null;
  recordDate: string;
  minutes: number;
  dataSource: ScreenTimeDataSource;
  sourceDetail?: string | null;
  pickups?: number | null;
  categories?: ScreenTimeCategories | null;
  topApps?: ScreenTimeTopApp[] | null;
  confidence?: number | null;
  note?: string | null;
}

export async function saveScreenTimeWithPrecedence(input: SaveScreenTimeInput) {
  const cleanMinutes = Math.min(1440, Math.max(0, Math.round(Number(input.minutes) || 0)));
  const cleanPickups =
    input.pickups !== null && input.pickups !== undefined && Number.isFinite(Number(input.pickups))
      ? Math.min(2000, Math.max(0, Math.round(Number(input.pickups))))
      : null;
  const cleanTopApps = sanitizeTopApps(input.topApps);
  const cleanCategories = deriveCategoriesFromApps(cleanTopApps, sanitizeCategories(input.categories));
  const cleanConfidence =
    input.confidence !== null && input.confidence !== undefined && Number.isFinite(Number(input.confidence))
      ? Math.min(1, Math.max(0, Number(input.confidence)))
      : null;
  const cleanSourceDetail = input.sourceDetail ? String(input.sourceDetail).trim().slice(0, 120) : null;
  const cleanNote = input.note !== undefined ? (input.note ? String(input.note).trim().slice(0, 300) : null) : undefined;

  const [shareRows, existingRows] = await Promise.all([
    db
      .select()
      .from(memberSharingSettings)
      .where(eq(memberSharingSettings.memberAccountId, input.memberAccountId)),
    db
      .select()
      .from(memberScreenTimeRecords)
      .where(
        and(
          eq(memberScreenTimeRecords.memberAccountId, input.memberAccountId),
          eq(memberScreenTimeRecords.recordDate, input.recordDate)
        )
      ),
  ]);

  const isSharingScreenTimeNow = Boolean(
    shareRows[0]?.monitoringEnabled && shareRows[0]?.shareScreenTime
  );

  const existing = existingRows[0] || null;
  const incomingRank = getScreenTimeSourceRank(input.dataSource);
  const existingRank = existing ? getScreenTimeSourceRank(existing.dataSource) : 0;

  if (existing && incomingRank < existingRank) {
    await db.insert(memberScreenTimeLog).values({
      memberAccountId: input.memberAccountId,
      recordDate: input.recordDate,
      minutes: cleanMinutes,
      dataSource: input.dataSource,
      sourceDetail: cleanSourceDetail,
      pickups: cleanPickups,
      categories: cleanCategories,
      topApps: cleanTopApps,
      confidence: cleanConfidence,
      action: 'skipped_lower_precedence',
      reason: `Existing source "${existing.dataSource}" (rank ${existingRank}) outranks "${input.dataSource}" (rank ${incomingRank})`,
    });

    return {
      record: existing,
      skippedByPrecedence: true,
      existingSource: existing.dataSource,
    };
  }

  let saved;
  if (existing) {
    const updateObj: any = {
      minutes: cleanMinutes,
      dataSource: input.dataSource,
      sourceDetail: cleanSourceDetail ?? existing.sourceDetail,
      pickups: cleanPickups !== null ? cleanPickups : existing.pickups,
      categories: cleanCategories ?? existing.categories,
      topApps: cleanTopApps ?? existing.topApps,
      confidence: cleanConfidence !== null ? cleanConfidence : existing.confidence,
      wasSharedAtSubmit: existing.wasSharedAtSubmit || isSharingScreenTimeNow,
      updatedAt: new Date(),
    };
    if (cleanNote !== undefined) updateObj.note = cleanNote;
    const updated = await db
      .update(memberScreenTimeRecords)
      .set(updateObj)
      .where(eq(memberScreenTimeRecords.id, existing.id))
      .returning();
    saved = updated[0];
  } else {
    const inserted = await db
      .insert(memberScreenTimeRecords)
      .values({
        memberAccountId: input.memberAccountId,
        contactId: input.contactId ?? null,
        recordDate: input.recordDate,
        minutes: cleanMinutes,
        dataSource: input.dataSource,
        sourceDetail: cleanSourceDetail,
        pickups: cleanPickups,
        categories: cleanCategories,
        topApps: cleanTopApps,
        confidence: cleanConfidence,
        wasSharedAtSubmit: isSharingScreenTimeNow,
        note: cleanNote ?? null,
      })
      .returning();
    saved = inserted[0];
  }

  await db.insert(memberScreenTimeLog).values({
    memberAccountId: input.memberAccountId,
    recordDate: input.recordDate,
    minutes: cleanMinutes,
    dataSource: input.dataSource,
    sourceDetail: cleanSourceDetail,
    pickups: cleanPickups,
    categories: cleanCategories,
    topApps: cleanTopApps,
    confidence: cleanConfidence,
    action: 'saved',
    reason: existing ? `Updated from "${existing.dataSource}" to "${input.dataSource}"` : 'Created new daily record',
  });

  return {
    record: saved,
    skippedByPrecedence: false,
    existingSource: existing?.dataSource || null,
  };
}

export function normalizeScreenTimeDetail(raw?: string | null): ScreenTimeDetailLevel {
  if (raw === 'categories' || raw === 'apps') return raw;
  return 'total';
}

export interface FilteredScreenTimeRecord {
  id: any;
  recordDate: string;
  minutes: number;
  dataSource: string;
  updatedAt: any;
  pickups?: number | null;
  categories?: ScreenTimeCategories | null;
  topApps?: ScreenTimeTopApp[] | null;
}

export function filterScreenTimeByConsent(
  record: any,
  detailLevel: ScreenTimeDetailLevel
): FilteredScreenTimeRecord | null {
  if (!record) return null;
  const base: FilteredScreenTimeRecord = {
    id: record.id,
    recordDate: record.recordDate,
    minutes: Number(record.minutes) || 0,
    dataSource: record.dataSource,
    updatedAt: record.updatedAt,
  };
  if (detailLevel === 'total') {
    return base;
  }
  if (detailLevel === 'categories') {
    return {
      ...base,
      pickups: record.pickups ?? null,
      categories: record.categories ?? null,
    };
  }
  return {
    ...base,
    pickups: record.pickups ?? null,
    categories: record.categories ?? null,
    topApps: Array.isArray(record.topApps) ? record.topApps : null,
  };
}
