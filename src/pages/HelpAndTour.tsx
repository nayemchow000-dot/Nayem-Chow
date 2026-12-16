import React, { useState, useEffect } from 'react';
import {
  HelpCircle,
  Play,
  Compass,
  Mic,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  FlaskConical,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTour } from '../tour/TourProvider';
import { runTourHealthCheck, TOUR_VERSION } from '../lib/tours';
import {
  getTourPracticeInterceptLog,
  clearTourPracticeInterceptLog,
  onTourInterceptLogChange,
  type TourInterceptLogEntry,
} from '../tour/demoInterceptor';
import { toBanglaDigits } from '../lib/dhakaTime';
import PageChrome from '../components/PageChrome';
import { Button, Card, CardContent, CardHeader, CardTitle } from '../components/ui';

const FAQ_ITEMS = [
  {
    q: '“সদস্য ও পরিচিতজন” আর “লগইন অ্যাকাউন্ট” কি একই জিনিস?',
    a: 'না। “সদস্য ও পরিচিতজন” হলো দাওয়াহ তালিকার ভাইদের প্রোফাইল (নাম, এলাকা, সালাত ও ১৬-ধাপের অগ্রগতি)। আর “লগইন অ্যাকাউন্ট” (প্রশাসন মেনুতে) হলো অ্যাপে পাসওয়ার্ড দিয়ে ঢোকার অ্যাকাউন্ট। একজন অ্যাডমিন নতুন সদস্য যোগ করে পরে চাইলে তার জন্য লগইন অ্যাকাউন্ট বানিয়ে প্রোফাইল সংযুক্ত করে দিতে পারেন।',
  },
  {
    q: 'নতুন সদস্য যোগ করার সহজ উপায় কী কী?',
    a: 'চারটি সহজ জায়গা থেকে নতুন সদস্য যোগ করা যায়: (১) হোম লঞ্চারের সবুজ “+” বাটন, (২) উপরে ডানের স্থায়ী “+ নতুন যোগ করুন” বাটন, (৩) ⌘K সার্চ বারে “নতুন সদস্য” লিখে, এবং (৪) বাম দিকের “সদস্য ও পরিচিতজন” পেজে গিয়ে।',
  },
  {
    q: 'সদস্যদের ব্যক্তিগত আমল কি অ্যাডমিন দেখতে পারেন?',
    a: 'সদস্যের সম্মতি ছাড়া নয়। “গোপনীয়তা ও শেয়ারিং” পেজে সদস্য নিজে মনিটরিং ON/OFF করতে পারেন এবং কোন কোন তথ্য (দৈনিক আমল, প্রোডাক্টিভ সময়, স্ক্রিন টাইম, নোট) শেয়ার হবে তা আলাদাভাবে নিয়ন্ত্রণ করেন।',
  },
  {
    q: 'প্র্যাকটিস মোডে ট্যুর করলে কি আসল ডাটা বদলে যায়?',
    a: 'কখনোই না। প্র্যাকটিস মোডে সব লেখার API কল (POST/PUT/DELETE) ক্লায়েন্টেই আটকে নকল সফল রেসপন্স দেওয়া হয়, ফলে কোনো আসল ডাটাবেজ রেকর্ড পরিবর্তিত বা মুছে যায় না।',
  },
];

