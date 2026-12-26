import type {
  AlumniDatabase,
  FilterState,
  RevenuePoint,
  ScreenerInput,
  SortDirection,
  SortField,
  StockAiDiagnosis,
  StockRecord,
} from '../types/stock';

export const EDINET_SCREENER_URL =
  'https://edinetdb.jp/screener?metric%5B%5D=market-cap&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=dividend-yield&operator%5B%5D=gte&value%5B%5D=3.0&period%5B%5D=&metric%5B%5D=payout-ratio&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=forecast-doe&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=pbr&operator%5B%5D=lte&value%5B%5D=1.2&period%5B%5D=&metric%5B%5D=roe&operator%5B%5D=gte&value%5B%5D=8&period%5B%5D=&metric%5B%5D=equity-ratio&operator%5B%5D=gte&value%5B%5D=48&period%5B%5D=&metric%5B%5D=eps-cagr-3y&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=oi-cagr-3y&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&combine=and&industry=&standard=&market=&seg_any=&seg_all=&seg_none=&sort=market-cap&per_page=500';

export const ALUMNI_TRACKING_DAYS = 365;

/**
 * Strips "株式会社" and bracketed corporate prefixes/suffixes from Japanese company names.
 */
export function cleanCompanyName(rawName: string): string {
  return rawName
    .replace(/株式会社/g, '')
    .replace(/[（(]株[）)]/g, '')
    .replace(/[\u3000\s]+/g, ' ')
    .trim();
}

/**
 * Parses EDINET DB's revenue sparkline aria-label string into normalized 億円 points.
 * Example: "FY2021: 3.5兆 / FY2022: 4.0兆 / FY2023: 4.2兆 / FY2024: 4.5兆 / FY2025: 4.6兆"
 */
export function parseRevenueHistory(ariaLabel: string): RevenuePoint[] {
  if (!ariaLabel) return [];
  return ariaLabel
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const match = segment.match(/^([^:]+):\s*([-+]?[\d,.]+)\s*(兆|億|百万|万|円)?/);
      if (!match) return null;
      const fiscalYear = match[1].trim();
      const rawNum = Number.parseFloat(match[2].replace(/,/g, ''));
      if (Number.isNaN(rawNum)) return null;
      const unit = match[3] || '';
      let valueOku = rawNum;
      if (unit === '兆') {
        valueOku = rawNum * 10000;
      } else if (unit === '億') {
        valueOku = rawNum;
      } else if (unit === '百万') {
        valueOku = rawNum / 100;
      } else if (unit === '万') {
        valueOku = rawNum / 10000;
      } else if (unit === '円') {
        valueOku = rawNum / 100000000;
      }
      return {
        fiscalYear,
        label: `${rawNum}${unit}`,
        valueOku: Math.round(valueOku * 100) / 100,
      };
    })
    .filter((item): item is RevenuePoint => item !== null);
}

export function formatMarketCapOku(millions: number | null | undefined): string {
  if (millions == null || Number.isNaN(millions)) return '-';
  const oku = millions / 100;
  if (oku >= 10000) {
    return `${(oku / 10000).toFixed(2)}兆`;
  }
  if (oku >= 1000) {
    return `${Math.round(oku).toLocaleString('ja-JP')}億`;
  }
  return `${oku.toFixed(0)}億`;
}

export function getJstDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Computes inclusive calendar day difference: same day => 0.
 */
export function computeDaysBetween(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.round((endUtc - startUtc) / 86_400_000));
}

export function getEffectiveMarketCap(stock: StockRecord): number | null {
  return stock.yahoo?.marketCapMillions ?? stock.edinet.marketCapMillions;
}

export function getEffectiveDividendYield(stock: StockRecord): number | null {
  return stock.yahoo?.dividendYield ?? stock.edinet.dividendYield;
}

export function getEffectivePbr(stock: StockRecord): number | null {
  return stock.yahoo?.pbr ?? stock.edinet.pbr;
}

export function getEffectiveRoe(stock: StockRecord): number | null {
  return stock.yahoo?.roe ?? stock.edinet.roe;
}

