import { Router } from 'express';
import { db, ensureAiTables } from '../db/db';
import {
  contacts,
  memberAccounts,
  memberAssignments,
  trackerItems,
  contactAmalRecords,
  personDuplicateFlags,
  circleAuditLog,
  followUps,
  observations,
  memberDailyReports,
  careSnapshots,
} from '../db/schema';
import { eq, and, desc, asc, inArray } from 'drizzle-orm';
import {
  resolveAuthUser,
  getPortalFeatureFlags,
  canAccessContact,
  canMemberAddPeople,
  getConsentedSelfReportForAdmin,
  type ResolvedAuthUser,
} from './accessControl';
import {
  UUID_REGEX,
  circleAddLimiter,
  circlePersonCreateSchema,
  circlePersonUpdateSchema,
  circleAmalUpsertSchema,
  circleRemoveSchema,
  circleFollowupCreateSchema,
  circleTransferSchema,
  duplicateResolveSchema,
  aiLimiter,
} from './securityMiddleware';
import { normalizeBdPhone, sanitizePlainText, isLikelySamePersonName } from './circleUtils';
import { getDhakaDateStr, toBanglaDigits } from './dhakaTime';
import { recomputeCareForContact } from './careRadar';
import { analyzeVoiceForCirclePerson } from './ai';

export const circleRouter = Router();

async function logCircleAudit(
  accountId: string | null,
  action: string,
  contactId: string | null,
  meta: Record<string, any> = {}
) {
  try {
    await db.insert(circleAuditLog).values({
      accountId,
      action,
      contactId,
      meta,
    });
  } catch {
    // non-fatal
  }
}

async function getCircleTrackerItems() {
  const all = await db
    .select()
    .from(trackerItems)
    .where(eq(trackerItems.isActive, true))
    .orderBy(asc(trackerItems.displayOrder), asc(trackerItems.createdAt));
  return all.filter((it) => (it.audience || 'both') !== 'self');
}

function getEffectiveMaxPeople(
  authUser: ResolvedAuthUser,
  flags: { maxPeoplePerMember: number }
): number {
  const customLimit = authUser.permissions?.maxPeopleLimit;
  if (typeof customLimit === 'number' && Number.isFinite(customLimit) && customLimit >= 1) {
    return Math.round(customLimit);
  }
  return flags.maxPeoplePerMember || 50;
}

async function getActiveSupervisedContacts(authUser: ResolvedAuthUser) {
  const [assignRows, allContacts] = await Promise.all([
    db
      .select()
      .from(memberAssignments)
      .where(eq(memberAssignments.responsibleAccountId, authUser.userId)),
    db.select().from(contacts).orderBy(desc(contacts.updatedAt)),
  ]);
  const assignedIds = new Set(assignRows.map((a) => a.contactId));
  return allContacts.filter(
    (c) =>
      assignedIds.has(c.id) &&
      !c.removedBySupervisorAt &&
      c.id !== authUser.contactId
  );
}

function buildSoftCareStatus(
  person: { id: string; name: string; firstContactDate: string },
  amalRows: Array<typeof contactAmalRecords.$inferSelect>,
  fuRows: Array<typeof followUps.$inferSelect>,
  todayStr: string
): {
  careStatus: 'ok' | 'soon' | 'urgent';
  careHint: string | null;
  hasPendingFollowup: boolean;
  nextFollowupDate: string | null;
} {
  const openFu = fuRows.find((f) => !f.isCompleted);
  const overdueFu = fuRows.find((f) => !f.isCompleted && f.nextActionDate && f.nextActionDate < todayStr);
  const lastAmalDate = amalRows[0]?.recordDate || null;
  const lastFuDate = fuRows[0]?.date || null;
  const latestTouch = [lastAmalDate, lastFuDate, person.firstContactDate].filter(Boolean).sort().reverse()[0];

  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  const touchMs = latestTouch ? new Date(`${latestTouch}T00:00:00Z`).getTime() : todayMs;
  const daysSince = Math.max(0, Math.floor((todayMs - touchMs) / (1000 * 60 * 60 * 24)));

  if (overdueFu) {
    return {
      careStatus: 'urgent',
      careHint: 'নির্ধারিত ফলোআপ বাকি — খোঁজ নিন',
      hasPendingFollowup: true,
      nextFollowupDate: overdueFu.nextActionDate || null,
    };
  }
  if (daysSince >= 7) {
    return {
      careStatus: 'urgent',
      careHint: `${toBanglaDigits(daysSince)} দিন খোঁজ নেওয়া হয়নি`,
      hasPendingFollowup: Boolean(openFu),
      nextFollowupDate: openFu?.nextActionDate || null,
    };
  }
  if (daysSince >= 3 || !lastAmalDate) {
    return {
      careStatus: 'soon',
      careHint: !lastAmalDate
        ? 'প্রথম আমল রেকর্ড দিন'
        : `${toBanglaDigits(daysSince)} দিন আগে রেকর্ড হয়েছে`,
      hasPendingFollowup: Boolean(openFu),
      nextFollowupDate: openFu?.nextActionDate || null,
    };
  }
  return {
    careStatus: 'ok',
    careHint: 'নিয়মিত যোগাযোগ আছে',
    hasPendingFollowup: Boolean(openFu),
    nextFollowupDate: openFu?.nextActionDate || null,
  };
}

function buildGentleNextSteps(
  person: { name: string; phone?: string | null; area?: string | null; firstContactDate: string },
  amalRows: Array<typeof contactAmalRecords.$inferSelect>,
  fuRows: Array<typeof followUps.$inferSelect>,
  todayStr: string
): Array<{ title: string; detail: string; actionType: 'amal' | 'followup' }> {
  const steps: Array<{ title: string; detail: string; actionType: 'amal' | 'followup' }> = [];
  const todayRec = amalRows.find((r) => r.recordDate === todayStr);
  if (!todayRec) {
    steps.push({
      title: 'আজকের আমলের খোঁজ নিন',
      detail: `${person.name}-এর আজকের আমল এখনো রেকর্ড হয়নি — হালকা সালাম দিয়ে খোঁজ নিতে পারেন।`,
      actionType: 'amal',
    });
  }
  const openFu = fuRows.find((f) => !f.isCompleted);
  if (openFu) {
    steps.push({
      title: 'নির্ধারিত ফলোআপ সম্পন্ন করুন',
      detail: openFu.nextAction || openFu.topic || `${person.name}-এর সাথে নির্ধারিত যোগাযোগ।`,
      actionType: 'followup',
    });
  } else {
    const lastFu = fuRows[0]?.date;
    if (!lastFu) {
      steps.push({
        title: 'সৌজন্যমূলক প্রথম যোগাযোগ নোট রাখুন',
        detail: `${person.name}-এর সাথে সাম্প্রতিক কথাবার্তা বা দাওয়াতি আলোচনার ছোট নোট লিখে রাখুন।`,
        actionType: 'followup',
      });
    } else {
      steps.push({
        title: 'দ্বীনি প্রোগ্রাম বা মসজিদে সাক্ষাতের দাওয়াত',
        detail: `${person.name}-কে সহজ ভাষায় মসজিদ বা সাপ্তাহিক হালকায় অংশ নেওয়ার আন্তরিক আহ্বান জানাতে পারেন।`,
        actionType: 'followup',
      });
    }
  }
  return steps.slice(0, 3);
}

