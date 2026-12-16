import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import { STAGES, UserRole } from "../types";
import { db } from "../db/db";
import { contacts, customCategories, trackerItems } from "../db/schema";
import {
  resolveGeminiApiKey,
  getAiClient,
  discoverModels,
  getModelChain,
  getPrimaryModel,
  buildThinkingConfig,
  markModelUnavailable,
  markModelCooldown,
  isModelNotFoundError,
  getModelDiagnostics,
  type ModelRole,
} from "./models";
import { categorizeAppName } from "./screenTimeHelper";

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} সময়সীমা অতিক্রম করেছে।`)), ms);
    }),
  ]);
}

export interface DbCategory {
  id: string;
  name: string;
  banglaName?: string | null;
  description?: string | null;
  isActive?: boolean;
}

export interface VoiceAnalysisOutput {
  observations: string[];
  suggestedCategories: Array<{
    categoryId: string;
    name: string;
    banglaName?: string | null;
    reason: string;
    confidence: number;
  }>;
  uncertainObservations: Array<{
    statement: string;
    possibleCategoryId?: string | null;
    possibleCategoryName?: string | null;
    question: string;
  }>;
  indicatorUpdates: {
    suggestedStage?: number | null;
    stageReason?: string | null;
    suggestedPriority?: "growing" | "stable" | "needs_attention" | "high_priority" | null;
    fajrTarget?: boolean | null;
    jummahTarget?: boolean | null;
    deeniyatTarget?: boolean | null;
    tafseerTarget?: boolean | null;
  };
  selfVsAdminComparison?: Array<{
    area: string;
    selfReport: string;
    adminObservation: string;
    status: "agree" | "differ" | "unknown";
  }>;
}

export interface GapAndGuidanceOutput {
  gapAnalysis: {
    achieved: string[];
    needsAttention: string[];
    unknownInfo: string[];
    nextSteps: string[];
  };
  dawahGuidance: {
    nextStage: string;
    topicToDiscuss: string;
    adviceOrInvitation: string;
    activityToEncourage: string;
    followUpQuestions: string[];
    practicalNextAction: string;
  };
}

export function normalizeAudioMimeType(mimeType: string): string {
  const base = (mimeType || "audio/webm").split(";")[0].trim().toLowerCase();
  if (!base) return "audio/webm";
  if (base === "video/webm") return "audio/webm";
  if (base === "audio/x-m4a" || base === "audio/m4a" || base === "audio/mp4a-latm") return "audio/mp4";
  if (base === "audio/x-wav" || base === "audio/wave" || base === "audio/vnd.wave") return "audio/wav";
  if (base === "audio/x-aac") return "audio/aac";
  if (base === "audio/mpeg" || base === "audio/mpeg3" || base === "audio/x-mpeg-3") return "audio/mp3";
  if (base === "application/ogg" || base === "audio/opus") return "audio/ogg";
  return base;
}

const ISLAMIC_DAWAH_BASE_VOCAB: string[] = [
  "সালাহ", "সালাত", "নামাজ", "জামাত", "জামাআত", "ফজর", "যোহর", "আসর", "মাগরিব", "ইশা", "এশা",
  "তাহাজ্জুদ", "নফল", "নফল রোজা", "সুন্নত", "বিতর", "জুমুআ", "জুমা", "খুতবা",
  "ইলমি মুহাজারা", "মুহাজারা", "পাঠচক্র", "বয়ান", "তাফসির", "তাফসীর", "দীনিয়াত", "দরস", "তালিম",
  "তিলাওয়াত", "কুরআন", "হাদিস", "হাদীস", "যিকর", "জিকির", "দুআ", "দোয়া", "তাসবিহ", "ইস্তিগফার",
  "দাওয়াহ", "দাওয়াত", "মজলিস", "হালকা", "মাশওয়ারা", "ইতিকাফ", "সীরাত", "মসজিদ", "খিদমত",
  "আসসালামু আলাইকুম", "ওয়ালাইকুমুস সালাম", "আলহামদুলিল্লাহ", "ইনশাআল্লাহ", "জাযাকাল্লাহু খাইরান",
  "সুবহানাল্লাহ", "মাশাআল্লাহ", "আস্তাগফিরুল্লাহ", "কোটবাড়ি", "দায়িত্বশীল", "অ্যাডমিন",
  "ফলো-আপ", "কেয়ার রাডার", "আমল", "হয়ে গেছে", "বাদ দাও", "মনে করাও", "জমা দাও",
];

const VOCAB_TTL_MS = 10 * 60 * 1000;
let _vocabCache: { terms: string[]; fetchedAt: number } | null = null;

export async function getTranscriptionVocabulary(forceRefresh = false): Promise<string[]> {
  const now = Date.now();
  if (!forceRefresh && _vocabCache && now - _vocabCache.fetchedAt < VOCAB_TTL_MS) {
    return _vocabCache.terms;
  }

  const unique = new Set<string>(ISLAMIC_DAWAH_BASE_VOCAB);
  for (const s of STAGES) {
    const clean = s.trim();
    if (clean) unique.add(clean);
  }

  try {
    const [contactRows, catRows, itemRows] = await Promise.all([
      db.select({ name: contacts.name, area: contacts.area }).from(contacts).limit(500),
      db.select({ name: customCategories.name, banglaName: customCategories.banglaName }).from(customCategories).limit(200),
      db.select({ banglaLabel: trackerItems.banglaLabel }).from(trackerItems).limit(100),
    ]);

    for (const c of contactRows) {
      if (c.name && c.name.trim()) unique.add(c.name.trim());
      if (c.area && c.area.trim()) unique.add(c.area.trim());
    }
    for (const cat of catRows) {
      if (cat.banglaName && cat.banglaName.trim()) unique.add(cat.banglaName.trim());
      if (cat.name && cat.name.trim()) unique.add(cat.name.trim());
    }
    for (const it of itemRows) {
      if (it.banglaLabel && it.banglaLabel.trim()) unique.add(it.banglaLabel.trim());
    }
  } catch (err: any) {
    console.warn("[AI Vocabulary Cache Warning]", err?.message || err);
  }

  const terms = Array.from(unique).slice(0, 1000);
  _vocabCache = { terms, fetchedAt: now };
  return terms;
}

export interface AudioChunkInput {
  base64: string;
  mimeType: string;
}

export interface TranscriptionResult {
  transcription: string;
  modelUsed: string;
  latencyMs: number;
  chunksProcessed: number;
}

/**
 * Transcribe one or more <=60s Bengali voice chunks using dynamically discovered Gemini models
 * within a strict <=20s total timeout budget.
 */
export async function transcribeAudioChunks(
  chunks: AudioChunkInput[],
  options?: { language?: string; extraVocabulary?: string[]; totalBudgetMs?: number; allowEmptySpeech?: boolean }
): Promise<TranscriptionResult> {
  const startedAt = Date.now();
  const validChunks = chunks
    .map((c) => ({
      cleanBase64: (c.base64 || "").replace(/^data:[^;]+;base64,/, "").trim(),
      mimeType: normalizeAudioMimeType(c.mimeType),
    }))
    .filter((c) => c.cleanBase64.length >= 120);

  if (validChunks.length === 0) {
    throw new Error("রেকর্ড করা অডিওটি খুব ছোট বা খালি। অনুগ্রহ করে অন্তত ১-২ সেকেন্ড বলুন।");
  }

  if (!resolveGeminiApiKey()) {
    throw new Error(
      "ভয়েস থেকে টেক্সট রূপান্তরের জন্য সার্ভারে GEMINI_API_KEY কনফিগার করা নেই।"
    );
  }

  await discoverModels().catch(() => {});

  const vocabTerms = await getTranscriptionVocabulary();
  const combinedVocab = Array.from(
    new Set([...(options?.extraVocabulary || []), ...vocabTerms])
  ).slice(0, 1000);

  const lang = options?.language || "bn-BD";
  const promptText = [
    `Transcribe ONLY the exact spoken words from this audio in natural Bengali script (locale: ${lang}).`,
    "Preserve English, Arabic, or Islamic terms as actually spoken.",
    `Common spelling reference (ONLY use if actually spoken in the audio, NEVER invent): ${combinedVocab.slice(0, 60).join(", ")}.`,
    "CRITICAL: If the audio contains only silence, background noise, breathing, or unintelligible sound, output an empty string.",
    "Return ONLY the raw spoken transcript without quotes, prefixes, or commentary.",
  ].join("\n");

  const TOTAL_BUDGET_MS = Math.min(20000, Math.max(6000, options?.totalBudgetMs ?? 19000));
  const chain = getModelChain("transcribe");
  const modelChain = chain.length > 0 ? chain : ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];

  let usedModel = modelChain[0];

  const transcribeSingleChunk = async (chunk: { cleanBase64: string; mimeType: string }): Promise<string> => {
    const audioPart = {
      inlineData: {
        mimeType: chunk.mimeType,
        data: chunk.cleanBase64,
      },
    };

    let lastErr: any = null;
    for (let idx = 0; idx < modelChain.length; idx++) {
      const model = modelChain[idx];
      const elapsed = Date.now() - startedAt;
      const remaining = TOTAL_BUDGET_MS - elapsed;
      if (remaining < 1500) break;

      const modelsLeft = modelChain.length - idx;
      const attemptTimeout = Math.min(remaining - 200, Math.max(4500, Math.floor(remaining / Math.max(1, Math.min(modelsLeft, 2))) + 1500));

      try {
        const client = model.includes("transcribe") ? getAiClient("v1beta") : getAiClient();
        const thinkingCfg = buildThinkingConfig(model, model.includes("lite") ? "minimal" : "low");
        const response = await withTimeout(
          client.models.generateContent({
            model,
            contents: { parts: [audioPart, { text: promptText }] },
            ...(thinkingCfg ? { config: thinkingCfg } : {}),
          }),
          attemptTimeout,
          "ভয়েস ট্রান্সক্রিপশন"
        );
        usedModel = model;
        const rawText = (response.text ?? "").trim();
        const isNoiseOrEmpty =
          !rawText ||
          /^(?:<noise>|\[noise\]|<silence>|\[silence\]|\[inaudible\]|""|''|none|n\/a)$/i.test(rawText) ||
          /^[\s0-9০-৯.,!?।-]+$/.test(rawText);
        const text = isNoiseOrEmpty ? "" : rawText;
        return options?.allowEmptySpeech ? text || rawText : text;
      } catch (err: any) {
        lastErr = err;
        if (isModelNotFoundError(err)) {
          markModelUnavailable(model, "404/NOT_FOUND on transcribe");
        } else {
          console.warn(`[AI Transcribe Failed: ${model}]`, err?.message || err);
        }
        if (/API_KEY_INVALID|PERMISSION_DENIED|403|API key not valid/i.test(String(err?.message || ""))) {
          throw err;
        }
      }
    }

    if (lastErr) throw lastErr;
    return "";
  };

  let chunkTranscripts: string[] = [];
  let lastChunkErr: any = null;
  try {
    if (validChunks.length === 1) {
      chunkTranscripts = [await transcribeSingleChunk(validChunks[0])];
    } else {
      // Transcribe chunks in pairs to respect concurrency & <=20s total budget
      for (let i = 0; i < validChunks.length; i += 2) {
        if (Date.now() - startedAt > TOTAL_BUDGET_MS - 1500) break;
        const slice = validChunks.slice(i, i + 2);
        const results = await Promise.all(slice.map((ch) => transcribeSingleChunk(ch)));
        chunkTranscripts.push(...results);
      }
    }
  } catch (err: any) {
    lastChunkErr = err;
  }

  const transcription = chunkTranscripts
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  if (!transcription && !options?.allowEmptySpeech) {
    const errMsg = String(lastChunkErr?.message || "");
    if (/API_KEY_INVALID|PERMISSION_DENIED|403|API key not valid/i.test(errMsg)) {
      throw new Error(
        "Gemini API Key অনুমোদিত নয় বা সঠিক নয়। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে API Key যাচাই করুন।"
      );
    }
    if (/RESOURCE_EXHAUSTED|429|quota/i.test(errMsg)) {
      throw new Error(
        "এই মুহূর্তে AI ট্রান্সক্রিপশন কোটা সীমা পূর্ণ হয়েছে। কিছুক্ষণ পর চেষ্টা করুন অথবা নিচে সরাসরি বাংলা লিখুন।"
      );
    }
    if (/সময়সীমা|timeout/i.test(errMsg)) {
      throw new Error(
        "ভয়েস ট্রান্সক্রিপশনের নির্ধারিত সময়সীমা (২০ সেকেন্ড) শেষ হয়েছে। ছোট করে বলুন অথবা নিচে লিখুন।"
      );
    }
    throw new Error(
      "ভয়েস থেকে স্পষ্ট বাংলা লেখা শনাক্ত করা যায়নি। অনুগ্রহ করে মাইক্রোফোনের কাছে পরিষ্কারভাবে বলুন অথবা নিচে সরাসরি বাংলা লিখুন।"
    );
  }

  if (lastChunkErr && !transcription && options?.allowEmptySpeech) {
    throw lastChunkErr;
  }

  return {
    transcription,
    modelUsed: usedModel,
    latencyMs: Date.now() - startedAt,
    chunksProcessed: validChunks.length,
  };
}

export async function transcribeBengaliAudio(base64Audio: string, mimeType: string): Promise<string> {
  const res = await transcribeAudioChunks([{ base64: base64Audio, mimeType }]);
  return res.transcription;
}

function buildTwoSecondTestWavBase64(): string {
  const sampleRate = 16000;
  const durationSec = 2;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  // Subtle multi-harmonic speech-range waveform (220Hz + 440Hz, soft fade envelope)
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = t > 0.2 && t < 1.6 ? 0.3 : 0.02;
    const sample = Math.sin(2 * Math.PI * 220 * t) * 0.6 + Math.sin(2 * Math.PI * 440 * t) * 0.3;
    buf.writeInt16LE(Math.round(sample * env * 16000), 44 + i * 2);
  }
  return buf.toString("base64");
}

export async function runAiHealthCheck(): Promise<{
  ok: boolean;
  checkedAt: string;
  diagnostics: ReturnType<typeof getModelDiagnostics>;
  models: Array<{
    model: string;
    roles: ModelRole[];
    existsInList: boolean;
    ok: boolean;
    latencyMs: number;
    error: string | null;
  }>;
  audioTest: {
    ok: boolean;
    modelUsed: string | null;
    latencyMs: number;
    transcript: string;
    error: string | null;
  };
  vocabularyCount: number;
}> {
  await discoverModels(true).catch(() => {});
  const diagnostics = getModelDiagnostics();
  const vocab = await getTranscriptionVocabulary(true);

  const rolesByModel = new Map<string, ModelRole[]>();
  (["transcribe", "smart", "fast"] as ModelRole[]).forEach((role) => {
    for (const m of diagnostics.chains[role]) {
      const existing = rolesByModel.get(m) || [];
      if (!existing.includes(role)) existing.push(role);
      rolesByModel.set(m, existing);
    }
  });

  const discoveredSet = new Set(diagnostics.discoveredModelIds);
  const modelEntries = Array.from(rolesByModel.entries()).slice(0, 6);

  const modelResults = await Promise.all(
    modelEntries.map(async ([model, roles]) => {
      const t0 = Date.now();
      try {
        const client = getAiClient();
        const cfg = buildThinkingConfig(model, "low");
        const r = await withTimeout(
          client.models.generateContent({
            model,
            contents: "Reply with the single word OK.",
            ...(cfg ? { config: cfg } : {}),
          }),
          8000,
          `Health probe (${model})`
        );
        const reply = (r.text ?? "").trim();
        return {
          model,
          roles,
          existsInList: discoveredSet.size === 0 ? true : discoveredSet.has(model),
          ok: Boolean(reply || r),
          latencyMs: Date.now() - t0,
          error: null,
        };
      } catch (err: any) {
        if (isModelNotFoundError(err)) {
          markModelUnavailable(model, "health check 404");
        }
        return {
          model,
          roles,
          existsInList: discoveredSet.size === 0 ? false : discoveredSet.has(model),
          ok: false,
          latencyMs: Date.now() - t0,
          error: String(err?.message || err),
        };
      }
    })
  );

  // Real 2-second test audio probe through transcription pipeline
  const audioT0 = Date.now();
  let audioTest: {
    ok: boolean;
    modelUsed: string | null;
    latencyMs: number;
    transcript: string;
    error: string | null;
  };
  try {
    const wavBase64 = buildTwoSecondTestWavBase64();
    const res = await transcribeAudioChunks(
      [{ base64: wavBase64, mimeType: "audio/wav" }],
      { allowEmptySpeech: true, totalBudgetMs: 14000 }
    );
    audioTest = {
      ok: true,
      modelUsed: res.modelUsed,
      latencyMs: res.latencyMs,
      transcript: res.transcription,
      error: null,
    };
  } catch (err: any) {
    audioTest = {
      ok: false,
      modelUsed: null,
      latencyMs: Date.now() - audioT0,
      transcript: "",
      error: String(err?.message || err),
    };
  }

  return {
    ok: diagnostics.apiKeyConfigured && modelResults.some((m) => m.ok) && audioTest.ok,
    checkedAt: new Date().toISOString(),
    diagnostics: getModelDiagnostics(),
    models: modelResults,
    audioTest,
    vocabularyCount: vocab.length,
  };
}

/**
 * Analyze Bengali voice transcription against real database categories and indicators.
 * Strictly validates returned category IDs against actual database records.
 */
export async function analyzeVoiceNoteForMember(params: {
  contact: any;
  categories: DbCategory[];
  existingObservations: any[];
  transcription: string;
  consentedSelfReportSummary?: string | null;
}): Promise<VoiceAnalysisOutput> {
  const { contact, categories, existingObservations, transcription, consentedSelfReportSummary } = params;

  const activeCategories = categories.filter((c) => c.isActive !== false);
  const categoryById = new Map(activeCategories.map((c) => [c.id, c]));

  if (!resolveGeminiApiKey()) {
    return buildDeterministicVoiceFallback({
      transcription,
      activeCategories,
      consentedSelfReportSummary,
    });
  }

  const currentTags: string[] = Array.isArray(contact.categoryTags) ? contact.categoryTags : [];
  const stageList = STAGES.map((label, idx) => `${idx + 1}. ${label}`).join("\n");

  const systemInstruction = `You are a careful, respectful Dawah Coordinator assistant for Kotbari Dawah Movement.
