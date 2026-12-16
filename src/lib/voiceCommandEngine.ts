import { Type, FunctionCallingConfigMode, type FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import { db } from "../db/db";
import {
  contacts,
  customCategories,
  followUps,
  salahRecords,
  activityRecords,
  careTasks,
  trackerItems,
  memberDailyReports,
  memberNotes,
  memberSharingSettings,
  memberSharingLog,
  voiceCommandLogs,
  memberAssignments,
  contactAmalRecords,
  personDuplicateFlags,
  circleAuditLog,
} from "../db/schema";
import { eq, desc, and, asc, inArray } from "drizzle-orm";
import {
  ResolvedAuthUser,
  canAccessContact,
  canCareForContact,
  canUseVoiceForContact,
  canMemberAddPeople,
  getPortalFeatureFlags,
} from "./accessControl";
import { normalizeBdPhone, sanitizePlainText, isLikelySamePersonName } from "./circleUtils";
import {
  discoverModels,
  getAiClient,
  getPrimaryModel,
  getModelChain,
  buildThinkingConfig,
  isModelNotFoundError,
  markModelUnavailable,
  markModelCooldown,
  resolveGeminiApiKey,
} from "./models";
import {
  resolveMemberMatches,
  resolveDhakaDateExpression,
  resolveStageFromText,
  resolveCategoryFromText,
  extractFirstNumber,
  convertBengaliDigits,
  normalizeBengali,
  type MemberCandidate,
} from "./voiceEntities";
import { getDhakaDateStr, computeProductiveMinutes, formatDhakaDisplayDateBn } from "./dhakaTime";
import { completeCareTaskAndGenerateNext, recomputeCareForContact } from "./careRadar";
import { askIslamicQuestion, checkAndEnforceDailyQuota } from "./islamicQa";
import { STAGES, type IslamicMadhhab } from "../types";

// ==========================================
// 1. STRICT ZOD INTENT REGISTRY
// ==========================================

export const NAV_TARGET_ROUTES: Record<string, string> = {
  dashboard: "/",
  today: "/today",
  contacts: "/contacts",
  categories: "/categories",
  activities: "/activities",
  analytics: "/analytics",
  monitoring: "/monitoring",
  ai_dashboard: "/ai-dashboard",
  my_track: "/my-track",
  my_circle: "/my-circle",
  my_time: "/my-time",
  my_reports: "/my-reports",
  my_dashboard: "/my-dashboard",
  my_settings: "/my-settings",
  settings: "/settings",
  admin_accounts: "/admin/accounts",
  help: "/help",
  islamic_qa: "/islamic-qa",
};

const navigateSchema = z.object({
  target: z.enum([
    "dashboard",
    "today",
    "contacts",
    "categories",
    "activities",
    "analytics",
    "monitoring",
    "ai_dashboard",
    "my_track",
    "my_circle",
    "my_time",
    "my_reports",
    "my_dashboard",
    "my_settings",
    "settings",
    "admin_accounts",
    "help",
    "islamic_qa",
  ]),
});

const setThemeSchema = z.object({
  theme: z.enum(["forest", "ivory", "orchid", "auto", "dark", "light", "toggle"]),
});

const searchMemberSchema = z.object({
  query: z.string().trim().min(1).max(120),
  openProfile: z.boolean().optional().default(true),
});

const addMemberSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).optional().nullable(),
  area: z.string().trim().max(120).optional().nullable(),
  stage: z.coerce.number().int().min(1).max(16).optional().nullable(),
});

const updateMemberSchema = z.object({
  memberQuery: z.string().trim().min(1).max(120),
  stage: z.coerce.number().int().min(1).max(16).optional().nullable(),
  categoryName: z.string().trim().max(120).optional().nullable(),
});

const addFollowupSchema = z.object({
  memberQuery: z.string().trim().min(1).max(120),
  dateExpression: z.string().trim().max(80).optional().nullable(),
  topic: z.string().trim().max(300).optional().nullable(),
  nextAction: z.string().trim().max(300).optional().nullable(),
  durationMinutes: z.coerce.number().int().min(0).max(600).optional().nullable(),
});

const startVoiceObservationSchema = z.object({
  memberQuery: z.string().trim().min(1).max(120),
  noteText: z.string().trim().max(2000).optional().nullable(),
});

const logSalahOrActivitySchema = z.object({
  memberQuery: z.string().trim().min(1).max(120),
  dateExpression: z.string().trim().max(80).optional().nullable(),
  salahName: z.enum(["fajr", "dhuhr", "asr", "maghrib", "isha"]).optional().nullable(),
  salahStatus: z.enum(["jamaah", "on_time", "late", "missed"]).optional().nullable(),
  activityType: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const careRadarQuerySchema = z.object({
  urgencyFilter: z.enum(["all", "urgent", "soon"]).optional().default("all"),
});

const careTaskActionSchema = z.object({
  memberQuery: z.string().trim().max(120).optional().nullable(),
  action: z.enum(["complete", "snooze"]),
  outcome: z.string().trim().max(300).optional().nullable(),
  snoozeDays: z.coerce.number().int().min(1).max(60).optional().nullable(),
});

const myTrackLogItemsSchema = z.object({
  itemHints: z.array(z.string().trim()).min(1).max(12),
  dateExpression: z.string().trim().max(80).optional().nullable(),
  submitNow: z.boolean().optional().default(false),
});

const myTrackSubmitOrSkipSchema = z.object({
  action: z.enum(["submit", "skip"]),
  dateExpression: z.string().trim().max(80).optional().nullable(),
});

const myTrackAddNoteSchema = z.object({
  noteBody: z.string().trim().min(1).max(2000),
  dateExpression: z.string().trim().max(80).optional().nullable(),
});

const myTrackToggleMonitoringSchema = z.object({
  enabled: z.boolean(),
});

const summaryReportSchema = z.object({
  range: z.enum(["today", "week", "month"]).optional().default("week"),
});

const emptySchema = z.object({});

const refuseDeleteSchema = z.object({
  targetDescription: z.string().trim().max(200).optional().nullable(),
});

const tourControlSchema = z.object({
  action: z.enum(["start", "next", "prev", "skip"]),
});

const circleAddPersonSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).optional().nullable(),
  area: z.string().trim().max(120).optional().nullable(),
  relationshipLabel: z.string().trim().max(80).optional().nullable(),
});

const circleLogAmalSchema = z.object({
  memberQuery: z.string().trim().min(1).max(120),
  dateExpression: z.string().trim().max(80).optional().nullable(),
  itemHints: z.array(z.string().trim()).optional().default([]),
  note: z.string().trim().max(1000).optional().nullable(),
});

const circleAddFollowupSchema = z.object({
  memberQuery: z.string().trim().min(1).max(120),
  dateExpression: z.string().trim().max(80).optional().nullable(),
  topic: z.string().trim().max(300).optional().nullable(),
  nextAction: z.string().trim().max(300).optional().nullable(),
});

const islamicQaAskSchema = z.object({
  question: z.string().trim().min(2).max(1000),
  madhhab: z.enum(["hanafi", "all", "shafii", "maliki", "hanbali"]).optional().default("hanafi"),
});

// ==========================================
// 2. GEMINI FUNCTION DECLARATIONS
// ==========================================

const VOICE_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "navigate_page",
    description: "Navigate to a portal screen/page (e.g., dashboard, contacts/members, categories, activities, analytics, monitoring, ai_dashboard, my_track, my_time, my_reports, my_dashboard, settings, admin_accounts).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          enum: Object.keys(NAV_TARGET_ROUTES),
          description: "Target screen identifier.",
        },
      },
      required: ["target"],
    },
  },
  {
    name: "set_theme",
    description: "Change the UI color theme between forest (dark), ivory (light), orchid (violet light), auto (system), or toggle theme.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        theme: { type: Type.STRING, enum: ["forest", "ivory", "orchid", "auto", "dark", "light", "toggle"] },
      },
      required: ["theme"],
    },
  },
  {
    name: "search_or_open_member",
    description: "Search for a Dawah brother/member by name, area, or phone tail and optionally open their profile.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Member name, phone suffix, or area." },
        openProfile: { type: Type.BOOLEAN, description: "True to open profile directly if clear match." },
      },
      required: ["query"],
    },
  },
  {
    name: "add_member",
    description: "Add a new Dawah member/brother with name and optional phone, area, and stage (1-16).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        phone: { type: Type.STRING },
        area: { type: Type.STRING },
        stage: { type: Type.INTEGER },
      },
      required: ["name"],
    },
  },
  {
    name: "update_member_stage_or_category",
    description: "Update an existing member's growth stage (1-16) or assign a category tag.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memberQuery: { type: Type.STRING },
        stage: { type: Type.INTEGER },
        categoryName: { type: Type.STRING },
      },
      required: ["memberQuery"],
    },
  },
  {
    name: "add_followup",
    description: "Schedule or log a follow-up / next action for a member (e.g. 'আগামী শুক্রবারের ফলো-আপ').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memberQuery: { type: Type.STRING },
        dateExpression: { type: Type.STRING, description: "Bengali/English date expression like আজ, আগামীকাল, আগামী শুক্রবার, ৩ দিন পর." },
        topic: { type: Type.STRING },
        nextAction: { type: Type.STRING },
        durationMinutes: { type: Type.INTEGER },
      },
      required: ["memberQuery"],
    },
  },
  {
    name: "start_voice_observation",
    description: "Open the voice observation review modal for a member with transcribed note text (admin/responsible review before saving).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memberQuery: { type: Type.STRING },
        noteText: { type: Type.STRING },
      },
      required: ["memberQuery"],
    },
  },
  {
    name: "log_member_salah_or_activity",
    description: "Log a member's salah status (fajr/dhuhr/asr/maghrib/isha -> jamaah/on_time/late/missed) or Dawah activity attendance.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memberQuery: { type: Type.STRING },
        dateExpression: { type: Type.STRING },
        salahName: { type: Type.STRING, enum: ["fajr", "dhuhr", "asr", "maghrib", "isha"] },
        salahStatus: { type: Type.STRING, enum: ["jamaah", "on_time", "late", "missed"] },
        activityType: { type: Type.STRING },
        notes: { type: Type.STRING },
      },
      required: ["memberQuery"],
    },
  },
  {
    name: "care_radar_query",
    description: "Ask Care Radar which members need follow-up or attention today ('আজ কার খোঁজ নেওয়া দরকার?').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        urgencyFilter: { type: Type.STRING, enum: ["all", "urgent", "soon"] },
      },
    },
  },
  {
    name: "care_task_action",
    description: "Mark a Care Radar task as done ('করেছি') or snooze/remind later ('৩ দিন পর মনে করাও').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memberQuery: { type: Type.STRING, description: "Member name if mentioned." },
        action: { type: Type.STRING, enum: ["complete", "snooze"] },
        outcome: { type: Type.STRING },
        snoozeDays: { type: Type.INTEGER },
      },
      required: ["action"],
    },
  },
  {
    name: "my_track_log_items",
    description: "Log one or more personal daily Amal/Dawah items in My Dawah Track (e.g., ফজরের জামাত, কুরআন তিলাওয়াত, যিকর, তাহাজ্জুদ, ইলমি মুহাজারা, দাওয়াহ).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        itemHints: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Keywords or Bengali phrases describing which tracker items were done.",
        },
        dateExpression: { type: Type.STRING, description: "আজ or গতকাল (defaults to আজ)." },
        submitNow: { type: Type.BOOLEAN },
      },
      required: ["itemHints"],
    },
  },
  {
    name: "my_track_submit_or_skip",
    description: "Submit today's My Dawah Track daily report ('আজকের রিপোর্ট জমা দাও') or skip today ('আজ বাদ দাও').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, enum: ["submit", "skip"] },
        dateExpression: { type: Type.STRING },
      },
      required: ["action"],
    },
  },
  {
    name: "my_track_add_note",
    description: "Save a personal reflection or note in My Dawah Track ('নোটে লেখো ...').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        noteBody: { type: Type.STRING },
        dateExpression: { type: Type.STRING },
      },
      required: ["noteBody"],
    },
  },
  {
    name: "my_track_toggle_monitoring",
    description: "Turn personal monitoring/sharing on or off for My Dawah Track ('মনিটরিং চালু/বন্ধ করো').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN },
      },
      required: ["enabled"],
    },
  },
  {
    name: "summary_report",
    description: "Show summary report for today, this week, or this month ('এই সপ্তাহের সারসংক্ষেপ').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        range: { type: Type.STRING, enum: ["today", "week", "month"] },
      },
    },
  },
  {
    name: "help_commands",
    description: "Explain what voice commands the user can speak ('কী কী বলতে পারি?', 'সাহায্য').",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "refuse_delete",
    description: "MUST be called whenever user asks to delete/remove/erase any member, account, record, report, or category.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetDescription: { type: Type.STRING },
      },
    },
  },
  {
    name: "tour_control",
    description: "Start, advance, rewind, or skip the interactive app guided tour ('ট্যুর শুরু করো', 'পরের ধাপ', 'আগের ধাপ', 'ট্যুর বাদ দাও').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, enum: ["start", "next", "prev", "skip"] },
      },
      required: ["action"],
    },
  },
  {
    name: "circle_add_person",
    description: "Add a new supervised person to the logged-in user's My Circle ('আমার তত্ত্বাবধানে' — e.g. 'নতুন সদস্য যোগ করো, নাম রাকিব, এলাকা রামপুর').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        phone: { type: Type.STRING },
        area: { type: Type.STRING },
        relationshipLabel: { type: Type.STRING },
      },
      required: ["name"],
    },
  },
  {
    name: "circle_log_amal",
    description: "Record daily Amal checklist items for a person in My Circle (e.g. 'রাকিবের আজ ফজরের জামাত হয়েছে, কুরআন পড়েনি').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memberQuery: { type: Type.STRING },
        dateExpression: { type: Type.STRING },
        itemHints: { type: Type.ARRAY, items: { type: Type.STRING } },
        note: { type: Type.STRING },
      },
      required: ["memberQuery"],
    },
  },
  {
    name: "circle_query_pending",
    description: "Ask which people in My Circle still need today's Amal record ('আজ কার আমল রেকর্ড বাকি?').",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "circle_add_followup",
    description: "Schedule or log a follow-up reminder for a person in My Circle ('রাকিবকে কাল ফোন করতে হবে').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        memberQuery: { type: Type.STRING },
        dateExpression: { type: Type.STRING },
        topic: { type: Type.STRING },
        nextAction: { type: Type.STRING },
      },
      required: ["memberQuery"],
    },
  },
  {
    name: "islamic_qa_ask",
    description: "Answer a verified evidence-backed Islamic jurisprudence (Masalah / Fiqh / Quran / Hadith / Dawah) question in Bengali ('মাসআলা: সফরে নামাজ কসর কখন পড়ব?', 'ভুলে খেয়ে ফেললে রোজা ভাঙবে কিনা?').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING, description: "The Bengali Islamic question." },
        madhhab: { type: Type.STRING, description: "Optional madhhab: hanafi, all, shafii, maliki, or hanbali." },
      },
      required: ["question"],
    },
  },
];

