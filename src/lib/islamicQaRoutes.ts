import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db, ensureAiTables } from '../db/db';
import {
  islamicSources,
  islamicPassages,
  trustedDomains,
  qaThreads,
  qaMessages,
  qaFeedback,
  verifiedAnswers,
  researchJobs,
  scholarQuestions,
  qaUsageLogs,
  memberAccounts,
  brandingSettings,
} from '../db/schema';
import { eq, and, desc, asc, sql } from 'drizzle-orm';
import { resolveAuthUser, getPortalFeatureFlags } from './accessControl';
import { aiLimiter, UUID_REGEX } from './securityMiddleware';
import {
  askIslamicQuestion,
  checkAndEnforceDailyQuota,
  invalidateQaCacheForQuestion,
  normalizeQuestionText,
  splitDocumentIntoPassages,
  startDeepResearchJob,
} from './islamicQa';
import { getAiClient, getModelChain, resolveGeminiApiKey } from './models';
import { getDhakaDateStr } from './dhakaTime';
import type { IslamicMadhhab } from '../types';

export const islamicQaRouter = Router();

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const okMime =
      /^(text\/(plain|markdown|csv)|application\/(pdf|json))$/i.test(file.mimetype) ||
      /\.(txt|md|pdf|csv)$/i.test(file.originalname || '');
    if (okMime) cb(null, true);
    else cb(new Error('শুধুমাত্র TXT, MD, CSV বা PDF ডকুমেন্ট আপলোড করা যাবে।'));
  },
});

function canAnswerScholarQuestions(authUser: { role: string; permissions?: { answerQuestions?: boolean } }) {
  return authUser.role === 'admin' || Boolean(authUser.permissions?.answerQuestions);
}

const askSchema = z.object({
  question: z.string().trim().min(2, 'অনুগ্রহ করে প্রশ্ন লিখুন।').max(1500),
  madhhab: z.enum(['hanafi', 'all', 'shafii', 'maliki', 'hanbali']).optional().default('hanafi'),
  threadId: z.string().regex(UUID_REGEX).nullable().optional(),
  incognito: z.boolean().optional().default(false),
});

const feedbackSchema = z.object({
  rating: z.enum(['up', 'down']),
  reason: z.string().trim().max(500).nullable().optional(),
  reportedWrong: z.boolean().optional(),
});

const scholarAskSchema = z.object({
  question: z.string().trim().min(3, 'প্রশ্নটি লিখুন।').max(1500),
  madhhab: z.enum(['hanafi', 'all', 'shafii', 'maliki', 'hanbali']).optional().default('hanafi'),
  threadId: z.string().regex(UUID_REGEX).nullable().optional(),
  aiDraftPayload: z.record(z.string(), z.any()).nullable().optional(),
});

const scholarAnswerSchema = z.object({
  scholarAnswer: z.string().trim().min(5, 'উত্তর লিখুন।').max(5000),
  scholarReferences: z.string().trim().max(2000).nullable().optional(),
  promoteToFaq: z.boolean().optional().default(true),
  topic: z.string().trim().max(60).optional().default('general'),
  evidencePassageIds: z.array(z.string().regex(UUID_REGEX)).optional().default([]),
  cautions: z.array(z.string().trim().max(300)).optional().default([]),
});

// ==========================================
// 1. QUICK Q&A & DEEP RESEARCH (ALL LOGGED-IN ROLES)
// ==========================================

islamicQaRouter.post('/qa/ask', aiLimiter, async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    }

    const flags = await getPortalFeatureFlags();
    if (!flags.featureIslamicQa && authUser.role !== 'admin') {
      return res.status(403).json({ error: 'মাসআলা ও প্রশ্নোত্তর ফিচারটি বর্তমানে বন্ধ রয়েছে।' });
    }

    const parsed = askSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ প্রশ্ন।' });
    }

    const quota = await checkAndEnforceDailyQuota(authUser.userId, 'quick');
    if (!quota.allowed) {
      return res.status(429).json({
        error: `আজকের দ্রুত প্রশ্নের দৈনিক সীমা (${quota.limit}টি) পূর্ণ হয়েছে। আগামীকাল আবার চেষ্টা করুন।`,
      });
    }

    const result = await askIslamicQuestion({
      accountId: authUser.userId,
      question: parsed.data.question,
      madhhab: parsed.data.madhhab as IslamicMadhhab,
      mode: 'quick',
      threadId: parsed.data.threadId || null,
      incognito: parsed.data.incognito,
      sourceChannel: 'quick',
    });

    res.json({
      ...result,
      quotaRemaining: Math.max(0, quota.remaining - 1),
    });
  } catch (err: any) {
    console.error('[QA Ask Error]', err);
    res.status(500).json({ error: err?.message || 'প্রশ্নের উত্তর তৈরিতে সমস্যা হয়েছে।' });
  }
});

islamicQaRouter.post('/qa/deep-research', aiLimiter, async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    }

    const flags = await getPortalFeatureFlags();
    if (!flags.featureIslamicQa && authUser.role !== 'admin') {
      return res.status(403).json({ error: 'মাসআলা ও প্রশ্নোত্তর ফিচারটি বর্তমানে বন্ধ রয়েছে।' });
    }

    const parsed = askSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ প্রশ্ন।' });
    }

    const quota = await checkAndEnforceDailyQuota(authUser.userId, 'deep');
    if (!quota.allowed) {
      return res.status(429).json({
        error: `আজকের গভীর গবেষণার দৈনিক সীমা (${quota.limit}টি) পূর্ণ হয়েছে। দ্রুত উত্তর মোড ব্যবহার করতে পারেন।`,
      });
    }

    const job = await startDeepResearchJob({
      accountId: authUser.userId,
      question: parsed.data.question,
      madhhab: parsed.data.madhhab as IslamicMadhhab,
      threadId: parsed.data.incognito ? null : parsed.data.threadId || null,
    });

    res.status(202).json({
      job,
      quotaRemaining: Math.max(0, quota.remaining - 1),
    });
  } catch (err: any) {
    console.error('[QA Deep Research Error]', err);
    res.status(500).json({ error: err?.message || 'গবেষণা শুরু করতে সমস্যা হয়েছে।' });
  }
});

