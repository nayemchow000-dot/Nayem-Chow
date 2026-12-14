import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema-base.ts',
  out: './drizzle',
  dialect: 'postgresql',
  tablesFilter: [
    'contacts',
    'salah_records',
    'activity_records',
    'follow_ups',
    'observations',
    'general_activities',
    'custom_categories',
    'branding_settings',
    'member_accounts',
  ],
  dbCredentials: process.env.SQL_HOST
    ? {
        host: process.env.SQL_HOST,
        user: process.env.SQL_ADMIN_USER || process.env.SQL_USER || 'ai_studio_admin',
        password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '',
        database: process.env.SQL_DB_NAME || 'postgres',
        ssl: false,
      }
    : {
        url: process.env.DATABASE_URL as string,
      },
});