/**
 * Checks if current live metrics deviate from the EDINET DB screening thresholds:
 * - Dividend Yield >= 3.0%
 * - PBR <= 1.2
 * - ROE >= 8.0%
 * - Equity Ratio >= 48.0%
 */
export function detectThresholdDeviation(stock: Pick<StockRecord, 'edinet' | 'yahoo'>): string[] {
  const reasons: string[] = [];
  const div = stock.yahoo?.dividendYield ?? stock.edinet.dividendYield;
  const pbr = stock.yahoo?.pbr ?? stock.edinet.pbr;
  const roe = stock.yahoo?.roe ?? stock.edinet.roe;
  const eq = stock.edinet.equityRatio;

  if (div != null && div < 3.0) {
    reasons.push(`配当利回り ${div.toFixed(2)}% (<3.0%)`);
  }
  if (pbr != null && pbr > 1.2) {
    reasons.push(`PBR ${pbr.toFixed(2)}倍 (>1.2)`);
  }
  if (roe != null && roe < 8.0) {
    reasons.push(`ROE ${roe.toFixed(1)}% (<8.0%)`);
  }
  if (eq != null && eq < 48.0) {
    reasons.push(`自己資本比率 ${eq.toFixed(1)}% (<48%)`);
  }
  return reasons;
}

export function computePostGraduationReturn(stock: StockRecord): number | null {
  if (stock.graduationPrice == null || stock.graduationPrice <= 0) return null;
  if (stock.yahoo?.price == null) return null;
  return ((stock.yahoo.price - stock.graduationPrice) / stock.graduationPrice) * 100;
}

export function computeRemainingTrackingDays(stock: StockRecord, referenceDate: string): number | null {
  if (!stock.graduatedDate) return null;
  const elapsed = computeDaysBetween(stock.graduatedDate, referenceDate);
  return Math.max(0, ALUMNI_TRACKING_DAYS - elapsed);
}

export function computeDaysSinceGraduation(stock: StockRecord, referenceDate: string): number | null {
  if (!stock.graduatedDate) return null;
  return computeDaysBetween(stock.graduatedDate, referenceDate) + 1;
}

export function compute6mReturnPct(stock: StockRecord): number | null {
  const pts = stock.yahoo?.chart6m;
  if (!pts || pts.length < 2) return null;
  const first = pts[0].c;
  const last = stock.yahoo?.price ?? pts[pts.length - 1].c;
  if (!first || first <= 0 || last == null) return null;
  return ((last - first) / first) * 100;
}

/**
 * Reconciles today's screener entries and Yahoo Finance updates into the persistent ledger.
 * - Active stocks stay active and accumulate daysStayed.
 * - Previously active stocks missing from today's screener graduate to 'alumni' for 365 days.
 * - Alumni stocks older than 365 days are pruned.
 * - Alumni stocks that reappear in today's screener re-enter as 'active'.
 */