export interface VoiceClientAction {
  type: "navigate" | "set_theme" | "open_voice_observation" | "refresh_data" | "tour_control";
  route?: string;
  theme?: "forest" | "ivory" | "orchid" | "auto" | "dark" | "light" | "toggle";
  contactId?: string;
  contactName?: string;
  noteText?: string;
  tourAction?: "start" | "next" | "prev" | "skip";
}

export interface VoiceCommandResponse {
  logId: string;
  transcript: string;
  intent: string;
  entities: Record<string, any>;
  confidence: number;
  status: "executed" | "pending_confirm" | "ambiguous" | "refused" | "cancelled" | "undone" | "error";
  needsConfirmation: boolean;
  spokenReply: string;
  actionPreview?: string;
  candidates?: MemberCandidate[];
  clientAction?: VoiceClientAction | null;
  undoAvailable?: boolean;
  data?: any;
  latencyMs: number;
}

// ==========================================
// 3. ROLE PERMISSIONS & HELP COPY
// ==========================================

const MEMBER_ALLOWED_INTENTS = new Set([
  "navigate_page",
  "set_theme",
  "tour_control",
  "my_track_log_items",
  "my_track_submit_or_skip",
  "my_track_add_note",
  "my_track_toggle_monitoring",
  "circle_add_person",
  "circle_log_amal",
  "circle_query_pending",
  "circle_add_followup",
  "summary_report",
  "help_commands",
  "refuse_delete",
  "islamic_qa_ask",
]);

const MEMBER_ALLOWED_NAV_TARGETS = new Set([
  "my_track",
  "my_circle",
  "my_time",
  "my_reports",
  "my_dashboard",
  "my_settings",
  "ai_dashboard",
  "dashboard", // MemberHome Launcher on /
  "help",
  "islamic_qa",
]);

function buildHelpReply(role: ResolvedAuthUser["role"]): string {
  if (role === "member") {
    return (
      "আপনি বলতে পারেন:\n" +
      "• মাসআলা ও প্রশ্নোত্তর: “মাসআলা: সফরে নামাজ কসর কখন পড়ব?”\n" +
      "• আমার আমল: “আজ ফজরের জামাতে গিয়েছি”, “আজকের রিপোর্ট জমা দাও”\n" +
      "• আমার তত্ত্বাবধানে: “নতুন সদস্য যোগ করো, নাম রাকিব, এলাকা রামপুর”\n" +
      "• তত্ত্বাবধানের আমল: “রাকিবের আজ ফজরের জামাত হয়েছে” বা “আজ কার আমল রেকর্ড বাকি?”\n" +
      "• পেজ ও থিম: “মাসআলা পেজে যাও”, “আমার তত্ত্বাবধানে যাও”"
    );
  }
  return (
    "আপনি বলতে পারেন:\n" +
    "• মাসআলা ও প্রশ্নোত্তর: “মাসআলা: সফরে নামাজ কসর কখন পড়ব?”\n" +
    "• নেভিগেশন: “সদস্য তালিকায় যাও”, “কেয়ার/মনিটরিং দেখাও”, “থিম বদলাও”\n" +
    "• সদস্য: “করিম ভাইয়ের প্রোফাইল খোলো”, “নতুন ভাই যোগ করো রহিম, এলাকা কোটবাড়ি”\n" +
    "• আপডেট: “তারিক ভাইকে স্টেজ ৫-এ নাও”, “শুক্রবারের ফলো-আপ যোগ করো”\n" +
    "• কেয়ার রাডার: “আজ কার খোঁজ নেওয়া দরকার?”, “করেছি”, “৩ দিন পর মনে করাও”"
  );
}

// ==========================================
// 4. DETERMINISTIC FALLBACK + HYBRID PARSER
// ==========================================

function isExplicitDeleteCommand(text: string): boolean {
  return /(ডিলিট|মুছে\s*(?:ফেল|দাও|দিন)|বাদ\s*করে\s*দাও|রিমুভ|delete\s+|erase\s+|remove\s+(?:member|contact|brother|account|note))/i.test(
    text
  );
}

function isIslamicOrGeneralQuestion(raw: string): boolean {
  const hasQuestionMark = /[?？]$/.test(raw.trim());
  const hasInterrogative =
    /(?:কী|কিভাবে|কীভাবে|কেমনে|কেন|কখন|কোথায়|কোথায়|কত|কয়|কয়টি|কারা|কাদের|কিনা|হয়\s*কি|হয়\s*কি|যায়\s*কি|যায়\s*কি|হবে\s*কি|পারব|পারবে|পারি|পারো|করা\s*উচিত|করব\s*কি|উচিত\s*কি|হুকুম|মাসআলা|মাসায়েল|বিধান|ফজিলত|গুরুত্ব|সওয়াব|শাস্তি|গুনাহ|জায়েজ|জায়েজ|নাজায়েজ|হারাম|হালাল|মাকরুহ|সুন্নত|ফরজ|ওয়াজিব|নফল|কাজা|কাফফারা|দলিল|ভঙ্গ|ভাঙবে|ভাঙ্গে|ভাঙে|পদ্ধতি|নিয়ম|নিয়ম|নিসাব)/i.test(
      raw
    );
  const isExplicitNavOrTrackerAction =
    /(?:পেজ|পাতা|তালিকা|প্রোফাইল|ড্যাশবোর্ড|সেটিংস|থিম).*(?:যাও|খোলো|দেখাও)|(?:রিপোর্ট|ট্র্যাক).*(?:জমা|সাবমিট|দাও)|(?:জমা\s*দাও|সাবমিট\s*করো|মনে\s*করাও|যোগ\s*করো|নোট\s*(?:লেখ|লিখ|রাখ))|আজ\s*কার\s*(?:খোঁজ|আমল\s*রেকর্ড\s*বাকি)|ট্যুর\s*(?:শুরু|বাদ|বন্ধ|পরের|আগের)|কী\s*কী\s*বলতে|কি\s*কি\s*বলতে/i.test(
      raw
    );
  if (isExplicitNavOrTrackerAction) return false;
  return hasQuestionMark || hasInterrogative;
}