export default function HelpAndTour() {
  const { user, isAdmin, isCoordinator, featureFlags } = useAuth();
  const {
    startTour,
    resumeTour,
    startWhatsNewTour,
    resetTourProgress,
    primaryProgress,
    hasPausedTour,
    hasWhatsNew,
  } = useTour();

  const [interceptLog, setInterceptLog] = useState<TourInterceptLogEntry[]>(() =>
    getTourPracticeInterceptLog()
  );
  const [healthResult, setHealthResult] = useState<ReturnType<typeof runTourHealthCheck> | null>(null);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  useEffect(() => {
    return onTourInterceptLogChange(() => {
      setInterceptLog(getTourPracticeInterceptLog());
    });
  }, []);

  if (!user) return null;

  const handleRunHealthCheck = () => {
    const res = runTourHealthCheck({
      role: user.role,
      permissions: user.permissions,
      featureFlags,
    });
    setHealthResult(res);
  };

  const handleReset = async () => {
    await resetTourProgress();
    setResetMsg('ট্যুরের অগ্রগতি রিসেট করা হয়েছে। এখন আবার শুরু থেকে দেখতে পারেন।');
    setTimeout(() => setResetMsg(null), 4000);
  };

  const voiceCommands = isCoordinator
    ? [
        { cmd: '“ট্যুর শুরু করো” / “পরের ধাপ” / “আগের ধাপ” / “ট্যুর বাদ দাও”', desc: 'ভয়েস দিয়েই গাইডেড ট্যুর নিয়ন্ত্রণ করুন' },
        { cmd: '“আজ কার খোঁজ নেওয়া দরকার?”', desc: 'কেয়ার রাডারে জরুরি ফলোআপ তালিকা দেখুন' },
        { cmd: '“নতুন ভাই যোগ করো রহিম, এলাকা কোটবাড়ি”', desc: 'ভয়েসেই নতুন সদস্য যোগ করার প্রিভিউ খুলুন' },
        { cmd: '“করিম ভাইয়ের প্রোফাইল খোলো”', desc: 'সরাসরি সদস্যের প্রোফাইলে চলে যান' },
        { cmd: '“আজকের কাজ পেজে যাও” / “সদস্য তালিকায় যাও”', desc: 'যেকোনো মেনু বা ঘরে নেভিগেট করুন' },
        { cmd: '“থিম বদলাও” / “আইভরি থিম চালু করো”', desc: 'সাথে সাথে থিম পরিবর্তন করুন' },
        { cmd: '“মাসআলা: সফরে নামাজ কসর কখন পড়ব?”', desc: 'কুরআন ও সহিহ হাদিসের দলিলসহ উত্তর জানুন' },
      ]
    : [
        { cmd: '“ট্যুর শুরু করো” / “পরের ধাপ” / “আগের ধাপ” / “ট্যুর বাদ দাও”', desc: 'ভয়েস দিয়েই গাইডেড ট্যুর নিয়ন্ত্রণ করুন' },
        { cmd: '“আজ ফজরের জামাতে গিয়েছি” / “কুরআন তিলাওয়াত করেছি”', desc: 'আমার আমল চেকলিস্টে টিক দিন' },
        { cmd: '“আজকের রিপোর্ট জমা দাও” / “আজ বাদ দাও”', desc: 'দৈনিক রিপোর্ট জমা বা স্কিপ করুন' },
        { cmd: '“নোটে লেখো আজ সুন্দর বয়ান শুনেছি”', desc: 'ব্যক্তিগত নোট সংরক্ষণ করুন' },
        { cmd: '“মনিটরিং চালু করো” / “মনিটরিং বন্ধ করো”', desc: 'শেয়ারিং ও মনিটরিং নিয়ন্ত্রণ করুন' },
        { cmd: '“আমার সময় পেজে যাও” / “গোপনীয়তা পেজ খোলো”', desc: 'দ্রুত নির্ধারিত পেজে যান' },
        { cmd: '“মাসআলা: সফরে নামাজ কসর কখন পড়ব?”', desc: 'কুরআন ও সহিহ হাদিসের দলিলসহ উত্তর জানুন' },
      ];

  const statusText = !primaryProgress
    ? 'এখনো শুরু করা হয়নি'
    : primaryProgress.status === 'completed'
    ? 'সম্পন্ন হয়েছে'
    : primaryProgress.status === 'skipped'
    ? 'বাদ দেওয়া হয়েছিল'
    : `ধাপ ${toBanglaDigits((primaryProgress.lastStep || 0) + 1)}-এ থেমে আছে`;

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <PageChrome />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="eyebrow text-accent">HELP & INTERACTIVE GUIDE</div>
          <h1 className="text-2xl sm:text-3xl font-serif italic text-text flex items-center gap-2.5 mt-1">
            <HelpCircle className="w-6 h-6 text-accent" />
            সাহায্য ও গাইডেড ট্যুর
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            অ্যাপের প্রতিটি ঘর ও ফিচার হাতে-কলমে শিখুন, ভয়েস কমান্ড দেখুন এবং সাধারণ প্রশ্নের উত্তর জানুন।
          </p>
        </div>
      </div>

      {/* Interactive Tour Control Card */}
      <Card data-tour="help-tour-card" className="border-accent/30">
        <CardHeader className="border-b border-line-1 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                <Compass className="w-5 h-5 text-accent" />
                <span>ইন্টারেক্টিভ অ্যাপ গাইডেড ট্যুর (ভার্সন {toBanglaDigits(TOUR_VERSION)})</span>
              </CardTitle>
              <p className="text-xs text-muted mt-1">
                বর্তমান অবস্থা: <strong className="text-accent-strong">{statusText}</strong>
                {primaryProgress?.openCount ? ` · দেখা হয়েছে ${toBanglaDigits(primaryProgress.openCount)} বার` : ''}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <p className="text-xs sm:text-sm text-text/90 leading-relaxed">
            আপনার ভূমিকার ({isAdmin ? 'অ্যাডমিন' : isCoordinator ? 'দায়িত্বশীল' : 'সদস্য'}) জন্য ধাপে ধাপে সহজ বাংলা নির্দেশনা।{' '}
            <strong>প্র্যাকটিস মোডে</strong> ক্লিক করলে আপনি আসল ডাটা না বদলেই বাটনে ট্যাপ করে ও ফর্ম খুলে অনুশীলন করতে পারবেন।
          </p>

          {resetMsg && (
            <div className="p-3 rounded-xl bg-accent/15 border border-accent/35 text-xs text-accent-strong flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{resetMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {hasPausedTour && (
              <Button type="button" onClick={() => resumeTour(false)} className="gap-1.5 text-xs min-h-[42px]">
                <Play className="w-3.5 h-3.5" />
                আগের জায়গা থেকে চালিয়ে যান
              </Button>
            )}
            <Button
              type="button"
              onClick={() => startTour({ practice: false, fromBeginning: true })}
              variant={hasPausedTour ? 'outline' : 'default'}
              className="gap-1.5 text-xs min-h-[42px]"
            >
              <Play className="w-3.5 h-3.5" />
              ট্যুর শুরু করুন (~৩ মিনিট)
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => startTour({ practice: true, fromBeginning: true })}
              className="gap-1.5 text-xs min-h-[42px] border-accent/40 text-accent-strong"
            >
              <FlaskConical className="w-3.5 h-3.5 text-accent" />
              প্র্যাকটিস মোডে করে দেখি
            </Button>
            {hasWhatsNew && (
              <Button
                type="button"
                variant="outline"
                onClick={() => startWhatsNewTour()}
                className="gap-1.5 text-xs min-h-[42px]"
              >
                <Sparkles className="w-3.5 h-3.5 text-soon" />
                নতুন কী এলো
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={handleReset}
              className="gap-1.5 text-xs min-h-[42px] text-muted hover:text-text"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              ট্যুর রিসেট
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Voice Commands Cheatsheet */}
      <Card data-tour="help-voice-commands">
        <CardHeader className="border-b border-line-1 pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Mic className="w-4 h-4 text-accent" />
            <span>ভয়েস কমান্ড তালিকা (বাংলায় কী কী বলতে পারেন)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {voiceCommands.map((vc, i) => (
              <div key={i} className="p-3 rounded-2xl bg-surface-2/80 border border-line-1 space-y-1">
                <div className="text-xs font-semibold text-accent-strong">{vc.cmd}</div>
                <div className="text-xs text-muted">{vc.desc}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.dispatchEvent(new CustomEvent('kotbari-open-voice-center'))}
              className="gap-1.5 text-xs"
            >
              <Mic className="w-3.5 h-3.5 text-accent" />
              এখনই ভয়েস কমান্ড পরীক্ষা করুন
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* FAQ */}
      <Card>
        <CardHeader className="border-b border-line-1 pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-accent" />
            <span>সাধারণ প্রশ্ন ও উত্তর (FAQ)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4 space-y-3">
          {FAQ_ITEMS.map((item, idx) => (
            <div key={idx} className="p-3.5 rounded-2xl bg-surface-2/70 border border-line-1 space-y-1">
              <div className="text-xs sm:text-sm font-bold text-text">{item.q}</div>
              <p className="text-xs text-muted leading-relaxed">{item.a}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Tour Health Check & Practice Intercept Proof Log */}
      <Card data-tour="help-health-check">
        <CardHeader className="border-b border-line-1 pb-3 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm sm:text-base flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-accent" />
              <span>ট্যুর হেলথ চেক ও প্র্যাকটিস ইন্টারসেপ্ট লগ</span>
            </CardTitle>
            <p className="text-[11px] text-muted mt-0.5">
              ট্যুরের প্রতিটি ধাপের `menuConfig` সংযোগ ও প্র্যাকটিস মোডের নিরাপদ ব্লক লগ যাচাই করুন
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleRunHealthCheck} className="text-xs shrink-0">
            হেলথ চেক চালান
          </Button>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          {healthResult && (
            <div className="p-3.5 rounded-2xl bg-surface-2/80 border border-line-2 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-text">
                  মোট ধাপ: {toBanglaDigits(healthResult.totalSteps)}টি · মেনু সংযোগ:{' '}
                  {healthResult.invalidMenuIds.length === 0 ? 'সবগুলো সঠিক' : `${toBanglaDigits(healthResult.invalidMenuIds.length)}টি সমস্যা`}
                </span>
                <span
                  className={
                    healthResult.ok
                      ? 'text-accent-strong font-bold'
                      : 'text-soon font-bold flex items-center gap-1'
                  }
                >
                  {!healthResult.ok && <AlertTriangle className="w-3.5 h-3.5" />}
                  {healthResult.ok ? 'হেলথ চেক পাস' : 'সতর্কতা'}
                </span>
              </div>
              <div className="text-[11px] text-muted">
                বর্তমান স্ক্রিনে তাৎক্ষণিক দৃশ্যমান টার্গেট: {toBanglaDigits(healthResult.presentNowCount)}টি (অন্য পেজের ধাপগুলোতে ট্যুর স্বয়ংক্রিয়ভাবে নেভিগেট করে)
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-text">
                প্র্যাকটিস মোড ইন্টারসেপ্ট লগ ({toBanglaDigits(interceptLog.length)}টি কল আটকে রাখা হয়েছে)
              </span>
              {interceptLog.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearTourPracticeInterceptLog()}
                  className="text-[11px] text-muted hover:text-text flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> পরিষ্কার করুন
                </button>
              )}
            </div>
            {interceptLog.length === 0 ? (
              <div className="p-3 rounded-xl bg-surface-1 border border-line-1 text-xs text-muted">
                এখনো কোনো প্র্যাকটিস মোড মিউটেশন ইন্টারসেপ্ট হয়নি। “প্র্যাকটিস মোডে করে দেখি” চালিয়ে যেকোনো সেভ বাটনে চাপলে এখানে প্রমাণ দেখাবে।
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {interceptLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl bg-surface-2/70 border border-line-1 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-accent-strong mr-2">{entry.method}</span>
                      <span className="font-mono text-[11px] text-text truncate">{entry.path}</span>
                      <div className="text-[11px] text-muted">{entry.summary}</div>
                    </div>
                    <span className="text-[10px] text-muted shrink-0 tabular-nums">
                      {new Date(entry.timestamp).toLocaleTimeString('bn-BD')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
