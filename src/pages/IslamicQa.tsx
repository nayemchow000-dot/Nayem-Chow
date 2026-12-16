import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  BookOpen,
  Search,
  Send,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  ThumbsUp,
  ThumbsDown,
  Copy,
  Check,
  Mic,
  Square,
  Volume2,
  Trash2,
  Plus,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  EyeOff,
  Clock,
  CheckCircle2,
  Loader2,
  GraduationCap,
  MessageSquare,
  Database,
  History,
} from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../components/ui';
import PageChrome from '../components/PageChrome';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { toBanglaDigits } from '../lib/dhakaTime';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import type {
  IslamicMadhhab,
  QaAnswerPayload,
  QaMessageRecord,
  QaThreadRecord,
  ResearchJobRecord,
  ScholarQuestionRecord,
  VerifiedAnswerRecord,
} from '../types';

const MADHHAB_OPTIONS: Array<{ value: IslamicMadhhab; label: string }> = [
  { value: 'hanafi', label: 'হানাফি (ডিফল্ট)' },
  { value: 'all', label: 'সব মত' },
  { value: 'shafii', label: 'শাফেয়ি' },
  { value: 'maliki', label: 'মালেকি' },
  { value: 'hanbali', label: 'হাম্বলি' },
];

const TOPIC_CHIPS: Array<{ key: string; label: string; sampleQ: string }> = [
  { key: 'salah', label: 'সালাত ও সফর', sampleQ: 'সফরে নামাজ কসর কখন ও কীভাবে পড়ব?' },
  { key: 'wudu', label: 'ওযু ও পবিত্রতা', sampleQ: 'হানাফি মতে ওযু ভঙ্গের প্রধান কারণগুলো কী কী?' },
  { key: 'fasting', label: 'রোজা ও সিয়াম', sampleQ: 'রোজা অবস্থায় ভুলে কিছু খেয়ে ফেললে কী হবে?' },
  { key: 'zakat', label: 'যাকাত ও দান', sampleQ: 'যাকাতের নিসাব ও হিসাব করার নিয়ম কী?' },
  { key: 'transactions', label: 'লেনদেন ও ব্যবসা', sampleQ: 'সুদ (রিবা) ও হালাল ব্যবসার শরয়ী বিধান কী?' },
  { key: 'family', label: 'পরিবার ও হক', sampleQ: 'পিতা-মাতা ও পরিবারের প্রতি ইসলামের নির্দেশ কী?' },
  { key: 'akhlaq', label: 'আখলাক ও গীবত', sampleQ: 'গীবত কী এবং এর থেকে বাঁচার উপায় কী?' },
  { key: 'dawah', label: 'দাওয়াহর পদ্ধতি', sampleQ: 'দাওয়াহ দেওয়ার সঠিক কুরআনিক ও নববী পদ্ধতি কী?' },
  { key: 'aqeedah', label: 'আকীদা ও তাওহীদ', sampleQ: 'কাউকে তাকফির বা কাফের বলার ব্যাপারে শরয়ী সতর্কতা কী?' },
];

const VERIFICATION_META: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' }
> = {
  scholar_verified: { label: '✓ আলেম কর্তৃক যাচাইকৃত', variant: 'success' },
  verified: { label: '✓ সূত্র যাচাইকৃত', variant: 'success' },
  partial: { label: '⚠ আংশিক সূত্র', variant: 'warning' },
  insufficient: { label: '✗ পর্যাপ্ত সূত্র নেই', variant: 'destructive' },
  crisis: { label: 'জরুরি সহায়তা বার্তা', variant: 'warning' },
  refused: { label: 'নীতিমালা সতর্কতা', variant: 'secondary' },
};

function speakShortBangla(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 320));
    utter.lang = 'bn-BD';
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech issues
  }
}

