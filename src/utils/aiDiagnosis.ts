import type { EarningsSummary, StockAiDiagnosis, StockRecord } from '../types/stock';
import { getJstDateString } from './screenerLogic';

export const AI_DIAGNOSIS_SCHEMA_VERSION = 2;
export const AI_DIAGNOSIS_LOCAL_KEY = 'value_alumni_ai_diagnoses_v2';

export type AiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export interface AiModelPolicy {
  model: string;
  intervalMs: number;
  dailyLimit: number | null;
  thinkingLevel?: AiThinkingLevel;
}

export const AI_FREE_TIER_INTERVAL_MS = 4300;
export const AI_HELIUM_INTERVAL_MS = 12_000;
export const AI_HELIUM_DAILY_LIMIT = 20;
export const AI_HYDROGEN_INTERVAL_MS = 12_000;
export const AI_HYDROGEN_DAILY_LIMIT = 20;
export const AI_RETRY_DELAY_MS = 5000;
export const AI_SAME_MODEL_MAX_ATTEMPTS = 2;

export function isInvalidApiKeyError(status: number | undefined, message: string): boolean {
  if (status !== 400 && status !== 403) return false;
  return message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED');
}

export function isDailyQuotaError(status: number | undefined, message: string): boolean {
  if (status !== 429) return false;
  return /per[_\s-]?day|daily|rpd|quota/i.test(message);
}

export function shouldRetrySameModel(
  status: number | undefined,
  message: string,
  hasDailyLimit: boolean,
): boolean {
  if (isInvalidApiKeyError(status, message)) return false;
  if (hasDailyLimit && isDailyQuotaError(status, message)) return false;
  return true;
}

export const AI_MODEL_POLICIES: readonly AiModelPolicy[] = [
  {
    model: 'gemini-helium',
    intervalMs: AI_HELIUM_INTERVAL_MS,
    dailyLimit: AI_HELIUM_DAILY_LIMIT,
  },
  {
    model: 'gemini-4-hydrogen',
    intervalMs: AI_HYDROGEN_INTERVAL_MS,
    dailyLimit: AI_HYDROGEN_DAILY_LIMIT,
  },
  {
    model: 'gemini-3.5-flash-lite',
    intervalMs: AI_FREE_TIER_INTERVAL_MS,
    dailyLimit: null,
    thinkingLevel: 'medium',
  },
  {
    model: 'gemini-3.1-flash-lite',
    intervalMs: AI_FREE_TIER_INTERVAL_MS,
    dailyLimit: null,
    thinkingLevel: 'medium',
  },
  {
    model: 'gemini-3.1-flash-lite-preview',
    intervalMs: AI_FREE_TIER_INTERVAL_MS,
    dailyLimit: null,
    thinkingLevel: 'medium',
  },
];

export const AI_MODEL_PRIORITY = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
] as const;

export interface StockDiagnosisInput {
  code: string;
  name: string;
  price?: number | null;
  dividendYield: number | null;
  payoutRatio: number | null;
  forecastDoe: number | null;
  pbr: number | null;
  roe: number | null;
  equityRatio: number | null;
  epsCagr3y: number | null;
  oiCagr3y: number | null;
}

export interface ParsedDiagnosisFields {
  business_summary: string;
  earnings_summary: EarningsSummary | null;
  dividend_sustainability: string;
  undervalued_reason: string;
  watch_points: string;
}

export const DIAGNOSIS_SCHEMA_DESCRIPTIONS = {
  business_summary: '何で稼ぐ会社かを収益源・商流まで含めて具体的に記述する（80字目安）。',
  earnings_actual:
    '売上高◯億円(±X.X%)、営業益◯億円(±X.X%)、純利益◯億円(±X.X%)、進捗率X.X%(前年X.X%)、修正・配当有無、CF特記事項を体言止め中心で記載（100〜140字目安）。不明項目は単に「要確認」。',
  earnings_factor:
    '牽引・押し下げた事業と市場背景を的確に記載（100〜140字目安）。',
  earnings_outlook:
    '経営陣の表現の変化・強調点・省略点から読み取れるリスクと期待を的確に記載（100〜140字目安）。',
  earnings_verdict:
    'この決算をひとことで斬る、キャッチーで辛口な総評を記載（80字目安）。',
  dividend_sustainability:
    '一過性利益・特別配当、累進配当やDOE導入、増配姿勢と継続性を記載（100〜140字目安）。PDF外でも近年の事実からの推定可。確認できなければ単に「要確認」。',
  undervalued_reason:
    '市場の懸念・バリュートラップ有無と、裏にある強み・参入障壁を対比し記載（100〜140字目安）。',
  watch_points:
    '期待される好材料と最大リスクを各1つに絞り、具体的に指摘する（100〜140字目安）。',
} as const;

