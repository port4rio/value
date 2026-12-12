import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import type { StockAiDiagnosis } from '../src/types/stock';
import {
  AI_FREE_TIER_INTERVAL_MS,
  AI_MODEL_PRIORITY,
  buildDiagnosisPrompt,
  isValidCachedDiagnosis,
  parseDiagnosisJson,
  type StockDiagnosisInput,
} from '../src/utils/aiDiagnosis';

export const AI_CACHE_FILE_PATH = path.resolve(
  process.cwd(),
  'public/data/ai-diagnoses.json',
);

const MODEL_CANDIDATES = AI_MODEL_PRIORITY;

const DIAGNOSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    business_summary: {
      type: Type.STRING,
      description: '事業紹介や特色を端的な一行で（何で稼いでいる会社か）',
    },
    undervalued_reason: {
      type: Type.STRING,
      description:
        'なぜ今安く放置されているのか（市場の懸念、PBRが低い理由。数値を単純に説明しないこと）',
    },
    dividend_sustainability: {
      type: Type.STRING,
      description:
        '配当・利益の継続性チェック（一過性の利益や特別配当の有無、増配姿勢や利益の継続性を具体的に検証）',
    },
    revaluation_scenario: {
      type: Type.STRING,
      description: '再評価シナリオ（何が起きたら株価が見直されるか）',
    },
    max_risk: {
      type: Type.STRING,
      description: '最大リスク（1つに絞る）',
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
let lastGeminiRequestStartedAt = 0;

async function waitForGeminiRateLimit(
  intervalMs = AI_FREE_TIER_INTERVAL_MS,
): Promise<void> {
  const prev = rateLimitChain;
  let release!: () => void;
  rateLimitChain = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    const now = Date.now();
    const elapsed = now - lastGeminiRequestStartedAt;
    if (lastGeminiRequestStartedAt > 0 && elapsed < intervalMs) {
      await sleep(intervalMs - elapsed);
    }
    lastGeminiRequestStartedAt = Date.now();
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
  model: string,
  prompt: string,
): Promise<{ text: string; modelUsed: string }> {
  await waitForGeminiRateLimit();
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: DIAGNOSIS_RESPONSE_SCHEMA,
    },
  });
  const text = response.text;
  if (!text || !text.trim()) {
    throw new Error(`Model ${model} returned an empty response.`);
  }
  return { text, modelUsed: model };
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

    for (let i = 0; i < MODEL_CANDIDATES.length; i++) {
      const model = MODEL_CANDIDATES[i];
      try {
        const { text, modelUsed } = await callModelPaced(ai, model, prompt);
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
        errors.push(`${model}: ${msg}`);
        const status = extractHttpStatus(err);
        if (status === 400 || status === 403) {
          if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
            throw Object.assign(
              new Error('Gemini APIキーが無効または権限不足です。Settings > Secrets で API キーを確認してください。'),
              { statusCode: status },
            );
          }
        }
        const nextModel = MODEL_CANDIDATES[i + 1];
        if (nextModel) {
          console.warn(`[Gemini] ${input.code} ${model} failed (${msg}); retrying with ${nextModel} after 4.3s pacing.`);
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