Your job is to analyze an administrator's Bengali voice note about a member and match it strictly against the REAL database categories and growth stages provided.

CRITICAL RULES:
1. NEVER invent or duplicate category IDs. You MUST ONLY use the exact UUID "id" values from the provided REAL_CATEGORIES list.
2. NEVER assume a category's list position is its ID. Always reference the UUID string.
3. If a statement in the voice note is ambiguous, occasional ("মাঝে মাঝে", "কখনো কখনো", "চেষ্টা করছে"), or uncertain, DO NOT add it to suggestedCategories. Put it in "uncertainObservations" so the administrator can confirm manually.
4. Keep observations concise, factual, and in natural Bengali.
5. Never judge the member's faith, sincerity, or spiritual worth. Only record observable attendance, communication, and participation.`;

  const prompt = `Member Context:
- Name: ${contact.name}
- Current Stage: ${contact.currentStage} (${STAGES[(contact.currentStage || 1) - 1] || "Unknown"})
- Current Priority: ${contact.priorityLevel}
- Current Assigned Category Tags: ${JSON.stringify(currentTags)}
- Existing Targets: fajrTarget=${!!contact.fajrTarget}, jummahTarget=${!!contact.jummahTarget}, deeniyatTarget=${!!contact.deeniyatTarget}, tafseerTarget=${!!contact.tafseerTarget}
- Recent Observations Count: ${existingObservations.length}

REAL_CATEGORIES (Use ONLY these exact UUIDs for categoryId):
${JSON.stringify(
  activeCategories.map((c) => ({
    id: c.id,
    name: c.name,
    banglaName: c.banglaName || c.name,
    description: c.description || "",
  })),
  null,
  2
)}

16 Growth Stages:
${stageList}

Administrator's Bengali Voice Note Transcription:
"""
${transcription}
"""
${consentedSelfReportSummary ? `
Member's Consented Recent Self Report Summary (shared by member consent — compare neutrally without verdict or judgment):
"""
${consentedSelfReportSummary}
"""` : ''}

Analyze the voice note carefully and return structured JSON matching the schema.`;

  let response: any;
  try {
    await discoverModels().catch(() => {});
    const ai = getAiClient();
    const smartModel = getPrimaryModel("smart");
    const thinkingCfg = buildThinkingConfig(smartModel, "high");
    response = await withTimeout(
      ai.models.generateContent({
        model: smartModel,
        contents: prompt,
        config: {
          systemInstruction,
          ...(thinkingCfg || {}),
          responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          observations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Factual Bengali summary bullets of what the admin observed in the voice note.",
          },
          suggestedCategories: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                categoryId: {
                  type: Type.STRING,
                  description: "Exact UUID from REAL_CATEGORIES.",
                },
                reason: {
                  type: Type.STRING,
                  description: "Short Bengali explanation of why this category clearly matches.",
                },
                confidence: {
                  type: Type.NUMBER,
                  description: "Confidence from 0.0 to 1.0 (only >= 0.75 should be suggested here).",
                },
              },
              required: ["categoryId", "reason", "confidence"],
            },
          },
          uncertainObservations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                statement: {
                  type: Type.STRING,
                  description: "The ambiguous/occasional statement from the transcription.",
                },
                possibleCategoryId: {
                  type: Type.STRING,
                  description: "Optional exact UUID from REAL_CATEGORIES if partially relevant, or empty string.",
                },
                question: {
                  type: Type.STRING,
                  description: "Confirmation question in Bengali for the admin.",
                },
              },
              required: ["statement", "question"],
            },
          },
          suggestedStage: {
            type: Type.INTEGER,
            description: "Suggested stage number 1-16 only if clearly indicated, else 0.",
          },
          stageReason: {
            type: Type.STRING,
            description: "Reason in Bengali for suggested stage change, or empty string.",
          },
          suggestedPriority: {
            type: Type.STRING,
            description: "One of: growing, stable, needs_attention, high_priority, or empty string if unchanged.",
          },
          fajrTarget: { type: Type.BOOLEAN, description: "True if voice note indicates regular Fajr connection, else false." },
          jummahTarget: { type: Type.BOOLEAN, description: "True if voice note indicates regular/early Jumu'ah, else false." },
          deeniyatTarget: { type: Type.BOOLEAN, description: "True if voice note indicates Diniyat / Quran class, else false." },
          tafseerTarget: { type: Type.BOOLEAN, description: "True if voice note indicates Tafsir / Study circle / Ilmi Muhajara, else false." },
          selfVsAdminComparison: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                area: { type: Type.STRING, description: "Short Bengali label of the habit/area compared." },
                selfReport: { type: Type.STRING, description: "What member's consented self-report indicates, in Bengali." },
                adminObservation: { type: Type.STRING, description: "What admin voice note observes, in Bengali." },
                status: { type: Type.STRING, description: "One of: agree, differ, unknown." },
              },
              required: ["area", "selfReport", "adminObservation", "status"],
            },
          },
        },
        required: ["observations", "suggestedCategories", "uncertainObservations"],
      },
    },
      }),
      22000,
      "ভয়েস AI বিশ্লেষণ"
    );
  } catch (err: any) {
    console.warn("[AI Voice Analyze Fallback] Gemini unavailable, using deterministic Bengali matcher:", err?.message || err);
    return buildDeterministicVoiceFallback({
      transcription,
      activeCategories,
      consentedSelfReportSummary,
    });
  }

  const raw = JSON.parse((response.text ?? "{}").trim());

  // Strictly validate category IDs against real database records
  const seenCategoryIds = new Set<string>();
  const validatedSuggestions: VoiceAnalysisOutput["suggestedCategories"] = [];

  for (const item of Array.isArray(raw.suggestedCategories) ? raw.suggestedCategories : []) {
    const cat = categoryById.get(String(item.categoryId || "").trim());
    if (cat && !seenCategoryIds.has(cat.id)) {
      seenCategoryIds.add(cat.id);
      validatedSuggestions.push({
        categoryId: cat.id,
        name: cat.name,
        banglaName: cat.banglaName,
        reason: String(item.reason || ""),
        confidence: typeof item.confidence === "number" ? item.confidence : 0.85,
      });
    }
  }

  const validatedUncertain: VoiceAnalysisOutput["uncertainObservations"] = [];
  for (const item of Array.isArray(raw.uncertainObservations) ? raw.uncertainObservations : []) {
    const possId = String(item.possibleCategoryId || "").trim();
    const cat = possId ? categoryById.get(possId) : undefined;
    validatedUncertain.push({
      statement: String(item.statement || ""),
      possibleCategoryId: cat ? cat.id : null,
      possibleCategoryName: cat ? (cat.banglaName || cat.name) : null,
      question: String(item.question || "এই বিষয়টি কি ক্যাটাগরি হিসেবে যুক্ত করতে চান?"),
    });
  }

  const validPriorities = new Set(["growing", "stable", "needs_attention", "high_priority"]);
  const suggestedStageNum =
    typeof raw.suggestedStage === "number" && raw.suggestedStage >= 1 && raw.suggestedStage <= 16
      ? raw.suggestedStage
      : null;

  const validStatuses = new Set(["agree", "differ", "unknown"]);
  const comparison = consentedSelfReportSummary && Array.isArray(raw.selfVsAdminComparison)
    ? raw.selfVsAdminComparison.slice(0, 6).map((c: any) => ({
        area: String(c.area || ""),
        selfReport: String(c.selfReport || "জানা যায়নি"),
        adminObservation: String(c.adminObservation || "পর্যবেক্ষণ নেই"),
        status: (validStatuses.has(c.status) ? c.status : "unknown") as "agree" | "differ" | "unknown",
      }))
    : undefined;

  return {
    observations: Array.isArray(raw.observations) ? raw.observations.map(String) : [],
    suggestedCategories: validatedSuggestions,
    uncertainObservations: validatedUncertain,
    indicatorUpdates: {
      suggestedStage: suggestedStageNum,
      stageReason: raw.stageReason ? String(raw.stageReason) : null,
      suggestedPriority: validPriorities.has(raw.suggestedPriority) ? raw.suggestedPriority : null,
      fajrTarget: typeof raw.fajrTarget === "boolean" && raw.fajrTarget ? true : null,
      jummahTarget: typeof raw.jummahTarget === "boolean" && raw.jummahTarget ? true : null,
      deeniyatTarget: typeof raw.deeniyatTarget === "boolean" && raw.deeniyatTarget ? true : null,
      tafseerTarget: typeof raw.tafseerTarget === "boolean" && raw.tafseerTarget ? true : null,
    },
    ...(comparison ? { selfVsAdminComparison: comparison } : {}),
  };
}