function fmtPct(v: number | null, signed = false): string {
  if (v == null || !Number.isFinite(v)) return '不明';
  const sign = signed && v > 0 ? '+' : '';
  return `${sign}${v.toFixed(1)}%`;
}

function fmtMultiple(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return '不明';
  return `${v.toFixed(2)}倍`;
}

export function stockToDiagnosisInput(stock: StockRecord): StockDiagnosisInput {
  return {
    code: stock.code,
    name: stock.name,
    price: stock.yahoo?.price ?? null,
    dividendYield: stock.yahoo?.dividendYield ?? stock.edinet.dividendYield ?? null,
    payoutRatio: stock.edinet.payoutRatio ?? null,
    forecastDoe: stock.edinet.forecastDoe ?? null,
    pbr: stock.yahoo?.pbr ?? stock.edinet.pbr ?? null,
    roe: stock.yahoo?.roe ?? stock.edinet.roe ?? null,
    equityRatio: stock.edinet.equityRatio ?? null,
    epsCagr3y: stock.edinet.epsCagr3y ?? null,
    oiCagr3y: stock.edinet.oiCagr3y ?? null,
  };
}

export function buildDiagnosisPrompt(
  input: StockDiagnosisInput,
  options: { hasPdf?: boolean; pdfTitle?: string | null; pdfDate?: string | null } = {},
): string {
  const hasPdf = Boolean(options.hasPdf);
  const pdfMeta = hasPdf
    ? `添付PDF: ${options.pdfTitle || '直近決算短信PDF'}${options.pdfDate ? `（発表日: ${options.pdfDate}）` : ''}`
    : '添付PDF: なし（新規上場等により直近決算短信が未公開）';

  const earningsSectionSpec = hasPdf
    ? `2. "earnings_summary": 添付の決算短信PDFを読み、数字と経営陣の言葉遣い・省略点から4行出力（先頭の「【実績】」等のラベルは不要。不明項目は単に「要確認」）。
   - "actual": 売上・営業益・純利益（億円・前年比±%）、進捗率(前年比)、修正・配当有無、CF特記事項（100〜140字目安）。
   - "factor": 牽引・押し下げた事業と市場背景（100〜140字目安）。
   - "outlook": 経営陣の表現の変化や行間から読めるリスクと期待（100〜140字目安）。
   - "verdict": 決算をひとことで斬るキャッチーで辛口な総評（80字目安）。`
    : `2. "earnings_summary": 添付の決算短信PDFが無いため、必ず null を出力すること。`;

  const exampleEarnings = hasPdf
    ? `{
    "actual": "売上◯億円(+X.X%)、営業益◯億円(+X.X%)、純利益◯億円(+X.X%)、進捗X.X%(前年要確認)、予想据え置き、営業CF増",
    "factor": "...",
    "outlook": "...",
    "verdict": "..."
  }`
    : 'null';

  return `あなたは逆張り志向のシニア株式アナリストです。添付の決算短信PDF${hasPdf ? '（画像ページ含む全ページ）' : '（なし）'}、スクリーニング指標、および近年の既知の事実から、無駄を削ぎ落とした簡潔・辛口な分析をJSONで出力してください。

【厳守ルール】
・各項目は指定の文字数目安で要点を過不足なくまとめ、冗長な前置きや重複説明は書かないこと。
・情報源はPDF内だけに限定せず、累進配当・DOE方針・事業環境など近年の事実から合理的に推定してよい。ただし数値の捏造は禁止。確認できなければ長々と説明せず単に「要確認」と書くこと。
・スクリーニング指標の単純な読み上げは避けること。
・純粋なJSONオブジェクトのみ出力（マークダウンのコードブロック不要）。

【対象銘柄】
・銘柄コード: ${input.code}
・企業名: ${input.name}
・${pdfMeta}
・現在株価: ${input.price != null ? `${input.price.toLocaleString('ja-JP')}円` : '不明'}
・配当利回り: ${input.dividendYield != null ? `${input.dividendYield.toFixed(2)}%` : '不明'}
・配当性向: ${fmtPct(input.payoutRatio)}
・予想DOE: ${fmtPct(input.forecastDoe)}
・PBR: ${fmtMultiple(input.pbr)}
・ROE: ${fmtPct(input.roe)}
・自己資本比率: ${fmtPct(input.equityRatio)}
・EPS成長率(3年): ${fmtPct(input.epsCagr3y, true)}
・営業利益成長率(3年): ${fmtPct(input.oiCagr3y, true)}

【出力要件】
1. "business_summary": 何で稼ぐ会社かを収益源・商流まで含めて具体的に記載（80字目安）。
${earningsSectionSpec}
3. "dividend_sustainability": 一過性利益・特別配当、累進配当/DOE、増配姿勢と利益の継続性を${hasPdf ? 'PDF・財務指標・近年の事実から' : '財務指標・近年の事実から'}記載（100〜140字目安）。不明なら単に「要確認」。
4. "undervalued_reason": 市場の懸念・バリュートラップ有無と、裏にある強み・参入障壁を対比し記載（100〜140字目安）。
5. "watch_points": 好材料と最大リスクを各1つに絞り具体的に指摘（100〜140字目安）。

JSON形式例:
{
  "business_summary": "...",
  "earnings_summary": ${exampleEarnings},
  "dividend_sustainability": "...",
  "undervalued_reason": "...",
  "watch_points": "..."
}`;
}