function deterministicIntentFallback(
  text: string,
  userRole?: string
): {
  intent: string;
  args: Record<string, any>;
  confidence: number;
} {
  const raw = text.trim();
  const lower = raw.toLowerCase();
  const norm = normalizeBengali(raw);

  if (isExplicitDeleteCommand(raw)) {
    return { intent: "refuse_delete", args: { targetDescription: raw }, confidence: 0.99 };
  }

  if (/(?:ট্যুর|গাইড|walkthrough|tour)\s*(?:শুরু|চালু|দেখাও|খোলো|start)/i.test(raw) || /^ট্যুর শুরু/i.test(raw)) {
    return { intent: "tour_control", args: { action: "start" }, confidence: 0.96 };
  }
  if (/^(?:পরের\s*ধাপ|পরবর্তী\s*ধাপ|next\s*step)/i.test(raw) || /ট্যুর.*পরের/i.test(raw)) {
    return { intent: "tour_control", args: { action: "next" }, confidence: 0.95 };
  }
  if (/^(?:আগের\s*ধাপ|পূর্ববর্তী\s*ধাপ|prev(?:ious)?\s*step)/i.test(raw) || /ট্যুর.*আগের/i.test(raw)) {
    return { intent: "tour_control", args: { action: "prev" }, confidence: 0.95 };
  }
  if (/(?:ট্যুর|গাইড)\s*(?:বাদ|বন্ধ|শেষ|স্কিপ|skip|stop|close)/i.test(raw)) {
    return { intent: "tour_control", args: { action: "skip" }, confidence: 0.95 };
  }

  if (/(?:মাসআলা|প্রশ্নোত্তর)\s*(?:পেজ|পাতা).*(?:যাও|খোলো|দেখাও)/i.test(raw)) {
    return { intent: "navigate_page", args: { target: "islamic_qa" }, confidence: 0.93 };
  }

  if (/^(?:মাসআলা|প্রশ্ন)\s*[:ঃ]/i.test(raw) || /(?:কসর|যাকাত.*নিসাব|ওযু\s*ভাঙ|রোজা\s*ভাঙ|সহু\s*সিজদা|মাসেহ|জায়েজ\s*কিনা|হারাম\s*কিনা|হুকুম\s*কী|দলিল\s*কী|ইসলামে.*বিধান)/i.test(raw)) {
    const cleanQ = raw.replace(/^(?:মাসআলা|প্রশ্ন)\s*[:ঃ]\s*/i, "").trim() || raw;
    return { intent: "islamic_qa_ask", args: { question: cleanQ, madhhab: "hanafi" }, confidence: 0.94 };
  }

  if (/(?:সাহায্য|হেল্প|ট্যুর)\s*(?:পেজ|পাতা).*(?:যাও|খোলো|দেখাও)/i.test(raw)) {
    return { intent: "navigate_page", args: { target: "help" }, confidence: 0.92 };
  }

  if (/কী কী বলতে|কি কি বলতে|কি বলতে|কী বলতে|help|সাহায্য|হেল্প|command/i.test(raw)) {
    return { intent: "help_commands", args: {}, confidence: 0.94 };
  }

  if (/থিম|theme|ডার্ক|লাইট|ফরেস্ট|আইভরি|অর্কিড|অটো|dark mode|light mode|forest|ivory|orchid/i.test(raw)) {
    const theme = /অর্কিড|orchid|বেগুনি/i.test(raw)
      ? "orchid"
      : /আইভরি|ivory|লাইট|light|সাদা/i.test(raw)
      ? "ivory"
      : /অটো|auto|সিস্টেম/i.test(raw)
      ? "auto"
      : /ফরেস্ট|forest|ডার্ক|dark|কালো/i.test(raw)
      ? "forest"
      : "toggle";
    return { intent: "set_theme", args: { theme }, confidence: 0.92 };
  }

  if (/আজ\s*কার\s*আমল\s*রেকর্ড\s*বাকি|কার\s*আমল\s*রেকর্ড\s*বাকি|আমল\s*বাকি\s*আছে/i.test(raw)) {
    return { intent: "circle_query_pending", args: {}, confidence: 0.93 };
  }

  if (/আজ কার খোঁজ|কার খোঁজ নে|কেয়ার রাডার|care radar|কার ফলো-আপ জরুরি|ফলো-আপ বাকি/i.test(raw)) {
    return {
      intent: "care_radar_query",
      args: { urgencyFilter: /জরুরি|urgent/i.test(raw) ? "urgent" : "all" },
      confidence: 0.91,
    };
  }

  if (/সাপ্তাহিক সারসংক্ষেপ|সপ্তাহের সারসংক্ষেপ|মাসের সারসংক্ষেপ|রিপোর্ট দেখাও|summary|সারসংক্ষেপ/i.test(raw) && !/জমা/i.test(raw)) {
    const range = /মাস|month/i.test(raw) ? "month" : /আজ|today/i.test(raw) ? "today" : "week";
    return { intent: "summary_report", args: { range }, confidence: 0.88 };
  }

  if (/মনিটরিং.*(চালু|অন|শুরু|enable|on)|শেয়ার.*(চালু|অন)/i.test(raw)) {
    return { intent: "my_track_toggle_monitoring", args: { enabled: true }, confidence: 0.9 };
  }
  if (/মনিটরিং.*(বন্ধ|অফ|disable|off)|শেয়ার.*(বন্ধ|অফ)/i.test(raw)) {
    return { intent: "my_track_toggle_monitoring", args: { enabled: false }, confidence: 0.9 };
  }

  if (/নোট(?:ে|স)?\s*(?:লেখ|লিখ|যোগ|রাখ|সেভ)/i.test(raw)) {
    const body = raw.replace(/^.*?নোট(?:ে|স)?\s*(?:লেখো|লেখ|লিখো|লিখ|যোগ করো|রাখো|সেভ করো)[:ঃ\s-]*/i, "").trim();
    return {
      intent: "my_track_add_note",
      args: { noteBody: body || raw, dateExpression: /গতকাল/i.test(raw) ? "গতকাল" : "আজ" },
      confidence: 0.89,
    };
  }

  if (/(রিপোর্ট|ট্র্যাক).*?(জমা|সাবমিট|submit)|জমা দাও/i.test(raw)) {
    return {
      intent: "my_track_submit_or_skip",
      args: { action: "submit", dateExpression: /গতকাল/i.test(raw) ? "গতকাল" : "আজ" },
      confidence: 0.92,
    };
  }

  if (/আজ\s*বাদ\s*দাও|রিপোর্ট\s*বাদ|skip\s*today/i.test(raw)) {
    return {
      intent: "my_track_submit_or_skip",
      args: { action: "skip", dateExpression: "আজ" },
      confidence: 0.9,
    };
  }

  if (/মনে করাও|রিমাইন্ড|snooze/i.test(raw)) {
    const days = extractFirstNumber(raw, 1, 60) || 3;
    const stripped = raw
      .replace(/(\d+|[০-৯]+|এক|দুই|তিন|চার|পাঁচ|ছয়|সাত|দশ)\s*দিন\s*পর/g, "")
      .replace(/মনে করাও|রিমাইন্ড করো|করে দিও|ভাই(?:য়া)?/g, "")
      .trim();
    return {
      intent: "care_task_action",
      args: {
        action: "snooze",
        snoozeDays: days,
        memberQuery: stripped.length >= 2 && stripped.length <= 40 ? stripped : null,
      },
      confidence: 0.86,
    };
  }

  if (/^(?:হ্যাঁ\s*)?(?:করেছি|সম্পন্ন|ডান|done)\b|কেয়ার.*করেছি/i.test(raw)) {
    const stripped = raw.replace(/করেছি|সম্পন্ন|কেয়ার|কাজ/g, "").trim();
    return {
      intent: "care_task_action",
      args: {
        action: "complete",
        memberQuery: stripped.length >= 2 && stripped.length <= 40 ? stripped : null,
        outcome: "ভয়েস কমান্ডের মাধ্যমে সম্পন্ন চিহ্নিত",
      },
      confidence: 0.84,
    };
  }

  // Third-person Salah / Circle Amal vs First-person Personal Track
  const hasThirdPersonSubject = /[^\s]+(?:ের|র|কে)\s+/.test(raw) && !/^(?:আমি|আমার)\b/.test(raw);
  const hasAmalCue = /ফজর|যোহর|জোহর|আসর|মাগরিব|ইশা|এশা|নামাজ|সালাত|কুরআন|তিলাওয়াত|যিকর|জিকির|তাহাজ্জুদ|হাদিস|মুহাজারা|পাঠচক্র|দাওয়াহ|জামাত|আমল/i.test(raw);
  if (hasThirdPersonSubject && hasAmalCue && /হয়েছে|পড়েছে|পড়েনি|করেনি|করেছে|গিয়েছে|দেয়নি/.test(raw)) {
    const memberGuess = raw
      .replace(/(?:আজ|গতকাল|ফজরের|ফজর|যোহর|জোহর|আসর|মাগরিব|ইশা|এশা|জামাতে|জামাত|নামাজ|সালাত|কুরআন|তিলাওয়াত|যিকর|জিকির|তাহাজ্জুদ|হাদিস|মুহাজারা|পাঠচক্র|দাওয়াহ|পড়েছে|পড়েনি|করেছে|করেনি|হয়েছে|হয়নি|গিয়েছে|দেয়নি|আদায়|আমল|ভাইয়ের|ভাই)/gi, " ")
      .replace(/(?:ের|র)\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (memberGuess.length >= 2) {
      return {
        intent: "circle_log_amal",
        args: {
          memberQuery: memberGuess.split(/\s+/)[0] || memberGuess,
          dateExpression: /গতকাল/i.test(raw) ? "গতকাল" : "আজ",
          itemHints: [raw],
          note: raw,
        },
        confidence: 0.85,
      };
    }
  }

  // Third-person Salah / Activity vs First-person Personal Track
  const hasSalahWord = /ফজর|যোহর|জোহর|আসর|মাগরিব|ইশা|এশা|নামাজ|সালাত/i.test(raw);
  const isThirdPersonSalah = /পড়েছে|পড়ছে|আদায় করেছে|হয়েছে|গিয়েছে/.test(raw) && !/^আমি\b/.test(raw);
  if (hasSalahWord && isThirdPersonSalah) {
    const salahName = /ফজর/i.test(raw)
      ? "fajr"
      : /যোহর|জোহর/i.test(raw)
      ? "dhuhr"
      : /আসর/i.test(raw)
      ? "asr"
      : /মাগরিব/i.test(raw)
      ? "maghrib"
      : /ইশা|এশা/i.test(raw)
      ? "isha"
      : undefined;
    const salahStatus = /জামাত/i.test(raw)
      ? "jamaah"
      : /মিস|কাজা|পড়েনি/i.test(raw)
      ? "missed"
      : "on_time";
    const memberGuess = raw
      .replace(/(?:আজ|গতকাল|ফজর|যোহর|জোহর|আসর|মাগরিব|ইশা|এশা|জামাতে|জামাত|নামাজ|সালাত|পড়েছে|পড়ছে|আদায় করেছে|মিস করেছে)/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (memberGuess.length >= 2) {
      return {
        intent: "log_salah_or_activity",
        args: {
          memberQuery: memberGuess,
          dateExpression: /গতকাল/i.test(raw) ? "গতকাল" : "আজ",
          salahName,
          salahStatus,
        },
        confidence: 0.85,
      };
    }
  }

  // Detect Islamic / general Q&A questions BEFORE personal Amal logging or member search
  if (isIslamicOrGeneralQuestion(raw)) {
    const cleanQ = raw.replace(/^(?:মাসআলা|প্রশ্ন)\s*[:ঃ]\s*/i, "").trim() || raw;
    return { intent: "islamic_qa_ask", args: { question: cleanQ, madhhab: "hanafi" }, confidence: 0.91 };
  }

  // Personal track logging cues (ফজর/তিলাওয়াত/যিকর/হাদিস/তাহাজ্জুদ/মুহাজারা/দাওয়াহ)
  if (/ফজর|তিলাওয়াত|কুরআন|যিকর|জিকির|তাহাজ্জুদ|হাদিস|পাঠচক্র|মুহাজারা|জামাত|আমল/i.test(raw) && !/প্রোফাইল|সদস্য.*(করো|নাও)|যোগ করো/.test(raw)) {
    return {
      intent: "my_track_log_items",
      args: {
        itemHints: [raw],
        dateExpression: /গতকাল/i.test(raw) ? "গতকাল" : "আজ",
        submitNow: /জমা দাও|সাবমিট/i.test(raw),
      },
      confidence: 0.85,
    };
  }

  // Navigation patterns
  if (/যাও|খোলো|খুলে|দেখাও|ওপেন|open|go to|পেজ|ড্যাশবোর্ড|লঞ্চার|সেটিংস|তালিকা|রিপোর্ট/i.test(raw)) {
    if (/আমার\s*তত্ত্বাবধানে|তত্ত্বাবধানে|my\s*circle/i.test(raw)) return { intent: "navigate_page", args: { target: "my_circle" }, confidence: 0.92 };
    if (/প্রাইভেসি|গোপনীয়তা|শেয়ারিং|my settings/i.test(raw)) return { intent: "navigate_page", args: { target: "my_settings" }, confidence: 0.9 };
    if (/সেটিংস|settings/i.test(raw)) return { intent: "navigate_page", args: { target: "settings" }, confidence: 0.9 };
    if (/সাহায্য|হেল্প|help/i.test(raw)) return { intent: "navigate_page", args: { target: "help" }, confidence: 0.9 };
    if (/মনিটরিং|monitoring/i.test(raw)) return { intent: "navigate_page", args: { target: "monitoring" }, confidence: 0.9 };
    if (/আমার.*ট্র্যাক|দাওয়াহ\s*ট্র্যাক|my track|ট্র্যাকার/i.test(raw)) return { intent: "navigate_page", args: { target: "my_track" }, confidence: 0.9 };
    if (/আমার.*রিপোর্ট|my report/i.test(raw)) return { intent: "navigate_page", args: { target: "my_reports" }, confidence: 0.9 };
    if (/সময়|টাইম|স্ক্রিন টাইম|my time/i.test(raw)) return { intent: "navigate_page", args: { target: "my_time" }, confidence: 0.9 };
    if (/অ্যানালিটিক্স|analytics|গ্রোথ/i.test(raw)) return { intent: "navigate_page", args: { target: "analytics" }, confidence: 0.88 };
    if (/ক্যাটাগরি|categories/i.test(raw)) return { intent: "navigate_page", args: { target: "categories" }, confidence: 0.88 };
    if (/কার্যক্রম|অ্যাক্টিভিটি|activities/i.test(raw)) return { intent: "navigate_page", args: { target: "activities" }, confidence: 0.88 };
    if (/মাসআলা|প্রশ্নোত্তর|islamic qa/i.test(raw)) return { intent: "navigate_page", args: { target: "islamic_qa" }, confidence: 0.92 };
    if (/এআই|ai center|ভয়েস সেন্টার|ai ড্যাশবোর্ড/i.test(raw)) return { intent: "navigate_page", args: { target: "ai_dashboard" }, confidence: 0.88 };
    if (/সদস্য তালিকা|মেম্বার তালিকা|সব সদস্য|সদস্য ও পরিচিতজন|contacts/i.test(raw)) return { intent: "navigate_page", args: { target: "contacts" }, confidence: 0.9 };
    if (/আজকের\s*কাজ|প্রায়োরিটি|priority|today/i.test(raw)) return { intent: "navigate_page", args: { target: "today" }, confidence: 0.9 };
    if (/হোম|লঞ্চার|ড্যাশবোর্ড|dashboard/i.test(raw)) return { intent: "navigate_page", args: { target: "dashboard" }, confidence: 0.88 };
    if (/অ্যাকাউন্ট|accounts/i.test(raw)) return { intent: "navigate_page", args: { target: "admin_accounts" }, confidence: 0.88 };
  }

  // Member profile search/open ("খুঁজো", "প্রোফাইল খুলে দাও", etc.)
  if (/খুঁজ|খুজ|খুজে|প্রোফাইল|সদস্য.*(দেখাও|খোলো)/i.test(raw)) {
    const query = raw
      .replace(/(?:সদস্য|ব্যক্তি|প্রোফাইল|খুঁজে বের করো|খুঁজে দাও|খুঁজো|খুজো|খুলে দাও|খোলো|দেখাও|ওপেন করো|তো|ভাই|ভায়ের|ভাইয়ের|এর)/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (query.length >= 2) {
      return { intent: "search_or_open_member", args: { query, openProfile: true }, confidence: 0.82 };
    }
  }

  // Member add
  if (/নতুন\s*(?:সদস্য|ভাই|মেম্বার|ব্রাদার|পরিচিতজন)\s*(?:যোগ|অ্যাড|যুক্ত)/i.test(raw)) {
    const phoneMatch = convertBengaliDigits(raw).match(/01\d{9}/);
    const areaMatch = raw.match(/এলাকা[:ঃ\s]+([^\s,।]+)/);
    const cleaned = raw
      .replace(/নতুন\s*(?:সদস্য|ভাই|মেম্বার|ব্রাদার|পরিচিতজন)\s*(?:যোগ|অ্যাড|যুক্ত)\s*(?:করো|করুন)?/i, "")
      .replace(/এলাকা[:ঃ\s]+[^\s,।]+/g, "")
      .replace(/ফোন[:ঃ\s]*[০-৯0-9-]+/g, "")
      .replace(/[০-৯0-9]{6,}/g, "")
      .replace(/নাম[:ঃ\s]*/g, "")
      .replace(/^[\s,।]+|[\s,।]+$/g, "")
      .trim();
    return {
      intent: "add_member",
      args: {
        name: cleaned || "নতুন ভাই",
        phone: phoneMatch ? phoneMatch[0] : null,
        area: areaMatch ? areaMatch[1] : null,
      },
      confidence: cleaned ? 0.84 : 0.65,
    };
  }

  // Follow-up
  if (/ফলো-আপ|ফলোআপ|follow[\s-]*up|কথা বল|যোগাযোগ রাখ|ফোন করতে|কল করতে|যোগাযোগ করতে|দেখা করতে/i.test(raw)) {
    const cleaned = raw
      .replace(/ফলো-আপ|ফলোআপ|যোগ করো|রাখো|ফোন করতে হবে|ফোন করতে|কল করতে হবে|যোগাযোগ করতে হবে|আগামীকাল|আগামী|আজ|কালকে|কাল|শুক্রবার|শনিবার|রবিবার|সোমবার|মঙ্গলবার|বুধবার|বৃহস্পতিবার/gi, " ")
      .replace(/([^\s]+?)কে\b/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
    return {
      intent: "add_followup",
      args: {
        memberQuery: cleaned.split(/\s+/).slice(0, 2).join(" ") || raw,
        dateExpression: raw,
        nextAction: raw,
      },
      confidence: 0.82,
    };
  }

  // Fallback: avoid triggering member directory lookup for member role or Islamic topics
  const hasIslamicTopicCue =
    /নামাজ|সালাত|রোজা|সিয়াম|যাকাত|জাকাত|হজ|উমরাহ|ওযু|অজু|গোসল|তায়াম্মুম|মসজিদ|দাওয়াহ|দাওয়াতি|কুরআন|হাদিস|সুন্নত|ফরজ|তাহাজ্জুদ|বিতর|তারাবীহ|কবর|জানাজা|দোয়া|দোআ|যিকর|জিকির|ইসলাম|মুসলিম|গুনাহ|সওয়াব|হালাল|হারাম|জায়েজ|জুমুআ|ইতিকাফ|কুরবানি|আকিকা|বিয়ে|তালাক|সুদ/i.test(
      raw
    );
  if (hasIslamicTopicCue) {
    return { intent: "islamic_qa_ask", args: { question: raw, madhhab: "hanafi" }, confidence: 0.82 };
  }
  const wordCount = norm.split(" ").filter(Boolean).length;
  if (wordCount <= 4 && userRole !== "member") {
    return { intent: "search_or_open_member", args: { query: raw, openProfile: true }, confidence: 0.68 };
  }
  return { intent: "help_commands", args: {}, confidence: 0.4 };
}

async function parseIntentWithGemini(
  transcript: string,
  user: ResolvedAuthUser
): Promise<{ intent: string; args: Record<string, any>; confidence: number; usedFallback: boolean }> {
  if (isExplicitDeleteCommand(transcript)) {
    return {
      intent: "refuse_delete",
      args: { targetDescription: transcript },
      confidence: 0.99,
      usedFallback: false,
    };
  }

  if (!resolveGeminiApiKey()) {
    return { ...deterministicIntentFallback(transcript, user.role), usedFallback: true };
  }

  await discoverModels().catch(() => {});
  const candidateModels = [
    ...getModelChain("fast"),
    ...getModelChain("smart"),
  ].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i).slice(0, 3);

  const systemInstruction = `You are the Voice Command NLU router for Kotbari Dawah Portal (Bengali + Bangladeshi Islamic/Dawah context).
Current user role: "${user.role}".
Given the user's Bengali voice transcript (which may have ASR noise, typos, or colloquial phrasing):
- ALWAYS pick the single most accurate function tool from the declared tools.
- Islamic Q&A vs Personal Amal Log (CRITICAL):
  * ANY question or curiosity about Islam, Salah, Tahajjud, Fajr, Fasting, Zakat, Quran, Hadith, Halal/Haram, Dawah ethics, rulings, importance, or "কি/কী/কিভাবে/কেন/কত/হুকুম/গুরুত্ব/ফজিলত/জায়েজ?" (even WITHOUT "মাসআলা:" prefix!) => ALWAYS call "islamic_qa_ask".
  * ONLY declarative first-person statements saying the user completed an Amal today/yesterday (e.g. "আজ আমি ফজর জামাতে পড়েছি", "তিলাওয়াত করেছি") => "my_track_log_items".
- Navigation vs Member Search:
  * "আমার দাওয়াহ ট্র্যাক খোলো" / "ট্র্যাক পেজ দেখাও" => navigate_page(target="my_track") (NEVER search_or_open_member).
  * "কেয়ার রাডার দেখাও" / "আজ কার খোঁজ নেব?" => care_radar_query.
  * "[Name] খুঁজো" / "[Name] এর প্রোফাইল খুলে দাও" => search_or_open_member(query="[Full Name/Code]"). Keep full identifying tokens (numbers/area/last name) in query! For role "member", do NOT call search_or_open_member.
- Third-person member Salah/Activity vs First-person Personal Track:
  * "[Member Name] আজ ফজর জামাতে পড়েছে" / "[Name] মসজিদে এসেছে" => log_salah_or_activity(memberQuery="[Member Name]", ...).
- NEVER invent member names or dates not implied by the text.
- If the user asks to delete/remove/erase any record/member/account, ALWAYS call "refuse_delete".`;

  for (const model of candidateModels) {
    try {
      const ai = getAiClient();
      const thinkingCfg = buildThinkingConfig(model, model.includes("lite") ? "minimal" : "low");
      const timeoutPromise = new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error("Voice intent timeout")), 7500)
      );

      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: `Voice transcript: "${transcript}"`,
          config: {
            systemInstruction,
            ...(thinkingCfg || {}),
            tools: [{ functionDeclarations: VOICE_TOOL_DECLARATIONS }],
            toolConfig: {
              functionCallingConfig: {
                mode: FunctionCallingConfigMode.ANY,
              },
            },
          },
        }),
        timeoutPromise,
      ]);

      const calls = response.functionCalls;
      if (calls && calls.length > 0) {
        const call = calls[0];
        if (call.name) {
          return {
            intent: call.name,
            args: (call.args || {}) as Record<string, any>,
            confidence: 0.9,
            usedFallback: false,
          };
        }
      }
    } catch (err: any) {
      if (isModelNotFoundError(err)) {
        markModelUnavailable(model, "voice command NLU 404");
      } else {
        if (/timeout/i.test(String(err?.message || ""))) {
          markModelCooldown(model, "voice command NLU timeout");
        }
        console.warn(`[Voice Command NLU Fallback from ${model}]`, err?.message || err);
      }
    }
  }

  return { ...deterministicIntentFallback(transcript, user.role), usedFallback: true };
}

