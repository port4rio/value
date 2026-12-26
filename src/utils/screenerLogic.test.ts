import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanCompanyName,
  computeDaysBetween,
  computeDaysSinceGraduation,
  computePostGraduationReturn,
  computeRemainingTrackingDays,
  computeStockMetricRanks,
  computeTopMetricRanks,
  detectHorizontalSwipeDirection,
  detectThresholdDeviation,
  EDINET_SCREENER_URL,
  filterAndSortStocks,
  getAdjacentStockCode,
  getDefaultSortDirection,
  getLimeRankColor,
  getMetricRankClass,
  LIME_GRADIENT_COLORS,
  parseRevenueHistory,
  reconcileDailySnapshot,
  shouldCancelSwipeGesture,
} from './screenerLogic';
import type { AlumniDatabase, ScreenerInput } from '../types/stock';

function makeInput(code: string, name: string, price = 1000, pbr = 0.9): ScreenerInput {
  return {
    code,
    ecode: `E0${code}`,
    rawName: name,
    market: 'プライム',
    industry: '電気機器',
    revenueHistory: parseRevenueHistory('FY2024: 1,000億 / FY2025: 1,200億'),
    edinet: {
      marketCapMillions: 100000,
      dividendYield: 3.5,
      payoutRatio: 35,
      forecastDoe: 3.8,
      pbr,
      roe: 10.2,
      equityRatio: 55.0,
      epsCagr3y: 12.0,
      oiCagr3y: 8.5,
    },
    yahoo: {
      price,
      changePercent: 1.25,
      marketCapMillions: 105000,
      dividendYield: 3.45,
      pbr,
      roe: 10.5,
      updatedAt: '2026-12-10T06:00:00.000Z',
      chart6m: [
        { t: '2026-06-10', c: 900 },
        { t: '2026-12-10', c: price },
      ],
    },
  };
}

function emptyDb(): AlumniDatabase {
  return {
    version: 1,
    sourceUrl: EDINET_SCREENER_URL,
    lastUpdatedAt: '',
    lastTradingDate: '',
    stocks: {},
    dailyHistory: [],
  };
}

test('cleanCompanyName strips 株式会社 and (株) cleanly', () => {
  assert.equal(cleanCompanyName('キヤノン株式会社'), 'キヤノン');
  assert.equal(cleanCompanyName('株式会社デンソー'), 'デンソー');
  assert.equal(cleanCompanyName('日本（株）テスト'), '日本テスト');
  assert.equal(cleanCompanyName('  トヨタ自動車株式会社  '), 'トヨタ自動車');
});

test('parseRevenueHistory normalizes 兆, 億, and 百万 to 億円', () => {
  const pts = parseRevenueHistory(
    'FY2021: 3.5兆 / FY2022: 850億 / FY2023: 5,200百万',
  );
  assert.equal(pts.length, 3);
  assert.equal(pts[0].valueOku, 35000);
  assert.equal(pts[1].valueOku, 850);
  assert.equal(pts[2].valueOku, 52);
});