function stripLeadingTag(text: string, tag: string): string {
  return text.replace(new RegExp(`^\\s*【${tag}】\\s*`), '').trim();
}

export function parseDiagnosisJson(
  rawText: string,
  options: { expectEarningsSummary?: boolean } = {},
): ParsedDiagnosisFields {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned) as Partial<ParsedDiagnosisFields>;
  const requiredStringKeys = [
    'business_summary',
    'dividend_sustainability',
    'undervalued_reason',
    'watch_points',
  ] as const;

  for (const key of requiredStringKeys) {
    if (typeof parsed[key] !== 'string' || parsed[key]!.trim().length === 0) {
      throw new Error(`AI出力の必須キー "${key}" が不足しています。`);
    }
  }

  let earningsSummary: EarningsSummary | null = null;
  if (options.expectEarningsSummary !== false && parsed.earnings_summary != null) {
    const es = parsed.earnings_summary as Partial<EarningsSummary>;
    if (
      typeof es.actual === 'string' &&
      es.actual.trim() &&
      typeof es.factor === 'string' &&
      es.factor.trim() &&
      typeof es.outlook === 'string' &&
      es.outlook.trim() &&
      typeof es.verdict === 'string' &&
      es.verdict.trim()
    ) {
      earningsSummary = {
        actual: stripLeadingTag(es.actual, '実績'),
        factor: stripLeadingTag(es.factor, '要因'),
        outlook: stripLeadingTag(es.outlook, '今後'),
        verdict: stripLeadingTag(es.verdict, '総評'),
      };
    } else if (options.expectEarningsSummary === true) {
      throw new Error('AI出力の "earnings_summary" の必須4項目が不足しています。');
    }
  } else if (options.expectEarningsSummary === true) {
    throw new Error('決算短信PDFがある銘柄で "earnings_summary" が空になっています。');
  }

  return {
    business_summary: parsed.business_summary!.trim(),
    earnings_summary: earningsSummary,
    dividend_sustainability: parsed.dividend_sustainability!.trim(),
    undervalued_reason: parsed.undervalued_reason!.trim(),
    watch_points: parsed.watch_points!.trim(),
  };
}

export function formatModelBadge(modelUsed: string): string {
  if (modelUsed.includes('helium')) return 'gemini helium';
  if (modelUsed.includes('4-hydrogen')) return 'gemini 4 hydrogen';
  if (modelUsed.includes('3.5')) return 'gemini 3.5';
  if (modelUsed.includes('3.1')) return 'gemini 3.1';
  return modelUsed.replace(/-preview$/, '');
}

export function formatDiagnosisUpdatedLabel(
  generatedAt: string | null | undefined,
): string {
  if (!generatedAt) return '';
  const parsed = new Date(generatedAt);
  if (Number.isNaN(parsed.getTime())) return '';
  const datePart = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
  }).format(parsed);
  return `更新日${datePart}`;
}

export function formatEarningsDateLabel(
  earningsDate: string | null | undefined,
): string {
  if (!earningsDate) return '';
  const m = earningsDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  if (!month || !day) return '';
  return `発表日${month}/${day}`;
}

export function countDiagnosesByModelOnJstDate(
  diagnoses: Record<string, StockAiDiagnosis>,
  model: string,
  jstDate: string = getJstDateString(),
): number {
  let count = 0;
  for (const diag of Object.values(diagnoses)) {
    if (diag.modelUsed !== model || !diag.generatedAt) continue;
    const parsed = new Date(diag.generatedAt);
    if (Number.isNaN(parsed.getTime())) continue;
    if (getJstDateString(parsed) === jstDate) {
      count += 1;
    }
  }
  return count;
}