export function reconcileDailySnapshot(
  prevDb: AlumniDatabase,
  todayInputs: ScreenerInput[],
  todayDate: string,
  yahooQuotesByCode: Record<string, StockRecord['yahoo']> = {},
  nowIso: string = new Date().toISOString(),
): AlumniDatabase {
  const nextStocks: Record<string, StockRecord> = {};
  const todayMap = new Map<string, ScreenerInput>();
  for (const input of todayInputs) {
    todayMap.set(input.code, input);
  }

  const newEntrants: string[] = [];
  const reEntrants: string[] = [];
  const graduated: string[] = [];
  let expiredCount = 0;

  const isSameDayReRun = prevDb.lastTradingDate === todayDate;

  // 1. Process today's screener members
  for (const input of todayInputs) {
    const prev = prevDb.stocks[input.code];
    const yahoo = input.yahoo ?? yahooQuotesByCode[input.code] ?? prev?.yahoo ?? {
      price: null,
      changePercent: null,
      marketCapMillions: null,
      dividendYield: null,
      pbr: null,
      roe: null,
      updatedAt: null,
      chart6m: [],
    };
    const cleanedName = cleanCompanyName(input.rawName);

    if (!prev) {
      newEntrants.push(input.code);
      nextStocks[input.code] = {
        code: input.code,
        ecode: input.ecode,
        name: cleanedName,
        rawName: input.rawName,
        market: input.market,
        industry: input.industry,
        status: 'active',
        firstSeenDate: todayDate,
        lastSeenDate: todayDate,
        currentStreakStartDate: todayDate,
        daysStayed: 1,
        recordedDaysCount: 1,
        reEntryCount: 0,
        entryPrice: yahoo.price,
        graduatedDate: null,
        graduationPrice: null,
        graduationReason: null,
        daysStayedAtGraduation: null,
        revenueHistory: input.revenueHistory,
        edinet: input.edinet,
        yahoo,
      };
    } else if (prev.status === 'active') {
      const streakStart = prev.currentStreakStartDate || prev.firstSeenDate;
      const daysStayed = computeDaysBetween(streakStart, todayDate) + 1;
      const recordedDaysCount = isSameDayReRun
        ? prev.recordedDaysCount
        : prev.recordedDaysCount + 1;

      nextStocks[input.code] = {
        ...prev,
        ecode: input.ecode,
        name: cleanedName,
        rawName: input.rawName,
        market: input.market,
        industry: input.industry,
        status: 'active',
        lastSeenDate: todayDate,
        daysStayed,
        recordedDaysCount,
        entryPrice: prev.entryPrice ?? yahoo.price,
        revenueHistory: input.revenueHistory.length > 0 ? input.revenueHistory : prev.revenueHistory,
        edinet: input.edinet,
        yahoo,
      };
    } else {
      // Re-entering from alumni!
      reEntrants.push(input.code);
      nextStocks[input.code] = {
        ...prev,
        ecode: input.ecode,
        name: cleanedName,
        rawName: input.rawName,
        market: input.market,
        industry: input.industry,
        status: 'active',
        lastSeenDate: todayDate,
        currentStreakStartDate: todayDate,
        daysStayed: 1,
        recordedDaysCount: isSameDayReRun ? prev.recordedDaysCount : prev.recordedDaysCount + 1,
        reEntryCount: (prev.reEntryCount || 0) + 1,
        entryPrice: yahoo.price ?? prev.entryPrice,
        graduatedDate: null,
        graduationPrice: null,
        graduationReason: null,
        daysStayedAtGraduation: null,
        revenueHistory: input.revenueHistory.length > 0 ? input.revenueHistory : prev.revenueHistory,
        edinet: input.edinet,
        yahoo,
      };
    }
  }

  // 2. Process previous stocks that did NOT appear in today's screener
  for (const [code, prev] of Object.entries(prevDb.stocks)) {
    if (todayMap.has(code)) continue;

    const updatedYahoo = yahooQuotesByCode[code] ?? prev.yahoo;

    if (prev.status === 'active') {
      graduated.push(code);
      const deviations = detectThresholdDeviation({
        edinet: prev.edinet,
        yahoo: updatedYahoo,
      });
      nextStocks[code] = {
        ...prev,
        status: 'alumni',
        graduatedDate: todayDate,
        graduationPrice: updatedYahoo.price ?? prev.yahoo?.price ?? prev.entryPrice,
        graduationReason:
          deviations.length > 0 ? deviations.join(' / ') : 'スクリーニング条件外',
        daysStayedAtGraduation: prev.daysStayed,
        yahoo: updatedYahoo,
      };
    } else if (prev.status === 'alumni') {
      const gradDate = prev.graduatedDate || prev.lastSeenDate;
      const elapsed = computeDaysBetween(gradDate, todayDate);
      if (elapsed > ALUMNI_TRACKING_DAYS) {
        expiredCount += 1;
        continue; // Drop after 1 year (365 days)
      }
      nextStocks[code] = {
        ...prev,
        yahoo: updatedYahoo,
      };
    }
  }

  const activeCount = Object.values(nextStocks).filter((s) => s.status === 'active').length;
  const alumniCount = Object.values(nextStocks).filter((s) => s.status === 'alumni').length;

  const existingToday = prevDb.dailyHistory.find((h) => h.date === todayDate);
  const snapshot = existingToday
    ? {
        date: todayDate,
        activeCount,
        newEntrants: Array.from(
          new Set([...existingToday.newEntrants, ...newEntrants]),
        ),
        reEntrants: Array.from(
          new Set([...existingToday.reEntrants, ...reEntrants]),
        ),
        graduated: Array.from(
          new Set([...existingToday.graduated, ...graduated]),
        ),
        alumniCount,
        expiredCount: (existingToday.expiredCount ?? 0) + expiredCount,
        ...(existingToday.earningsUpdated?.length
          ? { earningsUpdated: Array.from(new Set(existingToday.earningsUpdated)) }
          : {}),
      }
    : {
        date: todayDate,
        activeCount,
        newEntrants,
        reEntrants,
        graduated,
        alumniCount,
        expiredCount,
      };

  const filteredHistory = prevDb.dailyHistory.filter((h) => h.date !== todayDate);
  const dailyHistory = [...filteredHistory, snapshot].sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  return {
    version: 1,
    sourceUrl: EDINET_SCREENER_URL,
    lastUpdatedAt: nowIso,
    lastTradingDate: todayDate,
    stocks: nextStocks,
    dailyHistory: dailyHistory.slice(0, 400),
  };
}

