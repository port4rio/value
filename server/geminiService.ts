import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import type { StockAiDiagnosis } from '../src/types/stock';
import {
  AI_MODEL_POLICIES,
  AI_RETRY_DELAY_MS,
  AI_SAME_MODEL_MAX_ATTEMPTS,
  buildDiagnosisPrompt,
  countDiagnosesByModelOnJstDate,
  DIAGNOSIS_SCHEMA_DESCRIPTIONS,
  isDailyQuotaError,
  isInvalidApiKeyError,
  isValidCachedDiagnosis,
  parseDiagnosisJson,
  shouldRetrySameModel,
  type AiModelPolicy,
  type StockDiagnosisInput,
} from '../src/utils/aiDiagnosis';
import { getJstDateString } from '../src/utils/screenerLogic';

export const AI_CACHE_FILE_PATH = path.resolve(
  process.cwd(),
  'public/data/ai-diagnoses.json',
);

const MODEL_POLICIES = AI_MODEL_POLICIES;

const DIAGNOSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    business_summary: {
      type: Type.STRING,
      description: DIAGNOSIS_SCHEMA_DESCRIPTIONS.business_summary,
    },
    undervalued_reason: {
      type: Type.STRING,
      description: DIAGNOSIS_SCHEMA_DESCRIPTIONS.undervalued_reason,
    },
    dividend_sustainability: {
      type: Type.STRING,
      description: DIAGNOSIS_SCHEMA_DESCRIPTIONS.dividend_sustainability,
    },
    revaluation_scenario: {
      type: Type.STRING,
      description: DIAGNOSIS_SCHEMA_DESCRIPTIONS.revaluation_scenario,
    },
    max_risk: {
      type: Type.STRING,
      description: DIAGNOSIS_SCHEMA_DESCRIPTIONS.max_risk,
    },
  },
  required: [
    'business_summary',
    'undervalued_reason',
    'dividend_sustainability',
    'revaluation_scenario',
    'max_risk',
  ],
};

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    throw Object.assign(
      new Error('GEMINI_API_KEY が設定されていません。Settings > Secrets で API キーを設定してください。'),
      { statusCode: 503 },
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

const memoryCache = new Map<string, StockAiDiagnosis>();
const inflightRequests = new Map<string, Promise<StockAiDiagnosis>>();
let cacheLoaded = false;

function ensureCacheLoaded() {
  if (cacheLoaded) return;
  cacheLoaded = true;
  if (!fs.existsSync(AI_CACHE_FILE_PATH)) return;
  try {
    const raw = fs.readFileSync(AI_CACHE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      for (const [code, val] of Object.entries(parsed)) {
        if (isValidCachedDiagnosis(val, code)) {
          memoryCache.set(code, val);
        }
      }
    }
  } catch (err) {
    console.warn('Failed to load AI diagnosis cache:', err);
  }
}

function persistCache() {
  try {
    fs.mkdirSync(path.dirname(AI_CACHE_FILE_PATH), { recursive: true });
    const obj: Record<string, StockAiDiagnosis> = {};
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(AI_CACHE_FILE_PATH, JSON.stringify(obj, null, 2), 'utf8');
  } catch (err) {
    console.warn('Failed to persist AI diagnosis cache:', err);
  }
}

export function getCachedStockDiagnosis(code: string): StockAiDiagnosis | null {
  ensureCacheLoaded();
  return memoryCache.get(code) ?? null;
}

export function getAllCachedDiagnoses(): Record<string, StockAiDiagnosis> {
  ensureCacheLoaded();
  const result: Record<string, StockAiDiagnosis> = {};
  for (const [k, v] of memoryCache.entries()) {
    result[k] = v;
  }
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let rateLimitChain: Promise<void> = Promise.resolve();
const lastRequestAtByModel = new Map<string, number>();
const dailyUsageByDateAndModel = new Map<string, number>();
const consecutive429ByDateAndModel = new Map<string, number>();

function getDailyUsageCount(model: string, jstDate: string): number {
  const key = `${jstDate}:${model}`;
  let current = dailyUsageByDateAndModel.get(key);
  if (current == null) {
    current = countDiagnosesByModelOnJstDate(getAllCachedDiagnoses(), model, jstDate);
    dailyUsageByDateAndModel.set(key, current);
  }
  return current;
}

function hasRemainingDailyQuota(policy: AiModelPolicy, jstDate: string): boolean {
  if (policy.dailyLimit == null) return true;
  return getDailyUsageCount(policy.model, jstDate) < policy.dailyLimit;
}

function recordDailyUsage(policy: AiModelPolicy, jstDate: string): void {
  if (policy.dailyLimit == null) return;
  const key = `${jstDate}:${policy.model}`;
  dailyUsageByDateAndModel.set(key, getDailyUsageCount(policy.model, jstDate) + 1);
}

function markModelExhaustedForToday(policy: AiModelPolicy, jstDate: string): void {
  if (policy.dailyLimit == null) return;
  dailyUsageByDateAndModel.set(`${jstDate}:${policy.model}`, policy.dailyLimit);
}

async function waitForModelRateLimit(
  policy: AiModelPolicy,
  minDelayMs?: number,
): Promise<void> {
  const prev = rateLimitChain;
  let release!: () => void;
  rateLimitChain = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    const requiredInterval = minDelayMs ?? policy.intervalMs;
    const lastAt = lastRequestAtByModel.get(policy.model) ?? 0;
    const elapsed = Date.now() - lastAt;
    if (lastAt > 0 && elapsed < requiredInterval) {
      await sleep(requiredInterval - elapsed);
    }
    lastRequestAtByModel.set(policy.model, Date.now());
  } finally {
    release();
  }
}

function extractHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as { status?: number; statusCode?: number; code?: number };
  return anyErr.status ?? anyErr.statusCode ?? (typeof anyErr.code === 'number' ? anyErr.code : undefined);
}

