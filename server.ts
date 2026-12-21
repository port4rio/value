import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FILE_PATH, readAlumniDatabase, runDailyUpdate } from './scripts/update-data';
import { fetchSingleChartAndRoe } from './scripts/yahooEnricher';
import {
  generateStockDiagnosis,
  getAllCachedDiagnoses,
  getCachedStockDiagnosis,
} from './server/geminiService';
import { stockToDiagnosisInput, type StockDiagnosisInput } from './src/utils/aiDiagnosis';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json());

  let syncInProgress = false;

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'live-server', syncInProgress });
  });

  app.get('/api/data', (_req, res) => {
    const db = readAlumniDatabase(DATA_FILE_PATH);
    res.json(db);
  });

  app.get('/api/diagnoses', (_req, res) => {
    res.json(getAllCachedDiagnoses());
  });

  app.post('/api/sync', async (_req, res) => {
    if (syncInProgress) {
      res.status(409).json({ error: '同期処理が進行中です。完了までお待ちください。' });
      return;
    }
    syncInProgress = true;
    try {
      const updated = await runDailyUpdate({
        filePath: DATA_FILE_PATH,
        includeChartsAndRoe: true,
      });
      res.json(updated);
    } catch (err) {
      console.error('Sync failed:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'データ取得に失敗しました',
      });
    } finally {
      syncInProgress = false;
    }
  });

  app.get('/api/stock/:code/chart', async (req, res) => {
    const code = req.params.code.replace(/[^0-9A-Za-z]/g, '');
    if (!code) {
      res.status(400).json({ error: 'Invalid code' });
      return;
    }
    try {
      const data = await fetchSingleChartAndRoe(code);
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'チャート取得に失敗しました',
      });
    }
  });

  app.get('/api/stock/:code/diagnose', (req, res) => {
    const code = req.params.code.replace(/[^0-9A-Za-z]/g, '');
    if (!code) {
      res.status(400).json({ error: 'Invalid code' });
      return;
    }
    const cached = getCachedStockDiagnosis(code);
    if (!cached) {
      res.status(404).json({ cached: false });
      return;
    }
    res.json(cached);
  });

  app.post('/api/stock/:code/diagnose', async (req, res) => {
    const code = req.params.code.replace(/[^0-9A-Za-z]/g, '');
    if (!code) {
      res.status(400).json({ error: 'Invalid code' });
      return;
    }
    const force = Boolean(req.body?.force);
    const db = readAlumniDatabase(DATA_FILE_PATH);
    const stock = db.stocks[code];
    const bodyMetrics = req.body?.metrics as Partial<StockDiagnosisInput> | undefined;

    if (!stock && !bodyMetrics?.name) {
      res.status(404).json({ error: '対象銘柄データが見つかりません。' });
      return;
    }

    const input: StockDiagnosisInput = stock
      ? stockToDiagnosisInput(stock)
      : {
          code,
          name: String(bodyMetrics?.name ?? code),
          price: bodyMetrics?.price ?? null,
          dividendYield: bodyMetrics?.dividendYield ?? null,
          payoutRatio: bodyMetrics?.payoutRatio ?? null,
          forecastDoe: bodyMetrics?.forecastDoe ?? null,
          pbr: bodyMetrics?.pbr ?? null,
          roe: bodyMetrics?.roe ?? null,
          equityRatio: bodyMetrics?.equityRatio ?? null,
          epsCagr3y: bodyMetrics?.epsCagr3y ?? null,
          oiCagr3y: bodyMetrics?.oiCagr3y ?? null,
        };

    try {
      const diagnosis = await generateStockDiagnosis(input, { force });
      res.json(diagnosis);
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'statusCode' in err && typeof err.statusCode === 'number'
          ? err.statusCode
          : 500;
      console.error(`AI diagnosis failed for ${code}:`, err);
      res.status(status).json({
        error: err instanceof Error ? err.message : 'AI診断の生成に失敗しました',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