function buildDeterministicVoiceFallback(params: {
  transcription: string;
  activeCategories: DbCategory[];
  consentedSelfReportSummary?: string | null;
}): VoiceAnalysisOutput {
  const text = params.transcription.trim();
  const lower = text.toLowerCase();
  const isUncertainTone = /মাঝে মাঝে|কখনো|চেষ্টা|হয়তো|মনে হয়/.test(lower);

  const observations = text
    .split(/[।.\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4)
    .slice(0, 5);
  if (observations.length === 0 && text) observations.push(text);

  const suggestedCategories: VoiceAnalysisOutput["suggestedCategories"] = [];
  const uncertainObservations: VoiceAnalysisOutput["uncertainObservations"] = [];

  for (const cat of params.activeCategories) {
    const terms = [cat.name, cat.banglaName || ""]
      .join(" ")
      .toLowerCase()
      .split(/[\s,/()-]+/)
      .filter((w) => w.length >= 3);
    const matched = terms.some((w) => lower.includes(w));
    if (matched) {
      if (isUncertainTone) {
        uncertainObservations.push({
          statement: observations[0] || text,
          possibleCategoryId: cat.id,
          possibleCategoryName: cat.banglaName || cat.name,
          question: `কথাটিতে "${cat.banglaName || cat.name}" উল্লেখ আছে — এটি কি নিশ্চিত ক্যাটাগরি হিসেবে যুক্ত করবেন?`,
        });
      } else {
        suggestedCategories.push({
          categoryId: cat.id,
          name: cat.name,
          banglaName: cat.banglaName,
          reason: `নোটের বক্তব্যে "${cat.banglaName || cat.name}" বিষয়ের মিল পাওয়া গেছে।`,
          confidence: 0.78,
        });
      }
    }
  }

  const fajrTarget = /ফজর|fajr/.test(lower) ? true : null;
  const jummahTarget = /জুমা|জুমুআ|jumuah|jummah/.test(lower) ? true : null;
  const deeniyatTarget = /দীনিয়াত|কুরআন|quran|deeniyat/.test(lower) ? true : null;
  const tafseerTarget = /তাফসির|তাফসীর|মুহাজারা|পাঠচক্র|tafseer/.test(lower) ? true : null;

  return {
    observations,
    suggestedCategories: suggestedCategories.slice(0, 6),
    uncertainObservations: uncertainObservations.slice(0, 4),
    indicatorUpdates: {
      suggestedStage: null,
      stageReason: null,
      suggestedPriority: null,
      fajrTarget,
      jummahTarget,
      deeniyatTarget,
      tafseerTarget,
    },
    ...(params.consentedSelfReportSummary
      ? {
          selfVsAdminComparison: [
            {
              area: "সামগ্রিক নিয়মিততা",
              selfReport: params.consentedSelfReportSummary,
              adminObservation: observations[0] || text,
              status: "unknown" as const,
            },
          ],
        }
      : {}),
  };
}

/**
 * Generate AI Gap Analysis & Personalized Dawah Guidance based on observed records.
 * Never interprets missing data as proof of inactivity; never judges faith or sincerity.
 */
export async function generateGapAnalysisAndGuidance(params: {
  contact: any;
  categories: DbCategory[];
  observations: any[];
  salahRecords: any[];
  followUps: any[];
  activityRecords: any[];
}): Promise<GapAndGuidanceOutput> {
  const { contact, categories, observations, salahRecords, followUps, activityRecords } = params;

  const buildFallback = (): GapAndGuidanceOutput => {
    const nextStage = STAGES[Math.min(15, contact.currentStage || 1)] || STAGES[15];
    return {
      gapAnalysis: {
        achieved: observations.slice(0, 3).map((o: any) => o.observation),
        needsAttention: followUps.length === 0 ? ["এখনো প্রথম ফলো-আপ রেকর্ড যুক্ত হয়নি।"] : [],
        unknownInfo: [!contact.phone ? "ফোন নম্বর রেকর্ড করা হয়নি" : "", !contact.area ? "এলাকা উল্লেখ নেই" : ""].filter(Boolean),
        nextSteps: [`${contact.name}-এর সাথে সৌজন্যমূলক খোঁজখবর নিন ও পরবর্তী প্রোগ্রামে আমন্ত্রণ জানান।`],
      },
      dawahGuidance: {
        nextStage,
        topicToDiscuss: "নামাজের গুরুত্ব ও দ্বীনি পরিবেশে যুক্ত থাকার উপকারিতা",
        adviceOrInvitation: `${contact.name}-কে আন্তরিকভাবে মসজিদ ও সপ্তাহের ইলমি আলোচনায় আসার দাওয়াত দিন।`,
        activityToEncourage: "ফজর ও মাগরিবে জামাতে উপস্থিত থাকার চেষ্টা",
        followUpQuestions: ["বাসা ও কাজের ব্যস্ততা কেমন যাচ্ছে?", "কোন সময় আমাদের বসা সহজ হবে?"],
        practicalNextAction: "আগামী ২-৩ দিনের মধ্যে ছোট একটি কল বা সরাসরি সাক্ষাৎ",
      },
    };
  };

  if (!resolveGeminiApiKey()) {
    return buildFallback();
  }

  const systemInstruction = `You are a wise, gentle, and respectful Dawah mentor for Kotbari Dawah Movement.
Analyze the member's recorded information and generate:
1. Gap Analysis (what is observed/achieved, areas needing gentle attention, information still unknown, and suggested next steps).
2. Personalized Dawah Guidance (appropriate next stage, discussion topic, respectful advice/invitation, activity to encourage, follow-up questions, practical next action).

STRICT ETHICAL & DATA RULES:
- Respond in clear, warm, respectful Bengali.
- NEVER judge a member's faith (iman), sincerity (ikhlas), or spiritual worth.
- NEVER interpret missing or unrecorded information as proof that the member does not perform an activity. Frame missing data neutrally as "তথ্য এখনো জানা যায়নি / রেকর্ড করা হয়নি" (Information not yet known/recorded).
- Recommendations must be gradual, encouraging, practical, and free of pressure.`;

  const prompt = `Member Profile:
- Name: ${contact.name}
- Area: ${contact.area || "অনির্ধারিত (Not recorded)"}
- Phone: ${contact.phone ? "Recorded" : "Not recorded"}
- Current Stage: ${contact.currentStage}/16 (${STAGES[(contact.currentStage || 1) - 1] || "Unknown"})
- Growth Score: ${contact.growthScore}%
- Priority Level: ${contact.priorityLevel}
- Assigned Categories: ${JSON.stringify(contact.categoryTags || [])}
- Targets: Fajr=${!!contact.fajrTarget}, Jumu'ah=${!!contact.jummahTarget}, Diniyat=${!!contact.deeniyatTarget}, Tafseer=${!!contact.tafseerTarget}

Available System Categories:
${categories.map((c) => `- ${c.banglaName || c.name} (${c.name})`).join("\n")}

Recent Observations (${observations.length}):
${observations.slice(0, 12).map((o) => `- [${o.date}] (${o.category}): ${o.observation}`).join("\n") || "কোনো পর্যবেক্ষণ এখনো রেকর্ড করা হয়নি"}

Recent Salah Records Count: ${salahRecords.length}
Recent Follow-ups (${followUps.length}):
${followUps.slice(0, 8).map((f) => `- [${f.date}] Topic: ${f.topic || "-"}, Response: ${f.response || "-"}, Next: ${f.nextAction || "-"}`).join("\n") || "কোনো ফলো-আপ রেকর্ড নেই"}

Recent Activity Records Count: ${activityRecords.length}

Generate structured Gap Analysis and Personalized Dawah Guidance in Bengali.`;

  let response: any;
  try {
    await discoverModels().catch(() => {});
    const ai = getAiClient();
    const smartModel = getPrimaryModel("smart");
    const thinkingCfg = buildThinkingConfig(smartModel, "medium");
    response = await withTimeout(
      ai.models.generateContent({
        model: smartModel,
        contents: prompt,
        config: {
          systemInstruction,
          ...(thinkingCfg || {}),
          responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          gapAnalysis: {
            type: Type.OBJECT,
            properties: {
              achieved: { type: Type.ARRAY, items: { type: Type.STRING } },
              needsAttention: { type: Type.ARRAY, items: { type: Type.STRING } },
              unknownInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
              nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["achieved", "needsAttention", "unknownInfo", "nextSteps"],
          },
          dawahGuidance: {
            type: Type.OBJECT,
            properties: {
              nextStage: { type: Type.STRING },
              topicToDiscuss: { type: Type.STRING },
              adviceOrInvitation: { type: Type.STRING },
              activityToEncourage: { type: Type.STRING },
              followUpQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
              practicalNextAction: { type: Type.STRING },
            },
            required: [
              "nextStage",
              "topicToDiscuss",
              "adviceOrInvitation",
              "activityToEncourage",
              "followUpQuestions",
              "practicalNextAction",
            ],
          },
        },
        required: ["gapAnalysis", "dawahGuidance"],
      },
    },
      }),
      20000,
      "গ্যাপ অ্যানালাইসিস"
    );
  } catch (err: any) {
    console.warn("[AI Gap Guidance Fallback] Gemini unavailable, using deterministic guidance:", err?.message || err);
    return buildFallback();
  }

  const parsed = JSON.parse((response.text ?? "{}").trim());
  return {
    gapAnalysis: {
      achieved: Array.isArray(parsed.gapAnalysis?.achieved) ? parsed.gapAnalysis.achieved : [],
      needsAttention: Array.isArray(parsed.gapAnalysis?.needsAttention) ? parsed.gapAnalysis.needsAttention : [],
      unknownInfo: Array.isArray(parsed.gapAnalysis?.unknownInfo) ? parsed.gapAnalysis.unknownInfo : [],
      nextSteps: Array.isArray(parsed.gapAnalysis?.nextSteps) ? parsed.gapAnalysis.nextSteps : [],
    },
    dawahGuidance: {
      nextStage: String(parsed.dawahGuidance?.nextStage || STAGES[Math.min(15, (contact.currentStage || 1))] || ""),
      topicToDiscuss: String(parsed.dawahGuidance?.topicToDiscuss || ""),
      adviceOrInvitation: String(parsed.dawahGuidance?.adviceOrInvitation || ""),
      activityToEncourage: String(parsed.dawahGuidance?.activityToEncourage || ""),
      followUpQuestions: Array.isArray(parsed.dawahGuidance?.followUpQuestions) ? parsed.dawahGuidance.followUpQuestions : [],
      practicalNextAction: String(parsed.dawahGuidance?.practicalNextAction || ""),
    },
  };
}