// ==========================================
// 1. MEMBER CIRCLE SUMMARY (/api/my-circle/summary)
// ==========================================
circleRouter.get('/my-circle/summary', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const flags = await getPortalFeatureFlags();
    const today = getDhakaDateStr(0);
    const weekStart = getDhakaDateStr(-6);

    const [people, circleItems] = await Promise.all([
      getActiveSupervisedContacts(authUser),
      getCircleTrackerItems(),
    ]);

    const personIds = people.map((p) => p.id);
    const [amalRows, fuRows] =
      personIds.length > 0
        ? await Promise.all([
            db
              .select()
              .from(contactAmalRecords)
              .where(inArray(contactAmalRecords.contactId, personIds))
              .orderBy(desc(contactAmalRecords.recordDate)),
            db
              .select()
              .from(followUps)
              .where(inArray(followUps.contactId, personIds))
              .orderBy(desc(followUps.date)),
          ])
        : [[], []];

    const amalByContact = new Map<string, typeof amalRows>();
    for (const r of amalRows) {
      const list = amalByContact.get(r.contactId) || [];
      list.push(r);
      amalByContact.set(r.contactId, list);
    }

    const fuByContact = new Map<string, typeof fuRows>();
    for (const f of fuRows) {
      const list = fuByContact.get(f.contactId) || [];
      list.push(f);
      fuByContact.set(f.contactId, list);
    }

    let activeThisWeek = 0;
    let pendingTodayAmal = 0;
    let pendingFollowups = 0;
    const reminders: Array<{ id: string; text: string; contactId?: string; kind: 'amal' | 'followup' }> = [];
    const gentleSuggestions: Array<{
      contactId: string;
      name: string;
      message: string;
      actionType: 'amal' | 'followup';
    }> = [];

    for (const p of people) {
      const pAmal = amalByContact.get(p.id) || [];
      const pFu = fuByContact.get(p.id) || [];
      const hasToday = pAmal.some((a) => a.recordDate === today);
      if (!hasToday) pendingTodayAmal++;

      const hasWeekActivity =
        pAmal.some((a) => a.recordDate >= weekStart) || pFu.some((f) => f.date >= weekStart);
      if (hasWeekActivity) activeThisWeek++;

      const soft = buildSoftCareStatus(p, pAmal, pFu, today);
      if (soft.hasPendingFollowup || soft.careStatus === 'urgent') {
        pendingFollowups++;
      }
      if (soft.careStatus !== 'ok' && gentleSuggestions.length < 3) {
        gentleSuggestions.push({
          contactId: p.id,
          name: p.name,
          message: soft.careHint || 'খোঁজ নেওয়ার সময় হয়েছে',
          actionType: !hasToday ? 'amal' : 'followup',
        });
      }

      if (soft.careStatus === 'urgent' && reminders.length < 4) {
        reminders.push({
          id: `fu_${p.id}`,
          contactId: p.id,
          kind: 'followup',
          text: `${p.name}-এর সাথে যোগাযোগ বা ফলোআপ বাকি আছে`,
        });
      }
    }

    if (pendingTodayAmal > 0) {
      reminders.unshift({
        id: 'today_amal_pending',
        kind: 'amal',
        text: `আজ ${toBanglaDigits(pendingTodayAmal)} জনের আমল রেকর্ড বাকি`,
      });
    }

    res.json({
      totalPeople: people.length,
      activeThisWeek,
      pendingTodayAmal,
      pendingFollowups,
      maxPeopleLimit: getEffectiveMaxPeople(authUser, flags),
      canAddPeople: canMemberAddPeople(authUser, flags),
      circleItemsCount: circleItems.length,
      reminders: reminders.slice(0, 4),
      gentleSuggestions,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. LIST & CREATE PEOPLE IN MY CIRCLE
// ==========================================
circleRouter.get('/my-circle', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const today = getDhakaDateStr(0);
    const weekStart = getDhakaDateStr(-6);

    const [people, circleItems] = await Promise.all([
      getActiveSupervisedContacts(authUser),
      getCircleTrackerItems(),
    ]);

    const personIds = people.map((p) => p.id);
    const [amalRows, fuRows] =
      personIds.length > 0
        ? await Promise.all([
            db
              .select()
              .from(contactAmalRecords)
              .where(inArray(contactAmalRecords.contactId, personIds))
              .orderBy(desc(contactAmalRecords.recordDate)),
            db
              .select()
              .from(followUps)
              .where(inArray(followUps.contactId, personIds))
              .orderBy(desc(followUps.date)),
          ])
        : [[], []];

    const amalByContact = new Map<string, typeof amalRows>();
    for (const r of amalRows) {
      const list = amalByContact.get(r.contactId) || [];
      list.push(r);
      amalByContact.set(r.contactId, list);
    }

    const fuByContact = new Map<string, typeof fuRows>();
    for (const f of fuRows) {
      const list = fuByContact.get(f.contactId) || [];
      list.push(f);
      fuByContact.set(f.contactId, list);
    }

    const totalItemsCount = Math.max(circleItems.length, 1);

    const cards = people.map((p) => {
      const pAmal = amalByContact.get(p.id) || [];
      const pFu = fuByContact.get(p.id) || [];
      const todayRec = pAmal.find((a) => a.recordDate === today);
      const todayDoneCount = todayRec ? (todayRec.items || []).filter((it) => it.done).length : 0;

      const weekRecs = pAmal.filter((a) => a.recordDate >= weekStart);
      let weekDone = 0;
      let weekSlots = 0;
      for (const r of weekRecs) {
        const its = r.items || [];
        weekDone += its.filter((i) => i.done).length;
        weekSlots += Math.max(its.length, totalItemsCount);
      }
      const weeklyCompletionPct = weekSlots > 0 ? Math.round((weekDone / weekSlots) * 100) : 0;
      const soft = buildSoftCareStatus(p, pAmal, pFu, today);

      return {
        id: p.id,
        name: p.name,
        phone: p.phone,
        area: p.area,
        relationshipLabel: p.relationshipLabel || null,
        reviewStatus: p.reviewStatus || 'approved',
        firstContactDate: p.firstContactDate,
        todayDoneCount,
        todayTotalCount: circleItems.length,
        lastRecordDate: pAmal[0]?.recordDate || null,
        lastFollowupDate: pFu[0]?.date || null,
        nextFollowupDate: soft.nextFollowupDate,
        hasPendingFollowup: soft.hasPendingFollowup,
        careStatus: soft.careStatus,
        careHint: soft.careHint,
        weeklyCompletionPct,
      };
    });

    res.json({
      items: circleItems,
      people: cards,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.post('/my-circle', circleAddLimiter, async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const flags = await getPortalFeatureFlags();
    if (!canMemberAddPeople(authUser, flags)) {
      return res.status(403).json({ error: 'আপনার অ্যাকাউন্টের জন্য নতুন সদস্য যোগ করার অনুমতি বর্তমানে বন্ধ আছে।' });
    }

    const parsed = circlePersonCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ তথ্য।' });
    }

    const activeList = await getActiveSupervisedContacts(authUser);
    const maxLimit = getEffectiveMaxPeople(authUser, flags);
    if (authUser.role !== 'admin' && activeList.length >= maxLimit) {
      return res.status(403).json({
        error: `আপনি সর্বোচ্চ ${toBanglaDigits(maxLimit)} জন সদস্য তত্ত্বাবধানে যোগ করতে পারবেন। সীমা বাড়াতে অ্যাডমিনের সাথে যোগাযোগ করুন।`,
      });
    }

    const cleanName = sanitizePlainText(parsed.data.name, 120);
    if (!cleanName) {
      return res.status(400).json({ error: 'সদস্যের নাম আবশ্যক।' });
    }
    const cleanPhone = parsed.data.phone ? sanitizePlainText(parsed.data.phone, 30) : null;
    const phoneNormalized = normalizeBdPhone(cleanPhone);
    const cleanArea = parsed.data.area ? sanitizePlainText(parsed.data.area, 120) : null;
    const cleanRel = parsed.data.relationshipLabel
      ? sanitizePlainText(parsed.data.relationshipLabel, 80)
      : null;
    const cleanNote = parsed.data.initialNote ? sanitizePlainText(parsed.data.initialNote, 1000) : null;
    const todayStr = getDhakaDateStr(0);

    const consentNote = `তত্ত্বাবধায়ক (${authUser.username}) নিশ্চিত করেছেন যে ব্যক্তি এ বিষয়ে অবগত ও অ্যাডমিন এই তথ্য দেখতে পাবেন (${todayStr})।`;
    const reviewStatus = flags.requireApprovalForMemberAdded && authUser.role !== 'admin' ? 'pending' : 'approved';

    // Check duplicate BEFORE returning (never leak other contacts' details!)
    const allExisting = await db.select().from(contacts);
    const duplicateMatches = allExisting.filter((c) => {
      if (c.id === authUser.contactId) return false;
      if (phoneNormalized && c.phoneNormalized && c.phoneNormalized === phoneNormalized) {
        return true;
      }
      return isLikelySamePersonName(cleanName, c.name);
    });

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
        priorityLevel: 'stable',
        categoryTags: [],
        createdByAccountId: authUser.userId,
        addedVia: authUser.role === 'admin' ? 'admin' : 'member',
        reviewStatus,
        consentNote,
      })
      .returning();

    const created = inserted[0];

    await db
      .insert(memberAssignments)
      .values({
        responsibleAccountId: authUser.userId,
        contactId: created.id,
        relation: authUser.role === 'responsible' ? 'responsible' : 'supervisor',
        isPrimary: true,
        source: 'self_added',
      })
      .onConflictDoNothing();

    if (cleanNote) {
      await db.insert(followUps).values({
        contactId: created.id,
        date: todayStr,
        topic: 'প্রাথমিক পরিচিতি নোট',
        response: cleanNote,
        isCompleted: true,
        completedAt: new Date(),
      });
    }

    let duplicateWarning: string | null = null;
    if (duplicateMatches.length > 0) {
      // Flag up to 2 most likely duplicates; return ONLY generic warning (no leakage!)
      for (const existingMatch of duplicateMatches.slice(0, 2)) {
        await db.insert(personDuplicateFlags).values({
          newContactId: created.id,
          existingContactId: existingMatch.id,
          requestedByAccountId: authUser.userId,
          status: 'open',
        });
      }
      duplicateWarning = 'এই ব্যক্তি আগে থেকেই তালিকায় থাকতে পারেন — অ্যাডমিনকে জানানো হয়েছে।';
    }

    await logCircleAudit(authUser.userId, 'add', created.id, {
      name: cleanName,
      hasPhone: Boolean(phoneNormalized),
      reviewStatus,
      duplicateFlagged: duplicateMatches.length > 0,
    });

    recomputeCareForContact(created.id, { allowAiRefinement: false }).catch(() => {});

    res.json({
      person: {
        id: created.id,
        name: created.name,
        phone: created.phone,
        area: created.area,
        relationshipLabel: created.relationshipLabel,
        reviewStatus: created.reviewStatus,
        firstContactDate: created.firstContactDate,
      },
      duplicateWarning,
      requiresApproval: reviewStatus === 'pending',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'নতুন সদস্য যোগ করতে সমস্যা হয়েছে।' });
  }
});

// ==========================================
// 3. VOICE ANALYSIS FOR CIRCLE PERSON (REVIEW BEFORE SAVE)
// ==========================================
circleRouter.post('/my-circle/analyze-voice', aiLimiter, async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });

    const contactId = String(req.body?.contactId || '').trim();
    const transcription = sanitizePlainText(req.body?.transcription, 2500);
    if (!UUID_REGEX.test(contactId)) {
      return res.status(400).json({ error: 'সঠিক সদস্য নির্বাচন করুন।' });
    }
    if (!transcription) {
      return res.status(400).json({ error: 'বিশ্লেষণের জন্য ভয়েস বা লেখা দিন।' });
    }

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'সদস্য পাওয়া যায়নি।' });
    if (!canAccessContact(authUser, contactRows[0])) {
      return res.status(403).json({ error: 'এই সদস্যের তথ্য দেখার অনুমতি নেই।' });
    }

    const items = await getCircleTrackerItems();
    const result = await analyzeVoiceForCirclePerson({
      personName: contactRows[0].name,
      transcription,
      trackerItems: items.map((i) => ({ key: i.key, banglaLabel: i.banglaLabel, group: i.group })),
    });

    // Strict review-confirm contract: NEVER write to DB here!
    res.json({
      contactId,
      personName: contactRows[0].name,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'ভয়েস বিশ্লেষণে সমস্যা হয়েছে।' });
  }
});

