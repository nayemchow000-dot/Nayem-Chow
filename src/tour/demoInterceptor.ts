/**
 * Demo-mode network & side-effect safety guard for the Guided Tour.
 * When `isTourDemoActive()` is true:
 *  - Mutating requests (POST, PUT, PATCH, DELETE) through `apiFetch` are intercepted
 *    before touching the network/database and return simulated 200 JSON responses.
 *  - Exception: `/api/auth/login`, `/api/auth/register`, and `/api/tour/progress`
 *    pass through so tour progress persistence works even mid-tour.
 *  - Every intercepted mutation is appended to an inspectable proof log displayed on `/help`.
 */

let tourDemoActive = false;
let tourPracticeActive = false;

export interface TourInterceptLogEntry {
  id: string;
  method: string;
  path: string;
  summary: string;
  timestamp: string;
}

const MAX_INTERCEPT_LOG = 50;
let interceptLog: TourInterceptLogEntry[] = [];

const practiceListeners = new Set<(actionKey: string) => void>();
const interceptLogListeners = new Set<() => void>();

function notifyInterceptLogListeners() {
  interceptLogListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
}

function recordIntercept(method: string, path: string, summary: string) {
  const entry: TourInterceptLogEntry = {
    id: `int-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method,
    path,
    summary,
    timestamp: new Date().toISOString(),
  };
  interceptLog = [entry, ...interceptLog].slice(0, MAX_INTERCEPT_LOG);
  notifyInterceptLogListeners();
}

export function getTourPracticeInterceptLog(): TourInterceptLogEntry[] {
  return [...interceptLog];
}

export function clearTourPracticeInterceptLog(): void {
  interceptLog = [];
  notifyInterceptLogListeners();
}

export function onTourInterceptLogChange(cb: () => void): () => void {
  interceptLogListeners.add(cb);
  return () => {
    interceptLogListeners.delete(cb);
  };
}

export function isTourDemoActive(): boolean {
  return tourDemoActive;
}

export function isTourPracticeActive(): boolean {
  return tourDemoActive && tourPracticeActive;
}

export function setTourDemoState(active: boolean, practice = false): void {
  tourDemoActive = active;
  tourPracticeActive = active && practice;
}

export function emitTourPracticeAction(actionKey: string): void {
  practiceListeners.forEach((cb) => {
    try {
      cb(actionKey);
    } catch {
      // ignore listener error
    }
  });
}

export function onTourPracticeAction(cb: (actionKey: string) => void): () => void {
  practiceListeners.add(cb);
  return () => {
    practiceListeners.delete(cb);
  };
}

function parseBodySafe(body: BodyInit | null | undefined): Record<string, any> {
  if (!body || typeof body !== 'string') return {};
  try {
    const parsed = JSON.parse(body);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function interceptTourDemoMutation(
  urlStr: string,
  method: string,
  init?: RequestInit
): Promise<Response | null> {
  if (!tourDemoActive) return null;

  const upper = (method || 'GET').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(upper)) {
    return null;
  }

  const path = urlStr.split('?')[0];

  // Never block auth or tour progress persistence
  if (
    path.startsWith('/api/auth/login') ||
    path.startsWith('/api/auth/register') ||
    path === '/api/tour/progress'
  ) {
    return null;
  }

  const body = parseBodySafe(init?.body);

  // 1. Member Daily Track toggle / time update
  if (path === '/api/my-track/today' && upper === 'PUT') {
    const hasMinutes =
      body.itemMinutes &&
      typeof body.itemMinutes === 'object' &&
      Object.keys(body.itemMinutes).length > 0;
    emitTourPracticeAction(hasMinutes ? 'my-track-time' : 'my-track-item');
    if (!hasMinutes) {
      emitTourPracticeAction('my-track-item');
    }
    recordIntercept(
      upper,
      path,
      hasMinutes
        ? 'দৈনিক আমল ও সময় আপডেট প্র্যাকটিস মোডে নিরাপদে আটকে রাখা হয়েছে'
        : 'আমল চেকলিস্ট টিক প্র্যাকটিস মোডে নিরাপদে আটকে রাখা হয়েছে'
    );
    return jsonResponse({
      demo: true,
      report: {
        id: 'demo-report-today',
        reportDate: body.reportDate || new Date().toISOString().slice(0, 10),
        items: body.items || {},
        itemMinutes: body.itemMinutes || {},
        note: body.note || '',
        status: 'draft',
        updatedAt: new Date().toISOString(),
      },
    });
  }

  // 2. Member Daily Report Submit
  if (path === '/api/my-track/report/submit' && upper === 'POST') {
    emitTourPracticeAction('my-track-submit');
    recordIntercept(
      upper,
      path,
      'দৈনিক রিপোর্ট জমা অনুরোধ প্র্যাকটিস মোডে আটকে রাখা হয়েছে (আসল রিপোর্ট অপরিবর্তিত)'
    );
    return jsonResponse({
      demo: true,
      report: {
        id: 'demo-report-today',
        reportDate: body.reportDate || new Date().toISOString().slice(0, 10),
        items: body.items || {},
        itemMinutes: body.itemMinutes || {},
        note: body.note || '',
        status: body.status || 'submitted',
        submittedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }

  // 3. Screen Time manual save / goal change
  if (path === '/api/my-time/screen-time' && upper === 'PUT') {
    emitTourPracticeAction('screen-time-save');
    recordIntercept(
      upper,
      path,
      `স্ক্রিন টাইম (${Number(body.minutes) || 0} মিনিট) সেভ প্র্যাকটিস মোডে আটকে রাখা হয়েছে`
    );
    return jsonResponse({
      demo: true,
      record: {
        id: 'demo-st',
        recordDate: body.recordDate || new Date().toISOString().slice(0, 10),
        minutes: Number(body.minutes) || 0,
        dataSource: body.dataSource || 'manual',
      },
    });
  }

  if (path === '/api/my-time/goal' && upper === 'PUT') {
    emitTourPracticeAction('screen-time-goal');
    recordIntercept(upper, path, 'দৈনিক লক্ষ্য পরিবর্তন প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, dailyGoalMinutes: Number(body.dailyGoalMinutes) || 120 });
  }

  // 4. Sharing / Monitoring consent toggles
  if (path === '/api/my-track/sharing' && upper === 'PUT') {
    emitTourPracticeAction('sharing-toggle');
    recordIntercept(
      upper,
      path,
      'গোপনীয়তা ও মনিটরিং সুইচ পরিবর্তন প্র্যাকটিস মোডে নিরাপদে আটকে রাখা হয়েছে'
    );
    return jsonResponse({
      demo: true,
      settings: { ...body },
    });
  }

  // 5. Salah log toggle
  if (/^\/api\/contacts\/[^/]+\/salah$/.test(path) && upper === 'POST') {
    emitTourPracticeAction('salah-toggle');
    recordIntercept(upper, path, 'সালাহ ট্র্যাকিং আপডেট প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, ok: true });
  }

  // 6. Voice Command Center (demo simulation without real Gemini / DB writes)
  if (path === '/api/voice/command' && upper === 'POST') {
    emitTourPracticeAction('voice-command-demo');
    recordIntercept(upper, path, 'ভয়েস কমান্ড অনুরোধ প্র্যাকটিস মোডে সিমুলেট করা হয়েছে');
    return jsonResponse({
      logId: `demo-voice-${Date.now()}`,
      transcript: body.transcript || 'ডেমো ভয়েস কমান্ড',
      intent: 'demo_walkthrough',
      entities: {},
      confidence: 0.99,
      status: 'executed',
      needsConfirmation: false,
      spokenReply:
        'ডেমো মোডে আপনার কমান্ডটি পরীক্ষামূলকভাবে চালানো হয়েছে। আপনার আসল ডেটাতে কোনো পরিবর্তন করা হয়নি।',
      clientAction: null,
      undoAvailable: false,
      latencyMs: 95,
    });
  }

  if (path === '/api/voice/command/confirm' && upper === 'POST') {
    emitTourPracticeAction('voice-command-demo');
    recordIntercept(upper, path, 'ভয়েস কমান্ড কনফার্ম প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({
      logId: body.logId || 'demo-voice',
      transcript: 'নিশ্চিতকৃত ডেমো কমান্ড',
      intent: 'demo_walkthrough',
      entities: {},
      confidence: 0.99,
      status: body.confirm ? 'executed' : 'cancelled',
      needsConfirmation: false,
      spokenReply: body.confirm
        ? 'ডেমো মোডে কাজটি সম্পন্ন দেখানো হয়েছে (ডাটাবেসে কিছু লেখা হয়নি)।'
        : 'ডেমো মোডে কাজটি বাতিল করা হয়েছে।',
      latencyMs: 60,
    });
  }

  // 7. Dawah Chatbot (demo simulation without real Gemini calls)
  if (path === '/api/ai/chat' && upper === 'POST') {
    emitTourPracticeAction('chatbot-demo');
    recordIntercept(upper, path, 'AI চ্যাট প্রশ্ন প্র্যাকটিস মোডে সিমুলেট করা হয়েছে');
    return jsonResponse({
      reply:
        'ডেমো উত্তর (অভিনয় মোড): আলহামদুলিল্লাহ! বাস্তব ব্যবহারে এখানে আপনার ব্যক্তিগত প্রশ্ন অনুযায়ী বিস্তারিত পরামর্শ পাবেন। এই ট্যুর চলাকালীন কোনো আসল সার্ভার ডেটা বদলানো হয়নি।',
    });
  }

  // 8. My Track notes, dawah logs, reminders
  if (path.startsWith('/api/my-track/')) {
    emitTourPracticeAction('my-track-item');
    recordIntercept(upper, path, 'My Dawah Track লেখা প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, ok: true, id: `demo-${Date.now()}`, ...body });
  }

  // 9. Care Radar complete / snooze / dismiss
  if (path.startsWith('/api/care/')) {
    emitTourPracticeAction('care-radar-action');
    recordIntercept(upper, path, 'কেয়ার রাডার আপডেট প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, ok: true });
  }

  // 10. Preferences & dangerous delete endpoints
  if (path === '/api/me/preferences') {
    recordIntercept(upper, path, 'অ্যাকাউন্ট পছন্দ পরিবর্তন প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, ok: true, ...body });
  }

  if (path === '/api/my-time/my-data' || path === '/api/my-time/data') {
    recordIntercept(upper, path, 'ডেটা মুছে ফেলার অনুরোধ প্র্যাকটিস মোডে ব্লক করা হয়েছে');
    return jsonResponse({ demo: true, blockedInDemo: true, ok: true });
  }

  // 11. My Circle (আমার তত্ত্বাবধানে) mutations
  if (path === '/api/my-circle' && upper === 'POST') {
    emitTourPracticeAction('my-circle-add');
    recordIntercept(upper, path, 'নতুন সদস্য যোগ প্র্যাকটিস মোডে নিরাপদে আটকে রাখা হয়েছে');
    return jsonResponse({
      demo: true,
      person: {
        id: `demo-person-${Date.now()}`,
        name: body.name || 'ডেমো সদস্য',
        phone: body.phone || null,
        area: body.area || null,
        relationshipLabel: body.relationshipLabel || null,
        reviewStatus: 'approved',
        firstContactDate: new Date().toISOString().slice(0, 10),
      },
      duplicateWarning: null,
      requiresApproval: false,
    });
  }

  if (path === '/api/my-circle/analyze-voice' && upper === 'POST') {
    recordIntercept(upper, path, 'তত্ত্বাবধান ভয়েস বিশ্লেষণ প্র্যাকটিস মোডে সিমুলেট করা হয়েছে');
    return jsonResponse({
      demo: true,
      contactId: body.contactId || 'demo-person',
      personName: 'ডেমো সদস্য',
      checkedKeys: ['fajr_jamat'],
      uncheckedKeys: [],
      extractedNote: body.transcription || 'ডেমো ভয়েস নোট',
      summary: 'ডেমো মোড: ফজর জামাত শনাক্ত করা হয়েছে',
    });
  }

  if (/^\/api\/my-circle\/[^/]+\/amal$/.test(path) && upper === 'PUT') {
    emitTourPracticeAction('my-circle-amal');
    recordIntercept(upper, path, 'তত্ত্বাবধানের আমল রেকর্ড প্র্যাকটিস মোডে নিরাপদে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, record: { id: 'demo-amal', ...body } });
  }

  if (/^\/api\/my-circle\/[^/]+\/follow-ups$/.test(path) && upper === 'POST') {
    emitTourPracticeAction('my-circle-followup');
    recordIntercept(upper, path, 'তত্ত্বাবধান ফলোআপ নোট প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, id: `demo-fu-${Date.now()}`, ...body });
  }

  if (/^\/api\/my-circle\/[^/]+\/remove$/.test(path) && upper === 'POST') {
    recordIntercept(upper, path, 'তত্ত্বাবধান থেকে সরানোর অনুরোধ প্র্যাকটিস মোডে ব্লক করা হয়েছে');
    return jsonResponse({ demo: true, success: true, message: 'ডেমো মোডে আসল তথ্য পরিবর্তন করা হয়নি।' });
  }

  if (/^\/api\/my-circle\/[^/]+$/.test(path) && upper === 'PUT') {
    recordIntercept(upper, path, 'সদস্যের তথ্য সম্পাদনা প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, id: path.split('/').pop(), ...body });
  }

  // 12. Phase H Islamic QA mutations (ask / deep-research / scholar / feedback / thread delete)
  if (path === '/api/qa/ask' && upper === 'POST') {
    recordIntercept(upper, path, 'প্র্যাকটিস মোডে ডেমো দলিলভিত্তিক উত্তর দেখানো হয়েছে');
    return jsonResponse({
      demo: true,
      threadId: 'demo-qa-thread',
      messageId: `demo-qa-msg-${Date.now()}`,
      latencyMs: 120,
      answer: {
        shortAnswer: 'ডেমো মোড: সফরে ৪ রাকাত ফরজ নামাজ ২ রাকাত কসর পড়া সুন্নত/ওয়াজিব। বিস্তারিত দলিলের জন্য আসল মোডে প্রশ্ন করুন।',
        verificationStatus: 'verified',
        classification: 'fiqh_question',
        madhhab: body.madhhab || 'hanafi',
        evidence: [
          {
            passageId: 'demo-quran-4-101',
            type: 'quran',
            arabicText: 'وَإِذَا ضَرَبْتُمْ فِي الْأَرْضِ فَلَيْسَ عَلَيْكُمْ جُنَاحٌ أَن تَقْصُرُوا مِنَ الصَّلَاةِ',
            translationBn: 'তোমরা যখন পৃথিবীতে সফর করবে, তখন নামাজ সংক্ষিপ্ত (কসর) করলে তোমাদের কোনো গুনাহ নেই।',
            ref: 'সূরা আন-নিসা ৪:১০১',
            grade: 'কুরআন (মুত্বাওয়াতির)',
          },
        ],
        scholarsView: 'হানাফি মাযহাব অনুযায়ী প্রায় ৪৮ মাইল (প্রায় ৭৭–৭৮ কিমি) দূরত্বে সফর নিয়তে কসর প্রযোজ্য।',
        cautions: ['প্র্যাকটিস মোড — এটি একটি নমুনা প্রিভিউ।'],
        webSources: [],
        verifiedAnswerId: null,
        requiresScholarEscalation: false,
        promptTokens: 0,
        completionTokens: 0,
      },
    });
  }

  if (path === '/api/qa/deep-research' && upper === 'POST') {
    recordIntercept(upper, path, 'গভীর গবেষণা প্র্যাকটিস মোডে সিমুলেট করা হয়েছে');
    return jsonResponse({
      demo: true,
      job: {
        id: `demo-research-${Date.now()}`,
        question: body.question || 'ডেমো প্রশ্ন',
        status: 'completed',
        summaryText: 'প্র্যাকটিস মোডে গভীর গবেষণা সিমুলেট করা হয়েছে।',
      },
    });
  }

  if (path === '/api/qa/scholar-questions' && upper === 'POST') {
    recordIntercept(upper, path, 'আলেমের কাছে প্রশ্ন পাঠানো প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, question: { id: `demo-sq-${Date.now()}`, status: 'open' } });
  }

  if (/^\/api\/qa\/messages\/[^/]+\/feedback$/.test(path) && upper === 'POST') {
    recordIntercept(upper, path, 'উত্তর ফিডব্যাক প্র্যাকটিস মোডে আটকে রাখা হয়েছে');
    return jsonResponse({ demo: true, ok: true });
  }

  if (/^\/api\/qa\/threads\/[^/]+$/.test(path) && upper === 'DELETE') {
    recordIntercept(upper, path, 'আলাপ মুছে ফেলা প্র্যাকটিস মোডে ব্লক করা হয়েছে');
    return jsonResponse({ demo: true, ok: true });
  }

  // Generic safe simulated success for any other coordinator/admin mutation in demo mode
  emitTourPracticeAction('generic-demo-mutation');
  recordIntercept(upper, path, `নিরাপদ ডেমো মোডে ${upper} অনুরোধ আটকে রাখা হয়েছে`);
  return jsonResponse({ demo: true, ok: true, id: `demo-${Date.now()}` });
}