export function isValidEarningsSummary(val: unknown): val is EarningsSummary {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Partial<EarningsSummary>;
  return (
    typeof obj.actual === 'string' &&
    typeof obj.factor === 'string' &&
    typeof obj.outlook === 'string' &&
    typeof obj.verdict === 'string'
  );
}

export function isValidCachedDiagnosis(
  item: unknown,
  expectedCode: string,
): item is StockAiDiagnosis {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Partial<StockAiDiagnosis>;
  const hasValidEarnings =
    obj.earnings_summary === null ||
    obj.earnings_summary === undefined ||
    isValidEarningsSummary(obj.earnings_summary);
  return (
    obj.code === expectedCode &&
    obj.schemaVersion === AI_DIAGNOSIS_SCHEMA_VERSION &&
    typeof obj.business_summary === 'string' &&
    hasValidEarnings &&
    typeof obj.dividend_sustainability === 'string' &&
    typeof obj.undervalued_reason === 'string' &&
    typeof obj.watch_points === 'string' &&
    typeof obj.modelUsed === 'string'
  );
}

export function pickNewerDiagnosis(
  current: StockAiDiagnosis | null | undefined,
  candidate: StockAiDiagnosis | null | undefined,
): StockAiDiagnosis | null {
  if (!current) return candidate ?? null;
  if (!candidate) return current;
  const currentTs = current.generatedAt ? Date.parse(current.generatedAt) : Number.NaN;
  const candidateTs = candidate.generatedAt ? Date.parse(candidate.generatedAt) : Number.NaN;
  if (Number.isNaN(currentTs)) return candidate;
  if (Number.isNaN(candidateTs)) return current;
  return candidateTs >= currentTs ? candidate : current;
}

export function mergeDiagnosisRecords(
  primary: Record<string, StockAiDiagnosis>,
  secondary: Record<string, StockAiDiagnosis>,
): Record<string, StockAiDiagnosis> {
  const merged: Record<string, StockAiDiagnosis> = { ...primary };
  for (const [code, candidate] of Object.entries(secondary)) {
    if (!isValidCachedDiagnosis(candidate, code)) continue;
    const winner = pickNewerDiagnosis(merged[code], candidate);
    if (winner) {
      merged[code] = winner;
    }
  }
  return merged;
}

export function formatDiagnosisSearchText(diag: StockAiDiagnosis | undefined): string {
  if (!diag) return '';
  const es = diag.earnings_summary
    ? `${diag.earnings_summary.actual} ${diag.earnings_summary.factor} ${diag.earnings_summary.outlook} ${diag.earnings_summary.verdict}`
    : '';
  return `${diag.business_summary} ${es} ${diag.dividend_sustainability} ${diag.undervalued_reason} ${diag.watch_points}`;
}

export function buildChatGptConsultUrl(
  stock: StockRecord,
  diagnosis: StockAiDiagnosis,
): string {
  const price = stock.yahoo?.price;
  const div = stock.yahoo?.dividendYield ?? stock.edinet.dividendYield;
  const pbr = stock.yahoo?.pbr ?? stock.edinet.pbr;
  const roe = stock.yahoo?.roe ?? stock.edinet.roe;

  const lines = [
    `日本株「${stock.code} ${stock.name}」(${stock.market}・${stock.industry})のAI診断・決算要約について相談です。`,
    `指標: 株価 ${price != null ? `${price.toLocaleString('ja-JP')}円` : '-'} / 配当利回り ${div != null ? `${div.toFixed(2)}%` : '-'} / PBR ${pbr != null ? `${pbr.toFixed(2)}倍` : '-'} / ROE ${roe != null ? `${roe.toFixed(1)}%` : '-'}`,
    `●事業特色: ${diagnosis.business_summary}`,
  ];

  if (diagnosis.earnings_summary) {
    const label = formatEarningsDateLabel(diagnosis.earnings_date);
    lines.push(`●直近の決算要約${label ? ` [${label}]` : ''}`);
    lines.push(`【実績】${diagnosis.earnings_summary.actual}`);
    lines.push(`【要因】${diagnosis.earnings_summary.factor}`);
    lines.push(`【今後】${diagnosis.earnings_summary.outlook}`);
    lines.push(`【総評】${diagnosis.earnings_summary.verdict}`);
  }

  const hasEarnings = Boolean(diagnosis.earnings_summary);
  const sectionList = hasEarnings
    ? '●事業特色／●直近の決算要約／●利益・配当の継続性チェック／●なぜ安く放置されているのか／●今後注目すべき事'
    : '●事業特色／●利益・配当の継続性チェック／●なぜ安く放置されているのか／●今後注目すべき事';

  lines.push(
    `●利益・配当の継続性チェック: ${diagnosis.dividend_sustainability}`,
    `●なぜ安く放置されているのか: ${diagnosis.undervalued_reason}`,
    `●今後注目すべき事: ${diagnosis.watch_points}`,
    '',
    '【回答ルール】',
    '・図・グラフ・表は作らず、元の診断と同じ項目・同じ文字数感（各80〜140字目安、全体1,000字以内）で簡潔に回答すること。',
    `・${sectionList}の順で、最新情報と照合して誤り・変更点・見落としがないか検証し、修正・補足が必要な点だけ記載する（問題ない項目は「妥当」の一言で可）。`,
    '・最後に「さらに深掘りしたい論点」を3〜5個、複数選択可能なチェックボックス形式で提示すること。各論点の横にチェックボックスを置き、最後に「選択した項目を詳しく解説」ボタン（未選択時は無効）を設置し、押されたら選択した項目だけを次の回答で詳しく解説すること（非対応な環境では、箇条書きで提示すること）。',
  );

  return `https://chatgpt.com/?q=${encodeURIComponent(lines.join('\n'))}`;
}

