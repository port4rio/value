import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_DIAGNOSIS_SCHEMA_VERSION,
  AI_FREE_TIER_INTERVAL_MS,
  AI_HELIUM_DAILY_LIMIT,
  AI_HELIUM_INTERVAL_MS,
  AI_HYDROGEN_DAILY_LIMIT,
  AI_HYDROGEN_INTERVAL_MS,
  AI_MODEL_POLICIES,
  AI_MODEL_PRIORITY,
  AI_RETRY_DELAY_MS,
  AI_SAME_MODEL_MAX_ATTEMPTS,
  buildChatGptConsultUrl,
  buildDiagnosisPrompt,
  countDiagnosesByModelOnJstDate,
  DIAGNOSIS_SCHEMA_DESCRIPTIONS,
  formatDiagnosisUpdatedLabel,
  formatEarningsDateLabel,
  formatModelBadge,
  getEarningsUpdatedCodesForDate,
  hasNewerEarningsPdf,
  isDiagnosisStale,
  isJstSaturday,
  isValidCachedDiagnosis,
  mergeDiagnosisRecords,
  parseDiagnosisJson,
  pickNewerDiagnosis,
  selectCodesForAiDiagnosis,
  shouldRetrySameModel,
} from './aiDiagnosis';
import {
  buildPdfUrlsFromTdnet,
  extractDisclosureDateFromUrl,
  isRetryableHttpStatus,
  parseTanshinLinkFromHtml,
  selectLatestTanshinFromTdnetItems,
} from '../../scripts/yahooFinancialsScraper';
import type { StockAiDiagnosis, StockRecord } from '../types/stock';

