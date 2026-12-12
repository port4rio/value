import { useMemo } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, TrendingUp } from 'lucide-react';
import type { SortDirection, SortField, StockRecord } from '../types/stock';
import {
  computeTopMetricRanks,
  detectThresholdDeviation,
  formatMarketCapOku,
  getEffectiveDividendYield,
  getEffectiveMarketCap,
  getEffectivePbr,
  getEffectiveRoe,
} from '../utils/screenerLogic';
import { RevenueMiniBars } from './RevenueMiniBars';

interface StockTableProps {
  stocks: StockRecord[];
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onSelectStock: (stock: StockRecord) => void;
  onResetFilters: () => void;
}

interface ColDef {
  key: SortField;
  label: string;
  align: 'left' | 'right';
  title?: string;
}

const NUMERIC_COLUMNS: ColDef[] = [
  { key: 'daysStayed', label: '滞在', align: 'right', title: '連続滞在日数' },
  { key: 'price', label: '株価', align: 'right', title: 'Yahoo Finance 最新株価 (円)' },
  { key: 'changePercent', label: '前日比', align: 'right', title: 'Yahoo Finance 前日比 (%)' },
];

const METRIC_COLUMNS: ColDef[] = [
  { key: 'marketCap', label: '時価総額', align: 'right' },
  { key: 'dividendYield', label: '利回り', align: 'right', title: '配当利回り (Yahoo最新値優先, 基準 ≥3.0%)' },
  { key: 'pbr', label: 'PBR', align: 'right', title: '株価純資産倍率 (Yahoo最新値優先, 基準 ≤1.2倍)' },
  { key: 'roe', label: 'ROE', align: 'right', title: '自己資本利益率 (Yahoo最新値優先, 基準 ≥8.0%)' },
  { key: 'equityRatio', label: '自己資本', align: 'right', title: '自己資本比率 (EDINET DB, 基準 ≥48%)' },
  { key: 'payoutRatio', label: '配当性向', align: 'right', title: '配当性向 (%)' },
  { key: 'forecastDoe', label: '予想DOE', align: 'right', title: '自己資本配当率 予想 (%)' },
  { key: 'epsCagr3y', label: 'EPS成長', align: 'right', title: 'EPS CAGR 3年 (%)' },
  { key: 'oiCagr3y', label: '営利成長', align: 'right', title: '営業利益 CAGR 3年 (%)' },
];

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

function SortButton({
  field,
  label,
  align,
  title,
  activeField,
  direction,
  onSort,
}: {
  field: SortField;
  label: string;
  align: 'left' | 'right';
  title?: string;
  activeField: SortField;
  direction: SortDirection;
  onSort: (field: SortField) => void;
}) {
  const isActive = activeField === field;
  return (
    <button
      type="button"
      title={title || `${label}で並び替え`}
      onClick={() => onSort(field)}
      className={`inline-flex items-center gap-1 text-[11px] font-semibold tracking-tight whitespace-nowrap cursor-pointer hover:text-[#bef264] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#84cc16] rounded px-0.5 ${
        align === 'right' ? 'justify-end ml-auto' : 'justify-start'
      } ${isActive ? 'text-[#bef264]' : 'text-[#8fb09f]'}`}
    >
      <span>{label}</span>
      {isActive ? (
        direction === 'asc' ? (
          <ArrowUp className="w-3 h-3 shrink-0" />
        ) : (
          <ArrowDown className="w-3 h-3 shrink-0" />
        )
      ) : (
        <ArrowUpDown className="w-2.5 h-2.5 opacity-40 shrink-0" />
      )}
    </button>
  );
}

function fmtNum(val: number | null | undefined, digits = 1, suffix = ''): string {
  if (val == null || Number.isNaN(val)) return '-';
  return `${val.toFixed(digits)}${suffix}`;
}

