export interface RevenuePoint {
  fiscalYear: string;
  label: string;
  valueOku: number;
}

export interface ChartPoint {
  t: string; // YYYY-MM-DD
  c: number; // Close price (JPY)
}

export interface YahooMetrics {
  price: number | null;
  changePercent: number | null;
  marketCapMillions: number | null;
  dividendYield: number | null; // percent e.g. 3.17
  pbr: number | null;
  roe: number | null; // percent e.g. 11.03
  updatedAt: string | null;
  chart6m: ChartPoint[];
}

export interface EdinetBaseline {
  marketCapMillions: number | null;
  dividendYield: number | null;
  payoutRatio: number | null;
  forecastDoe: number | null;
  pbr: number | null;
  roe: number | null;
  equityRatio: number | null;
  epsCagr3y: number | null;
  oiCagr3y: number | null;
}

export type StockStatus = 'active' | 'alumni';

export interface ScreenerInput {
  code: string;
  ecode: string;
  rawName: string;
  market: string;
  industry: string;
  revenueHistory: RevenuePoint[];
  edinet: EdinetBaseline;
  yahoo?: YahooMetrics;
}

export interface StockRecord {
  code: string;
  ecode: string;
  name: string; // cleaned name without 株式会社
  rawName: string;
  market: string;
  industry: string;
  status: StockStatus;
  firstSeenDate: string; // YYYY-MM-DD (JST)
  lastSeenDate: string; // YYYY-MM-DD (JST)
  currentStreakStartDate: string;
  daysStayed: number; // inclusive calendar days in current stay
  recordedDaysCount: number; // number of daily snapshots seen
  reEntryCount: number;
  entryPrice: number | null;
  graduatedDate: string | null;
  graduationPrice: number | null;
  graduationReason: string | null;
  daysStayedAtGraduation: number | null;
  revenueHistory: RevenuePoint[];
  edinet: EdinetBaseline;
  yahoo: YahooMetrics;
}

export interface DailySnapshot {
  date: string; // YYYY-MM-DD (JST)
  activeCount: number;
  newEntrants: string[];
  reEntrants: string[];
  graduated: string[];
  alumniCount: number;
  expiredCount: number;
  earningsUpdated?: string[];
}

export interface AlumniDatabase {
  version: number;
  sourceUrl: string;
  lastUpdatedAt: string;
  lastTradingDate: string; // YYYY-MM-DD (JST)
  stocks: Record<string, StockRecord>;
  dailyHistory: DailySnapshot[];
}

export type ViewTab = 'active' | 'alumni' | 'history' | 'criteria';

export type SortField =
  | 'marketCap'
  | 'daysStayed'
  | 'price'
  | 'changePercent'
  | 'dividendYield'
  | 'payoutRatio'
  | 'forecastDoe'
  | 'pbr'
  | 'roe'
  | 'equityRatio'
  | 'epsCagr3y'
  | 'oiCagr3y'
  | 'code'
  | 'name'
  | 'graduatedDate'
  | 'postGradReturn'
  | 'remainingDays'
  | 'daysSinceGraduation';

export type SortDirection = 'asc' | 'desc';

export interface FilterState {
  search: string;
  market: string;
  industry: string;
  onlyThresholdDeviated: boolean;
}

export interface EarningsSummary {
  actual: string;  // 【実績】
  factor: string;  // 【要因】
  outlook: string; // 【今後】
  verdict: string; // 【総評】
}

export interface StockAiDiagnosis {
  code: string;
  business_summary: string;
  earnings_date: string | null; // YYYY-MM-DD
  earnings_title: string | null;
  earnings_pdf_url: string | null;
  earnings_summary: EarningsSummary | null;
  dividend_sustainability: string;
  undervalued_reason: string;
  watch_points: string;
  modelUsed: string;
  generatedAt: string;
  schemaVersion?: number;
}

