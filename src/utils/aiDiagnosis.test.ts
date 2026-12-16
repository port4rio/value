import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_FREE_TIER_INTERVAL_MS,
  AI_HYDROGEN_DAILY_LIMIT,
  AI_HYDROGEN_INTERVAL_MS,
  AI_MODEL_POLICIES,
  AI_MODEL_PRIORITY,
  AI_RETRY_DELAY_MS,
  AI_SAME_MODEL_MAX_ATTEMPTS,
  buildChatGptConsultUrl,
  buildDiagnosisPrompt,
  countDiagnosesByModelOnJstDate,
  DIAGNOSIS_SCHEMA_DESCRIPTIONS,
  formatDiagnosisUpdatedLabel,
  formatModelBadge,
  isDiagnosisStale,
  isJstSaturday,
  isValidCachedDiagnosis,
  mergeDiagnosisRecords,
  parseDiagnosisJson,
  pickNewerDiagnosis,
  selectCodesForAiDiagnosis,
  shouldRetrySameModel,
} from './aiDiagnosis';
import type { StockAiDiagnosis, StockRecord } from '../types/stock';

test('buildDiagnosisPrompt embeds stock metrics, contrarian framing, and non-fabrication rules', () => {
  const prompt = buildDiagnosisPrompt({
    code: '4540',
    name: 'ツムラ',
    dividendYield: 3.99,
    payoutRatio: 39.1,
    forecastDoe: 3.5,
    pbr: 0.87,
    roe: 10.0,
    equityRatio: 62.7,
    epsCagr3y: 20.4,
    oiCagr3y: 19.0,
  });

  assert.match(prompt, /銘柄コード: 4540/);
  assert.match(prompt, /企業名: ツムラ/);
  assert.match(prompt, /配当利回り: 3\.99%/);
  assert.match(prompt, /PBR: 0\.87倍/);
  assert.match(prompt, /EPS成長率\(3年\): \+20\.4%/);
  assert.match(prompt, /逆張り/);
  assert.match(prompt, /表面的な懸念/);
  assert.match(prompt, /逆張りの反論/);
  assert.match(prompt, /推測で断定（捏造）せず/);
  assert.match(prompt, /"business_summary"/);
  assert.match(prompt, /"max_risk"/);

  assert.match(DIAGNOSIS_SCHEMA_DESCRIPTIONS.undervalued_reason, /表面的な懸念/);
  assert.match(DIAGNOSIS_SCHEMA_DESCRIPTIONS.undervalued_reason, /逆張りの反論/);
  assert.match(DIAGNOSIS_SCHEMA_DESCRIPTIONS.dividend_sustainability, /推測で断定しない/);
  assert.match(DIAGNOSIS_SCHEMA_DESCRIPTIONS.max_risk, /バリュートラップ/);
});

test('parseDiagnosisJson parses raw and markdown-fenced JSON and validates all 5 keys', () => {
  const fenced = `\`\`\`json
  {
    "business_summary": "医療用漢方で圧倒的シェアを握る。",
    "undervalued_reason": "成長性懸念によるディスカウント。",
    "dividend_sustainability": "盤石な営業CFが配当を支える。",
    "revaluation_scenario": "海外展開の収益化。",
    "max_risk": "原料生薬の調達地政学リスク。"
  }
  \`\`\``;

  const parsed = parseDiagnosisJson(fenced);
  assert.equal(parsed.business_summary, '医療用漢方で圧倒的シェアを握る。');
  assert.equal(parsed.max_risk, '原料生薬の調達地政学リスク。');

  assert.throws(() => parseDiagnosisJson('{"business_summary": "only one"}'));
});

test('formatModelBadge formats primary and fallback Gemini model names cleanly', () => {
  assert.equal(formatModelBadge('gemini-4-hydrogen'), 'gemini 4 hydrogen');
  assert.equal(formatModelBadge('gemini-3.5-flash-lite'), 'gemini 3.5');
  assert.equal(formatModelBadge('gemini-3.1-flash-lite-preview'), 'gemini 3.1');
  assert.equal(formatModelBadge('gemini-3.1-flash-lite'), 'gemini 3.1');
  assert.equal(formatDiagnosisUpdatedLabel('2026-12-15T01:00:00.000Z'), '更新日12/15');
  assert.equal(formatDiagnosisUpdatedLabel(null), '');
});

