import fs from 'node:fs';
import path from 'node:path';
import type { AlumniDatabase } from '../src/types/stock';
import {
  cleanCompanyName,
  detectThresholdDeviation,
  EDINET_SCREENER_URL,
  getJstDateString,
  reconcileDailySnapshot,
} from '../src/utils/screenerLogic';
import {
  fetchEdinetInputsForTargets,
  fetchEdinetScreener,
  SEEDED_ALUMNI_TARGETS,
} from './edinetScraper';
import { enrichWithYahooFinance } from './yahooEnricher';

export const DATA_FILE_PATH = path.resolve(
  process.cwd(),
  'public/data/alumni-data.json',
);

export function readAlumniDatabase(filePath: string = DATA_FILE_PATH): AlumniDatabase {
  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(raw) as AlumniDatabase;
    } catch (err) {
      console.warn('Failed to parse existing alumni-data.json, starting fresh:', err);
    }
  }
  return {
    version: 1,
    sourceUrl: EDINET_SCREENER_URL,
    lastUpdatedAt: '',
    lastTradingDate: '',
    stocks: {},
    dailyHistory: [],
  };
}

export async function runDailyUpdate(options: {
  filePath?: string;
  includeChartsAndRoe?: boolean;
  extraAlumniCodes?: string[];
} = {}): Promise<AlumniDatabase> {
  const filePath = options.filePath ?? DATA_FILE_PATH;
  const includeChartsAndRoe = options.includeChartsAndRoe ?? true;
  const extraAlumniCodes = (options.extraAlumniCodes ?? [])
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[0-9A-Za-z]{4,5}$/.test(c));
  const prevDb = readAlumniDatabase(filePath);
  const todayDate = getJstDateString();

  console.log(`[1/3] Fetching EDINET DB screener (${todayDate} JST)...`);
  const todayInputs = await fetchEdinetScreener();
  console.log(`      Found ${todayInputs.length} stocks matching EDINET DB criteria.`);

  const todayCodeSet = new Set(todayInputs.map((s) => s.code));
  const seededMap = new Map(SEEDED_ALUMNI_TARGETS.map((t) => [t.code, t]));
  for (const code of extraAlumniCodes) {
    if (!seededMap.has(code)) {
      seededMap.set(code, {
        code,
        ecode: '',
        rawName: code,
        market: '東証',
        industry: '-',
      });
    }
  }
  const missingSeedTargets = Array.from(seededMap.values()).filter(
    (t) => !todayCodeSet.has(t.code) && !prevDb.stocks[t.code],
  );

  if (missingSeedTargets.length > 0) {
    console.log(
      `      Fetching baseline EDINET info for ${missingSeedTargets.length} seeded alumni...`,
    );
    const seedInputs = await fetchEdinetInputsForTargets(missingSeedTargets);
    for (const target of missingSeedTargets) {
      const input = seedInputs[target.code];
      if (!input) continue;
      const deviations = detectThresholdDeviation({
        edinet: input.edinet,
        yahoo: {
          price: null,
          changePercent: null,
          marketCapMillions: null,
          dividendYield: null,
          pbr: null,
          roe: null,
          updatedAt: null,
          chart6m: [],
        },
      });
      prevDb.stocks[target.code] = {
        code: input.code,
        ecode: input.ecode,
        name: cleanCompanyName(input.rawName),
        rawName: input.rawName,
        market: input.market,
        industry: input.industry,
        status: 'alumni',
        firstSeenDate: todayDate,
        lastSeenDate: todayDate,
        currentStreakStartDate: todayDate,
        daysStayed: 1,
        recordedDaysCount: 1,
        reEntryCount: 0,
        entryPrice: null,
        graduatedDate: todayDate,
        graduationPrice: null,
        graduationReason:
          deviations.length > 0 ? deviations.join(' / ') : 'スクリーニング条件外',
        daysStayedAtGraduation: 1,
        revenueHistory: input.revenueHistory,
        edinet: input.edinet,
        yahoo: {
          price: null,
          changePercent: null,
          marketCapMillions: null,
          dividendYield: null,
          pbr: null,
          roe: null,
          updatedAt: null,
          chart6m: [],
        },
      };
    }
  }

  // Collect all active codes + any existing alumni codes still under 1-year tracking
  const allCodesSet = new Set<string>(todayInputs.map((s) => s.code));
  for (const existing of Object.values(prevDb.stocks)) {
    allCodesSet.add(existing.code);
  }
  const allCodes = Array.from(allCodesSet);

  console.log(`[2/3] Updating ${allCodes.length} stocks via yahoo-finance2...`);
  const yahooByCode = await enrichWithYahooFinance(allCodes, {
    includeChartsAndRoe,
    concurrency: 8,
  });

  // Preserve previously cached chart/ROE if a transient single-ticker request failed
  // Also populate graduationPrice / graduationReason for newly seeded alumni
  for (const code of allCodes) {
    const prevStock = prevDb.stocks[code];
    const nextYahoo = yahooByCode[code];
    if (prevStock && nextYahoo) {
      if (nextYahoo.roe == null && prevStock.yahoo?.roe != null) {
        nextYahoo.roe = prevStock.yahoo.roe;
      }
      if (nextYahoo.chart6m.length === 0 && prevStock.yahoo?.chart6m?.length > 0) {
        nextYahoo.chart6m = prevStock.yahoo.chart6m;
      }
      if (prevStock.status === 'alumni' && prevStock.graduationPrice == null && nextYahoo.price != null) {
        prevStock.graduationPrice = nextYahoo.price;
        prevStock.entryPrice = prevStock.entryPrice ?? nextYahoo.price;
        const deviations = detectThresholdDeviation({
          edinet: prevStock.edinet,
          yahoo: nextYahoo,
        });
        if (deviations.length > 0) {
          prevStock.graduationReason = deviations.join(' / ');
        }
      }
    }
  }

  console.log('[3/3] Reconciling daily snapshot & 1-year alumni ledger...');
  const nextDb = reconcileDailySnapshot(
    prevDb,
    todayInputs,
    todayDate,
    yahooByCode,
    new Date().toISOString(),
  );

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(nextDb), 'utf8');
  const latestSnap = nextDb.dailyHistory[0];
  console.log(
    `Done! Active: ${latestSnap?.activeCount ?? 0}, Alumni: ${latestSnap?.alumniCount ?? 0}, New: ${latestSnap?.newEntrants.length ?? 0}, Graduated: ${latestSnap?.graduated.length ?? 0}`,
  );
  return nextDb;
}

const isCliEntry =
  process.argv[1] && path.resolve(process.argv[1]).endsWith('update-data.ts');

if (isCliEntry) {
  const addAlumniArg = process.argv
    .slice(2)
    .find((a) => a.startsWith('--add-alumni='))
    ?.split('=')[1];
  const extraAlumniCodes = addAlumniArg
    ? addAlumniArg
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    : [];
  runDailyUpdate({ extraAlumniCodes }).catch((err) => {
    console.error('Update failed:', err);
    process.exit(1);
  });
}
