import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Clock,
  Eye,
  ExternalLink,
  FileText,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { ChartPoint, StockAiDiagnosis, StockRecord } from '../types/stock';
import {
  AI_DIAGNOSIS_LOCAL_KEY,
  buildChatGptConsultUrl,
  formatDiagnosisUpdatedLabel,
  formatEarningsDateLabel,
  formatModelBadge,
  isValidCachedDiagnosis,
  pickNewerDiagnosis,
  stockToDiagnosisInput,
} from '../utils/aiDiagnosis';
import {
  compute6mReturnPct,
  computeDaysSinceGraduation,
  computePostGraduationReturn,
  detectHorizontalSwipeDirection,
  detectThresholdDeviation,
  formatMarketCapOku,
  getEffectiveDividendYield,
  getEffectiveMarketCap,
  getEffectivePbr,
  getEffectiveRoe,
  getMetricRankClass,
  shouldCancelSwipeGesture,
  type StockMetricRanks,
} from '../utils/screenerLogic';
import { RevenueMiniBars } from './RevenueMiniBars';

interface StockDetailDrawerProps {
  stock: StockRecord | null;
  ranks: StockMetricRanks;
  bundleDiagnosis?: StockAiDiagnosis | null;
  referenceDate: string;
  serverAvailable: boolean;
  onClose: () => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  onUpdateStockChart: (code: string, chart6m: ChartPoint[], roe: number | null) => void;
  onDiagnosisLoaded?: (diag: StockAiDiagnosis) => void;
}

const LOCAL_STORAGE_KEY = AI_DIAGNOSIS_LOCAL_KEY;
const memoryDiagnosisCache = new Map<string, StockAiDiagnosis>();
let staticBundlePromise: Promise<Record<string, StockAiDiagnosis>> | null = null;

export function resetStaticDiagnosesBundleCache(): void {
  staticBundlePromise = null;
  memoryDiagnosisCache.clear();
}

function readLocalDiagnosis(code: string): StockAiDiagnosis | null {
  const mem = memoryDiagnosisCache.get(code);
  if (mem) return mem;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const candidate = parsed?.[code];
    if (isValidCachedDiagnosis(candidate, code)) {
      memoryDiagnosisCache.set(code, candidate);
      return candidate;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeLocalDiagnosis(item: StockAiDiagnosis): void {
  memoryDiagnosisCache.set(item.code, item);
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, StockAiDiagnosis>) : {};
    parsed[item.code] = item;
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage write quota errors
  }
}

async function loadStaticDiagnosesBundle(): Promise<Record<string, StockAiDiagnosis>> {
  if (!staticBundlePromise) {
    staticBundlePromise = fetch('./data/ai-diagnoses.json', { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<Record<string, StockAiDiagnosis>>) : {}))
      .catch(() => ({}));
  }
  return staticBundlePromise;
}

function buildMonthTicks(
  points: ChartPoint[],
  getX: (idx: number) => number,
  minSpacing = 48,
): { x: number; label: string }[] {
  const ticks: { x: number; label: string }[] = [];
  let lastMonth = '';
  let lastX = -Infinity;

  for (let i = 0; i < points.length; i++) {
    const ym = points[i].t.slice(0, 7);
    if (ym === lastMonth) continue;
    lastMonth = ym;
    const x = getX(i);
    if (x - lastX < minSpacing) continue;
    const monthNum = Number.parseInt(points[i].t.slice(5, 7), 10);
    if (!Number.isNaN(monthNum)) {
      ticks.push({ x, label: `${monthNum}月` });
      lastX = x;
    }
  }
  return ticks;
}

