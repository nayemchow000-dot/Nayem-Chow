import { pgTable, text, timestamp, integer, uuid, date, jsonb, boolean, uniqueIndex, doublePrecision } from "drizzle-orm/pg-core";
import type { ScreenTimeCategories, ScreenTimeTopApp } from "../types";
import {
  priorityEnum,
  contacts,
  salahRecords,
  activityRecords,
  followUps,
  observations,
  generalActivities,
  customCategories,
  brandingSettings,
  memberAccounts,
} from "./schema-base";

export {
  priorityEnum,
  contacts,
  salahRecords,
  activityRecords,
  followUps,
  observations,
  generalActivities,
  customCategories,
  brandingSettings,
  memberAccounts,
};

export const aiVoiceEntries = pgTable('ai_voice_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }).notNull(),
  adminUserId: uuid('admin_user_id').references(() => memberAccounts.id, { onDelete: 'set null' }),
  adminUsername: text('admin_username'),
  originalTranscription: text('original_transcription').notNull(),
  editedTranscription: text('edited_transcription').notNull(),
  aiObservations: jsonb('ai_observations').$type<string[]>().default([]),
  existingIndicators: jsonb('existing_indicators').$type<Array<{ id: string; name: string; banglaName?: string | null }>>().default([]),
  suggestedIndicators: jsonb('suggested_indicators').$type<Array<{ categoryId: string; name: string; banglaName?: string | null; reason: string; confidence: number }>>().default([]),
  uncertainObservations: jsonb('uncertain_observations').$type<Array<{ statement: string; possibleCategoryId?: string | null; possibleCategoryName?: string | null; question: string }>>().default([]),
  indicatorUpdates: jsonb('indicator_updates').$type<{
    suggestedStage?: number | null;
    stageReason?: string | null;
    suggestedPriority?: string | null;
    fajrTarget?: boolean | null;
    jummahTarget?: boolean | null;
    deeniyatTarget?: boolean | null;
    tafseerTarget?: boolean | null;
  }>().default({}),
  approvedCategoryIds: jsonb('approved_category_ids').$type<string[]>().default([]),
  approvedChanges: jsonb('approved_changes').$type<Record<string, any>>().default({}),
  status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'cancelled'
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memberAiInsights = pgTable('member_ai_insights', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }).notNull().unique(),
  sourceEntryId: uuid('source_entry_id').references(() => aiVoiceEntries.id, { onDelete: 'set null' }),
  gapAnalysis: jsonb('gap_analysis').$type<{
    achieved: string[];
    needsAttention: string[];
    unknownInfo: string[];
    nextSteps: string[];
  }>(),
  dawahGuidance: jsonb('dawah_guidance').$type<{
    nextStage: string;
    topicToDiscuss: string;
    adviceOrInvitation: string;
    activityToEncourage: string;
    followUpQuestions: string[];
    practicalNextAction: string;
  }>(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memberAssignments = pgTable('member_assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  responsibleAccountId: uuid('responsible_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }).notNull(),
  relation: text('relation').default('responsible').notNull(), // 'responsible' | 'supervisor'
  isPrimary: boolean('is_primary').default(true).notNull(),
  source: text('source').default('admin').notNull(), // 'admin' | 'self_added' | 'transfer'
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('member_assignments_resp_contact_idx').on(t.responsibleAccountId, t.contactId),
]);

export const trackerItems = pgTable('tracker_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull(),
  banglaLabel: text('bangla_label').notNull(),
  group: text('group').default('amal').notNull(), // 'amal' | 'dawah'
  audience: text('audience').default('both').notNull(), // 'self' | 'circle' | 'both'
  isActive: boolean('is_active').default(true).notNull(),
  displayOrder: integer('display_order').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('tracker_items_key_unique').on(t.key),
]);