function makeDiag(overrides: Partial<StockAiDiagnosis> = {}): StockAiDiagnosis {
  return {
    code: '6902',
    schemaVersion: AI_DIAGNOSIS_SCHEMA_VERSION,
    business_summary: '自動車部品メガサプライヤー。',
    earnings_date: '2026-10-29',
    earnings_title: '2027年３月期 第２四半期（中間期）決算短信（PDF）',
    earnings_pdf_url: 'https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20261029/20261027556975.pdf',
    earnings_summary: {
      actual: '売上高100億円(+5.0%)',
      factor: '電動化製品の伸長',
      outlook: '品質費用の行間に注意',
      verdict: '堅調だが手放しでは喜べない。',
    },
    dividend_sustainability: '増配余力あり。特別配当は確認できず。',
    undervalued_reason: 'EVシフト懸念と政策保有株。',
    watch_points: '好材料: 自社株買い / 最大リスク: リコール再発',
    modelUsed: 'gemini-helium',
    generatedAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

test('buildDiagnosisPrompt embeds PDF mode, non-fabrication rules, and 4-line earnings spec', () => {
  const withPdf = buildDiagnosisPrompt(
    {
      code: '6902',
      name: 'デンソー',
      price: 1967,
      dividendYield: 3.7,
      payoutRatio: 41.1,
      forecastDoe: 3.6,
      pbr: 0.96,
      roe: 8.9,
      equityRatio: 62.9,
      epsCagr3y: 16.1,
      oiCagr3y: 9.1,
    },
    {
      hasPdf: true,
      pdfTitle: '2027年３月期 第２四半期（中間期）決算短信（PDF）',
      pdfDate: '2026-10-29',
    },
  );

  assert.match(withPdf, /銘柄コード: 6902/);
  assert.match(withPdf, /現在株価: 1,967円/);
  assert.match(withPdf, /2026-10-29/);
  assert.match(withPdf, /要確認/);
  assert.match(withPdf, /近年の事実/);
  assert.match(withPdf, /"earnings_summary"/);
  assert.match(withPdf, /"watch_points"/);

  const withoutPdf = buildDiagnosisPrompt(
    {
      code: '641A',
      name: 'ＮＯＫ Ｇｒｏｕｐ',
      dividendYield: 2.58,
      payoutRatio: null,
      forecastDoe: null,
      pbr: 0.68,
      roe: null,
      equityRatio: null,
      epsCagr3y: null,
      oiCagr3y: null,
    },
    { hasPdf: false },
  );
  assert.match(withoutPdf, /添付PDF: なし/);
  assert.match(withoutPdf, /必ず null を出力すること/);
  assert.match(DIAGNOSIS_SCHEMA_DESCRIPTIONS.dividend_sustainability, /要確認/);
  assert.match(DIAGNOSIS_SCHEMA_DESCRIPTIONS.business_summary, /80字目安/);
  assert.match(DIAGNOSIS_SCHEMA_DESCRIPTIONS.earnings_verdict, /80字目安/);
  assert.equal(isRetryableHttpStatus(500), true);
  assert.equal(isRetryableHttpStatus(429), true);
  assert.equal(isRetryableHttpStatus(404), false);
});

test('parseDiagnosisJson handles structured PDF summary and null no-PDF summary', () => {
  const fencedWithPdf = `\`\`\`json
  {
    "business_summary": "車載部品トップ。",
    "earnings_summary": {
      "actual": "【実績】売上高100億円(+2.0%)",
      "factor": "【要因】北米向け堅調",
      "outlook": "【今後】資材高騰リスク",
      "verdict": "【総評】悪くはないが地味"
    },
    "dividend_sustainability": "確認できず",
    "undervalued_reason": "EV懸念",
    "watch_points": "好材料1つ / 最大リスク1つ"
  }
  \`\`\``;

  const parsed = parseDiagnosisJson(fencedWithPdf, { expectEarningsSummary: true });
  assert.equal(parsed.earnings_summary?.actual, '売上高100億円(+2.0%)');
  assert.equal(parsed.earnings_summary?.verdict, '悪くはないが地味');

  const noPdfJson = JSON.stringify({
    business_summary: 'シール製品大手。',
    earnings_summary: null,
    dividend_sustainability: '確認できず',
    undervalued_reason: '流動性不足',
    watch_points: '好材料 / 最大リスク',
  });
  const parsedNoPdf = parseDiagnosisJson(noPdfJson, { expectEarningsSummary: false });
  assert.equal(parsedNoPdf.earnings_summary, null);

  assert.throws(() => parseDiagnosisJson(noPdfJson, { expectEarningsSummary: true }));
});

test('parseTanshinLinkFromHtml extracts latest PDF link and disclosure date cleanly', () => {
  const sampleHtml = `
    <div>
      <a href="/quote/6902.T/disclosure">適時開示</a>
      <a href="https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20261029/20261027556975.pdf">
        2027年３月期　第２四半期（中間期）決算短信（PDF）
      </a>
    </div>
  `;
  const link = parseTanshinLinkFromHtml(sampleHtml);
  assert.ok(link);
  assert.equal(link.disclosedDate, '2026-10-29');
  assert.match(link.title, /決算短信/);
  assert.equal(
    extractDisclosureDateFromUrl(link.pdfUrl),
    '2026-10-29',
  );
  assert.equal(formatEarningsDateLabel('2026-10-29'), '発表日10/29');
  assert.equal(formatEarningsDateLabel(null), '');
  assert.equal(parseTanshinLinkFromHtml('<a href="/quote/641A.T/disclosure">適時開示</a>'), null);

  // Embedded JSON fallback
  const jsonHtml =
    '<script>{"title":"2027年3月期 第2四半期決算短信（PDF）","url":"https:\\/\\/finance-frontend-pc-dist.west.edge.storage-yahoo.jp\\/disclosure\\/20261102\\/20261020553581.pdf"}</script>';
  const jsonLink = parseTanshinLinkFromHtml(jsonHtml);
  assert.ok(jsonLink);
  assert.equal(jsonLink.disclosedDate, '2026-11-02');
  assert.equal(
    jsonLink.pdfUrl,
    'https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20261102/20261020553581.pdf',
  );

  // TDnet -> Yahoo CDN URL mapping & filtering out review-completion / corrections
  const mapped = buildPdfUrlsFromTdnet(
    '2026-10-29 11:10:00',
    'https://webapi.yanoshin.jp/rd.php?https://www.release.tdnet.info/inbs/140120261027556975.pdf',
  );
  assert.deepEqual(mapped, {
    disclosedDate: '2026-10-29',
    yahooCdnUrl:
      'https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20261029/20261027556975.pdf',
    tdnetPdfUrl: 'https://www.release.tdnet.info/inbs/140120261027556975.pdf',
  });

  const picked = selectLatestTanshinFromTdnetItems([
    {
      Tdnet: {
        pubdate: '2026-12-18 15:30:00',
        title: '2027年3月期第3四半期決算短信の開示延期に関するお知らせ',
        document_url: 'https://webapi.yanoshin.jp/rd.php?https://www.release.tdnet.info/inbs/140120261218599999.pdf',
      },
    },
    {
      Tdnet: {
        pubdate: '2026-11-12 15:30:00',
        title: '2026年12月期第3四半期決算短信の補足資料',
        document_url: 'https://webapi.yanoshin.jp/rd.php?https://www.release.tdnet.info/inbs/140120261112599998.pdf',
      },
    },
    {
      Tdnet: {
        pubdate: '2026-11-11 15:30:00',
        title: '（訂正）2026年12月期第3四半期決算短信',
        document_url: 'https://webapi.yanoshin.jp/rd.php?https://www.release.tdnet.info/inbs/140120261111599997.pdf',
      },
    },
    {
      Tdnet: {
        pubdate: '2026-10-30 15:30:00',
        title: '2026年12月期第3四半期決算短信（監査法人による期中レビューの完了）',
        document_url: 'https://webapi.yanoshin.jp/rd.php?https://www.release.tdnet.info/inbs/140120261030561244.pdf',
      },
    },
    {
      Tdnet: {
        pubdate: '2026-10-27 15:30:00',
        title: '2026年12月期 第3四半期決算短信〔米国基準〕(連結)',
        document_url: 'https://webapi.yanoshin.jp/rd.php?https://www.release.tdnet.info/inbs/140120261027556569.pdf',
      },
    },
  ]);
  assert.ok(picked);
  assert.equal(picked.disclosedDate, '2026-10-27');
  assert.match(picked.pdfUrl, /20261027\/20261027556569\.pdf$/);

  // Also ensure HTML parser skips お知らせ and returns the real 決算短信 PDF below it
  const htmlWithNotice = `
    <a href="https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20261218/20261218599999.pdf">2027年3月期第3四半期決算短信の開示延期に関するお知らせ</a>
    <a href="https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20261110/20261110571234.pdf">2027年3月期 第2四半期決算短信（PDF）</a>
  `;
  const htmlPicked = parseTanshinLinkFromHtml(htmlWithNotice);
  assert.ok(htmlPicked);
  assert.equal(htmlPicked.disclosedDate, '2026-11-10');
});

test('formatModelBadge formats primary and fallback Gemini model names cleanly', () => {
  assert.equal(formatModelBadge('gemini-helium'), 'gemini helium');
  assert.equal(formatModelBadge('gemini-4-hydrogen'), 'gemini 4 hydrogen');
  assert.equal(formatModelBadge('gemini-3.5-flash-lite'), 'gemini 3.5');
  assert.equal(formatModelBadge('gemini-3.1-flash-lite-preview'), 'gemini 3.1');
  assert.equal(formatModelBadge('gemini-3.1-flash-lite'), 'gemini 3.1');
  assert.equal(formatDiagnosisUpdatedLabel('2026-12-15T01:00:00.000Z'), '更新日12/15');
  assert.equal(formatDiagnosisUpdatedLabel(null), '');
});

test('isValidCachedDiagnosis rejects v1 entries and validates v2 schema', () => {
  const valid = makeDiag();
  assert.equal(isValidCachedDiagnosis(valid, '6902'), true);
  assert.equal(isValidCachedDiagnosis(valid, '7203'), false);
  assert.equal(isValidCachedDiagnosis({ ...valid, schemaVersion: 1 }, '6902'), false);
  assert.equal(isValidCachedDiagnosis({ ...valid, earnings_summary: null }, '6902'), true);
});

test('buildChatGptConsultUrl embeds structured earnings summary when present', () => {
  const stock = {
    code: '6902',
    ecode: 'E02144',
    name: 'デンソー',
    rawName: '株式会社デンソー',
    market: 'プライム',
    industry: '輸送用機器',
    status: 'active',
    firstSeenDate: '2026-12-11',
    lastSeenDate: '2026-12-11',
    currentStreakStartDate: '2026-12-11',
    daysStayed: 1,
    recordedDaysCount: 1,
    reEntryCount: 0,
    entryPrice: 1967,
    graduatedDate: null,
    graduationPrice: null,
    graduationReason: null,
    daysStayedAtGraduation: null,
    revenueHistory: [],
    edinet: {
      marketCapMillions: 4940000,
      dividendYield: 3.7,
      payoutRatio: 41.1,
      forecastDoe: 3.6,
      pbr: 0.96,
      roe: 8.9,
      equityRatio: 62.9,
      epsCagr3y: 16.1,
      oiCagr3y: 9.1,
    },
    yahoo: {
      price: 1967,
      changePercent: -1.53,
      marketCapMillions: 4940000,
      dividendYield: 3.7,
      pbr: 0.96,
      roe: 8.9,
      updatedAt: '2026-12-11T00:00:00.000Z',
      chart6m: [],
    },
  } satisfies StockRecord;

  const url = buildChatGptConsultUrl(stock, makeDiag());
  assert.ok(url.startsWith('https://chatgpt.com/?q='));
  const decoded = decodeURIComponent(url.split('?q=')[1]);
  assert.match(decoded, /発表日10\/29/);
  assert.match(decoded, /【実績】/);
  assert.match(decoded, /【総評】/);
  assert.match(decoded, /今後注目すべき事/);
  assert.match(decoded, /図・グラフ・表は作らず/);
  assert.match(decoded, /全体1,000字以内/);
  assert.match(decoded, /最新情報と照合/);
  assert.match(decoded, /チェックボックス形式/);
  assert.match(decoded, /選択した項目を詳しく解説/);
  assert.match(decoded, /未選択時は無効/);
  assert.doesNotMatch(decoded, /番号付きで3〜5個/);
  assert.match(decoded, /●直近の決算要約/);

  const noEarningsUrl = buildChatGptConsultUrl(
    stock,
    makeDiag({ earnings_summary: null, earnings_date: null }),
  );
  const noEarningsDecoded = decodeURIComponent(noEarningsUrl.split('?q=')[1]);
  assert.doesNotMatch(noEarningsDecoded, /●直近の決算要約/);
  assert.match(noEarningsDecoded, /チェックボックス形式/);
  assert.match(noEarningsDecoded, /選択した項目を詳しく解説/);
});

test('selectCodesForAiDiagnosis detects new 決算短信 PDFs, weekday new entrants, and Saturday refresh', () => {
  const nowMs = Date.parse('2026-12-12T00:00:00.000Z'); // Saturday 09:00 JST
  assert.equal(isJstSaturday(new Date(nowMs)), true);
  assert.equal(isJstSaturday(new Date('2026-12-11T00:00:00.000Z')), false);

  const stocks = {
    '1111': { code: '1111' } as StockRecord,
    '2222': { code: '2222' } as StockRecord,
    '3333': { code: '3333' } as StockRecord,
  };
  const existing: Record<string, StockAiDiagnosis> = {
    '1111': makeDiag({
      code: '1111',
      earnings_pdf_url: 'https://example.com/disclosure/20261029/old.pdf',
      generatedAt: '2026-12-10T00:00:00.000Z', // 2 days old -> fresh
    }),
    '2222': makeDiag({
      code: '2222',
      earnings_pdf_url: 'https://example.com/disclosure/20261029/same.pdf',
      generatedAt: '2026-12-05T00:00:00.000Z', // 7 days old -> stale (>=6 days)
    }),
  };

  assert.equal(isDiagnosisStale(existing['1111'], nowMs, 6), false);
  assert.equal(isDiagnosisStale(existing['2222'], nowMs, 6), true);
  assert.equal(hasNewerEarningsPdf(existing['1111'], 'https://example.com/disclosure/20261211/new.pdf'), true);
  assert.equal(hasNewerEarningsPdf(existing['1111'], 'https://example.com/disclosure/20261029/old.pdf'), false);
  assert.equal(hasNewerEarningsPdf(existing['1111'], null), false);

  // Weekday: new entrant ('3333') + stock with newly disclosed PDF ('1111')
  const weekdayCodes = selectCodesForAiDiagnosis({
    stocks,
    newEntrantCodes: ['1111', '3333'],
    existingDiagnoses: existing,
    isSaturday: false,
    latestPdfUrlsByCode: {
      '1111': 'https://example.com/disclosure/20261211/new.pdf',
      '2222': 'https://example.com/disclosure/20261029/same.pdf',
      '3333': null,
    },
    nowMs,
  });
  assert.deepEqual(weekdayCodes.sort(), ['1111', '3333']);

  // Saturday: missing ('3333') + >=6 days stale ('2222')
  const satCodes = selectCodesForAiDiagnosis({
    stocks,
    newEntrantCodes: [],
    existingDiagnoses: existing,
    isSaturday: true,
    nowMs,
  });
  assert.deepEqual(satCodes.sort(), ['2222', '3333']);
});

test('tiered free-tier pacing prioritizes Gemini Helium (12s, 20 RPD), Hydrogen, then 3.5/3.1 (low thinking)', () => {
  assert.equal(AI_HELIUM_INTERVAL_MS, 12_000);
  assert.equal(AI_HELIUM_DAILY_LIMIT, 20);
  assert.equal(AI_HYDROGEN_INTERVAL_MS, 12_000);
  assert.equal(AI_HYDROGEN_DAILY_LIMIT, 20);
  assert.ok(60_000 / AI_HELIUM_INTERVAL_MS <= 5);
  assert.ok(60_000 / AI_HYDROGEN_INTERVAL_MS <= 5);
  assert.equal(AI_FREE_TIER_INTERVAL_MS, 4300);
  assert.ok(60_000 / AI_FREE_TIER_INTERVAL_MS < 15);
  assert.equal(AI_MODEL_PRIORITY[0], 'gemini-helium');
  assert.equal(AI_MODEL_PRIORITY[1], 'gemini-4-hydrogen');
  assert.equal(AI_MODEL_PRIORITY[2], 'gemini-3.5-flash-lite');
  assert.equal(AI_MODEL_PRIORITY[3], 'gemini-3.1-flash-lite');
  assert.equal(AI_MODEL_POLICIES[0].dailyLimit, 20);
  assert.equal(AI_MODEL_POLICIES[1].dailyLimit, 20);
  assert.equal(AI_MODEL_POLICIES[2].dailyLimit, null);
  assert.equal(AI_MODEL_POLICIES[2].thinkingLevel, 'medium');
  assert.equal(AI_MODEL_POLICIES[3].thinkingLevel, 'medium');
  assert.equal(AI_MODEL_POLICIES[4].thinkingLevel, 'medium');

  const sampleDiagnoses: Record<string, StockAiDiagnosis> = {
    '1001': makeDiag({
      code: '1001',
      modelUsed: 'gemini-4-hydrogen',
      generatedAt: '2026-12-13T01:00:00.000Z',
    }),
    '1002': makeDiag({
      code: '1002',
      modelUsed: 'gemini-4-hydrogen',
      generatedAt: '2026-12-12T10:00:00.000Z',
    }),
  };
  assert.equal(
    countDiagnosesByModelOnJstDate(sampleDiagnoses, 'gemini-4-hydrogen', '2026-12-13'),
    1,
  );
});

test('pickNewerDiagnosis and mergeDiagnosisRecords prefer newer v2 entries over stale cache', () => {
  const stale = makeDiag({
    code: '6902',
    modelUsed: 'gemini-3.1-flash-lite',
    generatedAt: '2026-12-11T00:00:00.000Z',
    business_summary: 'old summary',
  });
  const fresh = makeDiag({
    code: '6902',
    modelUsed: 'gemini-helium',
    generatedAt: '2026-12-21T00:00:00.000Z',
    business_summary: 'new summary',
  });

  assert.equal(pickNewerDiagnosis(stale, fresh)?.modelUsed, 'gemini-helium');
  assert.equal(pickNewerDiagnosis(fresh, stale)?.modelUsed, 'gemini-helium');

  const merged = mergeDiagnosisRecords({ '6902': fresh }, { '6902': stale });
  assert.equal(merged['6902'].modelUsed, 'gemini-helium');
  assert.equal(merged['6902'].business_summary, 'new summary');
});

test('5s transient retry policy retries 503 on same model before falling back', () => {
  assert.equal(AI_RETRY_DELAY_MS, 5000);
  assert.equal(AI_SAME_MODEL_MAX_ATTEMPTS, 2);
  assert.equal(shouldRetrySameModel(503, 'UNAVAILABLE high demand', true), true);
  assert.equal(shouldRetrySameModel(503, 'UNAVAILABLE high demand', false), true);
  assert.equal(shouldRetrySameModel(429, 'Requests per day quota exceeded', true), false);
  assert.equal(shouldRetrySameModel(403, 'PERMISSION_DENIED', false), false);
});

test('getEarningsUpdatedCodesForDate deduplicates explicit snapshot codes and matching earnings_date diagnoses', () => {
  const diagnoses: Record<string, StockAiDiagnosis> = {
    '4465': makeDiag({
      code: '4465',
      earnings_date: '2026-12-24',
      earnings_summary: {
        actual: '増収増益',
        factor: '主力が好調',
        outlook: '通期据え置き',
        verdict: '堅調な中間決算',
      },
    }),
    '9999': makeDiag({
      code: '9999',
      earnings_date: '2026-12-24',
      earnings_summary: null,
    }),
    '3320': makeDiag({
      code: '3320',
      earnings_date: '2026-12-11',
      earnings_summary: {
        actual: '増収',
        factor: '秋冬物好調',
        outlook: '計画通り',
        verdict: '安定',
      },
    }),
  };

  assert.deepEqual(
    getEarningsUpdatedCodesForDate('2026-12-24', diagnoses, ['4465', '1234']).sort(),
    ['1234', '4465'],
  );
  assert.deepEqual(
    getEarningsUpdatedCodesForDate('2026-12-11', diagnoses),
    ['3320'],
  );
  assert.deepEqual(getEarningsUpdatedCodesForDate('2026-12-23', diagnoses), []);
});