function InteractivePriceChart({
  points,
  return6m,
}: {
  points: ChartPoint[];
  return6m: number | null;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!points || points.length < 2) {
    return (
      <div className="h-24 flex items-center justify-center bg-[#07110c] border border-[#183125] rounded text-xs text-[#7ea18f]">
        6か月チャートデータがまだ取得されていません。
      </div>
    );
  }

  const width = 540;
  const height = 116;
  const padX = 12;
  const padTop = 6;
  const padBottom = 22;

  const prices = points.map((p) => p.c);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const range = Math.max(maxPrice - minPrice, 1);

  const getX = (idx: number) =>
    padX + (idx / (points.length - 1)) * (width - padX * 2);
  const getY = (val: number) =>
    padTop + ((maxPrice - val) / range) * (height - padTop - padBottom);

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.c).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${getX(points.length - 1).toFixed(1)} ${(
    height - padBottom
  ).toFixed(1)} L ${getX(0).toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

  const isUp = points[points.length - 1].c >= points[0].c;
  const strokeColor = isUp ? '#4ade80' : '#fb7185';
  const fillColor = isUp ? 'rgba(74, 222, 128, 0.14)' : 'rgba(251, 113, 133, 0.14)';

  const activePoint = hoverIdx != null ? points[hoverIdx] : points[points.length - 1];
  const activeX = hoverIdx != null ? getX(hoverIdx) : getX(points.length - 1);
  const activeY = hoverIdx != null ? getY(activePoint.c) : getY(activePoint.c);
  const monthTicks = buildMonthTicks(points, getX);

  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <div className="flex items-center gap-2 font-mono">
          <strong className="text-sm text-[#f8fafc]">
            ¥{activePoint.c.toLocaleString('ja-JP')}
          </strong>
          {hoverIdx != null ? (
            <span className="text-[11px] text-[#8fb09f]">{activePoint.t}</span>
          ) : (
            return6m != null && (
              <span
                className={`text-xs font-semibold ${
                  return6m > 0
                    ? 'text-[#4ade80]'
                    : return6m < 0
                      ? 'text-[#fb7185]'
                      : 'text-[#9ab7a8]'
                }`}
              >
                {points.length < 90 ? `${points.length}日:` : '6か月:'}
                {return6m > 0 ? '+' : ''}
                {return6m.toFixed(2)}%
              </span>
            )
          )}
        </div>
        <div className="font-mono text-[11px] text-[#7ea18f]">
          高¥{maxPrice.toLocaleString('ja-JP')} / 安¥{minPrice.toLocaleString('ja-JP')}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        data-no-swipe="true"
        className="w-full h-24 sm:h-28 select-none touch-none"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const ratio = Math.max(
            0,
            Math.min(1, (relX - padX) / (width - padX * 2)),
          );
          const idx = Math.round(ratio * (points.length - 1));
          setHoverIdx(idx);
        }}
        onPointerLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="6か月株価推移チャート"
      >
        <line
          x1={padX}
          y1={padTop}
          x2={width - padX}
          y2={padTop}
          stroke="#193326"
          strokeDasharray="3 3"
        />
        <line
          x1={padX}
          y1={padTop + (height - padTop - padBottom) * 0.5}
          x2={width - padX}
          y2={padTop + (height - padTop - padBottom) * 0.5}
          stroke="#152c21"
          strokeDasharray="3 3"
        />
        <line
          x1={padX}
          y1={height - padBottom}
          x2={width - padX}
          y2={height - padBottom}
          stroke="#1d392c"
        />
        <path d={areaPath} fill={fillColor} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={1.85}
          strokeLinejoin="round"
        />
        <line
          x1={activeX}
          y1={padTop}
          x2={activeX}
          y2={height - padBottom}
          stroke="#4b6b5c"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
        <circle cx={activeX} cy={activeY} r={3.5} fill={strokeColor} />
        {monthTicks.map((tick, idx) => (
          <text
            key={`${tick.label}-${idx}`}
            x={Math.min(width - padX - 8, Math.max(padX + 4, tick.x))}
            y={height - 4}
            fontSize="12"
            fill="#8fb09f"
            textAnchor={idx === 0 ? 'start' : 'middle'}
            fontFamily="Noto Sans JP, sans-serif"
          >
            {tick.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function StockDetailDrawer({
  stock,
  ranks,
  bundleDiagnosis,
  referenceDate,
  serverAvailable,
  onClose,
  onNavigatePrev,
  onNavigateNext,
  onUpdateStockChart,
  onDiagnosisLoaded,
}: StockDetailDrawerProps) {
  const [refreshingChart, setRefreshingChart] = useState(false);
  const [diagnosis, setDiagnosis] = useState<StockAiDiagnosis | null>(null);
  const [diagnosisLoading, setDiagnosisLoading] = useState(false);
  const [diagnosisError, setDiagnosisError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const swipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    cancelled: boolean;
  } | null>(null);

  const loadOrGenerateDiagnosis = useCallback(
    async (targetStock: StockRecord) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setDiagnosisError(null);

      const local = readLocalDiagnosis(targetStock.code);
      const validBundleProp = isValidCachedDiagnosis(bundleDiagnosis, targetStock.code)
        ? bundleDiagnosis
        : null;

      if (validBundleProp) {
        const best = pickNewerDiagnosis(local, validBundleProp);
        if (best) {
          if (!local || best.generatedAt !== local.generatedAt || best.modelUsed !== local.modelUsed) {
            writeLocalDiagnosis(best);
          }
          setDiagnosis(best);
          setDiagnosisLoading(false);
          onDiagnosisLoaded?.(best);
          return;
        }
      }

      setDiagnosisLoading(true);
      const bundle = await loadStaticDiagnosesBundle();
      if (controller.signal.aborted) return;
      const rawStaticEntry = bundle?.[targetStock.code];
      const validStatic = isValidCachedDiagnosis(rawStaticEntry, targetStock.code)
        ? rawStaticEntry
        : null;
      const best = pickNewerDiagnosis(local, validStatic);

      if (best) {
        if (!local || best.generatedAt !== local.generatedAt || best.modelUsed !== local.modelUsed) {
          writeLocalDiagnosis(best);
        }
        setDiagnosis(best);
        setDiagnosisLoading(false);
        onDiagnosisLoaded?.(best);
        return;
      }

      if (!serverAvailable) {
        setDiagnosis(null);
        setDiagnosisLoading(false);
        setDiagnosisError('この銘柄のAI診断はまだ作成されていません。');
        return;
      }

      try {
        const res = await fetch(`./api/stock/${targetStock.code}/diagnose`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            force: false,
            metrics: stockToDiagnosisInput(targetStock),
          }),
          signal: controller.signal,
        });
        const payload = (await res.json()) as StockAiDiagnosis & { error?: string };
        if (controller.signal.aborted) return;
        if (!res.ok) {
          throw new Error(payload?.error || 'AI診断の取得に失敗しました');
        }
        if (!isValidCachedDiagnosis(payload, targetStock.code)) {
          throw new Error('AI診断データの形式が正しくありません。');
        }
        writeLocalDiagnosis(payload);
        setDiagnosis(payload);
        onDiagnosisLoaded?.(payload);
      } catch (err) {
        if (controller.signal.aborted) return;
        setDiagnosisError(
          err instanceof Error ? err.message : 'AI診断の生成に失敗しました',
        );
      } finally {
        if (!controller.signal.aborted) {
          setDiagnosisLoading(false);
        }
      }
    },
    [serverAvailable, bundleDiagnosis, onDiagnosisLoaded],
  );

  useEffect(() => {
    if (!stock) {
      abortRef.current?.abort();
      setDiagnosis(null);
      setDiagnosisError(null);
      setDiagnosisLoading(false);
      return;
    }
    setDiagnosis(null);
    void loadOrGenerateDiagnosis(stock);

    return () => {
      abortRef.current?.abort();
    };
  }, [stock, loadOrGenerateDiagnosis]);

  useEffect(() => {
    if (!stock?.code) return;
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [stock?.code]);

  useEffect(() => {
    if (!stock) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight' && onNavigateNext) {
        e.preventDefault();
        onNavigateNext();
      } else if (e.key === 'ArrowLeft' && onNavigatePrev) {
        e.preventDefault();
        onNavigatePrev();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [stock, onClose, onNavigatePrev, onNavigateNext]);

  if (!stock) return null;

  const return6m = compute6mReturnPct(stock);
  const deviations = detectThresholdDeviation(stock);
  const postGradReturn = computePostGraduationReturn(stock);
  const daysSinceGrad = computeDaysSinceGraduation(stock, referenceDate);

  const divYield = getEffectiveDividendYield(stock);
  const pbr = getEffectivePbr(stock);
  const roe = getEffectiveRoe(stock);
  const mcap = getEffectiveMarketCap(stock);

  const isDivBelow = divYield != null && divYield < 3.0;
  const isPbrAbove = pbr != null && pbr > 1.2;
  const isRoeBelow = roe != null && roe < 8.0;

  const chartPoints = stock.yahoo?.chart6m ?? [];
  const dateRangeLabel =
    chartPoints.length >= 2
      ? `${chartPoints[0].t.slice(5)}〜${chartPoints[chartPoints.length - 1].t.slice(5)}`
      : '';

  async function handleRefreshChart() {
    if (!stock || !serverAvailable) return;
    setRefreshingChart(true);
    try {
      const res = await fetch(`./api/stock/${stock.code}/chart`);
      if (res.ok) {
        const data = (await res.json()) as {
          roe: number | null;
          chart6m: ChartPoint[];
        };
        onUpdateStockChart(stock.code, data.chart6m, data.roe);
      }
    } finally {
      setRefreshingChart(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-1.5 py-0.5 sm:px-4 sm:py-1 bg-black/70"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${stock.name} 詳細パネル`}
        className="w-full max-w-2xl max-h-full bg-[#0c1a13] rounded-lg shadow-2xl border border-[#214233] flex flex-col overflow-hidden text-[#e6efe9]"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          if (e.touches.length !== 1) {
            swipeRef.current = null;
            return;
          }
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-no-swipe="true"]')) {
            swipeRef.current = null;
            return;
          }
          const touch = e.touches[0];
          swipeRef.current = {
            startX: touch.clientX,
            startY: touch.clientY,
            startTime: Date.now(),
            cancelled: false,
          };
        }}
        onTouchMove={(e) => {
          const state = swipeRef.current;
          if (!state || state.cancelled) return;
          if (e.touches.length !== 1) {
            state.cancelled = true;
            return;
          }
          const touch = e.touches[0];
          if (
            shouldCancelSwipeGesture(
              touch.clientX - state.startX,
              touch.clientY - state.startY,
            )
          ) {
            state.cancelled = true;
          }
        }}
        onTouchEnd={(e) => {
          const state = swipeRef.current;
          swipeRef.current = null;
          if (!state || state.cancelled || e.changedTouches.length !== 1) return;
          const touch = e.changedTouches[0];
          const direction = detectHorizontalSwipeDirection({
            startX: state.startX,
            startY: state.startY,
            endX: touch.clientX,
            endY: touch.clientY,
            elapsedMs: Date.now() - state.startTime,
          });
          if (direction === 'next') {
            onNavigateNext?.();
          } else if (direction === 'prev') {
            onNavigatePrev?.();
          }
        }}
        onTouchCancel={() => {
          swipeRef.current = null;
        }}
      >
        {/* Top compact header */}
        <div className="px-3 sm:px-4 pt-3 pb-2.5 border-b border-[#1b3629] shrink-0">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 rounded bg-[#123826] border border-[#236b46] font-mono text-[11px] font-semibold text-[#4ade80]">
                  {stock.code}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded border font-mono text-[11px] font-medium ${
                    stock.status === 'active'
                      ? 'bg-[#10291c] border-[#27543c] text-[#a3e635]'
                      : 'bg-[#2a1220] border-[#6b264d] text-[#f472b6]'
                  }`}
                >
                  {stock.status === 'active'
                    ? `在籍${stock.daysStayed}日`
                    : `卒業後${daysSinceGrad ?? '-'}日`}
                </span>
                <span className="text-[11px] text-[#7ea18f] truncate">
                  {stock.market} · {stock.industry}
                </span>
                {deviations.length > 0 && (
                  <span className="text-[11px] font-medium text-[#fbbf24]">
                    ※{deviations.join(' / ')}
                  </span>
                )}
              </div>
              <h2 className="text-lg font-bold text-[#f8fafc] mt-0.5 truncate">
                {stock.name}
              </h2>
            </div>

            <div className="flex items-start gap-2 shrink-0">
              <div className="text-right">
                <div className="text-lg font-bold font-mono text-[#f8fafc] leading-tight">
                  {stock.yahoo?.price != null
                    ? `${stock.yahoo.price.toLocaleString('ja-JP')}円`
                    : '-'}
                </div>
                <div
                  className={`text-xs font-mono font-semibold ${
                    (stock.yahoo?.changePercent ?? 0) > 0
                      ? 'text-[#4ade80]'
                      : (stock.yahoo?.changePercent ?? 0) < 0
                        ? 'text-[#fb7185]'
                        : 'text-[#9ab7a8]'
                  }`}
                >
                  {stock.yahoo?.changePercent != null
                    ? `${stock.yahoo.changePercent > 0 ? '↗ +' : stock.yahoo.changePercent < 0 ? '↘ ' : ''}${stock.yahoo.changePercent.toFixed(2)}%`
                    : '-'}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="詳細パネルを閉じる"
                className="p-1 rounded-md text-[#8fb09f] hover:text-[#f8fafc] hover:bg-[#193527] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Compact 2x5 numeric summary grid */}
          <div className="mt-2 bg-[#08120d] border border-[#1a3427] rounded-lg divide-y divide-[#152a20]">
            <div className="grid grid-cols-5 divide-x divide-[#152a20] text-center py-1">
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">配当</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    isDivBelow
                      ? 'text-[#fbbf24] font-semibold'
                      : getMetricRankClass(
                          ranks.dividendYield[stock.code],
                          'text-[#e6efe9] font-semibold',
                        )
                  }`}
                >
                  {divYield != null ? `${divYield.toFixed(2)}%` : '-'}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">PBR</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    isPbrAbove
                      ? 'text-[#fbbf24] font-semibold'
                      : getMetricRankClass(
                          ranks.pbr[stock.code],
                          'text-[#e6efe9] font-semibold',
                        )
                  }`}
                >
                  {pbr != null ? `${pbr.toFixed(2)}倍` : '-'}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">ROE</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    isRoeBelow
                      ? 'text-[#fbbf24] font-semibold'
                      : getMetricRankClass(
                          ranks.roe[stock.code],
                          'text-[#e6efe9] font-semibold',
                        )
                  }`}
                >
                  {roe != null ? `${roe.toFixed(1)}%` : '-'}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">自己資本</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${getMetricRankClass(
                    ranks.equityRatio[stock.code],
                    'text-[#e6efe9] font-semibold',
                  )}`}
                >
                  {stock.edinet.equityRatio != null
                    ? `${stock.edinet.equityRatio.toFixed(1)}%`
                    : '-'}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">予想DOE</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${getMetricRankClass(
                    ranks.forecastDoe[stock.code],
                    'text-[#e6efe9] font-semibold',
                  )}`}
                >
                  {stock.edinet.forecastDoe != null
                    ? `${stock.edinet.forecastDoe.toFixed(1)}%`
                    : '-'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-5 divide-x divide-[#152a20] text-center py-1">
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">時価総額</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${getMetricRankClass(
                    ranks.marketCap[stock.code],
                    'text-[#e6efe9] font-semibold',
                  )}`}
                >
                  {formatMarketCapOku(mcap)}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">配当性向</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${getMetricRankClass(
                    ranks.payoutRatio[stock.code],
                    'text-[#e6efe9] font-semibold',
                  )}`}
                >
                  {stock.edinet.payoutRatio != null
                    ? `${stock.edinet.payoutRatio.toFixed(1)}%`
                    : '-'}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">EPS成長</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    (stock.edinet.epsCagr3y ?? 0) < 0
                      ? 'text-[#fb7185] font-semibold'
                      : getMetricRankClass(
                          ranks.epsCagr3y[stock.code],
                          'text-[#e6efe9] font-semibold',
                        )
                  }`}
                >
                  {stock.edinet.epsCagr3y != null
                    ? `${stock.edinet.epsCagr3y > 0 ? '+' : ''}${stock.edinet.epsCagr3y.toFixed(1)}%`
                    : '-'}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">営利成長</div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    (stock.edinet.oiCagr3y ?? 0) < 0
                      ? 'text-[#fb7185] font-semibold'
                      : getMetricRankClass(
                          ranks.oiCagr3y[stock.code],
                          'text-[#e6efe9] font-semibold',
                        )
                  }`}
                >
                  {stock.edinet.oiCagr3y != null
                    ? `${stock.edinet.oiCagr3y > 0 ? '+' : ''}${stock.edinet.oiCagr3y.toFixed(1)}%`
                    : '-'}
                </div>
              </div>
              <div className="px-0.5">
                <div className="text-[10px] text-[#7ea18f]">
                  {stock.status === 'alumni' ? '卒業後' : '6か月'}
                </div>
                <div
                  className={`text-xs font-mono mt-0.5 ${
                    stock.status === 'alumni'
                      ? (postGradReturn ?? 0) < 0
                        ? 'text-[#fb7185] font-semibold'
                        : getMetricRankClass(
                            ranks.postGradReturn[stock.code],
                            (postGradReturn ?? 0) > 0
                              ? 'text-[#4ade80] font-semibold'
                              : 'text-[#e6efe9] font-semibold',
                          )
                      : (return6m ?? 0) > 0
                        ? 'text-[#4ade80] font-semibold'
                        : (return6m ?? 0) < 0
                          ? 'text-[#fb7185] font-semibold'
                          : 'text-[#e6efe9] font-semibold'
                  }`}
                >
                  {stock.status === 'alumni'
                    ? postGradReturn != null
                      ? `${postGradReturn > 0 ? '+' : ''}${postGradReturn.toFixed(1)}%`
                      : '-'
                    : return6m != null
                      ? `${return6m > 0 ? '+' : ''}${return6m.toFixed(1)}%`
                      : '-'}
                </div>
              </div>
            </div>

            {stock.revenueHistory.length > 0 && (
              <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#7ea18f] shrink-0">売上5期</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[#a7c4b5] truncate">
                    <span className="hidden sm:inline">
                      {stock.revenueHistory[0].fiscalYear} {stock.revenueHistory[0].label} →{' '}
                    </span>
                    <strong className="text-[#e6efe9]">
                      {stock.revenueHistory[stock.revenueHistory.length - 1].fiscalYear}{' '}
                      {stock.revenueHistory[stock.revenueHistory.length - 1].label}
                    </strong>
                  </span>
                  <RevenueMiniBars points={stock.revenueHistory} companyName={stock.name} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable body: tight horizontal padding for wide AI reading area */}
        <div
          ref={scrollBodyRef}
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-2 py-2.5 sm:px-3 sm:py-3 space-y-2.5 table-scroll"
        >
          {/* Compact 6M Chart */}
          <section className="bg-[#09140f] border border-[#1d392c] rounded-lg px-2.5 py-2 sm:p-2.5">
            <div className="flex items-center justify-between mb-0.5">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80]" />
                <h3 className="text-xs font-bold text-[#e6efe9]">株価推移</h3>
                {dateRangeLabel && (
                  <span className="text-[11px] font-mono text-[#739484]">
                    {dateRangeLabel}
                  </span>
                )}
              </div>
              {serverAvailable && (
                <button
                  type="button"
                  onClick={handleRefreshChart}
                  disabled={refreshingChart}
                  aria-label="チャート更新"
                  title="チャート更新"
                  className="inline-flex items-center justify-center w-6 h-6 rounded text-[#a3e635] hover:bg-[#193527] transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingChart ? 'animate-spin' : ''}`}
                  />
                </button>
              )}
            </div>
            <InteractivePriceChart points={chartPoints} return6m={return6m} />
          </section>

          {/* AI Value Scope Qualitative Diagnosis */}
          <section
            aria-label="AIバリュースコープ診断"
            className="bg-[#09140f] border border-[#1d392c] rounded-lg px-2 py-2.5 sm:px-2.5 sm:py-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 px-0.5 pb-0.5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-[#123826] border border-[#236b46] flex items-center justify-center text-[#4ade80] shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#f8fafc] leading-tight">
                    AIバリュースコープ
                  </h3>
                  <p className="text-[11px] text-[#7ea18f] leading-tight mt-0.5">
                    {formatDiagnosisUpdatedLabel(diagnosis?.generatedAt) || '定性アナリスト分析'}
                  </p>
                </div>
              </div>

              {diagnosis?.modelUsed && (
                <span className="px-2 py-0.5 rounded bg-[#0e2217] border border-[#23503a] font-mono text-[11px] font-medium text-[#4ade80] shrink-0">
                  {formatModelBadge(diagnosis.modelUsed)}
                </span>
              )}
            </div>

            {diagnosisLoading ? (
              <div className="space-y-2" aria-busy="true" aria-label="AI診断を生成中">
                <div className="flex items-center gap-2 text-xs text-[#a3e635] px-1 py-1">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>辛口アナリストが事業実態・市場懸念を分析中...</span>
                </div>
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="bg-[#0c1a13] border border-[#193326] rounded-md p-2.5 space-y-2 animate-pulse"
                  >
                    <div className="h-3.5 w-32 bg-[#163123] rounded" />
                    <div className="h-3 w-full bg-[#12281d] rounded" />
                    <div className="h-3 w-4/5 bg-[#12281d] rounded" />
                  </div>
                ))}
              </div>
            ) : diagnosisError ? (
              <div className="bg-[#161213] border border-rose-500/35 rounded-md p-2.5 text-xs">
                <p className="text-rose-300 leading-relaxed">{diagnosisError}</p>
              </div>
            ) : diagnosis ? (
              <div className="space-y-2">
                <article className="bg-[#0c1a13] border border-[#1b3629] rounded-md px-2.5 py-2">
                  <div className="flex items-center gap-1.5 text-[14px] sm:text-[15px] font-bold text-[#4ade80] mb-1">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <h4>事業特色</h4>
                  </div>
                  <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#e6efe9] whitespace-pre-line">
                    {diagnosis.business_summary}
                  </p>
                </article>

                <article className="bg-[#0c1a13] border border-[#1f4131] rounded-md px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5 text-[14px] sm:text-[15px] font-bold text-[#a3e635] min-w-0">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <h4 className="truncate">直近の決算要約</h4>
                      {formatEarningsDateLabel(diagnosis.earnings_date) && (
                        <span className="text-[11px] font-normal text-[#7ea18f] shrink-0">
                          {formatEarningsDateLabel(diagnosis.earnings_date)}
                        </span>
                      )}
                    </div>
                    {diagnosis.earnings_pdf_url && (
                      <a
                        href={diagnosis.earnings_pdf_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={diagnosis.earnings_title || '引用元の決算短信PDFを開く'}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7ea18f] hover:text-[#bef264] whitespace-nowrap shrink-0"
                      >
                        <span>PDF</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  {diagnosis.earnings_summary ? (
                    <dl className="space-y-1.5 text-[14px] sm:text-[15px] leading-relaxed text-[#dce7e0]">
                      <div className="whitespace-pre-line">
                        <dt className="inline font-bold text-[#a3e635]">【実績】</dt>
                        <dd className="inline">{diagnosis.earnings_summary.actual}</dd>
                      </div>
                      <div className="whitespace-pre-line">
                        <dt className="inline font-bold text-[#a3e635]">【要因】</dt>
                        <dd className="inline">{diagnosis.earnings_summary.factor}</dd>
                      </div>
                      <div className="whitespace-pre-line">
                        <dt className="inline font-bold text-[#a3e635]">【今後】</dt>
                        <dd className="inline">{diagnosis.earnings_summary.outlook}</dd>
                      </div>
                      <div className="whitespace-pre-line">
                        <dt className="inline font-bold text-[#a3e635]">【総評】</dt>
                        <dd className="inline">{diagnosis.earnings_summary.verdict}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-[13px] text-[#7ea18f]">
                      直近の決算短信PDFが未公開のため空欄です。
                    </p>
                  )}
                </article>

                <article className="bg-[#0c1a13] border border-[#1b3629] rounded-md px-2.5 py-2">
                  <div className="flex items-center gap-1.5 text-[14px] sm:text-[15px] font-bold text-[#38bdf8] mb-1">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <h4>利益・配当の継続性チェック</h4>
                  </div>
                  <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#dce7e0] whitespace-pre-line">
                    {diagnosis.dividend_sustainability}
                  </p>
                </article>

                <article className="bg-[#0c1a13] border border-[#1b3629] rounded-md px-2.5 py-2">
                  <div className="flex items-center gap-1.5 text-[14px] sm:text-[15px] font-bold text-[#fbbf24] mb-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <h4>なぜ安く放置されているのか</h4>
                  </div>
                  <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#dce7e0] whitespace-pre-line">
                    {diagnosis.undervalued_reason}
                  </p>
                </article>

                <article className="bg-[#0c1a13] border border-[#2d2024] rounded-md px-2.5 py-2">
                  <div className="flex items-center gap-1.5 text-[14px] sm:text-[15px] font-bold text-[#fb7185] mb-1">
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <h4>今後注目すべき事</h4>
                  </div>
                  <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#dce7e0] whitespace-pre-line">
                    {diagnosis.watch_points}
                  </p>
                </article>

                <a
                  href={buildChatGptConsultUrl(stock, diagnosis)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-md bg-[#123826] hover:bg-[#174831] border border-[#256b48] text-[13px] font-semibold text-[#4ade80] hover:text-[#86efac] transition-colors"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>ChatGPTに相談</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            ) : null}
          </section>
        </div>

        <footer className="px-3 sm:px-4 py-1 border-t border-[#1d392c] bg-[#0b1812] flex items-center justify-between gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="inline-flex items-center justify-center px-2 py-1 rounded bg-[#13281e] border border-[#254737] text-[#d3e2d9] hover:text-[#f8fafc] hover:bg-[#1a3729] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <a
            href={`https://edinetdb.jp/company/${stock.ecode}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#4ade80] hover:text-[#86efac] hover:underline whitespace-nowrap shrink-0"
          >
            <span>EDINET DB</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={`https://finance.yahoo.co.jp/quote/${stock.code}.T`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#4ade80] hover:text-[#86efac] hover:underline whitespace-nowrap shrink-0"
          >
            <span>Y!Finance</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={`https://minkabu.jp/stock/${stock.code}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#4ade80] hover:text-[#86efac] hover:underline whitespace-nowrap shrink-0"
          >
            <span>みんかぶ</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </footer>
      </aside>
    </div>
  );
}