/**
 * Multi-turn Gemini Dawah Chatbot using ai.chats.create
 */
export async function chatWithDawahAssistant(params: {
  history: Array<{ role: "user" | "model"; text: string }>;
  message: string;
  userRole: UserRole;
  userName: string;
  modelMode?: "standard" | "fast";
  contextSummary?: string;
}): Promise<string> {
  if (!resolveGeminiApiKey()) {
    throw new Error("AI সহায়ক ব্যবহারের জন্য সার্ভারে GEMINI_API_KEY কনফিগার করা নেই।");
  }

  await discoverModels().catch(() => {});
  const ai = getAiClient();
  const role: ModelRole = params.modelMode === "fast" ? "fast" : "smart";
  const chain = getModelChain(role);
  const candidates = (chain.length > 0 ? chain : ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]).slice(0, 4);

  const systemInstruction =
    params.userRole === "admin" || params.userRole === "responsible"
      ? `আপনি কোটবাড়ি দাওয়াহ মুভমেন্ট (Kotbari Dawah Movement)-এর একজন প্রজ্ঞাবান, ভদ্র ও সহানুভূতিশীল দাওয়াহ সহায়ক (AI Dawah Assistant)।
বর্তমান ব্যবহারকারী একজন ${params.userRole === "admin" ? "অ্যাডমিন" : "দায়িত্বশীল"} (${params.userName})।
আপনার দায়িত্ব:
- দাওয়াহ সদস্যদের (ভাইদের) সাথে সুন্দর ও হিকমাহপূর্ণ যোগাযোগ, ফলো-আপ পরিকল্পনা, মিটিং/বয়ান/মুহাজারায় আমন্ত্রণ, এবং ১৬টি গ্রোথ স্টেজ অনুযায়ী ধাপে ধাপে অগ্রগতির পরামর্শ দেওয়া।
- কখনো কোনো ব্যক্তির ঈমান, ইখলাস বা আন্তরিকতা বিচার করবেন না। তথ্য না জানা থাকলে সেটিকে অনুমান করবেন না।
- বাংলায় (বা ব্যবহারকারী যে ভাষায় প্রশ্ন করেন) সংক্ষিপ্ত, কার্যকর ও সম্মানজনক উত্তর দিন।
${params.contextSummary ? `\nপ্রসঙ্গিক সারসংক্ষেপ:\n${params.contextSummary}` : ""}`
      : `আপনি কোটবাড়ি দাওয়াহ মুভমেন্ট (Kotbari Dawah Movement)-এর একজন বিনয়ী ও অনুপ্রেরণাদায়ক ব্যক্তিগত আমল ও দাওয়াহ সহায়ক।
বর্তমান ব্যবহারকারী একজন সদস্য (${params.userName})।
আপনার দায়িত্ব:
- সদস্য ভাইকে ৫ ওয়াক্ত সালাহ, ফজর, কুরআন তিলাওয়াত, দ্বীনি ইলম, ও দাওয়াহ কার্যক্রমে ধীরে ধীরে এগিয়ে যেতে উৎসাহিত করা।
- সর্বদা নম্র, সম্মানজনক ও ইতিবাচক ভাষায় কথা বলা; কখনো কঠোর সমালোচনা বা বিচারমূলক কথা না বলা।
- ব্যবহারকারী যে নির্দিষ্ট প্রশ্ন করেছেন, সরাসরি সেই প্রশ্নের প্রাসঙ্গিক ও স্পষ্ট বাংলা উত্তর দিন।`;

  const formattedHistory = params.history
    .filter((h) => h.text && h.text.trim())
    .slice(-16)
    .map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    }));

  const runChat = async (selectedModel: string) => {
    const thinkingCfg = buildThinkingConfig(selectedModel, params.modelMode === "fast" ? "minimal" : "low");
    const chat = ai.chats.create({
      model: selectedModel,
      history: formattedHistory,
      config: {
        systemInstruction,
        ...(thinkingCfg || {}),
      },
    });
    const response = await withTimeout(
      chat.sendMessage({ message: params.message }),
      14000,
      "দাওয়াহ সহায়ক"
    );
    return (response.text ?? "দুঃখিত, এই মুহূর্তে উত্তর তৈরি করা সম্ভব হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।").trim();
  };

  let lastErr: any = null;
  for (const selectedModel of candidates) {
    try {
      return await runChat(selectedModel);
    } catch (err: any) {
      lastErr = err;
      if (isModelNotFoundError(err)) {
        markModelUnavailable(selectedModel, "chat 404");
      } else {
        markModelCooldown(selectedModel, err?.message);
      }
      if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(String(err?.message || ""))) {
        throw err;
      }
    }
  }
  throw lastErr || new Error("AI সহায়ক উত্তর দিতে ব্যর্থ হয়েছে।");
}

