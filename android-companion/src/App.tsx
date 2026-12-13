import React, { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { DailyUsageSnapshot, UsageAccess } from './plugins/usageAccess';

type TabKey = 'dashboard' | 'explainer' | 'login';

interface StoredSession {
  apiBaseUrl: string;
  token: string;
  userName: string;
  syncEnabled: boolean;
  lastSyncedAt: string | null;
}

const STORAGE_KEY = 'kotbari_companion_session_v1';

function loadSession(): StoredSession {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        apiBaseUrl: String(parsed.apiBaseUrl || 'https://your-portal-domain.com'),
        token: String(parsed.token || ''),
        userName: String(parsed.userName || ''),
        syncEnabled: parsed.syncEnabled !== false,
        lastSyncedAt: parsed.lastSyncedAt || null,
      };
    }
  } catch {
    // ignore corrupted local storage
  }
  return {
    apiBaseUrl: 'https://your-portal-domain.com',
    token: '',
    userName: '',
    syncEnabled: true,
    lastSyncedAt: null,
  };
}

function formatDurationBn(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem} মি.`;
  if (rem === 0) return `${h} ঘ.`;
  return `${h} ঘ. ${rem} মি.`;
}

export default function App() {
  const [session, setSession] = useState<StoredSession>(() => loadSession());
  const [tab, setTab] = useState<TabKey>(() => (loadSession().token ? 'dashboard' : 'login'));

  const [apiBaseUrl, setApiBaseUrl] = useState(session.apiBaseUrl);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [usageGranted, setUsageGranted] = useState(false);
  const [batteryIgnoring, setBatteryIgnoring] = useState(true);
  const [dailyUsage, setDailyUsage] = useState<DailyUsageSnapshot | null>(null);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const persistSession = useCallback((next: StoredSession) => {
    setSession(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const refreshDeviceState = useCallback(async () => {
    try {
      const [perm, bat] = await Promise.all([
        UsageAccess.isGranted(),
        UsageAccess.isIgnoringBatteryOptimizations(),
      ]);
      setUsageGranted(perm.granted);
      setBatteryIgnoring(bat.ignoring);
      if (perm.granted) {
        const snapshot = await UsageAccess.getDailyUsage();
        setDailyUsage(snapshot);
      } else {
        setDailyUsage(null);
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'ডিভাইস স্ট্যাটাস পড়া যায়নি।');
    }
  }, []);

  useEffect(() => {
    refreshDeviceState();
    const onFocus = () => refreshDeviceState();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshDeviceState]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const cleanBase = apiBaseUrl.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(cleanBase)) {
      setErrorMsg('সঠিক সার্ভার URL দিন (যেমন https://portal.example.com)।');
      return;
    }
    if (!username.trim() || !password) {
      setErrorMsg('ইউজারনেম/ফোন নম্বর এবং পাসওয়ার্ড দিন।');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`${cleanBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data?.token) {
        throw new Error(data?.error || 'লগইন সফল হয়নি।');
      }
      const nextSession: StoredSession = {
        apiBaseUrl: cleanBase,
        token: data.token,
        userName: data.user?.contactName || data.user?.username || username.trim(),
        syncEnabled: true,
        lastSyncedAt: session.lastSyncedAt,
      };
      persistSession(nextSession);
      await UsageAccess.configureSync({
        apiBaseUrl: cleanBase,
        token: data.token,
        enabled: true,
      });
      setPassword('');
      setStatusMsg('লগইন সম্পন্ন হয়েছে। ব্যাকগ্রাউন্ড সিংক কনফিগার করা হয়েছে।');
      setTab(usageGranted ? 'dashboard' : 'explainer');
    } catch (err: any) {
      setErrorMsg(err?.message || 'সার্ভারে সংযোগ করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSync = async () => {
    if (!session.token) return;
    const nextEnabled = !session.syncEnabled;
    const nextSession = { ...session, syncEnabled: nextEnabled };
    persistSession(nextSession);
    await UsageAccess.configureSync({
      apiBaseUrl: session.apiBaseUrl,
      token: session.token,
      enabled: nextEnabled,
    });
    setStatusMsg(nextEnabled ? 'স্বয়ংক্রিয় সিংক চালু করা হয়েছে।' : 'স্বয়ংক্রিয় সিংক সাময়িকভাবে বন্ধ করা হয়েছে।');
  };

  const handleSyncNow = async () => {
    if (!session.token) {
      setTab('login');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await UsageAccess.configureSync({
        apiBaseUrl: session.apiBaseUrl,
        token: session.token,
        enabled: session.syncEnabled,
      });

      if (Capacitor.isNativePlatform()) {
        const nativeRes = await UsageAccess.syncNow();
        if (!nativeRes.synced) {
          throw new Error(nativeRes.message || 'সিংক ব্যর্থ হয়েছে।');
        }
        await refreshDeviceState();
      } else {
        throw new Error('ওয়েব প্রিভিউতে Android UsageStats নেই; রিয়েল ডিভাইসে APK থেকে সিংক করুন।');
      }

      const nowIso = new Date().toISOString();
      persistSession({ ...session, lastSyncedAt: nowIso });
      setStatusMsg('আজকের সারসংক্ষেপ ডেটা সফলভাবে পোর্টালে সিংক হয়েছে।');
    } catch (err: any) {
      setErrorMsg(err?.message || 'সিংক করতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCompanionData = async () => {
    if (!session.token) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`${session.apiBaseUrl}/api/my-time/data?scope=screen_time`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'ডেটা মুছা যায়নি।');
      }
      setConfirmDeleteOpen(false);
      setStatusMsg(`পোর্টাল থেকে স্ক্রিন টাইম ডেটা মুছে ফেলা হয়েছে (${data.deletedScreenTimeRecords || 0}টি রেকর্ড)।`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'ডেটা মুছতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await UsageAccess.configureSync({ apiBaseUrl: session.apiBaseUrl, token: '', enabled: false });
    persistSession({
      apiBaseUrl: session.apiBaseUrl,
      token: '',
      userName: '',
      syncEnabled: false,
      lastSyncedAt: null,
    });
    setTab('login');
  };

  return (
    <div className="app-shell">
      <div className="header-bar">
        <div>
          <h1 className="brand-title">কোটবাড়ি দাওয়াহ কম্প্যানিয়ন</h1>
          <p className="brand-sub">
            {session.userName ? `সংযুক্ত: ${session.userName}` : 'নিরাপদ স্ক্রিন টাইম সিংক'}
          </p>
        </div>
        <span className={`badge ${usageGranted ? 'badge-ok' : 'badge-warn'}`}>
          {usageGranted ? 'অনুমতি সক্রিয়' : 'অনুমতি বাকি'}
        </span>
      </div>

      <div className="tab-row">
        <button
          type="button"
          className={`tab-btn ${tab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setTab('dashboard')}
        >
          ড্যাশবোর্ড
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'explainer' ? 'active' : ''}`}
          onClick={() => setTab('explainer')}
        >
          গোপনীয়তা ও অনুমতি
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'login' ? 'active' : ''}`}
          onClick={() => setTab('login')}
        >
          একাউন্ট
        </button>
      </div>

      {statusMsg && <div className="msg-box">{statusMsg}</div>}
      {errorMsg && <div className="msg-box msg-err">{errorMsg}</div>}

      {tab === 'login' && (
        <form className="card" onSubmit={handleLogin}>
          <h2>পোর্টাল একাউন্ট সংযুক্ত করুন</h2>
          <label className="label" htmlFor="api-base">পোর্টাল সার্ভার URL</label>
          <input
            id="api-base"
            className="input"
            type="url"
            value={apiBaseUrl}
            onChange={(e) => setApiBaseUrl(e.target.value)}
            placeholder="https://your-portal-domain.com"
            required
          />
          <label className="label" htmlFor="login-user">ইউজারনেম বা মোবাইল নম্বর</label>
          <input
            id="login-user"
            className="input"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="আপনার পোর্টাল ইউজারনেম"
            required
          />
          <label className="label" htmlFor="login-pass">পাসওয়ার্ড</label>
          <input
            id="login-pass"
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'যাচাই হচ্ছে...' : 'লগইন ও সিংক সক্রিয় করুন'}
          </button>

          {session.token && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: 10 }}
              onClick={handleLogout}
            >
              লগআউট করুন
            </button>
          )}
        </form>
      )}

      {tab === 'explainer' && (
        <div className="card">
          <h2>Usage Access অনুমতি ও গোপনীয়তা</h2>
          <p className="muted">
            অটোমেটিক স্ক্রিন টাইম সিংক শুধুমাত্র আপনার সম্মতিতে দৈনিক সারাংশ পোর্টালে পাঠায়।
          </p>

          <p style={{ marginTop: 12, marginBottom: 4, fontSize: 13, fontWeight: 700 }}>
            ১. যা পড়া হয়:
          </p>
          <ul className="list-clean">
            <li>দৈনিক মোট মোবাইল স্ক্রিন টাইম (মিনিট) ও আনলক সংখ্যা</li>
            <li>ক্যাটাগরি-ভিত্তিক সময় (সোশ্যাল, ভিডিও, গেমস, ইসলামিক, অন্যান্য)</li>
            <li>শীর্ষ ব্যবহৃত অ্যাপের নাম ও মোট ব্যবহার সময়</li>
          </ul>

          <p style={{ marginTop: 12, marginBottom: 4, fontSize: 13, fontWeight: 700 }}>
            ২. যা কখনোই পড়া বা সংগ্রহ করা হয় না:
          </p>
          <ul className="list-clean">
            <li>ব্রাউজার URL, সার্চ হিস্ট্রি বা দেখা ওয়েবপেইজ</li>
            <li>মেসেজ, চ্যাট, নোটিফিকেশনের লেখা বা কলের বিবরণ</li>
            <li>কীস্ট্রোক, পাসওয়ার্ড, স্ক্রিনশট, ক্যামেরা বা লোকেশন</li>
          </ul>

          <p style={{ marginTop: 12, marginBottom: 12, fontSize: 13, fontWeight: 700 }}>
            ৩. যেকোনো সময় বন্ধ বা মুছে ফেলার সুবিধা:
          </p>
          <p className="muted" style={{ marginBottom: 14 }}>
            ড্যাশবোর্ড থেকে এক ট্যাপে সিংক বন্ধ করতে পারবেন অথবা Android সেটিংস থেকে Usage Access তুলে নিতে পারবেন।
          </p>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => UsageAccess.openSettings()}
          >
            Usage Access সেটিংস খুলুন
          </button>
        </div>
      )}

      {tab === 'dashboard' && (
        <>
          {!usageGranted && (
            <div className="card">
              <h2>অনুমতি প্রয়োজন</h2>
              <p className="muted" style={{ marginBottom: 12 }}>
                দৈনিক স্ক্রিন টাইম হিসাব করতে Android Usage Access অনুমতি দিন। কোনো ব্যক্তিগত কনটেন্ট বা URL পড়া হয় না।
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => UsageAccess.openSettings()}
              >
                Usage Access সেটিংস খুলুন
              </button>
            </div>
          )}

          {usageGranted && !batteryIgnoring && (
            <div className="card">
              <h2>ব্যাটারি অপ্টিমাইজেশন সতর্কতা</h2>
              <p className="muted" style={{ marginBottom: 12 }}>
                কিছু ফোনে ব্যাকগ্রাউন্ড সিংক চালু রাখতে ব্যাটারি অপ্টিমাইজেশন থেকে ছাড় দেওয়া প্রয়োজন হতে পারে।
              </p>
              <button
                type="button"
                className="btn btn-warn"
                onClick={() => UsageAccess.requestIgnoreBatteryOptimizations()}
              >
                ব্যাটারি অপ্টিমাইজেশন ছাড় দিন
              </button>
            </div>
          )}

          <div className="card">
            <h2>আজকের ডিভাইস সারাংশ</h2>
            <div className="stat-grid">
              <div className="stat-box">
                <div className="muted">মোট স্ক্রিন টাইম</div>
                <div className="stat-val">
                  {dailyUsage ? formatDurationBn(dailyUsage.minutes) : '—'}
                </div>
              </div>
              <div className="stat-box">
                <div className="muted">আনলক / পিকআপ</div>
                <div className="stat-val">
                  {dailyUsage ? `${dailyUsage.pickups} বার` : '—'}
                </div>
              </div>
            </div>

            {dailyUsage && (
              <div className="muted" style={{ marginBottom: 12 }}>
                ক্যাটাগরি: সোশ্যাল {dailyUsage.categories.social} মি. · ভিডিও {dailyUsage.categories.video} মি. · গেমস {dailyUsage.categories.games} মি. · ইসলামিক {dailyUsage.categories.islamic} মি. · অন্যান্য {dailyUsage.categories.other} মি.
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !usageGranted}
              onClick={handleSyncNow}
            >
              {busy ? 'সিংক হচ্ছে...' : 'এখনই সিংক করুন'}
            </button>
          </div>

          <div className="card">
            <h2>সিংক ও গোপনীয়তা নিয়ন্ত্রণ</h2>
            <p className="muted" style={{ marginBottom: 10 }}>
              সর্বশেষ সিংক: {session.lastSyncedAt ? new Date(session.lastSyncedAt).toLocaleString('bn-BD') : 'এখনো হয়নি'}
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginBottom: 10 }}
              disabled={!session.token}
              onClick={handleToggleSync}
            >
              {session.syncEnabled ? 'স্বয়ংক্রিয় সিংক বন্ধ করুন (Pause)' : 'স্বয়ংক্রিয় সিংক চালু করুন'}
            </button>

            {!confirmDeleteOpen ? (
              <button
                type="button"
                className="btn btn-danger"
                disabled={!session.token || busy}
                onClick={() => setConfirmDeleteOpen(true)}
              >
                কম্প্যানিয়ন স্ক্রিন টাইম ডেটা মুছুন
              </button>
            ) : (
              <div className="msg-box msg-err" style={{ marginBottom: 0 }}>
                <div style={{ marginBottom: 8 }}>
                  পোর্টাল থেকে আপনার সব স্ক্রিন টাইম রেকর্ড স্থায়ীভাবে মুছে ফেলতে চান?
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={handleDeleteCompanionData}
                  >
                    হ্যাঁ, মুছুন
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmDeleteOpen(false)}
                  >
                    বাতিল
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
