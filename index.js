// Host half of dsh-quota-bar.
// Publishes the "quotaBar" Cordis service (a Typert Remote) with two methods:
//   status() - detect the active default-model provider, then fetch either the
//              OpenCode Go three-window usage or the DeepSeek account balance.
//   usage()  - aggregate per-model token usage and estimated spend across ALL
//              durable session logs (~/.dsh/sessions/**/session.jsonl.zstd),
//              priced from the pi-ai model catalog (fallback built-in table).
// Secrets never leave the host; only parsed quota/usage/cost facts cross the
// wire. The session scan is cached briefly (15s) because a full decode of the
// log tree takes ~1-2s.
import z from "@deepseek-ai/schemastery";
import { TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { settingsNamespace } from "@deepseek-ai/dsh-settings";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, readdir } from "node:fs/promises";
import { zstdDecompressSync } from "node:zlib";

const DEFAULT_OPENCODE_USAGE_URL = "https://opencode.ai/zen/go/v1/usage";
const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
const DEFAULT_TIMEOUT_MS = 15000;
const USAGE_CACHE_TTL_MS = 15000;
const MAX_LINES_PER_SESSION = 500000;
const ZSTD_MAGIC = 4247762216;

// Built-in pricing table, USD per 1M tokens (mirrors the pi-ai catalog for
// the models this deployment uses; the catalog read at runtime wins, and the
// plugin config "modelCosts" wins over both).
const DEFAULT_PRICING = {
  "kimi-k3": { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 0 },
  "qwen3.7-max": { input: 2.5, output: 7.5, cacheRead: 0.5, cacheWrite: 3.125 },
  "deepseek-v4-flash": { input: 0.14, output: 0.28, cacheRead: 0.0028, cacheWrite: 0 },
  "deepseek-v4-pro": { input: 0.435, output: 0.87, cacheRead: 0.003625, cacheWrite: 0 },
  "glm-5.2": { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 0 },
  "grok-4.5": { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
  "minimax-m3": { input: 0.3, output: 1.2, cacheRead: 0.06, cacheWrite: 0 },
};

export const Config = z.object({
  opencodeUsageUrl: z.string().default(DEFAULT_OPENCODE_USAGE_URL),
  deepseekBaseUrl: z.string().default(DEFAULT_DEEPSEEK_BASE_URL),
  timeoutMs: z.number().default(DEFAULT_TIMEOUT_MS),
  sessionsRoot: z.string(),
  modelCosts: z.any(),
});

/** Read one settings namespace as a plain object, or undefined. */
function readSettings(ctx, ns) {
  try {
    const value = ctx.settings.get(settingsNamespace(ns));
    return value && typeof value === "object" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Resolve a credential by env-var-style reference name; undefined when absent. */
async function resolveKey(ctx, refName) {
  try {
    const cred = await ctx.credentials.resolve(credentialRef(refName));
    if (cred && cred.value) return cred.value;
  } catch {
    /* fall through */
  }
  return undefined;
}

/** OpenCode CLI's own auth.json fallback. */
async function resolveOpencodeKeyFromCli() {
  try {
    const authPath = join(homedir(), ".local", "share", "opencode", "auth.json");
    const raw = JSON.parse(await readFile(authPath, "utf8"));
    const entry = raw["opencode-go"] ?? raw["opencode"];
    if (entry && entry.type === "api" && typeof entry.key === "string" && entry.key.length > 0) {
      return entry.key;
    }
  } catch {
    /* fall through */
  }
  return undefined;
}

function pickWindow(w) {
  if (!w || typeof w !== "object") return null;
  const percent = typeof w.percent === "number" ? w.percent : Number(w.percent);
  return {
    status: typeof w.status === "string" ? w.status : null,
    percent: Number.isFinite(percent) ? percent : null,
    resetsAt: typeof w.resetsAt === "string" ? w.resetsAt : null,
  };
}

function pickBalanceInfo(info) {
  if (!info || typeof info !== "object") return null;
  const str = (v) => (typeof v === "string" ? v : v == null ? null : String(v));
  return {
    currency: str(info.currency),
    total: str(info.total_balance),
    granted: str(info.granted_balance),
    toppedUp: str(info.topped_up_balance),
  };
}

/** fetch JSON with timeout; returns { res } or { error: "network" }. */
async function fetchJson(url, apiKey, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
      signal: controller.signal,
    });
    return { res };
  } catch {
    return { error: "network" };
  } finally {
    clearTimeout(timer);
  }
}

function httpError(res) {
  if (res.status === 401 || res.status === 403) return "unauthorized";
  if (!res.ok) return "http-" + res.status;
  return null;
}