export const memberDailyReports = pgTable('member_daily_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
  reportDate: date('report_date').notNull(),
  items: jsonb('items').$type<Record<string, boolean>>().default({}).notNull(),
  itemMinutes: jsonb('item_minutes').$type<Record<string, number>>().default({}).notNull(),
  totalProductiveMinutes: integer('total_productive_minutes').default(0).notNull(),
  note: text('note'),
  status: text('status').default('draft').notNull(), // 'draft' | 'submitted' | 'skipped'
  wasSharedAtSubmit: boolean('was_shared_at_submit').default(false).notNull(),
  submittedAt: timestamp('submitted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('member_daily_reports_acc_date_idx').on(t.memberAccountId, t.reportDate),
]);

export const memberScreenTimeRecords = pgTable('member_screen_time_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
  recordDate: date('record_date').notNull(),
  minutes: integer('minutes').default(0).notNull(),
  dataSource: text('data_source').default('manual').notNull(), // 'manual' | 'screenshot' | 'android_usage_access' | 'ios_screen_time' | 'companion_sync'
  pickups: integer('pickups'),
  categories: jsonb('categories').$type<ScreenTimeCategories | null>(),
  topApps: jsonb('top_apps').$type<ScreenTimeTopApp[] | null>(),
  confidence: doublePrecision('confidence'),
  sourceDetail: text('source_detail'),
  wasSharedAtSubmit: boolean('was_shared_at_submit').default(false).notNull(),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('member_screen_time_acc_date_idx').on(t.memberAccountId, t.recordDate),
]);