// ==========================================
// 5. PROCESS VOICE COMMAND (PARSE + SAFE EXECUTE / STAGE CONFIRM)
// ==========================================

async function getAccessibleContacts(user: ResolvedAuthUser) {
  const all = await db.select().from(contacts).orderBy(desc(contacts.updatedAt));
  if (user.role === "admin") return all;
  return all.filter((c) => canAccessContact(user, c));
}

async function writeVoiceLog(params: {
  user: ResolvedAuthUser;
  transcript: string;
  intent: string;
  entities: Record<string, any>;
  confidence: number;
  status: VoiceCommandResponse["status"];
  error?: string | null;
  latencyMs: number;
  undoPayload?: Record<string, any> | null;
}): Promise<string> {
  try {
    const inserted = await db
      .insert(voiceCommandLogs)
      .values({
        userId: params.user.userId,
        userRole: params.user.role,
        transcript: params.transcript,
        intent: params.intent,
        entities: params.entities,
        confidence: Math.round(Math.max(0, Math.min(1, params.confidence)) * 100),
        status: params.status,
        error: params.error || null,
        latencyMs: Math.max(0, Math.round(params.latencyMs)),
        undoPayload: params.undoPayload || null,
      })
      .returning({ id: voiceCommandLogs.id });
    return inserted[0].id;
  } catch (err) {
    console.warn("[VoiceCommandLog Warning]", (err as any)?.message || err);
    return `mem-${Date.now()}`;
  }
}