export default function IslamicQa() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isAdmin, hasPermission, featureFlags } = useAuth();
  const canAnswerScholar = isAdmin || hasPermission('answerQuestions');

  const initialTab = searchParams.get('tab');
  const [activeSection, setActiveSection] = useState<'chat' | 'kb' | 'faq' | 'scholar'>(
    initialTab === 'kb' || initialTab === 'faq' || initialTab === 'scholar' ? initialTab : 'chat'
  );
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [threads, setThreads] = useState<QaThreadRecord[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    searchParams.get('thread')
  );
  const [messages, setMessages] = useState<QaMessageRecord[]>([]);
  const [incognito, setIncognito] = useState(false);
  const [madhhab, setMadhhab] = useState<IslamicMadhhab>('hanafi');
  const [mode, setMode] = useState<'quick' | 'deep'>('quick');
  const [questionInput, setQuestionInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedDetailIds, setExpandedDetailIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Research jobs
  const [researchJobs, setResearchJobs] = useState<ResearchJobRecord[]>([]);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);

  // Read-only Knowledge Base browse (for all members)
  const [kbSources, setKbSources] = useState<Array<{ id: string; title: string; titleBn?: string | null; type: string; madhhab?: string | null; trustTier: number }>>([]);
  const [kbPassages, setKbPassages] = useState<Array<any>>([]);
  const [kbTotalCount, setKbTotalCount] = useState(0);
  const [kbQuery, setKbQuery] = useState('');
  const [kbSourceFilter, setKbSourceFilter] = useState('all');
  const [kbTypeFilter, setKbTypeFilter] = useState('all');
  const [kbLoading, setKbLoading] = useState(false);

  // FAQ & Scholar Questions
  const [faqs, setFaqs] = useState<VerifiedAnswerRecord[]>([]);
  const [faqQuery, setFaqQuery] = useState('');
  const [myScholarQuestions, setMyScholarQuestions] = useState<ScholarQuestionRecord[]>([]);
  const [deskQuestions, setDeskQuestions] = useState<ScholarQuestionRecord[]>([]);
  const [scholarModalOpen, setScholarModalOpen] = useState(false);
  const [scholarDraftQuestion, setScholarDraftQuestion] = useState('');
  const [scholarDraftPayload, setScholarDraftPayload] = useState<QaAnswerPayload | null>(null);
  const [scholarSubmitting, setScholarSubmitting] = useState(false);
  const [scholarSuccessMsg, setScholarSuccessMsg] = useState<string | null>(null);

  // Scholar Answer Desk modal
  const [answeringQuestion, setAnsweringQuestion] = useState<ScholarQuestionRecord | null>(null);
  const [scholarAnswerText, setScholarAnswerText] = useState('');
  const [scholarRefsText, setScholarRefsText] = useState('');
  const [promoteToFaq, setPromoteToFaq] = useState(true);
  const [savingScholarAnswer, setSavingScholarAnswer] = useState(false);

  // Wrong-report modal for 👎
  const [reportMsgId, setReportMsgId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const recorder = useVoiceRecorder({
    mode: 'command',
    maxDurationSec: 45,
    onTranscribed: ({ transcription }) => {
      if (transcription?.trim()) {
        setQuestionInput((prev) => (prev ? `${prev} ${transcription.trim()}` : transcription.trim()));
      }
    },
  });

  const loadThreads = async () => {
    try {
      const res = await apiFetch('/api/qa/threads');
      if (res.ok) {
        const list = await res.json();
        setThreads(Array.isArray(list) ? list : []);
      }
    } catch {
      // ignore
    }
  };

  const loadThreadMessages = async (tId: string) => {
    try {
      const res = await apiFetch(`/api/qa/threads/${tId}`);
      if (res.ok) {
        const data = await res.json();
        setMessages(Array.isArray(data.messages) ? data.messages : []);
        if (data.thread?.madhhab) {
          setMadhhab(data.thread.madhhab as IslamicMadhhab);
        }
      }
    } catch {
      // ignore
    }
  };

  const loadResearchJobs = async () => {
    try {
      const res = await apiFetch('/api/qa/research-jobs');
      if (res.ok) {
        const list = await res.json();
        setResearchJobs(Array.isArray(list) ? list : []);
      }
    } catch {
      // ignore
    }
  };

  const loadFaq = async () => {
    try {
      const res = await apiFetch(`/api/qa/faq?q=${encodeURIComponent(faqQuery)}`);
      if (res.ok) setFaqs(await res.json());
    } catch {
      // ignore
    }
  };

  const loadScholarData = async () => {
    try {
      const mineRes = await apiFetch('/api/qa/scholar-questions?scope=mine');
      if (mineRes.ok) setMyScholarQuestions(await mineRes.json());
      if (canAnswerScholar) {
        const deskRes = await apiFetch('/api/qa/scholar-questions?scope=desk');
        if (deskRes.ok) setDeskQuestions(await deskRes.json());
      }
    } catch {
      // ignore
    }
  };

  const loadKnowledgeBase = async (opts?: { q?: string; sourceId?: string; type?: string }) => {
    try {
      setKbLoading(true);
      const qVal = opts?.q !== undefined ? opts.q : kbQuery;
      const srcVal = opts?.sourceId !== undefined ? opts.sourceId : kbSourceFilter;
      const typeVal = opts?.type !== undefined ? opts.type : kbTypeFilter;
      const params = new URLSearchParams();
      if (qVal.trim()) params.set('q', qVal.trim());
      if (srcVal && srcVal !== 'all') params.set('sourceId', srcVal);
      if (typeVal && typeVal !== 'all') params.set('type', typeVal);
      const res = await apiFetch(`/api/qa/knowledge-browse?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setKbSources(Array.isArray(data.sources) ? data.sources : []);
        setKbPassages(Array.isArray(data.passages) ? data.passages : []);
        setKbTotalCount(Number(data.totalPassages || 0));
      }
    } catch {
      // ignore
    } finally {
      setKbLoading(false);
    }
  };

  useEffect(() => {
    loadThreads();
    loadResearchJobs();
    loadFaq();
    loadKnowledgeBase();
    loadScholarData();
  }, [canAnswerScholar]);

  useEffect(() => {
    const paramThread = searchParams.get('thread');
    if (paramThread && paramThread !== activeThreadId) {
      setActiveThreadId(paramThread);
      setActiveSection('chat');
    }
    const paramTab = searchParams.get('tab');
    if (paramTab === 'kb' || paramTab === 'faq' || paramTab === 'scholar' || paramTab === 'chat') {
      setActiveSection(paramTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (activeThreadId && !incognito) {
      loadThreadMessages(activeThreadId);
    }
  }, [activeThreadId]);

  useEffect(() => {
    if (messages.length > 0 || asking) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, asking]);

  // Poll active Deep Research jobs every 3.5s
  const hasRunningJobs = useMemo(
    () => researchJobs.some((j) => ['queued', 'searching', 'verifying'].includes(j.status)),
    [researchJobs]
  );

  useEffect(() => {
    if (!hasRunningJobs) return;
    const timer = setInterval(() => {
      loadResearchJobs();
      if (activeThreadId) loadThreadMessages(activeThreadId);
    }, 3500);
    return () => clearInterval(timer);
  }, [hasRunningJobs, activeThreadId]);

  const handleStartNewThread = () => {
    setActiveThreadId(null);
    setMessages([]);
    setSearchParams({});
    setErrorMsg(null);
  };

  const handleDeleteThread = async (tId: string) => {
    try {
      const res = await apiFetch(`/api/qa/threads/${tId}`, { method: 'DELETE' });
      if (res.ok) {
        setThreads((prev) => prev.filter((t) => t.id !== tId));
        if (activeThreadId === tId) {
          handleStartNewThread();
        }
      }
    } catch {
      // ignore
    }
  };

  const handleAsk = async (customQuestion?: string) => {
    const q = (customQuestion ?? questionInput).trim();
    if (!q || asking) return;
    setErrorMsg(null);
    setAsking(true);
    setStatusLabel(
      mode === 'deep'
        ? 'গভীর গবেষণা সারিভুক্ত করছি…'
        : 'যাচাইকৃত জ্ঞানভান্ডার ও সূত্র খুঁজছি…'
    );

    if (!customQuestion) setQuestionInput('');

    // Optimistic user message
    const tempUserMsg: QaMessageRecord = {
      id: `temp-u-${Date.now()}`,
      threadId: activeThreadId || 'temp',
      role: 'user',
      content: q,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      if (mode === 'deep') {
        const res = await apiFetch('/api/qa/deep-research', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: q,
            madhhab,
            threadId: incognito ? null : activeThreadId,
            incognito,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'গবেষণা শুরু করা যায়নি।');
        setResearchJobs((prev) => [data.job, ...prev]);
        setStatusLabel('গভীর গবেষণা পটভূমিতে চলছে (≈১–৩ মিনিট)… সম্পন্ন হলে নিচে দেখাবে।');
      } else {
        setTimeout(() => {
          setStatusLabel((cur) => (cur ? 'দলিল ও সূত্র যাচাই করছি…' : cur));
        }, 700);
        const res = await apiFetch('/api/qa/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: q,
            madhhab,
            threadId: incognito ? null : activeThreadId,
            incognito,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'উত্তর তৈরিতে সমস্যা হয়েছে।');

        if (data.threadId && !incognito) {
          setActiveThreadId(data.threadId);
          setSearchParams({ thread: data.threadId });
          await loadThreadMessages(data.threadId);
          await loadThreads();
        } else {
          const assistantMsg: QaMessageRecord = {
            id: data.messageId || `temp-a-${Date.now()}`,
            threadId: 'incognito',
            role: 'assistant',
            content: data.payload.shortAnswer,
            payload: data.payload,
            verificationStatus: data.payload.verificationStatus,
            createdAt: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, assistantMsg]);
        }
        setStatusLabel(null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'প্রশ্ন প্রেরণে সমস্যা হয়েছে।');
      setStatusLabel(null);
    } finally {
      setAsking(false);
    }
  };

  const handleFeedback = async (msgId: string, rating: 'up' | 'down', reason?: string) => {
    if (msgId.startsWith('temp-')) return;
    try {
      const res = await apiFetch(`/api/qa/messages/${msgId}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating,
          reason: reason || null,
          reportedWrong: rating === 'down',
        }),
      });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, userRating: rating } : m))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleCopyAnswer = (msgId: string, payload: QaAnswerPayload) => {
    const refs = payload.evidence.map((e) => `• ${e.ref}`).join('\n');
    const txt = `প্রশ্ন: ${payload.question}\n\nসংক্ষিপ্ত উত্তর:\n${payload.shortAnswer}${refs ? `\n\nদলিল:\n${refs}` : ''}\n\n(${payload.disclaimer})`;
    navigator.clipboard?.writeText(txt);
    setCopiedId(msgId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const openAskScholarModal = (question: string, payload?: QaAnswerPayload | null) => {
    setScholarDraftQuestion(question);
    setScholarDraftPayload(payload || null);
    setScholarSuccessMsg(null);
    setScholarModalOpen(true);
  };

  const handleSubmitToScholar = async () => {
    if (!scholarDraftQuestion.trim() || scholarSubmitting) return;
    setScholarSubmitting(true);
    try {
      const res = await apiFetch('/api/qa/scholar-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: scholarDraftQuestion.trim(),
          madhhab,
          threadId: activeThreadId,
          aiDraftPayload: scholarDraftPayload,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'পাঠানো যায়নি।');
      }
      setScholarSuccessMsg('আপনার প্রশ্নটি নির্ভরযোগ্য আলেমের কাছে পাঠানো হয়েছে। উত্তর এলে "আলেমকে জিজ্ঞেস" ট্যাবে দেখতে পাবেন।');
      await loadScholarData();
      setTimeout(() => setScholarModalOpen(false), 1400);
    } catch (err: any) {
      setErrorMsg(err?.message || 'আলেমকে পাঠাতে সমস্যা হয়েছে।');
    } finally {
      setScholarSubmitting(false);
    }
  };

  const handleSubmitScholarDeskAnswer = async () => {
    if (!answeringQuestion || !scholarAnswerText.trim() || savingScholarAnswer) return;
    setSavingScholarAnswer(true);
    try {
      const res = await apiFetch(`/api/qa/scholar-questions/${answeringQuestion.id}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scholarAnswer: scholarAnswerText.trim(),
          scholarReferences: scholarRefsText.trim() || null,
          promoteToFaq,
        }),
      });
      if (res.ok) {
        setAnsweringQuestion(null);
        setScholarAnswerText('');
        setScholarRefsText('');
        await loadScholarData();
        await loadFaq();
      }
    } catch {
      // ignore
    } finally {
      setSavingScholarAnswer(false);
    }
  };

  if (!featureFlags.featureIslamicQa && !isAdmin) {
    return (
      <div className="p-8 text-center">
        <Card className="max-w-lg mx-auto p-6">
          <p className="text-muted text-sm">মাসআলা ও প্রশ্নোত্তর ফিচারটি বর্তমানে প্রশাসক কর্তৃক বন্ধ রাখা হয়েছে।</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-14">
      <PageChrome />

      {/* Header */}
      <div data-tour="islamic-qa-hero" className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="eyebrow flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-accent" />
            EVIDENCE-GROUNDED ISLAMIC Q&amp;A
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif italic tracking-tight text-text mt-1">
            মাসআলা ও প্রশ্নোত্তর
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            কুরআন, সহিহ হাদিস ও প্রামাণ্য ফিকহ থেকে সরাসরি যাচাইকৃত দলিলসহ উত্তর — কোনো অনুমান বা মনগড়া তথ্য নয়।
          </p>
        </div>

        {/* Section Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={activeSection === 'chat' ? 'default' : 'outline'}
            onClick={() => {
              setActiveSection('chat');
              setSearchParams(activeThreadId ? { thread: activeThreadId } : {});
            }}
            className="gap-1.5 text-xs"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            প্রশ্নোত্তর চ্যাট
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeSection === 'kb' ? 'default' : 'outline'}
            onClick={() => {
              setActiveSection('kb');
              setSearchParams({ tab: 'kb' });
              loadKnowledgeBase();
            }}
            className="gap-1.5 text-xs"
          >
            <Database className="w-3.5 h-3.5" />
            জ্ঞানভান্ডার ({toBanglaDigits(kbTotalCount || kbPassages.length)})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeSection === 'faq' ? 'default' : 'outline'}
            onClick={() => {
              setActiveSection('faq');
              setSearchParams({ tab: 'faq' });
              loadFaq();
            }}
            className="gap-1.5 text-xs"
          >
            <BookOpen className="w-3.5 h-3.5" />
            যাচাইকৃত FAQ ({toBanglaDigits(faqs.length)})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeSection === 'scholar' ? 'default' : 'outline'}
            onClick={() => {
              setActiveSection('scholar');
              setSearchParams({ tab: 'scholar' });
              loadScholarData();
            }}
            className="gap-1.5 text-xs"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            আলেমকে জিজ্ঞেস
            {canAnswerScholar && deskQuestions.filter((q) => q.status === 'open').length > 0 && (
              <Badge variant="warning" className="ml-1 px-1.5 py-0 text-[10px]">
                {toBanglaDigits(deskQuestions.filter((q) => q.status === 'open').length)}
              </Badge>
            )}
          </Button>
        </div>
      </div>

      {/* SECTION 1: MAIN CHAT */}
      {activeSection === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Sidebar: Threads & Deep Research Jobs (Compact collapsible on mobile) */}
          <Card className="lg:col-span-4 xl:col-span-3">
            <CardContent className="p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleStartNewThread}
                  className="flex-1 min-w-[100px] gap-1.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  নতুন প্রশ্ন
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={incognito ? 'default' : 'outline'}
                  onClick={() => {
                    setIncognito((v) => !v);
                    if (!incognito) setActiveThreadId(null);
                  }}
                  title="ইনকগনিটো প্রশ্ন: ইতিহাস সংরক্ষণ হবে না"
                  className="gap-1 text-xs"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  {incognito ? 'ইনকগনিটো চালু' : 'ইনকগনিটো'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setMobileHistoryOpen((v) => !v)}
                  className="lg:hidden gap-1 text-xs"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>ইতিহাস ({toBanglaDigits(threads.length)})</span>
                  {mobileHistoryOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </Button>
              </div>

              {incognito && (
                <div className="p-2.5 rounded-xl bg-accent/10 border border-accent/25 text-[11px] text-accent-strong">
                  ইনকগনিটো মোড চালু: এই প্রশ্নোত্তর ডাটাবেজে আপনার ইতিহাসে সংরক্ষণ হবে না।
                </div>
              )}

              <div className={mobileHistoryOpen ? 'space-y-3' : 'hidden lg:block lg:space-y-3'}>
                {/* Research jobs status */}
                {researchJobs.length > 0 && (
                  <div className="space-y-2 border-t border-line-1 pt-3">
                    <div className="text-[11px] font-semibold text-muted uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-accent" />
                      গভীর গবেষণা (Deep Research)
                    </div>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {researchJobs.slice(0, 5).map((job) => (
                        <div key={job.id} className="p-2.5 rounded-xl glass-2 text-xs space-y-1.5">
                          <div className="font-medium text-text line-clamp-2">{job.question}</div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted flex items-center gap-1">
                              {job.status === 'completed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-good" />
                              ) : job.status === 'failed' ? (
                                <XCircle className="w-3.5 h-3.5 text-bad" />
                              ) : (
                                <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" />
                              )}
                              {job.progressLabelBn || job.status}
                            </span>
                            {job.status === 'completed' && job.fullReportText && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-6 px-2 text-[10px] text-accent-strong"
                                onClick={() =>
                                  setExpandedReportId((cur) => (cur === job.id ? null : job.id))
                                }
                              >
                                পূর্ণ রিপোর্ট
                              </Button>
                            )}
                          </div>
                          {expandedReportId === job.id && job.fullReportText && (
                            <div className="mt-2 p-2.5 rounded-lg bg-surface-1 border border-line-1 text-[11px] text-text/90 whitespace-pre-wrap max-h-60 overflow-y-auto">
                              {job.fullReportText}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Thread History */}
                <div className="space-y-2 border-t border-line-1 pt-3">
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span className="font-semibold uppercase tracking-wider">পূর্বের প্রশ্নসমূহ</span>
                    <span className="text-[10px]">শুধু আপনিই দেখবেন</span>
                  </div>
                  {threads.length === 0 ? (
                    <p className="text-xs text-muted py-2">এখনো কোনো প্রশ্ন সংরক্ষিত নেই।</p>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {threads.map((t) => {
                      const active = activeThreadId === t.id && !incognito;
                      return (
                        <div
                          key={t.id}
                          className={`flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 border transition-colors ${
                            active
                              ? 'bg-accent/15 border-accent/35 text-text'
                              : 'glass-2 border-transparent text-muted hover:text-text'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setIncognito(false);
                              setActiveThreadId(t.id);
                              setSearchParams({ thread: t.id });
                            }}
                            className="flex-1 text-left text-xs font-medium truncate"
                          >
                            {t.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteThread(t.id)}
                            aria-label="আলাপ মুছুন"
                            className="p-1 rounded-lg hover:bg-bad-soft hover:text-bad text-muted shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Main Q&A Area */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-4">
            {/* Controls Bar */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Madhhab Selector */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted mr-1">মাযহাব:</span>
                    {MADHHAB_OPTIONS.map((m) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => setMadhhab(m.value)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-medium border transition-colors ${
                          madhhab === m.value
                            ? 'bg-accent/18 border-accent/40 text-accent-strong'
                            : 'glass-2 border-line-1 text-muted hover:text-text'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {/* Mode Toggle */}
                  <div className="flex items-center gap-1.5 bg-surface-1 p-1 rounded-xl border border-line-1">
                    <button
                      type="button"
                      onClick={() => setMode('quick')}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                        mode === 'quick'
                          ? 'bg-accent text-bg font-semibold'
                          : 'text-muted hover:text-text'
                      }`}
                    >
                      ⚡ দ্রুত উত্তর
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('deep')}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                        mode === 'deep'
                          ? 'bg-accent text-bg font-semibold'
                          : 'text-muted hover:text-text'
                      }`}
                    >
                      🔎 গভীর গবেষণা
                    </button>
                  </div>
                </div>

                {/* Topic Chips */}
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-line-1">
                  {TOPIC_CHIPS.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setQuestionInput(chip.sampleQ)}
                      className="px-2.5 py-1 rounded-xl glass-2 hover:bg-surface-2 text-[11px] text-text/90 border border-line-1 transition-colors"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Messages Feed */}
            <div className="space-y-4">
              {messages.length === 0 && (
                <Card className="border-dashed">
                  <CardContent className="p-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-accent/15 border border-accent/30 mx-auto flex items-center justify-center">
                      <BookOpen className="w-6 h-6 text-accent" />
                    </div>
                    <h2 className="text-lg font-serif italic text-text">
                      যে কোনো মাসআলা বা দ্বীনি প্রশ্ন করুন
                    </h2>
                    <p className="text-xs text-muted max-w-xl mx-auto leading-relaxed">
                      প্রতিটি উত্তর পোর্টালের যাচাইকৃত কুরআন, সহিহ হাদিস ও ফিকহ ভান্ডার এবং অনুমোদিত ইসলামি সূত্র থেকে যাচাই করে দেওয়া হয়। সরাসরি কোনো উপদেশ বা অনুমান যোগ করা হয় না।
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-2">
                      {[
                        'সফরে নামাজ কসর কখন পড়ব?',
                        'ভুলে খেয়ে ফেললে রোজা ভাঙবে কিনা?',
                        'যাকাতের নিসাব ও হিসাব নিয়ম কী?',
                        'দাওয়াহ দেওয়ার উত্তম পদ্ধতি কী?',
                      ].map((q) => (
                        <Button
                          key={q}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleAsk(q)}
                          className="text-xs"
                        >
                          {q}
                        </Button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-2xl rounded-2xl rounded-tr-sm px-4 py-3 bg-accent/18 border border-accent/35 text-sm text-text">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const payload = msg.payload as QaAnswerPayload | null | undefined;
                if (!payload) {
                  return (
                    <Card key={msg.id}>
                      <CardContent className="p-4 text-sm text-text">{msg.content}</CardContent>
                    </Card>
                  );
                }

                const badgeInfo = VERIFICATION_META[payload.verificationStatus] || VERIFICATION_META.insufficient;
                const isExpanded = Boolean(expandedDetailIds[msg.id]);

                return (
                  <Card key={msg.id} className="overflow-hidden border-line-2">
                    <CardContent className="p-5 space-y-4">
                      {/* 1. Short Answer */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-accent-strong uppercase tracking-wider">
                            ১. সংক্ষিপ্ত উত্তর ({MADHHAB_OPTIONS.find((m) => m.value === payload.madhhab)?.label || payload.madhhab})
                          </span>
                          <div className="flex items-center gap-2">
                            {payload.fromCache && (
                              <Badge variant="secondary" className="text-[10px]">ক্যাশ থেকে</Badge>
                            )}
                            <Badge variant={badgeInfo.variant}>{badgeInfo.label}</Badge>
                          </div>
                        </div>

                        <p className="text-sm sm:text-[15px] leading-relaxed text-text whitespace-pre-line">
                          {payload.shortAnswer}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {payload.detailedAnswer && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setExpandedDetailIds((prev) => ({
                                  ...prev,
                                  [msg.id]: !prev[msg.id],
                                }))
                              }
                              className="h-7 px-2.5 text-xs gap-1 text-accent-strong"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronUp className="w-3.5 h-3.5" />
                                  বিস্তারিত লুকান
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                  বিস্তারিত দেখুন
                                </>
                              )}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => speakShortBangla(payload.shortAnswer)}
                            className="h-7 px-2.5 text-xs gap-1 text-muted hover:text-text"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            শুনুন
                          </Button>
                        </div>

                        {isExpanded && payload.detailedAnswer && (
                          <div className="p-3.5 rounded-2xl glass-2 border border-line-1 text-xs sm:text-sm text-text/90 whitespace-pre-line leading-relaxed">
                            {payload.detailedAnswer}
                          </div>
                        )}
                      </div>

                      {/* 2. Evidence (Strictly Hydrated from DB!) */}
                      {payload.evidence && payload.evidence.length > 0 && (
                        <div className="space-y-2.5 pt-2 border-t border-line-1">
                          <div className="text-xs font-semibold text-accent-strong uppercase tracking-wider">
                            ২. দলিল ({toBanglaDigits(payload.evidence.length)}টি যাচাইকৃত সূত্র)
                          </div>
                          <div className="space-y-2.5">
                            {payload.evidence.map((ev, idx) => (
                              <div
                                key={`${ev.passageId}-${idx}`}
                                className="p-3.5 rounded-2xl glass-2 border border-line-1 space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge variant="outline" className="text-[11px] font-semibold">
                                      {ev.ref}
                                    </Badge>
                                    {ev.grade && (
                                      <Badge variant="success" className="text-[10px]">
                                        {ev.grade}
                                      </Badge>
                                    )}
                                    {ev.narrator && (
                                      <span className="text-[11px] text-muted">
                                        বর্ণনাকারী: {ev.narrator}
                                      </span>
                                    )}
                                  </div>
                                  {ev.sourceUrl && (
                                    <a
                                      href={ev.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] text-accent-strong hover:underline"
                                    >
                                      সূত্র লিংক <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>

                                {ev.arabicText && (
                                  <div
                                    dir="rtl"
                                    lang="ar"
                                    className="p-2.5 rounded-xl bg-surface-1/70 text-right font-serif text-base sm:text-lg leading-loose text-text"
                                  >
                                    {ev.arabicText}
                                  </div>
                                )}

                                <p className="text-xs sm:text-sm text-text/90 leading-relaxed">
                                  {ev.banglaText}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Trusted Web Sources (Tier 3) */}
                      {payload.webSources && payload.webSources.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-line-1">
                          <div className="text-[11px] font-semibold text-muted uppercase tracking-wider">
                            অনুমোদিত ইসলামি ওয়েব সূত্র (Tier ৩)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {payload.webSources.map((ws, i) => (
                              <a
                                key={`${ws.url}-${i}`}
                                href={ws.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-2.5 rounded-xl glass-2 border border-line-1 hover:border-accent/40 transition-colors block"
                              >
                                <div className="text-xs font-medium text-accent-strong flex items-center justify-between gap-2">
                                  <span className="truncate">{ws.title}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </div>
                                <div className="text-[10px] text-muted mt-0.5">{ws.domain}</div>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 3. Scholars Views */}
                      {payload.scholarsViews && payload.scholarsViews.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-line-1">
                          <div className="text-xs font-semibold text-accent-strong uppercase tracking-wider">
                            ৩. আলেমদের ও মাযহাবের মত
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {payload.scholarsViews.map((sv, idx) => (
                              <div key={idx} className="p-3 rounded-xl glass-2 border border-line-1 space-y-1">
                                <div className="text-xs font-semibold text-text">
                                  {sv.madhhab} {sv.ref ? `· ${sv.ref}` : ''}
                                </div>
                                <p className="text-xs text-muted leading-relaxed">{sv.summary}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 4. Cautions & Ask Scholar */}
                      {(payload.cautions?.length > 0 || payload.needsScholar) && (
                        <div className="p-3.5 rounded-2xl bg-soon/10 border border-soon/30 space-y-2">
                          <div className="text-xs font-semibold text-soon flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4" />
                            ৪. সতর্কতা ও শর্ত
                          </div>
                          {payload.cautions?.map((c, i) => (
                            <p key={i} className="text-xs text-text/90 leading-relaxed">
                              • {c}
                            </p>
                          ))}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openAskScholarModal(payload.question, payload)}
                              className="h-8 text-xs gap-1.5 border-soon/40 text-text"
                            >
                              <GraduationCap className="w-3.5 h-3.5 text-soon" />
                              আলেমকে জিজ্ঞেস করুন
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setFaqQuery(payload.question.split(' ').slice(0, 2).join(' '));
                                setActiveSection('faq');
                                loadFaq();
                              }}
                              className="h-8 text-xs text-accent-strong"
                            >
                              সহজ FAQ দেখুন
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* 5. Footer: Rating, Copy & Disclaimer */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line-1 text-[11px] text-muted">
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={msg.userRating === 'up' ? 'default' : 'ghost'}
                            onClick={() => handleFeedback(msg.id, 'up')}
                            className="h-7 px-2 gap-1 text-xs"
                            title="উপকারী উত্তর"
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={msg.userRating === 'down' ? 'destructive' : 'ghost'}
                            onClick={() => {
                              setReportMsgId(msg.id);
                              setReportReason('');
                            }}
                            className="h-7 px-2 gap-1 text-xs"
                            title="ভুল বা অসম্পূর্ণ রিপোর্ট করুন"
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCopyAnswer(msg.id, payload)}
                            className="h-7 px-2 gap-1 text-xs"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-good" />
                                কপি হয়েছে
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                কপি
                              </>
                            )}
                          </Button>
                        </div>

                        <div className="flex items-center gap-2">
                          <span>{payload.disclaimer}</span>
                          {payload.latencyMs ? (
                            <span className="font-mono opacity-75">
                              ({toBanglaDigits((payload.latencyMs / 1000).toFixed(1))}সে.)
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}

              {statusLabel && (
                <div className="p-3.5 rounded-2xl glass-2 border border-accent/30 flex items-center gap-2.5 text-xs text-accent-strong">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>{statusLabel}</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-2xl glass-alert text-xs text-bad-text">
                  {errorMsg}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Bottom Input Composer */}
            <Card className="lg:sticky lg:bottom-3 z-10 border-line-2 shadow-lg">
              <CardContent className="p-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAsk();
                  }}
                  className="flex items-center gap-2"
                >
                  <Button
                    type="button"
                    size="icon"
                    variant={recorder.isRecording ? 'destructive' : 'outline'}
                    onClick={() => {
                      if (recorder.isRecording) recorder.stopRecording();
                      else recorder.startRecording();
                    }}
                    disabled={asking || recorder.isTranscribing}
                    title={recorder.isRecording ? 'রেকর্ডিং থামান' : 'ভয়েসে প্রশ্ন করুন'}
                  >
                    {recorder.isTranscribing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : recorder.isRecording ? (
                      <Square className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </Button>

                  <input
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="আপনার মাসআলা বা দ্বীনি প্রশ্ন লিখুন (যেমন: সফরে নামাজ কসর কখন পড়ব?)..."
                    className="flex-1 bg-surface-1 border border-line-2 rounded-xl px-3.5 py-2.5 text-sm text-text placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/50"
                  />

                  <Button
                    type="submit"
                    disabled={!questionInput.trim() || asking}
                    className="gap-1.5 shrink-0"
                  >
                    {asking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">
                      {mode === 'deep' ? 'গবেষণা পাঠান' : 'জিজ্ঞাসা করুন'}
                    </span>
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* SECTION 2A: READ-ONLY KNOWLEDGE BASE FOR ALL MEMBERS */}
      {activeSection === 'kb' && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Database className="w-5 h-5 text-accent" />
                  যাচাইকৃত ইসলামি জ্ঞানভান্ডার ও দলিলসমূহ
                </CardTitle>
                <p className="text-xs text-muted mt-1">
                  পোর্টালের {toBanglaDigits(kbSources.length)}টি প্রামাণ্য উৎস থেকে {toBanglaDigits(kbTotalCount)}টি কুরআন, সহিহ হাদিস ও ফিকহ দলিল সরাসরি পড়ুন।
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadKnowledgeBase();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={kbQuery}
                  onChange={(e) => setKbQuery(e.target.value)}
                  placeholder="দলিল, সূরা, হাদিস বা বিষয় খুঁজুন..."
                  className="bg-surface-1 border border-line-2 rounded-xl px-3 py-2 text-xs text-text w-48 sm:w-64"
                />
                <Button type="submit" size="sm" variant="outline" disabled={kbLoading}>
                  {kbLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                </Button>
              </form>
            </div>

            {/* Type & Source Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-line-1">
              {[
                { id: 'all', label: 'সব ধরন' },
                { id: 'quran', label: 'কুরআন' },
                { id: 'hadith', label: 'সহিহ হাদিস' },
                { id: 'fiqh', label: 'ফিকহ' },
                { id: 'fatwa', label: 'ফতোয়া ও দাওয়াহ' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setKbTypeFilter(t.id);
                    loadKnowledgeBase({ type: t.id });
                  }}
                  className={`px-2.5 py-1 rounded-xl text-xs font-medium border transition-colors ${
                    kbTypeFilter === t.id
                      ? 'bg-accent text-bg border-accent font-semibold'
                      : 'bg-surface-1 border-line-1 text-text/85 hover:bg-surface-2'
                  }`}
                >
                  {t.label}
                </button>
              ))}

              <select
                value={kbSourceFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setKbSourceFilter(val);
                  loadKnowledgeBase({ sourceId: val });
                }}
                aria-label="উৎস অনুযায়ী বাছাই"
                className="ml-auto bg-surface-1 border border-line-2 rounded-xl px-2.5 py-1 text-xs text-text max-w-full sm:max-w-[240px]"
              >
                <option value="all">সব কিতাব/উৎস ({toBanglaDigits(kbSources.length)})</option>
                {kbSources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.titleBn || s.title}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {kbLoading && kbPassages.length === 0 ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted">
                <Loader2 className="w-4 h-4 animate-spin text-accent" />
                <span>দলিল লোড হচ্ছে...</span>
              </div>
            ) : kbPassages.length === 0 ? (
              <div className="text-xs text-muted py-6 text-center">
                এই ফিল্টারে কোনো দলিল পাওয়া যায়নি। অন্য কীওয়ার্ড দিয়ে খুঁজে দেখুন।
              </div>
            ) : (
              kbPassages.map((p) => (
                <div key={p.id} className="p-4 rounded-2xl glass-2 border border-line-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[11px] font-semibold">
                        {p.ref}
                      </Badge>
                      {p.grade && (
                        <Badge variant="success" className="text-[10px]">
                          {p.grade}
                        </Badge>
                      )}
                      <span className="text-[11px] text-muted">
                        {p.sourceTitleBn || p.sourceTitle}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2.5 text-[11px] text-accent-strong"
                      onClick={() => {
                        setQuestionInput(`${p.ref} — এর বিস্তারিত ব্যাখ্যা ও আমলের নিয়ম কী?`);
                        setActiveSection('chat');
                        setSearchParams({});
                      }}
                    >
                      এই দলিল নিয়ে প্রশ্ন করুন
                    </Button>
                  </div>

                  {p.arabicText && (
                    <div
                      dir="rtl"
                      lang="ar"
                      className="p-2.5 rounded-xl bg-surface-1/80 text-right font-serif text-base sm:text-lg leading-loose text-text"
                    >
                      {p.arabicText}
                    </div>
                  )}

                  <p className="text-xs sm:text-sm text-text/90 leading-relaxed">{p.banglaText}</p>

                  {(p.narrator || p.sourceUrl) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted pt-1 border-t border-line-1">
                      <span>{p.narrator ? `বর্ণনাকারী: ${p.narrator}` : ''}</span>
                      {p.sourceUrl && (
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent-strong hover:underline"
                        >
                          মূল সূত্র দেখুন <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* SECTION 2: VERIFIED FAQ */}
      {activeSection === 'faq' && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-accent" />
                আলেম কর্তৃক যাচাইকৃত সাধারণ প্রশ্নোত্তর (FAQ)
              </CardTitle>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadFaq()}
                  placeholder="FAQ খুঁজুন..."
                  className="bg-surface-1 border border-line-2 rounded-xl px-3 py-1.5 text-xs text-text"
                />
                <Button type="button" size="sm" variant="outline" onClick={loadFaq}>
                  <Search className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {faqs.length === 0 ? (
              <div className="text-xs text-muted py-6 text-center">
                এখনো কোনো যাচাইকৃত FAQ যোগ হয়নি। আলেম উত্তর ডেস্ক থেকে অনুমোদিত প্রশ্ন এখানে যুক্ত হবে।
              </div>
            ) : (
              faqs.map((faq) => (
                <div key={faq.id} className="p-4 rounded-2xl glass-2 border border-line-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-text">{faq.questionDisplay}</div>
                    <Badge variant="success">✓ যাচাইকৃত FAQ</Badge>
                  </div>
                  <p className="text-xs sm:text-sm text-text/90 leading-relaxed">{faq.shortAnswer}</p>
                  {faq.detailedAnswer && (
                    <p className="text-xs text-muted leading-relaxed border-t border-line-1 pt-2">
                      {faq.detailedAnswer}
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* SECTION 3: ASK A SCHOLAR & SCHOLAR DESK */}
      {activeSection === 'scholar' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">
              জটিল পারিবারিক, তালাক, উত্তরাধিকার বা ব্যক্তিগত মাসআলা সরাসরি পোর্টালের আলেমদের কাছে পাঠান।
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => openAskScholarModal('', null)}
              className="gap-1.5 text-xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              আলেমকে নতুন প্রশ্ন
            </Button>
          </div>

          {/* Scholar Desk (Admin or permissions.answerQuestions) */}
          {canAnswerScholar && (
            <Card className="border-accent/35">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-accent" />
                  আলেম উত্তর ডেস্ক (Scholar Verification Queue)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {deskQuestions.length === 0 ? (
                  <div className="text-xs text-muted py-4">কোনো প্রশ্ন এখনো আসেনি।</div>
                ) : (
                  deskQuestions.map((sq) => (
                    <div key={sq.id} className="p-4 rounded-2xl glass-2 border border-line-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-text">{sq.question}</div>
                        <Badge variant={sq.status === 'answered' ? 'success' : 'warning'}>
                          {sq.status === 'answered' ? 'উত্তর সম্পন্ন ✓' : 'অপেক্ষমাণ'}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted">
                        প্রশ্নকারী: {sq.askedByName || 'সদস্য'} · মাযহাব: {sq.madhhab}
                      </div>
                      {sq.scholarAnswer ? (
                        <div className="p-3 rounded-xl bg-surface-1 border border-line-1 text-xs space-y-1">
                          <div className="font-semibold text-accent-strong">আলেমের উত্তর:</div>
                          <p className="text-text/90 whitespace-pre-line">{sq.scholarAnswer}</p>
                          {sq.scholarReferences && (
                            <p className="text-muted text-[11px]">সূত্র: {sq.scholarReferences}</p>
                          )}
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setAnsweringQuestion(sq);
                            setScholarAnswerText('');
                            setScholarRefsText('');
                            setPromoteToFaq(true);
                          }}
                          className="text-xs"
                        >
                          উত্তর দিন ও যাচাই করুন
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          {/* My Scholar Questions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">আমার পাঠানো আলেম প্রশ্নসমূহ</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {myScholarQuestions.length === 0 ? (
                <div className="text-xs text-muted py-4">আপনি এখনো আলেমের কাছে কোনো প্রশ্ন পাঠাননি।</div>
              ) : (
                myScholarQuestions.map((sq) => (
                  <div key={sq.id} className="p-4 rounded-2xl glass-2 border border-line-1 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-text">{sq.question}</div>
                      <Badge variant={sq.status === 'answered' ? 'success' : 'warning'}>
                        {sq.status === 'answered' ? 'উত্তর এসেছে ✓' : 'অপেক্ষমাণ'}
                      </Badge>
                    </div>
                    {sq.scholarAnswer && (
                      <div className="p-3 rounded-xl bg-good-soft/40 border border-good-line text-xs text-text space-y-1">
                        <div className="font-semibold text-good-text">
                          আলেমের উত্তর ({sq.answeredByName || 'আলেম'}):
                        </div>
                        <p className="whitespace-pre-line leading-relaxed">{sq.scholarAnswer}</p>
                        {sq.scholarReferences && (
                          <div className="text-[11px] text-muted pt-1">সূত্র: {sq.scholarReferences}</div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODAL: Ask Scholar */}
      <Dialog open={scholarModalOpen} onOpenChange={setScholarModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>আলেমকে জিজ্ঞেস করুন</DialogTitle>
            <DialogDescription>
              আপনার প্রশ্নটি পোর্টালের দায়িত্বপ্রাপ্ত আলেম/মুফতির কাছে পাঠানো হবে।
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <textarea
              rows={4}
              value={scholarDraftQuestion}
              onChange={(e) => setScholarDraftQuestion(e.target.value)}
              placeholder="আপনার বিস্তারিত প্রশ্ন লিখুন..."
              className="w-full rounded-xl bg-surface-1 border border-line-2 p-3 text-sm text-text"
            />
            {scholarSuccessMsg && (
              <div className="p-3 rounded-xl bg-good-soft border border-good-line text-xs text-good-text">
                {scholarSuccessMsg}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setScholarModalOpen(false)}>
                বাতিল
              </Button>
              <Button
                type="button"
                disabled={!scholarDraftQuestion.trim() || scholarSubmitting}
                onClick={handleSubmitToScholar}
              >
                {scholarSubmitting ? 'পাঠানো হচ্ছে...' : 'প্রশ্ন পাঠান'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL: Scholar Answer Desk Reply */}
      <Dialog open={Boolean(answeringQuestion)} onOpenChange={(o) => !o && setAnsweringQuestion(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>আলেমের যাচাইকৃত উত্তর দিন</DialogTitle>
            <DialogDescription>{answeringQuestion?.question}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <textarea
              rows={4}
              value={scholarAnswerText}
              onChange={(e) => setScholarAnswerText(e.target.value)}
              placeholder="সঠিক ও সংক্ষিপ্ত উত্তর লিখুন..."
              className="w-full rounded-xl bg-surface-1 border border-line-2 p-3 text-sm text-text"
            />
            <input
              type="text"
              value={scholarRefsText}
              onChange={(e) => setScholarRefsText(e.target.value)}
              placeholder="কিতাব/হাদিস/সূত্র (ঐচ্ছিক)"
              className="w-full rounded-xl bg-surface-1 border border-line-2 px-3 py-2 text-xs text-text"
            />
            <label className="flex items-center gap-2 text-xs text-text cursor-pointer">
              <input
                type="checkbox"
                checked={promoteToFaq}
                onChange={(e) => setPromoteToFaq(e.target.checked)}
                className="accent-accent"
              />
              যাচাইকৃত FAQ হিসেবে সংরক্ষণ করুন (ভবিষ্যতে সবাই দ্রুত পাবে)
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAnsweringQuestion(null)}>
                বাতিল
              </Button>
              <Button
                type="button"
                disabled={!scholarAnswerText.trim() || savingScholarAnswer}
                onClick={handleSubmitScholarDeskAnswer}
              >
                {savingScholarAnswer ? 'সংরক্ষণ হচ্ছে...' : 'উত্তর সংরক্ষণ করুন'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL: Report Wrong Answer (👎) */}
      <Dialog open={Boolean(reportMsgId)} onOpenChange={(o) => !o && setReportMsgId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ভুল বা অসম্পূর্ণ উত্তরের রিপোর্ট</DialogTitle>
            <DialogDescription>
              কী সমস্যা মনে হয়েছে সংক্ষেপে লিখুন—এটি আলেম ও অ্যাডমিন রিভিউ কিউতে যাবে।
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <textarea
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="উদা: হানাফি মতের বিবরণ অসম্পূর্ণ বা সূত্র মেলেনি..."
              className="w-full rounded-xl bg-surface-1 border border-line-2 p-3 text-sm text-text"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReportMsgId(null)}>
                বাতিল
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={async () => {
                  if (reportMsgId) {
                    await handleFeedback(reportMsgId, 'down', reportReason);
                  }
                  setReportMsgId(null);
                }}
              >
                রিপোর্ট জমা দিন
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
