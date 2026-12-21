import * as cheerio from 'cheerio';
import type { ScreenerInput } from '../src/types/stock';
import { EDINET_SCREENER_URL, parseRevenueHistory } from '../src/utils/screenerLogic';

export interface SeededAlumniTarget {
  code: string;
  ecode: string;
  rawName: string;
  market: string;
  industry: string;
}

export const SEEDED_ALUMNI_TARGETS: readonly SeededAlumniTarget[] = [
  { code: '9101', ecode: 'E04235', rawName: '日本郵船株式会社', market: 'プライム', industry: '海運業' },
  { code: '5991', ecode: 'E01367', rawName: '日本発條株式会社', market: 'プライム', industry: '金属製品' },
  { code: '1969', ecode: 'E00149', rawName: '高砂熱学工業株式会社', market: 'プライム', industry: '建設業' },
  { code: '3132', ecode: 'E31167', rawName: 'マクニカホールディングス株式会社', market: 'プライム', industry: '卸売業' },
  { code: '8154', ecode: 'E02676', rawName: '加賀電子株式会社', market: 'プライム', industry: '卸売業' },
  { code: '6651', ecode: 'E01759', rawName: '日東工業株式会社', market: 'プライム', industry: '電気機器' },
  { code: '5331', ecode: 'E01139', rawName: 'ノリタケ株式会社', market: 'プライム', industry: 'ガラス・土石製品' },
  { code: '641A', ecode: 'E41829', rawName: 'ＮＯＫ　Ｇｒｏｕｐ株式会社', market: 'プライム', industry: '輸送用機器' },
  { code: '6407', ecode: 'E01909', rawName: 'ＣＫＤ株式会社', market: 'プライム', industry: '機械' },
];

const UNFILTERED_OR_METRIC_SCREENER_BASE =
  'https://edinetdb.jp/screener?metric%5B%5D=market-cap&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=dividend-yield&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=payout-ratio&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=forecast-doe&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=pbr&operator%5B%5D=lte&value%5B%5D=&period%5B%5D=&metric%5B%5D=roe&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=equity-ratio&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=eps-cagr-3y&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&metric%5B%5D=oi-cagr-3y&operator%5B%5D=gte&value%5B%5D=&period%5B%5D=&combine=or&sort=market-cap&per_page=500';

const EDINET_BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
};

function parseNum(raw: string): number | null {
  const cleaned = raw.replace(/[,%\s\u3000]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '—' || cleaned === 'N/A') {
    return null;
  }
  const num = Number.parseFloat(cleaned);
  return Number.isNaN(num) ? null : num;
}

/**
 * Parses EDINET DB's `combine=or` combined metric cell into individual numeric metrics.
 * Missing metrics appear as "FYNone -" and are normalized to null.
 */
export function parseEdinetOrMetricCell(text: string): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].endsWith(':') && lines[i + 1]) {
      const label = lines[i].slice(0, -1).trim();
      const rawValue = lines[i + 1].replace(/^FY\S+\s*/, '').trim();
      out[label] = parseNum(rawValue);
    }
  }
  return out;
}

export async function fetchEdinetScreener(
  url: string = EDINET_SCREENER_URL,
): Promise<ScreenerInput[]> {
  const res = await fetch(url, { headers: EDINET_BROWSER_HEADERS });

  if (!res.ok) {
    throw new Error(`EDINET DB fetch failed: ${res.status} ${res.statusText}`);
  }

  const html = await res.text();
  const $ = cheerio.load(html);
  const rows: ScreenerInput[] = [];

  $('table tbody tr').each((_, tr) => {
    const $tr = $(tr);
    const tds = $tr.find('td');
    if (tds.length < 14) return;

    const ecode =
      $tr.attr('data-ecode')?.trim() ||
      tds.eq(1).find('a').attr('href')?.split('/').pop()?.trim() ||
      '';
    const code = tds.eq(1).text().trim();
    if (!code || !/^[0-9A-Za-z]{4,5}$/.test(code)) return;

    const $nameCell = tds.eq(2);
    const rawName = $nameCell.find('a').first().text().trim();
    const market =
      $nameCell.find('span:not(.wl-star)').first().text().trim() || '東証';
    const industry = tds.eq(3).text().trim();

    const revLabel =
      tds.eq(4).find('svg').attr('aria-label') ||
      tds.eq(4).find('svg title').text() ||
      '';
    const revenueHistory = parseRevenueHistory(revLabel);

    rows.push({
      code,
      ecode,
      rawName,
      market,
      industry,
      revenueHistory,
      edinet: {
        marketCapMillions: parseNum(tds.eq(5).text()),
        dividendYield: parseNum(tds.eq(6).text()),
        payoutRatio: parseNum(tds.eq(7).text()),
        forecastDoe: parseNum(tds.eq(8).text()),
        pbr: parseNum(tds.eq(9).text()),
        roe: parseNum(tds.eq(10).text()),
        equityRatio: parseNum(tds.eq(11).text()),
        epsCagr3y: parseNum(tds.eq(12).text()),
        oiCagr3y: parseNum(tds.eq(13).text()),
      },
    });
  });

  return rows;
}

