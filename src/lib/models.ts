import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export type ModelRole = "transcribe" | "transcribe_live" | "smart" | "fast";

export interface DiscoveredModelInfo {
  id: string;
  displayName?: string;
  supportedActions?: string[];
}

export interface ModelDiagnosticsSnapshot {
  apiKeyConfigured: boolean;
  discoveredAt: string | null;
  discoveredCount: number;
  discoveredModelIds: string[];
  discoveryError: string | null;
  chains: Record<ModelRole, string[]>;
  droppedModels: string[];
  envOverrides: Record<ModelRole, string | null>;
}

let _aiClient: GoogleGenAI | null = null;
let _aiBetaClient: GoogleGenAI | null = null;
let _cachedKey = "";

export function resolveGeminiApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    process.env.API_KEY,
  ];
  for (const raw of candidates) {
    const cleaned = String(raw || "")
      .trim()
      .replace(/^["']+|["']+$/g, "")
      .trim();
    if (
      cleaned &&
      !/^(MY_GEMINI_API_KEY|YOUR_API_KEY|REPLACE_ME|undefined|null)$/i.test(cleaned)
    ) {
      return cleaned;
    }
  }
  return "";
}

export function getAiClient(apiVersion?: "v1beta"): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is not configured on the server.");
  }
  if (_cachedKey !== apiKey) {
    _aiClient = null;
    _aiBetaClient = null;
    _cachedKey = apiKey;
  }
  if (apiVersion === "v1beta") {
    if (!_aiBetaClient) {
      _aiBetaClient = new GoogleGenAI({
        apiKey,
        apiVersion: "v1beta",
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });
    }
    return _aiBetaClient;
  }
  if (!_aiClient) {
    _aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" },
      },
    });
  }
  return _aiClient;
}