export async function processVoiceCommand(params: {
  user: ResolvedAuthUser;
  transcript: string;
  resolvedContactId?: string | null;
  currentTheme?: "forest" | "ivory" | "orchid" | "auto" | "dark" | "light";
}): Promise<VoiceCommandResponse> {
  const startedAt = Date.now();
  const transcript = params.transcript.trim();
  if (!transcript) {
    return {
      logId: "empty",
      transcript: "",
      intent: "empty",
      entities: {},
      confidence: 0,
      status: "error",
      needsConfirmation: false,
      spokenReply: "কোনো ভয়েস বা লেখা পাওয়া যায়নি। আবার বলুন বা লিখুন।",
      latencyMs: Date.now() - startedAt,
    };
  }

  const parsed = await parseIntentWithGemini(transcript, params.user);
  let { intent, args, confidence } = parsed;

  // Hard rule: never delete by voice
  if (intent === "refuse_delete" || isExplicitDeleteCommand(transcript)) {
    const reply = "নিরাপত্তার কারণে ভয়েস কমান্ড দিয়ে কোনো সদস্য, নোট বা তথ্য ডিলিট করা যায় না। প্রয়োজনে ম্যানুয়ালি প্রোফাইল থেকে করুন।";
    const latencyMs = Date.now() - startedAt;
    const logId = await writeVoiceLog({
      user: params.user,
      transcript,
      intent: "delete_refused",
      entities: { blocked: true },
      confidence: 0.99,
      status: "refused",
      latencyMs,
    });
    return {
      logId,
      transcript,
      intent: "delete_refused",
      entities: {},
      confidence: 0.99,
      status: "refused",
      needsConfirmation: false,
      spokenReply: reply,
      latencyMs,
    };
  }

  // Seamlessly route member-role generic intents to My Circle intents
  if (params.user.role === "member") {
    if (intent === "add_member") intent = "circle_add_person";
    else if (intent === "add_followup") intent = "circle_add_followup";
    else if (intent === "log_member_salah_or_activity" || intent === "log_salah_or_activity") {
      intent = "circle_log_amal";
    } else if (intent === "care_radar_query") {
      intent = "circle_query_pending";
    }
  }

  // Role scope guard
  if (params.user.role === "member" && !MEMBER_ALLOWED_INTENTS.has(intent)) {
    const reply = "সদস্য অ্যাকাউন্ট থেকে শুধুমাত্র আপনার নিজের আমল, আমার তত্ত্বাবধানে, সময়, রিপোর্ট এবং সেটিংস কমান্ড চালানো যাবে।";
    const latencyMs = Date.now() - startedAt;
    const logId = await writeVoiceLog({
      user: params.user,
      transcript,
      intent,
      entities: args,
      confidence,
      status: "refused",
      error: "role_scope_denied",
      latencyMs,
    });
    return {
      logId,
      transcript,
      intent,
      entities: args,
      confidence,
      status: "refused",
      needsConfirmation: false,
      spokenReply: reply,
      latencyMs,
    };
  }

  // Execute read/navigate immediately OR prepare write confirmation
  try {
    // 1. HELP
    if (intent === "help_commands") {
      emptySchema.parse({});
      const reply = buildHelpReply(params.user.role);
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: {},
        confidence,
        status: "executed",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities: {},
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply: reply,
        latencyMs,
      };
    }

    // 1b. TOUR CONTROL
    if (intent === "tour_control") {
      const valid = tourControlSchema.safeParse(args);
      const tourAction = valid.success ? valid.data.action : "start";
      const replyMap: Record<string, string> = {
        start: "অ্যাপের গাইডেড ট্যুর শুরু করছি।",
        next: "ট্যুরের পরের ধাপে যাচ্ছি।",
        prev: "ট্যুরের আগের ধাপে যাচ্ছি।",
        skip: "ট্যুর বন্ধ করা হয়েছে।",
      };
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { tourAction },
        confidence,
        status: "executed",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities: { tourAction },
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply: replyMap[tourAction] || "ট্যুর নির্দেশ কার্যকর করা হয়েছে।",
        clientAction: { type: "tour_control", tourAction },
        latencyMs,
      };
    }

    // 1c. ISLAMIC QA VOICE ASK ("মাসআলা জিজ্ঞাসা")
    if (intent === "islamic_qa_ask") {
      const flags = await getPortalFeatureFlags();
      if (!flags.featureIslamicQa && params.user.role !== "admin") {
        const reply = "মাসআলা ও প্রশ্নোত্তর ফিচারটি বর্তমানে বন্ধ রয়েছে।";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: args,
          confidence,
          status: "refused",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: args,
          confidence,
          status: "refused",
          needsConfirmation: false,
          spokenReply: reply,
          latencyMs,
        };
      }

      const valid = islamicQaAskSchema.safeParse(args);
      const cleanQuestion = (valid.success ? valid.data.question : transcript)
        .replace(/^(?:মাসআলা|প্রশ্ন)\s*[:ঃ]\s*/i, "")
        .trim();
      const madhhab: IslamicMadhhab = valid.success ? valid.data.madhhab : "hanafi";

      const quota = await checkAndEnforceDailyQuota(params.user.userId, "voice");
      if (!quota.allowed) {
        const reply = `আজকের প্রশ্নের দৈনিক সীমা (${quota.limit}টি) পূর্ণ হয়েছে।`;
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { cleanQuestion },
          confidence,
          status: "refused",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { cleanQuestion },
          confidence,
          status: "refused",
          needsConfirmation: false,
          spokenReply: reply,
          latencyMs,
        };
      }

      const qaResult = await askIslamicQuestion({
        accountId: params.user.userId,
        question: cleanQuestion,
        madhhab,
        mode: "quick",
        sourceChannel: "voice",
      });

      // Speak concise short summary only (avoid dumping verbose bibliography to TTS)
      const shortSummary = qaResult.payload.shortAnswer;
      const conciseTts =
        shortSummary.length > 260 ? shortSummary.slice(0, 260).trim() + "…" : shortSummary;
      const spokenReply = `${conciseTts} বিস্তারিত দলিল ও সূত্র স্ক্রিনে দেখুন।`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: {
          question: cleanQuestion,
          madhhab,
          verificationStatus: qaResult.payload.verificationStatus,
        },
        confidence,
        status: "executed",
        latencyMs,
      });

      return {
        logId,
        transcript,
        intent,
        entities: { question: cleanQuestion, madhhab },
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply,
        data: {
          qaAnswer: qaResult.payload,
          threadId: qaResult.threadId,
          messageId: qaResult.messageId,
          route: qaResult.threadId ? `/islamic-qa?thread=${qaResult.threadId}` : "/islamic-qa",
        },
        latencyMs,
      };
    }

    // 2. NAVIGATE
    if (intent === "navigate_page") {
      const valid = navigateSchema.safeParse(args);
      const target = valid.success ? valid.data.target : "dashboard";
      if (params.user.role === "member" && !MEMBER_ALLOWED_NAV_TARGETS.has(target)) {
        const reply = "আপনার অ্যাকাউন্ট থেকে এই পেজে যাওয়ার অনুমতি নেই।";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { target },
          confidence,
          status: "refused",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { target },
          confidence,
          status: "refused",
          needsConfirmation: false,
          spokenReply: reply,
          latencyMs,
        };
      }
      if (params.user.role === "responsible" && (target === "settings" || target === "admin_accounts")) {
        const reply = "এই সেটিংস পেজটি শুধুমাত্র অ্যাডমিনের জন্য।";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { target },
          confidence,
          status: "refused",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { target },
          confidence,
          status: "refused",
          needsConfirmation: false,
          spokenReply: reply,
          latencyMs,
        };
      }

      const route = NAV_TARGET_ROUTES[target] || "/";
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { target, route },
        confidence,
        status: "executed",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities: { target, route },
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply: `ঠিক আছে, নির্ধারিত পেজে নিয়ে যাচ্ছি।`,
        clientAction: { type: "navigate", route },
        latencyMs,
      };
    }

    // 3. THEME CHANGE (Immediate + 10s Undo)
    if (intent === "set_theme") {
      const valid = setThemeSchema.safeParse(args);
      const requested = valid.success ? valid.data.theme : "toggle";
      const prevTheme = params.currentTheme || "forest";
      const normalizedReq =
        requested === "dark" ? "forest" : requested === "light" ? "ivory" : requested;
      const nextTheme =
        normalizedReq === "toggle"
          ? prevTheme === "forest" || prevTheme === "dark"
            ? "ivory"
            : "forest"
          : normalizedReq;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { theme: nextTheme, prevTheme },
        confidence,
        status: "executed",
        undoPayload: { type: "set_theme", prevTheme },
        latencyMs,
      });
      const replyMap: Record<string, string> = {
        forest: "ফরেস্ট ডার্ক থিম চালু করা হয়েছে।",
        ivory: "আইভরি লাইট থিম চালু করা হয়েছে।",
        orchid: "অর্কিড লাইট থিম চালু করা হয়েছে।",
        auto: "অটো সিস্টেম থিম চালু করা হয়েছে।",
      };
      return {
        logId,
        transcript,
        intent,
        entities: { theme: nextTheme, prevTheme },
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply: replyMap[nextTheme] || "থিম পরিবর্তন করা হয়েছে।",
        clientAction: { type: "set_theme", theme: nextTheme as any },
        undoAvailable: true,
        latencyMs,
      };
    }

    // 4. CARE RADAR QUERY (READ-ONLY)
    if (intent === "care_radar_query") {
      const valid = careRadarQuerySchema.safeParse(args);
      const urgencyFilter = valid.success ? valid.data.urgencyFilter : "all";
      const flags = await getPortalFeatureFlags();
      if (!flags.featureCareRadar) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: {},
          confidence,
          status: "refused",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: {},
          confidence,
          status: "refused",
          needsConfirmation: false,
          spokenReply: "কেয়ার রাডার বর্তমানে বন্ধ রাখা হয়েছে।",
          latencyMs,
        };
      }

      const [accessible, allOpenTasks] = await Promise.all([
        getAccessibleContacts(params.user),
        db.select().from(careTasks).where(eq(careTasks.status, "open")).orderBy(desc(careTasks.updatedAt)),
      ]);
      const accessibleMap = new Map(accessible.map((c) => [c.id, c]));
      const filteredTasks = allOpenTasks
        .filter((t) => {
          const c = accessibleMap.get(t.contactId);
          if (!c || !canCareForContact(params.user, c)) return false;
          if (urgencyFilter !== "all" && t.urgency !== urgencyFilter) return false;
          return true;
        })
        .sort((a, b) => {
          const rank: Record<string, number> = { urgent: 3, soon: 2, ok: 1 };
          return (rank[b.urgency] || 0) - (rank[a.urgency] || 0);
        })
        .slice(0, 6);

      const items = filteredTasks.map((t) => ({
        taskId: t.id,
        contactId: t.contactId,
        memberName: accessibleMap.get(t.contactId)?.name || "সদস্য",
        urgency: t.urgency,
        title: t.title,
        suggestedAction: t.suggestedAction,
      }));

      const reply =
        items.length === 0
          ? "আলহামদুলিল্লাহ, এই মুহূর্তে কোনো জরুরি কেয়ার টাস্ক বাকি নেই।"
          : `আজ ${items.length} জন ভাইয়ের খোঁজ নেওয়া প্রয়োজন: ${items
              .slice(0, 4)
              .map((i) => `${i.memberName} (${i.title})`)
              .join("; ")}।`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { count: items.length },
        confidence,
        status: "executed",
        latencyMs,
      });

      return {
        logId,
        transcript,
        intent,
        entities: { urgencyFilter },
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply: reply,
        data: { items },
        latencyMs,
      };
    }

    // 5. SUMMARY REPORT (READ-ONLY)
    if (intent === "summary_report") {
      const valid = summaryReportSchema.safeParse(args);
      const range = valid.success ? valid.data.range : "week";
      const days = range === "today" ? 1 : range === "month" ? 30 : 7;
      const startDate = getDhakaDateStr(-(days - 1));

      if (params.user.role === "member") {
        const [reports, itemsList] = await Promise.all([
          db
            .select()
            .from(memberDailyReports)
            .where(eq(memberDailyReports.memberAccountId, params.user.userId))
            .orderBy(desc(memberDailyReports.reportDate))
            .limit(35),
          db.select().from(trackerItems).where(eq(trackerItems.isActive, true)),
        ]);
        const inRange = reports.filter((r) => r.reportDate >= startDate);
        const submitted = inRange.filter((r) => r.status === "submitted").length;
        const totalMins = inRange.reduce(
          (acc, r) => acc + computeProductiveMinutes(r.items || {}, r.itemMinutes || {}),
          0
        );
        const reply = `${range === "month" ? "গত ৩০ দিনের" : range === "today" ? "আজকের" : "এই সপ্তাহের"} সারসংক্ষেপ: ${submitted} দিন রিপোর্ট জমা হয়েছে (মোট সক্রিয় আইটেম ${itemsList.length}টি, প্রোডাক্টিভ সময় ${totalMins} মিনিট)।`;
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { range, submitted, totalMins },
          confidence,
          status: "executed",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { range, submitted, totalMins },
          confidence,
          status: "executed",
          needsConfirmation: false,
          spokenReply: reply,
          clientAction: { type: "navigate", route: "/my-reports" },
          latencyMs,
        };
      }

      const accessible = await getAccessibleContacts(params.user);
      const fuAll = await db.select().from(followUps).orderBy(desc(followUps.date)).limit(250);
      const accessIds = new Set(accessible.map((c) => c.id));
      const recentFus = fuAll.filter((f) => accessIds.has(f.contactId) && f.date >= startDate);
      const openCare = (
        await db.select().from(careTasks).where(eq(careTasks.status, "open"))
      ).filter((t) => accessIds.has(t.contactId));

      const reply = `${range === "month" ? "গত ৩০ দিনের" : range === "today" ? "আজকের" : "এই সপ্তাহের"} সারসংক্ষেপ: মোট ${accessible.length} জন সদস্য, ${recentFus.length}টি ফলো-আপ রেকর্ড এবং ${openCare.length}টি খোলা কেয়ার টাস্ক রয়েছে।`;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { range, memberCount: accessible.length, followupCount: recentFus.length },
        confidence,
        status: "executed",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities: { range },
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply: reply,
        clientAction: { type: "navigate", route: "/analytics" },
        latencyMs,
      };
    }

    // 6. SEARCH OR OPEN MEMBER (READ-ONLY)
    if (intent === "search_or_open_member") {
      const valid = searchMemberSchema.safeParse(args);
      const query = valid.success ? valid.data.query : transcript;
      const accessible = await getAccessibleContacts(params.user);

      let chosen = params.resolvedContactId
        ? accessible.find((c) => c.id === params.resolvedContactId) || null
        : null;
      const res = chosen
        ? {
            best: {
              id: chosen.id,
              name: chosen.name,
              area: chosen.area,
              phone: chosen.phone,
              currentStage: chosen.currentStage,
              score: 1,
              matchReason: "নির্বাচিত সদস্য",
            },
            candidates: [],
            isAmbiguous: false,
          }
        : resolveMemberMatches(query, accessible);

      if (!res.best && res.candidates.length === 0) {
        const reply = `“${query}” নামে কোনো সদস্য খুঁজে পাওয়া যায়নি। সঠিক নাম বা এলাকার নাম বলুন।`;
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { query },
          confidence: 0.4,
          status: "error",
          error: "member_not_found",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { query },
          confidence: 0.4,
          status: "error",
          needsConfirmation: false,
          spokenReply: reply,
          latencyMs,
        };
      }

      if (res.isAmbiguous || !res.best) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { query },
          confidence: res.candidates[0]?.score || 0.6,
          status: "ambiguous",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { query },
          confidence: res.candidates[0]?.score || 0.6,
          status: "ambiguous",
          needsConfirmation: false,
          spokenReply: `একাধিক সম্ভাব্য নাম পাওয়া গেছে — নিচের তালিকা থেকে সঠিক ভাইকে নির্বাচন করুন:`,
          candidates: res.candidates,
          latencyMs,
        };
      }

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { contactId: res.best.id, contactName: res.best.name },
        confidence: res.best.score,
        status: "executed",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities: { contactId: res.best.id, contactName: res.best.name },
        confidence: res.best.score,
        status: "executed",
        needsConfirmation: false,
        spokenReply: `${res.best.name} ভাইয়ের প্রোফাইল খুলছি।`,
        clientAction: { type: "navigate", route: `/contacts/${res.best.id}` },
        latencyMs,
      };
    }

    // 7. START VOICE OBSERVATION (OPENS EXISTING PENDING -> APPROVE MODAL!)
    if (intent === "start_voice_observation") {
      const valid = startVoiceObservationSchema.safeParse(args);
      const query = valid.success ? valid.data.memberQuery : transcript;
      const noteText = valid.success ? valid.data.noteText || transcript : transcript;
      const accessible = await getAccessibleContacts(params.user);
      const chosen = params.resolvedContactId
        ? accessible.find((c) => c.id === params.resolvedContactId)
        : null;
      const res = chosen
        ? {
            best: {
              id: chosen.id,
              name: chosen.name,
              area: chosen.area,
              phone: chosen.phone,
              currentStage: chosen.currentStage,
              score: 1,
              matchReason: "নির্বাচিত",
            },
            candidates: [],
            isAmbiguous: false,
          }
        : resolveMemberMatches(query, accessible);

      if (!res.best) {
        const latencyMs = Date.now() - startedAt;
        const status = res.candidates.length > 0 ? "ambiguous" : "error";
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { query, noteText },
          confidence: res.candidates[0]?.score || 0.4,
          status,
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { query, noteText },
          confidence: res.candidates[0]?.score || 0.4,
          status,
          needsConfirmation: false,
          spokenReply:
            res.candidates.length > 0
              ? "কোন ভাইয়ের জন্য ভয়েস পর্যবেক্ষণ লিখবেন, নির্বাচন করুন:"
              : `“${query}” নামে কোনো সদস্য পাওয়া যায়নি।`,
          candidates: res.candidates,
          latencyMs,
        };
      }

      const contactObj = accessible.find((c) => c.id === res.best!.id);
      if (!contactObj || !canUseVoiceForContact(params.user, contactObj)) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { contactId: res.best.id },
          confidence,
          status: "refused",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { contactId: res.best.id },
          confidence,
          status: "refused",
          needsConfirmation: false,
          spokenReply: "এই সদস্যের জন্য ভয়েস আপডেট করার অনুমতি নেই।",
          latencyMs,
        };
      }

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { contactId: res.best.id, contactName: res.best.name, noteText },
        confidence: res.best.score,
        status: "executed",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities: { contactId: res.best.id, contactName: res.best.name, noteText },
        confidence: res.best.score,
        status: "executed",
        needsConfirmation: false,
        spokenReply: `${res.best.name} ভাইয়ের প্রোফাইলে ভয়েস রিভিউ মোডাল খুলছি — অনুমোদন দিলে সেভ হবে।`,
        clientAction: {
          type: "open_voice_observation",
          contactId: res.best.id,
          contactName: res.best.name,
          noteText,
        },
        latencyMs,
      };
    }

    // ==========================================
    // WRITE INTENTS (STAGED AS pending_confirm!)
    // ==========================================

    // 8. ADD MEMBER
    if (intent === "add_member") {
      const valid = addMemberSchema.safeParse(args);
      if (!valid.success) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: args,
          confidence: 0.4,
          status: "error",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: args,
          confidence: 0.4,
          status: "error",
          needsConfirmation: false,
          spokenReply: "নতুন ভাইয়ের নাম স্পষ্ট বোঝা যায়নি। অনুগ্রহ করে নামটি বলুন।",
          latencyMs,
        };
      }
      const entities = {
        name: valid.data.name,
        phone: valid.data.phone ? convertBengaliDigits(valid.data.phone) : null,
        area: valid.data.area || null,
        stage: valid.data.stage || 1,
      };
      const preview = `নতুন সদস্য যোগ: ${entities.name}${entities.area ? `, এলাকা: ${entities.area}` : ""}${entities.phone ? `, ফোন: ${entities.phone}` : ""}, ধাপ: ${entities.stage}`;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview} — নিশ্চিত করতে “হ্যাঁ” বলুন বা কনফার্ম বাটনে চাপ দিন।`,
        latencyMs,
      };
    }

    // 9. UPDATE MEMBER STAGE / CATEGORY
    if (intent === "update_member_stage_or_category") {
      const valid = updateMemberSchema.safeParse(args);
      const memberQuery = valid.success ? valid.data.memberQuery : transcript;
      const accessible = await getAccessibleContacts(params.user);
      const chosen = params.resolvedContactId
        ? accessible.find((c) => c.id === params.resolvedContactId)
        : null;
      const match = chosen
        ? {
            best: {
              id: chosen.id,
              name: chosen.name,
              area: chosen.area,
              phone: chosen.phone,
              currentStage: chosen.currentStage,
              score: 1,
              matchReason: "নির্বাচিত",
            },
            candidates: [],
            isAmbiguous: false,
          }
        : resolveMemberMatches(memberQuery, accessible);

      if (!match.best) {
        const status = match.candidates.length > 0 ? "ambiguous" : "error";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          needsConfirmation: false,
          spokenReply:
            match.candidates.length > 0
              ? "সঠিক সদস্য নির্বাচন করুন:"
              : `“${memberQuery}” নামে কোনো সদস্য পাওয়া যায়নি।`,
          candidates: match.candidates,
          latencyMs,
        };
      }

      const stage = valid.success && valid.data.stage ? valid.data.stage : resolveStageFromText(transcript);
      const allCats = await db.select().from(customCategories);
      const matchedCat =
        valid.success && valid.data.categoryName
          ? resolveCategoryFromText(valid.data.categoryName, allCats)
          : resolveCategoryFromText(transcript, allCats);

      if (!stage && !matchedCat) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { contactId: match.best.id },
          confidence: 0.5,
          status: "error",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { contactId: match.best.id },
          confidence: 0.5,
          status: "error",
          needsConfirmation: false,
          spokenReply: `${match.best.name} ভাইয়ের কোন স্টেজ (১-১৬) বা ক্যাটাগরি আপডেট করবেন তা স্পষ্ট বলুন।`,
          latencyMs,
        };
      }

      const entities = {
        contactId: match.best.id,
        contactName: match.best.name,
        stage: stage || null,
        categoryName: matchedCat ? matchedCat.name : null,
        categoryBangla: matchedCat ? matchedCat.banglaName || matchedCat.name : null,
      };
      const parts: string[] = [];
      if (stage) parts.push(`ধাপ ${stage} (${STAGES[stage - 1] || ""})`);
      if (matchedCat) parts.push(`ক্যাটাগরি: ${matchedCat.banglaName || matchedCat.name}`);
      const preview = `${match.best.name} ভাইয়ের আপডেট — ${parts.join(", ")}`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। সংরক্ষণ করতে নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 10. ADD FOLLOW-UP
    if (intent === "add_followup") {
      const valid = addFollowupSchema.safeParse(args);
      const memberQuery = valid.success ? valid.data.memberQuery : transcript;
      const accessible = await getAccessibleContacts(params.user);
      const chosen = params.resolvedContactId
        ? accessible.find((c) => c.id === params.resolvedContactId)
        : null;
      const match = chosen
        ? {
            best: {
              id: chosen.id,
              name: chosen.name,
              area: chosen.area,
              phone: chosen.phone,
              currentStage: chosen.currentStage,
              score: 1,
              matchReason: "নির্বাচিত",
            },
            candidates: [],
            isAmbiguous: false,
          }
        : resolveMemberMatches(memberQuery, accessible);

      if (!match.best) {
        const status = match.candidates.length > 0 ? "ambiguous" : "error";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          needsConfirmation: false,
          spokenReply:
            match.candidates.length > 0
              ? "ফলো-আপ কার নামে যোগ করবেন? তালিকা থেকে নির্বাচন করুন:"
              : `“${memberQuery}” নামে কোনো সদস্য খুঁজে পাওয়া যায়নি।`,
          candidates: match.candidates,
          latencyMs,
        };
      }

      const todayStr = getDhakaDateStr(0);
      const resolvedNextDate =
        resolveDhakaDateExpression(
          (valid.success && valid.data.dateExpression) || transcript
        ) || getDhakaDateStr(1);

      const entities = {
        contactId: match.best.id,
        contactName: match.best.name,
        date: todayStr,
        nextActionDate: resolvedNextDate,
        topic: (valid.success && valid.data.topic) || "দাওয়াহ ফলো-আপ",
        nextAction: (valid.success && valid.data.nextAction) || transcript,
        durationMinutes: (valid.success && valid.data.durationMinutes) || 15,
      };
      const preview = `${match.best.name} ভাইয়ের ফলো-আপ (${formatDhakaDisplayDateBn(resolvedNextDate)}): ${entities.topic}`;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। যোগ করতে কনফার্ম করুন।`,
        latencyMs,
      };
    }

    // 11. LOG SALAH OR ACTIVITY FOR MEMBER
    if (intent === "log_member_salah_or_activity") {
      const valid = logSalahOrActivitySchema.safeParse(args);
      const memberQuery = valid.success ? valid.data.memberQuery : transcript;
      const accessible = await getAccessibleContacts(params.user);
      const chosen = params.resolvedContactId
        ? accessible.find((c) => c.id === params.resolvedContactId)
        : null;
      const match = chosen
        ? {
            best: {
              id: chosen.id,
              name: chosen.name,
              area: chosen.area,
              phone: chosen.phone,
              currentStage: chosen.currentStage,
              score: 1,
              matchReason: "নির্বাচিত",
            },
            candidates: [],
            isAmbiguous: false,
          }
        : resolveMemberMatches(memberQuery, accessible);

      if (!match.best) {
        const status = match.candidates.length > 0 ? "ambiguous" : "error";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          needsConfirmation: false,
          spokenReply:
            match.candidates.length > 0 ? "কোন সদস্যের রেকর্ড যোগ করবেন?" : `“${memberQuery}” নামে সদস্য পাওয়া যায়নি।`,
          candidates: match.candidates,
          latencyMs,
        };
      }

      const dateStr =
        resolveDhakaDateExpression((valid.success && valid.data.dateExpression) || transcript) ||
        getDhakaDateStr(0);

      const entities = {
        contactId: match.best.id,
        contactName: match.best.name,
        date: dateStr,
        salahName: valid.success ? valid.data.salahName || null : null,
        salahStatus: valid.success ? valid.data.salahStatus || "jamaah" : "jamaah",
        activityType: valid.success ? valid.data.activityType || (valid.data.salahName ? null : "Ilmi Muhajara") : "Ilmi Muhajara",
        notes: (valid.success && valid.data.notes) || transcript,
      };
      const preview = entities.salahName
        ? `${match.best.name} ভাইয়ের সালাত (${entities.salahName} · ${entities.salahStatus}) — ${dateStr}`
        : `${match.best.name} ভাইয়ের কার্যক্রম (${entities.activityType}) — ${dateStr}`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। সংরক্ষণ করতে নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 12. CARE RADAR TASK ACTION (COMPLETE / SNOOZE)
    if (intent === "care_task_action") {
      const valid = careTaskActionSchema.safeParse(args);
      const action = valid.success ? valid.data.action : "complete";
      const snoozeDays = valid.success && valid.data.snoozeDays ? valid.data.snoozeDays : extractFirstNumber(transcript, 1, 60) || 3;
      const memberQuery = valid.success ? valid.data.memberQuery : null;

      const [accessible, openTasks] = await Promise.all([
        getAccessibleContacts(params.user),
        db.select().from(careTasks).where(eq(careTasks.status, "open")).orderBy(desc(careTasks.updatedAt)),
      ]);
      const accessibleMap = new Map(accessible.map((c) => [c.id, c]));
      const careOpen = openTasks.filter((t) => {
        const c = accessibleMap.get(t.contactId);
        return Boolean(c && canCareForContact(params.user, c));
      });

      let targetTask = careOpen[0] || null;
      if (params.resolvedContactId) {
        targetTask = careOpen.find((t) => t.contactId === params.resolvedContactId) || null;
      } else if (memberQuery && memberQuery.trim().length >= 2) {
        const res = resolveMemberMatches(memberQuery, accessible);
        if (res.isAmbiguous && res.candidates.length > 0) {
          const latencyMs = Date.now() - startedAt;
          const logId = await writeVoiceLog({
            user: params.user,
            transcript,
            intent,
            entities: { memberQuery, action },
            confidence: res.candidates[0].score,
            status: "ambiguous",
            latencyMs,
          });
          return {
            logId,
            transcript,
            intent,
            entities: { memberQuery, action },
            confidence: res.candidates[0].score,
            status: "ambiguous",
            needsConfirmation: false,
            spokenReply: "কোন ভাইয়ের কেয়ার টাস্ক আপডেট করবেন?",
            candidates: res.candidates,
            latencyMs,
          };
        }
        if (res.best) {
          targetTask = careOpen.find((t) => t.contactId === res.best!.id) || null;
        }
      }

      if (!targetTask) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { memberQuery, action },
          confidence: 0.7,
          status: "error",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { memberQuery, action },
          confidence: 0.7,
          status: "error",
          needsConfirmation: false,
          spokenReply: "সংশ্লিষ্ট খোলা কোনো কেয়ার টাস্ক পাওয়া যায়নি।",
          latencyMs,
        };
      }

      const memberName = accessibleMap.get(targetTask.contactId)?.name || "সদস্য";
      const entities = {
        taskId: targetTask.id,
        contactId: targetTask.contactId,
        memberName,
        taskTitle: targetTask.title,
        action,
        outcome: (valid.success && valid.data.outcome) || "ভয়েস কমান্ডের মাধ্যমে সম্পন্ন",
        snoozeDays,
      };
      const preview =
        action === "complete"
          ? `${memberName} ভাইয়ের কেয়ার টাস্ক (“${targetTask.title}”) সম্পন্ন চিহ্নিত হবে`
          : `${memberName} ভাইয়ের কেয়ার টাস্ক ${snoozeDays} দিন পরের জন্য স্থগিত রাখা হবে`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 13. MY DAWAH TRACK — LOG ITEMS
    if (intent === "my_track_log_items") {
      const valid = myTrackLogItemsSchema.safeParse(args);
      const hints = valid.success ? valid.data.itemHints : [transcript];
      const dateStr =
        resolveDhakaDateExpression((valid.success && valid.data.dateExpression) || transcript) ||
        getDhakaDateStr(0);

      const activeItems = await db
        .select()
        .from(trackerItems)
        .where(eq(trackerItems.isActive, true))
        .orderBy(asc(trackerItems.displayOrder));

      const joinedHints = normalizeBengali(hints.join(" ") + " " + transcript);
      const matchedItems = activeItems.filter((it) => {
        const normLabel = normalizeBengali(it.banglaLabel);
        const words = normLabel.split(" ").filter((w) => w.length >= 3);
        if (words.some((w) => joinedHints.includes(w))) return true;
        if (it.key === "fajr_jamaah" && /ফজর/.test(joinedHints)) return true;
        if (it.key === "salah_5_jamaah" && /পাচ ওযাক্ত|৫ ওযাক্ত|সালাত|নামাজ/.test(joinedHints)) return true;
        if (it.key === "quran_tilawat" && /কুরআন|তিলাওযাত/.test(joinedHints)) return true;
        if (it.key === "masnoon_dua_dhikr" && /জিকির|যিকর|দুআ|দোযা/.test(joinedHints)) return true;
        if (it.key === "tahajjud_or_nafl" && /তাহাজ্জুদ|নফল/.test(joinedHints)) return true;
        if (it.key === "hadith_or_islamic_book" && /হাদিস|বই|অধ্যযন/.test(joinedHints)) return true;
        if (it.key === "attended_study_circle" && /মুহাজারা|পাঠচক্র|বযান/.test(joinedHints)) return true;
        if (it.key === "dawah_invitation" && /দাওযাত|দাওযাহ/.test(joinedHints)) return true;
        return false;
      });

      if (matchedItems.length === 0) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { dateStr, hints },
          confidence: 0.45,
          status: "error",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { dateStr, hints },
          confidence: 0.45,
          status: "error",
          needsConfirmation: false,
          spokenReply: "কোন আমল বা দাওয়াহ আইটেম যুক্ত করবেন তা স্পষ্ট বোঝা যায়নি (যেমন: ফজরের জামাত, কুরআন তিলাওয়াত)।",
          latencyMs,
        };
      }

      const entities = {
        reportDate: dateStr,
        matchedKeys: matchedItems.map((m) => m.key),
        matchedLabels: matchedItems.map((m) => m.banglaLabel),
        submitNow: valid.success ? valid.data.submitNow : false,
      };
      const preview = `${formatDhakaDisplayDateBn(dateStr)}-এর ট্র্যাকারে যুক্ত হবে: ${entities.matchedLabels.join(", ")}`;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 14. MY DAWAH TRACK — SUBMIT OR SKIP
    if (intent === "my_track_submit_or_skip") {
      const valid = myTrackSubmitOrSkipSchema.safeParse(args);
      const action = valid.success ? valid.data.action : "submit";
      const reportDate =
        resolveDhakaDateExpression((valid.success && valid.data.dateExpression) || transcript) ||
        getDhakaDateStr(0);

      const entities = { action, reportDate };
      const preview =
        action === "skip"
          ? `${formatDhakaDisplayDateBn(reportDate)}-এর দৈনিক রিপোর্ট "বাদ দেওয়া হলো" হিসেবে চিহ্নিত হবে`
          : `${formatDhakaDisplayDateBn(reportDate)}-এর দৈনিক আমল ও দাওয়াহ রিপোর্ট জমা (Submit) করা হবে`;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 15. MY DAWAH TRACK — ADD NOTE
    if (intent === "my_track_add_note") {
      const valid = myTrackAddNoteSchema.safeParse(args);
      const noteBody = valid.success ? valid.data.noteBody : transcript;
      const dateStr =
        resolveDhakaDateExpression((valid.success && valid.data.dateExpression) || transcript) ||
        getDhakaDateStr(0);

      const entities = { noteBody, date: dateStr };
      const preview = `ব্যক্তিগত নোটে সংরক্ষণ (${dateStr}): “${noteBody.slice(0, 80)}${noteBody.length > 80 ? "…" : ""}”`;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 16. MY DAWAH TRACK — TOGGLE MONITORING
    if (intent === "my_track_toggle_monitoring") {
      const valid = myTrackToggleMonitoringSchema.safeParse(args);
      const enabled = valid.success ? valid.data.enabled : false;
      const entities = { enabled };
      const preview = enabled
        ? "আপনার সম্মতি-ভিত্তিক মনিটরিং শেয়ারিং চালু (ON) করা হবে"
        : "আপনার মনিটরিং শেয়ারিং সম্পূর্ণ বন্ধ (OFF) করা হবে";
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 17. MY CIRCLE — QUERY PENDING AMAL TODAY (READ-ONLY)
    if (intent === "circle_query_pending") {
      const accessible = (await getAccessibleContacts(params.user)).filter(
        (c) => !c.removedBySupervisorAt && c.id !== params.user.contactId
      );
      const todayStr = getDhakaDateStr(0);
      const supIds = accessible.map((c) => c.id);
      const todayRecs =
        supIds.length > 0
          ? await db
              .select()
              .from(contactAmalRecords)
              .where(
                and(
                  inArray(contactAmalRecords.contactId, supIds),
                  eq(contactAmalRecords.recordDate, todayStr)
                )
              )
          : [];
      const recordedIds = new Set(todayRecs.map((r) => r.contactId));
      const pendingPeople = accessible.filter((c) => !recordedIds.has(c.id));

      const reply =
        accessible.length === 0
          ? "আপনার তত্ত্বাবধানে এখনো কোনো সদস্য যোগ করা হয়নি।"
          : pendingPeople.length === 0
          ? "আলহামদুলিল্লাহ, আজ আপনার তত্ত্বাবধানের সবার আমল রেকর্ড সম্পন্ন হয়েছে।"
          : `আজ ${pendingPeople.length} জনের আমল রেকর্ড বাকি আছে: ${pendingPeople
              .slice(0, 5)
              .map((p) => p.name)
              .join(", ")}।`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities: { pendingCount: pendingPeople.length },
        confidence,
        status: "executed",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities: { pendingCount: pendingPeople.length },
        confidence,
        status: "executed",
        needsConfirmation: false,
        spokenReply: reply,
        clientAction: { type: "navigate", route: "/my-circle" },
        data: { pendingPeople: pendingPeople.map((p) => ({ id: p.id, name: p.name, area: p.area })) },
        latencyMs,
      };
    }

    // 18. MY CIRCLE — ADD PERSON (WRITE -> pending_confirm)
    if (intent === "circle_add_person") {
      const valid = circleAddPersonSchema.safeParse(args);
      if (!valid.success) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: args,
          confidence: 0.4,
          status: "error",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: args,
          confidence: 0.4,
          status: "error",
          needsConfirmation: false,
          spokenReply: "নতুন সদস্যের নাম স্পষ্ট বোঝা যায়নি। অনুগ্রহ করে নামটি আবার বলুন।",
          latencyMs,
        };
      }

      const flags = await getPortalFeatureFlags();
      if (!canMemberAddPeople(params.user, flags)) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: {},
          confidence,
          status: "refused",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: {},
          confidence,
          status: "refused",
          needsConfirmation: false,
          spokenReply: "আপনার অ্যাকাউন্টের জন্য নতুন সদস্য যোগ করার অনুমতি বর্তমানে বন্ধ আছে।",
          latencyMs,
        };
      }

      const cleanName = sanitizePlainText(valid.data.name, 120);
      const cleanPhone = valid.data.phone ? sanitizePlainText(convertBengaliDigits(valid.data.phone), 30) : null;
      const cleanArea = valid.data.area ? sanitizePlainText(valid.data.area, 120) : null;
      const cleanRel = valid.data.relationshipLabel ? sanitizePlainText(valid.data.relationshipLabel, 80) : null;
      const entities = { name: cleanName, phone: cleanPhone, area: cleanArea, relationshipLabel: cleanRel };
      const preview = `আমার তত্ত্বাবধানে নতুন সদস্য যোগ: ${cleanName}${cleanArea ? `, এলাকা: ${cleanArea}` : ""}${cleanPhone ? `, ফোন: ${cleanPhone}` : ""}`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence,
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। যোগ করতে নিশ্চিত করুন (অ্যাডমিন এই তথ্য দেখতে পাবেন)।`,
        latencyMs,
      };
    }

    // 19. MY CIRCLE — LOG AMAL (WRITE -> pending_confirm)
    if (intent === "circle_log_amal") {
      const valid = circleLogAmalSchema.safeParse(args);
      const memberQuery = valid.success ? valid.data.memberQuery : transcript;
      const accessible = (await getAccessibleContacts(params.user)).filter(
        (c) => !c.removedBySupervisorAt && c.id !== params.user.contactId
      );
      const chosen = params.resolvedContactId
        ? accessible.find((c) => c.id === params.resolvedContactId)
        : null;
      const match = chosen
        ? {
            best: {
              id: chosen.id,
              name: chosen.name,
              area: chosen.area,
              phone: chosen.phone,
              currentStage: chosen.currentStage,
              score: 1,
              matchReason: "নির্বাচিত",
            },
            candidates: [],
            isAmbiguous: false,
          }
        : resolveMemberMatches(memberQuery, accessible);

      if (!match.best) {
        const status = match.candidates.length > 0 ? "ambiguous" : "error";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          needsConfirmation: false,
          spokenReply:
            match.candidates.length > 0
              ? "আপনার তত্ত্বাবধানের কোন সদস্যের আমল রেকর্ড করবেন?"
              : `আপনার তত্ত্বাবধানে “${memberQuery}” নামে কোনো সদস্য পাওয়া যায়নি।`,
          candidates: match.candidates,
          latencyMs,
        };
      }

      const dateStr =
        resolveDhakaDateExpression((valid.success && valid.data.dateExpression) || transcript) ||
        getDhakaDateStr(0);

      const allItems = await db
        .select()
        .from(trackerItems)
        .where(eq(trackerItems.isActive, true))
        .orderBy(asc(trackerItems.displayOrder));
      const circleItems = allItems.filter((it) => (it.audience || "both") !== "self");

      const hintText = `${(valid.success ? valid.data.itemHints : []).join(" ")} ${transcript}`;
      const normAll = normalizeBengali(hintText);
      const matchedEntries: Array<{ key: string; label: string; done: boolean }> = [];

      for (const it of circleItems) {
        const normLabel = normalizeBengali(it.banglaLabel);
        const words = normLabel.split(" ").filter((w) => w.length >= 3);
        let matched = words.some((w) => normAll.includes(w));
        if (!matched) {
          if (it.key === "fajr_jamaah" && /ফজর/.test(normAll)) matched = true;
          else if (it.key === "salah_5_jamaah" && /পাচ ওযাক্ত|৫ ওযাক্ত|সালাত|নামাজ/.test(normAll)) matched = true;
          else if (it.key === "quran_tilawat" && /কুরআন|তিলাওযাত/.test(normAll)) matched = true;
          else if (it.key === "masnoon_dua_dhikr" && /জিকির|যিকর|দুআ|দোযা/.test(normAll)) matched = true;
          else if (it.key === "tahajjud_or_nafl" && /তাহাজ্জুদ|নফল/.test(normAll)) matched = true;
          else if (it.key === "hadith_or_islamic_book" && /হাদিস|বই|অধ্যযন/.test(normAll)) matched = true;
          else if (it.key === "attended_study_circle" && /মুহাজারা|পাঠচক্র|বযান/.test(normAll)) matched = true;
          else if (it.key === "dawah_invitation" && /দাওযাত|দাওযাহ/.test(normAll)) matched = true;
        }
        if (matched) {
          // Check negation near the keyword
          let done = true;
          const clauses = hintText.split(/[,।]|এবং|আর|কিন্তু/);
          for (const cl of clauses) {
            const clNorm = normalizeBengali(cl);
            const clHit =
              words.some((w) => clNorm.includes(w)) ||
              (it.key === "fajr_jamaah" && /ফজর/.test(clNorm)) ||
              (it.key === "quran_tilawat" && /কুরআন|তিলাওযাত/.test(clNorm));
            if (clHit && /পড়েনি|করেনি|হয়নি|যায়নি|দেয়নি|না/.test(cl)) {
              done = false;
            }
          }
          matchedEntries.push({ key: it.key, label: it.banglaLabel, done });
        }
      }

      if (matchedEntries.length === 0) {
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { contactId: match.best.id },
          confidence: 0.45,
          status: "error",
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { contactId: match.best.id },
          confidence: 0.45,
          status: "error",
          needsConfirmation: false,
          spokenReply: `${match.best.name}-এর কোন আমল আইটেম রেকর্ড করবেন (যেমন: ফজরের জামাত, কুরআন তিলাওয়াত) তা স্পষ্ট বলুন।`,
          latencyMs,
        };
      }

      const entities = {
        contactId: match.best.id,
        contactName: match.best.name,
        recordDate: dateStr,
        items: matchedEntries.map((e) => ({ key: e.key, done: e.done })),
        labels: matchedEntries.map((e) => `${e.label}: ${e.done ? "হয়েছে" : "হয়নি"}`),
        note: (valid.success && valid.data.note) || transcript,
      };
      const preview = `${match.best.name} (${formatDhakaDisplayDateBn(dateStr)}): ${entities.labels.join(", ")}`;

      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। সংরক্ষণ করতে নিশ্চিত করুন।`,
        latencyMs,
      };
    }

    // 20. MY CIRCLE — ADD FOLLOWUP (WRITE -> pending_confirm)
    if (intent === "circle_add_followup") {
      const valid = circleAddFollowupSchema.safeParse(args);
      const memberQuery = valid.success ? valid.data.memberQuery : transcript;
      const accessible = (await getAccessibleContacts(params.user)).filter(
        (c) => !c.removedBySupervisorAt && c.id !== params.user.contactId
      );
      const chosen = params.resolvedContactId
        ? accessible.find((c) => c.id === params.resolvedContactId)
        : null;
      const match = chosen
        ? {
            best: {
              id: chosen.id,
              name: chosen.name,
              area: chosen.area,
              phone: chosen.phone,
              currentStage: chosen.currentStage,
              score: 1,
              matchReason: "নির্বাচিত",
            },
            candidates: [],
            isAmbiguous: false,
          }
        : resolveMemberMatches(memberQuery, accessible);

      if (!match.best) {
        const status = match.candidates.length > 0 ? "ambiguous" : "error";
        const latencyMs = Date.now() - startedAt;
        const logId = await writeVoiceLog({
          user: params.user,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          latencyMs,
        });
        return {
          logId,
          transcript,
          intent,
          entities: { memberQuery },
          confidence: match.candidates[0]?.score || 0.4,
          status,
          needsConfirmation: false,
          spokenReply:
            match.candidates.length > 0
              ? "কোন সদস্যের জন্য ফলোআপ যোগ করবেন?"
              : `আপনার তত্ত্বাবধানে “${memberQuery}” নামে কোনো সদস্য পাওয়া যায়নি।`,
          candidates: match.candidates,
          latencyMs,
        };
      }

      const todayStr = getDhakaDateStr(0);
      const nextDate =
        resolveDhakaDateExpression((valid.success && valid.data.dateExpression) || transcript) ||
        getDhakaDateStr(1);

      const entities = {
        contactId: match.best.id,
        contactName: match.best.name,
        date: todayStr,
        nextActionDate: nextDate,
        topic: (valid.success && valid.data.topic) || "ফোন/সাক্ষাৎ ফলোআপ",
        nextAction: (valid.success && valid.data.nextAction) || transcript,
      };
      const preview = `${match.best.name}-এর ফলোআপ (${formatDhakaDisplayDateBn(nextDate)}): ${entities.nextAction}`;
      const latencyMs = Date.now() - startedAt;
      const logId = await writeVoiceLog({
        user: params.user,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        latencyMs,
      });
      return {
        logId,
        transcript,
        intent,
        entities,
        confidence: Math.min(confidence, match.best.score),
        status: "pending_confirm",
        needsConfirmation: true,
        actionPreview: preview,
        spokenReply: `${preview}। যোগ করতে নিশ্চিত করুন।`,
        latencyMs,
      };
    }
  } catch (err: any) {
    const latencyMs = Date.now() - startedAt;
    const logId = await writeVoiceLog({
      user: params.user,
      transcript,
      intent,
      entities: args,
      confidence: 0,
      status: "error",
      error: String(err?.message || err),
      latencyMs,
    });
    return {
      logId,
      transcript,
      intent,
      entities: args,
      confidence: 0,
      status: "error",
      needsConfirmation: false,
      spokenReply: "কমান্ডটি প্রসেস করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
      latencyMs,
    };
  }

  const latencyMs = Date.now() - startedAt;
  const logId = await writeVoiceLog({
    user: params.user,
    transcript,
    intent,
    entities: args,
    confidence: 0.4,
    status: "error",
    latencyMs,
  });
  return {
    logId,
    transcript,
    intent,
    entities: args,
    confidence: 0.4,
    status: "error",
    needsConfirmation: false,
    spokenReply: "কমান্ডটি স্পষ্ট বোঝা যায়নি। “কী কী বলতে পারি?” জিজ্ঞেস করে উদাহরণ দেখুন।",
    latencyMs,
  };
}

