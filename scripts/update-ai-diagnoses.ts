import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateStockDiagnosis,
  getAllCachedDiagnoses,
} from '../server/geminiService';
import {
  AI_FREE_TIER_INTERVAL_MS,
  AI_HELIUM_DAILY_LIMIT,
  AI_HELIUM_INTERVAL_MS,
  AI_HYDROGEN_DAILY_LIMIT,
  AI_HYDROGEN_INTERVAL_MS,
  isJstSaturday,
  selectCodesForAiDiagnosis,
  stockToDiagnosisInput,
} from '../src/utils/aiDiagnosis';
import { getJstDateString } from '../src/utils/screenerLogic';
import { DATA_FILE_PATH, readAlumniDatabase } from './update-data';
import {
  fetchLatestTanshinLinksWithStatus,
  type TanshinLookupResult,
} from './yahooFinancialsScraper';

async function main() {
  const args = process.argv.slice(2);
  const modeArg = args.find((a) => a.startsWith('--mode='))?.split('=')[1];
  const codesArg = args.find((a) => a.startsWith('--codes='))?.split('=')[1];
  const includeMissing = args.includes('--include-missing');

  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.log('GEMINI_API_KEY is not configured; skipping scheduled AI diagnosis generation.');
    return;
  }

  const db = readAlumniDatabase(DATA_FILE_PATH);
  const existingDiagnoses = getAllCachedDiagnoses();
  const latestSnap = db.dailyHistory[0];
  const newEntrantCodes = latestSnap
    ? [...(latestSnap.newEntrants ?? []), ...(latestSnap.reEntrants ?? [])]
    : [];

  let targetCodes: string[];
  let lookupResults: Record<string, TanshinLookupResult> = {};
  const now = new Date();
  const isSaturday =
    modeArg === 'saturday' ? true : modeArg === 'weekday' ? false : isJstSaturday(now);

  if (codesArg) {
    targetCodes = codesArg
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter((c) => Boolean(db.stocks[c]));
    console.log(`[Tanshin Check] Fetching latest PDF links (TDnet API -> Yahoo CDN) for ${targetCodes.length} specified codes...`);
    lookupResults = await fetchLatestTanshinLinksWithStatus(targetCodes, {
      concurrency: 2,
      delayMs: 200,
    });
  } else {
    const allCodes = Object.keys(db.stocks);
    console.log(`[Tanshin Check] Scanning TDnet API -> Yahoo CDN for ${allCodes.length} stocks...`);
    lookupResults = await fetchLatestTanshinLinksWithStatus(allCodes, {
      concurrency: 2,
      delayMs: 200,
    });

    const latestPdfUrlsByCode: Record<string, string | null> = {};
    for (const [code, entry] of Object.entries(lookupResults)) {
      if (entry.status === 'ok') {
        latestPdfUrlsByCode[code] = entry.link.pdfUrl;
      } else if (entry.status === 'none') {
        latestPdfUrlsByCode[code] = null;
      }
    }

    targetCodes = selectCodesForAiDiagnosis({
      stocks: db.stocks,
      newEntrantCodes,
      existingDiagnoses,
      isSaturday,
      latestPdfUrlsByCode,
      nowMs: now.getTime(),
      maxAgeDays: 6,
    });

    if (includeMissing && !isSaturday) {
      const set = new Set(targetCodes);
      for (const code of allCodes) {
        if (!existingDiagnoses[code]) {
          set.add(code);
        }
      }
      targetCodes = Array.from(set);
    }
  }

  let pdfCount = 0;
  let noneCount = 0;
  let errorCount = 0;
  for (const entry of Object.values(lookupResults)) {
    if (entry.status === 'ok') pdfCount += 1;
    else if (entry.status === 'none') noneCount += 1;
    else errorCount += 1;
  }
  console.log(
    `[Tanshin Check] Summary: pdf=${pdfCount}, no-pdf=${noneCount}, failed=${errorCount}`,
  );

  // Never overwrite stocks with no-pdf when Yahoo Financials returned a transient error (e.g., 500 throttle)
  const skippedErrorCodes: string[] = [];
  targetCodes = targetCodes.filter((code) => {
    if (lookupResults[code]?.status === 'error') {
      skippedErrorCodes.push(code);
      return false;
    }
    return true;
  });
  if (skippedErrorCodes.length > 0) {
    console.warn(
      `[Tanshin Check] Skipping ${skippedErrorCodes.length} stocks due to transient fetch errors (will retry next run): ${skippedErrorCodes.slice(0, 15).join(',')}${skippedErrorCodes.length > 15 ? '...' : ''}`,
    );
  }

  console.log(
    `[AI Schedule] mode=${isSaturday ? 'saturday(>=6d refresh + new PDF)' : 'weekday(new entrants + new PDF)'}, targets=${targetCodes.length}, tier1=gemini-helium(${(AI_HELIUM_INTERVAL_MS / 1000).toFixed(0)}s/${AI_HELIUM_DAILY_LIMIT}RPD) -> tier2=gemini-4-hydrogen(${(AI_HYDROGEN_INTERVAL_MS / 1000).toFixed(0)}s/${AI_HYDROGEN_DAILY_LIMIT}RPD) -> tier3=3.5-flash-lite(${(AI_FREE_TIER_INTERVAL_MS / 1000).toFixed(1)}s,medium) -> tier4=3.1-flash-lite(medium)`,
  );

  if (targetCodes.length === 0) {
    console.log('No stocks require AI diagnosis / earnings summary updates right now.');
    return;
  }

  let successCount = 0;
  let failCount = 0;
  const newlyUpdatedEarningsCodes: string[] = [];

  for (let i = 0; i < targetCodes.length; i++) {
    const code = targetCodes[i];
    const stock = db.stocks[code];
    if (!stock) continue;
    const lookup = lookupResults[code];
    const prefetchedLink = lookup ? lookup.link : undefined;
    const prevDiag = existingDiagnoses[code];
    try {
      const diag = await generateStockDiagnosis(stockToDiagnosisInput(stock), {
        force: true,
        prefetchedLink,
      });
      successCount += 1;
      const isNewEarningsSummary =
        Boolean(diag.earnings_summary) &&
        (!prevDiag ||
          !prevDiag.earnings_summary ||
          prevDiag.earnings_pdf_url !== diag.earnings_pdf_url);
      if (isNewEarningsSummary) {
        newlyUpdatedEarningsCodes.push(code);
      }
      const pdfTag = diag.earnings_date ? `pdf:${diag.earnings_date}` : 'no-pdf';
      console.log(`  [${i + 1}/${targetCodes.length}] ${code} ${stock.name} -> ${diag.modelUsed} (${pdfTag})`);
    } catch (err) {
      failCount += 1;
      console.warn(
        `  [WARN] [${i + 1}/${targetCodes.length}] ${code} ${stock.name} failed:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  if (newlyUpdatedEarningsCodes.length > 0 && db.dailyHistory.length > 0) {
    const targetDate = db.lastTradingDate || getJstDateString(now);
    const snapIdx = db.dailyHistory.findIndex((h) => h.date === targetDate);
    const targetIdx = snapIdx >= 0 ? snapIdx : 0;
    const targetSnap = db.dailyHistory[targetIdx];
    const mergedCodes = Array.from(
      new Set([...(targetSnap.earningsUpdated ?? []), ...newlyUpdatedEarningsCodes]),
    );
    db.dailyHistory[targetIdx] = {
      ...targetSnap,
      earningsUpdated: mergedCodes,
    };
    fs.writeFileSync(DATA_FILE_PATH, JSON.stringify(db), 'utf8');
    console.log(
      `Recorded ${newlyUpdatedEarningsCodes.length} newly updated earnings summaries in ${targetSnap.date}.`,
    );
  }

  console.log(`AI diagnosis batch finished. Success: ${successCount}, Failed: ${failCount}, Skipped(fetch error): ${skippedErrorCodes.length}`);
}

const isEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('update-ai-diagnoses.ts');

if (isEntry) {
  main().catch((err) => {
    console.error('AI schedule batch error:', err);
    process.exit(1);
  });
}
