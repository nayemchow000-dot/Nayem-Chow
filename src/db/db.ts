import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import {
  SEED_ISLAMIC_SOURCES,
  SEED_ISLAMIC_PASSAGES,
  SEED_TRUSTED_DOMAINS,
  SEED_VERIFIED_ANSWERS,
} from './islamicSeedData';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = process.env.DATABASE_URL;
    
    if (connectionString) {
      // Robust connection handling for Supabase & other Postgres providers
      let poolConfig: any = {
        max: 10,
        idleTimeoutMillis: 20000,
        connectionTimeoutMillis: 15000,
        query_timeout: 30000,
        keepAlive: true,
        ssl: { rejectUnauthorized: false },
      };

      try {
        const urlObj = new URL(connectionString);
        let username = decodeURIComponent(urlObj.username);
        let password = decodeURIComponent(urlObj.password);

        // Extract tenant ID if username is formatted as postgres.[tenant]
        let tenantId = '';
        if (username.startsWith('postgres.') && username.length > 9) {
          tenantId = username.substring(9);
        }

        // For Supabase poolers (aws-0-*.pooler.supabase.com), Supabase pooler requires SNI hostname
        // to correctly route tenant connections when TLS is initiated
        if (urlObj.hostname.includes('pooler.supabase.com') && tenantId) {
          poolConfig.ssl = {
            rejectUnauthorized: false,
            servername: `db.${tenantId}.supabase.co`
          };
        }

        poolConfig.host = urlObj.hostname;
        poolConfig.port = urlObj.port ? parseInt(urlObj.port, 10) : 5432;
        poolConfig.user = username;
        poolConfig.password = password;
        poolConfig.database = urlObj.pathname ? urlObj.pathname.replace(/^\//, '') : 'postgres';
      } catch (e) {
        poolConfig.connectionString = connectionString;
      }

      global._postgresPool = new Pool(poolConfig);
    } else {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 10,
        idleTimeoutMillis: 20000,
        connectionTimeoutMillis: 15000,
        query_timeout: 30000,
        keepAlive: true,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });

export const DEFAULT_BRAND_LOGO_URL = '/brand-logo.jpg';

const INITIAL_TRACKER_ITEMS: Array<{ key: string; banglaLabel: string; group: 'amal' | 'dawah'; audience: 'self' | 'circle' | 'both'; displayOrder: number }> = [
  { key: 'salah_5_jamaah', banglaLabel: '৫ ওয়াক্ত সালাত জামাতে আদায়', group: 'amal', audience: 'both', displayOrder: 1 },
  { key: 'fajr_jamaah', banglaLabel: 'ফজর জামাতে আদায়', group: 'amal', audience: 'both', displayOrder: 2 },
  { key: 'quran_tilawat', banglaLabel: 'কুরআন তিলাওয়াত (অর্থসহ/নিয়মিত)', group: 'amal', audience: 'both', displayOrder: 3 },
  { key: 'masnoon_dua_dhikr', banglaLabel: 'মাসনুন দুআ ও সকাল-সন্ধ্যার যিকর', group: 'amal', audience: 'both', displayOrder: 4 },
  { key: 'tahajjud_or_nafl', banglaLabel: 'তাহাজ্জুদ বা নফল ইবাদত', group: 'amal', audience: 'both', displayOrder: 5 },
  { key: 'hadith_or_islamic_book', banglaLabel: 'হাদিস বা দ্বীনি বই অধ্যয়ন', group: 'amal', audience: 'both', displayOrder: 6 },
  { key: 'contacted_brother', banglaLabel: 'কমপক্ষে একজন ভাইয়ের সাথে যোগাযোগ / খোঁজখবর', group: 'dawah', audience: 'both', displayOrder: 7 },
  { key: 'dawah_invitation', banglaLabel: 'কাউকে দাওয়াহ বা দ্বীনি কথা বলা', group: 'dawah', audience: 'both', displayOrder: 8 },
  { key: 'invited_to_masjid_program', banglaLabel: 'মসজিদ বা মুভমেন্ট প্রোগ্রামে আমন্ত্রণ', group: 'dawah', audience: 'both', displayOrder: 9 },
  { key: 'attended_study_circle', banglaLabel: 'ইলমি মুহাজারা / পাঠচক্র / বয়ানে উপস্থিতি', group: 'dawah', audience: 'both', displayOrder: 10 },
  { key: 'helped_someone', banglaLabel: 'কারও উপকার বা খেদমত করা', group: 'dawah', audience: 'both', displayOrder: 11 },
  { key: 'self_accountability', banglaLabel: 'দিনের শেষে নিজের আমল ও আচরণ পর্যালোচনা', group: 'dawah', audience: 'self', displayOrder: 12 },
];

