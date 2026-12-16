import { pgTable, text, timestamp, integer, uuid, date, pgEnum, jsonb, boolean } from "drizzle-orm/pg-core";
import type { MemberPermissions } from "../types";

export const priorityEnum = pgEnum('priority', ['growing', 'stable', 'needs_attention', 'high_priority']);

export const contacts = pgTable('contacts', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  age: integer('age'),
  area: text('area'),
  firstContactDate: date('first_contact_date').notNull(),
  currentStage: integer('current_stage').default(1).notNull(),
  growthScore: integer('growth_score').default(0).notNull(),
  weeklyChange: integer('weekly_change').default(0).notNull(),
  monthlyChange: integer('monthly_change').default(0).notNull(),
  priorityLevel: priorityEnum('priority_level').default('stable').notNull(),
  fajrTarget: boolean('fajr_target').default(false).notNull(),
  jummahTarget: boolean('jummah_target').default(false).notNull(),
  deeniyatTarget: boolean('deeniyat_target').default(false).notNull(),
  tafseerTarget: boolean('tafseer_target').default(false).notNull(),
  photoUrl: text('photo_url'),
  categoryTags: jsonb('category_tags').$type<string[]>().default([]),
  createdByAccountId: uuid('created_by_account_id'),
  addedVia: text('added_via').default('admin'), // 'admin' | 'member'
  reviewStatus: text('review_status').default('approved'), // 'approved' | 'pending' | 'rejected'
  consentNote: text('consent_note'),
  removedBySupervisorAt: timestamp('removed_by_supervisor_at', { withTimezone: true }),
  removedReason: text('removed_reason'),
  phoneNormalized: text('phone_normalized'),
  relationshipLabel: text('relationship_label'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const salahRecords = pgTable('salah_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id).notNull(),
  date: date('date').notNull(),
  fajr: text('fajr'),
  dhuhr: text('dhuhr'),
  asr: text('asr'),
  maghrib: text('maghrib'),
  isha: text('isha'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activityRecords = pgTable('activity_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id).notNull(),
  activityType: text('activity_type').notNull(),
  date: date('date').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const followUps = pgTable('follow_ups', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id).notNull(),
  date: date('date').notNull(),
  durationMinutes: integer('duration_minutes').default(0),
  topic: text('topic'),
  response: text('response'),
  nextAction: text('next_action'),
  nextActionDate: date('next_action_date'),
  assignedTo: text('assigned_to'),
  reminderNote: text('reminder_note'),
  isCompleted: boolean('is_completed').default(false).notNull(),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const observations = pgTable('observations', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id).notNull(),
  category: text('category').notNull(),
  observation: text('observation').notNull(),
  level: text('level'),
  source: text('source').default('admin'),
  sourceVoiceEntryId: uuid('source_voice_entry_id'),
  date: date('date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const generalActivities = pgTable('general_activities', {
  id: uuid('id').defaultRandom().primaryKey(),
  activityType: text('activity_type').notNull(),
  date: date('date').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customCategories = pgTable('custom_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  banglaName: text('bangla_name'),
  description: text('description'),
  image: text('image'),
  coverImage: text('cover_image'),
  icon: text('icon'),
  displayOrder: integer('display_order').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const brandingSettings = pgTable('branding_settings', {
  id: integer('id').primaryKey(),
  primaryLogo: text('primary_logo'),
  mobileLogo: text('mobile_logo'),
  favicon: text('favicon'),
  heroBackground: text('hero_background'),
  cornerImage: text('corner_image'),
  featureMyDawahTrack: boolean('feature_my_dawah_track').default(true),
  featureCareRadar: boolean('feature_care_radar').default(true),
  featureCareScreenTimeSignal: boolean('feature_care_screen_time_signal').default(false),
  careNoContactSoonDays: integer('care_no_contact_soon_days').default(7),
  careNoContactUrgentDays: integer('care_no_contact_urgent_days').default(14),
  careStalledStageDays: integer('care_stalled_stage_days').default(30),
  featureMemberAddPeople: boolean('feature_member_add_people').default(true),
  maxPeoplePerMember: integer('max_people_per_member').default(50),
  requireApprovalForMemberAdded: boolean('require_approval_for_member_added').default(false),
  requireMonitoringForSupervisor: boolean('require_monitoring_for_supervisor').default(false),
  featureIslamicQa: boolean('feature_islamic_qa').default(true),
  islamicQaQuickDailyLimit: integer('islamic_qa_quick_daily_limit').default(30),
  islamicQaDeepDailyLimit: integer('islamic_qa_deep_daily_limit').default(3),
  islamicQaRetentionDays: integer('islamic_qa_retention_days').default(90),
  islamicQaSearchMonthlyLimit: integer('islamic_qa_search_monthly_limit').default(4000),
  islamicQaSearchMonth: text('islamic_qa_search_month'),
  islamicQaSearchMonthlyCount: integer('islamic_qa_search_monthly_count').default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memberAccounts = pgTable('member_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').default('member').notNull(),
  permissions: jsonb('permissions').$type<MemberPermissions>().default({}),
  isActive: boolean('is_active').default(true).notNull(),

  isPublic: boolean('is_public').default(false).notNull(),
  shareSlug: text('share_slug').unique(),
  customBio: text('custom_bio'),
  privacyProfileInfo: boolean('privacy_profile_info').default(true).notNull(),
  privacyGrowthStage: boolean('privacy_growth_stage').default(true).notNull(),
  privacyGrowthJourney: boolean('privacy_growth_journey').default(true).notNull(),
  privacySalahTracking: boolean('privacy_salah_tracking').default(true).notNull(),
  privacyActivities: boolean('privacy_activities').default(true).notNull(),
  privacyPhone: boolean('privacy_phone').default(false).notNull(),
  privacyArea: boolean('privacy_area').default(true).notNull(),
  themePreference: text('theme_preference'),
  textScale: text('text_scale'),
  askTourOnLogin: boolean('ask_tour_on_login').default(true).notNull(),

  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
