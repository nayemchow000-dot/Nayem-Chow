/**
 * Demo-mode network & side-effect safety guard for the Guided Tour.
 * When `isTourDemoActive()` is true:
 *  - Mutating requests (POST, PUT, PATCH, DELETE) through `apiFetch` are intercepted
 *    before touching the network/database and return simulated 200 JSON responses.
 *  - `PortalUsageTracker` pauses heartbeat increments.
 *  - Floating Voice & Chatbot simulate safe Bengali demo responses without mic or Gemini calls.
 */

let tourDemoActive = false;
let tourPracticeActive = false;

const practiceListeners = new Set<(actionKey: string) => void>();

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

  // Never alter auth/login/logout endpoints
  if (urlStr.startsWith('/api/auth/login') || urlStr.startsWith('/api/auth/register')) {
    return null;
  }

  const body = parseBodySafe(init?.body);
  const path = urlStr.split('?')[0];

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
    return jsonResponse({ demo: true, dailyGoalMinutes: Number(body.dailyGoalMinutes) || 120 });
  }

  // 4. Sharing / Monitoring consent toggles
  if (path === '/api/my-track/sharing' && upper === 'PUT') {
    emitTourPracticeAction('sharing-toggle');
    return jsonResponse({
      demo: true,
      settings: { ...body },
    });
  }

  // 5. Salah log toggle
  if (/^\/api\/contacts\/[^/]+\/salah$/.test(path) && upper === 'POST') {
    emitTourPracticeAction('salah-toggle');
    return jsonResponse({ demo: true, ok: true });
  }

  // 6. Voice Command Center (demo simulation without real Gemini / DB writes)
  if (path === '/api/voice/command' && upper === 'POST') {
    emitTourPracticeAction('voice-command-demo');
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
    return jsonResponse({
      reply:
        'ডেমো উত্তর (অভিনয় মোড): আলহামদুলিল্লাহ! বাস্তব ব্যবহারে এখানে আপনার ব্যক্তিগত প্রশ্ন অনুযায়ী বিস্তারিত পরামর্শ পাবেন। এই ট্যুর চলাকালীন কোনো আসল সার্ভার ডেটা বদলানো হয়নি।',
    });
  }

  // 8. My Track notes, dawah logs, reminders
  if (path.startsWith('/api/my-track/')) {
    emitTourPracticeAction('my-track-item');
    return jsonResponse({ demo: true, ok: true, id: `demo-${Date.now()}`, ...body });
  }

  // 9. Care Radar complete / snooze / dismiss
  if (path.startsWith('/api/care/')) {
    emitTourPracticeAction('care-radar-action');
    return jsonResponse({ demo: true, ok: true });
  }

  // 10. Portal usage heartbeat or dangerous delete endpoints
  if (path === '/api/my-time/my-data' && upper === 'DELETE') {
    return jsonResponse({ demo: true, blockedInDemo: true, ok: true });
  }

  // Generic safe simulated success for any other coordinator/admin mutation in demo mode
  emitTourPracticeAction('generic-demo-mutation');
  return jsonResponse({ demo: true, ok: true, id: `demo-${Date.now()}` });
}