islamicQaRouter.get('/qa/research-jobs', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const jobs = await db
      .select()
      .from(researchJobs)
      .where(eq(researchJobs.accountId, authUser.userId))
      .orderBy(desc(researchJobs.createdAt))
      .limit(15);

    res.json(jobs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.get('/qa/research-jobs/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const jobId = String(req.params.id || '');
    if (!UUID_REGEX.test(jobId)) {
      return res.status(400).json({ error: 'অবৈধ গবেষণা আইডি।' });
    }

    const rows = await db
      .select()
      .from(researchJobs)
      .where(and(eq(researchJobs.id, jobId), eq(researchJobs.accountId, authUser.userId)));

    if (rows.length === 0) {
      return res.status(404).json({ error: 'গবেষণা কাজ পাওয়া যায়নি।' });
    }

    const job = rows[0];
    if (job.status === 'completed' && !job.notified && req.query.markNotified === 'true') {
      await db.update(researchJobs).set({ notified: true }).where(eq(researchJobs.id, job.id));
    }

    res.json(job);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. USER THREAD PRIVACY (OWNER ONLY — EVEN ADMIN CANNOT READ)
// ==========================================

islamicQaRouter.get('/qa/threads', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const threads = await db
      .select()
      .from(qaThreads)
      .where(eq(qaThreads.accountId, authUser.userId))
      .orderBy(desc(qaThreads.lastMessageAt))
      .limit(40);

    res.json(threads);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.get('/qa/threads/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const threadId = String(req.params.id || '');
    if (!UUID_REGEX.test(threadId)) {
      return res.status(400).json({ error: 'অবৈধ থ্রেড আইডি।' });
    }

    const threadRows = await db.select().from(qaThreads).where(eq(qaThreads.id, threadId));
    if (threadRows.length === 0) {
      return res.status(404).json({ error: 'আলাপ পাওয়া যায়নি।' });
    }
    if (threadRows[0].accountId !== authUser.userId) {
      // Strict privacy: even Admin cannot inspect another user's private QA thread
      return res.status(403).json({ error: 'ব্যক্তিগত প্রশ্নোত্তর থ্রেড দেখার অনুমতি নেই।' });
    }

    const msgs = await db
      .select()
      .from(qaMessages)
      .where(eq(qaMessages.threadId, threadId))
      .orderBy(asc(qaMessages.createdAt));

    const fbRows = await db
      .select()
      .from(qaFeedback)
      .where(eq(qaFeedback.accountId, authUser.userId));
    const fbByMsg = new Map(fbRows.map((f) => [f.messageId, f.rating]));

    res.json({
      thread: threadRows[0],
      messages: msgs.map((m) => ({
        ...m,
        userRating: fbByMsg.get(m.id) || null,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.delete('/qa/threads/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const threadId = String(req.params.id || '');
    if (!UUID_REGEX.test(threadId)) {
      return res.status(400).json({ error: 'অবৈধ থ্রেড আইডি।' });
    }

    const threadRows = await db.select().from(qaThreads).where(eq(qaThreads.id, threadId));
    if (threadRows.length === 0) return res.status(404).json({ error: 'পাওয়া যায়নি।' });
    if (threadRows[0].accountId !== authUser.userId) {
      return res.status(403).json({ error: 'অনুমতি নেই।' });
    }

    await db.delete(qaThreads).where(eq(qaThreads.id, threadId));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/qa/messages/:id/feedback', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const msgId = String(req.params.id || '');
    if (!UUID_REGEX.test(msgId)) return res.status(400).json({ error: 'অবৈধ বার্তা আইডি।' });

    const parsed = feedbackSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ প্রতিক্রিয়া।' });
    }

    const msgRows = await db.select().from(qaMessages).where(eq(qaMessages.id, msgId));
    if (msgRows.length === 0) return res.status(404).json({ error: 'বার্তা পাওয়া যায়নি।' });

    const threadRows = await db.select().from(qaThreads).where(eq(qaThreads.id, msgRows[0].threadId));
    if (threadRows.length === 0 || threadRows[0].accountId !== authUser.userId) {
      return res.status(403).json({ error: 'অনুমতি নেই।' });
    }

    const existingFb = await db
      .select()
      .from(qaFeedback)
      .where(and(eq(qaFeedback.messageId, msgId), eq(qaFeedback.accountId, authUser.userId)));

    const reportedWrong =
      parsed.data.rating === 'down' ? (parsed.data.reportedWrong ?? true) : false;

    if (existingFb.length > 0) {
      await db
        .update(qaFeedback)
        .set({
          rating: parsed.data.rating,
          reason: parsed.data.reason || null,
          reportedWrong,
          resolved: !reportedWrong,
        })
        .where(eq(qaFeedback.id, existingFb[0].id));
    } else {
      await db.insert(qaFeedback).values({
        messageId: msgId,
        accountId: authUser.userId,
        rating: parsed.data.rating,
        reason: parsed.data.reason || null,
        reportedWrong,
        resolved: !reportedWrong,
      });
    }

    // Invalidate cache if user reported an answer wrong/incomplete
    if (reportedWrong) {
      const qText = (msgRows[0].payload as any)?.question || threadRows[0].title;
      await invalidateQaCacheForQuestion(normalizeQuestionText(qText));
    }

    res.json({ success: true, reportedWrong });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. VERIFIED FAQ & ASK A SCHOLAR DESK
// ==========================================

islamicQaRouter.get('/qa/faq', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const q = String(req.query.q || '').trim().toLowerCase();
    const topic = String(req.query.topic || '').trim();

    const rows = await db
      .select()
      .from(verifiedAnswers)
      .where(eq(verifiedAnswers.isActive, true))
      .orderBy(desc(verifiedAnswers.updatedAt));

    const filtered = rows.filter((r) => {
      if (topic && topic !== 'all' && r.topic !== topic) return false;
      if (q) {
        return (
          r.questionDisplay.toLowerCase().includes(q) ||
          r.shortAnswer.toLowerCase().includes(q)
        );
      }
      return true;
    });

    res.json(filtered);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Overview: KB Metrics, User's Remaining Daily Quota, Trusted Domains & Own Feedback Status
islamicQaRouter.get('/qa/overview', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const flags = await getPortalFeatureFlags();
    if (!flags.featureIslamicQa && authUser.role !== 'admin') {
      return res.status(403).json({ error: 'মাসআলা ও প্রশ্নোত্তর ফিচারটি বর্তমানে বন্ধ রয়েছে।' });
    }

    const [quickQuota, deepQuota, srcAgg, pasAgg, faqAgg, openScholarAgg, wrongAgg, usageAgg, domainRows, myFbRows] =
      await Promise.all([
        checkAndEnforceDailyQuota(authUser.userId, 'quick'),
        checkAndEnforceDailyQuota(authUser.userId, 'deep'),
        db.select({ cnt: sql<number>`count(*)::int` }).from(islamicSources).where(eq(islamicSources.isActive, true)),
        db.select({ cnt: sql<number>`count(*)::int` }).from(islamicPassages),
        db.select({ cnt: sql<number>`count(*)::int` }).from(verifiedAnswers).where(eq(verifiedAnswers.isActive, true)),
        db.select({ cnt: sql<number>`count(*) filter (where ${scholarQuestions.status} = 'open')::int` }).from(scholarQuestions),
        db.select({ cnt: sql<number>`count(*) filter (where ${qaFeedback.reportedWrong} = true and ${qaFeedback.resolved} = false)::int` }).from(qaFeedback),
        db
          .select({
            totalQuestions: sql<number>`count(*)::int`,
            quickCount: sql<number>`count(*) filter (where ${qaUsageLogs.mode} = 'quick')::int`,
            deepCount: sql<number>`count(*) filter (where ${qaUsageLogs.mode} = 'deep')::int`,
            cacheHitCount: sql<number>`count(*) filter (where ${qaUsageLogs.fromCache} = true)::int`,
            avgLatencyMs: sql<number>`coalesce(round(avg(${qaUsageLogs.latencyMs})), 0)::int`,
          })
          .from(qaUsageLogs),
        db.select().from(trustedDomains).where(eq(trustedDomains.isActive, true)).orderBy(asc(trustedDomains.trustTier), asc(trustedDomains.domain)),
        db
          .select({
            id: qaFeedback.id,
            messageId: qaFeedback.messageId,
            rating: qaFeedback.rating,
            reason: qaFeedback.reason,
            reportedWrong: qaFeedback.reportedWrong,
            resolved: qaFeedback.resolved,
            createdAt: qaFeedback.createdAt,
            content: qaMessages.content,
            payload: qaMessages.payload,
          })
          .from(qaFeedback)
          .innerJoin(qaMessages, eq(qaFeedback.messageId, qaMessages.id))
          .where(and(eq(qaFeedback.accountId, authUser.userId), eq(qaFeedback.reportedWrong, true)))
          .orderBy(desc(qaFeedback.createdAt))
          .limit(30),
      ]);

    const currentMonth = getDhakaDateStr(0).slice(0, 7);
    const brandRows = await db.select().from(brandingSettings).where(eq(brandingSettings.id, 1));
    const b = brandRows[0];
    const monthlySearchCount =
      b?.islamicQaSearchMonth === currentMonth ? (b?.islamicQaSearchMonthlyCount ?? 0) : 0;

    res.json({
      aiConfigured: Boolean(resolveGeminiApiKey()),
      quota: {
        quickRemaining: quickQuota.remaining,
        quickLimit: quickQuota.limit,
        deepRemaining: deepQuota.remaining,
        deepLimit: deepQuota.limit,
      },
      metrics: {
        totalQuestions: usageAgg[0]?.totalQuestions ?? 0,
        quickCount: usageAgg[0]?.quickCount ?? 0,
        deepCount: usageAgg[0]?.deepCount ?? 0,
        cacheHitCount: usageAgg[0]?.cacheHitCount ?? 0,
        avgLatencyMs: usageAgg[0]?.avgLatencyMs ?? 0,
        monthlySearchCount,
        monthlySearchLimit: b?.islamicQaSearchMonthlyLimit ?? 4000,
        currentMonth,
        openScholarQuestions: openScholarAgg[0]?.cnt ?? 0,
        unresolvedWrongReports: wrongAgg[0]?.cnt ?? 0,
        totalSources: srcAgg[0]?.cnt ?? 0,
        totalPassages: pasAgg[0]?.cnt ?? 0,
        verifiedFaqCount: faqAgg[0]?.cnt ?? 0,
      },
      domains: domainRows,
      myFeedback: myFbRows.map((r) => ({
        id: r.id,
        messageId: r.messageId,
        rating: r.rating,
        reason: r.reason,
        reportedWrong: r.reportedWrong,
        resolved: r.resolved,
        question: (r.payload as any)?.question || '—',
        shortAnswer: r.content,
        createdAt: r.createdAt,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Knowledge Base browse for all authenticated members (when featureIslamicQa is enabled)
islamicQaRouter.get('/qa/knowledge-browse', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const flags = await getPortalFeatureFlags();
    if (!flags.featureIslamicQa && authUser.role !== 'admin') {
      return res.status(403).json({ error: 'জ্ঞানভান্ডার ও প্রশ্নোত্তর ফিচারটি বর্তমানে বন্ধ রয়েছে।' });
    }

    const q = String(req.query.q || '').trim().toLowerCase();
    const sourceId = String(req.query.sourceId || '').trim();
    const sourceType = String(req.query.type || '').trim();
    const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 300));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const activeSources = await db
      .select({
        id: islamicSources.id,
        title: islamicSources.title,
        titleBn: islamicSources.titleBn,
        type: islamicSources.type,
        madhhab: islamicSources.madhhab,
        trustTier: islamicSources.trustTier,
        author: islamicSources.author,
        license: islamicSources.license,
        isActive: islamicSources.isActive,
      })
      .from(islamicSources)
      .where(eq(islamicSources.isActive, true))
      .orderBy(asc(islamicSources.trustTier), asc(islamicSources.title));

    const counts = await db
      .select({
        sourceId: islamicPassages.sourceId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(islamicPassages)
      .groupBy(islamicPassages.sourceId);
    const countMap = new Map(counts.map((c) => [c.sourceId, c.cnt]));

    const joinedPassages = await db
      .select({
        id: islamicPassages.id,
        sourceId: islamicPassages.sourceId,
        ref: islamicPassages.ref,
        book: islamicPassages.book,
        number: islamicPassages.number,
        grade: islamicPassages.grade,
        narrator: islamicPassages.narrator,
        arabicText: islamicPassages.arabicText,
        banglaText: islamicPassages.banglaText,
        topicTags: islamicPassages.topicTags,
        keywords: islamicPassages.keywords,
        sourceUrl: islamicPassages.sourceUrl,
        sourceTitle: islamicSources.title,
        sourceTitleBn: islamicSources.titleBn,
        sourceType: islamicSources.type,
        sourceMadhhab: islamicSources.madhhab,
        sourceAuthor: islamicSources.author,
        trustTier: islamicSources.trustTier,
      })
      .from(islamicPassages)
      .innerJoin(islamicSources, eq(islamicPassages.sourceId, islamicSources.id))
      .where(eq(islamicSources.isActive, true))
      .orderBy(asc(islamicSources.trustTier), asc(islamicPassages.ref));

    const filtered = joinedPassages.filter((p) => {
      if (sourceId && sourceId !== 'all' && p.sourceId !== sourceId) return false;
      if (sourceType && sourceType !== 'all' && p.sourceType !== sourceType) return false;
      if (q) {
        const hay = `${p.ref} ${p.book || ''} ${p.banglaText} ${p.keywords || ''} ${p.narrator || ''} ${p.sourceTitleBn || p.sourceTitle}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    res.json({
      sources: activeSources.map((s) => ({
        ...s,
        passageCount: countMap.get(s.id) ?? 0,
        isMine: authUser.role === 'admin' || s.author === authUser.username,
      })),
      totalPassages: filtered.length,
      passages: filtered.slice(offset, offset + limit).map((p) => ({
        ...p,
        isMine: authUser.role === 'admin' || p.sourceAuthor === authUser.username,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/qa/scholar-questions', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const parsed = scholarAskSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ প্রশ্ন।' });
    }

    const [created] = await db
      .insert(scholarQuestions)
      .values({
        askedByAccountId: authUser.userId,
        threadId: parsed.data.threadId || null,
        question: parsed.data.question,
        madhhab: parsed.data.madhhab,
        aiDraftPayload: parsed.data.aiDraftPayload || null,
        status: 'open',
      })
      .returning();

    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.get('/qa/scholar-questions', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const scope = String(req.query.scope || 'mine');
    const isScholar = canAnswerScholarQuestions(authUser);

    if (scope === 'desk' && !isScholar) {
      return res.status(403).json({ error: 'আলেম প্রশ্নোত্তর ডেস্ক দেখার অনুমতি নেই।' });
    }

    const accounts = await db.select({ id: memberAccounts.id, username: memberAccounts.username }).from(memberAccounts);
    const nameMap = new Map(accounts.map((a) => [a.id, a.username]));

    const rows =
      scope === 'desk'
        ? await db.select().from(scholarQuestions).orderBy(desc(scholarQuestions.createdAt)).limit(80)
        : scope === 'community'
        ? await db
            .select()
            .from(scholarQuestions)
            .where(eq(scholarQuestions.status, 'answered'))
            .orderBy(desc(scholarQuestions.answeredAt))
            .limit(60)
        : await db
            .select()
            .from(scholarQuestions)
            .where(eq(scholarQuestions.askedByAccountId, authUser.userId))
            .orderBy(desc(scholarQuestions.createdAt))
            .limit(40);

    res.json(
      rows.map((r) => ({
        ...r,
        askedByName:
          scope === 'desk'
            ? nameMap.get(r.askedByAccountId) || 'সদস্য'
            : scope === 'community'
            ? 'সদস্য'
            : authUser.username,
        answeredByName: r.answeredByAccountId ? nameMap.get(r.answeredByAccountId) || 'আলেম' : null,
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/qa/scholar-questions/:id/answer', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    if (!canAnswerScholarQuestions(authUser)) {
      return res.status(403).json({ error: 'আলেম উত্তর দেওয়ার অনুমতি আপনার অ্যাকাউন্টে সক্রিয় নয়।' });
    }

    const qId = String(req.params.id || '');
    if (!UUID_REGEX.test(qId)) return res.status(400).json({ error: 'অবৈধ প্রশ্ন আইডি।' });

    const parsed = scholarAnswerSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ উত্তর।' });
    }

    const existing = await db.select().from(scholarQuestions).where(eq(scholarQuestions.id, qId));
    if (existing.length === 0) return res.status(404).json({ error: 'প্রশ্ন পাওয়া যায়নি।' });

    const target = existing[0];
    let verifiedAnswerId: string | null = target.verifiedAnswerId || null;

    if (parsed.data.promoteToFaq) {
      const qNorm = normalizeQuestionText(target.question);
      const [faq] = await db
        .insert(verifiedAnswers)
        .values({
          questionNorm: qNorm,
          questionDisplay: target.question,
          madhhab: target.madhhab,
          topic: parsed.data.topic || 'general',
          shortAnswer: parsed.data.scholarAnswer.slice(0, 1200),
          detailedAnswer: parsed.data.scholarReferences || null,
          evidencePassageIds: parsed.data.evidencePassageIds || [],
          scholarsViews: [],
          cautions: parsed.data.cautions || [],
          verifiedByAccountId: authUser.userId,
          isActive: true,
        })
        .returning();
      verifiedAnswerId = faq.id;
      await invalidateQaCacheForQuestion(qNorm);
    }

    const [updated] = await db
      .update(scholarQuestions)
      .set({
        status: 'answered',
        answeredByAccountId: authUser.userId,
        scholarAnswer: parsed.data.scholarAnswer,
        scholarReferences: parsed.data.scholarReferences || null,
        verifiedAnswerId,
        answeredAt: new Date(),
      })
      .where(eq(scholarQuestions.id, qId))
      .returning();

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 4. ADMIN KNOWLEDGE BASE, DOMAINS, FEEDBACK QUEUE & METRICS
// ==========================================

islamicQaRouter.get('/admin/qa/sources', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const sources = await db.select().from(islamicSources).orderBy(asc(islamicSources.trustTier), desc(islamicSources.createdAt));
    const counts = await db
      .select({
        sourceId: islamicPassages.sourceId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(islamicPassages)
      .groupBy(islamicPassages.sourceId);
    const countMap = new Map(counts.map((c) => [c.sourceId, c.cnt]));

    res.json(
      sources.map((s) => ({
        ...s,
        passageCount: countMap.get(s.id) ?? 0,
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/admin/qa/sources', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const title = String(req.body?.title || '').trim();
    const type = String(req.body?.type || 'fiqh').trim();
    const license = String(req.body?.license || '').trim();
    if (!title || !license) {
      return res.status(400).json({ error: 'উৎসের নাম এবং লাইসেন্স উল্লেখ করা বাধ্যতামূলক।' });
    }

    const [created] = await db
      .insert(islamicSources)
      .values({
        title,
        titleBn: req.body?.titleBn ? String(req.body.titleBn).trim() : null,
        type,
        author: req.body?.author ? String(req.body.author).trim() : null,
        madhhab: req.body?.madhhab ? String(req.body.madhhab).trim() : 'all',
        language: req.body?.language ? String(req.body.language).trim() : 'bn',
        license,
        url: req.body?.url ? String(req.body.url).trim() : null,
        trustTier: Number(req.body?.trustTier) || 2,
        isActive: req.body?.isActive !== false,
      })
      .returning();

    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.put('/admin/qa/sources/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid source ID' });

    const updates: Record<string, any> = {};
    if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);
    if (req.body?.trustTier !== undefined) updates.trustTier = Number(req.body.trustTier) || 2;
    if (req.body?.titleBn !== undefined) updates.titleBn = req.body.titleBn;
    if (req.body?.license !== undefined && String(req.body.license).trim()) updates.license = String(req.body.license).trim();

    const [updated] = await db.update(islamicSources).set(updates).where(eq(islamicSources.id, id)).returning();
    if (!updated) return res.status(404).json({ error: 'Source not found' });
    await invalidateQaCacheForQuestion();
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.delete('/admin/qa/sources/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid source ID' });

    await db.delete(islamicSources).where(eq(islamicSources.id, id));
    await invalidateQaCacheForQuestion();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.get('/admin/qa/passages', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const sourceId = String(req.query.sourceId || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = await db
      .select({
        id: islamicPassages.id,
        sourceId: islamicPassages.sourceId,
        sourceTitle: islamicSources.titleBn,
        sourceType: islamicSources.type,
        trustTier: islamicSources.trustTier,
        ref: islamicPassages.ref,
        book: islamicPassages.book,
        number: islamicPassages.number,
        grade: islamicPassages.grade,
        narrator: islamicPassages.narrator,
        arabicText: islamicPassages.arabicText,
        banglaText: islamicPassages.banglaText,
        topicTags: islamicPassages.topicTags,
        keywords: islamicPassages.keywords,
        sourceUrl: islamicPassages.sourceUrl,
        createdAt: islamicPassages.createdAt,
      })
      .from(islamicPassages)
      .innerJoin(islamicSources, eq(islamicPassages.sourceId, islamicSources.id))
      .orderBy(desc(islamicPassages.createdAt))
      .limit(200);

    const filtered = rows.filter((r) => {
      if (sourceId && UUID_REGEX.test(sourceId) && r.sourceId !== sourceId) return false;
      if (q) {
        return (
          r.ref.toLowerCase().includes(q) ||
          r.banglaText.toLowerCase().includes(q) ||
          (r.keywords || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    res.json(filtered);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/admin/qa/passages', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const sourceId = String(req.body?.sourceId || '').trim();
    const ref = String(req.body?.ref || '').trim();
    const banglaText = String(req.body?.banglaText || '').trim();

    if (!UUID_REGEX.test(sourceId) || !ref || !banglaText) {
      return res.status(400).json({ error: 'উৎস, রেফারেন্স এবং বাংলা পাঠ্য আবশ্যক।' });
    }

    const [created] = await db
      .insert(islamicPassages)
      .values({
        sourceId,
        ref,
        book: req.body?.book ? String(req.body.book).trim() : null,
        number: req.body?.number ? String(req.body.number).trim() : null,
        grade: req.body?.grade ? String(req.body.grade).trim() : null,
        narrator: req.body?.narrator ? String(req.body.narrator).trim() : null,
        arabicText: req.body?.arabicText ? String(req.body.arabicText).trim() : null,
        banglaText,
        topicTags: Array.isArray(req.body?.topicTags) ? req.body.topicTags : [],
        keywords: req.body?.keywords ? String(req.body.keywords).trim() : null,
        sourceUrl: req.body?.sourceUrl ? String(req.body.sourceUrl).trim() : null,
      })
      .returning();

    await invalidateQaCacheForQuestion();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.delete('/admin/qa/passages/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid passage ID' });

    await db.delete(islamicPassages).where(eq(islamicPassages.id, id));
    await invalidateQaCacheForQuestion();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin PDF/TXT/Text Document Ingestion -> splits & indexes into islamicPassages
islamicQaRouter.post(
  '/admin/qa/upload-document',
  docUpload.single('file'),
  async (req, res) => {
    try {
      await ensureAiTables();
      const authUser = await resolveAuthUser(req);
      if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
      if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

      const title = String(req.body?.title || req.file?.originalname || '').trim();
      const license = String(req.body?.license || 'Kotbari Curated Document').trim();
      const type = String(req.body?.type || 'custom_doc').trim();
      const madhhab = req.body?.madhhab ? String(req.body.madhhab).trim() : 'hanafi';
      const topicTag = String(req.body?.topicTag || 'general').trim();
      const rawBodyText = String(req.body?.text || '').trim();

      if (!title) {
        return res.status(400).json({ error: 'ডকুমেন্টের শিরোনাম লিখুন।' });
      }

      let extractedText = rawBodyText;
      if (req.file) {
        const isPdf =
          req.file.mimetype === 'application/pdf' ||
          /\.pdf$/i.test(req.file.originalname || '');
        if (isPdf) {
          // Extract structured text from PDF cleanly via Gemini document support
          const ai = getAiClient();
          const model = getModelChain('fast')[0] || 'gemini-3.5-flash-lite';
          const resp = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType: 'application/pdf',
                      data: req.file.buffer.toString('base64'),
                    },
                  },
                  {
                    text: 'Extract the clean readable Bengali/Arabic/English text sections from this Islamic document. Preserve paragraph breaks. Output plain text only.',
                  },
                ],
              },
            ],
          });
          extractedText = (resp.text || '').trim();
        } else {
          extractedText = req.file.buffer.toString('utf-8').trim();
        }
      }

      if (!extractedText) {
        return res.status(400).json({ error: 'ডকুমেন্ট থেকে কোনো পাঠ্য পাওয়া যায়নি।' });
      }

      const chunks = splitDocumentIntoPassages(extractedText, 750);
      if (chunks.length === 0) {
        return res.status(400).json({ error: 'ডকুমেন্টে পাঠ্য খণ্ড তৈরি করা যায়নি।' });
      }

      const [source] = await db
        .insert(islamicSources)
        .values({
          title,
          titleBn: title,
          type,
          author: authUser.username,
          madhhab,
          language: 'bn',
          license,
          trustTier: 3,
          isActive: true,
        })
        .returning();

      let insertedCount = 0;
      for (let i = 0; i < chunks.length; i++) {
        await db.insert(islamicPassages).values({
          sourceId: source.id,
          ref: `${title} — অংশ ${i + 1}`,
          book: title,
          number: String(i + 1),
          grade: 'সংকলিত নথি',
          banglaText: chunks[i],
          topicTags: [topicTag],
          keywords: title,
        });
        insertedCount++;
      }

      await invalidateQaCacheForQuestion();
      res.status(201).json({ source, insertedPassages: insertedCount });
    } catch (err: any) {
      console.error('[KB Upload Document Error]', err);
      res.status(500).json({ error: err?.message || 'ডকুমেন্ট প্রক্রিয়াকরণে সমস্যা হয়েছে।' });
    }
  }
);

// Trusted Domains CRUD
islamicQaRouter.get('/admin/qa/domains', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const rows = await db.select().from(trustedDomains).orderBy(asc(trustedDomains.trustTier), asc(trustedDomains.domain));
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/admin/qa/domains', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const rawDomain = String(req.body?.domain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];
    const labelBn = String(req.body?.labelBn || rawDomain).trim();
    if (!rawDomain || !rawDomain.includes('.')) {
      return res.status(400).json({ error: 'সঠিক ডোমেইন লিখুন (যেমন: alkawsar.com)।' });
    }

    const [created] = await db
      .insert(trustedDomains)
      .values({
        domain: rawDomain,
        labelBn,
        madhhab: req.body?.madhhab ? String(req.body.madhhab).trim() : 'all',
        trustTier: Number(req.body?.trustTier) || 2,
        notes: req.body?.notes ? String(req.body.notes).trim() : null,
        isActive: true,
      })
      .returning();

    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.put('/admin/qa/domains/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid domain ID' });

    const [updated] = await db
      .update(trustedDomains)
      .set({
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined,
        trustTier: req.body?.trustTier !== undefined ? Number(req.body.trustTier) : undefined,
      })
      .where(eq(trustedDomains.id, id))
      .returning();

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.delete('/admin/qa/domains/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid domain ID' });

    await db.delete(trustedDomains).where(eq(trustedDomains.id, id));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Feedback Wrong-Report Queue (Admin sees ONLY reported message + question, never unrelated thread messages!)
islamicQaRouter.get('/admin/qa/feedback-queue', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const rows = await db
      .select({
        id: qaFeedback.id,
        messageId: qaFeedback.messageId,
        rating: qaFeedback.rating,
        reason: qaFeedback.reason,
        reportedWrong: qaFeedback.reportedWrong,
        resolved: qaFeedback.resolved,
        createdAt: qaFeedback.createdAt,
        content: qaMessages.content,
        payload: qaMessages.payload,
      })
      .from(qaFeedback)
      .innerJoin(qaMessages, eq(qaFeedback.messageId, qaMessages.id))
      .where(eq(qaFeedback.reportedWrong, true))
      .orderBy(asc(qaFeedback.resolved), desc(qaFeedback.createdAt))
      .limit(100);

    res.json(
      rows.map((r) => ({
        id: r.id,
        messageId: r.messageId,
        rating: r.rating,
        reason: r.reason,
        reportedWrong: r.reportedWrong,
        resolved: r.resolved,
        question: (r.payload as any)?.question || '—',
        shortAnswer: r.content,
        createdAt: r.createdAt,
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/admin/qa/feedback-queue/:id/resolve', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid ID' });

    const [updated] = await db
      .update(qaFeedback)
      .set({ resolved: true, resolvedBy: authUser.userId })
      .where(eq(qaFeedback.id, id))
      .returning();

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Verified Answers CRUD
islamicQaRouter.get('/admin/qa/verified-answers', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const rows = await db.select().from(verifiedAnswers).orderBy(desc(verifiedAnswers.updatedAt));
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/admin/qa/verified-answers', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (!canAnswerScholarQuestions(authUser)) return res.status(403).json({ error: 'অনুমতি নেই।' });

    const questionDisplay = String(req.body?.questionDisplay || '').trim();
    const shortAnswer = String(req.body?.shortAnswer || '').trim();
    if (!questionDisplay || !shortAnswer) {
      return res.status(400).json({ error: 'প্রশ্ন এবং যাচাইকৃত উত্তর আবশ্যক।' });
    }
    const questionNorm = normalizeQuestionText(questionDisplay);

    const [created] = await db
      .insert(verifiedAnswers)
      .values({
        questionNorm,
        questionDisplay,
        madhhab: String(req.body?.madhhab || 'hanafi'),
        topic: String(req.body?.topic || 'general'),
        shortAnswer,
        detailedAnswer: req.body?.detailedAnswer ? String(req.body.detailedAnswer).trim() : null,
        evidencePassageIds: Array.isArray(req.body?.evidencePassageIds) ? req.body.evidencePassageIds : [],
        cautions: Array.isArray(req.body?.cautions) ? req.body.cautions : [],
        verifiedByAccountId: authUser.userId,
        isActive: true,
      })
      .returning();

    await invalidateQaCacheForQuestion(questionNorm);
    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.delete('/admin/qa/verified-answers/:id', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid ID' });

    await db.delete(verifiedAnswers).where(eq(verifiedAnswers.id, id));
    await invalidateQaCacheForQuestion();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/admin/qa/cache/clear', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    await invalidateQaCacheForQuestion();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Usage, Cost & Latency Metrics
islamicQaRouter.get('/admin/qa/metrics', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const [usageAgg] = await db
      .select({
        totalQuestions: sql<number>`count(*)::int`,
        quickCount: sql<number>`count(*) filter (where ${qaUsageLogs.mode} = 'quick')::int`,
        deepCount: sql<number>`count(*) filter (where ${qaUsageLogs.mode} = 'deep')::int`,
        cacheHitCount: sql<number>`count(*) filter (where ${qaUsageLogs.fromCache} = true)::int`,
        avgLatencyMs: sql<number>`coalesce(round(avg(${qaUsageLogs.latencyMs})), 0)::int`,
      })
      .from(qaUsageLogs);

    const [openScholarAgg] = await db
      .select({ cnt: sql<number>`count(*) filter (where ${scholarQuestions.status} = 'open')::int` })
      .from(scholarQuestions);
    const [wrongAgg] = await db
      .select({ cnt: sql<number>`count(*) filter (where ${qaFeedback.reportedWrong} = true and ${qaFeedback.resolved} = false)::int` })
      .from(qaFeedback);
    const [srcAgg] = await db.select({ cnt: sql<number>`count(*)::int` }).from(islamicSources);
    const [pasAgg] = await db.select({ cnt: sql<number>`count(*)::int` }).from(islamicPassages);
    const [faqAgg] = await db.select({ cnt: sql<number>`count(*)::int` }).from(verifiedAnswers);

    const currentMonth = getDhakaDateStr(0).slice(0, 7);
    const brandRows = await db.select().from(brandingSettings).where(eq(brandingSettings.id, 1));
    const b = brandRows[0];
    const monthlySearchCount =
      b?.islamicQaSearchMonth === currentMonth ? (b?.islamicQaSearchMonthlyCount ?? 0) : 0;

    res.json({
      totalQuestions: usageAgg?.totalQuestions ?? 0,
      quickCount: usageAgg?.quickCount ?? 0,
      deepCount: usageAgg?.deepCount ?? 0,
      cacheHitCount: usageAgg?.cacheHitCount ?? 0,
      avgLatencyMs: usageAgg?.avgLatencyMs ?? 0,
      monthlySearchCount,
      monthlySearchLimit: b?.islamicQaSearchMonthlyLimit ?? 4000,
      currentMonth,
      openScholarQuestions: openScholarAgg?.cnt ?? 0,
      unresolvedWrongReports: wrongAgg?.cnt ?? 0,
      totalSources: srcAgg?.cnt ?? 0,
      totalPassages: pasAgg?.cnt ?? 0,
      verifiedFaqCount: faqAgg?.cnt ?? 0,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. SHARED MEMBER + ADMIN KNOWLEDGE BASE ENDPOINTS (/qa/kb/*)
// ==========================================

async function requireQaFeatureUser(req: any, res: any) {
  await ensureAiTables();
  const authUser = await resolveAuthUser(req);
  if (!authUser) {
    res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    return null;
  }
  const flags = await getPortalFeatureFlags();
  if (!flags.featureIslamicQa && authUser.role !== 'admin') {
    res.status(403).json({ error: 'জ্ঞানভান্ডার ও প্রশ্নোত্তর ফিচারটি বর্তমানে বন্ধ রয়েছে।' });
    return null;
  }
  return authUser;
}

islamicQaRouter.post('/qa/kb/sources', async (req, res) => {
  try {
    const authUser = await requireQaFeatureUser(req, res);
    if (!authUser) return;

    const title = String(req.body?.title || '').trim();
    const type = String(req.body?.type || 'fiqh').trim();
    const license = String(req.body?.license || 'Kotbari Member Contribution').trim();
    if (!title || !license) {
      return res.status(400).json({ error: 'উৎসের নাম এবং লাইসেন্স উল্লেখ করা বাধ্যতামূলক।' });
    }

    const [created] = await db
      .insert(islamicSources)
      .values({
        title,
        titleBn: req.body?.titleBn ? String(req.body.titleBn).trim() : title,
        type,
        author: authUser.username,
        madhhab: req.body?.madhhab ? String(req.body.madhhab).trim() : 'all',
        language: req.body?.language ? String(req.body.language).trim() : 'bn',
        license,
        url: req.body?.url ? String(req.body.url).trim() : null,
        trustTier: authUser.role === 'admin' ? Number(req.body?.trustTier) || 2 : 3,
        isActive: req.body?.isActive !== false,
      })
      .returning();

    await invalidateQaCacheForQuestion();
    res.status(201).json({ ...created, passageCount: 0, isMine: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.put('/qa/kb/sources/:id', async (req, res) => {
  try {
    const authUser = await requireQaFeatureUser(req, res);
    if (!authUser) return;

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid source ID' });

    const existing = await db.select().from(islamicSources).where(eq(islamicSources.id, id));
    if (existing.length === 0) return res.status(404).json({ error: 'উৎস পাওয়া যায়নি।' });
    if (authUser.role !== 'admin' && existing[0].author !== authUser.username) {
      return res.status(403).json({ error: 'কেবল আপনার নিজের যুক্ত করা উৎস পরিবর্তন করতে পারবেন।' });
    }

    const updates: Record<string, any> = {};
    if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);
    if (req.body?.titleBn !== undefined) updates.titleBn = req.body.titleBn;
    if (authUser.role === 'admin' && req.body?.trustTier !== undefined) {
      updates.trustTier = Number(req.body.trustTier) || 2;
    }

    const [updated] = await db.update(islamicSources).set(updates).where(eq(islamicSources.id, id)).returning();
    await invalidateQaCacheForQuestion();
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.delete('/qa/kb/sources/:id', async (req, res) => {
  try {
    const authUser = await requireQaFeatureUser(req, res);
    if (!authUser) return;

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid source ID' });

    const existing = await db.select().from(islamicSources).where(eq(islamicSources.id, id));
    if (existing.length === 0) return res.status(404).json({ error: 'উৎস পাওয়া যায়নি।' });
    if (authUser.role !== 'admin' && existing[0].author !== authUser.username) {
      return res.status(403).json({ error: 'কেবল আপনার নিজের যুক্ত করা উৎস মুছতে পারবেন।' });
    }

    await db.delete(islamicSources).where(eq(islamicSources.id, id));
    await invalidateQaCacheForQuestion();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/qa/kb/passages', async (req, res) => {
  try {
    const authUser = await requireQaFeatureUser(req, res);
    if (!authUser) return;

    let sourceId = String(req.body?.sourceId || '').trim();
    const ref = String(req.body?.ref || '').trim();
    const banglaText = String(req.body?.banglaText || '').trim();

    if (!ref || !banglaText) {
      return res.status(400).json({ error: 'রেফারেন্স এবং বাংলা পাঠ্য আবশ্যক।' });
    }

    if (!UUID_REGEX.test(sourceId)) {
      const existingPersonal = await db
        .select()
        .from(islamicSources)
        .where(eq(islamicSources.author, authUser.username))
        .limit(1);
      if (existingPersonal.length > 0) {
        sourceId = existingPersonal[0].id;
      } else {
        const [createdSrc] = await db
          .insert(islamicSources)
          .values({
            title: `${authUser.username} Notes`,
            titleBn: `${authUser.username} সংকলিত নোট`,
            type: 'custom_doc',
            author: authUser.username,
            madhhab: 'hanafi',
            language: 'bn',
            license: 'Kotbari Member Contribution',
            trustTier: 3,
            isActive: true,
          })
          .returning();
        sourceId = createdSrc.id;
      }
    }

    const [created] = await db
      .insert(islamicPassages)
      .values({
        sourceId,
        ref,
        book: req.body?.book ? String(req.body.book).trim() : null,
        number: req.body?.number ? String(req.body.number).trim() : null,
        grade: req.body?.grade ? String(req.body.grade).trim() : null,
        narrator: req.body?.narrator ? String(req.body.narrator).trim() : null,
        arabicText: req.body?.arabicText ? String(req.body.arabicText).trim() : null,
        banglaText,
        topicTags: Array.isArray(req.body?.topicTags) ? req.body.topicTags : [],
        keywords: req.body?.keywords ? String(req.body.keywords).trim() : null,
        sourceUrl: req.body?.sourceUrl ? String(req.body.sourceUrl).trim() : null,
      })
      .returning();

    await invalidateQaCacheForQuestion();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.delete('/qa/kb/passages/:id', async (req, res) => {
  try {
    const authUser = await requireQaFeatureUser(req, res);
    if (!authUser) return;

    const id = String(req.params.id || '');
    if (!UUID_REGEX.test(id)) return res.status(400).json({ error: 'Invalid passage ID' });

    const existing = await db
      .select({ id: islamicPassages.id, sourceAuthor: islamicSources.author })
      .from(islamicPassages)
      .innerJoin(islamicSources, eq(islamicPassages.sourceId, islamicSources.id))
      .where(eq(islamicPassages.id, id));
    if (existing.length === 0) return res.status(404).json({ error: 'প্যাসেজ পাওয়া যায়নি।' });
    if (authUser.role !== 'admin' && existing[0].sourceAuthor !== authUser.username) {
      return res.status(403).json({ error: 'কেবল আপনার নিজের যুক্ত করা প্যাসেজ মুছতে পারবেন।' });
    }

    await db.delete(islamicPassages).where(eq(islamicPassages.id, id));
    await invalidateQaCacheForQuestion();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post(
  '/qa/kb/upload-document',
  docUpload.single('file'),
  async (req, res) => {
    try {
      const authUser = await requireQaFeatureUser(req, res);
      if (!authUser) return;

      const title = String(req.body?.title || req.file?.originalname || '').trim();
      const license = String(req.body?.license || 'Kotbari Curated Document').trim();
      const type = String(req.body?.type || 'custom_doc').trim();
      const madhhab = req.body?.madhhab ? String(req.body.madhhab).trim() : 'hanafi';
      const topicTag = String(req.body?.topicTag || 'general').trim();
      const rawBodyText = String(req.body?.text || '').trim();

      if (!title) {
        return res.status(400).json({ error: 'ডকুমেন্টের শিরোনাম লিখুন।' });
      }

      let extractedText = rawBodyText;
      if (req.file) {
        const isPdf =
          req.file.mimetype === 'application/pdf' ||
          /\.pdf$/i.test(req.file.originalname || '');
        if (isPdf) {
          const ai = getAiClient();
          const chain = getModelChain('fast');
          const model = chain[0] || 'gemini-3.1-flash-lite';
          const resp = await Promise.race([
            ai.models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      inlineData: {
                        mimeType: 'application/pdf',
                        data: req.file.buffer.toString('base64'),
                      },
                    },
                    {
                      text: 'Extract the clean readable Bengali/Arabic/English text sections from this Islamic document. Preserve paragraph breaks. Output plain text only.',
                    },
                  ],
                },
              ],
            }),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error('PDF প্রক্রিয়াকরণের সময়সীমা অতিক্রম করেছে।')), 18000)),
          ]);
          extractedText = (resp.text || '').trim();
        } else {
          extractedText = req.file.buffer.toString('utf-8').trim();
        }
      }

      if (!extractedText) {
        return res.status(400).json({ error: 'ডকুমেন্ট থেকে কোনো পাঠ্য পাওয়া যায়নি।' });
      }

      const chunks = splitDocumentIntoPassages(extractedText, 750);
      if (chunks.length === 0) {
        return res.status(400).json({ error: 'ডকুমেন্টে পাঠ্য খণ্ড তৈরি করা যায়নি।' });
      }

      const [source] = await db
        .insert(islamicSources)
        .values({
          title,
          titleBn: title,
          type,
          author: authUser.username,
          madhhab,
          language: 'bn',
          license,
          trustTier: 3,
          isActive: true,
        })
        .returning();

      let insertedCount = 0;
      for (let i = 0; i < chunks.length; i++) {
        await db.insert(islamicPassages).values({
          sourceId: source.id,
          ref: `${title} — অংশ ${i + 1}`,
          book: title,
          number: String(i + 1),
          grade: 'সংকলিত নথি',
          banglaText: chunks[i],
          topicTags: [topicTag],
          keywords: title,
        });
        insertedCount++;
      }

      await invalidateQaCacheForQuestion();
      res.status(201).json({ source, insertedPassages: insertedCount });
    } catch (err: any) {
      console.error('[Shared KB Upload Document Error]', err);
      res.status(500).json({ error: err?.message || 'ডকুমেন্ট প্রক্রিয়াকরণে সমস্যা হয়েছে।' });
    }
  }
);

islamicQaRouter.post('/qa/kb/domains', async (req, res) => {
  try {
    const authUser = await requireQaFeatureUser(req, res);
    if (!authUser) return;

    const rawDomain = String(req.body?.domain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];
    const labelBn = String(req.body?.labelBn || rawDomain).trim();
    if (!rawDomain || !rawDomain.includes('.')) {
      return res.status(400).json({ error: 'সঠিক ডোমেইন লিখুন (যেমন: alkawsar.com)।' });
    }

    const [created] = await db
      .insert(trustedDomains)
      .values({
        domain: rawDomain,
        labelBn,
        madhhab: req.body?.madhhab ? String(req.body.madhhab).trim() : 'all',
        trustTier: authUser.role === 'admin' ? Number(req.body?.trustTier) || 2 : 3,
        notes: req.body?.notes ? String(req.body.notes).trim() : `যোগ করেছেন: ${authUser.username}`,
        isActive: true,
      })
      .returning();

    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

islamicQaRouter.post('/qa/kb/cache/clear', async (req, res) => {
  try {
    const authUser = await requireQaFeatureUser(req, res);
    if (!authUser) return;
    await invalidateQaCacheForQuestion();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
