import type { Express, Request, Response, NextFunction } from 'express';
import type { CorsOptionsDelegate } from 'cors';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function applySecurityMiddleware(app: Express): void {
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    // Preserve microphone access for Bengali voice input and iframe embedding for preview environments
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=()');

    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
}

export const corsOptionsDelegate: CorsOptionsDelegate<Request> = (req, callback) => {
  const origin = req.headers.origin;
  if (!origin) {
    return callback(null, { origin: true, credentials: true });
  }

  try {
    const originUrl = new URL(origin);
    const reqHost = req.headers.host;
    const isSameHost = !!reqHost && originUrl.host === reqHost;
    const isLocalhost =
      originUrl.hostname === 'localhost' ||
      originUrl.hostname === '127.0.0.1';

    const envAllowed = [
      process.env.APP_URL,
      process.env.URL,
      process.env.DEPLOY_PRIME_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
      ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
    ]
      .map((v) => v?.trim())
      .filter((v): v is string => Boolean(v));

    const matchesEnv = envAllowed.some((allowed) => {
      try {
        return new URL(allowed).origin === originUrl.origin;
      } catch {
        return allowed === originUrl.origin;
      }
    });

    if (isSameHost || isLocalhost || matchesEnv) {
      return callback(null, { origin: true, credentials: true });
    }
  } catch {
    // Reject malformed origin headers
  }

  return callback(null, { origin: false });
};

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  validate: { trustProxy: false, xForwardedForHeader: false },
  message: {
    error: 'অনেকবার লগইনের চেষ্টা করা হয়েছে। অনুগ্রহ করে ১৫ মিনিট পর আবার চেষ্টা করুন।',
  },
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  validate: { trustProxy: false, xForwardedForHeader: false },
  message: {
    error: 'অনেকগুলো রেজিস্ট্রেশন চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
  },
});

export const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  validate: { trustProxy: false, xForwardedForHeader: false },
  message: {
    error: 'AI অনুরোধের সীমা অতিক্রম করেছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
  },
});

export const voiceLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: any) => String(req.headers['authorization'] || req.ip || 'anon').slice(-32),
  validate: { trustProxy: false, xForwardedForHeader: false },
  message: {
    error: 'ভয়েস কমান্ডের অনুরোধ সীমা অতিক্রম করেছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
  },
});

export const circleAddLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: any) => String(req.headers['authorization'] || req.ip || 'anon').slice(-32),
  validate: { trustProxy: false, xForwardedForHeader: false },
  message: {
    error: 'এক ঘণ্টায় সর্বোচ্চ ১০ জন নতুন সদস্য যোগ করা যাবে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
  },
});

const safeImageField = z
  .string()
  .trim()
  .max(100000)
  .refine((val) => !/^\s*javascript:/i.test(val), { message: 'Invalid URL protocol' })
  .nullish();

export const customCategoryCreateSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(120),
  banglaName: z.string().trim().max(150).nullish(),
  description: z.string().trim().max(1000).nullish(),
  image: safeImageField,
  coverImage: safeImageField,
  icon: z.string().trim().max(120).nullish(),
  displayOrder: z.coerce.number().int().min(-9999).max(99999).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

export const customCategoryUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Category name cannot be empty').max(120).optional(),
  banglaName: z.string().trim().max(150).nullish(),
  description: z.string().trim().max(1000).nullish(),
  image: safeImageField,
  coverImage: safeImageField,
  icon: z.string().trim().max(120).nullish(),
  displayOrder: z.coerce.number().int().min(-9999).max(99999).optional(),
  isActive: z.boolean().optional(),
});

export const activityCreateSchema = z.object({
  activityType: z.string().trim().min(1, 'Activity type is required').max(120),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)')
    .optional(),
  notes: z.string().trim().max(5000).nullish(),
});

export const bulkAssignCategorySchema = z.object({
  categoryName: z.string().trim().min(1, 'Category name is required').max(120),
  addedContactIds: z.array(z.string().regex(UUID_REGEX)).optional().default([]),
  removedContactIds: z.array(z.string().regex(UUID_REGEX)).optional().default([]),
});

export const mePreferencesSchema = z.object({
  themePreference: z.enum(['forest', 'ivory', 'orchid', 'auto']).nullable().optional(),
  textScale: z.enum(['sm', 'md', 'lg']).nullable().optional(),
  askTourOnLogin: z.boolean().optional(),
});

export const portalSettingsUpdateSchema = z.object({
  featureMyDawahTrack: z.boolean().optional(),
  featureCareRadar: z.boolean().optional(),
  featureCareScreenTimeSignal: z.boolean().optional(),
  careNoContactSoonDays: z.coerce.number().int().min(1).max(60).optional(),
  careNoContactUrgentDays: z.coerce.number().int().min(2).max(90).optional(),
  careStalledStageDays: z.coerce.number().int().min(5).max(180).optional(),
  featureMemberAddPeople: z.boolean().optional(),
  maxPeoplePerMember: z.coerce.number().int().min(1).max(500).optional(),
  requireApprovalForMemberAdded: z.boolean().optional(),
  requireMonitoringForSupervisor: z.boolean().optional(),
  featureIslamicQa: z.boolean().optional(),
  islamicQaQuickDailyLimit: z.coerce.number().int().min(1).max(500).optional(),
  islamicQaDeepDailyLimit: z.coerce.number().int().min(0).max(50).optional(),
  islamicQaRetentionDays: z.coerce.number().int().min(7).max(730).optional(),
  islamicQaSearchMonthlyLimit: z.coerce.number().int().min(0).max(50000).optional(),
});