// ==========================================
// 6. CONFIRMATION EXECUTION & 10-SECOND UNDO
// ==========================================

export async function confirmVoiceCommand(params: {
  user: ResolvedAuthUser;
  logId: string;
  confirm: boolean;
}): Promise<VoiceCommandResponse> {
  const startedAt = Date.now();
  const rows = await db
    .select()
    .from(voiceCommandLogs)
    .where(and(eq(voiceCommandLogs.id, params.logId), eq(voiceCommandLogs.userId, params.user.userId)));

  if (rows.length === 0) {
    throw new Error("ভয়েস কমান্ড রেকর্ড পাওয়া যায়নি।");
  }
  const log = rows[0];

  if (!params.confirm) {
    await db
      .update(voiceCommandLogs)
      .set({ status: "cancelled" })
      .where(eq(voiceCommandLogs.id, log.id));
    return {
      logId: log.id,
      transcript: log.transcript,
      intent: log.intent,
      entities: log.entities,
      confidence: (log.confidence || 0) / 100,
      status: "cancelled",
      needsConfirmation: false,
      spokenReply: "ঠিক আছে, কাজটি বাতিল করা হয়েছে।",
      latencyMs: Date.now() - startedAt,
    };
  }

  if (log.status !== "pending_confirm") {
    return {
      logId: log.id,
      transcript: log.transcript,
      intent: log.intent,
      entities: log.entities,
      confidence: (log.confidence || 0) / 100,
      status: log.status as VoiceCommandResponse["status"],
      needsConfirmation: false,
      spokenReply: "এই কমান্ডটি ইতোমধ্যে সম্পন্ন বা বাতিল হয়েছে।",
      latencyMs: Date.now() - startedAt,
    };
  }

  const entities = (log.entities || {}) as Record<string, any>;
  let undoPayload: Record<string, any> | null = null;
  let spokenReply = "সম্পন্ন হয়েছে।";
  let clientAction: VoiceClientAction | null = { type: "refresh_data" };

  if (log.intent === "add_member") {
    const todayStr = getDhakaDateStr(0);
    const inserted = await db
      .insert(contacts)
      .values({
        name: String(entities.name),
        phone: entities.phone || null,
        area: entities.area || null,
        firstContactDate: todayStr,
        currentStage: Number(entities.stage) || 1,
        growthScore: 0,
        weeklyChange: 0,
        monthlyChange: 0,
        priorityLevel: "stable",
        categoryTags: [],
        createdByAccountId: params.user.role === "admin" ? null : params.user.userId,
      })
      .returning();
    undoPayload = { type: "rollback_added_contact", contactId: inserted[0].id };
    recomputeCareForContact(inserted[0].id, { allowAiRefinement: false }).catch(() => {});
    spokenReply = `${inserted[0].name} ভাইকে নতুন সদস্য হিসেবে যোগ করা হয়েছে।`;
    clientAction = { type: "navigate", route: `/contacts/${inserted[0].id}` };
  } else if (log.intent === "update_member_stage_or_category") {
    const existingRows = await db.select().from(contacts).where(eq(contacts.id, entities.contactId));
    if (existingRows.length === 0) throw new Error("সদস্য খুঁজে পাওয়া যায়নি।");
    const c = existingRows[0];
    if (!canAccessContact(params.user, c)) throw new Error("অনুমতি নেই।");

    const prevStage = c.currentStage;
    const prevTags = Array.isArray(c.categoryTags) ? [...c.categoryTags] : [];
    const nextTags = [...prevTags];
    if (entities.categoryName && !nextTags.some((t) => t.toLowerCase() === String(entities.categoryName).toLowerCase())) {
      nextTags.push(String(entities.categoryName));
    }

    await db
      .update(contacts)
      .set({
        currentStage: entities.stage ? Number(entities.stage) : c.currentStage,
        categoryTags: nextTags,
        updatedAt: new Date(),
      })
      .where(eq(contacts.id, c.id));

    undoPayload = { type: "restore_contact_stage_tags", contactId: c.id, prevStage, prevTags };
    recomputeCareForContact(c.id, { allowAiRefinement: false }).catch(() => {});
    spokenReply = `${c.name} ভাইয়ের তথ্য হালনাগাদ করা হয়েছে।`;
  } else if (log.intent === "add_followup") {
    const cRows = await db.select().from(contacts).where(eq(contacts.id, entities.contactId));
    if (cRows.length === 0 || !canAccessContact(params.user, cRows[0])) throw new Error("অনুমতি নেই।");
    const inserted = await db
      .insert(followUps)
      .values({
        contactId: entities.contactId,
        date: entities.date || getDhakaDateStr(0),
        durationMinutes: Number(entities.durationMinutes) || 15,
        topic: entities.topic || "দাওয়াহ ফলো-আপ",
        nextAction: entities.nextAction || null,
        nextActionDate: entities.nextActionDate || null,
        assignedTo: params.user.username,
      })
      .returning();
    undoPayload = { type: "delete_followup_created", followUpId: inserted[0].id, contactId: entities.contactId };
    recomputeCareForContact(entities.contactId, { allowAiRefinement: false }).catch(() => {});
    spokenReply = `${cRows[0].name} ভাইয়ের ফলো-আপ যুক্ত হয়েছে।`;
  } else if (log.intent === "log_member_salah_or_activity") {
    const cRows = await db.select().from(contacts).where(eq(contacts.id, entities.contactId));
    if (cRows.length === 0 || !canAccessContact(params.user, cRows[0])) throw new Error("অনুমতি নেই।");
    const dateStr = entities.date || getDhakaDateStr(0);

    if (entities.salahName) {
      const existingSalah = await db
        .select()
        .from(salahRecords)
        .where(and(eq(salahRecords.contactId, entities.contactId), eq(salahRecords.date, dateStr)));
      if (existingSalah.length > 0) {
        const prevVal = (existingSalah[0] as any)[entities.salahName] ?? null;
        await db
          .update(salahRecords)
          .set({ [entities.salahName]: entities.salahStatus || "jamaah" } as any)
          .where(eq(salahRecords.id, existingSalah[0].id));
        undoPayload = {
          type: "restore_salah_field",
          salahId: existingSalah[0].id,
          field: entities.salahName,
          prevValue: prevVal,
        };
      } else {
        const inserted = await db
          .insert(salahRecords)
          .values({
            contactId: entities.contactId,
            date: dateStr,
            [entities.salahName]: entities.salahStatus || "jamaah",
          } as any)
          .returning();
        undoPayload = { type: "delete_salah_created", salahId: inserted[0].id };
      }
      spokenReply = `${cRows[0].name} ভাইয়ের সালাত রেকর্ড করা হয়েছে।`;
    } else {
      const inserted = await db
        .insert(activityRecords)
        .values({
          contactId: entities.contactId,
          activityType: entities.activityType || "Ilmi Muhajara",
          date: dateStr,
          notes: entities.notes || null,
        })
        .returning();
      undoPayload = { type: "delete_activity_created", activityId: inserted[0].id };
      spokenReply = `${cRows[0].name} ভাইয়ের কার্যক্রম রেকর্ড করা হয়েছে।`;
    }
    recomputeCareForContact(entities.contactId, { allowAiRefinement: false }).catch(() => {});
  } else if (log.intent === "care_task_action") {
    const taskRows = await db.select().from(careTasks).where(eq(careTasks.id, entities.taskId));
    if (taskRows.length === 0) throw new Error("কেয়ার টাস্ক পাওয়া যায়নি।");
    const task = taskRows[0];

    if (entities.action === "complete") {
      await completeCareTaskAndGenerateNext(task.id, entities.outcome || "সম্পন্ন");
      undoPayload = { type: "reopen_care_task", taskId: task.id, contactId: task.contactId };
      spokenReply = `${entities.memberName} ভাইয়ের কেয়ার টাস্ক সম্পন্ন হয়েছে এবং পরবর্তী ধাপ তৈরি হয়েছে।`;
    } else {
      const days = Math.max(1, Number(entities.snoozeDays) || 3);
      const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      await db
        .update(careTasks)
        .set({ status: "snoozed", snoozedUntil: until, updatedAt: new Date() })
        .where(eq(careTasks.id, task.id));
      await recomputeCareForContact(task.contactId, { allowAiRefinement: false });
      undoPayload = { type: "unsnooze_care_task", taskId: task.id, contactId: task.contactId };
      spokenReply = `${entities.memberName} ভাইয়ের কেয়ার টাস্ক ${days} দিনের জন্য মনে করানোর তালিকায় রাখা হয়েছে।`;
    }
  } else if (log.intent === "my_track_log_items") {
    const reportDate = entities.reportDate || getDhakaDateStr(0);
    const existing = await db
      .select()
      .from(memberDailyReports)
      .where(and(eq(memberDailyReports.memberAccountId, params.user.userId), eq(memberDailyReports.reportDate, reportDate)));

    const prevItems = (existing[0]?.items as Record<string, boolean>) || {};
    const prevStatus = existing[0]?.status || null;
    const mergedItems = { ...prevItems };
    for (const k of Array.isArray(entities.matchedKeys) ? entities.matchedKeys : []) {
      mergedItems[String(k)] = true;
    }
    const nextStatus = entities.submitNow ? "submitted" : existing[0]?.status || "draft";

    if (existing.length > 0) {
      await db
        .update(memberDailyReports)
        .set({
          items: mergedItems,
          status: nextStatus,
          ...(entities.submitNow ? { submittedAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(memberDailyReports.id, existing[0].id));
      undoPayload = { type: "restore_daily_report", reportId: existing[0].id, prevItems, prevStatus };
    } else {
      const inserted = await db
        .insert(memberDailyReports)
        .values({
          memberAccountId: params.user.userId,
          contactId: params.user.contactId,
          reportDate,
          items: mergedItems,
          status: nextStatus,
          ...(entities.submitNow ? { submittedAt: new Date() } : {}),
        })
        .returning();
      undoPayload = { type: "delete_daily_report", reportId: inserted[0].id };
    }
    spokenReply = `আপনার ট্র্যাকারে ${(entities.matchedLabels || []).join(", ")} যুক্ত হয়েছে।`;
  } else if (log.intent === "my_track_submit_or_skip") {
    const reportDate = entities.reportDate || getDhakaDateStr(0);
    const nextStatus = entities.action === "skip" ? "skipped" : "submitted";
    const existing = await db
      .select()
      .from(memberDailyReports)
      .where(and(eq(memberDailyReports.memberAccountId, params.user.userId), eq(memberDailyReports.reportDate, reportDate)));

    if (existing.length > 0) {
      undoPayload = {
        type: "restore_daily_report",
        reportId: existing[0].id,
        prevItems: existing[0].items || {},
        prevStatus: existing[0].status,
      };
      await db
        .update(memberDailyReports)
        .set({ status: nextStatus, submittedAt: new Date(), updatedAt: new Date() })
        .where(eq(memberDailyReports.id, existing[0].id));
    } else {
      const inserted = await db
        .insert(memberDailyReports)
        .values({
          memberAccountId: params.user.userId,
          contactId: params.user.contactId,
          reportDate,
          items: {},
          status: nextStatus,
          submittedAt: new Date(),
        })
        .returning();
      undoPayload = { type: "delete_daily_report", reportId: inserted[0].id };
    }
    spokenReply =
      nextStatus === "skipped" ? "আজকের রিপোর্ট বাদ দেওয়া হয়েছে।" : "আলহামদুলিল্লাহ, আজকের রিপোর্ট জমা হয়েছে।";
  } else if (log.intent === "my_track_add_note") {
    const dateStr = entities.date || getDhakaDateStr(0);
    const inserted = await db
      .insert(memberNotes)
      .values({
        memberAccountId: params.user.userId,
        date: dateStr,
        body: String(entities.noteBody),
      })
      .returning();
    undoPayload = { type: "delete_member_note", noteId: inserted[0].id };
    spokenReply = "ব্যক্তিগত নোট সংরক্ষণ করা হয়েছে।";
  } else if (log.intent === "my_track_toggle_monitoring") {
    const enabled = Boolean(entities.enabled);
    const existing = await db
      .select()
      .from(memberSharingSettings)
      .where(eq(memberSharingSettings.memberAccountId, params.user.userId));

    const prevMonitoring = existing[0]?.monitoringEnabled ?? false;
    if (existing.length > 0) {
      await db
        .update(memberSharingSettings)
        .set({ monitoringEnabled: enabled, updatedAt: new Date() })
        .where(eq(memberSharingSettings.memberAccountId, params.user.userId));
    } else {
      await db.insert(memberSharingSettings).values({
        memberAccountId: params.user.userId,
        monitoringEnabled: enabled,
        shareDailyAmal: enabled,
        shareWeeklySummary: enabled,
      });
    }
    await db.insert(memberSharingLog).values({
      memberAccountId: params.user.userId,
      before: { monitoringEnabled: prevMonitoring },
      after: { monitoringEnabled: enabled, via: "voice_command" },
    });
    undoPayload = { type: "restore_monitoring", prevMonitoring };
    spokenReply = enabled ? "মনিটরিং শেয়ারিং চালু করা হয়েছে।" : "মনিটরিং শেয়ারিং বন্ধ করা হয়েছে।";
  } else if (log.intent === "circle_add_person") {
    const flags = await getPortalFeatureFlags();
    if (!canMemberAddPeople(params.user, flags)) {
      throw new Error("নতুন সদস্য যোগ করার অনুমতি বর্তমানে বন্ধ আছে।");
    }
    const maxLimit =
      typeof params.user.permissions?.maxPeopleLimit === "number" &&
      params.user.permissions.maxPeopleLimit >= 1
        ? Math.round(params.user.permissions.maxPeopleLimit)
        : flags.maxPeoplePerMember || 50;
    const myAssigns = await db
      .select()
      .from(memberAssignments)
      .where(eq(memberAssignments.responsibleAccountId, params.user.userId));
    const assignedIds = Array.from(new Set(myAssigns.map((a) => a.contactId)));
    if (assignedIds.length > 0 && params.user.role !== "admin") {
      const existingRows = await db
        .select({ id: contacts.id, removedBySupervisorAt: contacts.removedBySupervisorAt })
        .from(contacts)
        .where(inArray(contacts.id, assignedIds));
      const activeCount = existingRows.filter(
        (r) => !r.removedBySupervisorAt && r.id !== params.user.contactId
      ).length;
      if (activeCount >= maxLimit) {
        throw new Error(`সর্বোচ্চ ${maxLimit} জন সদস্যের সীমা পূর্ণ হয়েছে।`);
      }
    }

    const todayStr = getDhakaDateStr(0);
    const cleanName = sanitizePlainText(entities.name, 120);
    const cleanPhone = entities.phone ? sanitizePlainText(entities.phone, 30) : null;
    const phoneNormalized = normalizeBdPhone(cleanPhone);
    const cleanArea = entities.area ? sanitizePlainText(entities.area, 120) : null;
    const cleanRel = entities.relationshipLabel ? sanitizePlainText(entities.relationshipLabel, 80) : null;
    const reviewStatus = flags.requireApprovalForMemberAdded && params.user.role !== "admin" ? "pending" : "approved";
    const allExisting = await db.select().from(contacts);

    const inserted = await db
      .insert(contacts)
      .values({
        name: cleanName,
        phone: cleanPhone || null,
        phoneNormalized,
        area: cleanArea || null,
        relationshipLabel: cleanRel || null,
        firstContactDate: todayStr,
        currentStage: 1,
        growthScore: 0,
        weeklyChange: 0,
        monthlyChange: 0,
        priorityLevel: "stable",
        categoryTags: [],
        createdByAccountId: params.user.userId,
        addedVia: params.user.role === "admin" ? "admin" : "member",
        reviewStatus,
        consentNote: `ভয়েস কমান্ডের মাধ্যমে ${params.user.username} যোগ করেছেন (${todayStr})।`,
      })
      .returning();

    const created = inserted[0];
    await db
      .insert(memberAssignments)
      .values({
        responsibleAccountId: params.user.userId,
        contactId: created.id,
        relation: "supervisor",
        isPrimary: true,
        source: "self_added",
      })
      .onConflictDoNothing();

    const dupMatches = allExisting.filter((c) => {
      if (c.id === params.user.contactId) return false;
      if (phoneNormalized && c.phoneNormalized && c.phoneNormalized === phoneNormalized) return true;
      return isLikelySamePersonName(cleanName, c.name);
    });
    for (const m of dupMatches.slice(0, 2)) {
      await db.insert(personDuplicateFlags).values({
        newContactId: created.id,
        existingContactId: m.id,
        requestedByAccountId: params.user.userId,
        status: "open",
      });
    }

    await db.insert(circleAuditLog).values({
      accountId: params.user.userId,
      action: "add",
      contactId: created.id,
      meta: { via: "voice_command", duplicateFlagged: dupMatches.length > 0 },
    });

    undoPayload = { type: "rollback_added_contact", contactId: created.id };
    recomputeCareForContact(created.id, { allowAiRefinement: false }).catch(() => {});
    spokenReply = `${created.name}-কে আপনার তত্ত্বাবধানে যোগ করা হয়েছে${dupMatches.length > 0 ? " (সম্ভাব্য ডুপ্লিকেট অ্যাডমিনকে জানানো হয়েছে)" : ""}।`;
    clientAction = { type: "navigate", route: `/my-circle/${created.id}` };
  } else if (log.intent === "circle_log_amal") {
    const cRows = await db.select().from(contacts).where(eq(contacts.id, entities.contactId));
    if (cRows.length === 0 || !canAccessContact(params.user, cRows[0])) {
      throw new Error("অনুমতি নেই।");
    }
    const recordDate = entities.recordDate || getDhakaDateStr(0);
    const itemsList: Array<{ key: string; done: boolean }> = Array.isArray(entities.items) ? entities.items : [];
    const existing = await db
      .select()
      .from(contactAmalRecords)
      .where(
        and(
          eq(contactAmalRecords.contactId, entities.contactId),
          eq(contactAmalRecords.recordDate, recordDate),
          eq(contactAmalRecords.recordedByAccountId, params.user.userId)
        )
      );

    if (existing.length > 0) {
      const prevItems = existing[0].items || [];
      const mergedMap = new Map<string, boolean>(prevItems.map((i) => [i.key, Boolean(i.done)]));
      for (const it of itemsList) mergedMap.set(it.key, Boolean(it.done));
      const merged = Array.from(mergedMap.entries()).map(([key, done]) => ({ key, done }));
      await db
        .update(contactAmalRecords)
        .set({
          items: merged,
          note: entities.note ? sanitizePlainText(entities.note, 1000) : existing[0].note,
          source: "voice",
          updatedAt: new Date(),
        })
        .where(eq(contactAmalRecords.id, existing[0].id));
      undoPayload = { type: "restore_circle_amal", recordId: existing[0].id, prevItems };
    } else {
      const inserted = await db
        .insert(contactAmalRecords)
        .values({
          contactId: entities.contactId,
          recordedByAccountId: params.user.userId,
          recordDate,
          items: itemsList,
          note: entities.note ? sanitizePlainText(entities.note, 1000) : null,
          source: "voice",
        })
        .returning();
      undoPayload = { type: "delete_circle_amal", recordId: inserted[0].id };
    }

    await db.insert(circleAuditLog).values({
      accountId: params.user.userId,
      action: "amal_record",
      contactId: entities.contactId,
      meta: { recordDate, via: "voice_command" },
    });
    recomputeCareForContact(entities.contactId, { allowAiRefinement: false }).catch(() => {});
    spokenReply = `${cRows[0].name}-এর আমল রেকর্ড সংরক্ষণ করা হয়েছে।`;
  } else if (log.intent === "circle_add_followup") {
    const cRows = await db.select().from(contacts).where(eq(contacts.id, entities.contactId));
    if (cRows.length === 0 || !canAccessContact(params.user, cRows[0])) {
      throw new Error("অনুমতি নেই।");
    }
    const inserted = await db
      .insert(followUps)
      .values({
        contactId: entities.contactId,
        date: entities.date || getDhakaDateStr(0),
        topic: sanitizePlainText(entities.topic || "ফলোআপ", 500),
        nextAction: sanitizePlainText(entities.nextAction || "", 300),
        nextActionDate: entities.nextActionDate || null,
        assignedTo: params.user.username,
        isCompleted: false,
      })
      .returning();
    await db.insert(circleAuditLog).values({
      accountId: params.user.userId,
      action: "edit",
      contactId: entities.contactId,
      meta: { followupId: inserted[0].id, via: "voice_command" },
    });
    undoPayload = { type: "delete_followup_created", followUpId: inserted[0].id, contactId: entities.contactId };
    recomputeCareForContact(entities.contactId, { allowAiRefinement: false }).catch(() => {});
    spokenReply = `${cRows[0].name}-এর ফলোআপ রিমাইন্ডার যুক্ত হয়েছে।`;
  }

  await db
    .update(voiceCommandLogs)
    .set({ status: "executed", undoPayload })
    .where(eq(voiceCommandLogs.id, log.id));

  return {
    logId: log.id,
    transcript: log.transcript,
    intent: log.intent,
    entities,
    confidence: (log.confidence || 0) / 100,
    status: "executed",
    needsConfirmation: false,
    spokenReply,
    clientAction,
    undoAvailable: Boolean(undoPayload),
    latencyMs: Date.now() - startedAt,
  };
}

export async function undoVoiceCommand(params: {
  user: ResolvedAuthUser;
  logId: string;
}): Promise<{ ok: boolean; spokenReply: string; clientAction?: VoiceClientAction | null }> {
  const rows = await db
    .select()
    .from(voiceCommandLogs)
    .where(and(eq(voiceCommandLogs.id, params.logId), eq(voiceCommandLogs.userId, params.user.userId)));

  if (rows.length === 0) {
    throw new Error("আনডু করার জন্য কমান্ড রেকর্ড পাওয়া যায়নি।");
  }
  const log = rows[0];
  if (log.status !== "executed" || !log.undoPayload) {
    throw new Error("এই কমান্ডটি আনডু করা সম্ভব নয়।");
  }
  // Enforce fresh undo window (60s server margin for 10s UI countdown)
  if (Date.now() - new Date(log.createdAt).getTime() > 90_000) {
    throw new Error("আনডু করার নির্ধারিত সময়সীমা শেষ হয়েছে।");
  }

  const u = log.undoPayload as Record<string, any>;
  let clientAction: VoiceClientAction | null = { type: "refresh_data" };

  if (u.type === "set_theme") {
    const prev = u.prevTheme === "light" ? "ivory" : u.prevTheme === "dark" ? "forest" : u.prevTheme;
    clientAction = {
      type: "set_theme",
      theme: prev === "ivory" || prev === "orchid" || prev === "auto" ? prev : "forest",
    };
  } else if (u.type === "rollback_added_contact") {
    await db.delete(memberAssignments).where(eq(memberAssignments.contactId, u.contactId));
    await db.delete(personDuplicateFlags).where(eq(personDuplicateFlags.newContactId, u.contactId));
    await db.delete(contacts).where(eq(contacts.id, u.contactId));
  } else if (u.type === "restore_circle_amal") {
    await db
      .update(contactAmalRecords)
      .set({ items: u.prevItems || [], updatedAt: new Date() })
      .where(eq(contactAmalRecords.id, u.recordId));
  } else if (u.type === "delete_circle_amal") {
    await db.delete(contactAmalRecords).where(eq(contactAmalRecords.id, u.recordId));
  } else if (u.type === "restore_contact_stage_tags") {
    await db
      .update(contacts)
      .set({ currentStage: u.prevStage, categoryTags: u.prevTags, updatedAt: new Date() })
      .where(eq(contacts.id, u.contactId));
  } else if (u.type === "delete_followup_created") {
    await db.delete(followUps).where(eq(followUps.id, u.followUpId));
  } else if (u.type === "restore_salah_field") {
    await db
      .update(salahRecords)
      .set({ [u.field]: u.prevValue } as any)
      .where(eq(salahRecords.id, u.salahId));
  } else if (u.type === "delete_salah_created") {
    await db.delete(salahRecords).where(eq(salahRecords.id, u.salahId));
  } else if (u.type === "delete_activity_created") {
    await db.delete(activityRecords).where(eq(activityRecords.id, u.activityId));
  } else if (u.type === "reopen_care_task" || u.type === "unsnooze_care_task") {
    await db
      .update(careTasks)
      .set({ status: "open", snoozedUntil: null, completedAt: null, completedOutcome: null, updatedAt: new Date() })
      .where(eq(careTasks.id, u.taskId));
    await recomputeCareForContact(u.contactId, { allowAiRefinement: false });
  } else if (u.type === "restore_daily_report") {
    await db
      .update(memberDailyReports)
      .set({ items: u.prevItems, status: u.prevStatus || "draft", updatedAt: new Date() })
      .where(eq(memberDailyReports.id, u.reportId));
  } else if (u.type === "delete_daily_report") {
    await db.delete(memberDailyReports).where(eq(memberDailyReports.id, u.reportId));
  } else if (u.type === "delete_member_note") {
    await db.delete(memberNotes).where(eq(memberNotes.id, u.noteId));
  } else if (u.type === "restore_monitoring") {
    await db
      .update(memberSharingSettings)
      .set({ monitoringEnabled: Boolean(u.prevMonitoring), updatedAt: new Date() })
      .where(eq(memberSharingSettings.memberAccountId, params.user.userId));
  }

  await db
    .update(voiceCommandLogs)
    .set({ status: "undone" })
    .where(eq(voiceCommandLogs.id, log.id));

  return {
    ok: true,
    spokenReply: "পূর্ববর্তী কাজটি ফিরিয়ে নেওয়া (Undo) হয়েছে।",
    clientAction,
  };
}