// ==========================================
// 4. PERSON DETAIL, LIMITED EDIT, SOFT REMOVE, AMAL, FOLLOW-UPS
// ==========================================
circleRouter.get('/my-circle/:contactId', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    if (!UUID_REGEX.test(req.params.contactId)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    const person = contactRows[0];

    if (!canAccessContact(authUser, person)) {
      return res.status(403).json({ error: 'এই ব্যক্তির তথ্য দেখার অনুমতি নেই।' });
    }

    const today = getDhakaDateStr(0);
    const monthStart = getDhakaDateStr(-29);
    const [circleItems, amalRows, fuRows] = await Promise.all([
      getCircleTrackerItems(),
      db
        .select()
        .from(contactAmalRecords)
        .where(eq(contactAmalRecords.contactId, person.id))
        .orderBy(desc(contactAmalRecords.recordDate))
        .limit(45),
      db
        .select()
        .from(followUps)
        .where(eq(followUps.contactId, person.id))
        .orderBy(desc(followUps.date), desc(followUps.createdAt))
        .limit(30),
    ]);

    const recentAmal = amalRows.filter((r) => r.recordDate >= monthStart);
    const soft = buildSoftCareStatus(person, amalRows, fuRows, today);
    const gentleSteps = buildGentleNextSteps(person, amalRows, fuRows, today);

    res.json({
      person: {
        id: person.id,
        name: person.name,
        phone: person.phone,
        area: person.area,
        relationshipLabel: person.relationshipLabel,
        reviewStatus: person.reviewStatus,
        firstContactDate: person.firstContactDate,
        careStatus: soft.careStatus,
        careHint: soft.careHint,
      },
      trackerItems: circleItems,
      amalRecords: recentAmal,
      followUps: fuRows,
      gentleSteps,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.put('/my-circle/:contactId', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    if (!UUID_REGEX.test(req.params.contactId)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    const existing = contactRows[0];
    if (!canAccessContact(authUser, existing)) {
      return res.status(403).json({ error: 'এই ব্যক্তির তথ্য সম্পাদনার অনুমতি নেই।' });
    }

    const parsed = circlePersonUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ তথ্য।' });
    }

    // Strict limited-field update (cannot finalize stage or assign categories directly)
    const updateData: Record<string, any> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) {
      const cleanName = sanitizePlainText(parsed.data.name, 120);
      if (!cleanName) return res.status(400).json({ error: 'নাম খালি রাখা যাবে না।' });
      updateData.name = cleanName;
    }
    if (parsed.data.phone !== undefined) {
      const cleanPhone = parsed.data.phone ? sanitizePlainText(parsed.data.phone, 30) : null;
      updateData.phone = cleanPhone || null;
      updateData.phoneNormalized = normalizeBdPhone(cleanPhone);
    }
    if (parsed.data.area !== undefined) {
      updateData.area = parsed.data.area ? sanitizePlainText(parsed.data.area, 120) : null;
    }
    if (parsed.data.relationshipLabel !== undefined) {
      updateData.relationshipLabel = parsed.data.relationshipLabel
        ? sanitizePlainText(parsed.data.relationshipLabel, 80)
        : null;
    }

    const updated = await db
      .update(contacts)
      .set(updateData)
      .where(eq(contacts.id, existing.id))
      .returning();

    const meta: Record<string, any> = {};
    if (parsed.data.suggestedCategory) {
      meta.suggestedCategory = sanitizePlainText(parsed.data.suggestedCategory, 120);
    }
    if (parsed.data.note) {
      const cleanNote = sanitizePlainText(parsed.data.note, 1000);
      if (cleanNote) {
        await db.insert(followUps).values({
          contactId: existing.id,
          date: getDhakaDateStr(0),
          topic: 'ব্যক্তিগত নোট',
          response: cleanNote,
          isCompleted: true,
          completedAt: new Date(),
        });
      }
    }

    await logCircleAudit(authUser.userId, 'edit', existing.id, meta);
    recomputeCareForContact(existing.id, { allowAiRefinement: false }).catch(() => {});

    res.json({
      id: updated[0].id,
      name: updated[0].name,
      phone: updated[0].phone,
      area: updated[0].area,
      relationshipLabel: updated[0].relationshipLabel,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.post('/my-circle/:contactId/remove', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    if (!UUID_REGEX.test(req.params.contactId)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    const existing = contactRows[0];

    if (!canAccessContact(authUser, existing) || existing.id === authUser.contactId) {
      return res.status(403).json({ error: 'এই ব্যক্তিকে তত্ত্বাবধান থেকে সরানোর অনুমতি নেই।' });
    }

    const parsed = circleRemoveSchema.safeParse(req.body ?? {});
    const reason = parsed.success && parsed.data.reason ? sanitizePlainText(parsed.data.reason, 300) : null;

    // Remove this supervisor's active assignment and mark soft-removed on contact so Admin is notified
    await db
      .delete(memberAssignments)
      .where(
        and(
          eq(memberAssignments.contactId, existing.id),
          eq(memberAssignments.responsibleAccountId, authUser.userId)
        )
      );

    const remainingAssignments = await db
      .select()
      .from(memberAssignments)
      .where(eq(memberAssignments.contactId, existing.id));

    if (remainingAssignments.length === 0) {
      await db
        .update(contacts)
        .set({
          removedBySupervisorAt: new Date(),
          removedReason: reason || 'তত্ত্বাবধায়ক তালিকা থেকে সরিয়েছেন — পুনঃঅ্যাসাইন প্রয়োজন',
          updatedAt: new Date(),
        })
        .where(eq(contacts.id, existing.id));
    }

    await logCircleAudit(authUser.userId, 'remove', existing.id, {
      reason,
      unassignedNow: remainingAssignments.length === 0,
      adminNotice: 'এই ব্যক্তি এখন তত্ত্বাবধায়কহীন — পুনঃঅ্যাসাইন করুন',
    });

    res.json({
      success: true,
      message: 'সদস্যকে আপনার তত্ত্বাবধান থেকে সরানো হয়েছে এবং অ্যাডমিনকে জানানো হয়েছে।',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.get('/my-circle/:contactId/amal', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    if (!UUID_REGEX.test(req.params.contactId)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    if (!canAccessContact(authUser, contactRows[0])) {
      return res.status(403).json({ error: 'অনুমতি নেই।' });
    }

    const today = getDhakaDateStr(0);
    const requestedDate = String(req.query.date || today);
    const recordDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : today;

    const [itemsList, existingRows] = await Promise.all([
      getCircleTrackerItems(),
      db
        .select()
        .from(contactAmalRecords)
        .where(
          and(
            eq(contactAmalRecords.contactId, req.params.contactId),
            eq(contactAmalRecords.recordDate, recordDate),
            eq(contactAmalRecords.recordedByAccountId, authUser.userId)
          )
        ),
    ]);

    res.json({
      recordDate,
      trackerItems: itemsList,
      record: existingRows[0] || null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.put('/my-circle/:contactId/amal', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    if (!UUID_REGEX.test(req.params.contactId)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    if (!canAccessContact(authUser, contactRows[0])) {
      return res.status(403).json({ error: 'এই ব্যক্তির আমল রেকর্ড করার অনুমতি নেই।' });
    }

    const parsed = circleAmalUpsertSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ আমল তথ্য।' });
    }

    const today = getDhakaDateStr(0);
    const minAllowedDate = getDhakaDateStr(-7);
    const recordDate = parsed.data.recordDate || today;
    if (recordDate > today || recordDate < minAllowedDate) {
      return res.status(400).json({ error: 'শুধুমাত্র আজ বা সর্বোচ্চ গত ৭ দিনের আমল রেকর্ড করা যাবে।' });
    }

    const cleanNote = parsed.data.note ? sanitizePlainText(parsed.data.note, 1000) : null;
    const validItems = await getCircleTrackerItems();
    const validKeySet = new Set(validItems.map((i) => i.key));
    const filteredItems = parsed.data.items.filter((it) => validKeySet.has(it.key));

    const existing = await db
      .select()
      .from(contactAmalRecords)
      .where(
        and(
          eq(contactAmalRecords.contactId, req.params.contactId),
          eq(contactAmalRecords.recordDate, recordDate),
          eq(contactAmalRecords.recordedByAccountId, authUser.userId)
        )
      );

    let saved;
    if (existing.length > 0) {
      const updated = await db
        .update(contactAmalRecords)
        .set({
          items: filteredItems,
          note: cleanNote,
          source: parsed.data.source || 'supervisor',
          updatedAt: new Date(),
        })
        .where(eq(contactAmalRecords.id, existing[0].id))
        .returning();
      saved = updated[0];
    } else {
      const inserted = await db
        .insert(contactAmalRecords)
        .values({
          contactId: req.params.contactId,
          recordedByAccountId: authUser.userId,
          recordDate,
          items: filteredItems,
          note: cleanNote,
          source: parsed.data.source || 'supervisor',
        })
        .returning();
      saved = inserted[0];
    }

    await logCircleAudit(authUser.userId, 'amal_record', req.params.contactId, {
      recordDate,
      doneCount: filteredItems.filter((i) => i.done).length,
      totalCount: filteredItems.length,
      source: parsed.data.source || 'supervisor',
    });

    recomputeCareForContact(req.params.contactId, { allowAiRefinement: false }).catch(() => {});

    res.json({ record: saved });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.get('/my-circle/:contactId/amal/summary', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    if (!UUID_REGEX.test(req.params.contactId)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    if (!canAccessContact(authUser, contactRows[0])) {
      return res.status(403).json({ error: 'অনুমতি নেই।' });
    }

    const range = req.query.range === 'month' ? 'month' : 'week';
    const daysBack = range === 'month' ? 30 : 7;
    const startDate = getDhakaDateStr(-(daysBack - 1));

    const [itemsList, records] = await Promise.all([
      getCircleTrackerItems(),
      db
        .select()
        .from(contactAmalRecords)
        .where(eq(contactAmalRecords.contactId, req.params.contactId))
        .orderBy(asc(contactAmalRecords.recordDate)),
    ]);

    const filtered = records.filter((r) => r.recordDate >= startDate);
    const totalItemPool = Math.max(itemsList.length, 1);

    const series = filtered.map((r) => {
      const done = (r.items || []).filter((i) => i.done).length;
      const total = Math.max((r.items || []).length, totalItemPool);
      return {
        date: r.recordDate,
        doneCount: done,
        totalCount: total,
        pct: Math.round((done / total) * 100),
        note: r.note || null,
        source: r.source,
      };
    });

    const avgPct =
      series.length > 0
        ? Math.round(series.reduce((s, d) => s + d.pct, 0) / series.length)
        : 0;

    res.json({
      range,
      daysRecorded: series.length,
      avgCompletionPct: avgPct,
      series,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.post('/my-circle/:contactId/follow-ups', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'অনুগ্রহ করে লগইন করুন।' });
    if (!UUID_REGEX.test(req.params.contactId)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.contactId));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    if (!canAccessContact(authUser, contactRows[0])) {
      return res.status(403).json({ error: 'এই ব্যক্তির ফলোআপ যোগ করার অনুমতি নেই।' });
    }

    const parsed = circleFollowupCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ তথ্য।' });
    }

    const todayStr = getDhakaDateStr(0);
    const created = await db
      .insert(followUps)
      .values({
        contactId: req.params.contactId,
        date: parsed.data.date || todayStr,
        topic: sanitizePlainText(parsed.data.topic, 500),
        response: parsed.data.response ? sanitizePlainText(parsed.data.response, 500) : null,
        nextAction: parsed.data.nextAction ? sanitizePlainText(parsed.data.nextAction, 300) : null,
        nextActionDate: parsed.data.nextActionDate ? parsed.data.nextActionDate : null,
        assignedTo: authUser.username,
        isCompleted: false,
      })
      .returning();

    await logCircleAudit(authUser.userId, 'edit', req.params.contactId, {
      followupId: created[0].id,
      nextActionDate: parsed.data.nextActionDate || null,
    });

    recomputeCareForContact(req.params.contactId, { allowAiRefinement: false }).catch(() => {});
    res.json(created[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. ADMIN / COORDINATOR CIRCLES & NETWORK ENDPOINTS
// ==========================================
circleRouter.get('/admin/circles', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin' && authUser.role !== 'responsible') {
      return res.status(403).json({ error: 'Admin or responsible access required' });
    }

    const today = getDhakaDateStr(0);
    const weekStart = getDhakaDateStr(-6);

    const [
      allAccounts,
      allContacts,
      allAssignments,
      allAmalRecords,
      allFollowups,
      allFlags,
      allAudit,
      allCareSnaps,
    ] = await Promise.all([
      db.select().from(memberAccounts).orderBy(asc(memberAccounts.username)),
      db.select().from(contacts),
      db.select().from(memberAssignments),
      db.select().from(contactAmalRecords).orderBy(desc(contactAmalRecords.recordDate)),
      db.select().from(followUps).orderBy(desc(followUps.date)),
      db.select().from(personDuplicateFlags).orderBy(desc(personDuplicateFlags.createdAt)),
      db.select().from(circleAuditLog).orderBy(desc(circleAuditLog.createdAt)).limit(100),
      db.select().from(careSnapshots),
    ]);

    const flags = await getPortalFeatureFlags();
    const contactMap = new Map(allContacts.map((c) => [c.id, c]));
    const accMap = new Map(allAccounts.map((a) => [a.id, a]));
    const snapMap = new Map(allCareSnaps.map((s) => [s.contactId, s]));

    // Helper: check if coordinator is allowed to inspect this supervisor
    const canSeeSupervisor = (acc: typeof allAccounts[number]) => {
      if (authUser.role === 'admin') return true;
      if (acc.id === authUser.userId) return true;
      return Boolean(acc.contactId && authUser.assignedContactIds.has(acc.contactId));
    };

    const amalByContact = new Map<string, typeof allAmalRecords>();
    for (const r of allAmalRecords) {
      const list = amalByContact.get(r.contactId) || [];
      list.push(r);
      amalByContact.set(r.contactId, list);
    }

    const fuByContact = new Map<string, typeof allFollowups>();
    for (const f of allFollowups) {
      const list = fuByContact.get(f.contactId) || [];
      list.push(f);
      fuByContact.set(f.contactId, list);
    }

    const supervisors = allAccounts
      .filter((acc) => acc.isActive && acc.role !== 'admin' && canSeeSupervisor(acc))
      .map((acc) => {
        const linked = acc.contactId ? contactMap.get(acc.contactId) : null;
        const myAssigns = allAssignments.filter((a) => a.responsibleAccountId === acc.id);
        const myContacts = myAssigns
          .map((a) => contactMap.get(a.contactId))
          .filter((c): c is NonNullable<typeof c> => Boolean(c && !c.removedBySupervisorAt && c.id !== acc.contactId));

        let activeThisWeek = 0;
        let pctSum = 0;
        let pctCount = 0;
        let needsFollowup = 0;
        let pendingApprovalCount = 0;
        let lastActivityAt: string | null = null;

        for (const c of myContacts) {
          if (c.reviewStatus === 'pending') pendingApprovalCount++;
          const cAmal = amalByContact.get(c.id) || [];
          const cFu = fuByContact.get(c.id) || [];
          const weekAmal = cAmal.filter((r) => r.recordDate >= weekStart);
          if (weekAmal.length > 0 || cFu.some((f) => f.date >= weekStart)) {
            activeThisWeek++;
          }
          for (const r of weekAmal) {
            const its = r.items || [];
            if (its.length > 0) {
              pctSum += Math.round((its.filter((i) => i.done).length / its.length) * 100);
              pctCount++;
            }
          }
          const latestTs = cAmal[0]?.updatedAt || cFu[0]?.createdAt || c.updatedAt;
          if (latestTs) {
            const iso = new Date(latestTs).toISOString();
            if (!lastActivityAt || iso > lastActivityAt) lastActivityAt = iso;
          }
          const snap = snapMap.get(c.id);
          const hasOverdue = cFu.some((f) => !f.isCompleted && f.nextActionDate && f.nextActionDate < today);
          if (snap?.urgency === 'urgent' || snap?.urgency === 'soon' || hasOverdue) {
            needsFollowup++;
          }
        }

        const perms = (acc.permissions || {}) as Record<string, any>;
        return {
          accountId: acc.id,
          username: acc.username,
          name: linked?.name || acc.username,
          role: acc.role,
          phone: linked?.phone || null,
          contactId: acc.contactId || null,
          supervisedCount: myContacts.length,
          activeThisWeekCount: activeThisWeek,
          avgCompletionPct: pctCount > 0 ? Math.round(pctSum / pctCount) : 0,
          needsFollowupCount: needsFollowup,
          pendingApprovalCount,
          lastActivityAt,
          canAddPeople: perms.addPeople !== false,
          maxPeopleLimit: typeof perms.maxPeopleLimit === 'number' ? perms.maxPeopleLimit : flags.maxPeoplePerMember,
        };
      });

    // Unassigned / soft-removed contacts & pending approvals & open duplicate flags (admin sees all)
    const activeAssignContactIds = new Set(allAssignments.map((a) => a.contactId));
    const unassignedRemoved =
      authUser.role === 'admin'
        ? allContacts
            .filter((c) => Boolean(c.removedBySupervisorAt) && !activeAssignContactIds.has(c.id))
            .map((c) => ({
              id: c.id,
              name: c.name,
              area: c.area,
              phone: c.phone,
              removedAt: c.removedBySupervisorAt,
              removedReason: c.removedReason,
              addedByName: c.createdByAccountId
                ? (accMap.get(c.createdByAccountId)?.username || 'সদস্য')
                : 'অ্যাডমিন',
            }))
        : [];

    const pendingApprovals =
      authUser.role === 'admin'
        ? allContacts
            .filter((c) => c.reviewStatus === 'pending' && !c.removedBySupervisorAt)
            .map((c) => {
              const creatorAcc = c.createdByAccountId ? accMap.get(c.createdByAccountId) : null;
              const creatorContact = creatorAcc?.contactId ? contactMap.get(creatorAcc.contactId) : null;
              return {
                id: c.id,
                name: c.name,
                phone: c.phone,
                area: c.area,
                relationshipLabel: c.relationshipLabel,
                addedByAccountId: c.createdByAccountId,
                addedByName: creatorContact?.name || creatorAcc?.username || 'সদস্য',
                createdAt: c.createdAt,
              };
            })
        : [];

    const openDuplicates =
      authUser.role === 'admin'
        ? allFlags
            .filter((f) => f.status === 'open')
            .map((f) => {
              const nc = contactMap.get(f.newContactId);
              const ec = contactMap.get(f.existingContactId);
              const reqAcc = accMap.get(f.requestedByAccountId);
              const reqLinked = reqAcc?.contactId ? contactMap.get(reqAcc.contactId) : null;
              const ecAssign = allAssignments.find((a) => a.contactId === f.existingContactId);
              const ecSup = ecAssign ? accMap.get(ecAssign.responsibleAccountId) : null;
              return {
                id: f.id,
                newContactId: f.newContactId,
                existingContactId: f.existingContactId,
                requestedByAccountId: f.requestedByAccountId,
                status: f.status,
                createdAt: f.createdAt,
                requestedByName: reqLinked?.name || reqAcc?.username || 'সদস্য',
                newContact: nc
                  ? { id: nc.id, name: nc.name, phone: nc.phone, area: nc.area, createdAt: nc.createdAt }
                  : null,
                existingContact: ec
                  ? {
                      id: ec.id,
                      name: ec.name,
                      phone: ec.phone,
                      area: ec.area,
                      supervisorName: ecSup?.username || 'অ্যাডমিন',
                    }
                  : null,
              };
            })
        : [];

    const newAdded7Days = allContacts.filter(
      (c) =>
        c.addedVia === 'member' &&
        !c.removedBySupervisorAt &&
        c.firstContactDate >= weekStart &&
        (authUser.role === 'admin' || canAccessContact(authUser, c))
    ).length;

    const totalSupervisedPeople = supervisors.reduce((sum, s) => sum + s.supervisedCount, 0);

    res.json({
      summary: {
        totalSupervisors: supervisors.filter((s) => s.supervisedCount > 0).length,
        totalAccounts: supervisors.length,
        totalSupervisedPeople,
        newAdded7Days,
        pendingApprovalsCount: pendingApprovals.length,
        openDuplicatesCount: openDuplicates.length,
        unassignedRemovedCount: unassignedRemoved.length,
      },
      supervisors,
      unassignedRemoved,
      pendingApprovals,
      openDuplicates,
      recentAudit: authUser.role === 'admin' ? allAudit.slice(0, 20) : [],
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.get('/admin/circles/:accountId', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (authUser.role !== 'admin' && authUser.role !== 'responsible') {
      return res.status(403).json({ error: 'Admin or responsible access required' });
    }
    if (!UUID_REGEX.test(req.params.accountId)) return res.status(404).json({ error: 'Not found' });

    const accRows = await db.select().from(memberAccounts).where(eq(memberAccounts.id, req.params.accountId));
    if (accRows.length === 0) return res.status(404).json({ error: 'Account not found' });
    const targetAcc = accRows[0];

    if (
      authUser.role === 'responsible' &&
      targetAcc.id !== authUser.userId &&
      (!targetAcc.contactId || !authUser.assignedContactIds.has(targetAcc.contactId))
    ) {
      return res.status(403).json({ error: 'এই তত্ত্বাবধায়কের তথ্য দেখার অনুমতি নেই।' });
    }

    const today = getDhakaDateStr(0);
    const weekStart = getDhakaDateStr(-6);
    const flags = await getPortalFeatureFlags();

    // (a) Own amal progress STRICTLY gated by existing monitoring consent!
    const linkedContact = targetAcc.contactId
      ? (await db.select().from(contacts).where(eq(contacts.id, targetAcc.contactId)))[0] || null
      : null;

    let ownProgress: any = {
      hasLinkedContact: Boolean(linkedContact),
      monitoringEnabled: false,
      todayDoneCount: 0,
      todayTotalCount: 0,
      streak: 0,
      series30: [] as Array<{ date: string; pct: number }>,
    };

    if (targetAcc.contactId) {
      const consented = await getConsentedSelfReportForAdmin(targetAcc.contactId);
      if (consented.monitoringEnabled) {
        const allItems = await db.select().from(trackerItems).where(eq(trackerItems.isActive, true));
        const selfItems = allItems.filter((i) => (i.audience || 'both') !== 'circle');
        const selfTotal = Math.max(selfItems.length, 1);

        const reports = await db
          .select()
          .from(memberDailyReports)
          .where(eq(memberDailyReports.memberAccountId, targetAcc.id))
          .orderBy(desc(memberDailyReports.reportDate))
          .limit(35);

        const submitted = reports.filter((r) => r.status === 'submitted');
        const todayRep = consented.settings?.shareDailyAmal
          ? submitted.find((r) => r.reportDate === today)
          : null;
        const todayDoneCount = todayRep
          ? Object.values((todayRep.items || {}) as Record<string, boolean>).filter(Boolean).length
          : 0;

        let streak = 0;
        if (consented.settings?.shareDailyAmal || consented.settings?.shareWeeklySummary) {
          const submittedDates = new Set(submitted.map((r) => r.reportDate));
          for (let offset = 0; offset < 30; offset++) {
            const d = getDhakaDateStr(-offset);
            if (submittedDates.has(d)) streak++;
            else if (offset === 0) continue;
            else break;
          }
        }

        const series30 =
          consented.settings?.shareDailyAmal || consented.settings?.shareWeeklySummary
            ? submitted
                .slice(0, 30)
                .reverse()
                .map((r) => {
                  const done = Object.values((r.items || {}) as Record<string, boolean>).filter(Boolean).length;
                  return { date: r.reportDate, pct: Math.round((done / selfTotal) * 100) };
                })
            : [];

        ownProgress = {
          hasLinkedContact: true,
          monitoringEnabled: true,
          shareDailyAmal: Boolean(consented.settings?.shareDailyAmal),
          shareWeeklySummary: Boolean(consented.settings?.shareWeeklySummary),
          todayDoneCount,
          todayTotalCount: selfItems.length,
          streak,
          series30,
        };
      } else {
        ownProgress = {
          hasLinkedContact: true,
          monitoringEnabled: false,
          todayDoneCount: null,
          todayTotalCount: null,
          streak: null,
          series30: [],
        };
      }
    }

    // (b) Supervised circle members (always visible to admin due to mandatory transparency consent)
    const [assignRows, allContacts, circleItems] = await Promise.all([
      db
        .select()
        .from(memberAssignments)
        .where(eq(memberAssignments.responsibleAccountId, targetAcc.id)),
      db.select().from(contacts),
      getCircleTrackerItems(),
    ]);

    const assignedSet = new Set(assignRows.map((a) => a.contactId));
    const supervisedContacts = allContacts.filter(
      (c) => assignedSet.has(c.id) && !c.removedBySupervisorAt && c.id !== targetAcc.contactId
    );
    const supIds = supervisedContacts.map((c) => c.id);

    const [amalRows, fuRows, snapRows] =
      supIds.length > 0
        ? await Promise.all([
            db
              .select()
              .from(contactAmalRecords)
              .where(inArray(contactAmalRecords.contactId, supIds))
              .orderBy(desc(contactAmalRecords.recordDate)),
            db
              .select()
              .from(followUps)
              .where(inArray(followUps.contactId, supIds))
              .orderBy(desc(followUps.date)),
            db.select().from(careSnapshots).where(inArray(careSnapshots.contactId, supIds)),
          ])
        : [[], [], []];

    const snapMap = new Map(snapRows.map((s) => [s.contactId, s]));
    const totalCircleItems = Math.max(circleItems.length, 1);

    let activeThisWeek = 0;
    let recordedTodayCount = 0;
    let needsFollowupCount = 0;
    let pctSum = 0;
    let pctCount = 0;
    const trendByDate = new Map<string, { sum: number; cnt: number }>();

    const supervisedPeople = supervisedContacts.map((c) => {
      const cAmal = amalRows.filter((r) => r.contactId === c.id);
      const cFu = fuRows.filter((f) => f.contactId === c.id);
      const todayRec = cAmal.find((r) => r.recordDate === today);
      if (todayRec) recordedTodayCount++;
      const weekRecs = cAmal.filter((r) => r.recordDate >= weekStart);
      if (weekRecs.length > 0 || cFu.some((f) => f.date >= weekStart)) activeThisWeek++;

      let cPctSum = 0;
      for (const r of weekRecs) {
        const its = r.items || [];
        const p = its.length > 0 ? Math.round((its.filter((i) => i.done).length / Math.max(its.length, totalCircleItems)) * 100) : 0;
        cPctSum += p;
        pctSum += p;
        pctCount++;
        const cur = trendByDate.get(r.recordDate) || { sum: 0, cnt: 0 };
        cur.sum += p;
        cur.cnt += 1;
        trendByDate.set(r.recordDate, cur);
      }

      const snap = snapMap.get(c.id);
      const hasOverdue = cFu.some((f) => !f.isCompleted && f.nextActionDate && f.nextActionDate < today);
      if (snap?.urgency === 'urgent' || snap?.urgency === 'soon' || hasOverdue) {
        needsFollowupCount++;
      }

      const todayDone = todayRec ? (todayRec.items || []).filter((i) => i.done).length : 0;
      const latestRec = cAmal[0];
      const latestDone = latestRec ? (latestRec.items || []).filter((i) => i.done).length : 0;
      const latestTotal = latestRec ? Math.max((latestRec.items || []).length, totalCircleItems) : totalCircleItems;

      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        area: c.area,
        relationshipLabel: c.relationshipLabel,
        reviewStatus: c.reviewStatus,
        currentStage: c.currentStage,
        todayDone,
        todayTotal: circleItems.length,
        latestPct: latestRec ? Math.round((latestDone / latestTotal) * 100) : 0,
        weeklyAvgPct: weekRecs.length > 0 ? Math.round(cPctSum / weekRecs.length) : 0,
        lastRecordDate: latestRec?.recordDate || null,
        urgency: snap?.urgency || (hasOverdue ? 'urgent' : 'ok'),
      };
    });

    const weeklyTrend = Array.from(trendByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, val]) => ({ date, pct: Math.round(val.sum / Math.max(val.cnt, 1)) }));

    const perms = (targetAcc.permissions || {}) as Record<string, any>;
    await logCircleAudit(authUser.userId, 'admin_view', targetAcc.contactId || null, {
      viewedAccountId: targetAcc.id,
    });

    res.json({
      supervisor: {
        accountId: targetAcc.id,
        username: targetAcc.username,
        name: linkedContact?.name || targetAcc.username,
        role: targetAcc.role,
        phone: linkedContact?.phone || null,
        contactId: targetAcc.contactId || null,
        canAddPeople: perms.addPeople !== false,
        maxPeopleLimit:
          typeof perms.maxPeopleLimit === 'number' ? perms.maxPeopleLimit : flags.maxPeoplePerMember,
      },
      ownProgress,
      circleSummary: {
        totalSupervised: supervisedPeople.length,
        activeThisWeek,
        needsFollowupCount,
        recordedTodayCount,
        avgCompletionPct: pctCount > 0 ? Math.round(pctSum / pctCount) : 0,
        weeklyTrend,
      },
      supervisedPeople,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.post('/admin/circles/:accountId/transfer', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser || authUser.role !== 'admin') {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন তত্ত্বাবধান স্থানান্তর করতে পারবেন।' });
    }
    if (!UUID_REGEX.test(req.params.accountId)) return res.status(404).json({ error: 'Not found' });

    const parsed = circleTransferSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'অবৈধ তথ্য।' });
    }

    const { toAccountId, contactId, reason } = parsed.data;
    const fromAccountId = req.params.accountId;

    const targetAccRows = await db.select().from(memberAccounts).where(eq(memberAccounts.id, toAccountId));
    if (targetAccRows.length === 0 || !targetAccRows[0].isActive) {
      return res.status(404).json({ error: 'নতুন তত্ত্বাবধায়ক অ্যাকাউন্ট পাওয়া যায়নি।' });
    }
    const targetAcc = targetAccRows[0];

    let transferredIds: string[] = [];
    if (contactId) {
      // Transfer specific contact (even if soft-removed/unassigned)
      await db
        .delete(memberAssignments)
        .where(
          and(
            eq(memberAssignments.contactId, contactId),
            eq(memberAssignments.responsibleAccountId, fromAccountId)
          )
        );
      await db
        .insert(memberAssignments)
        .values({
          responsibleAccountId: toAccountId,
          contactId,
          relation: targetAcc.role === 'responsible' ? 'responsible' : 'supervisor',
          isPrimary: true,
          source: 'transfer',
        })
        .onConflictDoNothing();

      await db
        .update(contacts)
        .set({ removedBySupervisorAt: null, removedReason: null, updatedAt: new Date() })
        .where(eq(contacts.id, contactId));

      transferredIds = [contactId];
    } else {
      // Transfer entire active circle from fromAccountId to toAccountId
      const existingAssigns = await db
        .select()
        .from(memberAssignments)
        .where(eq(memberAssignments.responsibleAccountId, fromAccountId));
      transferredIds = existingAssigns.map((a) => a.contactId);

      for (const cid of transferredIds) {
        await db
          .delete(memberAssignments)
          .where(
            and(
              eq(memberAssignments.contactId, cid),
              eq(memberAssignments.responsibleAccountId, fromAccountId)
            )
          );
        await db
          .insert(memberAssignments)
          .values({
            responsibleAccountId: toAccountId,
            contactId: cid,
            relation: targetAcc.role === 'responsible' ? 'responsible' : 'supervisor',
            isPrimary: true,
            source: 'transfer',
          })
          .onConflictDoNothing();
      }
    }

    await logCircleAudit(authUser.userId, 'transfer', contactId || null, {
      fromAccountId,
      toAccountId,
      transferredContactIds: transferredIds,
      reason: reason ? sanitizePlainText(reason, 300) : null,
    });

    res.json({
      success: true,
      transferredCount: transferredIds.length,
      message: `${toBanglaDigits(transferredIds.length)} জন সদস্য সফলভাবে স্থানান্তর করা হয়েছে।`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.post('/admin/people/:id/approve', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser || (authUser.role !== 'admin' && authUser.role !== 'responsible')) {
      return res.status(403).json({ error: 'Admin or responsible access required' });
    }
    if (!UUID_REGEX.test(req.params.id)) return res.status(404).json({ error: 'Not found' });

    const existing = await db.select().from(contacts).where(eq(contacts.id, req.params.id));
    if (existing.length === 0) return res.status(404).json({ error: 'Not found' });
    if (authUser.role === 'responsible' && !canAccessContact(authUser, existing[0])) {
      return res.status(403).json({ error: 'অনুমতি নেই।' });
    }

    const updated = await db
      .update(contacts)
      .set({ reviewStatus: 'approved', updatedAt: new Date() })
      .where(eq(contacts.id, req.params.id))
      .returning();

    await logCircleAudit(authUser.userId, 'approve', req.params.id, {});
    res.json({ success: true, contact: updated[0] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.post('/admin/people/:id/reject', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser || (authUser.role !== 'admin' && authUser.role !== 'responsible')) {
      return res.status(403).json({ error: 'Admin or responsible access required' });
    }
    if (!UUID_REGEX.test(req.params.id)) return res.status(404).json({ error: 'Not found' });

    const existing = await db.select().from(contacts).where(eq(contacts.id, req.params.id));
    if (existing.length === 0) return res.status(404).json({ error: 'Not found' });
    if (authUser.role === 'responsible' && !canAccessContact(authUser, existing[0])) {
      return res.status(403).json({ error: 'অনুমতি নেই।' });
    }

    const updated = await db
      .update(contacts)
      .set({ reviewStatus: 'rejected', updatedAt: new Date() })
      .where(eq(contacts.id, req.params.id))
      .returning();

    await logCircleAudit(authUser.userId, 'reject', req.params.id, {
      reason: req.body?.reason ? sanitizePlainText(req.body.reason, 300) : null,
    });
    res.json({ success: true, contact: updated[0] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.get('/admin/duplicates', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser || authUser.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const [flagsRows, allContacts, allAccs, allAssigns] = await Promise.all([
      db.select().from(personDuplicateFlags).orderBy(desc(personDuplicateFlags.createdAt)),
      db.select().from(contacts),
      db.select().from(memberAccounts),
      db.select().from(memberAssignments),
    ]);
    const cMap = new Map(allContacts.map((c) => [c.id, c]));
    const aMap = new Map(allAccs.map((a) => [a.id, a]));

    res.json(
      flagsRows.map((f) => {
        const nc = cMap.get(f.newContactId);
        const ec = cMap.get(f.existingContactId);
        const reqAcc = aMap.get(f.requestedByAccountId);
        const ecAssign = allAssigns.find((a) => a.contactId === f.existingContactId);
        const ecSup = ecAssign ? aMap.get(ecAssign.responsibleAccountId) : null;
        return {
          ...f,
          requestedByName: reqAcc?.username || 'সদস্য',
          newContact: nc ? { id: nc.id, name: nc.name, phone: nc.phone, area: nc.area } : null,
          existingContact: ec
            ? { id: ec.id, name: ec.name, phone: ec.phone, area: ec.area, supervisorName: ecSup?.username || 'অ্যাডমিন' }
            : null,
        };
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.post('/admin/duplicates/:id/resolve', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser || authUser.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    if (!UUID_REGEX.test(req.params.id)) return res.status(404).json({ error: 'Not found' });

    const parsed = duplicateResolveSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'সঠিক সমাধান বেছে নিন (merged | co_supervised | dismissed)।' });
    }

    const flagRows = await db.select().from(personDuplicateFlags).where(eq(personDuplicateFlags.id, req.params.id));
    if (flagRows.length === 0) return res.status(404).json({ error: 'Duplicate flag not found' });
    const flag = flagRows[0];
    const { resolution } = parsed.data;

    if (resolution === 'merged') {
      // Move supervisor assignment, amal records, and followUps from newContactId -> existingContactId
      const existingAssigns = await db
        .select()
        .from(memberAssignments)
        .where(eq(memberAssignments.contactId, flag.newContactId));

      for (const a of existingAssigns) {
        await db
          .insert(memberAssignments)
          .values({
            responsibleAccountId: a.responsibleAccountId,
            contactId: flag.existingContactId,
            relation: 'supervisor',
            isPrimary: false,
            source: 'self_added',
          })
          .onConflictDoNothing();
      }

      const amalToMove = await db
        .select()
        .from(contactAmalRecords)
        .where(eq(contactAmalRecords.contactId, flag.newContactId));
      for (const rec of amalToMove) {
        const collision = await db
          .select()
          .from(contactAmalRecords)
          .where(
            and(
              eq(contactAmalRecords.contactId, flag.existingContactId),
              eq(contactAmalRecords.recordDate, rec.recordDate),
              eq(contactAmalRecords.recordedByAccountId, rec.recordedByAccountId)
            )
          );
        if (collision.length === 0) {
          await db
            .update(contactAmalRecords)
            .set({ contactId: flag.existingContactId })
            .where(eq(contactAmalRecords.id, rec.id));
        }
      }

      await db.update(followUps).set({ contactId: flag.existingContactId }).where(eq(followUps.contactId, flag.newContactId));
      await db.update(observations).set({ contactId: flag.existingContactId }).where(eq(observations.contactId, flag.newContactId));
      await db.delete(contacts).where(eq(contacts.id, flag.newContactId));
    } else if (resolution === 'co_supervised') {
      // Allow the requesting supervisor to co-supervise the existing contact alongside current supervisors
      await db
        .insert(memberAssignments)
        .values({
          responsibleAccountId: flag.requestedByAccountId,
          contactId: flag.existingContactId,
          relation: 'supervisor',
          isPrimary: false,
          source: 'self_added',
        })
        .onConflictDoNothing();
      // Mark newContact approved if needed or keep distinct? Co-supervised usually merges duplicate into co-supervision of existing contact
      await db
        .update(contacts)
        .set({ reviewStatus: 'approved', updatedAt: new Date() })
        .where(eq(contacts.id, flag.newContactId));
    }

    const updated = await db
      .update(personDuplicateFlags)
      .set({ status: resolution, resolvedBy: authUser.userId })
      .where(eq(personDuplicateFlags.id, flag.id))
      .returning();

    await logCircleAudit(authUser.userId, 'duplicate_resolve', flag.existingContactId, {
      flagId: flag.id,
      resolution,
      newContactId: flag.newContactId,
    });

    res.json({ success: true, flag: updated[0] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

circleRouter.get('/contacts/:id/circle-records', async (req, res) => {
  try {
    await ensureAiTables();
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Unauthorized' });
    if (!UUID_REGEX.test(req.params.id)) return res.status(404).json({ error: 'Not found' });

    const contactRows = await db.select().from(contacts).where(eq(contacts.id, req.params.id));
    if (contactRows.length === 0) return res.status(404).json({ error: 'Not found' });
    if (!canAccessContact(authUser, contactRows[0])) {
      return res.status(403).json({ error: 'অনুমতি নেই।' });
    }

    const [records, itemsList, allAccs, allContacts, assigns] = await Promise.all([
      db
        .select()
        .from(contactAmalRecords)
        .where(eq(contactAmalRecords.contactId, req.params.id))
        .orderBy(desc(contactAmalRecords.recordDate))
        .limit(45),
      db.select().from(trackerItems).orderBy(asc(trackerItems.displayOrder)),
      db.select().from(memberAccounts),
      db.select({ id: contacts.id, name: contacts.name }).from(contacts),
      db.select().from(memberAssignments).where(eq(memberAssignments.contactId, req.params.id)),
    ]);

    const accMap = new Map(allAccs.map((a) => [a.id, a]));
    const cMap = new Map(allContacts.map((c) => [c.id, c.name]));
    const itemLabelMap = new Map(itemsList.map((i) => [i.key, i.banglaLabel]));

    const resolveAccDisplay = (accId: string | null | undefined) => {
      if (!accId) return null;
      const acc = accMap.get(accId);
      if (!acc) return null;
      return (acc.contactId ? cMap.get(acc.contactId) : null) || acc.username;
    };

    const primaryAssign = assigns.find((a) => a.isPrimary) || assigns[0] || null;

    res.json({
      addedVia: contactRows[0].addedVia || 'admin',
      reviewStatus: contactRows[0].reviewStatus || 'approved',
      relationshipLabel: contactRows[0].relationshipLabel || null,
      addedByAccountId: contactRows[0].createdByAccountId || null,
      addedByName: resolveAccDisplay(contactRows[0].createdByAccountId),
      supervisorAccountId: primaryAssign?.responsibleAccountId || null,
      supervisorName: resolveAccDisplay(primaryAssign?.responsibleAccountId),
      removedBySupervisorAt: contactRows[0].removedBySupervisorAt || null,
      removedReason: contactRows[0].removedReason || null,
      itemLabels: Object.fromEntries(itemLabelMap.entries()),
      records: records.map((r) => ({
        ...r,
        recordedByName: resolveAccDisplay(r.recordedByAccountId) || 'তত্ত্বাবধায়ক',
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