const screenTimeCategoriesSchema = z
  .object({
    social: z.coerce.number().int().min(0).max(1440).optional(),
    video: z.coerce.number().int().min(0).max(1440).optional(),
    games: z.coerce.number().int().min(0).max(1440).optional(),
    islamic: z.coerce.number().int().min(0).max(1440).optional(),
    other: z.coerce.number().int().min(0).max(1440).optional(),
  })
  .optional()
  .nullable();

const screenTimeTopAppSchema = z.object({
  appName: z.string().trim().min(1).max(80),
  packageName: z.string().trim().max(120).nullish(),
  minutes: z.coerce.number().int().min(0).max(1440),
  category: z.enum(['social', 'video', 'games', 'islamic', 'other']).optional(),
});

export const screenTimeUpsertSchema = z.object({
  recordDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  minutes: z.coerce.number().min(0).max(1440),
  dataSource: z
    .enum(['manual', 'screenshot', 'android_usage_access', 'ios_screen_time', 'companion_sync'])
    .optional()
    .default('manual'),
  sourceDetail: z.string().trim().max(120).nullish(),
  pickups: z.coerce.number().int().min(0).max(2000).nullish(),
  categories: screenTimeCategoriesSchema,
  topApps: z.array(screenTimeTopAppSchema).max(20).nullish(),
  confidence: z.coerce.number().min(0).max(1).nullish(),
  note: z.string().trim().max(300).nullish(),
});

export const companionSyncSchema = z.object({
  recordDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  minutes: z.coerce.number().min(0).max(1440),
  pickups: z.coerce.number().int().min(0).max(2000).nullish(),
  categories: screenTimeCategoriesSchema,
  topApps: z.array(screenTimeTopAppSchema).max(20).nullish(),
  sourceDetail: z.string().trim().max(120).optional().default('android_usage_stats_v1'),
});

export const usageHeartbeatSchema = z.object({
  sessionDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  deltaSeconds: z.coerce.number().int().min(1).max(120),
});

export const sharingUpdateSchema = z.object({
  monitoringEnabled: z.boolean().optional(),
  shareDailyAmal: z.boolean().optional(),
  shareDawahActivities: z.boolean().optional(),
  sharePersonalNotes: z.boolean().optional(),
  shareWeeklySummary: z.boolean().optional(),
  shareProductiveTime: z.boolean().optional(),
  shareScreenTime: z.boolean().optional(),
  screenTimeDetail: z.enum(['total', 'categories', 'apps']).optional(),
});

export const tourProgressUpsertSchema = z.object({
  tourId: z.enum(['member', 'coordinator', 'whats_new']),
  version: z.coerce.number().int().min(1).max(100).optional(),
  lastStep: z.coerce.number().int().min(0).max(100).optional(),
  status: z.enum(['completed', 'skipped', 'in_progress']).optional(),
  incrementOpen: z.boolean().optional(),
});

export const circlePersonCreateSchema = z.object({
  name: z.string().trim().min(1, 'সদস্যের নাম আবশ্যক।').max(120),
  phone: z.string().trim().max(30).nullish(),
  area: z.string().trim().max(120).nullish(),
  relationshipLabel: z.string().trim().max(80).nullish(),
  initialNote: z.string().trim().max(1000).nullish(),
  consentAccepted: z.boolean().refine((v) => v === true, {
    message: 'স্বচ্ছতা ও সম্মতি বক্সে টিক দেওয়া আবশ্যক।',
  }),
});

export const circlePersonUpdateSchema = z.object({
  name: z.string().trim().min(1, 'নাম খালি রাখা যাবে না।').max(120).optional(),
  phone: z.string().trim().max(30).nullish(),
  area: z.string().trim().max(120).nullish(),
  relationshipLabel: z.string().trim().max(80).nullish(),
  note: z.string().trim().max(1000).nullish(),
  suggestedCategory: z.string().trim().max(120).nullish(),
});

export const circleAmalUpsertSchema = z.object({
  recordDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'সঠিক তারিখ দিন (YYYY-MM-DD)').optional(),
  items: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(100),
        done: z.boolean(),
      })
    )
    .max(50),
  note: z.string().trim().max(1000).nullish(),
  source: z.enum(['supervisor', 'self', 'voice']).optional().default('supervisor'),
});

export const circleRemoveSchema = z.object({
  reason: z.string().trim().max(300).nullish(),
});

export const circleFollowupCreateSchema = z.object({
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  topic: z.string().trim().min(1, 'আলোচনার বিষয় বা নোট লিখুন।').max(500),
  response: z.string().trim().max(500).nullish(),
  nextAction: z.string().trim().max(300).nullish(),
  nextActionDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().or(z.literal('')),
});

export const circleTransferSchema = z.object({
  toAccountId: z.string().regex(UUID_REGEX, 'সঠিক নতুন তত্ত্বাবধায়ক নির্বাচন করুন।'),
  contactId: z.string().regex(UUID_REGEX).optional(),
  reason: z.string().trim().max(300).nullish(),
});

export const duplicateResolveSchema = z.object({
  resolution: z.enum(['merged', 'co_supervised', 'dismissed']),
});