let _aiTablesEnsured = false;
export const ensureAiTables = async () => {
  if (_aiTablesEnsured) return;
  const statements = [
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS created_by_account_id uuid`,
    `ALTER TABLE follow_ups ADD COLUMN IF NOT EXISTS assigned_to text`,
    `ALTER TABLE follow_ups ADD COLUMN IF NOT EXISTS reminder_note text`,
    `ALTER TABLE follow_ups ADD COLUMN IF NOT EXISTS is_completed boolean NOT NULL DEFAULT false`,
    `ALTER TABLE follow_ups ADD COLUMN IF NOT EXISTS completed_at timestamp`,
    `ALTER TABLE observations ADD COLUMN IF NOT EXISTS source text DEFAULT 'admin'`,
    `ALTER TABLE observations ADD COLUMN IF NOT EXISTS source_voice_entry_id uuid`,
    `ALTER TABLE member_accounts ADD COLUMN IF NOT EXISTS permissions jsonb DEFAULT '{}'::jsonb`,
    `ALTER TABLE member_accounts ADD COLUMN IF NOT EXISTS theme_preference text`,
    `ALTER TABLE member_accounts ADD COLUMN IF NOT EXISTS text_scale text`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS feature_my_dawah_track boolean DEFAULT true`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS feature_care_radar boolean DEFAULT true`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS care_no_contact_soon_days integer DEFAULT 7`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS care_no_contact_urgent_days integer DEFAULT 14`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS care_stalled_stage_days integer DEFAULT 30`,
    `CREATE TABLE IF NOT EXISTS ai_voice_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      admin_user_id uuid REFERENCES member_accounts(id) ON DELETE SET NULL,
      admin_username text,
      original_transcription text NOT NULL,
      edited_transcription text NOT NULL,
      ai_observations jsonb DEFAULT '[]'::jsonb,
      existing_indicators jsonb DEFAULT '[]'::jsonb,
      suggested_indicators jsonb DEFAULT '[]'::jsonb,
      uncertain_observations jsonb DEFAULT '[]'::jsonb,
      indicator_updates jsonb DEFAULT '{}'::jsonb,
      approved_category_ids jsonb DEFAULT '[]'::jsonb,
      approved_changes jsonb DEFAULT '{}'::jsonb,
      status text NOT NULL DEFAULT 'pending',
      approved_at timestamp,
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS member_ai_insights (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      contact_id uuid NOT NULL UNIQUE REFERENCES contacts(id) ON DELETE CASCADE,
      source_entry_id uuid REFERENCES ai_voice_entries(id) ON DELETE SET NULL,
      gap_analysis jsonb,
      dawah_guidance jsonb,
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS member_assignments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      responsible_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS member_assignments_resp_contact_idx ON member_assignments(responsible_account_id, contact_id)`,
    `CREATE TABLE IF NOT EXISTS tracker_items (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      key text NOT NULL UNIQUE,
      bangla_label text NOT NULL,
      "group" text NOT NULL DEFAULT 'amal',
      is_active boolean NOT NULL DEFAULT true,
      display_order integer NOT NULL DEFAULT 0,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS member_daily_reports (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
      report_date date NOT NULL,
      items jsonb NOT NULL DEFAULT '{}'::jsonb,
      note text,
      status text NOT NULL DEFAULT 'draft',
      was_shared_at_submit boolean NOT NULL DEFAULT false,
      submitted_at timestamp,
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS member_daily_reports_acc_date_idx ON member_daily_reports(member_account_id, report_date)`,
    `CREATE TABLE IF NOT EXISTS member_dawah_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      date date NOT NULL,
      target_contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
      description text NOT NULL,
      outcome text,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS member_notes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      date date NOT NULL,
      body text NOT NULL,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS member_sharing_settings (
      member_account_id uuid PRIMARY KEY REFERENCES member_accounts(id) ON DELETE CASCADE,
      monitoring_enabled boolean NOT NULL DEFAULT false,
      share_daily_amal boolean NOT NULL DEFAULT false,
      share_dawah_activities boolean NOT NULL DEFAULT false,
      share_personal_notes boolean NOT NULL DEFAULT false,
      share_weekly_summary boolean NOT NULL DEFAULT false,
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS member_sharing_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      changed_at timestamp NOT NULL DEFAULT now(),
      before jsonb NOT NULL,
      after jsonb NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS care_tasks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      assigned_account_id uuid REFERENCES member_accounts(id) ON DELETE SET NULL,
      urgency text NOT NULL DEFAULT 'ok',
      title text NOT NULL,
      reason text NOT NULL,
      suggested_action text NOT NULL,
      channel text NOT NULL DEFAULT 'call',
      due_at timestamp,
      status text NOT NULL DEFAULT 'open',
      snoozed_until timestamp,
      cycle_no integer NOT NULL DEFAULT 1,
      source_signals jsonb NOT NULL DEFAULT '[]'::jsonb,
      completed_outcome text,
      completed_at timestamp,
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS care_snapshots (
      contact_id uuid PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
      gap_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
      urgency text NOT NULL DEFAULT 'ok',
      open_task_count integer NOT NULL DEFAULT 0,
      next_step_summary text,
      ai_refined_at timestamp,
      recomputed_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS member_reminders (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      item_key text,
      title text,
      time text NOT NULL,
      days_of_week jsonb NOT NULL DEFAULT '[0,1,2,3,4,5,6]'::jsonb,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `ALTER TABLE member_daily_reports ADD COLUMN IF NOT EXISTS item_minutes jsonb NOT NULL DEFAULT '{}'::jsonb`,
    `ALTER TABLE member_daily_reports ADD COLUMN IF NOT EXISTS total_productive_minutes integer NOT NULL DEFAULT 0`,
    `ALTER TABLE member_sharing_settings ADD COLUMN IF NOT EXISTS share_productive_time boolean NOT NULL DEFAULT false`,
    `ALTER TABLE member_sharing_settings ADD COLUMN IF NOT EXISTS share_screen_time boolean NOT NULL DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS member_screen_time_records (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
      record_date date NOT NULL,
      minutes integer NOT NULL DEFAULT 0,
      data_source text NOT NULL DEFAULT 'manual',
      was_shared_at_submit boolean NOT NULL DEFAULT false,
      note text,
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS member_screen_time_acc_date_idx ON member_screen_time_records(member_account_id, record_date)`,
    `CREATE TABLE IF NOT EXISTS voice_command_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      user_role text NOT NULL,
      transcript text NOT NULL,
      intent text NOT NULL,
      entities jsonb NOT NULL DEFAULT '{}'::jsonb,
      confidence integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'pending_confirm',
      error text,
      latency_ms integer NOT NULL DEFAULT 0,
      undo_payload jsonb,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS feature_care_screen_time_signal boolean NOT NULL DEFAULT false`,
    `ALTER TABLE member_sharing_settings ADD COLUMN IF NOT EXISTS screen_time_detail text NOT NULL DEFAULT 'total'`,
    `ALTER TABLE member_screen_time_records ADD COLUMN IF NOT EXISTS pickups integer`,
    `ALTER TABLE member_screen_time_records ADD COLUMN IF NOT EXISTS categories jsonb`,
    `ALTER TABLE member_screen_time_records ADD COLUMN IF NOT EXISTS top_apps jsonb`,
    `ALTER TABLE member_screen_time_records ADD COLUMN IF NOT EXISTS confidence double precision`,
    `ALTER TABLE member_screen_time_records ADD COLUMN IF NOT EXISTS source_detail text`,
    `CREATE TABLE IF NOT EXISTS member_screen_time_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      record_date date NOT NULL,
      minutes integer NOT NULL DEFAULT 0,
      data_source text NOT NULL DEFAULT 'manual',
      source_detail text,
      pickups integer,
      categories jsonb,
      top_apps jsonb,
      confidence double precision,
      action text NOT NULL DEFAULT 'saved',
      reason text,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS member_screen_time_log_acc_date_idx ON member_screen_time_log(member_account_id, record_date)`,
    `CREATE TABLE IF NOT EXISTS usage_sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      member_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      session_date date NOT NULL,
      active_seconds integer NOT NULL DEFAULT 0,
      last_heartbeat_at timestamp NOT NULL DEFAULT now(),
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS usage_sessions_acc_date_idx ON usage_sessions(member_account_id, session_date)`,
    `ALTER TABLE member_accounts ADD COLUMN IF NOT EXISTS ask_tour_on_login boolean NOT NULL DEFAULT true`,
    `CREATE TABLE IF NOT EXISTS tour_progress (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      tour_id text NOT NULL,
      version integer NOT NULL DEFAULT 1,
      last_step integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'in_progress',
      completed_at timestamp,
      open_count integer NOT NULL DEFAULT 0,
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS tour_progress_account_tour_idx ON tour_progress(account_id, tour_id)`,
    // Phase G: My Circle additive migrations (idempotent)
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS added_via text DEFAULT 'admin'`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS review_status text DEFAULT 'approved'`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS consent_note text`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS removed_by_supervisor_at timestamptz`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS removed_reason text`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS phone_normalized text`,
    `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS relationship_label text`,
    `CREATE INDEX IF NOT EXISTS contacts_phone_normalized_idx ON contacts(phone_normalized)`,
    `ALTER TABLE member_assignments ADD COLUMN IF NOT EXISTS relation text NOT NULL DEFAULT 'responsible'`,
    `ALTER TABLE member_assignments ADD COLUMN IF NOT EXISTS is_primary boolean NOT NULL DEFAULT true`,
    `ALTER TABLE member_assignments ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'admin'`,
    `ALTER TABLE tracker_items ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'both'`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS feature_member_add_people boolean DEFAULT true`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS max_people_per_member integer DEFAULT 50`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS require_approval_for_member_added boolean DEFAULT false`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS require_monitoring_for_supervisor boolean DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS contact_amal_records (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      recorded_by_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      record_date date NOT NULL,
      items jsonb NOT NULL DEFAULT '[]'::jsonb,
      note text,
      source text NOT NULL DEFAULT 'supervisor',
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS contact_amal_records_unique_idx ON contact_amal_records(contact_id, record_date, recorded_by_account_id)`,
    `CREATE TABLE IF NOT EXISTS person_duplicate_flags (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      new_contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      existing_contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      requested_by_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      status text NOT NULL DEFAULT 'open',
      resolved_by uuid REFERENCES member_accounts(id) ON DELETE SET NULL,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS person_duplicate_flags_status_idx ON person_duplicate_flags(status)`,
    `CREATE TABLE IF NOT EXISTS circle_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid REFERENCES member_accounts(id) ON DELETE SET NULL,
      action text NOT NULL,
      contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
      meta jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS circle_audit_log_account_idx ON circle_audit_log(account_id, created_at)`,
    // Backfill supervisor assignments for legacy contacts created by non-admin accounts
    `INSERT INTO member_assignments (responsible_account_id, contact_id, relation, is_primary, source)
     SELECT c.created_by_account_id, c.id, 'supervisor', true, 'self_added'
     FROM contacts c
     JOIN member_accounts ma ON ma.id = c.created_by_account_id
     WHERE c.created_by_account_id IS NOT NULL
       AND c.removed_by_supervisor_at IS NULL
     ON CONFLICT (responsible_account_id, contact_id) DO NOTHING`,
    // Mark legacy member-created contacts with added_via = 'member' when added_via is still null/default for member accounts
    `UPDATE contacts c
     SET added_via = 'member'
     FROM member_accounts ma
     WHERE c.created_by_account_id = ma.id
       AND ma.role = 'member'
       AND (c.added_via IS NULL OR c.added_via = 'admin')`,
    // Backfill phone_normalized for existing contacts that have a phone
    `UPDATE contacts
     SET phone_normalized = CASE
       WHEN regexp_replace(phone, '[^0-9]', '', 'g') ~ '^8801[0-9]{9}$' THEN '0' || substring(regexp_replace(phone, '[^0-9]', '', 'g') from 4)
       WHEN regexp_replace(phone, '[^0-9]', '', 'g') ~ '^01[0-9]{9}$' THEN regexp_replace(phone, '[^0-9]', '', 'g')
       WHEN regexp_replace(phone, '[^0-9]', '', 'g') ~ '^1[0-9]{9}$' THEN '0' || regexp_replace(phone, '[^0-9]', '', 'g')
       ELSE NULLIF(regexp_replace(phone, '[^0-9]', '', 'g'), '')
     END
     WHERE phone IS NOT NULL AND phone_normalized IS NULL`,
    // Phase H: Islamic QA & Knowledge Base branding_settings columns
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS feature_islamic_qa boolean DEFAULT true`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS islamic_qa_quick_daily_limit integer DEFAULT 30`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS islamic_qa_deep_daily_limit integer DEFAULT 3`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS islamic_qa_retention_days integer DEFAULT 90`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS islamic_qa_search_monthly_limit integer DEFAULT 4000`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS islamic_qa_search_month text`,
    `ALTER TABLE branding_settings ADD COLUMN IF NOT EXISTS islamic_qa_search_monthly_count integer DEFAULT 0`,
    // Phase H tables
    `CREATE TABLE IF NOT EXISTS islamic_sources (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      title text NOT NULL,
      title_bn text,
      type text NOT NULL,
      author text,
      madhhab text,
      language text NOT NULL DEFAULT 'bn',
      license text NOT NULL,
      url text,
      trust_tier integer NOT NULL DEFAULT 2,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS islamic_passages (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      source_id uuid NOT NULL REFERENCES islamic_sources(id) ON DELETE CASCADE,
      ref text NOT NULL,
      book text,
      chapter text,
      number text,
      grade text,
      narrator text,
      arabic_text text,
      bangla_text text NOT NULL,
      english_text text,
      topic_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
      keywords text,
      source_url text,
      embedding_json jsonb,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS islamic_passages_source_idx ON islamic_passages(source_id)`,
    `CREATE INDEX IF NOT EXISTS islamic_passages_ref_idx ON islamic_passages(ref)`,
    `CREATE TABLE IF NOT EXISTS trusted_domains (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      domain text NOT NULL UNIQUE,
      label_bn text NOT NULL,
      madhhab text,
      trust_tier integer NOT NULL DEFAULT 2,
      is_active boolean NOT NULL DEFAULT true,
      notes text,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS qa_threads (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      title text NOT NULL,
      madhhab text NOT NULL DEFAULT 'hanafi',
      topic text,
      last_message_at timestamp NOT NULL DEFAULT now(),
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS qa_threads_account_idx ON qa_threads(account_id, last_message_at)`,
    `CREATE TABLE IF NOT EXISTS qa_messages (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      thread_id uuid NOT NULL REFERENCES qa_threads(id) ON DELETE CASCADE,
      role text NOT NULL,
      content text NOT NULL,
      payload jsonb,
      verification_status text,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS qa_messages_thread_idx ON qa_messages(thread_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS qa_feedback (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      message_id uuid NOT NULL REFERENCES qa_messages(id) ON DELETE CASCADE,
      account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      rating text NOT NULL,
      reason text,
      reported_wrong boolean NOT NULL DEFAULT false,
      resolved boolean NOT NULL DEFAULT false,
      resolved_by uuid REFERENCES member_accounts(id) ON DELETE SET NULL,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS qa_feedback_resolved_idx ON qa_feedback(reported_wrong, resolved)`,
    `CREATE TABLE IF NOT EXISTS verified_answers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      question_norm text NOT NULL,
      question_display text NOT NULL,
      madhhab text NOT NULL DEFAULT 'hanafi',
      topic text NOT NULL DEFAULT 'general',
      short_answer text NOT NULL,
      detailed_answer text,
      evidence_passage_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
      scholars_views jsonb NOT NULL DEFAULT '[]'::jsonb,
      cautions jsonb NOT NULL DEFAULT '[]'::jsonb,
      verified_by_account_id uuid REFERENCES member_accounts(id) ON DELETE SET NULL,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS verified_answers_norm_idx ON verified_answers(question_norm)`,
    `CREATE TABLE IF NOT EXISTS qa_cache (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      cache_key text NOT NULL UNIQUE,
      question_norm text NOT NULL,
      madhhab text NOT NULL DEFAULT 'hanafi',
      payload jsonb NOT NULL,
      expires_at timestamp NOT NULL,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS research_jobs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      thread_id uuid REFERENCES qa_threads(id) ON DELETE SET NULL,
      question text NOT NULL,
      madhhab text NOT NULL DEFAULT 'hanafi',
      status text NOT NULL DEFAULT 'queued',
      progress_label_bn text,
      interaction_id text,
      result_payload jsonb,
      full_report_text text,
      error text,
      notified boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now(),
      completed_at timestamp
    )`,
    `CREATE INDEX IF NOT EXISTS research_jobs_account_idx ON research_jobs(account_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS scholar_questions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      asked_by_account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      thread_id uuid REFERENCES qa_threads(id) ON DELETE SET NULL,
      question text NOT NULL,
      madhhab text NOT NULL DEFAULT 'hanafi',
      ai_draft_payload jsonb,
      status text NOT NULL DEFAULT 'open',
      answered_by_account_id uuid REFERENCES member_accounts(id) ON DELETE SET NULL,
      scholar_answer text,
      scholar_references text,
      verified_answer_id uuid REFERENCES verified_answers(id) ON DELETE SET NULL,
      answered_at timestamp,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS scholar_questions_status_idx ON scholar_questions(status, created_at)`,
    `CREATE TABLE IF NOT EXISTS qa_usage_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
      mode text NOT NULL,
      from_cache boolean NOT NULL DEFAULT false,
      used_web_search boolean NOT NULL DEFAULT false,
      verification_status text,
      latency_ms integer NOT NULL DEFAULT 0,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS qa_usage_logs_account_idx ON qa_usage_logs(account_id, created_at)`,
  ];

  for (const sql of statements) {
    try {
      await pool.query(sql);
    } catch (err) {
      console.error('[DB Ensure Tables Warning]', (err as any)?.message || err);
    }
  }

  // Idempotent seed for tracker_items ONLY if table is empty
  try {
    const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM tracker_items`);
    if ((countRes.rows[0]?.cnt ?? 0) === 0) {
      for (const item of INITIAL_TRACKER_ITEMS) {
        await pool.query(
          `INSERT INTO tracker_items (key, bangla_label, "group", audience, is_active, display_order)
           VALUES ($1, $2, $3, $4, true, $5)
           ON CONFLICT (key) DO NOTHING`,
          [item.key, item.banglaLabel, item.group, item.audience, item.displayOrder]
        );
      }
    }
  } catch (err) {
    console.error('[DB Seed Tracker Items Warning]', (err as any)?.message || err);
  }

  // Replace legacy placeholder logo (or set default logo if unset) with the uploaded Kotbari Dawah Movement logo
  try {
    const brandRes = await pool.query(`SELECT id, primary_logo, mobile_logo, favicon FROM branding_settings WHERE id = 1`);
    if (brandRes.rows.length === 0) {
      await pool.query(
        `INSERT INTO branding_settings (id, primary_logo, mobile_logo, favicon)
         VALUES (1, $1, $1, $1) ON CONFLICT (id) DO NOTHING`,
        [DEFAULT_BRAND_LOGO_URL]
      );
    } else {
      const row = brandRes.rows[0];
      const legacyAistudioLogo = '/assets/aistudio/e2e2df32-f624-464c-bbf2-dd5e68b4722a_268f824d.jpg';
      const isLegacyPrimary =
        !row.primary_logo ||
        (typeof row.primary_logo === 'string' &&
          (row.primary_logo.startsWith('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQ') ||
            row.primary_logo === legacyAistudioLogo));
      const needsSync =
        isLegacyPrimary ||
        row.mobile_logo === legacyAistudioLogo ||
        row.favicon === legacyAistudioLogo;
      if (needsSync) {
        await pool.query(
          `UPDATE branding_settings
           SET primary_logo = CASE WHEN primary_logo IS NULL OR primary_logo = '' OR primary_logo LIKE 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQ%' OR primary_logo = $2 THEN $1 ELSE primary_logo END,
               mobile_logo = CASE WHEN mobile_logo IS NULL OR mobile_logo = '' OR mobile_logo LIKE 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQ%' OR mobile_logo = $2 THEN $1 ELSE mobile_logo END,
               favicon = CASE WHEN favicon IS NULL OR favicon = '' OR favicon LIKE 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQ%' OR favicon = $2 THEN $1 ELSE favicon END,
               updated_at = now()
           WHERE id = 1`,
          [DEFAULT_BRAND_LOGO_URL, legacyAistudioLogo]
        );
      }
    }
  } catch (err) {
    console.error('[DB Sync Logo Warning]', (err as any)?.message || err);
  }

  // Idempotent seed & incremental sync for Islamic Knowledge Base & Trusted Domains
  try {
    for (const d of SEED_TRUSTED_DOMAINS) {
      await pool.query(
        `INSERT INTO trusted_domains (domain, label_bn, madhhab, trust_tier, notes, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         ON CONFLICT (domain) DO NOTHING`,
        [d.domain, d.labelBn, d.madhhab, d.trustTier, d.notes]
      );
    }

    const existingSrcRes = await pool.query(`SELECT id, url, title FROM islamic_sources`);
    const slugToId = new Map<string, string>();
    for (const s of SEED_ISLAMIC_SOURCES) {
      const matched = existingSrcRes.rows.find(
        (r: any) => (r.title && r.title === s.title) || (r.url && r.url === s.url)
      );
      if (matched?.id) {
        slugToId.set(s.slug, matched.id);
      } else {
        const res = await pool.query(
          `INSERT INTO islamic_sources (title, title_bn, type, author, madhhab, language, license, url, trust_tier, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
           RETURNING id`,
          [s.title, s.titleBn, s.type, s.author, s.madhhab, s.language, s.license, s.url, s.trustTier]
        );
        if (res.rows[0]?.id) {
          slugToId.set(s.slug, res.rows[0].id);
        }
      }
    }

    const existingRefRes = await pool.query(`SELECT id, ref FROM islamic_passages`);
    const existingRefs = new Set<string>(existingRefRes.rows.map((r: any) => String(r.ref || '').trim()));
    const refToPassageId = new Map<string, string>(
      existingRefRes.rows.map((r: any) => [String(r.ref || '').trim(), String(r.id)])
    );

    for (const p of SEED_ISLAMIC_PASSAGES) {
      const sourceId = slugToId.get(p.sourceSlug);
      if (!sourceId || existingRefs.has(p.ref.trim())) continue;
      const insPas = await pool.query(
        `INSERT INTO islamic_passages (source_id, ref, book, number, grade, narrator, arabic_text, bangla_text, topic_tags, keywords, source_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
         RETURNING id`,
        [
          sourceId,
          p.ref,
          p.book || null,
          p.number || null,
          p.grade || null,
          p.narrator || null,
          p.arabicText || null,
          p.banglaText,
          JSON.stringify(p.topicTags || []),
          p.keywords || null,
          p.sourceUrl || null,
        ]
      );
      existingRefs.add(p.ref.trim());
      if (insPas.rows[0]?.id) {
        refToPassageId.set(p.ref.trim(), String(insPas.rows[0].id));
      }
    }

    const existingFaqRes = await pool.query(`SELECT question_norm FROM verified_answers`);
    const existingFaqNorms = new Set<string>(
      existingFaqRes.rows.map((r: any) => String(r.question_norm || '').trim())
    );
    for (const faq of SEED_VERIFIED_ANSWERS) {
      const qKey = faq.questionNorm.trim();
      if (!qKey || existingFaqNorms.has(qKey)) continue;
      const evidenceIds = (faq.evidenceRefs || [])
        .map((r) => refToPassageId.get(r.trim()))
        .filter((id): id is string => Boolean(id));
      await pool.query(
        `INSERT INTO verified_answers (question_norm, question_display, madhhab, topic, short_answer, detailed_answer, evidence_passage_ids, scholars_views, cautions, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, true)`,
        [
          qKey,
          faq.questionDisplay,
          faq.madhhab,
          faq.topic,
          faq.shortAnswer,
          faq.detailedAnswer,
          JSON.stringify(evidenceIds),
          JSON.stringify(faq.scholarsViews || []),
          JSON.stringify(faq.cautions || []),
        ]
      );
      existingFaqNorms.add(qKey);
    }
  } catch (err) {
    console.error('[DB Seed Islamic KB Warning]', (err as any)?.message || err);
  }

  _aiTablesEnsured = true;
};

