import { useMemo } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, TrendingUp } from 'lucide-react';
import type { SortDirection, SortField, StockRecord } from '../types/stock';
import {
  ALUMNI_TRACKING_DAYS,
  computePostGraduationReturn,
  computeRemainingTrackingDays,
  computeTopMetricRanks,
  getEffectiveDividendYield,
  getEffectivePbr,
  getEffectiveRoe,
} from '../utils/screenerLogic';
import { RevenueMiniBars } from './RevenueMiniBars';

interface AlumniTableProps {
  stocks: StockRecord[];
  referenceDate: string;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onSelectStock: (stock: StockRecord) => void;
  onSwitchToActive: () => void;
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

function SortHeader({
  field,
  label,
  align,
  activeField,
  direction,
  onSort,
}: {
  field: SortField;
  label: string;
  align: 'left' | 'right';
  activeField: SortField;
  direction: SortDirection;
  onSort: (field: SortField) => void;
}) {
  const isActive = activeField === field;
  return (
    <button
      type="button"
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

export function AlumniTable({
  stocks,
  referenceDate,
  sortField,
  sortDirection,
  onSort,
  onSelectStock,
  onSwitchToActive,
}: AlumniTableProps) {
  const ranks = useMemo(
    () => ({
      postGradReturn: computeTopMetricRanks(
        stocks,
        computePostGraduationReturn,
        'desc',
        12,
      ),
      dividendYield: computeTopMetricRanks(
        stocks,
        getEffectiveDividendYield,
        'desc',
        12,
      ),
      pbr: computeTopMetricRanks(stocks, getEffectivePbr, 'asc', 12, true),
      roe: computeTopMetricRanks(stocks, getEffectiveRoe, 'desc', 12),
    }),
    [stocks],
  );

  if (stocks.length === 0) {
    return (
      <div className="max-w-2xl mx-auto my-10 bg-[#102219] border border-[#1f3d2f] rounded-lg p-8 text-center">
        <h2 className="text-base font-semibold text-[#ecfdf5]">
          現在、追跡中の卒業生銘柄はありません
        </h2>
        <p className="text-xs text-[#9cb8a8] mt-2 leading-relaxed">
          EDINET DBのスクリーニング条件から外れた銘柄は自動的に「卒業生」として記録され、
          卒業時の株価を基準に<strong className="text-[#bef264]">{ALUMNI_TRACKING_DAYS}日間（1年間）</strong>
          Yahoo Finance の最新株価と財務指標を追跡します。
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onSwitchToActive}
            className="px-4 py-2 text-xs font-semibold text-[#0a1610] bg-[#84cc16] hover:bg-[#a3e635] rounded-md cursor-pointer"
          >
            現役銘柄一覧へ戻る
          </button>
        </div>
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
                <SortHeader
                  field="code"
                  label="コード"
                  align="left"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 left-[52px] z-30 bg-[#12261c] border-b border-[#214233] border-r border-[#1f3d2f] w-[110px] min-w-[110px] max-w-[110px] px-1.5 text-left whitespace-nowrap">
                <SortHeader
                  field="name"
                  label="企業名"
                  align="left"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="graduatedDate"
                  label="卒業日"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="daysStayed"
                  label="在籍日数"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="remainingDays"
                  label="追跡残"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap">
                卒業時株価
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="price"
                  label="現在値"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="postGradReturn"
                  label="卒業後騰落"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="changePercent"
                  label="前日比"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="dividendYield"
                  label="利回り"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="pbr"
                  label="PBR"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="roe"
                  label="ROE"
                  align="right"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-center text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap">
                売上推移
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-left text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap">
                ※
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-center text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap">
                6M
              </th>
            </tr>
          </thead>
          <tbody className="[&_td]:border-b [&_td]:border-[#173024]">
            {stocks.map((stock) => {
              const remaining = computeRemainingTrackingDays(stock, referenceDate);
              const postReturn = computePostGraduationReturn(stock);
              const chg = stock.yahoo?.changePercent;
              const divYield = getEffectiveDividendYield(stock);
              const pbr = getEffectivePbr(stock);
              const roe = getEffectiveRoe(stock);

              return (
                <tr
                  key={stock.code}
                  className="h-[42px] hover:bg-[#142a1f] transition-colors group"
                >
                  <td className="sticky left-0 z-10 bg-[#0c1913] group-hover:bg-[#142a1f] w-[52px] min-w-[52px] max-w-[52px] px-1.5 font-mono text-xs font-medium whitespace-nowrap transition-colors">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      className="text-[#4ade80] hover:text-[#bef264] hover:underline cursor-pointer"
                    >
                      {stock.code}
                    </button>
                  </td>
                  <td className="sticky left-[52px] z-10 bg-[#0c1913] group-hover:bg-[#142a1f] border-r border-[#1a3427] px-1.5 whitespace-nowrap w-[110px] min-w-[110px] max-w-[110px] transition-colors">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      title={`${stock.rawName} (${stock.market} · ${stock.industry})`}
                      className="block w-full max-w-[96px] font-medium text-[#f1f5f9] hover:text-[#bef264] truncate text-left cursor-pointer"
                    >
                      {stock.name}
                    </button>
                    <div className="text-[10px] text-[#739484] max-w-[96px] truncate leading-tight">
                      {stock.market} · {stock.industry}
                    </div>
                  </td>
                  <td className="px-2.5 text-right font-mono text-[#b4c8bd] whitespace-nowrap">
                    {stock.graduatedDate || '-'}
                  </td>
                  <td className="px-2.5 text-right font-mono text-[#4ade80] whitespace-nowrap">
                    {stock.daysStayedAtGraduation ?? stock.daysStayed}日
                  </td>
                  <td className="px-2.5 text-right font-mono text-[#b4c8bd] whitespace-nowrap">
                    {remaining != null ? `残${remaining}日` : '-'}
                  </td>
                  <td className="px-2.5 text-right font-mono text-[#9ab7a8] whitespace-nowrap">
                    {stock.graduationPrice != null
                      ? `¥${stock.graduationPrice.toLocaleString('ja-JP')}`
                      : '-'}
                  </td>
                  <td className="px-2.5 text-right font-mono font-semibold text-[#f8fafc] whitespace-nowrap">
                    {stock.yahoo?.price != null
                      ? `¥${stock.yahoo.price.toLocaleString('ja-JP')}`
                      : '-'}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono font-semibold whitespace-nowrap ${
                      postReturn == null
                        ? 'text-[#5d7e6e]'
                        : postReturn < 0
                          ? 'text-[#fb7185]'
                          : getRankClass(
                              ranks.postGradReturn[stock.code],
                              postReturn > 0 ? 'text-[#4ade80]' : 'text-[#9ab7a8]',
                            )
                    }`}
                  >
                    {postReturn == null
                      ? '-'
                      : `${postReturn > 0 ? '+' : ''}${postReturn.toFixed(2)}%`}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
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
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getRankClass(
                      ranks.dividendYield[stock.code],
                      'text-[#c7d9cf]',
                    )}`}
                  >
                    {divYield != null ? `${divYield.toFixed(2)}%` : '-'}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getRankClass(
                      ranks.pbr[stock.code],
                      'text-[#c7d9cf]',
                    )}`}
                  >
                    {pbr != null ? pbr.toFixed(2) : '-'}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getRankClass(
                      ranks.roe[stock.code],
                      'text-[#c7d9cf]',
                    )}`}
                  >
                    {roe != null ? `${roe.toFixed(1)}%` : '-'}
                  </td>
                  <td className="px-2.5 text-center whitespace-nowrap">
                    <RevenueMiniBars
                      points={stock.revenueHistory}
                      companyName={stock.name}
                    />
                  </td>
                  <td className="px-2.5 text-left text-[11px] text-[#fbbf24] max-w-[180px] truncate">
                    {stock.graduationReason || '条件外'}
                  </td>
                  <td className="px-2.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      aria-label={`${stock.name} (${stock.code}) の6か月株価チャートを開く`}
                      className="inline-flex items-center justify-center w-7 h-7 rounded text-[#7ea18f] hover:text-[#bef264] hover:bg-[#193527] transition-colors cursor-pointer"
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