function getEnvOverride(role: ModelRole): string | null {
  const map: Record<ModelRole, string | undefined> = {
    transcribe: process.env.GEMINI_MODEL_TRANSCRIBE,
    transcribe_live: process.env.GEMINI_MODEL_TRANSCRIBE_LIVE,
    smart: process.env.GEMINI_MODEL_SMART,
    fast: process.env.GEMINI_MODEL_FAST,
  };
  const val = (map[role] || "").trim().replace(/^models\//, "");
  return val || null;
}

const DEFAULT_CANDIDATES: Record<ModelRole, string[]> = {
  transcribe: [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3.5-transcribe",
    "gemini-4-hydrogen",
  ],
  transcribe_live: [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3.5-transcribe-live",
    "gemini-3.5-transcribe",
  ],
  smart: [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-3.7-flash",
  ],
  fast: [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-3.5-flash",
  ],
};

function dedupe(arr: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = (item || "").trim().replace(/^models\//, "");
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

const DISCOVERY_TTL_MS = 15 * 60 * 1000;
const COOLDOWN_TTL_MS = 10 * 1000; // Short 10s transient deprioritization
let _discoveredIds: Set<string> | null = null;
let _discoveredModels: DiscoveredModelInfo[] = [];
let _discoveredAt = 0;
let _discoveryError: string | null = null;
let _discoveryInFlight: Promise<void> | null = null;
const _runtimeUnavailable = new Set<string>();
const _runtimeCooldownUntil = new Map<string, number>();

export function markModelUnavailable(modelId: string, reason?: string): void {
  const clean = modelId.replace(/^models\//, "").trim();
  if (!clean) return;
  if (!_runtimeUnavailable.has(clean)) {
    _runtimeUnavailable.add(clean);
    console.warn(`[Models] Dropped unavailable model "${clean}"${reason ? ` (${reason})` : ""}`);
  }
}

export function markModelCooldown(modelId: string, reason?: string): void {
  const clean = modelId.replace(/^models\//, "").trim();
  if (!clean) return;
  _runtimeCooldownUntil.set(clean, Date.now() + COOLDOWN_TTL_MS);
  console.warn(`[Models] Cooldown 10s for busy/slow model "${clean}"${reason ? ` (${reason})` : ""}`);
}

export function isModelNotFoundError(err: any): boolean {
  const msg = String(err?.message || err || "");
  return /404|NOT_FOUND|not found for API version|is not supported for generateContent/i.test(msg);
}

export async function discoverModels(forceRefresh = false): Promise<void> {
  if (!resolveGeminiApiKey()) {
    _discoveryError = "GEMINI_API_KEY missing";
    return;
  }
  const now = Date.now();
  if (!forceRefresh && _discoveredIds && now - _discoveredAt < DISCOVERY_TTL_MS) {
    return;
  }
  if (_discoveryInFlight && !forceRefresh) {
    return _discoveryInFlight;
  }

  _discoveryInFlight = (async () => {
    try {
      const ai = getAiClient();
      const listPromise = (async () => {
        const pager = await ai.models.list({ config: { pageSize: 100 } });
        const found: DiscoveredModelInfo[] = [];
        for await (const m of pager) {
          const id = String((m as any).name || "").replace(/^models\//, "").trim();
          if (!id) continue;
          found.push({
            id,
            displayName: (m as any).displayName,
            supportedActions: Array.isArray((m as any).supportedActions)
              ? (m as any).supportedActions
              : undefined,
          });
        }
        return found;
      })();

      const timeout = new Promise<DiscoveredModelInfo[]>((_, reject) =>
        setTimeout(() => reject(new Error("ai.models.list() timed out")), 7000)
      );

      const found = await Promise.race([listPromise, timeout]);
      if (found.length > 0) {
        _discoveredModels = found;
        _discoveredIds = new Set(found.map((m) => m.id));
        _discoveredAt = Date.now();
        _discoveryError = null;
        if (forceRefresh) _runtimeUnavailable.clear();
        console.log(
          `[Models] Discovered ${found.length} models via ai.models.list(): ${found
            .map((m) => m.id)
            .slice(0, 18)
            .join(", ")}${found.length > 18 ? "..." : ""}`
        );
      }
    } catch (err: any) {
      _discoveryError = String(err?.message || err);
      console.warn("[Models] ai.models.list() warning:", _discoveryError);
    } finally {
      _discoveryInFlight = null;
    }
  })();

  return _discoveryInFlight;
}

export function getModelChain(role: ModelRole): string[] {
  const override = getEnvOverride(role);
  const now = Date.now();
  const candidates = dedupe([override, ...DEFAULT_CANDIDATES[role]]).filter((id) => {
    if (_runtimeUnavailable.has(id)) return false;
    if (_discoveredIds && _discoveredIds.size > 0) {
      return _discoveredIds.has(id);
    }
    return true;
  });

  const fresh = candidates.filter((id) => (_runtimeCooldownUntil.get(id) || 0) <= now);
  const cooled = candidates.filter((id) => (_runtimeCooldownUntil.get(id) || 0) > now);
  const ordered = [...fresh, ...cooled];

  if (ordered.length > 0) {
    return ordered;
  }

  if (_discoveredIds && _discoveredIds.size > 0) {
    const discoveredArr = Array.from(_discoveredIds).filter(
      (id) => !_runtimeUnavailable.has(id) && !/image|tts|gemma|embedding|carbon|neon|argon|2\.5/i.test(id)
    );
    if (role === "transcribe" || role === "transcribe_live") {
      const preferred = discoveredArr.filter((id) => /transcribe|flash-lite|hydrogen|flash/i.test(id));
      if (preferred.length > 0) return preferred.slice(0, 4);
    } else {
      const preferred = discoveredArr.filter((id) => /flash-lite|hydrogen|3\.8-flash|3\.6-flash|flash/i.test(id));
      if (preferred.length > 0) return preferred.slice(0, 4);
    }
    return discoveredArr.slice(0, 3);
  }

  return DEFAULT_CANDIDATES[role].slice(0, 2);
}

export function getPrimaryModel(role: ModelRole): string {
  return getModelChain(role)[0] || DEFAULT_CANDIDATES[role][0];
}

export function buildThinkingConfig(modelId: string, desired: "low" | "medium" | "high" | "minimal"): Record<string, any> | undefined {
  const lower = modelId.toLowerCase();
  if (lower.includes("transcribe")) return undefined;
  // gemini-4-* does not support ThinkingLevel.MINIMAL
  if (lower.startsWith("gemini-4")) {
    const level =
      desired === "high"
        ? ThinkingLevel.HIGH
        : desired === "medium"
        ? ThinkingLevel.MEDIUM
        : ThinkingLevel.LOW;
    return { thinkingConfig: { thinkingLevel: level } };
  }
  if (lower.includes("lite")) {
    return {
      thinkingConfig: {
        thinkingLevel: desired === "high" ? ThinkingLevel.MEDIUM : ThinkingLevel.MINIMAL,
      },
    };
  }
  if (lower.includes("flash")) {
    return {
      thinkingConfig: {
        thinkingLevel: desired === "high" ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
      },
    };
  }
  return undefined;
}

export function getModelDiagnostics(): ModelDiagnosticsSnapshot {
  const allKnown = dedupe([
    ...DEFAULT_CANDIDATES.transcribe,
    ...DEFAULT_CANDIDATES.transcribe_live,
    ...DEFAULT_CANDIDATES.smart,
    ...DEFAULT_CANDIDATES.fast,
  ]);
  const droppedModels = allKnown.filter(
    (id) =>
      _runtimeUnavailable.has(id) ||
      (_discoveredIds && _discoveredIds.size > 0 && !_discoveredIds.has(id))
  );

  return {
    apiKeyConfigured: Boolean(resolveGeminiApiKey()),
    discoveredAt: _discoveredAt ? new Date(_discoveredAt).toISOString() : null,
    discoveredCount: _discoveredModels.length,
    discoveredModelIds: _discoveredModels.map((m) => m.id),
    discoveryError: _discoveryError,
    chains: {
      transcribe: getModelChain("transcribe"),
      transcribe_live: getModelChain("transcribe_live"),
      smart: getModelChain("smart"),
      fast: getModelChain("fast"),
    },
    droppedModels,
    envOverrides: {
      transcribe: getEnvOverride("transcribe"),
      transcribe_live: getEnvOverride("transcribe_live"),
      smart: getEnvOverride("smart"),
      fast: getEnvOverride("fast"),
    },
  };
}
