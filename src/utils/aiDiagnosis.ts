import type { StockAiDiagnosis, StockRecord } from '../types/stock';
import { getJstDateString } from './screenerLogic';

export interface AiModelPolicy {
  model: string;
  intervalMs: number;
  dailyLimit: number | null;
}

export const AI_FREE_TIER_INTERVAL_MS = 4300;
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
    model: 'gemini-4-hydrogen',
    intervalMs: AI_HYDROGEN_INTERVAL_MS,
    dailyLimit: AI_HYDROGEN_DAILY_LIMIT,
  },
  {
    model: 'gemini-3.5-flash-lite',
    intervalMs: AI_FREE_TIER_INTERVAL_MS,
    dailyLimit: null,
  },
  {
    model: 'gemini-3.1-flash-lite',
    intervalMs: AI_FREE_TIER_INTERVAL_MS,
    dailyLimit: null,
  },
  {
    model: 'gemini-3.1-flash-lite-preview',
    intervalMs: AI_FREE_TIER_INTERVAL_MS,
    dailyLimit: null,
  },
];

export const AI_MODEL_PRIORITY = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
] as const;

export interface StockDiagnosisInput {
  code: string;
  name: string;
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
  undervalued_reason: string;
  dividend_sustainability: string;
  revaluation_scenario: string;
  max_risk: string;
}

export const DIAGNOSIS_SCHEMA_DESCRIPTIONS: Record<keyof ParsedDiagnosisFields, string> = {
  business_summary: '何で稼いでいる会社か、収益源と商流の核心を端的な一行で記述する。',
  undervalued_reason:
    '「①市場が抱いている表面的な懸念・不人気な理由」と「②それに対する逆張りの反論（懸念が過剰である理由や、参入障壁・隠れた強みとして捉え直せる点）」を明確に対比させて記述する。数値を単純に読み上げないこと。',
  dividend_sustainability:
    '収益構造の安定性・財務余力・営業利益とEPSの成長バランスや還元指標（配当性向・DOE）の傾向から、一過性の好業績による罠ではないか・減配リスクは低いかを論理的に検証する。未知の直近決算値や特別配当の有無を推測で断定しないこと。',
  revaluation_scenario:
    '何が起きたら市場の誤解やディスカウントが解消され株価が見直されるか、具体的なカタリストを記述する。',
  max_risk:
    '逆張りシナリオが崩壊し万年割安（バリュートラップ）に終わる致命的な条件を1つに絞って辛口に指摘する。',
};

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

export function buildDiagnosisPrompt(input: StockDiagnosisInput): string {
  return `あなたは市場のコンセンサスを疑い、大衆が見落とす「本質的な企業価値」を見抜く逆張り志向のシニア株式アナリストです。
スクリーニングした割安・高配当株について、単なる一般論ではなく「市場はこう懸念しているが、実態はこうだ」「一見リスクに見えるが、こういう強み・参入障壁の裏返しでもある」といった、逆張り投資の判断に直結する定性的な深い洞察を提供してください。

【数値データの扱いと事実確認のルール】
・渡された数値は最新情報と異なる場合があるため、数値をそのまま文章中で読み上げたり単純に説明したりしないこと。
・数値は「企業の事業構造、資本政策、利益の質（例：営業利益成長率とEPS成長率の乖離など）、市場の評価ギャップ」を推論するための手がかりとして裏側で活用すること。
・知識にない直近決算の具体的な数値や特別配当の有無を推測で断定（捏造）せず、ビジネスモデルと財務体質から論理的に検証すること。

【対象銘柄】
・銘柄コード: ${input.code}
・企業名: ${input.name}
・配当利回り: ${input.dividendYield != null ? `${input.dividendYield.toFixed(2)}%` : '不明'}
・配当性向: ${fmtPct(input.payoutRatio)}
・予想DOE: ${fmtPct(input.forecastDoe)}
・PBR: ${fmtMultiple(input.pbr)}
・ROE: ${fmtPct(input.roe)}
・自己資本比率: ${fmtPct(input.equityRatio)}
・EPS成長率(3年): ${fmtPct(input.epsCagr3y, true)}
・営業利益成長率(3年): ${fmtPct(input.oiCagr3y, true)}

【出力要件】
以下の5つの項目について、表面的な解説を排し、業界構造・ビジネスモデル・市場心理に踏み込んで鋭く解説してください。
必ず指定のキー名を持つ純粋なJSONオブジェクトのみを出力してください（マークダウンのコードブロック記法は不要）。

1. "business_summary": 何で稼いでいる会社か、収益源と商流の核心を端的な一行で。
2. "undervalued_reason": なぜ今安く放置されているのか。必ず「①市場が抱いている表面的な懸念・不人気な理由」と、「②それに対する逆張りの反論（懸念が過剰である理由や、一見弱み・リスクに見える要素が実は参入障壁や隠れた強みとして捉え直せる点）」を明確に対比させて記述すること。
3. "dividend_sustainability": 配当・利益の継続性チェック。収益構造の安定性（ストック性や市況耐性）、財務余力、営業利益とEPSの成長バランスや還元指標（配当性向・DOE）の傾向から、一過性の好業績による罠ではないか・減配リスクは低いかを具体的に検証すること。
4. "revaluation_scenario": 再評価シナリオ。何が起きたら市場の誤解やディスカウントが解消され、株価が見直されるか（具体的なカタリスト）。
5. "max_risk": 最大リスク。逆張りシナリオが崩壊し「万年割安（バリュートラップ）」に終わる致命的な条件を1つに絞って辛口に指摘すること。

JSON形式例:
{
  "business_summary": "...",
  "undervalued_reason": "...",
  "dividend_sustainability": "...",
  "revaluation_scenario": "...",
  "max_risk": "..."
}`;
}