export function isJstSaturday(date: Date = new Date()): boolean {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    weekday: 'short',
  }).format(date);
  return weekday === 'Sat';
}

export function isDiagnosisStale(
  diagnosis: StockAiDiagnosis | undefined,
  nowMs: number = Date.now(),
  maxAgeDays: number = 6,
): boolean {
  if (!diagnosis || !diagnosis.generatedAt) return true;
  if (diagnosis.schemaVersion !== AI_DIAGNOSIS_SCHEMA_VERSION) return true;
  const ts = Date.parse(diagnosis.generatedAt);
  if (Number.isNaN(ts)) return true;
  return nowMs - ts >= maxAgeDays * 86_400_000;
}

export function hasNewerEarningsPdf(
  existing: StockAiDiagnosis | undefined,
  latestPdfUrl: string | null | undefined,
): boolean {
  if (!latestPdfUrl) return false;
  if (!existing) return true;
  return existing.earnings_pdf_url !== latestPdfUrl;
}

export function selectCodesForAiDiagnosis(params: {
  stocks: Record<string, StockRecord>;
  newEntrantCodes: string[];
  existingDiagnoses: Record<string, StockAiDiagnosis>;
  isSaturday: boolean;
  latestPdfUrlsByCode?: Record<string, string | null>;
  nowMs?: number;
  maxAgeDays?: number;
}): string[] {
  const {
    stocks,
    newEntrantCodes,
    existingDiagnoses,
    isSaturday,
    latestPdfUrlsByCode,
    nowMs = Date.now(),
    maxAgeDays = 6,
  } = params;

  const selected = new Set<string>();

  if (latestPdfUrlsByCode) {
    for (const [code, pdfUrl] of Object.entries(latestPdfUrlsByCode)) {
      if (stocks[code] && hasNewerEarningsPdf(existingDiagnoses[code], pdfUrl)) {
        selected.add(code);
      }
    }
  }

  if (isSaturday) {
    for (const code of Object.keys(stocks)) {
      if (isDiagnosisStale(existingDiagnoses[code], nowMs, maxAgeDays)) {
        selected.add(code);
      }
    }
    return Array.from(selected);
  }

  for (const code of newEntrantCodes) {
    if (stocks[code] && !existingDiagnoses[code]) {
      selected.add(code);
    }
  }
  return Array.from(selected);
}

/**
 * Returns deduplicated stock codes whose earnings summary was updated for a given YYYY-MM-DD date,
 * combining explicitly recorded snapshot codes with AI diagnoses whose earnings_date matches.
 */
export function getEarningsUpdatedCodesForDate(
  date: string,
  diagnosesByCode: Record<string, StockAiDiagnosis>,
  explicitCodes?: readonly string[],
): string[] {
  const result = new Set<string>();
  if (explicitCodes) {
    for (const code of explicitCodes) {
      if (code) result.add(code);
    }
  }
  if (date) {
    for (const [code, diag] of Object.entries(diagnosesByCode)) {
      if (diag?.earnings_summary && diag.earnings_date === date) {
        result.add(code);
      }
    }
  }
  return Array.from(result);
}