test('isValidCachedDiagnosis verifies matching stock code and required fields', () => {
  const valid = {
    code: '4540',
    business_summary: 'a',
    undervalued_reason: 'b',
    dividend_sustainability: 'c',
    revaluation_scenario: 'd',
    max_risk: 'e',
    modelUsed: 'gemini-3.5-flash-lite',
    generatedAt: '2026-12-11T00:00:00.000Z',
  };
  assert.equal(isValidCachedDiagnosis(valid, '4540'), true);
  assert.equal(isValidCachedDiagnosis(valid, '7203'), false);
  assert.equal(isValidCachedDiagnosis({ code: '4540' }, '4540'), false);
});

test('buildChatGptConsultUrl creates URL-encoded ChatGPT query with diagnosis details', () => {
  const stock = {
    code: '4540',
    ecode: 'E00938',
    name: 'ツムラ',
    rawName: '株式会社ツムラ',
    market: 'プライム',
    industry: '医薬品',
    status: 'active',
    firstSeenDate: '2026-12-11',
    lastSeenDate: '2026-12-11',
    currentStreakStartDate: '2026-12-11',
    daysStayed: 1,
    recordedDaysCount: 1,
    reEntryCount: 0,
    entryPrice: 3950,
    graduatedDate: null,
    graduationPrice: null,
    graduationReason: null,
    daysStayedAtGraduation: null,
    revenueHistory: [],
    edinet: {
      marketCapMillions: 300000,
      dividendYield: 3.99,
      payoutRatio: 39.1,
      forecastDoe: 3.5,
      pbr: 0.87,
      roe: 9.7,
      equityRatio: 62.7,
      epsCagr3y: 20.4,
      oiCagr3y: 19.0,
    },
    yahoo: {
      price: 3950,
      changePercent: -0.15,
      marketCapMillions: 294500,
      dividendYield: 3.99,
      pbr: 0.87,
      roe: 9.7,
      updatedAt: '2026-12-11T00:00:00.000Z',
      chart6m: [],
    },
  } satisfies StockRecord;

  const diag: StockAiDiagnosis = {
    code: '4540',
    business_summary: '漢方トップ',
    undervalued_reason: '成長懸念',
    dividend_sustainability: '継続的増配',
    revaluation_scenario: '海外拡大',
    max_risk: '生薬調達リスク',
    modelUsed: 'gemini-3.5-flash-lite',
    generatedAt: '2026-12-11T00:00:00.000Z',
  };

  const url = buildChatGptConsultUrl(stock, diag);
  assert.ok(url.startsWith('https://chatgpt.com/?q='));
  const decoded = decodeURIComponent(url.split('?q=')[1]);
  assert.match(decoded, /4540 ツムラ/);
  assert.match(decoded, /生薬調達リスク/);
});

test('selectCodesForAiDiagnosis handles weekday new entrants and Saturday 6-day stale refresh', () => {
  const nowMs = Date.parse('2026-12-12T00:00:00.000Z'); // Saturday 09:00 JST
  assert.equal(isJstSaturday(new Date(nowMs)), true);
  assert.equal(isJstSaturday(new Date('2026-12-11T00:00:00.000Z')), false);

  const stocks = {
    '1111': { code: '1111' } as StockRecord,
    '2222': { code: '2222' } as StockRecord,
    '3333': { code: '3333' } as StockRecord,
  };
  const existing: Record<string, StockAiDiagnosis> = {
    '1111': {
      code: '1111',
      business_summary: 'a',
      undervalued_reason: 'b',
      dividend_sustainability: 'c',
      revaluation_scenario: 'd',
      max_risk: 'e',
      modelUsed: 'gemini-3.5-flash-lite',
      generatedAt: '2026-12-10T00:00:00.000Z', // 2 days old -> fresh
    },
    '2222': {
      code: '2222',
      business_summary: 'a',
      undervalued_reason: 'b',
      dividend_sustainability: 'c',
      revaluation_scenario: 'd',
      max_risk: 'e',
      modelUsed: 'gemini-3.5-flash-lite',
      generatedAt: '2026-12-05T00:00:00.000Z', // 7 days old -> stale (>=6 days)
    },
  };

  assert.equal(isDiagnosisStale(existing['1111'], nowMs, 6), false);
  assert.equal(isDiagnosisStale(existing['2222'], nowMs, 6), true);

  // Weekday: only new entrants without diagnosis
  const weekdayCodes = selectCodesForAiDiagnosis({
    stocks,
    newEntrantCodes: ['1111', '3333'],
    existingDiagnoses: existing,
    isSaturday: false,
    nowMs,
  });
  assert.deepEqual(weekdayCodes, ['3333']);

  // Saturday: missing ('3333') + >=6 days stale ('2222')
  const satCodes = selectCodesForAiDiagnosis({
    stocks,
    newEntrantCodes: [],
    existingDiagnoses: existing,
    isSaturday: true,
    nowMs,
  });
  assert.deepEqual(satCodes.sort(), ['2222', '3333']);
});