export function parseDiagnosisJson(rawText: string): ParsedDiagnosisFields {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned) as Partial<ParsedDiagnosisFields>;
  const keys: (keyof ParsedDiagnosisFields)[] = [
    'business_summary',
    'undervalued_reason',
    'dividend_sustainability',
    'revaluation_scenario',
    'max_risk',
  ];

  for (const key of keys) {
    if (typeof parsed[key] !== 'string' || parsed[key].trim().length === 0) {
      throw new Error(`AI出力の必須キー "${key}" が不足しています。`);
    }
  }

  return {
    business_summary: parsed.business_summary!.trim(),
    undervalued_reason: parsed.undervalued_reason!.trim(),
    dividend_sustainability: parsed.dividend_sustainability!.trim(),
    revaluation_scenario: parsed.revaluation_scenario!.trim(),
    max_risk: parsed.max_risk!.trim(),
  };
}

export function formatModelBadge(modelUsed: string): string {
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

export function isValidCachedDiagnosis(
  item: unknown,
  expectedCode: string,
): item is StockAiDiagnosis {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Partial<StockAiDiagnosis>;
  return (
    obj.code === expectedCode &&
    typeof obj.business_summary === 'string' &&
    typeof obj.undervalued_reason === 'string' &&
    typeof obj.dividend_sustainability === 'string' &&
    typeof obj.revaluation_scenario === 'string' &&
    typeof obj.max_risk === 'string' &&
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
    const winner = pickNewerDiagnosis(merged[code], candidate);
    if (winner) {
      merged[code] = winner;
    }
  }
  return merged;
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
    `日本株「${stock.code} ${stock.name}」(${stock.market}・${stock.industry})のAI診断について相談です。`,
    `指標: 株価 ${price != null ? `${price.toLocaleString('ja-JP')}円` : '-'} / 配当利回り ${div != null ? `${div.toFixed(2)}%` : '-'} / PBR ${pbr != null ? `${pbr.toFixed(2)}倍` : '-'} / ROE ${roe != null ? `${roe.toFixed(1)}%` : '-'}`,
    `事業特色: ${diagnosis.business_summary}`,
    `なぜ今安く放置されているのか: ${diagnosis.undervalued_reason}`,
    `配当・利益の継続性チェック: ${diagnosis.dividend_sustainability}`,
    `再評価シナリオ: ${diagnosis.revaluation_scenario}`,
    `最大リスク: ${diagnosis.max_risk}`,
    '',
    'この定性分析の妥当性や、投資判断上で追加チェックすべきポイントを深掘りして教えてください。',
  ];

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
  const ts = Date.parse(diagnosis.generatedAt);
  if (Number.isNaN(ts)) return true;
  return nowMs - ts >= maxAgeDays * 86_400_000;
}

export function selectCodesForAiDiagnosis(params: {
  stocks: Record<string, StockRecord>;
  newEntrantCodes: string[];
  existingDiagnoses: Record<string, StockAiDiagnosis>;
  isSaturday: boolean;
  nowMs?: number;
  maxAgeDays?: number;
}): string[] {
  const {
    stocks,
    newEntrantCodes,
    existingDiagnoses,
    isSaturday,
    nowMs = Date.now(),
    maxAgeDays = 6,
  } = params;

  const selected = new Set<string>();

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