export function StockTable({
  stocks,
  sortField,
  sortDirection,
  onSort,
  onSelectStock,
  onResetFilters,
}: StockTableProps) {
  const ranks = useMemo(
    () => ({
      marketCap: computeTopMetricRanks(stocks, getEffectiveMarketCap, 'desc', 12),
      dividendYield: computeTopMetricRanks(stocks, getEffectiveDividendYield, 'desc', 12),
      pbr: computeTopMetricRanks(stocks, getEffectivePbr, 'asc', 12, true),
      roe: computeTopMetricRanks(stocks, getEffectiveRoe, 'desc', 12),
      equityRatio: computeTopMetricRanks(stocks, (s) => s.edinet.equityRatio, 'desc', 12),
      payoutRatio: computeTopMetricRanks(stocks, (s) => s.edinet.payoutRatio, 'desc', 12),
      forecastDoe: computeTopMetricRanks(stocks, (s) => s.edinet.forecastDoe, 'desc', 12),
      epsCagr3y: computeTopMetricRanks(stocks, (s) => s.edinet.epsCagr3y, 'desc', 12),
      oiCagr3y: computeTopMetricRanks(stocks, (s) => s.edinet.oiCagr3y, 'desc', 12),
    }),
    [stocks],
  );

  if (stocks.length === 0) {
    return (
      <div className="bg-[#102219] border border-[#1f3d2f] rounded-lg m-4 p-10 text-center">
        <p className="text-sm font-medium text-[#e6efe9]">
          条件に一致する銘柄が見つかりませんでした。
        </p>
        <p className="text-xs text-[#8fb09f] mt-1">
          検索キーワードや市場・業種フィルターを変更してください。
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-4 px-4 py-2 text-xs font-semibold text-[#0a1610] bg-[#84cc16] hover:bg-[#a3e635] rounded-md cursor-pointer"
        >
          フィルターをリセット
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0c1913]">
      <div className="flex-1 min-h-0 overflow-auto table-scroll">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr className="h-9">
              <th className="sticky top-0 left-0 z-30 bg-[#12261c] border-b border-[#214233] w-[52px] min-w-[52px] max-w-[52px] px-1.5 text-left whitespace-nowrap">
                <SortButton
                  field="code"
                  label="コード"
                  align="left"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 left-[52px] z-30 bg-[#12261c] border-b border-[#214233] border-r border-[#1f3d2f] w-[110px] min-w-[110px] max-w-[110px] px-1.5 text-left whitespace-nowrap">
                <SortButton
                  field="name"
                  label="企業名"
                  align="left"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              {NUMERIC_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap"
                >
                  <SortButton
                    field={col.key}
                    label={col.label}
                    align={col.align}
                    title={col.title}
                    activeField={sortField}
                    direction={sortDirection}
                    onSort={onSort}
                  />
                </th>
              ))}
              <th
                className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-center text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap"
                title="直近5期の売上高推移"
              >
                売上推移
              </th>
              {METRIC_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap"
                >
                  <SortButton
                    field={col.key}
                    label={col.label}
                    align={col.align}
                    title={col.title}
                    activeField={sortField}
                    direction={sortDirection}
                    onSort={onSort}
                  />
                </th>
              ))}
              <th
                className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2 text-center text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap"
                title="Yahoo Finance最新値での基準外判定"
              >
                ※
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-center text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap">
                6M
              </th>
            </tr>
          </thead>
          <tbody className="[&_td]:border-b [&_td]:border-[#173024]">
            {stocks.map((stock) => {
              const price = stock.yahoo?.price;
              const chg = stock.yahoo?.changePercent;
              const mcap = getEffectiveMarketCap(stock);
              const divYield = getEffectiveDividendYield(stock);
              const pbr = getEffectivePbr(stock);
              const roe = getEffectiveRoe(stock);
              const deviations = detectThresholdDeviation(stock);

              const isDivBelow = divYield != null && divYield < 3.0;
              const isPbrAbove = pbr != null && pbr > 1.2;
              const isRoeBelow = roe != null && roe < 8.0;

              return (
                <tr
                  key={stock.code}
                  className="h-[42px] hover:bg-[#142a1f] transition-colors group"
                >
                  <td className="sticky left-0 z-10 bg-[#0c1913] group-hover:bg-[#142a1f] w-[52px] min-w-[52px] max-w-[52px] px-1.5 font-mono text-xs font-medium whitespace-nowrap transition-colors">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      className="text-[#4ade80] hover:text-[#bef264] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#84cc16] rounded"
                    >
                      {stock.code}
                    </button>
                  </td>
                  <td className="sticky left-[52px] z-10 bg-[#0c1913] group-hover:bg-[#142a1f] border-r border-[#1a3427] px-1.5 whitespace-nowrap w-[110px] min-w-[110px] max-w-[110px] transition-colors">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      title={`${stock.rawName} (${stock.market} · ${stock.industry})`}
                      className="block w-full max-w-[96px] font-medium text-[#f1f5f9] hover:text-[#bef264] truncate text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#84cc16] rounded"
                    >
                      {stock.name}
                    </button>
                    <div className="text-[10px] text-[#739484] max-w-[96px] truncate leading-tight">
                      {stock.market} · {stock.industry}
                    </div>
                  </td>
                  <td
                    className="px-2.5 text-right font-mono whitespace-nowrap text-[#4ade80] font-medium"
                    title={`初登録日: ${stock.firstSeenDate} / 記録回数: ${stock.recordedDaysCount}回`}
                  >
                    {stock.daysStayed}日
                  </td>
                  <td className="px-2.5 text-right font-mono whitespace-nowrap font-semibold text-[#f8fafc]">
                    {price != null ? `¥${price.toLocaleString('ja-JP')}` : '-'}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap font-medium ${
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
                  </td>
                  <td className="px-2.5 text-center whitespace-nowrap">
                    <RevenueMiniBars
                      points={stock.revenueHistory}
                      companyName={stock.name}
                    />
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getRankClass(
                      ranks.marketCap[stock.code],
                      'text-[#c7d9cf]',
                    )}`}
                  >
                    {formatMarketCapOku(mcap)}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
                      isDivBelow
                        ? 'text-[#fbbf24] font-semibold'
                        : getRankClass(
                            ranks.dividendYield[stock.code],
                            'text-[#c7d9cf]',
                          )
                    }`}
                    title={
                      stock.edinet.dividendYield != null
                        ? `EDINET基準値: ${stock.edinet.dividendYield.toFixed(1)}%`
                        : undefined
                    }
                  >
                    {fmtNum(divYield, 2, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
                      isPbrAbove
                        ? 'text-[#fbbf24] font-semibold'
                        : getRankClass(ranks.pbr[stock.code], 'text-[#c7d9cf]')
                    }`}
                    title={
                      stock.edinet.pbr != null
                        ? `EDINET基準値: ${stock.edinet.pbr.toFixed(2)}倍`
                        : undefined
                    }
                  >
                    {fmtNum(pbr, 2)}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
                      isRoeBelow
                        ? 'text-[#fbbf24] font-semibold'
                        : getRankClass(ranks.roe[stock.code], 'text-[#c7d9cf]')
                    }`}
                    title={
                      stock.edinet.roe != null
                        ? `EDINET基準値: ${stock.edinet.roe.toFixed(1)}%`
                        : undefined
                    }
                  >
                    {fmtNum(roe, 1, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getRankClass(
                      ranks.equityRatio[stock.code],
                      'text-[#b4c8bd]',
                    )}`}
                  >
                    {fmtNum(stock.edinet.equityRatio, 1, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getRankClass(
                      ranks.payoutRatio[stock.code],
                      'text-[#b4c8bd]',
                    )}`}
                  >
                    {fmtNum(stock.edinet.payoutRatio, 1, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getRankClass(
                      ranks.forecastDoe[stock.code],
                      'text-[#b4c8bd]',
                    )}`}
                  >
                    {fmtNum(stock.edinet.forecastDoe, 1, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
                      (stock.edinet.epsCagr3y ?? 0) < 0
                        ? 'text-[#fb7185]'
                        : getRankClass(
                            ranks.epsCagr3y[stock.code],
                            (stock.edinet.epsCagr3y ?? 0) > 0
                              ? 'text-[#b4c8bd]'
                              : 'text-[#739484]',
                          )
                    }`}
                  >
                    {stock.edinet.epsCagr3y == null
                      ? '-'
                      : `${stock.edinet.epsCagr3y > 0 ? '+' : ''}${stock.edinet.epsCagr3y.toFixed(1)}%`}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
                      (stock.edinet.oiCagr3y ?? 0) < 0
                        ? 'text-[#fb7185]'
                        : getRankClass(
                            ranks.oiCagr3y[stock.code],
                            (stock.edinet.oiCagr3y ?? 0) > 0
                              ? 'text-[#b4c8bd]'
                              : 'text-[#739484]',
                          )
                    }`}
                  >
                    {stock.edinet.oiCagr3y == null
                      ? '-'
                      : `${stock.edinet.oiCagr3y > 0 ? '+' : ''}${stock.edinet.oiCagr3y.toFixed(1)}%`}
                  </td>
                  <td className="px-2 text-center whitespace-nowrap">
                    {deviations.length > 0 ? (
                      <span
                        title={`Yahoo最新値で基準外: ${deviations.join(' / ')}`}
                        className="text-[11px] font-medium text-[#fbbf24]"
                      >
                        基準外
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#456656]">-</span>
                    )}
                  </td>
                  <td className="px-2.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      aria-label={`${stock.name} (${stock.code}) の6か月株価チャートを開く`}
                      className="inline-flex items-center justify-center w-7 h-7 rounded text-[#7ea18f] hover:text-[#bef264] hover:bg-[#193527] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#84cc16]"
                    >
                      <TrendingUp className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