/**
 * Fetches baseline EDINET DB rows for specific tickers outside the filtered screener.
 * Uses `combine=or` so companies missing 1-2 sub-metrics (e.g. forecast-doe on 9364 or
 * dividend-yield on 5331) are still returned with every available metric intact.
 */
export async function fetchEdinetInputsForTargets(
  targets: readonly SeededAlumniTarget[],
): Promise<Record<string, ScreenerInput>> {
  const remaining = new Map<string, SeededAlumniTarget>();
  for (const t of targets) {
    remaining.set(t.code, t);
  }
  const resolved: Record<string, ScreenerInput> = {};

  for (let page = 1; page <= 8 && remaining.size > 0; page++) {
    try {
      const res = await fetch(`${UNFILTERED_OR_METRIC_SCREENER_BASE}&page=${page}`, {
        headers: EDINET_BROWSER_HEADERS,
      });
      if (!res.ok) continue;
      const html = await res.text();
      const $ = cheerio.load(html);
      let rowCount = 0;

      $('table tbody tr').each((_, tr) => {
        const $tr = $(tr);
        const tds = $tr.find('td');
        if (tds.length < 7) return;
        rowCount += 1;

        const code = tds.eq(1).text().trim();
        const target = remaining.get(code);
        if (!target) return;

        const $nameCell = tds.eq(2);
        const ecode =
          $tr.attr('data-ecode')?.trim() ||
          tds.eq(1).find('a').attr('href')?.split('/').pop()?.trim() ||
          target.ecode;
        const rawName = $nameCell.find('a').first().text().trim() || target.rawName;
        const market =
          $nameCell.find('span:not(.wl-star)').first().text().trim() || target.market;
        const industry = tds.eq(3).text().trim() || target.industry;
        const revLabel =
          tds.eq(4).find('svg').attr('aria-label') ||
          tds.eq(4).find('svg title').text() ||
          '';
        const metrics = parseEdinetOrMetricCell(tds.eq(6).text());

        resolved[code] = {
          code,
          ecode,
          rawName,
          market,
          industry,
          revenueHistory: parseRevenueHistory(revLabel),
          edinet: {
            marketCapMillions: parseNum(tds.eq(5).text()) ?? metrics['時価総額'] ?? null,
            dividendYield: metrics['配当利回り'] ?? null,
            payoutRatio: metrics['配当性向'] ?? null,
            forecastDoe: metrics['自己資本配当率（予想）'] ?? null,
            pbr: metrics['PBR'] ?? null,
            roe: metrics['ROE'] ?? null,
            equityRatio: metrics['自己資本比率'] ?? null,
            epsCagr3y: metrics['EPS CAGR(3年)'] ?? null,
            oiCagr3y: metrics['営業利益CAGR(3年)'] ?? null,
          },
        };
        remaining.delete(code);
      });

      if (rowCount < 400) break;
    } catch (err) {
      console.warn(`EDINET combine=or fetch warning (page ${page}):`, err);
      break;
    }
  }

  for (const [code, target] of remaining.entries()) {
    resolved[code] = {
      code,
      ecode: target.ecode,
      rawName: target.rawName,
      market: target.market,
      industry: target.industry,
      revenueHistory: [],
      edinet: {
        marketCapMillions: null,
        dividendYield: null,
        payoutRatio: null,
        forecastDoe: null,
        pbr: null,
        roe: null,
        equityRatio: null,
        epsCagr3y: null,
        oiCagr3y: null,
      },
    };
  }

  return resolved;
}