export const memberScreenTimeLog = pgTable('member_screen_time_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  recordDate: date('record_date').notNull(),
  minutes: integer('minutes').default(0).notNull(),
  dataSource: text('data_source').default('manual').notNull(),
  sourceDetail: text('source_detail'),
  pickups: integer('pickups'),
  categories: jsonb('categories').$type<ScreenTimeCategories | null>(),
  topApps: jsonb('top_apps').$type<ScreenTimeTopApp[] | null>(),
  confidence: doublePrecision('confidence'),
  action: text('action').default('saved').notNull(), // 'saved' | 'skipped_lower_precedence' | 'deleted'
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usageSessions = pgTable('usage_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  sessionDate: date('session_date').notNull(),
  activeSeconds: integer('active_seconds').default(0).notNull(),
  lastHeartbeatAt: timestamp('last_heartbeat_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('usage_sessions_acc_date_idx').on(t.memberAccountId, t.sessionDate),
]);

export const memberDawahLogs = pgTable('member_dawah_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  date: date('date').notNull(),
  targetContactId: uuid('target_contact_id').references(() => contacts.id, { onDelete: 'set null' }),
  description: text('description').notNull(),
  outcome: text('outcome'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const memberNotes = pgTable('member_notes', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  date: date('date').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const memberSharingSettings = pgTable('member_sharing_settings', {
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).primaryKey(),
  monitoringEnabled: boolean('monitoring_enabled').default(false).notNull(),
  shareDailyAmal: boolean('share_daily_amal').default(false).notNull(),
  shareDawahActivities: boolean('share_dawah_activities').default(false).notNull(),
  sharePersonalNotes: boolean('share_personal_notes').default(false).notNull(),
  shareWeeklySummary: boolean('share_weekly_summary').default(false).notNull(),
  shareProductiveTime: boolean('share_productive_time').default(false).notNull(),
  shareScreenTime: boolean('share_screen_time').default(false).notNull(),
  screenTimeDetail: text('screen_time_detail').default('total').notNull(), // 'total' | 'categories' | 'apps'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memberSharingLog = pgTable('member_sharing_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
  before: jsonb('before').$type<Record<string, any>>().notNull(),
  after: jsonb('after').$type<Record<string, any>>().notNull(),
});

export const careTasks = pgTable('care_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }).notNull(),
  assignedAccountId: uuid('assigned_account_id').references(() => memberAccounts.id, { onDelete: 'set null' }),
  urgency: text('urgency').default('ok').notNull(), // 'urgent' | 'soon' | 'ok'
  title: text('title').notNull(),
  reason: text('reason').notNull(),
  suggestedAction: text('suggested_action').notNull(),
  channel: text('channel').default('call').notNull(), // 'call' | 'whatsapp' | 'visit' | 'mosque' | 'note'
  dueAt: timestamp('due_at'),
  status: text('status').default('open').notNull(), // 'open' | 'done' | 'snoozed' | 'dismissed'
  snoozedUntil: timestamp('snoozed_until'),
  cycleNo: integer('cycle_no').default(1).notNull(),
  sourceSignals: jsonb('source_signals').$type<string[]>().default([]).notNull(),
  completedOutcome: text('completed_outcome'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const careSnapshots = pgTable('care_snapshots', {
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }).primaryKey(),
  gapKeys: jsonb('gap_keys').$type<string[]>().default([]).notNull(),
  urgency: text('urgency').default('ok').notNull(),
  openTaskCount: integer('open_task_count').default(0).notNull(),
  nextStepSummary: text('next_step_summary'),
  aiRefinedAt: timestamp('ai_refined_at'),
  recomputedAt: timestamp('recomputed_at').defaultNow().notNull(),
});

export const memberReminders = pgTable('member_reminders', {
  id: uuid('id').defaultRandom().primaryKey(),
  memberAccountId: uuid('member_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  itemKey: text('item_key'),
  title: text('title'),
  time: text('time').notNull(), // HH:mm
  daysOfWeek: jsonb('days_of_week').$type<number[]>().default([0, 1, 2, 3, 4, 5, 6]).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const voiceCommandLogs = pgTable('voice_command_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  userRole: text('user_role').notNull(),
  transcript: text('transcript').notNull(),
  intent: text('intent').notNull(),
  entities: jsonb('entities').$type<Record<string, any>>().default({}).notNull(),
  confidence: integer('confidence').default(0).notNull(), // 0-100 scaled for precision
  status: text('status').default('pending_confirm').notNull(), // 'executed' | 'pending_confirm' | 'cancelled' | 'undone' | 'refused' | 'error' | 'ambiguous'
  error: text('error'),
  latencyMs: integer('latency_ms').default(0).notNull(),
  undoPayload: jsonb('undo_payload').$type<Record<string, any> | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tourProgress = pgTable('tour_progress', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  tourId: text('tour_id').notNull(), // 'member' | 'coordinator' | 'whats_new'
  version: integer('version').default(1).notNull(),
  lastStep: integer('last_step').default(0).notNull(),
  status: text('status').default('in_progress').notNull(), // 'completed' | 'skipped' | 'in_progress'
  completedAt: timestamp('completed_at'),
  openCount: integer('open_count').default(0).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('tour_progress_account_tour_idx').on(t.accountId, t.tourId),
]);

export const contactAmalRecords = pgTable('contact_amal_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }).notNull(),
  recordedByAccountId: uuid('recorded_by_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  recordDate: date('record_date').notNull(),
  items: jsonb('items').$type<Array<{ key: string; done: boolean }>>().default([]).notNull(),
  note: text('note'),
  source: text('source').default('supervisor').notNull(), // 'supervisor' | 'self' | 'voice'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('contact_amal_records_unique_idx').on(t.contactId, t.recordDate, t.recordedByAccountId),
]);

export const personDuplicateFlags = pgTable('person_duplicate_flags', {
  id: uuid('id').defaultRandom().primaryKey(),
  newContactId: uuid('new_contact_id').references(() => contacts.id, { onDelete: 'cascade' }).notNull(),
  existingContactId: uuid('existing_contact_id').references(() => contacts.id, { onDelete: 'cascade' }).notNull(),
  requestedByAccountId: uuid('requested_by_account_id').references(() => memberAccounts.id, { onDelete: 'cascade' }).notNull(),
  status: text('status').default('open').notNull(), // 'open' | 'merged' | 'co_supervised' | 'dismissed'
  resolvedBy: uuid('resolved_by').references(() => memberAccounts.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const circleAuditLog = pgTable('circle_audit_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').references(() => memberAccounts.id, { onDelete: 'set null' }),
  action: text('action').notNull(), // 'add' | 'edit' | 'amal_record' | 'remove' | 'transfer' | 'admin_view' | 'approve' | 'reject' | 'duplicate_resolve'
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
  meta: jsonb('meta').$type<Record<string, any>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});