// ── zstd multi-frame session-log reading (public one-shot API per frame) ────

function scanZstdFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + 4 <= buffer.length) {
    const start = offset;
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) break; // torn or foreign tail: stop
    offset += 4;
    const descriptor = buffer.readUInt8(offset);
    offset += 1;
    const contentSizeFlag = descriptor >>> 6;
    const singleSegment = (descriptor & 32) !== 0;
    const checksum = (descriptor & 4) !== 0;
    const dictionaryFlag = descriptor & 3;
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
    offset += (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
    for (;;) {
      if (offset + 3 > buffer.length) return frames;
      const blockHeader = buffer.readUIntLE(offset, 3);
      offset += 3;
      const lastBlock = (blockHeader & 1) !== 0;
      const blockType = (blockHeader >>> 1) & 3;
      offset += (blockType === 1 ? 1 : blockHeader >>> 3);
      if (lastBlock) break;
    }
    if (checksum) offset += 4;
    frames.push({ start, end: offset });
  }
  return frames;
}

async function listSessionLogs(root) {
  const out = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) stack.push(p);
      else if (entry.name === "session.jsonl.zstd") out.push(p);
    }
  }
  return out;
}

/**
 * Fold one session log into per-(turn,step) final usage samples attributed to
 * the model named by the most recent request/header. Mirrors the token-meter
 * semantics: the LAST usage sample per (turn, step) wins.
 */
function foldSessionText(text, sink) {
  const samples = new Map();
  let current = null;
  let lines = 0;
  for (const raw of text.split("\n")) {
    if (++lines > MAX_LINES_PER_SESSION) break;
    const line = raw.trim();
    if (line.length === 0) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o && o.type === "request/header" && o.data && o.data.header && o.data.header.config) {
      current = {
        provider: typeof o.data.header.config.provider === "string" ? o.data.header.config.provider : null,
        model: typeof o.data.header.config.model === "string" ? o.data.header.config.model : null,
      };
      continue;
    }
    if (o && o.type === "assistant/chunk" && o.data && o.data.chunk && o.data.chunk.type === "usage" && o.data.chunk.usage) {
      const key = (o.data.turn ?? 0) + ":" + (o.data.step ?? 0);
      samples.set(key, {
        usage: o.data.chunk.usage,
        at: typeof o.time === "number" ? o.time : 0,
        header: current,
      });
    }
  }
  let count = 0;
  for (const sample of samples.values()) {
    const u = sample.usage;
    sink(sample.header, {
      inputTokens: typeof u.inputTokens === "number" ? u.inputTokens : 0,
      outputTokens: typeof u.outputTokens === "number" ? u.outputTokens : 0,
      cacheReadTokens: typeof u.cacheReadTokens === "number" ? u.cacheReadTokens : 0,
      cacheWriteTokens: typeof u.cacheWriteTokens === "number" ? u.cacheWriteTokens : 0,
      reasoningTokens: typeof u.reasoningTokens === "number" ? u.reasoningTokens : 0,
      at: sample.at,
    });
    count += 1;
  }
  return count;
}

/** Best-effort: load the pi-ai catalog pricing JSON for a provider id. */
function loadCatalogPricing(provider) {
  try {
    // The "." export of pi-ai is import-only, so resolve via import.meta.resolve
    // (require.resolve would fail with "no exports main defined").
    const mainUrl = import.meta.resolve("@earendil-works/pi-ai");
    const dataDir = join(dirname(fileURLToPath(mainUrl)), "providers", "data");
    const candidates = [provider, provider === "deepseek-official" ? "deepseek" : null].filter(Boolean);
    for (const id of candidates) {
      try {
        const raw = JSON.parse(readFileSync(join(dataDir, id + ".json"), "utf8"));
        const table = {};
        for (const api of Object.keys(raw)) {
          const models = raw[api];
          for (const modelId of Object.keys(models)) {
            const cost = models[modelId] && models[modelId].cost;
            if (cost && typeof cost.input === "number") {
              table[modelId] = {
                input: cost.input,
                output: typeof cost.output === "number" ? cost.output : 0,
                cacheRead: typeof cost.cacheRead === "number" ? cost.cacheRead : 0,
                cacheWrite: typeof cost.cacheWrite === "number" ? cost.cacheWrite : 0,
              };
            }
          }
        }
        if (Object.keys(table).length > 0) return table;
      } catch {
        /* try next candidate */
      }
    }
  } catch {
    /* no pi-ai catalog reachable */
  }
  return {};
}

