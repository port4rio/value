import { ArrowDown, ArrowUp, ArrowUpDown, Bell } from 'lucide-react';
import type { SortDirection, SortField, StockRecord } from '../types/stock';
import {
  ALUMNI_TRACKING_DAYS,
  computeDaysSinceGraduation,
  computePostGraduationReturn,
  formatMarketCapOku,
  getEffectiveDividendYield,
  getEffectiveMarketCap,
  getEffectivePbr,
  getEffectiveRoe,
  getMetricRankClass,
  type StockMetricRanks,
} from '../utils/screenerLogic';
import { RevenueMiniBars } from './RevenueMiniBars';

interface AlumniTableProps {
  stocks: StockRecord[];
  ranks: StockMetricRanks;
  earningsUpdatedCodes: Set<string>;
  referenceDate: string;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onSelectStock: (stock: StockRecord) => void;
  onSwitchToActive: () => void;
}

interface ColDef {
  key: SortField;
  label: string;
  align: 'left' | 'right';
  title?: string;
}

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

function fmtNum(val: number | null | undefined, digits = 1, suffix = ''): string {
  if (val == null || Number.isNaN(val)) return '-';
  return `${val.toFixed(digits)}${suffix}`;
}

function SortHeader({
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

export function AlumniTable({
  stocks,
  ranks,
  earningsUpdatedCodes,
  referenceDate,
  sortField,
  sortDirection,
  onSort,
  onSelectStock,
  onSwitchToActive,
}: AlumniTableProps) {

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
        <table className="w-full border-separate border-spacing-0 text-sm">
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
              <th className="sticky top-0 left-[52px] z-30 bg-[#12261c] border-b border-[#214233] border-r border-[#1f3d2f] w-[110px] min-w-[110px] max-w-[110px] md:w-[140px] md:min-w-[140px] md:max-w-[140px] px-1.5 text-left whitespace-nowrap">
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
                  field="daysSinceGraduation"
                  label="卒業後"
                  align="right"
                  title="卒業からの経過日数"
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
                  title="卒業時株価からの騰落率 (%)"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
              <th className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-right whitespace-nowrap">
                <SortHeader
                  field="price"
                  label="株価"
                  align="right"
                  title="Yahoo Finance 最新株価 (円)"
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
                  title="Yahoo Finance 前日比 (%)"
                  activeField={sortField}
                  direction={sortDirection}
                  onSort={onSort}
                />
              </th>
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
                  <SortHeader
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
                className="sticky top-0 z-20 bg-[#12261c] border-b border-[#214233] px-2.5 text-left text-[11px] font-semibold text-[#8fb09f] whitespace-nowrap"
                title="卒業理由・基準外判定"
              >
                ※
              </th>
            </tr>
          </thead>
          <tbody className="[&_td]:border-b [&_td]:border-[#173024]">
            {stocks.map((stock) => {
              const daysSinceGrad = computeDaysSinceGraduation(stock, referenceDate);
              const postReturn = computePostGraduationReturn(stock);
              const price = stock.yahoo?.price;
              const chg = stock.yahoo?.changePercent;
              const mcap = getEffectiveMarketCap(stock);
              const divYield = getEffectiveDividendYield(stock);
              const pbr = getEffectivePbr(stock);
              const roe = getEffectiveRoe(stock);

              const isDivBelow = divYield != null && divYield < 3.0;
              const isPbrAbove = pbr != null && pbr > 1.2;
              const isRoeBelow = roe != null && roe < 8.0;

              return (
                <tr
                  key={stock.code}
                  className="h-[42px] hover:bg-[#142a1f] transition-colors group"
                >
                  <td className="sticky left-0 z-10 align-middle bg-[#0c1913] group-hover:bg-[#142a1f] w-[52px] min-w-[52px] max-w-[52px] px-1.5 font-mono text-[13px] font-medium whitespace-nowrap transition-colors">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      className="inline-flex items-center h-full text-[#4ade80] hover:text-[#bef264] hover:underline cursor-pointer leading-none"
                    >
                      {stock.code}
                    </button>
                  </td>
                  <td className="sticky left-[52px] z-10 align-middle bg-[#0c1913] group-hover:bg-[#142a1f] border-r border-[#1a3427] px-1.5 whitespace-nowrap w-[110px] min-w-[110px] max-w-[110px] md:w-[140px] md:min-w-[140px] md:max-w-[140px] transition-colors">
                    <button
                      type="button"
                      onClick={() => onSelectStock(stock)}
                      title={`${stock.rawName} (${stock.market} · ${stock.industry})${earningsUpdatedCodes.has(stock.code) ? ' / 決算要約更新' : ''}`}
                      className="flex items-center gap-1 w-full h-[41px] text-sm font-medium text-[#f1f5f9] hover:text-[#bef264] text-left cursor-pointer leading-normal"
                    >
                      <span className="truncate py-px leading-snug">{stock.name}</span>
                      {earningsUpdatedCodes.has(stock.code) && (
                        <Bell
                          className="w-3 h-3 text-[#bef264] fill-[#bef264] shrink-0"
                          aria-label="決算要約更新"
                        />
                      )}
                    </button>
                  </td>
                  <td
                    className="px-2.5 text-right font-mono text-[#f472b6] font-medium whitespace-nowrap"
                    title={`卒業日: ${stock.graduatedDate || '-'} / 卒業時在籍: ${stock.daysStayedAtGraduation ?? stock.daysStayed}日`}
                  >
                    {daysSinceGrad != null ? `${daysSinceGrad}日` : '-'}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono font-semibold whitespace-nowrap ${
                      postReturn == null
                        ? 'text-[#5d7e6e]'
                        : postReturn > 0
                          ? 'text-[#4ade80]'
                          : postReturn < 0
                            ? 'text-[#fb7185]'
                            : 'text-[#9ab7a8]'
                    }`}
                    title={
                      stock.graduationPrice != null
                        ? `卒業時株価: ¥${stock.graduationPrice.toLocaleString('ja-JP')}`
                        : undefined
                    }
                  >
                    {postReturn == null
                      ? '-'
                      : `${postReturn > 0 ? '+' : ''}${postReturn.toFixed(2)}%`}
                  </td>
                  <td className="px-2.5 text-right font-mono font-normal text-[#f8fafc] whitespace-nowrap">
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
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getMetricRankClass(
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
                        : getMetricRankClass(
                            ranks.dividendYield[stock.code],
                            'text-[#c7d9cf]',
                          )
                    }`}
                  >
                    {fmtNum(divYield, 2, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
                      isPbrAbove
                        ? 'text-[#fbbf24] font-semibold'
                        : getMetricRankClass(ranks.pbr[stock.code], 'text-[#c7d9cf]')
                    }`}
                  >
                    {fmtNum(pbr, 2)}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${
                      isRoeBelow
                        ? 'text-[#fbbf24] font-semibold'
                        : getMetricRankClass(ranks.roe[stock.code], 'text-[#c7d9cf]')
                    }`}
                  >
                    {fmtNum(roe, 1, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getMetricRankClass(
                      ranks.equityRatio[stock.code],
                      'text-[#b4c8bd]',
                    )}`}
                  >
                    {fmtNum(stock.edinet.equityRatio, 1, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getMetricRankClass(
                      ranks.payoutRatio[stock.code],
                      'text-[#b4c8bd]',
                    )}`}
                  >
                    {fmtNum(stock.edinet.payoutRatio, 1, '%')}
                  </td>
                  <td
                    className={`px-2.5 text-right font-mono whitespace-nowrap ${getMetricRankClass(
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
                        : getMetricRankClass(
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
                        : getMetricRankClass(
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
                  <td
                    className="px-2.5 text-left text-xs text-[#fbbf24] max-w-[160px] truncate"
                    title={stock.graduationReason || '条件外'}
                  >
                    {stock.graduationReason || '条件外'}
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