const careRefinementSchema = z.object({
  title: z.string().min(4).max(120),
  reason: z.string().min(4).max(260),
  suggestedAction: z.string().min(6).max(320),
  nextStepSummary: z.string().min(4).max(200),
});

export async function refineCareRadarWording(params: {
  memberName: string;
  currentStage: number;
  signals: string[];
  defaultTitle: string;
  defaultReason: string;
  defaultAction: string;
}): Promise<z.infer<typeof careRefinementSchema> | null> {
  if (!resolveGeminiApiKey()) return null;
  try {
    await discoverModels().catch(() => {});
    const ai = getAiClient();
    const smartModel = getPrimaryModel("smart");
    const thinkingCfg = buildThinkingConfig(smartModel, "low");
    const prompt = `সদস্য: ${params.memberName} (ধাপ ${params.currentStage}/16)
শনাক্তকৃত সিগন্যাল: ${params.signals.join(", ")}
প্রাথমিক শিরোনাম: ${params.defaultTitle}
কারণ: ${params.defaultReason}
প্রাথমিক করণীয়: ${params.defaultAction}

উপরের তথ্যের ভিত্তিতে সম্মানজনক, উষ্ণ, অ-বিচারমূলক ও বাস্তবসম্মত বাংলায় দায়িত্বশীলের জন্য সংক্ষিপ্ত কেয়ার অ্যাকশন সাজিয়ে দিন। কখনোই ঈমান বা আমল নিয়ে বিচার করবেন না।`;

    const response = await ai.models.generateContent({
      model: smartModel,
      contents: prompt,
      config: {
        systemInstruction: "You refine Dawah follow-up task wording into gentle, respectful, actionable Bengali. Output JSON only.",
        ...(thinkingCfg || {}),
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            reason: { type: Type.STRING },
            suggestedAction: { type: Type.STRING },
            nextStepSummary: { type: Type.STRING },
          },
          required: ["title", "reason", "suggestedAction", "nextStepSummary"],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? "{}").trim());
    const validated = careRefinementSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

export interface MyTrackVoiceResult {
  matchedItemKeys: string[];
  extractedDawahLogs: Array<{
    targetName: string | null;
    description: string;
    outcome: string | null;
  }>;
  extractedNote: string | null;
  summary: string;
}

export async function analyzeVoiceForMyTrack(params: {
  transcription: string;
  trackerItems: Array<{ key: string; banglaLabel: string; group: string }>;
}): Promise<MyTrackVoiceResult> {
  const text = params.transcription.trim();
  const validKeys = new Set(params.trackerItems.map((t) => t.key));

  const fallback = (): MyTrackVoiceResult => {
    const lower = text.toLowerCase();
    const matched = params.trackerItems
      .filter((item) => {
        const words = item.banglaLabel
          .toLowerCase()
          .split(/[\s,/()-]+/)
          .filter((w) => w.length >= 3);
        return words.some((w) => lower.includes(w));
      })
      .map((i) => i.key);

    const hasDawahCue = /দাওয়াত|দাওয়াহ|বই|উপহার|সাক্ষাৎ|কল|ভাই/.test(lower);
    return {
      matchedItemKeys: matched,
      extractedDawahLogs: hasDawahCue
        ? [{ targetName: null, description: text, outcome: null }]
        : [],
      extractedNote: text,
      summary:
        matched.length > 0
          ? `${matched.length}টি দৈনিক আমল/দাওয়াহ আইটেম শনাক্ত হয়েছে।`
          : "আপনার বক্তব্য ব্যক্তিগত নোট ও দাওয়াহ কার্যক্রমে সংরক্ষণের জন্য প্রস্তুত।",
    };
  };

  if (!resolveGeminiApiKey()) {
    return fallback();
  }

  try {
    await discoverModels().catch(() => {});
    const ai = getAiClient();
    const smartModel = getPrimaryModel("smart");
    const thinkingCfg = buildThinkingConfig(smartModel, "low");
    const prompt = `Member's Bengali Voice Note about Today's Amal & Dawah Activities:
"""
${text}
"""

REAL_TRACKER_ITEMS (Only use exact "key" values from this list):
${JSON.stringify(params.trackerItems, null, 2)}

Match clearly performed items to matchedItemKeys, extract any Dawah interactions (speaking to a brother, inviting to mosque/program, gifting a book, phone call) into extractedDawahLogs, and summarize warmly in Bengali.`;

    const response = await withTimeout(
      ai.models.generateContent({
        model: smartModel,
        contents: prompt,
        config: {
          systemInstruction:
            "You help a Dawah member log their own daily Amal and Dawah activities from a Bengali voice note. Only match keys that exist in REAL_TRACKER_ITEMS and are clearly mentioned as completed. Respond in JSON only.",
          ...(thinkingCfg || {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matchedItemKeys: { type: Type.ARRAY, items: { type: Type.STRING } },
              extractedDawahLogs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    targetName: { type: Type.STRING },
                    description: { type: Type.STRING },
                    outcome: { type: Type.STRING },
                  },
                  required: ["description"],
                },
              },
              extractedNote: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
            required: ["matchedItemKeys", "extractedDawahLogs", "summary"],
          },
        },
      }),
      18000,
      "আমার ট্র্যাক AI বিশ্লেষণ"
    );

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const matchedItemKeys = Array.isArray(parsed.matchedItemKeys)
      ? parsed.matchedItemKeys.map(String).filter((k: string) => validKeys.has(k))
      : [];
    const extractedDawahLogs = Array.isArray(parsed.extractedDawahLogs)
      ? parsed.extractedDawahLogs
          .filter((l: any) => l && String(l.description || "").trim())
          .slice(0, 5)
          .map((l: any) => ({
            targetName: l.targetName ? String(l.targetName).trim() : null,
            description: String(l.description).trim(),
            outcome: l.outcome ? String(l.outcome).trim() : null,
          }))
      : [];

    return {
      matchedItemKeys,
      extractedDawahLogs,
      extractedNote: parsed.extractedNote ? String(parsed.extractedNote).trim() : null,
      summary: String(parsed.summary || "বিশ্লেষণ সম্পন্ন হয়েছে।"),
    };
  } catch (err: any) {
    console.warn("[MyTrack Voice Fallback]", err?.message || err);
    return fallback();
  }
}