test('reconcileDailySnapshot tracks daysStayed, graduation, 1-year expiry, and re-entry', () => {
  // Day 1: 7751 and 6902 enter
  let db = reconcileDailySnapshot(
    emptyDb(),
    [makeInput('7751', 'キヤノン株式会社', 5000), makeInput('6902', '株式会社デンソー', 2000)],
    '2026-01-01',
  );
  assert.equal(db.stocks['7751'].daysStayed, 1);
  assert.equal(db.stocks['7751'].name, 'キヤノン');
  assert.equal(db.stocks['6902'].name, 'デンソー');
  assert.equal(db.dailyHistory[0].activeCount, 2);

  // Day 10: Both still active -> daysStayed = 10
  db = reconcileDailySnapshot(
    db,
    [makeInput('7751', 'キヤノン株式会社', 5100), makeInput('6902', '株式会社デンソー', 2050)],
    '2026-01-10',
  );
  assert.equal(db.stocks['7751'].daysStayed, 10);
  assert.equal(db.stocks['7751'].recordedDaysCount, 2);

  // Day 11: 7751 drops out -> becomes alumni with graduation price updated by Yahoo
  db = reconcileDailySnapshot(
    db,
    [makeInput('6902', '株式会社デンソー', 2100)],
    '2026-01-11',
    {
      '7751': {
        price: 5500,
        changePercent: 3.0,
        marketCapMillions: 5000000,
        dividendYield: 2.8,
        pbr: 1.28,
        roe: 11.0,
        updatedAt: '2026-01-11T06:00:00Z',
        chart6m: [],
      },
    },
  );
  assert.equal(db.stocks['7751'].status, 'alumni');
  assert.equal(db.stocks['7751'].graduatedDate, '2026-01-11');
  assert.equal(db.stocks['7751'].graduationPrice, 5500);
  assert.equal(db.stocks['7751'].daysStayedAtGraduation, 10);
  assert.match(db.stocks['7751'].graduationReason ?? '', /PBR 1\.28倍/);
  assert.equal(db.dailyHistory[0].alumniCount, 1);
  assert.deepEqual(db.dailyHistory[0].graduated, ['7751']);

  // Same-day second run on 2026-01-11 preserves existing dailyHistory graduated/newEntrants/earningsUpdated
  db = {
    ...db,
    dailyHistory: db.dailyHistory.map((h, i) =>
      i === 0 ? { ...h, earningsUpdated: ['6902'] } : h,
    ),
  };
  db = reconcileDailySnapshot(
    db,
    [makeInput('6902', '株式会社デンソー', 2110)],
    '2026-01-11',
  );
  assert.deepEqual(db.dailyHistory[0].graduated, ['7751']);
  assert.deepEqual(db.dailyHistory[0].earningsUpdated, ['6902']);

  // Day 111 (100 days after graduation): still tracked, remaining = 265, price grew +10%
  db = reconcileDailySnapshot(
    db,
    [makeInput('6902', '株式会社デンソー', 2200)],
    '2026-04-21',
    {
      '7751': {
        price: 6050,
        changePercent: 1.0,
        marketCapMillions: 5200000,
        dividendYield: 2.6,
        pbr: 1.35,
        roe: 11.2,
        updatedAt: '2026-04-21T06:00:00Z',
        chart6m: [],
      },
    },
  );
  assert.equal(computeRemainingTrackingDays(db.stocks['7751'], '2026-04-21'), 265);
  assert.equal(computeDaysSinceGraduation(db.stocks['7751'], '2026-01-12'), 2);
  assert.equal(computeDaysSinceGraduation(db.stocks['7751'], '2026-04-21'), 101);
  assert.equal(Math.round(computePostGraduationReturn(db.stocks['7751']) ?? 0), 10);

  // Day 366 after graduation (2027-01-12): expired and pruned
  const expiredDb = reconcileDailySnapshot(
    db,
    [makeInput('6902', '株式会社デンソー', 2300)],
    '2027-01-12',
  );
  assert.equal(expiredDb.stocks['7751'], undefined);
  assert.equal(expiredDb.dailyHistory[0].expiredCount, 1);

  // Re-entry before expiry: 7751 re-enters screener on 2026-05-01
  const reEnteredDb = reconcileDailySnapshot(
    db,
    [makeInput('6902', '株式会社デンソー', 2250), makeInput('7751', 'キヤノン株式会社', 4800, 1.05)],
    '2026-05-01',
  );
  assert.equal(reEnteredDb.stocks['7751'].status, 'active');
  assert.equal(reEnteredDb.stocks['7751'].reEntryCount, 1);
  assert.equal(reEnteredDb.stocks['7751'].daysStayed, 1);
});

test('detectThresholdDeviation identifies live Yahoo departures', () => {
  const stock = makeInput('7751', 'キヤノン', 5000, 1.25);
  const reasons = detectThresholdDeviation({ edinet: stock.edinet, yahoo: stock.yahoo! });
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /PBR 1\.25倍/);
});

test('filterAndSortStocks filters and sorts deterministically', () => {
  const db = reconcileDailySnapshot(
    emptyDb(),
    [makeInput('7751', 'キヤノン株式会社', 5000, 1.25), makeInput('6902', '株式会社デンソー', 2000, 0.95)],
    '2026-12-10',
  );
  const all = Object.values(db.stocks);
  const deviated = filterAndSortStocks(
    all,
    'active',
    { search: '', market: '', industry: '', onlyThresholdDeviated: true },
    'pbr',
    'desc',
    '2026-12-10',
  );
  assert.equal(deviated.length, 1);
  assert.equal(deviated[0].code, '7751');
  assert.equal(computeDaysBetween('2026-12-01', '2026-12-10'), 9);

  const byAiText = filterAndSortStocks(
    all,
    'active',
    { search: '地政学リスク', market: '', industry: '', onlyThresholdDeviated: false },
    'marketCap',
    'desc',
    '2026-12-10',
    {
      '6902': {
        code: '6902',
        schemaVersion: 2,
        business_summary: '自動車部品の大手',
        earnings_date: '2026-10-29',
        earnings_title: '2027年３月期 第２四半期決算短信（PDF）',
        earnings_pdf_url: null,
        earnings_summary: {
          actual: '増収増益',
          factor: '電動化拡大',
          outlook: '品質費用に注意',
          verdict: '堅調な内容',
        },
        dividend_sustainability: '安定増配',
        undervalued_reason: 'EVシフト懸念',
        watch_points: '好材料: ソフト領域拡大 / 最大リスク: サプライチェーン地政学リスク',
        modelUsed: 'gemini-3.5-flash-lite',
        generatedAt: '2026-12-10T00:00:00.000Z',
      },
    },
  );
  assert.equal(byAiText.length, 1);
  assert.equal(byAiText[0].code, '6902');
});

