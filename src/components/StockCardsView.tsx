import { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import type { ChartPoint, StockRecord } from '../types/stock';
import {
  ALUMNI_TRACKING_DAYS,
  compute6mReturnPct,
  computeDaysSinceGraduation,
  computePostGraduationReturn,
  computeTopMetricRanks,
  detectThresholdDeviation,
  formatMarketCapOku,
  getEffectiveDividendYield,
  getEffectiveMarketCap,
  getEffectivePbr,
  getEffectiveRoe,
} from '../utils/screenerLogic';
import { RevenueMiniBars } from './RevenueMiniBars';

interface StockCardsViewProps {
  stocks: StockRecord[];
  mode: 'active' | 'alumni';
  referenceDate: string;
  onSelectStock: (stock: StockRecord) => void;
  onSwitchToActive?: () => void;
}

const LIME_RANK_CLASSES = [
  'text-[#a3e635] font-semibold',
  'text-[#a8e543] font-semibold',
  'text-[#ade451] font-semibold',
  'text-[#b2e260] font-medium',
  'text-[#b6e16f] font-medium',
  'text-[#bae07e] font-medium',
  'text-[#bedf8c] font-medium',
  'text-[#c1de9b] font-medium',
  'text-[#c4ddaa]',
  'text-[#c5dcb8]',
  'text-[#c6dbc5]',
  'text-[#c7dac8]',
] as const;

function getRankClass(rank: number | undefined, fallback: string): string {
  if (rank == null || rank < 0 || rank >= LIME_RANK_CLASSES.length) {
    return fallback;
  }
  return LIME_RANK_CLASSES[rank];
}

function CardMiniSparkline({
  points,
  returnPct,
  companyName,
}: {
  points: ChartPoint[];
  returnPct: number | null;
  companyName: string;
}) {
  if (!points || points.length < 2) {
    return (
      <div className="mt-2 px-2 py-1 rounded bg-[#0a1510] border border-[#162d22] h-8 flex items-center justify-between text-[10px] font-mono text-[#5d7e6e]">
        <span>6M</span>
        <span>チャートなし</span>
      </div>
    );
  }

  const width = 180;
  const height = 26;
  const padX = 1;
  const padY = 2.5;
  const prices = points.map((p) => p.c);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min;

  const getX = (idx: number) =>
    padX + (idx / (points.length - 1)) * (width - padX * 2);
  const getY = (val: number) =>
    range <= 0
      ? height * 0.5
      : padY + ((max - val) / range) * (height - padY * 2);

  const linePath = points
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.c).toFixed(1)}`,
    )
    .join(' ');
  const areaPath = `${linePath} L ${getX(points.length - 1).toFixed(1)} ${height} L ${getX(0).toFixed(1)} ${height} Z`;

  const isUp = points[points.length - 1].c >= points[0].c;
  const strokeColor = isUp ? '#4ade80' : '#fb7185';
  const fillColor = isUp
    ? 'rgba(74, 222, 128, 0.14)'
    : 'rgba(251, 113, 133, 0.14)';

  return (
    <div className="mt-2 px-2 py-1 rounded bg-[#0a1510] border border-[#162d22] flex items-center gap-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="flex-1 h-6 overflow-visible"
        role="img"
        aria-label={`${companyName} 株価ミニチャート`}
      >
        <path d={areaPath} fill={fillColor} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      </svg>
      <div className="text-right shrink-0 font-mono leading-tight">
        <div className="text-[9px] text-[#6a8c7b]">
          {points.length < 90 ? `${points.length}日` : '6M'}
        </div>
        <div
          className={`text-[10px] font-semibold ${
            returnPct == null
              ? 'text-[#6a8c7b]'
              : returnPct > 0
                ? 'text-[#4ade80]'
                : returnPct < 0
                  ? 'text-[#fb7185]'
                  : 'text-[#9ab7a8]'
          }`}
        >
          {returnPct == null
            ? '-'
            : `${returnPct > 0 ? '+' : ''}${returnPct.toFixed(1)}%`}
        </div>
      </div>
    </div>
  );
}

export function StockCardsView({
  stocks,
  mode,
  referenceDate,
  onSelectStock,
  onSwitchToActive,
}: StockCardsViewProps) {
  const ranks = useMemo(
    () => ({
      marketCap: computeTopMetricRanks(stocks, getEffectiveMarketCap, 'desc', 12),
      dividendYield: computeTopMetricRanks(stocks, getEffectiveDividendYield, 'desc', 12),
      pbr: computeTopMetricRanks(stocks, getEffectivePbr, 'asc', 12, true),
      roe: computeTopMetricRanks(stocks, getEffectiveRoe, 'desc', 12),
    }),
    [stocks],
  );

  if (stocks.length === 0) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        <div className="max-w-2xl mx-auto my-8 bg-[#102219] border border-[#1f3d2f] rounded-lg p-8 text-center">
          <h2 className="text-base font-semibold text-[#ecfdf5]">
            {mode === 'alumni'
              ? '現在、追跡中の卒業生銘柄はありません'
              : '表示できる銘柄がありません'}
          </h2>
          {mode === 'alumni' && (
            <p className="text-xs text-[#9cb8a8] mt-2 leading-relaxed">
              EDINET DBのスクリーニング条件から外れた銘柄は自動的に「卒業生」として記録され、
              卒業時の株価を基準に<strong className="text-[#bef264]">{ALUMNI_TRACKING_DAYS}日間</strong>追跡します。
            </p>
          )}
          {onSwitchToActive && mode === 'alumni' && (
            <button
              type="button"
              onClick={onSwitchToActive}
              className="mt-5 px-4 py-2 text-xs font-semibold text-[#0a1610] bg-[#84cc16] hover:bg-[#a3e635] rounded-md cursor-pointer"
            >
              現役銘柄一覧へ戻る
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto table-scroll p-3 sm:p-4 lg:p-5 bg-[#0b1611]">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3">
        {stocks.map((stock) => {
          const price = stock.yahoo?.price;
          const chg = stock.yahoo?.changePercent;
          const mcap = getEffectiveMarketCap(stock);
          const divYield = getEffectiveDividendYield(stock);
          const pbr = getEffectivePbr(stock);
          const roe = getEffectiveRoe(stock);
          const deviations = detectThresholdDeviation(stock);
          const postGradReturn = computePostGraduationReturn(stock);
          const daysSinceGrad = computeDaysSinceGraduation(stock, referenceDate);
          const return6m = compute6mReturnPct(stock);

          return (
            <button
              key={stock.code}
              type="button"
              onClick={() => onSelectStock(stock)}
              className="text-left bg-[#0f2018] hover:bg-[#142b20] border border-[#1d392c] hover:border-[#2e5a45] rounded-lg p-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84cc16] flex flex-col"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono">
                    <span className="text-[#4ade80] font-semibold">{stock.code}</span>
                    <span className="text-[#739484] truncate">
                      {stock.market} · {stock.industry}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#f1f5f9] truncate mt-0.5">
                    {stock.name}
                  </h3>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold font-mono text-[#f8fafc]">
                    {price != null ? `¥${price.toLocaleString('ja-JP')}` : '-'}
                  </div>
                  <div
                    className={`text-xs font-mono font-medium ${
                      chg == null
                        ? 'text-[#5d7e6e]'
                        : chg > 0
                          ? 'text-[#4ade80]'
                          : chg < 0
                            ? 'text-[#fb7185]'
                            : 'text-[#9ab7a8]'
                    }`}
                  >
                    {chg == null
                      ? '-'
                      : `${chg > 0 ? '+' : ''}${chg.toFixed(2)}%`}
                  </div>
                </div>
              </div>

              <CardMiniSparkline
                points={stock.yahoo?.chart6m ?? []}
                returnPct={return6m}
                companyName={stock.name}
              />

              <div className="mt-2.5 pt-2 border-t border-[#173024] grid grid-cols-4 gap-1.5 text-xs font-mono">
                <div>
                  <div className="text-[10px] font-sans text-[#739484]">時価総額</div>
                  <div className={getRankClass(ranks.marketCap[stock.code], 'text-[#c7d9cf]')}>
                    {formatMarketCapOku(mcap)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#739484]">利回り</div>
                  <div
                    className={
                      divYield != null && divYield < 3.0
                        ? 'text-[#fbbf24] font-semibold'
                        : getRankClass(ranks.dividendYield[stock.code], 'text-[#c7d9cf]')
                    }
                  >
                    {divYield != null ? `${divYield.toFixed(2)}%` : '-'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#739484]">PBR</div>
                  <div
                    className={
                      pbr != null && pbr > 1.2
                        ? 'text-[#fbbf24] font-semibold'
                        : getRankClass(ranks.pbr[stock.code], 'text-[#c7d9cf]')
                    }
                  >
                    {pbr != null ? pbr.toFixed(2) : '-'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#739484]">ROE</div>
                  <div
                    className={
                      roe != null && roe < 8.0
                        ? 'text-[#fbbf24] font-semibold'
                        : getRankClass(ranks.roe[stock.code], 'text-[#c7d9cf]')
                    }
                  >
                    {roe != null ? `${roe.toFixed(1)}%` : '-'}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-[#173024] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-mono">
                  {mode === 'alumni' ? (
                    <>
                      <span className="text-[#f472b6] font-medium">
                        卒業後{daysSinceGrad != null ? `${daysSinceGrad}日` : '-'}
                      </span>
                      <span
                        className={
                          (postGradReturn ?? 0) >= 0 ? 'text-[#4ade80]' : 'text-[#fb7185]'
                        }
                      >
                        {postGradReturn != null
                          ? `${postGradReturn > 0 ? '+' : ''}${postGradReturn.toFixed(1)}%`
                          : '-'}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#4ade80]">滞在 {stock.daysStayed}日</span>
                  )}
                  {deviations.length > 0 && (
                    <span className="text-[11px] text-[#fbbf24]">※基準外</span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <RevenueMiniBars
                    points={stock.revenueHistory}
                    companyName={stock.name}
                  />
                  <TrendingUp className="w-3.5 h-3.5 text-[#7ea18f]" />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
