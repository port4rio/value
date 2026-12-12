import YahooFinance from 'yahoo-finance2';
import type { ChartPoint, YahooMetrics } from '../src/types/stock';

const yf = new YahooFinance({
  suppressNotices: ['yahooSurvey', 'ripHistorical'],
});

function toTseSymbol(code: string): string {
  return code.endsWith('.T') ? code : `${code}.T`;
}

function fromTseSymbol(symbol: string): string {
  return symbol.replace(/\.T$/i, '');
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;

  async function next() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () =>
    next(),
  );
  await Promise.all(workers);
  return results;
}

export async function fetchSingleChartAndRoe(
  code: string,
): Promise<{ roe: number | null; chart6m: ChartPoint[] }> {
  const symbol = toTseSymbol(code);
  const end = new Date();
  const start = new Date();
  start.setMonth(start.getMonth() - 6);

  const [summaryRes, chartRes] = await Promise.allSettled([
    yf.quoteSummary(symbol, { modules: ['financialData'] }),
    yf.chart(symbol, { period1: start, period2: end, interval: '1d' }),
  ]);

  let roe: number | null = null;
  if (summaryRes.status === 'fulfilled') {
    const rawRoe = summaryRes.value?.financialData?.returnOnEquity;
    if (typeof rawRoe === 'number' && !Number.isNaN(rawRoe)) {
      roe = Math.round(rawRoe * 1000) / 10; // 0.1103 -> 11.0%
    }
  }

  let chart6m: ChartPoint[] = [];
  if (chartRes.status === 'fulfilled') {
    const quotes = chartRes.value?.quotes ?? [];
    chart6m = quotes
      .filter((q) => q.date != null && typeof q.close === 'number' && !Number.isNaN(q.close))
      .map((q) => ({
        t: new Date(q.date).toISOString().slice(0, 10),
        c: Math.round((q.close as number) * 10) / 10,
      }));
  }

  return { roe, chart6m };
}

export async function enrichWithYahooFinance(
  codes: string[],
  options: { includeChartsAndRoe?: boolean; concurrency?: number } = {},
): Promise<Record<string, YahooMetrics>> {
  const { includeChartsAndRoe = true, concurrency = 8 } = options;
  const uniqueCodes = Array.from(new Set(codes));
  const metricsByCode: Record<string, YahooMetrics> = {};
  const nowIso = new Date().toISOString();

  for (const code of uniqueCodes) {
    metricsByCode[code] = {
      price: null,
      changePercent: null,
      marketCapMillions: null,
      dividendYield: null,
      pbr: null,
      roe: null,
      updatedAt: nowIso,
      chart6m: [],
    };
  }

  // 1. Batch quotes in chunks of 50 symbols
  const chunkSize = 50;
  for (let i = 0; i < uniqueCodes.length; i += chunkSize) {
    const batchCodes = uniqueCodes.slice(i, i + chunkSize);
    const symbols = batchCodes.map(toTseSymbol);
    try {
      const quotes = await yf.quote(symbols);
      const quoteArray = Array.isArray(quotes) ? quotes : [quotes];
      for (const q of quoteArray) {
        if (!q?.symbol) continue;
        const code = fromTseSymbol(q.symbol);
        const existing = metricsByCode[code];
        if (!existing) continue;

        const price =
          typeof q.regularMarketPrice === 'number' ? q.regularMarketPrice : null;
        const changePercent =
          typeof q.regularMarketChangePercent === 'number'
            ? Math.round(q.regularMarketChangePercent * 100) / 100
            : null;
        const marketCapMillions =
          typeof q.marketCap === 'number'
            ? Math.round(q.marketCap / 1_000_000)
            : null;
        let dividendYield: number | null = null;
        if (typeof q.dividendYield === 'number' && !Number.isNaN(q.dividendYield)) {
          dividendYield = Math.round(q.dividendYield * 100) / 100;
        } else if (
          typeof q.trailingAnnualDividendYield === 'number' &&
          !Number.isNaN(q.trailingAnnualDividendYield)
        ) {
          dividendYield = Math.round(q.trailingAnnualDividendYield * 10000) / 100;
        }
        const pbr =
          typeof q.priceToBook === 'number' && !Number.isNaN(q.priceToBook)
            ? Math.round(q.priceToBook * 100) / 100
            : null;

        metricsByCode[code] = {
          ...existing,
          price,
          changePercent,
          marketCapMillions,
          dividendYield,
          pbr,
          updatedAt: nowIso,
        };
      }
    } catch (err) {
      console.warn(`Batch quote warning for chunk ${i}:`, err);
    }
  }

  // 2. Fetch ROE (quoteSummary) + 6-month daily chart per ticker concurrently
  if (includeChartsAndRoe && uniqueCodes.length > 0) {
    await runWithConcurrency(uniqueCodes, concurrency, async (code) => {
      try {
        const { roe, chart6m } = await fetchSingleChartAndRoe(code);
        const entry = metricsByCode[code];
        if (entry) {
          entry.roe = roe;
          entry.chart6m = chart6m;
        }
      } catch (err) {
        console.warn(`Chart/ROE warning for ${code}:`, err);
      }
    });
  }

  return metricsByCode;
}
