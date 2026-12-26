import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlumniTable } from './components/AlumniTable';
import { CriteriaView } from './components/CriteriaView';
import { DailyHistoryView } from './components/DailyHistoryView';
import { FilterToolbar, type ViewMode } from './components/FilterToolbar';
import { StockCardsView } from './components/StockCardsView';
import {
  resetStaticDiagnosesBundleCache,
  StockDetailDrawer,
} from './components/StockDetailDrawer';
import { StockTable } from './components/StockTable';
import { TopBar } from './components/TopBar';
import {
  AI_DIAGNOSIS_LOCAL_KEY,
  getEarningsUpdatedCodesForDate,
  mergeDiagnosisRecords,
} from './utils/aiDiagnosis';
import type {
  AlumniDatabase,
  ChartPoint,
  SortDirection,
  SortField,
  StockAiDiagnosis,
  StockRecord,
  ViewTab,
} from './types/stock';
import {
  computeDaysSinceGraduation,
  computePostGraduationReturn,
  computeStockMetricRanks,
  filterAndSortStocks,
  getAdjacentStockCode,
  getDefaultSortDirection,
  getEffectiveDividendYield,
  getEffectiveMarketCap,
  getEffectivePbr,
  getEffectiveRoe,
  getJstDateString,
} from './utils/screenerLogic';

const DIAGNOSIS_LOCAL_KEY = AI_DIAGNOSIS_LOCAL_KEY;