export function filterAndSortStocks(
  stocks: StockRecord[],
  statusFilter: 'active' | 'alumni',
  filter: FilterState,
  sortField: SortField,
  sortDirection: SortDirection,
  referenceDate: string,
  diagnosesByCode?: Record<string, StockAiDiagnosis>,
): StockRecord[] {
  const q = filter.search.trim().toLowerCase();

  const filtered = stocks.filter((s) => {
    if (s.status !== statusFilter) return false;
    if (filter.market && s.market !== filter.market) return false;
    if (filter.industry && s.industry !== filter.industry) return false;
    if (filter.onlyThresholdDeviated && detectThresholdDeviation(s).length === 0) {
      return false;
    }
    if (q) {
      const diag = diagnosesByCode?.[s.code];
      const diagText = diag
        ? [
            diag.business_summary,
            diag.earnings_summary?.actual ?? '',
            diag.earnings_summary?.factor ?? '',
            diag.earnings_summary?.outlook ?? '',
            diag.earnings_summary?.verdict ?? '',
            diag.dividend_sustainability,
            diag.undervalued_reason,
            diag.watch_points,
          ].join(' ')
        : '';
      const haystack = `${s.code} ${s.name} ${s.rawName} ${s.industry} ${s.market} ${diagText}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const mult = sortDirection === 'asc' ? 1 : -1;

  return filtered.sort((a, b) => {
    let va: number | string | null = null;
    let vb: number | string | null = null;

    switch (sortField) {
      case 'code':
        va = a.code;
        vb = b.code;
        break;
      case 'name':
        va = a.name;
        vb = b.name;
        break;
      case 'marketCap':
        va = getEffectiveMarketCap(a);
        vb = getEffectiveMarketCap(b);
        break;
      case 'daysStayed':
        va = a.daysStayed;
        vb = b.daysStayed;
        break;
      case 'price':
        va = a.yahoo?.price ?? null;
        vb = b.yahoo?.price ?? null;
        break;
      case 'changePercent':
        va = a.yahoo?.changePercent ?? null;
        vb = b.yahoo?.changePercent ?? null;
        break;
      case 'dividendYield':
        va = getEffectiveDividendYield(a);
        vb = getEffectiveDividendYield(b);
        break;
      case 'payoutRatio':
        va = a.edinet.payoutRatio;
        vb = b.edinet.payoutRatio;
        break;
      case 'forecastDoe':
        va = a.edinet.forecastDoe;
        vb = b.edinet.forecastDoe;
        break;
      case 'pbr':
        va = getEffectivePbr(a);
        vb = getEffectivePbr(b);
        break;
      case 'roe':
        va = getEffectiveRoe(a);
        vb = getEffectiveRoe(b);
        break;
      case 'equityRatio':
        va = a.edinet.equityRatio;
        vb = b.edinet.equityRatio;
        break;
      case 'epsCagr3y':
        va = a.edinet.epsCagr3y;
        vb = b.edinet.epsCagr3y;
        break;
      case 'oiCagr3y':
        va = a.edinet.oiCagr3y;
        vb = b.edinet.oiCagr3y;
        break;
      case 'graduatedDate':
        va = a.graduatedDate;
        vb = b.graduatedDate;
        break;
      case 'postGradReturn':
        va = computePostGraduationReturn(a);
        vb = computePostGraduationReturn(b);
        break;
      case 'remainingDays':
        va = computeRemainingTrackingDays(a, referenceDate);
        vb = computeRemainingTrackingDays(b, referenceDate);
        break;
      case 'daysSinceGraduation':
        va = computeDaysSinceGraduation(a, referenceDate);
        vb = computeDaysSinceGraduation(b, referenceDate);
        break;
    }

    if (va == null && vb == null) return a.code.localeCompare(b.code);
    if (va == null) return 1;
    if (vb == null) return -1;

    if (typeof va === 'string' && typeof vb === 'string') {
      return va.localeCompare(vb, 'ja') * mult;
    }
    return ((va as number) - (vb as number)) * mult;
  });
}

export function getDefaultSortDirection(field: SortField): SortDirection {
  if (
    field === 'code' ||
    field === 'name' ||
    field === 'pbr' ||
    field === 'daysStayed' ||
    field === 'daysSinceGraduation'
  ) {
    return 'asc';
  }
  return 'desc';
}

export const TOP_HIGHLIGHT_COUNT = 12;

/**
 * 12-step gradient from vivid lime green (rank 0) fading smoothly into normal table text (#c7d9cf).
 */
export const LIME_GRADIENT_COLORS: readonly string[] = [
  '#a3e635', // rank 1 (lime-400)
  '#a8e543',
  '#ade451',
  '#b2e260',
  '#b6e16f',
  '#bae07e',
  '#bedf8c',
  '#c1de9b',
  '#c4ddaa',
  '#c5dcb8',
  '#c6dbc5',
  '#c7dac8', // rank 12 (nearly normal text #c7d9cf)
];

/**
 * Computes a map of stock code -> 0-based rank (0..limit-1) for the top N strongest values.
 * Ties receive the same rank or deterministic order, and null/NaN values are excluded.
 */
export function computeTopMetricRanks(
  stocks: StockRecord[],
  getter: (stock: StockRecord) => number | null | undefined,
  direction: 'desc' | 'asc' = 'desc',
  limit: number = TOP_HIGHLIGHT_COUNT,
  minPositiveOnly: boolean = false,
): Record<string, number> {
  const candidates: { code: string; value: number }[] = [];
  for (const s of stocks) {
    const v = getter(s);
    if (v == null || Number.isNaN(v)) continue;
    if (minPositiveOnly && v <= 0) continue;
    candidates.push({ code: s.code, value: v });
  }

  candidates.sort((a, b) =>
    direction === 'desc' ? b.value - a.value : a.value - b.value,
  );

  const rankMap: Record<string, number> = {};
  const maxIdx = Math.min(limit, candidates.length);
  for (let i = 0; i < maxIdx; i++) {
    rankMap[candidates[i].code] = i;
  }
  return rankMap;
}

export function getLimeRankColor(rank: number | undefined): string | undefined {
  if (rank == null || rank < 0 || rank >= LIME_GRADIENT_COLORS.length) {
    return undefined;
  }
  return LIME_GRADIENT_COLORS[rank];
}

export interface StockMetricRanks {
  postGradReturn: Record<string, number>;
  marketCap: Record<string, number>;
  dividendYield: Record<string, number>;
  pbr: Record<string, number>;
  roe: Record<string, number>;
  equityRatio: Record<string, number>;
  payoutRatio: Record<string, number>;
  forecastDoe: Record<string, number>;
  epsCagr3y: Record<string, number>;
  oiCagr3y: Record<string, number>;
}

export const LIME_RANK_CLASSES = [
  'text-[#a3e635] font-semibold',
  'text-[#a8e543] font-semibold',
  'text-[#ade451] font-semibold',
  'text-[#b2e260] font-medium',
  'text-[#b6e16f] font-medium',
  'text-[#bae07e] font-medium',
  'text-[#bedf8c] font-medium',
  'text-[#c1de9b] font-medium',
  'text-[#c4ddaa]',
  'text-[#c5dcb8]',
  'text-[#c6dbc5]',
  'text-[#c7dac8]',
] as const;

export function getMetricRankClass(
  rank: number | undefined,
  fallback: string,
): string {
  if (rank == null || rank < 0 || rank >= LIME_RANK_CLASSES.length) {
    return fallback;
  }
  return LIME_RANK_CLASSES[rank];
}

export function computeStockMetricRanks(stocks: StockRecord[]): StockMetricRanks {
  return {
    postGradReturn: computeTopMetricRanks(
      stocks,
      computePostGraduationReturn,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    marketCap: computeTopMetricRanks(
      stocks,
      getEffectiveMarketCap,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    dividendYield: computeTopMetricRanks(
      stocks,
      getEffectiveDividendYield,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    pbr: computeTopMetricRanks(
      stocks,
      getEffectivePbr,
      'asc',
      TOP_HIGHLIGHT_COUNT,
      true,
    ),
    roe: computeTopMetricRanks(
      stocks,
      getEffectiveRoe,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    equityRatio: computeTopMetricRanks(
      stocks,
      (s) => s.edinet.equityRatio,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    payoutRatio: computeTopMetricRanks(
      stocks,
      (s) => s.edinet.payoutRatio,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    forecastDoe: computeTopMetricRanks(
      stocks,
      (s) => s.edinet.forecastDoe,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    epsCagr3y: computeTopMetricRanks(
      stocks,
      (s) => s.edinet.epsCagr3y,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
    oiCagr3y: computeTopMetricRanks(
      stocks,
      (s) => s.edinet.oiCagr3y,
      'desc',
      TOP_HIGHLIGHT_COUNT,
    ),
  };
}

export type NavigationDirection = 'prev' | 'next';

/**
 * Returns the previous or next stock code in the currently displayed list.
 * Stops cleanly at list boundaries (no unexpected wrap-around).
 */
export function getAdjacentStockCode(
  codes: readonly string[],
  currentCode: string | null | undefined,
  direction: NavigationDirection,
): string | null {
  if (!currentCode || codes.length < 2) return null;
  const idx = codes.indexOf(currentCode);
  if (idx === -1) return null;
  const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= codes.length) return null;
  return codes[nextIdx];
}

/**
 * Early gesture cancellation check during touchmove.
 * Once the finger moves beyond ~10px, any vertical or slightly diagonal motion
 * locks the gesture as vertical scroll so it can never flip into a horizontal swipe.
 */
export function shouldCancelSwipeGesture(
  dx: number,
  dy: number,
  lockDistancePx = 10,
  cancelVerticalRatio = 0.55,
): boolean {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (Math.hypot(absX, absY) < lockDistancePx) return false;
  return absY > absX * cancelVerticalRatio;
}

export interface HorizontalSwipeInput {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elapsedMs: number;
  minDistancePx?: number;
  maxDurationMs?: number;
  maxVerticalRatio?: number;
}

/**
 * Classifies a completed touch gesture as a horizontal swipe ('next' = swipe left,
 * 'prev' = swipe right), strictly rejecting vertical and slightly diagonal scrolls.
 */
export function detectHorizontalSwipeDirection({
  startX,
  startY,
  endX,
  endY,
  elapsedMs,
  minDistancePx = 56,
  maxDurationMs = 700,
  maxVerticalRatio = 0.5,
}: HorizontalSwipeInput): NavigationDirection | null {
  if (elapsedMs < 0 || elapsedMs > maxDurationMs) return null;
  const dx = endX - startX;
  const dy = endY - startY;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < minDistancePx) return null;
  if (absY > absX * maxVerticalRatio) return null;
  return dx < 0 ? 'next' : 'prev';
}
