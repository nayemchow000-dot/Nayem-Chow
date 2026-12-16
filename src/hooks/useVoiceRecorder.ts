import { useState, useRef, useEffect, useCallback } from 'react';
import { apiFetch } from '../lib/api';
import { getVoicePreferences, isAndroidBrowser } from '../lib/voicePrefs';

export type VoiceErrorCode =
  | 'permission'
  | 'no_mic'
  | 'network'
  | 'timeout'
  | 'model'
  | 'quota'
  | 'empty_audio'
  | 'unsupported'
  | 'unknown';

export interface VoiceErrorState {
  code: VoiceErrorCode;
  message: string;
  serverKeyMissing?: boolean;
}

export interface OfflineVoiceItem {
  id: string;
  createdAt: string;
  mimeType: string;
  dataUrl: string;
  durationSec: number;
  label: string;
}

export interface UseVoiceRecorderOptions {
  mode: 'command' | 'note';
  maxDurationSec?: number;
  vadAutoStop?: boolean;
  vadSilenceMs?: number;
  enableLivePreview?: boolean;
  onLivePreviewText?: (text: string) => void;
  onTranscribed?: (result: {
    transcription: string;
    modelUsed?: string;
    latencyMs?: number;
    blobs: Blob[];
  }) => void;
  onAutoQueueSaved?: (item: OfflineVoiceItem) => void;
  autoTranscribeOnStop?: boolean;
}

const OFFLINE_QUEUE_KEY = 'kotbari_voice_offline_queue_v1';
const CHUNK_ROTATE_MS = 55_000; // <=60s self-contained audio chunks

function mapVoiceError(err: any): VoiceErrorState {
  const name = String(err?.name || '');
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    /permission|denied|অনুমতি/i.test(lower)
  ) {
    return {
      code: 'permission',
      message:
        'মাইক্রোফোনের অনুমতি বন্ধ রয়েছে। ব্রাউজারের অ্যাড্রেস বার থেকে মাইক্রোফোন Allow করে আবার চেষ্টা করুন বা সরাসরি বাংলা লিখুন।',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /no.*mic|device.*not.*found/i.test(lower)) {
    return {
      code: 'no_mic',
      message: 'ডিভাইসে কোনো মাইক্রোফোন পাওয়া যায়নি। অডিও ফাইল আপলোড করুন বা নিচে বাংলায় লিখুন।',
    };
  }
  if (name === 'AbortError' || /timeout|সময়সীমা/i.test(lower)) {
    return {
      code: 'timeout',
      message: 'সার্ভারে ভয়েস রূপান্তরের সময়সীমা (২০ সেকেন্ড) অতিক্রম হয়েছে। অডিও সংরক্ষিত আছে — আবার চেষ্টা করুন।',
    };
  }
  if (/429|quota|resource_exhausted/i.test(lower)) {
    return {
      code: 'quota',
      message: 'এই মুহূর্তে AI কোটা সীমা পূর্ণ হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন বা নিচে বাংলায় লিখুন।',
    };
  }
  if (
    err?.code === 'API_KEY_MISSING' ||
    /api_key_missing|gemini_api_key|api key|gemini.*not set|not configured/i.test(lower)
  ) {
    return {
      code: 'model',
      serverKeyMissing: true,
      message:
        'সার্ভারে Gemini ভয়েস কী সেট করা নেই। নিচের "ব্রাউজার ভয়েসে বলুন" বাটন চাপুন অথবা বাংলায় লিখুন।',
    };
  }
  if (/404|model|gemini/i.test(lower)) {
    return {
      code: 'model',
      message: msg || 'AI ট্রান্সক্রিপশন মডেল সাময়িকভাবে অনুপলব্ধ। অডিও সংরক্ষিত আছে, পরে আবার চেষ্টা করুন।',
    };
  }
  if (/network|failed to fetch|offline|net::/i.test(lower) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return {
      code: 'network',
      message: 'ইন্টারনেট সংযোগ বিচ্ছিন্ন বা দুর্বল। অডিওটি অফলাইন কিউ-তে রাখা হয়েছে — সংযোগ ফিরলে আবার চেষ্টা করুন।',
    };
  }
  if (/খুব ছোট|খালি|record|অডিও পাওয়া যায়নি/i.test(lower)) {
    return {
      code: 'empty_audio',
      message: 'কোনো স্পষ্ট কথা রেকর্ড হয়নি। অন্তত ১–২ সেকেন্ড পরিষ্কারভাবে বলুন।',
    };
  }
  return {
    code: 'unknown',
    message: msg || 'ভয়েস প্রক্রিয়াকরণে সমস্যা হয়েছে। আবার চেষ্টা করুন বা নিচে লিখুন।',
  };
}