function usd(v) {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

export class QuotaBarGateway extends TypertRemoteService {
  static inject = ["credentials", "settings"];
  static Config = Config;

  constructor(ctx, config) {
    super(ctx, "quotaBar");
    this.config = config ?? {};
    this.usageCache = null;
  }

  /**
   * Detect the current default provider and fetch its quota facts.
   * Never throws across the RPC boundary: every failure lands in reason/error.
   */
  async status() {
    try {
      const defModel = readSettings(this.ctx, "agent-default-model");
      const provider = typeof defModel?.provider === "string" ? defModel.provider : null;
      const model = typeof defModel?.model === "string" ? defModel.model : null;
      const base = { provider, model, reason: null, error: null, usage: null, balance: null };

      if (!provider) return { ...base, kind: "unsupported", reason: "no-default-model" };

      const pi = readSettings(this.ctx, "llm-pi-ai");
      const piProviders = pi && typeof pi.providers === "object" && pi.providers ? pi.providers : {};
      const piEntry = piProviders[provider];

      if (provider === "opencode-go" || provider === "opencode" || (piEntry && /opencode/i.test(String(piEntry.baseURL ?? piEntry.baseUrl ?? "")))) {
        return await this.opencodeStatus(base, provider, piEntry);
      }
      if (provider === "deepseek-official" || /deepseek/i.test(provider)) {
        return await this.deepseekStatus(base, provider, undefined);
      }
      if (piEntry && /deepseek/i.test(String(piEntry.baseURL ?? piEntry.baseUrl ?? ""))) {
        return await this.deepseekStatus(base, provider, piEntry);
      }
      return { ...base, kind: "unsupported" };
    } catch (e) {
      return {
        kind: "unsupported",
        provider: null,
        model: null,
        reason: null,
        error: "internal:" + String((e && e.message) || e).slice(0, 120),
        usage: null,
        balance: null,
      };
    }
  }

  async opencodeStatus(base, provider, piEntry) {
    const keyRef = typeof piEntry?.apiKeyEnv === "string" && piEntry.apiKeyEnv ? piEntry.apiKeyEnv : "OPENCODE_GO_API_KEY";
    const apiKey = (await resolveKey(this.ctx, keyRef)) ?? (await resolveOpencodeKeyFromCli());
    if (!apiKey) return { ...base, kind: "opencode", reason: "no-api-key" };

    const url = this.config.opencodeUsageUrl || DEFAULT_OPENCODE_USAGE_URL;
    const timeoutMs = this.config.timeoutMs || DEFAULT_TIMEOUT_MS;
    const { res, error } = await fetchJson(url, apiKey, timeoutMs);
    if (error) return { ...base, kind: "opencode", error };
    const bad = httpError(res);
    if (bad) return { ...base, kind: "opencode", error: bad };

    let body;
    try {
      body = await res.json();
    } catch {
      return { ...base, kind: "opencode", error: "bad-json" };
    }
    const usage = body && typeof body === "object" && body.usage ? body.usage : body;
    return {
      ...base,
      kind: "opencode",
      usage: {
        rolling: pickWindow(usage && usage.rolling),
        weekly: pickWindow(usage && usage.weekly),
        monthly: pickWindow(usage && usage.monthly),
      },
    };
  }

  async deepseekStatus(base, provider, piEntry) {
    const keyRef = typeof piEntry?.apiKeyEnv === "string" && piEntry.apiKeyEnv ? piEntry.apiKeyEnv : "DEEPSEEK_API_KEY";
    const apiKey = await resolveKey(this.ctx, keyRef);
    if (!apiKey) return { ...base, kind: "deepseek", reason: "no-api-key" };

    const configured =
      (provider === "deepseek-official" ? readSettings(this.ctx, "llm-deepseek")?.baseURL : undefined) ??
      piEntry?.baseURL ?? piEntry?.baseUrl;
    const origin = (typeof configured === "string" && configured.startsWith("http") ? configured : this.config.deepseekBaseUrl || DEFAULT_DEEPSEEK_BASE_URL).replace(/\/+$/, "");
    const timeoutMs = this.config.timeoutMs || DEFAULT_TIMEOUT_MS;
    const { res, error } = await fetchJson(origin + "/user/balance", apiKey, timeoutMs);
    if (error) return { ...base, kind: "deepseek", error };
    const bad = httpError(res);
    if (bad) return { ...base, kind: "deepseek", error: bad };

    let body;
    try {
      body = await res.json();
    } catch {
      return { ...base, kind: "deepseek", error: "bad-json" };
    }
    const infos = Array.isArray(body?.balance_infos) ? body.balance_infos.map(pickBalanceInfo).filter(Boolean) : [];
    return {
      ...base,
      kind: "deepseek",
      balance: {
        isAvailable: typeof body?.is_available === "boolean" ? body.is_available : null,
        infos,
      },
    };
  }

  /**
   * Aggregate per-model token usage and estimated spend across every durable
   * session log. Cached briefly; results never contain secrets.
   */
  async usage() {
    const now = Date.now();
    if (this.usageCache && now - this.usageCache.at < USAGE_CACHE_TTL_MS) {
      return this.usageCache.result;
    }
    try {
      const root = this.config.sessionsRoot || process.env.DSH_HOME || join(homedir(), ".dsh", "sessions");
      const files = await listSessionLogs(root);
      const buckets = new Map();
      let firstTime = null;
      let lastTime = null;
      let filesParsed = 0;
      for (const file of files) {
        let buf;
        try {
          buf = await readFile(file);
        } catch {
          continue;
        }
        const frames = scanZstdFrames(buf);
        let text = "";
        for (const frame of frames) {
          try {
            text += zstdDecompressSync(buf.subarray(frame.start, frame.end)).toString("utf8");
          } catch {
            /* skip corrupt frame */
          }
        }
        const emitted = foldSessionText(text, (header, sample) => {
          const key = header && header.model ? header.model : "unknown";
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = {
              provider: header && header.provider ? header.provider : null,
              model: key,
              inputTokens: 0,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
              reasoningTokens: 0,
            };
            buckets.set(key, bucket);
          }
          bucket.inputTokens += sample.inputTokens;
          bucket.outputTokens += sample.outputTokens;
          bucket.cacheReadTokens += sample.cacheReadTokens;
          bucket.cacheWriteTokens += sample.cacheWriteTokens;
          bucket.reasoningTokens += sample.reasoningTokens;
          if (sample.at > 0) {
            if (firstTime === null || sample.at < firstTime) firstTime = sample.at;
            if (lastTime === null || sample.at > lastTime) lastTime = sample.at;
          }
        });
        if (emitted > 0) filesParsed += 1;
      }

      // Pricing: defaults <- pi-ai catalog <- plugin config overrides.
      const pricing = { ...DEFAULT_PRICING };
      for (const provider of new Set([...buckets.values()].map((b) => b.provider).filter(Boolean))) {
        Object.assign(pricing, loadCatalogPricing(provider));
      }
      const overrides = this.config.modelCosts;
      if (overrides && typeof overrides === "object") {
        for (const key of Object.keys(overrides)) {
          const p = overrides[key];
          if (p && typeof p === "object" && typeof p.input === "number") {
            pricing[key] = {
              input: p.input,
              output: typeof p.output === "number" ? p.output : 0,
              cacheRead: typeof p.cacheRead === "number" ? p.cacheRead : 0,
              cacheWrite: typeof p.cacheWrite === "number" ? p.cacheWrite : 0,
            };
          }
        }
      }

      const models = [...buckets.values()]
        .map((b) => {
          const p = pricing[b.model];
          const costUsd = p
            ? (b.inputTokens * p.input + b.outputTokens * p.output + b.cacheReadTokens * p.cacheRead + b.cacheWriteTokens * p.cacheWrite) / 1e6
            : 0;
          return {
            provider: b.provider,
            model: b.model,
            inputTokens: b.inputTokens,
            outputTokens: b.outputTokens,
            cacheReadTokens: b.cacheReadTokens,
            cacheWriteTokens: b.cacheWriteTokens,
            reasoningTokens: b.reasoningTokens,
            costUsd: usd(costUsd),
            costKnown: Boolean(p),
          };
        })
        .sort((a, b) => b.costUsd - a.costUsd || b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens));

      const totalUsd = models.reduce((sum, m) => sum + m.costUsd, 0);
      const result = {
        ok: true,
        error: null,
        files: files.length,
        filesParsed,
        sessions: filesParsed,
        models,
        totalUsd: usd(totalUsd),
        totalCostKnown: models.every((m) => m.costKnown),
        firstTime,
        lastTime,
      };
      this.usageCache = { at: now, result };
      return result;
    } catch (e) {
      return {
        ok: false,
        error: "internal:" + String((e && e.message) || e).slice(0, 200),
        files: 0,
        filesParsed: 0,
        sessions: 0,
        models: [],
        totalUsd: 0,
        totalCostKnown: false,
        firstTime: null,
        lastTime: null,
      };
    }
  }
}

export default QuotaBarGateway;