test('computeTopMetricRanks ranks top 12 desc/asc and maps lime gradient colors', () => {
  const inputs = Array.from({ length: 15 }, (_, i) =>
    makeInput(String(1000 + i), `銘柄${i}`, 1000 + i * 100, 0.5 + i * 0.05),
  );
  const db = reconcileDailySnapshot(emptyDb(), inputs, '2026-12-10');
  const stocks = Object.values(db.stocks);

  const topPriceRanks = computeTopMetricRanks(stocks, (s) => s.yahoo.price, 'desc', 12);
  assert.equal(Object.keys(topPriceRanks).length, 12);
  assert.equal(topPriceRanks['1014'], 0); // highest price
  assert.equal(topPriceRanks['1003'], 11); // 12th highest
  assert.equal(topPriceRanks['1002'], undefined); // 13th not highlighted

  const lowPbrRanks = computeTopMetricRanks(stocks, (s) => s.yahoo.pbr, 'asc', 12, true);
  assert.equal(lowPbrRanks['1000'], 0); // lowest PBR
  assert.equal(getLimeRankColor(0), LIME_GRADIENT_COLORS[0]);
  assert.equal(getLimeRankColor(11), LIME_GRADIENT_COLORS[11]);
  assert.equal(getLimeRankColor(12), undefined);

  const fullRanks = computeStockMetricRanks(stocks);
  assert.equal(fullRanks.pbr['1000'], 0);
  assert.equal(fullRanks.pbr['1014'], undefined);
  assert.equal(getMetricRankClass(fullRanks.pbr['1014'], 'text-[#e6efe9]'), 'text-[#e6efe9]');
  assert.match(getMetricRankClass(fullRanks.pbr['1000'], 'text-[#e6efe9]'), /#a3e635/);
});

test('getDefaultSortDirection starts ascending for 滞在, 卒業後, コード, 企業名, PBR', () => {
  assert.equal(getDefaultSortDirection('daysStayed'), 'asc');
  assert.equal(getDefaultSortDirection('daysSinceGraduation'), 'asc');
  assert.equal(getDefaultSortDirection('code'), 'asc');
  assert.equal(getDefaultSortDirection('name'), 'asc');
  assert.equal(getDefaultSortDirection('pbr'), 'asc');
  assert.equal(getDefaultSortDirection('marketCap'), 'desc');
  assert.equal(getDefaultSortDirection('postGradReturn'), 'desc');
  assert.equal(getDefaultSortDirection('dividendYield'), 'desc');
});

test('getAdjacentStockCode navigates prev/next and stops cleanly at list boundaries', () => {
  const codes = ['6902', '7751', '1605'];
  assert.equal(getAdjacentStockCode(codes, '6902', 'prev'), null);
  assert.equal(getAdjacentStockCode(codes, '6902', 'next'), '7751');
  assert.equal(getAdjacentStockCode(codes, '7751', 'prev'), '6902');
  assert.equal(getAdjacentStockCode(codes, '7751', 'next'), '1605');
  assert.equal(getAdjacentStockCode(codes, '1605', 'next'), null);
  assert.equal(getAdjacentStockCode(codes, '9999', 'next'), null);
  assert.equal(getAdjacentStockCode(['6902'], '6902', 'next'), null);
});

test('horizontal swipe helpers detect crisp swipes and reject vertical/diagonal scrolling', () => {
  // True horizontal left -> next, right -> prev
  assert.equal(
    detectHorizontalSwipeDirection({ startX: 280, startY: 400, endX: 180, endY: 412, elapsedMs: 220 }),
    'next',
  );
  assert.equal(
    detectHorizontalSwipeDirection({ startX: 100, startY: 400, endX: 200, endY: 375, elapsedMs: 250 }),
    'prev',
  );

  // Too short or too slow
  assert.equal(
    detectHorizontalSwipeDirection({ startX: 200, startY: 400, endX: 155, endY: 400, elapsedMs: 200 }),
    null,
  );
  assert.equal(
    detectHorizontalSwipeDirection({ startX: 280, startY: 400, endX: 160, endY: 400, elapsedMs: 900 }),
    null,
  );

  // Vertical and slightly diagonal scrolls MUST be rejected
  assert.equal(
    detectHorizontalSwipeDirection({ startX: 200, startY: 400, endX: 220, endY: 280, elapsedMs: 220 }),
    null,
  );
  assert.equal(
    detectHorizontalSwipeDirection({ startX: 200, startY: 400, endX: 120, endY: 450, elapsedMs: 220 }),
    null,
  );

  // Early cancellation during touchmove locks out diagonal scrolls
  assert.equal(shouldCancelSwipeGesture(3, 5), false); // below 10px lock threshold
  assert.equal(shouldCancelSwipeGesture(14, 4), false); // clearly horizontal
  assert.equal(shouldCancelSwipeGesture(12, 10), true); // diagonal downward
  assert.equal(shouldCancelSwipeGesture(4, 15), true); // vertical
});