export default function App() {
  const [db, setDb] = useState<AlumniDatabase | null>(null);
  const [diagnosesByCode, setDiagnosesByCode] = useState<Record<string, StockAiDiagnosis>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverAvailable, setServerAvailable] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>('active');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('marketCap');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);

  const loadData = useCallback(async (forceNoCache = false) => {
    setLoading(true);
    setError(null);
    if (forceNoCache) {
      resetStaticDiagnosesBundleCache();
    }
    const fetchOpts: RequestInit = {
      cache: forceNoCache ? 'no-store' : 'no-cache',
    };
    try {
      const healthRes = await fetch('./api/health', fetchOpts).catch(() => null);
      const hasBackend = Boolean(healthRes && healthRes.ok);
      setServerAvailable(hasBackend);

      const dataUrl = hasBackend ? './api/data' : './data/alumni-data.json';
      const diagUrl = hasBackend ? './api/diagnoses' : './data/ai-diagnoses.json';

      const [res, diagRes] = await Promise.all([
        fetch(dataUrl, fetchOpts),
        fetch(diagUrl, fetchOpts).catch(() => null),
      ]);
      if (!res.ok) {
        throw new Error(`データの読み込みに失敗しました (${res.status})`);
      }
      const json = (await res.json()) as AlumniDatabase;
      setDb(json);

      let mergedDiags: Record<string, StockAiDiagnosis> = {};
      if (diagRes && diagRes.ok) {
        try {
          mergedDiags = (await diagRes.json()) as Record<string, StockAiDiagnosis>;
        } catch {
          // Ignore malformed diagnoses JSON
        }
      }
      try {
        const localRaw = window.localStorage.getItem(DIAGNOSIS_LOCAL_KEY);
        if (localRaw) {
          const localDiags = JSON.parse(localRaw) as Record<string, StockAiDiagnosis>;
          mergedDiags = mergeDiagnosisRecords(mergedDiags, localDiags);
          window.localStorage.setItem(DIAGNOSIS_LOCAL_KEY, JSON.stringify(mergedDiags));
        }
      } catch {
        // Ignore storage errors
      }
      setDiagnosesByCode(mergedDiags);
    } catch (err) {
      try {
        const fallback = await fetch('./data/alumni-data.json', fetchOpts);
        if (fallback.ok) {
          setDb((await fallback.json()) as AlumniDatabase);
          setLoading(false);
          return;
        }
      } catch {
        // Ignore fallback failure
      }
      setError(
        err instanceof Error ? err.message : 'データの読み込みに失敗しました',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSync() {
    if (isSyncing) return;
    if (!serverAvailable) {
      setIsSyncing(true);
      try {
        await loadData(true);
      } finally {
        setIsSyncing(false);
      }
      return;
    }
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch('./api/sync', { method: 'POST' });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || '最新データの取得に失敗しました');
      }
      setDb(payload as AlumniDatabase);
      setSyncMessage('EDINET DB と Yahoo Finance の最新値へ更新しました。');
      setTimeout(() => setSyncMessage(null), 5000);
    } catch (err) {
      setSyncMessage(
        err instanceof Error ? err.message : '更新中にエラーが発生しました',
      );
    } finally {
      setIsSyncing(false);
    }
  }

  function handleSelectTab(tab: ViewTab) {
    setActiveTab(tab);
    if (tab === 'alumni' && activeTab !== 'alumni') {
      setSortField('postGradReturn');
      setSortDirection('desc');
    } else if (
      tab === 'active' &&
      (sortField === 'graduatedDate' ||
        sortField === 'postGradReturn' ||
        sortField === 'remainingDays' ||
        sortField === 'daysSinceGraduation')
    ) {
      setSortField('marketCap');
      setSortDirection('desc');
    }
  }

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDirection(getDefaultSortDirection(field));
    }
  }

  function handleUpdateStockChart(
    code: string,
    chart6m: ChartPoint[],
    roe: number | null,
  ) {
    setDb((prev) => {
      if (!prev || !prev.stocks[code]) return prev;
      const target = prev.stocks[code];
      return {
        ...prev,
        stocks: {
          ...prev.stocks,
          [code]: {
            ...target,
            yahoo: {
              ...target.yahoo,
              chart6m,
              roe: roe ?? target.yahoo.roe,
            },
          },
        },
      };
    });
  }

  const handleDiagnosisLoaded = useCallback((diag: StockAiDiagnosis) => {
    setDiagnosesByCode((prev) => {
      if (prev[diag.code]?.generatedAt === diag.generatedAt) return prev;
      return { ...prev, [diag.code]: diag };
    });
  }, []);

  const allStocks = useMemo(
    () => (db ? Object.values(db.stocks) : []),
    [db],
  );

  const activeStocks = useMemo(
    () => allStocks.filter((s) => s.status === 'active'),
    [allStocks],
  );

  const alumniStocks = useMemo(
    () => allStocks.filter((s) => s.status === 'alumni'),
    [allStocks],
  );

  const activeRanks = useMemo(
    () => computeStockMetricRanks(activeStocks),
    [activeStocks],
  );

  const alumniRanks = useMemo(
    () => computeStockMetricRanks(alumniStocks),
    [alumniStocks],
  );

  const referenceDate = db?.lastTradingDate || getJstDateString();

  const latestEarningsUpdatedCodes = useMemo(() => {
    const latestSnap = db?.dailyHistory[0];
    return new Set(
      getEarningsUpdatedCodesForDate(
        referenceDate,
        diagnosesByCode,
        latestSnap?.date === referenceDate ? latestSnap.earningsUpdated : undefined,
      ),
    );
  }, [db, referenceDate, diagnosesByCode]);

  const displayedStocks = useMemo(() => {
    const targetStatus = activeTab === 'alumni' ? 'alumni' : 'active';
    return filterAndSortStocks(
      allStocks,
      targetStatus,
      {
        search: searchQuery,
        market: '',
        industry: '',
        onlyThresholdDeviated: false,
      },
      sortField,
      sortDirection,
      referenceDate,
      diagnosesByCode,
    );
  }, [
    allStocks,
    activeTab,
    searchQuery,
    sortField,
    sortDirection,
    referenceDate,
    diagnosesByCode,
  ]);

  const selectedStock: StockRecord | null =
    selectedCode && db?.stocks[selectedCode] ? db.stocks[selectedCode] : null;

  const displayedCodes = useMemo(
    () => displayedStocks.map((s) => s.code),
    [displayedStocks],
  );

  const prevStockCode = useMemo(
    () => getAdjacentStockCode(displayedCodes, selectedCode, 'prev'),
    [displayedCodes, selectedCode],
  );

  const nextStockCode = useMemo(
    () => getAdjacentStockCode(displayedCodes, selectedCode, 'next'),
    [displayedCodes, selectedCode],
  );

  const handleNavigatePrev = useCallback(() => {
    if (prevStockCode) setSelectedCode(prevStockCode);
  }, [prevStockCode]);

  const handleNavigateNext = useCallback(() => {
    if (nextStockCode) setSelectedCode(nextStockCode);
  }, [nextStockCode]);

  function handleExportCsv() {
    const headers =
      activeTab === 'alumni'
        ? [
            'コード',
            '企業名',
            '市場',
            '業種',
            '卒業日',
            '在籍日数',
            '卒業後日数',
            '卒業時株価',
            '現在値',
            '卒業後騰落率%',
            '前日比%',
            '配当利回り%',
            'PBR',
            'ROE%',
            '卒業要因',
          ]
        : [
            'コード',
            '企業名',
            '市場',
            '業種',
            '滞在日数',
            '初登録日',
            '株価',
            '前日比%',
            '時価総額(百万円)',
            '配当利回り%',
            'PBR',
            'ROE%',
            '自己資本比率%',
            '配当性向%',
            '予想DOE%',
            'EPS_CAGR_3Y%',
            'OI_CAGR_3Y%',
          ];

    const rows = displayedStocks.map((s) => {
      if (activeTab === 'alumni') {
        return [
          s.code,
          s.name,
          s.market,
          s.industry,
          s.graduatedDate ?? '',
          s.daysStayedAtGraduation ?? s.daysStayed,
          computeDaysSinceGraduation(s, referenceDate) ?? '',
          s.graduationPrice ?? '',
          s.yahoo?.price ?? '',
          computePostGraduationReturn(s)?.toFixed(2) ?? '',
          s.yahoo?.changePercent ?? '',
          getEffectiveDividendYield(s) ?? '',
          getEffectivePbr(s) ?? '',
          getEffectiveRoe(s) ?? '',
          s.graduationReason ?? '',
        ];
      }
      return [
        s.code,
        s.name,
        s.market,
        s.industry,
        s.daysStayed,
        s.firstSeenDate,
        s.yahoo?.price ?? '',
        s.yahoo?.changePercent ?? '',
        getEffectiveMarketCap(s) ?? '',
        getEffectiveDividendYield(s) ?? '',
        getEffectivePbr(s) ?? '',
        getEffectiveRoe(s) ?? '',
        s.edinet.equityRatio ?? '',
        s.edinet.payoutRatio ?? '',
        s.edinet.forecastDoe ?? '',
        s.edinet.epsCagr3y ?? '',
        s.edinet.oiCagr3y ?? '',
      ];
    });

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((line) =>
          line
            .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
            .join(','),
        )
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `value-alumni-${activeTab}-${referenceDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="h-dvh overflow-hidden flex flex-col bg-[#0b1611] text-[#e6efe9]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        activeCount={activeStocks.length}
        alumniCount={alumniStocks.length}
        historyCount={db?.dailyHistory.length ?? 0}
        serverAvailable={serverAvailable}
        isSyncing={isSyncing}
        onSync={handleSync}
      />

      {syncMessage && (
        <div
          role="status"
          className="bg-[#142b1f] border-b border-[#28543d] px-4 lg:px-5 py-1.5 text-xs text-[#bef264] flex items-center justify-between shrink-0"
        >
          <span>{syncMessage}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-[#a3e635] hover:underline cursor-pointer"
          >
            閉じる
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-6 space-y-3" aria-busy="true" aria-label="読み込み中">
          <div className="h-9 bg-[#13261d] rounded animate-pulse w-full" />
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="h-10 bg-[#0e1e16] border border-[#1d392c] rounded animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="max-w-lg mx-auto my-12 bg-[#102219] border border-rose-500/40 rounded-lg p-6 text-center">
          <p className="text-sm font-semibold text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="mt-4 px-4 py-2 text-xs font-semibold text-[#0a1610] bg-[#84cc16] hover:bg-[#a3e635] rounded-md cursor-pointer"
          >
            再試行
          </button>
        </div>
      ) : (
        <main className="flex-1 flex flex-col min-h-0">
          {(activeTab === 'active' || activeTab === 'alumni') && (
            <FilterToolbar
              viewMode={viewMode}
              onChangeViewMode={setViewMode}
              searchQuery={searchQuery}
              onChangeSearchQuery={setSearchQuery}
              shownCount={displayedStocks.length}
              totalCount={
                activeTab === 'active' ? activeStocks.length : alumniStocks.length
              }
              lastUpdatedAt={db?.lastUpdatedAt ?? ''}
              onExportCsv={handleExportCsv}
            />
          )}

          {activeTab === 'active' &&
            (viewMode === 'table' ? (
              <StockTable
                stocks={displayedStocks}
                ranks={activeRanks}
                earningsUpdatedCodes={latestEarningsUpdatedCodes}
                sortField={sortField}
                sortDirection={sortDirection}
                onSort={handleSort}
                onSelectStock={(st) => setSelectedCode(st.code)}
                onResetFilters={() => setSearchQuery('')}
              />
            ) : (
              <StockCardsView
                stocks={displayedStocks}
                ranks={activeRanks}
                earningsUpdatedCodes={latestEarningsUpdatedCodes}
                mode="active"
                referenceDate={referenceDate}
                onSelectStock={(st) => setSelectedCode(st.code)}
              />
            ))}

          {activeTab === 'alumni' &&
            (viewMode === 'table' ? (
              <AlumniTable
                stocks={displayedStocks}
                ranks={alumniRanks}
                earningsUpdatedCodes={latestEarningsUpdatedCodes}
                referenceDate={referenceDate}
                sortField={sortField}
                sortDirection={sortDirection}
                onSort={handleSort}
                onSelectStock={(st) => setSelectedCode(st.code)}
                onSwitchToActive={() => handleSelectTab('active')}
              />
            ) : (
              <StockCardsView
                stocks={displayedStocks}
                ranks={alumniRanks}
                earningsUpdatedCodes={latestEarningsUpdatedCodes}
                mode="alumni"
                referenceDate={referenceDate}
                onSelectStock={(st) => setSelectedCode(st.code)}
                onSwitchToActive={() => handleSelectTab('active')}
              />
            ))}

          {activeTab === 'history' && (
            <div className="flex-1 min-h-0 overflow-y-auto">
              <DailyHistoryView
                history={db?.dailyHistory ?? []}
                stocksByCode={db?.stocks ?? {}}
                diagnosesByCode={diagnosesByCode}
                onSelectStock={(st) => setSelectedCode(st.code)}
              />
            </div>
          )}

          {activeTab === 'criteria' && (
            <div className="flex-1 min-h-0 overflow-y-auto">
              <CriteriaView />
            </div>
          )}
        </main>
      )}

      <StockDetailDrawer
        stock={selectedStock}
        ranks={selectedStock?.status === 'alumni' ? alumniRanks : activeRanks}
        bundleDiagnosis={selectedStock ? (diagnosesByCode[selectedStock.code] ?? null) : null}
        referenceDate={referenceDate}
        serverAvailable={serverAvailable}
        onClose={() => setSelectedCode(null)}
        onNavigatePrev={prevStockCode ? handleNavigatePrev : undefined}
        onNavigateNext={nextStockCode ? handleNavigateNext : undefined}
        onUpdateStockChart={handleUpdateStockChart}
        onDiagnosisLoaded={handleDiagnosisLoaded}
      />
    </div>
  );
}
