import { getDhakaClockParts, getDhakaDateStr } from "./dhakaTime";
import { STAGES } from "../types";

export interface MemberCandidate {
  id: string;
  name: string;
  area?: string | null;
  phone?: string | null;
  currentStage?: number;
  score: number;
  matchReason: string;
}

export interface MemberResolution {
  best: MemberCandidate | null;
  candidates: MemberCandidate[];
  isAmbiguous: boolean;
}

const HONORIFIC_SUFFIX_REGEX =
  /(?:\s*(?:ভাইয়া|ভাইয়া|ভায়ের|ভাইয়ের|ভাইদের|ভাই|সাহেব|হুজুর|জনাব|ব্রাদার|মিয়া|মিয়া|কে|এর|ের))+/g;

export function stripHonorifics(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(HONORIFIC_SUFFIX_REGEX, " ")
    .replace(/[.,!?;:"'()।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalize Bengali spelling variations for fuzzy & phonetic matching:
 * ি/ী, ু/ূ, ণ/ন, শ/ষ/স, ড়/ঢ়/র, য়/য, strip ZWJ/ZWNJ & honorifics.
 */
export function normalizeBengali(input: string): string {
  if (!input) return "";
  let s = input
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .normalize("NFKC")
    .toLowerCase();

  s = s
    .replace(/[ী]/g, "ি")
    .replace(/[ূ]/g, "ু")
    .replace(/[ণ]/g, "ন")
    .replace(/[ষস]/g, "শ")
    .replace(/[ড়ঢ়]/g, "র")
    .replace(/[য়য়]/g, "য")
    .replace(/ং/g, "ঙ")
    .replace(/ৎ/g, "ত")
    .replace(/্/g, ""); // collapse conjunct virama for phonetic comparison

  s = s
    .replace(/\b(bhai|bhaiya|vi|via|brother|saheb)\b/gi, " ")
    .replace(/[.,!?;:"'()।\-_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return s;
}

/**
 * Consonant-skeleton phonetic key (also handles common Romanized Bengali / Arabic names roughly)
 */
export function bengaliPhoneticKey(input: string): string {
  const norm = normalizeBengali(stripHonorifics(input));
  // Remove short vowel diacritics for broader consonant-skeleton comparison
  return norm.replace(/[ািুেোৌৈৃ]/g, "").replace(/\s+/g, "");
}

const BN_DIGIT_MAP: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

const BN_WORD_NUMBERS: Array<[RegExp, number]> = [
  [/\bত্রিশ\b|ত্রিশটি|ত্রিশ/g, 30],
  [/উনত্রিশ/g, 29],
  [/আটাশ/g, 28],
  [/সাতাশ/g, 27],
  [/ছাব্বিশ/g, 26],
  [/পঁচিশ|পচিশ/g, 25],
  [/চব্বিশ/g, 24],
  [/তেইশ/g, 23],
  [/বাইশ/g, 22],
  [/একুশ/g, 21],
  [/বিশ|কুড়ি/g, 20],
  [/উনিশ/g, 19],
  [/আঠারো|আঠার/g, 18],
  [/সতেরো|সতের/g, 17],
  [/ষোলো|ষোল/g, 16],
  [/পনেরো|পনের/g, 15],
  [/চৌদ্দ/g, 14],
  [/তেরো|তের/g, 13],
  [/বারো|বার/g, 12],
  [/এগারো|এগার/g, 11],
  [/দশ/g, 10],
  [/নয়|নয়/g, 9],
  [/আট/g, 8],
  [/সাত/g, 7],
  [/ছয়|ছয়/g, 6],
  [/পাঁচ|পাচ/g, 5],
  [/চার/g, 4],
  [/তিন/g, 3],
  [/দুই|দুটি|দুটো/g, 2],
  [/একটি|একটা|একজন|এক/g, 1],
];

export function convertBengaliDigits(text: string): string {
  return text.replace(/[০-৯]/g, (ch) => BN_DIGIT_MAP[ch] ?? ch);
}

export function extractNumbers(text: string): number[] {
  const withDigits = convertBengaliDigits(text);
  const found: number[] = [];
  const digitMatches = withDigits.match(/\d+/g);
  if (digitMatches) {
    for (const m of digitMatches) {
      const n = Number(m);
      if (Number.isFinite(n)) found.push(n);
    }
  }
  for (const [regex, val] of BN_WORD_NUMBERS) {
    if (regex.test(text)) {
      found.push(val);
    }
  }
  return Array.from(new Set(found));
}

export function extractFirstNumber(text: string, min = 1, max = 365): number | null {
  const nums = extractNumbers(text).filter((n) => n >= min && n <= max);
  return nums.length > 0 ? nums[0] : null;
}

const WEEKDAY_MAP: Array<{ pattern: RegExp; day: number }> = [
  { pattern: /রবিবার|রবি|sunday/i, day: 0 },
  { pattern: /সোমবার|সোম|monday/i, day: 1 },
  { pattern: /মঙ্গলবার|মঙ্গল|tuesday/i, day: 2 },
  { pattern: /বুধবার|বুধ|wednesday/i, day: 3 },
  { pattern: /বৃহস্পতিবার|বৃহস্পতি|thursday/i, day: 4 },
  { pattern: /শুক্রবার|শুক্র|জুমাবার|জুমা|friday/i, day: 5 },
  { pattern: /শনিবার|শনি|saturday/i, day: 6 },
];

/**
 * Resolve natural Bengali / English date expressions into YYYY-MM-DD in Asia/Dhaka.
 */
export function resolveDhakaDateExpression(text: string, now = new Date()): string | null {
  const raw = (text || "").trim();
  if (!raw) return null;

  const isoMatch = convertBengaliDigits(raw).match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const lower = raw.toLowerCase();
  if (/গত\s*পরশু/.test(lower)) return getDhakaDateStr(-2, now);
  if (/গতকাল|yesterday/.test(lower)) return getDhakaDateStr(-1, now);
  if (/আজকের|আজকে|আজ|today/.test(lower)) return getDhakaDateStr(0, now);
  if (/আগামীকাল|আগামি\s*কাল|কালকে|কাল\b|tomorrow/.test(lower)) return getDhakaDateStr(1, now);
  if (/আগামী\s*পরশু|পরশু/.test(lower)) return getDhakaDateStr(2, now);
  if (/আগামী\s*সপ্তাহ|পরের\s*সপ্তাহ|next\s*week/.test(lower)) return getDhakaDateStr(7, now);

  const daysAfterMatch = convertBengaliDigits(lower).match(/(\d+|এক|দুই|তিন|চার|পাঁচ|ছয়|ছয়|সাত|আট|নয়|নয়|দশ)\s*দিন\s*(পর|পরে)/);
  if (daysAfterMatch) {
    const n = extractFirstNumber(daysAfterMatch[1], 1, 90);
    if (n) return getDhakaDateStr(n, now);
  }

  const daysBeforeMatch = convertBengaliDigits(lower).match(/(\d+|এক|দুই|তিন|চার|পাঁচ|ছয়|ছয়|সাত)\s*দিন\s*আগে/);
  if (daysBeforeMatch) {
    const n = extractFirstNumber(daysBeforeMatch[1], 1, 30);
    if (n) return getDhakaDateStr(-n, now);
  }

  // Named weekday (next occurrence; if today is that day and user says "আগামী", +7, else 0 or upcoming)
  const clock = getDhakaClockParts(now);
  for (const wd of WEEKDAY_MAP) {
    if (wd.pattern.test(lower)) {
      let diff = (wd.day - clock.dayOfWeek + 7) % 7;
      if (diff === 0 && /আগামী|পরের|next/.test(lower)) diff = 7;
      if (diff === 0 && !/আজ/.test(lower)) diff = 7;
      return getDhakaDateStr(diff, now);
    }
  }

  return null;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[b.length];
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return Math.max(0, 1 - levenshtein(a, b) / maxLen);
}

/**
 * Fuzzy + phonetic member matching over accessible contacts (name, area, phone tail).
 */
export function resolveMemberMatches(
  query: string,
  accessibleContacts: Array<{
    id: string;
    name: string;
    area?: string | null;
    phone?: string | null;
    currentStage?: number;
  }>
): MemberResolution {
  const cleanQuery = stripHonorifics(query || "");
  const normQ = normalizeBengali(cleanQuery);
  const phonQ = bengaliPhoneticKey(cleanQuery);
  const digitQ = convertBengaliDigits(cleanQuery).replace(/\D/g, "");

  if (!normQ && !digitQ) {
    return { best: null, candidates: [], isAmbiguous: false };
  }

  const qTokens = normQ.split(" ").filter((t) => t.length >= 2);
  const scored: MemberCandidate[] = [];

  for (const c of accessibleContacts) {
    const cleanName = stripHonorifics(c.name || "");
    const normName = normalizeBengali(cleanName);
    const phonName = bengaliPhoneticKey(cleanName);
    const normArea = normalizeBengali(c.area || "");
    const cleanPhone = (c.phone || "").replace(/\D/g, "");

    let score = 0;
    let reason = "";

    if (normQ && normName === normQ) {
      score = 1.0;
      reason = "সঠিক নাম মিলেছে";
    } else if (digitQ.length >= 4 && cleanPhone.endsWith(digitQ)) {
      score = 0.96;
      reason = "ফোন নম্বর মিলেছে";
    } else if (phonQ.length >= 3 && phonName === phonQ) {
      score = 0.92;
      reason = "উচ্চারণগত নাম মিলেছে";
    } else if (normQ && (normName.includes(normQ) || normQ.includes(normName))) {
      const ratio = Math.min(normQ.length, normName.length) / Math.max(normQ.length, normName.length);
      score = Math.max(0.76, 0.72 + ratio * 0.24);
      reason = "নামের অংশ মিলেছে";
    } else {
      const nameTokens = normName.split(" ").filter((t) => t.length >= 2);
      let bestTokenSim = 0;
      let tokenMatches = 0;
      for (const qt of qTokens) {
        for (const nt of nameTokens) {
          const sim = Math.max(
            similarity(qt, nt),
            similarity(bengaliPhoneticKey(qt), bengaliPhoneticKey(nt)) * 0.96
          );
          if (sim > bestTokenSim) bestTokenSim = sim;
          if (sim >= 0.75) tokenMatches++;
        }
      }
      const fullSim = Math.max(similarity(normQ, normName), similarity(phonQ, phonName) * 0.95);
      score = Math.max(fullSim, tokenMatches > 0 ? Math.min(0.9, 0.65 + bestTokenSim * 0.25) : bestTokenSim * 0.85);

      // Area match boost when name query also mentions area or matches area closely
      if (normArea && normQ.includes(normArea)) {
        score = Math.min(0.98, score + 0.12);
        reason = "নাম ও এলাকা মিলেছে";
      } else if (score >= 0.6) {
        reason = "অনুরূপ নাম";
      }
    }

    if (score >= 0.52) {
      scored.push({
        id: c.id,
        name: c.name,
        area: c.area,
        phone: c.phone,
        currentStage: c.currentStage,
        score: Number(score.toFixed(3)),
        matchReason: reason || "সম্ভাব্য মিল",
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 5);
  if (top.length === 0) {
    return { best: null, candidates: [], isAmbiguous: false };
  }

  const first = top[0];
  const second = top[1];
  const closeTie = Boolean(second && first.score - second.score < 0.08 && second.score >= 0.7);
  const lowConf = first.score < 0.75;

  return {
    best: !closeTie && first.score >= 0.75 ? first : null,
    candidates: top,
    isAmbiguous: closeTie || lowConf,
  };
}

export function resolveStageFromText(text: string): number | null {
  const nums = extractNumbers(text).filter((n) => n >= 1 && n <= 16);
  if (nums.length > 0 && /স্টেজ|ধাপ|stage|level/i.test(text)) {
    return nums[0];
  }
  const norm = normalizeBengali(text);
  for (let i = 0; i < STAGES.length; i++) {
    const stageNorm = normalizeBengali(STAGES[i]);
    const words = stageNorm.split(" ").filter((w) => w.length >= 3);
    if (words.some((w) => norm.includes(w))) {
      return i + 1;
    }
  }
  return nums.length > 0 ? nums[0] : null;
}

export function resolveCategoryFromText(
  text: string,
  categories: Array<{ id: string; name: string; banglaName?: string | null }>
): { id: string; name: string; banglaName?: string | null } | null {
  const norm = normalizeBengali(text);
  if (!norm) return null;
  let best: { cat: { id: string; name: string; banglaName?: string | null }; score: number } | null = null;
  for (const cat of categories) {
    const terms = [cat.name, cat.banglaName || ""].filter(Boolean);
    for (const term of terms) {
      const tNorm = normalizeBengali(term);
      if (!tNorm) continue;
      if (norm.includes(tNorm) || tNorm.includes(norm)) {
        return cat;
      }
      const sim = similarity(norm, tNorm);
      if (sim >= 0.65 && (!best || sim > best.score)) {
        best = { cat, score: sim };
      }
    }
  }
  return best ? best.cat : null;
}