function readOfflineQueue(): OfflineVoiceItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineVoiceItem[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items.slice(0, 6)));
  } catch {
    // ignore quota errors
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Read failed'));
    reader.onerror = () => reject(new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime = 'audio/webm'): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+)/);
  const mime = mimeMatch?.[1] || fallbackMime;
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function useVoiceRecorder(options: UseVoiceRecorderOptions) {
  const maxDurationSec = options.maxDurationSec ?? (options.mode === 'command' ? 90 : 300);
  const autoTranscribeOnStop = options.autoTranscribeOnStop !== false;

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [recordedBlobs, setRecordedBlobs] = useState<Blob[]>([]);
  const [lastMimeType, setLastMimeType] = useState('audio/webm');
  const [error, setError] = useState<VoiceErrorState | null>(null);
  const [livePreviewText, setLivePreviewText] = useState('');
  const [offlineQueue, setOfflineQueue] = useState<OfflineVoiceItem[]>(() => readOfflineQueue());
  const [livePreviewEnabled, setLivePreviewEnabled] = useState<boolean>(() => {
    if (options.enableLivePreview !== undefined) return options.enableLivePreview;
    return getVoicePreferences().livePreviewEnabled;
  });

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const streamRef = useRef<MediaStream | null>(null);
  const activeRecorderRef = useRef<MediaRecorder | null>(null);
  const chosenMimeRef = useRef<string>('audio/webm');
  const currentSegmentPartsRef = useRef<BlobPart[]>([]);
  const completedBlobsRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const chunkRotateIntervalRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const speechRecRef = useRef<any>(null);
  const liveTranscriptRef = useRef<string>('');
  const browserDictationRef = useRef<any>(null);
  const [isBrowserListening, setIsBrowserListening] = useState(false);
  const isStoppingRef = useRef(false);
  const speechDetectedRef = useRef(false);
  const lastVoiceTsRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);

  const cleanupHardware = useCallback(() => {
    if (timerIntervalRef.current) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (chunkRotateIntervalRef.current) {
      window.clearInterval(chunkRotateIntervalRef.current);
      chunkRotateIntervalRef.current = null;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (browserDictationRef.current) {
      try {
        browserDictationRef.current.stop();
      } catch {
        // ignore
      }
      browserDictationRef.current = null;
      setIsBrowserListening(false);
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      isStoppingRef.current = true;
      try {
        if (activeRecorderRef.current && activeRecorderRef.current.state !== 'inactive') {
          activeRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      cleanupHardware();
    };
  }, [cleanupHardware]);

  const enqueueOffline = useCallback(async (blobs: Blob[], mime: string, durationSec: number) => {
    if (blobs.length === 0) return;
    try {
      const merged = blobs.length === 1 ? blobs[0] : new Blob(blobs, { type: mime });
      if (merged.size > 2_500_000) return; // keep localStorage safe
      const dataUrl = await blobToDataUrl(merged);
      const item: OfflineVoiceItem = {
        id: `vq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        mimeType: mime,
        dataUrl,
        durationSec,
        label: optionsRef.current.mode === 'command' ? 'অপেক্ষমাণ ভয়েস কমান্ড' : 'অপেক্ষমাণ ভয়েস নোট',
      };
      const updated = [item, ...readOfflineQueue()].slice(0, 6);
      writeOfflineQueue(updated);
      setOfflineQueue(updated);
      optionsRef.current.onAutoQueueSaved?.(item);
    } catch {
      // ignore
    }
  }, []);

  const uploadBlobsForTranscription = useCallback(
    async (blobs: Blob[], mimeType: string, durationSec = 0) => {
      if (!blobs || blobs.length === 0) {
        setError(mapVoiceError(new Error('অডিও পাওয়া যায়নি')));
        return null;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueOffline(blobs, mimeType, durationSec);
        const netErr = mapVoiceError(new Error('offline'));
        setError(netErr);
        return null;
      }

      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 24000);

      try {
        setIsTranscribing(true);
        setError(null);

        const formData = new FormData();
        formData.append('language', 'bn-BD');
        formData.append('mimeType', mimeType);
        const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('wav') ? 'wav' : 'webm';
        blobs.forEach((b, idx) => {
          formData.append('chunks', b, `voice_chunk_${idx}.${ext}`);
        });

        const res = await apiFetch('/api/ai/transcribe', {
          method: 'POST',
          signal: controller.signal,
          body: formData,
        });

        const data = await res.json().catch(() => ({}));
        const keyMissing =
          data?.code === 'API_KEY_MISSING' ||
          res.status === 503 ||
          /GEMINI_API_KEY|not configured|api key|not set/i.test(String(data?.error || ''));

        if (!res.ok) {
          if (keyMissing && liveTranscriptRef.current.trim().length >= 2) {
            const fallbackText = liveTranscriptRef.current.trim();
            optionsRef.current.onTranscribed?.({
              transcription: fallbackText,
              modelUsed: 'browser-speech',
              latencyMs: 0,
              blobs,
            });
            return {
              transcription: fallbackText,
              modelUsed: 'browser-speech',
              latencyMs: 0,
            };
          }
          const err: any = new Error(data.error || `HTTP ${res.status}`);
          if (keyMissing) err.code = 'API_KEY_MISSING';
          throw err;
        }

        const transcript = String(data.transcription || '').trim();
        optionsRef.current.onTranscribed?.({
          transcription: transcript,
          modelUsed: data.modelUsed,
          latencyMs: data.latencyMs,
          blobs,
        });
        return {
          transcription: transcript,
          modelUsed: data.modelUsed as string | undefined,
          latencyMs: data.latencyMs as number | undefined,
        };
      } catch (err: any) {
        const mapped = mapVoiceError(err);
        if ((mapped.code === 'network' || mapped.code === 'timeout') && !mapped.serverKeyMissing) {
          await enqueueOffline(blobs, mimeType, durationSec);
        }
        setError(mapped);
        return null;
      } finally {
        window.clearTimeout(abortTimer);
        setIsTranscribing(false);
      }
    },
    [enqueueOffline]
  );

  const stopRecording = useCallback(() => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    const rec = activeRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        if (rec.state === 'recording') {
          rec.requestData?.();
        }
        rec.stop();
      } catch {
        cleanupHardware();
        setIsRecording(false);
      }
    } else {
      cleanupHardware();
      setIsRecording(false);
    }
  }, [cleanupHardware]);

  const spawnSegmentRecorder = useCallback((stream: MediaStream, mimeType: string) => {
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 28000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 28000 });
    } catch {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    }

    const segParts: BlobPart[] = [];
    currentSegmentPartsRef.current = segParts;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) segParts.push(e.data);
    };

    recorder.onstop = () => {
      const actualMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
      const segBlob = new Blob(segParts, { type: actualMime });
      if (segBlob.size >= 120) {
        completedBlobsRef.current.push(segBlob);
      }

      if (isStoppingRef.current) {
        const finalBlobs = [...completedBlobsRef.current];
        const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        cleanupHardware();
        setIsRecording(false);

        if (finalBlobs.length === 0) {
          setError(mapVoiceError(new Error('রেকর্ড করা অডিওটি খুব ছোট বা খালি')));
          return;
        }

        setLastMimeType(actualMime);
        setRecordedBlobs(finalBlobs);
        try {
          const previewBlob = finalBlobs.length === 1 ? finalBlobs[0] : new Blob(finalBlobs, { type: actualMime });
          setAudioUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(previewBlob);
          });
        } catch {
          // ignore
        }

        if (autoTranscribeOnStop) {
          uploadBlobsForTranscription(finalBlobs, actualMime, elapsedSec);
        }
      }
    };

    activeRecorderRef.current = recorder;
    recorder.start(250);
    return recorder;
  }, [autoTranscribeOnStop, cleanupHardware, uploadBlobsForTranscription]);

  const startRecording = useCallback(async () => {
    setError(null);
    setLivePreviewText('');
    liveTranscriptRef.current = '';
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError({
        code: 'unsupported',
        message: 'আপনার ব্রাউজারে মাইক্রোফোন রেকর্ডিং সমর্থিত নয়। অডিও ফাইল আপলোড করুন বা বাংলায় লিখুন।',
      });
      return false;
    }

    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (perm.state === 'denied') {
          setError(mapVoiceError(new Error('Permission denied')));
          return false;
        }
      }
    } catch {
      // ignore unsupported permissions query
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
      const chosenType = preferred.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) || '';
      chosenMimeRef.current = chosenType;

      completedBlobsRef.current = [];
      isStoppingRef.current = false;
      speechDetectedRef.current = false;
      startedAtRef.current = Date.now();
      lastVoiceTsRef.current = Date.now();

      spawnSegmentRecorder(stream, chosenType);
      setIsRecording(true);
      setRecordingSeconds(0);

      // WebAudio Analyser for real live meter + VAD silence auto-stop
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const vadEnabled =
        optionsRef.current.vadAutoStop !== undefined
          ? optionsRef.current.vadAutoStop
          : optionsRef.current.mode === 'command'
          ? true
          : getVoicePreferences().vadAutoStopForNotes;
      const silenceMs = optionsRef.current.vadSilenceMs ?? 1500;

      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          analyser.smoothingTimeConstant = 0.7;
          src.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;

          const data = new Uint8Array(analyser.frequencyBinCount);
          const tickLevel = () => {
            if (isStoppingRef.current || !analyserRef.current) return;
            analyserRef.current.getByteTimeDomainData(data);
            let sumSq = 0;
            for (let i = 0; i < data.length; i++) {
              const v = (data[i] - 128) / 128;
              sumSq += v * v;
            }
            const rms = Math.sqrt(sumSq / data.length);
            const normalized = Math.min(1, rms * 4.5);
            setAudioLevel(normalized);

            const now = Date.now();
            if (rms > 0.032) {
              speechDetectedRef.current = true;
              lastVoiceTsRef.current = now;
            } else if (
              vadEnabled &&
              speechDetectedRef.current &&
              now - startedAtRef.current > 900 &&
              now - lastVoiceTsRef.current >= silenceMs
            ) {
              stopRecording();
              return;
            }

            rafRef.current = window.requestAnimationFrame(tickLevel);
          };
          rafRef.current = window.requestAnimationFrame(tickLevel);
        } catch {
          // ignore WebAudio failures
        }
      }

      // Optional live preview only (NEVER overrides Gemini transcription)
      const shouldLivePreview = livePreviewEnabled && !isAndroidBrowser();
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (shouldLivePreview && SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = 'bn-BD';
          rec.continuous = true;
          rec.interimResults = true;
          let finalAccum = '';
          rec.onresult = (event: any) => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const part = event.results[i][0]?.transcript || '';
              if (event.results[i].isFinal) finalAccum += `${part} `;
              else interim += part;
            }
            const combined = (finalAccum + interim).trim();
            if (combined) {
              liveTranscriptRef.current = combined;
              setLivePreviewText(combined);
              optionsRef.current.onLivePreviewText?.(combined);
            }
          };
          rec.onerror = () => {};
          rec.start();
          speechRecRef.current = rec;
        } catch {
          speechRecRef.current = null;
        }
      }

      // Timer + Max duration guard
      timerIntervalRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setRecordingSeconds(elapsed);
        if (elapsed >= maxDurationSec) {
          stopRecording();
        }
      }, 400);

      // Seamless <=60s chunk rotation for notes
      if (maxDurationSec > 60) {
        chunkRotateIntervalRef.current = window.setInterval(() => {
          if (isStoppingRef.current || !streamRef.current) return;
          const prevRec = activeRecorderRef.current;
          if (prevRec && prevRec.state === 'recording') {
            try {
              prevRec.stop(); // saves completed segment into completedBlobsRef without stopping stream
              spawnSegmentRecorder(streamRef.current, chosenMimeRef.current);
            } catch {
              // ignore
            }
          }
        }, CHUNK_ROTATE_MS);
      }

      return true;
    } catch (err: any) {
      cleanupHardware();
      setIsRecording(false);
      setError(mapVoiceError(err));
      return false;
    }
  }, [cleanupHardware, livePreviewEnabled, maxDurationSec, spawnSegmentRecorder, stopRecording]);

  const transcribeUploadedFile = useCallback(
    async (file: File) => {
      const mime = (file.type || 'audio/webm').split(';')[0];
      setLastMimeType(mime);
      setRecordedBlobs([file]);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      return uploadBlobsForTranscription([file], mime, 0);
    },
    [uploadBlobsForTranscription]
  );

  const retryTranscription = useCallback(async () => {
    if (recordedBlobs.length === 0) {
      setError({ code: 'empty_audio', message: 'পুনরায় চেষ্টা করার মতো কোনো অডিও সংরক্ষিত নেই।' });
      return null;
    }
    return uploadBlobsForTranscription(recordedBlobs, lastMimeType, recordingSeconds);
  }, [lastMimeType, recordedBlobs, recordingSeconds, uploadBlobsForTranscription]);

  const retryOfflineItem = useCallback(
    async (itemId: string) => {
      const item = offlineQueue.find((q) => q.id === itemId);
      if (!item) return null;
      const blob = dataUrlToBlob(item.dataUrl, item.mimeType);
      setRecordedBlobs([blob]);
      setLastMimeType(item.mimeType);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      const res = await uploadBlobsForTranscription([blob], item.mimeType, item.durationSec);
      if (res) {
        const remaining = readOfflineQueue().filter((q) => q.id !== itemId);
        writeOfflineQueue(remaining);
        setOfflineQueue(remaining);
      }
      return res;
    },
    [offlineQueue, uploadBlobsForTranscription]
  );

  const removeOfflineItem = useCallback((itemId: string) => {
    const remaining = readOfflineQueue().filter((q) => q.id !== itemId);
    writeOfflineQueue(remaining);
    setOfflineQueue(remaining);
  }, []);

  const hasBrowserSpeechSupport =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const listenWithBrowserSpeech = useCallback((onTranscript?: (text: string) => void) => {
    if (typeof window === 'undefined') return false;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError({
        code: 'unsupported',
        message: 'এই ব্রাউজারে সরাসরি স্পিচ রিকগনিশন সমর্থিত নয়। নিচে বাংলায় লিখুন।',
      });
      return false;
    }

    if (browserDictationRef.current) {
      try {
        browserDictationRef.current.stop();
      } catch {
        // ignore
      }
      browserDictationRef.current = null;
      setIsBrowserListening(false);
      return false;
    }

    setError(null);
    setLivePreviewText('');
    liveTranscriptRef.current = '';
    try {
      const rec = new SpeechRec();
      rec.lang = 'bn-BD';
      rec.continuous = false;
      rec.interimResults = true;
      let latest = '';
      let delivered = false;
      rec.onresult = (event: any) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0]?.transcript || '';
        }
        latest = combined.trim();
        if (latest) {
          liveTranscriptRef.current = latest;
          setLivePreviewText(latest);
          optionsRef.current.onLivePreviewText?.(latest);
        }
        const lastRes = event.results[event.results.length - 1];
        if (lastRes?.isFinal && latest && !delivered) {
          delivered = true;
          setIsBrowserListening(false);
          browserDictationRef.current = null;
          if (onTranscript) onTranscript(latest);
          else {
            optionsRef.current.onTranscribed?.({
              transcription: latest,
              modelUsed: 'browser-speech',
              latencyMs: 0,
              blobs: [],
            });
          }
        }
      };
      rec.onend = () => {
        setIsBrowserListening(false);
        browserDictationRef.current = null;
        if (latest && !delivered) {
          delivered = true;
          if (onTranscript) onTranscript(latest);
          else {
            optionsRef.current.onTranscribed?.({
              transcription: latest,
              modelUsed: 'browser-speech',
              latencyMs: 0,
              blobs: [],
            });
          }
        }
      };
      rec.onerror = (ev: any) => {
        setIsBrowserListening(false);
        browserDictationRef.current = null;
        setError(mapVoiceError(new Error(ev?.error || 'ব্রাউজার ভয়েস চালু করা যায়নি')));
      };
      rec.start();
      browserDictationRef.current = rec;
      setIsBrowserListening(true);
      return true;
    } catch (err: any) {
      setIsBrowserListening(false);
      setError(mapVoiceError(err));
      return false;
    }
  }, []);

  const resetAudio = useCallback(() => {
    setError(null);
    setLivePreviewText('');
    liveTranscriptRef.current = '';
    setRecordedBlobs([]);
    setRecordingSeconds(0);
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  return {
    isRecording,
    isTranscribing,
    isBrowserListening,
    hasBrowserSpeechSupport,
    recordingSeconds,
    maxDurationSec,
    audioLevel,
    audioUrl,
    recordedBlobs,
    lastMimeType,
    error,
    setError,
    livePreviewText,
    livePreviewEnabled,
    setLivePreviewEnabled,
    offlineQueue,
    startRecording,
    stopRecording,
    listenWithBrowserSpeech,
    transcribeUploadedFile,
    retryTranscription,
    retryOfflineItem,
    removeOfflineItem,
    resetAudio,
    clearError: () => setError(null),
  };
}
