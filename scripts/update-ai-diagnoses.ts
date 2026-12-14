import 'dotenv/config';
import path from 'node:path';
import {
  generateStockDiagnosis,
  getAllCachedDiagnoses,
} from '../server/geminiService';
import {
  AI_FREE_TIER_INTERVAL_MS,
  AI_HYDROGEN_DAILY_LIMIT,
  AI_HYDROGEN_INTERVAL_MS,
  isJstSaturday,
  selectCodesForAiDiagnosis,
  stockToDiagnosisInput,
} from '../src/utils/aiDiagnosis';
import { DATA_FILE_PATH, readAlumniDatabase } from './update-data';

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
  const now = new Date();
  const isSaturday =
    modeArg === 'saturday' ? true : modeArg === 'weekday' ? false : isJstSaturday(now);

  if (codesArg) {
    targetCodes = codesArg
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter((c) => Boolean(db.stocks[c]));
  } else {
    targetCodes = selectCodesForAiDiagnosis({
      stocks: db.stocks,
      newEntrantCodes,
      existingDiagnoses,
      isSaturday,
      nowMs: now.getTime(),
      maxAgeDays: 6,
    });

    if (includeMissing && !isSaturday) {
      const set = new Set(targetCodes);
      for (const code of Object.keys(db.stocks)) {
        if (!existingDiagnoses[code]) {
          set.add(code);
        }
      }
      targetCodes = Array.from(set);
    }
  }

  console.log(
    `[AI Schedule] mode=${isSaturday ? 'saturday(>=6d refresh)' : 'weekday(new entrants)'}, targets=${targetCodes.length}, tier1=gemini-4-hydrogen(${(AI_HYDROGEN_INTERVAL_MS / 1000).toFixed(0)}s/${AI_HYDROGEN_DAILY_LIMIT}RPD) -> tier2=3.5-flash-lite(${(AI_FREE_TIER_INTERVAL_MS / 1000).toFixed(1)}s) -> tier3=3.1-flash-lite`,
  );

  if (targetCodes.length === 0) {
    console.log('No stocks require AI diagnosis updates right now.');
    return;
  }

  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < targetCodes.length; i++) {
    const code = targetCodes[i];
    const stock = db.stocks[code];
    if (!stock) continue;
    try {
      const diag = await generateStockDiagnosis(stockToDiagnosisInput(stock), {
        force: true,
      });
      successCount += 1;
      console.log(`  [${i + 1}/${targetCodes.length}] ${code} ${stock.name} -> ${diag.modelUsed}`);
    } catch (err) {
      failCount += 1;
      console.warn(
        `  [WARN] [${i + 1}/${targetCodes.length}] ${code} ${stock.name} failed:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  console.log(`AI diagnosis batch finished. Success: ${successCount}, Failed: ${failCount}`);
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