export interface CircleVoiceAmalResult {
  checkedKeys: string[];
  uncheckedKeys: string[];
  extractedNote: string | null;
  summary: string;
}

export async function analyzeVoiceForCirclePerson(params: {
  personName: string;
  transcription: string;
  trackerItems: Array<{ key: string; banglaLabel: string; group: string }>;
}): Promise<CircleVoiceAmalResult> {
  const text = params.transcription.trim();
  const validKeys = new Set(params.trackerItems.map((t) => t.key));

  const fallback = (): CircleVoiceAmalResult => {
    const lower = text.toLowerCase();
    const checkedKeys: string[] = [];
    const uncheckedKeys: string[] = [];
    const clauses = lower.split(/[,।\n]+/);
    for (const item of params.trackerItems) {
      const words = item.banglaLabel
        .toLowerCase()
        .split(/[\s,/()-]+/)
        .filter((w) => w.length >= 3);
      const clause = clauses.find((c) => words.some((w) => c.includes(w)));
      if (!clause) continue;
      if (/পড়েনি|করেনি|হয়নি|যায়নি|নেই|মিস|বাদ|পারেনি/.test(clause)) {
        uncheckedKeys.push(item.key);
      } else {
        checkedKeys.push(item.key);
      }
    }
    return {
      checkedKeys,
      uncheckedKeys,
      extractedNote: text,
      summary:
        checkedKeys.length > 0 || uncheckedKeys.length > 0
          ? `${params.personName}-এর জন্য ${checkedKeys.length}টি সম্পন্ন এবং ${uncheckedKeys.length}টি বাকি আইটেম চিহ্নিত হয়েছে (নিশ্চিত করার আগে যাচাই করুন)।`
          : 'ভয়েস নোটটি পর্যালোচনার জন্য প্রস্তুত। অনুগ্রহ করে আইটেম মিলিয়ে সংরক্ষণ করুন।',
    };
  };

  if (!resolveGeminiApiKey()) {
    return fallback();
  }

  try {
    await discoverModels().catch(() => {});
    const ai = getAiClient();
    const smartModel = getPrimaryModel('smart');
    const thinkingCfg = buildThinkingConfig(smartModel, 'low');

    const prompt = `Supervisor's Bengali voice note about ${params.personName}'s daily Amal:
"""
${text}
"""

TRACKER_ITEMS (only return keys from this list):
${JSON.stringify(params.trackerItems, null, 2)}

Rules:
- Put items explicitly described as completed/done (e.g. "হয়েছে", "পড়েছে", "গেছে") into checkedKeys.
- Put items explicitly described as missed/not done (e.g. "পড়েনি", "হয়নি", "মিস করেছে", "যায়নি") into uncheckedKeys.
- Put any extra context into extractedNote in clean Bengali.
- Write a warm 1-sentence Bengali summary.`;

    const response = await withTimeout(
      ai.models.generateContent({
        model: smartModel,
        contents: prompt,
        config: {
          systemInstruction:
            'You extract structured daily amal checklist updates for a supervised person from a Bengali voice note. Return strict JSON only.',
          ...(thinkingCfg || {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              checkedKeys: { type: Type.ARRAY, items: { type: Type.STRING } },
              uncheckedKeys: { type: Type.ARRAY, items: { type: Type.STRING } },
              extractedNote: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
            required: ['checkedKeys', 'uncheckedKeys', 'summary'],
          },
        },
      }),
      18000,
      'সদস্য আমল ভয়েস বিশ্লেষণ'
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const checkedKeys = Array.isArray(parsed.checkedKeys)
      ? parsed.checkedKeys.map(String).filter((k: string) => validKeys.has(k))
      : [];
    const uncheckedSet = new Set(checkedKeys);
    const uncheckedKeys = Array.isArray(parsed.uncheckedKeys)
      ? parsed.uncheckedKeys.map(String).filter((k: string) => validKeys.has(k) && !uncheckedSet.has(k))
      : [];

    return {
      checkedKeys,
      uncheckedKeys,
      extractedNote: parsed.extractedNote ? String(parsed.extractedNote).trim() : null,
      summary: String(parsed.summary || 'ভয়েস বিশ্লেষণ সম্পন্ন হয়েছে — যাচাই করে সংরক্ষণ করুন।'),
    };
  } catch (err: any) {
    console.warn('[Circle Voice Fallback]', err?.message || err);
    return fallback();
  }
}

export interface ScreenTimeScreenshotExtraction {
  recordDate: string | null;
  totalMinutes: number;
  pickups: number | null;
  apps: Array<{
    appName: string;
    minutes: number;
    category: "social" | "video" | "games" | "islamic" | "other";
  }>;
  categories: {
    social: number;
    video: number;
    games: number;
    islamic: number;
    other: number;
  };
  confidence: number;
  detectedPlatform: "android_dw" | "ios" | "bengali_ui" | "other";
  notes: string;
  modelUsed: string;
}

export async function extractScreenTimeFromScreenshot(params: {
  buffer: Buffer;
  mimeType: string;
  defaultDate: string;
}): Promise<ScreenTimeScreenshotExtraction> {
  if (!resolveGeminiApiKey()) {
    throw new Error("স্ক্রিনশট বিশ্লেষণের জন্য সার্ভারে GEMINI_API_KEY কনফিগার করা নেই।");
  }

  const allowedMime = /^image\/(png|jpeg|jpg|webp)$/i.test(params.mimeType)
    ? params.mimeType.toLowerCase().replace("image/jpg", "image/jpeg")
    : "image/png";

  await discoverModels().catch(() => {});
  const chains = Array.from(
    new Set([...getModelChain("fast"), ...getModelChain("smart")])
  );
  const modelChain = chains.length > 0 ? chains : ["gemini-3.5-flash-lite", "gemini-4-carbon"];

  const base64Data = params.buffer.toString("base64");
  const imagePart = {
    inlineData: {
      mimeType: allowedMime,
      data: base64Data,
    },
  };

  const promptText = `You are reading a smartphone Screen Time / Digital Wellbeing screenshot (Android Digital Wellbeing, iOS Screen Time, or Bengali UI).
Extract the visible screen time statistics accurately.
Rules:
1. Convert hours & minutes (including Bengali numerals ০-৯, "ঘণ্টা", "মিনিট", "hr", "h", "min", "m") into integer total minutes.
2. totalMinutes must be an integer between 0 and 1440.
3. Extract phone pickups / unlocks count if visible (otherwise -1).
4. Extract each visible app's name and minutes, and classify each app into one of:
   - "social" (Facebook, Instagram, WhatsApp, Messenger, Telegram, X, Snapchat, etc.)
   - "video" (YouTube, TikTok, Reels, Netflix, Bongo, Chorki, etc.)
   - "games" (PUBG, Free Fire, Ludo, Clash, Mobile games)
   - "islamic" (Quran, Al-Quran, Muslim Pro, Hadith, Prayer times, Dua apps)
   - "other" (Chrome, Settings, Camera, Phone, Docs, etc.)
5. Also provide category totals (social, video, games, islamic, other) in minutes.
6. If a specific date is clearly visible, output YYYY-MM-DD (using year ${params.defaultDate.slice(0, 4)} if year is omitted), otherwise empty string "".
7. Output confidence from 0.0 to 1.0 based on clarity of numbers in the screenshot.
8. Provide a short 1-sentence Bengali note explaining what was read.
9. Set detectedPlatform strictly to one of: "android_dw" (Android Digital Wellbeing), "ios" (iOS Screen Time), "bengali_ui" (Bengali OS/app labels or numerals), or "other".`;

  let lastErr: any = null;
  for (const model of modelChain) {
    try {
      const ai = getAiClient();
      const thinkingCfg = buildThinkingConfig(model, "low");
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: { parts: [imagePart, { text: promptText }] },
          config: {
            systemInstruction: "Extract phone screen time metrics from screenshots accurately into strict JSON.",
            ...(thinkingCfg || {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                recordDate: { type: Type.STRING },
                totalMinutes: { type: Type.INTEGER },
                pickups: { type: Type.INTEGER },
                detectedPlatform: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                notes: { type: Type.STRING },
                apps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      appName: { type: Type.STRING },
                      minutes: { type: Type.INTEGER },
                      category: { type: Type.STRING },
                    },
                    required: ["appName", "minutes", "category"],
                  },
                },
                categories: {
                  type: Type.OBJECT,
                  properties: {
                    social: { type: Type.INTEGER },
                    video: { type: Type.INTEGER },
                    games: { type: Type.INTEGER },
                    islamic: { type: Type.INTEGER },
                    other: { type: Type.INTEGER },
                  },
                },
              },
              required: ["totalMinutes", "apps", "confidence", "notes"],
            },
          },
        }),
        20000,
        "স্ক্রিনশট বিশ্লেষণ"
      );

      const raw = JSON.parse((response.text ?? "{}").trim());
      const validCats = new Set(["social", "video", "games", "islamic", "other"]);
      const apps = Array.isArray(raw.apps)
        ? raw.apps
            .map((a: any) => {
              const appName = String(a.appName || "").trim().slice(0, 80);
              const modelCat = validCats.has(String(a.category)) ? String(a.category) : "other";
              const deterministicCat = categorizeAppName(appName);
              const category = (deterministicCat !== "other" ? deterministicCat : modelCat) as
                | "social"
                | "video"
                | "games"
                | "islamic"
                | "other";
              return {
                appName,
                minutes: Math.min(1440, Math.max(0, Math.round(Number(a.minutes) || 0))),
                category,
              };
            })
            .filter((a: any) => a.appName && a.minutes >= 0)
            .slice(0, 15)
        : [];

      const categories = {
        social: Math.max(0, Math.round(Number(raw.categories?.social) || 0)),
        video: Math.max(0, Math.round(Number(raw.categories?.video) || 0)),
        games: Math.max(0, Math.round(Number(raw.categories?.games) || 0)),
        islamic: Math.max(0, Math.round(Number(raw.categories?.islamic) || 0)),
        other: Math.max(0, Math.round(Number(raw.categories?.other) || 0)),
      };

      const derived = { social: 0, video: 0, games: 0, islamic: 0, other: 0 };
      for (const a of apps) {
        derived[a.category] += a.minutes;
      }
      const derivedSum = derived.social + derived.video + derived.games + derived.islamic + derived.other;
      const catSum =
        categories.social +
        categories.video +
        categories.games +
        categories.islamic +
        categories.other;
      if (apps.length > 0 && (catSum === 0 || derivedSum > catSum)) {
        categories.social = derived.social;
        categories.video = derived.video;
        categories.games = derived.games;
        categories.islamic = derived.islamic;
        categories.other = derived.other;
      }

      const rawTotal = Number(raw.totalMinutes);
      const appsSum = apps.reduce((s: number, a: any) => s + a.minutes, 0);
      const totalMinutes = Math.min(
        1440,
        Math.max(0, Math.round(Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : appsSum))
      );

      const rawPickups = Number(raw.pickups);
      const pickups =
        Number.isFinite(rawPickups) && rawPickups >= 0 && rawPickups <= 2000
          ? Math.round(rawPickups)
          : null;

      const dateStr = String(raw.recordDate || "").trim();
      const recordDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : null;
      const validPlatforms = new Set(["android_dw", "ios", "bengali_ui", "other"]);
      const detectedPlatform = validPlatforms.has(String(raw.detectedPlatform))
        ? (String(raw.detectedPlatform) as ScreenTimeScreenshotExtraction["detectedPlatform"])
        : "other";

      return {
        recordDate,
        totalMinutes,
        pickups,
        apps,
        categories,
        confidence: Math.min(1, Math.max(0, Number(raw.confidence) || 0.75)),
        detectedPlatform,
        notes: String(raw.notes || "স্ক্রিনশট থেকে তথ্য পড়া হয়েছে। অনুগ্রহ করে মিলিয়ে নিন।"),
        modelUsed: model,
      };
    } catch (err: any) {
      lastErr = err;
      if (isModelNotFoundError(err)) {
        markModelUnavailable(model, "404 on screenshot extraction");
      }
      console.warn(`[Screenshot Extraction Failed: ${model}]`, err?.message || err);
    }
  }

  throw new Error(
    lastErr?.message || "স্ক্রিনশট থেকে স্ক্রিন টাইম পড়া যায়নি। অনুগ্রহ করে স্পষ্ট ছবি দিন অথবা হাতে সময় লিখুন।"
  );
}