test('tiered free-tier pacing prioritizes Gemini 4 Hydrogen (12s, 20 RPD), then 3.5 (4.3s), then 3.1', () => {
  assert.equal(AI_HYDROGEN_INTERVAL_MS, 12_000);
  assert.equal(AI_HYDROGEN_DAILY_LIMIT, 20);
  assert.ok(60_000 / AI_HYDROGEN_INTERVAL_MS <= 5);
  assert.equal(AI_FREE_TIER_INTERVAL_MS, 4300);
  assert.ok(60_000 / AI_FREE_TIER_INTERVAL_MS < 15);
  assert.equal(AI_MODEL_PRIORITY[0], 'gemini-4-hydrogen');
  assert.equal(AI_MODEL_PRIORITY[1], 'gemini-3.5-flash-lite');
  assert.equal(AI_MODEL_PRIORITY[2], 'gemini-3.1-flash-lite');
  assert.equal(AI_MODEL_POLICIES[0].dailyLimit, 20);
  assert.equal(AI_MODEL_POLICIES[1].dailyLimit, null);

  const sampleDiagnoses: Record<string, StockAiDiagnosis> = {
    '1001': {
      code: '1001',
      business_summary: 'a',
      undervalued_reason: 'b',
      dividend_sustainability: 'c',
      revaluation_scenario: 'd',
      max_risk: 'e',
      modelUsed: 'gemini-4-hydrogen',
      generatedAt: '2026-12-13T01:00:00.000Z', // 2026-12-13 10:00 JST
    },
    '1002': {
      code: '1002',
      business_summary: 'a',
      undervalued_reason: 'b',
      dividend_sustainability: 'c',
      revaluation_scenario: 'd',
      max_risk: 'e',
      modelUsed: 'gemini-4-hydrogen',
      generatedAt: '2026-12-12T10:00:00.000Z', // 2026-12-12 19:00 JST
    },
  };
  assert.equal(
    countDiagnosesByModelOnJstDate(sampleDiagnoses, 'gemini-4-hydrogen', '2026-12-13'),
    1,
  );
});

test('pickNewerDiagnosis and mergeDiagnosisRecords prefer newer generatedAt over stale cache', () => {
  const stale31: StockAiDiagnosis = {
    code: '4540',
    business_summary: 'old summary',
    undervalued_reason: 'old reason',
    dividend_sustainability: 'old div',
    revaluation_scenario: 'old rev',
    max_risk: 'old risk',
    modelUsed: 'gemini-3.1-flash-lite',
    generatedAt: '2026-12-11T00:00:00.000Z',
  };
  const fresh4h: StockAiDiagnosis = {
    code: '4540',
    business_summary: 'new summary',
    undervalued_reason: 'new reason',
    dividend_sustainability: 'new div',
    revaluation_scenario: 'new rev',
    max_risk: 'new risk',
    modelUsed: 'gemini-4-hydrogen',
    generatedAt: '2026-12-14T10:00:00.000Z',
  };

  assert.equal(pickNewerDiagnosis(stale31, fresh4h)?.modelUsed, 'gemini-4-hydrogen');
  assert.equal(pickNewerDiagnosis(fresh4h, stale31)?.modelUsed, 'gemini-4-hydrogen');

  const merged = mergeDiagnosisRecords({ '4540': fresh4h }, { '4540': stale31 });
  assert.equal(merged['4540'].modelUsed, 'gemini-4-hydrogen');
  assert.equal(merged['4540'].business_summary, 'new summary');
});

test('5s transient retry policy retries 503 on same model before falling back', () => {
  assert.equal(AI_RETRY_DELAY_MS, 5000);
  assert.equal(AI_SAME_MODEL_MAX_ATTEMPTS, 2);
  assert.equal(shouldRetrySameModel(503, 'UNAVAILABLE high demand', true), true);
  assert.equal(shouldRetrySameModel(503, 'UNAVAILABLE high demand', false), true);
  assert.equal(shouldRetrySameModel(429, 'Requests per day quota exceeded', true), false);
  assert.equal(shouldRetrySameModel(403, 'PERMISSION_DENIED', false), false);
});