async function callModelPaced(
  ai: GoogleGenAI,
  policy: AiModelPolicy,
  prompt: string,
  minDelayMs?: number,
): Promise<{ text: string; modelUsed: string }> {
  await waitForModelRateLimit(policy, minDelayMs);
  const response = await ai.models.generateContent({
    model: policy.model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: DIAGNOSIS_RESPONSE_SCHEMA,
    },
  });
  const text = response.text;
  if (!text || !text.trim()) {
    throw new Error(`Model ${policy.model} returned an empty response.`);
  }
  return { text, modelUsed: policy.model };
}

export async function generateStockDiagnosis(
  input: StockDiagnosisInput,
  options: { force?: boolean } = {},
): Promise<StockAiDiagnosis> {
  ensureCacheLoaded();

  if (!options.force) {
    const existing = memoryCache.get(input.code);
    if (existing) {
      return existing;
    }
  }

  const inflightKey = `${input.code}:${options.force ? 'force' : 'cached'}`;
  const existingInflight = inflightRequests.get(inflightKey);
  if (existingInflight) {
    return existingInflight;
  }

  const run = (async () => {
    const ai = getGeminiClient();
    const prompt = buildDiagnosisPrompt(input);
    const errors: string[] = [];

    const jstDate = getJstDateString();

    for (let i = 0; i < MODEL_POLICIES.length; i++) {
      const policy = MODEL_POLICIES[i];
      if (!hasRemainingDailyQuota(policy, jstDate)) {
        errors.push(`${policy.model}: daily RPD limit (${policy.dailyLimit}) reached`);
        continue;
      }

      for (let attempt = 0; attempt < AI_SAME_MODEL_MAX_ATTEMPTS; attempt++) {
        try {
          const delayOverride = attempt > 0 ? AI_RETRY_DELAY_MS : undefined;
          const { text, modelUsed } = await callModelPaced(
            ai,
            policy,
            prompt,
            delayOverride,
          );
          consecutive429ByDateAndModel.set(`${jstDate}:${policy.model}`, 0);
          recordDailyUsage(policy, jstDate);
          const fields = parseDiagnosisJson(text);
          const result: StockAiDiagnosis = {
            code: input.code,
            ...fields,
            modelUsed,
            generatedAt: new Date().toISOString(),
          };
          memoryCache.set(input.code, result);
          persistCache();
          return result;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${policy.model}(#${attempt + 1}): ${msg}`);
          const status = extractHttpStatus(err);

          if (isInvalidApiKeyError(status, msg)) {
            throw Object.assign(
              new Error('Gemini APIキーが無効または権限不足です。Settings > Secrets で API キーを確認してください。'),
              { statusCode: status },
            );
          }

          if (status === 429 && policy.dailyLimit != null) {
            const streakKey = `${jstDate}:${policy.model}`;
            const streak = (consecutive429ByDateAndModel.get(streakKey) ?? 0) + 1;
            consecutive429ByDateAndModel.set(streakKey, streak);
            if (isDailyQuotaError(status, msg) || streak >= 2) {
              markModelExhaustedForToday(policy, jstDate);
              console.warn(
                `[Gemini] ${policy.model} reached daily quota; switching remaining requests to next model.`,
              );
              break;
            }
          }

          const hasMoreAttempts = attempt + 1 < AI_SAME_MODEL_MAX_ATTEMPTS;
          if (hasMoreAttempts && shouldRetrySameModel(status, msg, policy.dailyLimit != null)) {
            console.warn(
              `[Gemini] ${input.code} ${policy.model} failed (${msg}); waiting ${(AI_RETRY_DELAY_MS / 1000).toFixed(0)}s to retry same model...`,
            );
            continue;
          }

          const nextPolicy = MODEL_POLICIES[i + 1];
          if (nextPolicy) {
            console.warn(
              `[Gemini] ${input.code} ${policy.model} failed (${msg}); falling back to ${nextPolicy.model}.`,
            );
          }
          break;
        }
      }
    }

    throw Object.assign(
      new Error(`AI診断の生成に失敗しました (${errors.join(' | ')})`),
      { statusCode: 502 },
    );
  })();

  inflightRequests.set(inflightKey, run);
  try {
    return await run;
  } finally {
    inflightRequests.delete(inflightKey);
  }
}
