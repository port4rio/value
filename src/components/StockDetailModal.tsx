import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  ExternalLink,
  Sparkles,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Calendar,
  AlertTriangle,
  Building2,
  PieChart,
  ShieldCheck,
  Zap,
  MessageSquareShare,
} from 'lucide-react';
import { StockItem, ScreeningCriteria, StockChartData, StockAiDiagnosisResponse } from '../types';
import { fetchStockChart, fetchAiDiagnosis, createChatGptConsultUrl } from '../services/aiService';
import { StockMiniChart } from './StockMiniChart';
import { ErrorBoundary } from './ErrorBoundary';
import { calculateMetricRanks, getStockMetricStyle, MetricKey } from '../utils/heatmap';
import { splitTextBySearchQuery } from '../utils/search';

interface StockDetailModalProps {
  stock: StockItem | null;
  criteria: ScreeningCriteria;
  stocks?: StockItem[];
  metricRanks?: Record<MetricKey, Map<string, number>>;
  searchQuery?: string;
  onClose: () => void;
}

export const StockDetailModal: React.FC<StockDetailModalProps> = ({
  stock,
  criteria,
  stocks,
  metricRanks: propMetricRanks,
  searchQuery,
  onClose,
}) => {
  const [chartData, setChartData] = useState<StockChartData | null>(null);
  const [isChartLoading, setIsChartLoading] = useState<boolean>(false);

  const [aiData, setAiData] = useState<StockAiDiagnosisResponse | null>(null);
  const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // 全銘柄に対する順位マップを計算（テーブル・カードと同一のヒートマップ評価）
  const metricRanks = useMemo(() => {
    if (propMetricRanks) {
      return propMetricRanks;
    }
    if (stocks && stocks.length > 0) {
      return calculateMetricRanks(stocks);
    }
    return undefined;
  }, [propMetricRanks, stocks]);

  // チャート取得
  const loadChart = useCallback(async (code: string) => {
    setIsChartLoading(true);
    try {
      const data = await fetchStockChart(code);
      setChartData(data);
    } catch {
      setChartData(null);
    } finally {
      setIsChartLoading(false);
    }
  }, []);

  // AI診断取得
  const loadAiDiagnosis = useCallback(
    async (targetStock: StockItem, force = false) => {
      setIsAiLoading(true);
      setAiError(null);
      try {
        const res = await fetchAiDiagnosis(targetStock, force);
        if (res && res.success) {
          setAiData(res);
        } else {
          setAiError('未生成（毎週土曜日のバッチ処理で自動生成されます）');
        }
      } catch (err: any) {
        setAiError('未生成（毎週土曜日のバッチ処理で自動生成されます）');
      } finally {
        setIsAiLoading(false);
      }
    },
    []
  );

  // 銘柄が切り替わったときにチャートとAI診断を読み込み
  useEffect(() => {
    if (!stock) {
      setChartData(null);
      setAiData(null);
      setAiError(null);
      return;
    }
    loadChart(stock.code);
    loadAiDiagnosis(stock, false);
  }, [stock, loadChart, loadAiDiagnosis]);

  if (!stock) return null;

  // ChatGPTに相談するURLを生成（AI診断サマリーは省き、財務指標中心のシンプルな依頼文）
  const chatGptUrl = createChatGptConsultUrl(stock);

  const renderHighlightedText = (text?: string | null) => {
    if (!text) return null;
    const segments = splitTextBySearchQuery(text, searchQuery);
    if (segments.length <= 1 && !segments[0]?.matched) {
      return text;
    }
    return segments.map((seg, idx) =>
      seg.matched ? (
        <mark
          key={idx}
          className="bg-[#365314] text-[#fef08a] rounded px-0.5 font-semibold"
        >
          {seg.text}
        </mark>
      ) : (
        <React.Fragment key={idx}>{seg.text}</React.Fragment>
      )
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-4 bg-black/80 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-[#16221c] rounded-xl sm:rounded-2xl max-w-[540px] w-full shadow-2xl border border-[#273a2f] overflow-hidden animate-in fade-in zoom-in-95 duration-150 text-[#e3ece6] flex flex-col my-auto max-h-[96vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Card Header: 銘柄情報・在籍バッジ・株価 */}
        <div className="px-2.5 py-2.5 sm:px-4 sm:py-3 bg-[#18261f] border-b border-[#24372c]">
          <div className="flex items-start justify-between gap-2 mb-1.5">
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-[#101813] text-[#86efac] border border-[#273a2f]">
                  {stock.code}
                </span>
                {stock.category === 'wariyasu' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold ${
                      stock.stayDays != null && Math.abs(stock.stayDays) === 1
                        ? 'bg-[#182813] text-[#bef264] border border-[#365322]'
                        : 'bg-[#14261d] text-[#86efac] border border-[#274533]'
                    }`}
                  >
                    割安{stock.stayDays != null ? `${Math.abs(stock.stayDays)}日` : ''}
                  </span>
                )}
                {stock.category === 'shokaku' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold ${
                      stock.stayDays != null && Math.abs(stock.stayDays) === 1
                        ? 'bg-[#182813] text-[#bef264] border border-[#365322]'
                        : 'bg-[#2a2614] text-[#fde047] border border-[#52451c]'
                    }`}
                  >
                    昇格{stock.stayDays != null ? `${Math.abs(stock.stayDays)}日` : ''}
                  </span>
                )}
                {stock.category === 'sotsugyo' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold ${
                      stock.stayDays != null && Math.abs(stock.stayDays) === 1
                        ? 'bg-[#182813] text-[#bef264] border border-[#365322]'
                        : 'bg-[#2b1725] text-[#f472b6] border border-[#542347]'
                    }`}
                  >
                    卒業{stock.stayDays != null ? ` ${Math.abs(stock.stayDays)}日` : ''}（1年追跡）
                  </span>
                )}
                {stock.category === 'datsuraku' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold ${
                      stock.stayDays != null && Math.abs(stock.stayDays) === 1
                        ? 'bg-[#182813] text-[#bef264] border border-[#365322]'
                        : 'bg-[#22182c] text-[#c084fc] border border-[#482d5e]'
                    }`}
                  >
                    脱落{stock.stayDays != null ? ` ${Math.abs(stock.stayDays)}日` : ''}（1年追跡）
                  </span>
                )}
                {/* Legacy fallback */}
                {stock.category === 'tennyu' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold ${
                      stock.stayDays != null && Math.abs(stock.stayDays) === 1
                        ? 'bg-[#182813] text-[#bef264] border border-[#365322]'
                        : 'bg-[#13232b] text-[#7dd3fc] border border-[#213f4e]'
                    }`}
                  >
                    割安{stock.stayDays}日
                  </span>
                )}
              </div>
              <h2 className="font-bold text-[#f0f5f2] text-base sm:text-lg tracking-tight truncate max-w-[280px] sm:max-w-none mt-1">
                {stock.name}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="text-right">
                <div className="font-bold text-[#f0f5f2] text-base sm:text-lg font-mono">
                  {stock.close != null ? `${stock.close.toLocaleString()}円` : '-'}
                </div>
                <div
                  className={`text-xs font-semibold text-right flex items-center justify-end gap-0.5 ${
                    (stock.change || 0) > 0
                      ? 'text-[#4ade80]'
                      : (stock.change || 0) < 0
                      ? 'text-[#f87171]'
                      : 'text-[#8ba295]'
                  }`}
                >
                  {(stock.change || 0) > 0 ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : (stock.change || 0) < 0 ? (
                    <TrendingDown className="w-3 h-3" />
                  ) : null}
                  <span>
                    {stock.change != null
                      ? `${stock.change > 0 ? '+' : ''}${stock.change.toFixed(2)}%`
                      : '-'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#749182] hover:text-[#f0f5f2] hover:bg-[#25392e] transition-colors ml-0.5"
                aria-label="閉じる"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 主要指標を2行配置（良い値からパッとしない値への文字色グラデーション適用） */}
          {(() => {
            const dyStyle = getStockMetricStyle('dividend_yield', stock, metricRanks);
            const pbrStyle = getStockMetricStyle('pbr', stock, metricRanks);
            const perStyle = getStockMetricStyle('per', stock, metricRanks);
            const roeStyle = getStockMetricStyle('roe', stock, metricRanks);
            const eqStyle = getStockMetricStyle('equity_ratio', stock, metricRanks);

            const marketCapStyle = getStockMetricStyle('market_cap', stock, metricRanks);
            const payoutStyle = getStockMetricStyle('payout_ratio', stock, metricRanks);
            const ebitdaStyle = getStockMetricStyle('ebitda_growth', stock, metricRanks);
            const revGrowthStyle = getStockMetricStyle('total_revenue_yoy_growth_fq', stock, metricRanks);
            const netIncGrowthStyle = getStockMetricStyle('net_income_yoy_growth_fq', stock, metricRanks);

            return (
              <div className="space-y-1 mt-2">
                {/* 1行目: 配当, PBR, PER, ROE, 資本 */}
                <div className="grid grid-cols-5 gap-0.5 sm:gap-1 text-center bg-[#101813] rounded-lg p-1.5 border border-[#223329] font-mono text-xs whitespace-nowrap">
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">配当</span>
                    <span style={dyStyle} className="text-[11px] sm:text-xs">
                      {stock.dividend_yield != null ? `${stock.dividend_yield.toFixed(2)}%` : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">PBR</span>
                    <span style={pbrStyle} className="text-[11px] sm:text-xs">
                      {stock.pbr != null ? `${stock.pbr.toFixed(2)}倍` : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">PER</span>
                    <span style={perStyle} className="text-[11px] sm:text-xs">
                      {stock.per != null ? `${stock.per.toFixed(2)}倍` : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">ROE</span>
                    <span style={roeStyle} className="text-[11px] sm:text-xs">
                      {stock.roe != null ? `${stock.roe.toFixed(2)}%` : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">資本</span>
                    <span style={eqStyle} className="text-[11px] sm:text-xs">
                      {stock.equity_ratio != null ? `${stock.equity_ratio.toFixed(0)}%` : '-'}
                    </span>
                  </div>
                </div>

                {/* 2行目: 時価総額, 配当性向, EBITDA成長, 売上高成長, 純利益成長 */}
                <div className="grid grid-cols-5 gap-0.5 sm:gap-1 text-center bg-[#101813] rounded-lg p-1.5 border border-[#223329] font-mono text-xs whitespace-nowrap">
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">時価総額</span>
                    <span style={marketCapStyle} className="text-[11px] sm:text-xs">
                      {stock.market_cap != null ? `${stock.market_cap.toLocaleString()}億` : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">配当性向</span>
                    <span style={payoutStyle} className="text-[11px] sm:text-xs">
                      {stock.payout_ratio != null ? `${stock.payout_ratio.toFixed(1)}%` : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">EBITDA成長</span>
                    <span style={ebitdaStyle} className="text-[11px] sm:text-xs">
                      {stock.ebitda_growth != null
                        ? `${stock.ebitda_growth > 0 ? '+' : ''}${stock.ebitda_growth.toFixed(1)}%`
                        : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">売上高成長</span>
                    <span style={revGrowthStyle} className="text-[11px] sm:text-xs">
                      {stock.total_revenue_yoy_growth_fq != null
                        ? `${stock.total_revenue_yoy_growth_fq > 0 ? '+' : ''}${stock.total_revenue_yoy_growth_fq.toFixed(1)}%`
                        : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#8ea899] font-sans block">純利益成長</span>
                    <span style={netIncGrowthStyle} className="text-[11px] sm:text-xs">
                      {stock.net_income_yoy_growth_fq != null
                        ? `${stock.net_income_yoy_growth_fq > 0 ? '+' : ''}${stock.net_income_yoy_growth_fq.toFixed(1)}%`
                        : '-'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 卒業生バナー（卒業日・卒業理由・卒業時株価・リターン、1年追跡） */}
          {stock.category === 'sotsugyo' && (
            <div className="bg-[#2a1624] border border-[#6b2554] rounded-lg p-2 sm:p-2.5 mt-2 text-xs">
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1 font-bold text-[#f472b6] truncate min-w-0">
                  <span className="shrink-0">卒業生データ（1年追跡中）</span>
                  {stock.graduationDate && (
                    <span className="font-mono font-normal text-[#fbcfe8] text-[11px] shrink-0">
                      （卒業日:{stock.graduationDate}）
                    </span>
                  )}
                </div>
                {stock.graduationReturn != null && (
                  <span
                    className={`font-mono font-bold shrink-0 text-right ${
                      stock.graduationReturn >= 0 ? 'text-[#4ade80]' : 'text-[#f87171]'
                    }`}
                  >
                    卒業後: {stock.graduationReturn > 0 ? '+' : ''}
                    {stock.graduationReturn.toFixed(2)}%
                  </span>
                )}
              </div>
              {stock.graduationReason && (
                <div className="text-[#fbcfe8] text-[11px] leading-relaxed">
                  <span className="text-[#f9a8d4] font-semibold">卒業理由: </span>
                  {stock.graduationReason}
                </div>
              )}
            </div>
          )}

          {/* 脱落者バナー（脱落日・脱落理由・脱落時株価・リターン、1年追跡） */}
          {stock.category === 'datsuraku' && (
            <div className="bg-[#241a2e] border border-[#542d6b] rounded-lg p-2 sm:p-2.5 mt-2 text-xs">
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1 font-bold text-[#c084fc] truncate min-w-0">
                  <span className="shrink-0">脱落者データ（1年追跡中）</span>
                  {(stock.dropoutDate || stock.graduationDate) && (
                    <span className="font-mono font-normal text-[#e9d5ff] text-[11px] shrink-0">
                      （脱落日:{stock.dropoutDate || stock.graduationDate}）
                    </span>
                  )}
                </div>
                {(stock.dropoutReturn != null || stock.graduationReturn != null) && (
                  <span
                    className={`font-mono font-bold shrink-0 text-right ${
                      (stock.dropoutReturn ?? stock.graduationReturn ?? 0) >= 0 ? 'text-[#4ade80]' : 'text-[#f87171]'
                    }`}
                  >
                    脱落後: {(stock.dropoutReturn ?? stock.graduationReturn ?? 0) > 0 ? '+' : ''}
                    {(stock.dropoutReturn ?? stock.graduationReturn ?? 0).toFixed(2)}%
                  </span>
                )}
              </div>
              {(stock.dropoutReason || stock.graduationReason) && (
                <div className="text-[#e9d5ff] text-[11px] leading-relaxed">
                  <span className="text-[#d8b4fe] font-semibold">脱落理由: </span>
                  {stock.dropoutReason || stock.graduationReason}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Body: 6ヶ月チャート ＋ 毎週土曜 Ai診断 ＋ アクションボタン */}
        <div className="p-2 sm:p-3.5 space-y-2.5 overflow-y-auto flex-1">
          {/* 1. Yahoo!ファイナンス風 6ヶ月チャート */}
          <div>
            <ErrorBoundary fallbackTitle="チャートデータの描画に失敗しました" onReset={() => loadChart(stock.code)}>
              <StockMiniChart
                chartData={chartData}
                isLoading={isChartLoading}
                onRefresh={() => loadChart(stock.code)}
                code={stock.code}
              />
            </ErrorBoundary>
          </div>

          {/* 2. 毎週土曜 Ai診断 セクション */}
          <div className="bg-[#121c16] rounded-xl p-2.5 sm:p-3.5 border border-[#24372c]">
            {/* AI Header */}
            <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-[#1f2f25]">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-md bg-gradient-to-br from-[#10b981] to-[#059669] flex items-center justify-center shadow-xs shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-white" />
                </div>
                <div>
                  <span className="text-sm sm:text-base font-bold text-[#f0f5f2] block leading-tight">
                    AIバリュースコープ
                  </span>
                  <span className="text-[11px] text-[#718f80] flex items-center gap-1 font-mono mt-0.5">
                    <Calendar className="w-3 h-3 text-[#34d399]" />
                    <span>毎週土曜 AI診断</span>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#182a20] text-[#86efac] border border-[#274433] font-medium">
                  gemini 3.5
                </span>
                <button
                  type="button"
                  onClick={() => loadAiDiagnosis(stock, true)}
                  disabled={isAiLoading}
                  title="最新データで再診断（または最新キャッシュ再読込）"
                  className="p-1 rounded text-[#719080] hover:text-[#f0f5f2] hover:bg-[#1f3127] transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isAiLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* AI Content */}
            {isAiLoading && (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-[#80a492]">
                <RefreshCw className="w-5 h-5 animate-spin text-[#10b981]" />
                <span>gemini 3.5 で診断中...</span>
              </div>
            )}

            {aiError && !isAiLoading && (
              <div className="p-3 rounded-lg bg-[#14231b] border border-[#234232] text-xs text-[#a3c9b3] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#34d399] shrink-0" />
                  <span>{aiError}</span>
                </div>
                <a
                  href={chatGptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] px-2 py-1 rounded bg-[#10b981]/20 hover:bg-[#10b981]/30 text-[#86efac] border border-[#10b981]/30 font-medium whitespace-nowrap shrink-0 transition-colors"
                >
                  ChatGPTで即時分析 ↗
                </a>
              </div>
            )}

            {!isAiLoading && aiData && (
              <div className="space-y-2.5">
                {/* 事業特色 */}
                <div className="p-2.5 sm:p-3 rounded-lg bg-[#18261e] border border-[#273d30]">
                  <div className="text-xs font-bold text-[#86efac] flex items-center gap-1.5 mb-1">
                    <Building2 className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
                    <span>事業特色</span>
                  </div>
                  <p className="text-[#f0f7f2] font-medium text-[13px] sm:text-sm leading-relaxed">
                    {renderHighlightedText(aiData.diagnosis.business_summary)}
                  </p>
                </div>

                {/* なぜ今安く放置されているのか */}
                <div className="p-2.5 sm:p-3 rounded-lg bg-[#18261e] border border-[#273d30]">
                  <div className="text-xs font-bold text-[#fde047] flex items-center gap-1.5 mb-1">
                    <PieChart className="w-3.5 h-3.5 text-[#facc15] shrink-0" />
                    <span>なぜ今安く放置されているのか</span>
                  </div>
                  <p className="text-[#e2eee7] text-[13px] sm:text-sm leading-relaxed">
                    {renderHighlightedText(aiData.diagnosis.undervalued_reason || aiData.diagnosis.valuation_appeal)}
                  </p>
                </div>

                {/* 配当・利益の継続性チェック */}
                <div className="p-2.5 sm:p-3 rounded-lg bg-[#18261e] border border-[#273d30]">
                  <div className="text-xs font-bold text-[#67e8f9] flex items-center gap-1.5 mb-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#22d3ee] shrink-0" />
                    <span>配当・利益の継続性チェック</span>
                  </div>
                  <p className="text-[#e2eee7] text-[13px] sm:text-sm leading-relaxed">
                    {renderHighlightedText(aiData.diagnosis.dividend_sustainability || aiData.diagnosis.contrarian_appeal)}
                  </p>
                </div>

                {/* 再評価シナリオ */}
                <div className="p-2.5 sm:p-3 rounded-lg bg-[#18261e] border border-[#273d30]">
                  <div className="text-xs font-bold text-[#c084fc] flex items-center gap-1.5 mb-1">
                    <Zap className="w-3.5 h-3.5 text-[#a855f7] shrink-0" />
                    <span>再評価シナリオ</span>
                  </div>
                  <p className="text-[#e2eee7] text-[13px] sm:text-sm leading-relaxed">
                    {renderHighlightedText(aiData.diagnosis.revaluation_scenario || aiData.diagnosis.catalyst)}
                  </p>
                </div>

                {/* 最大リスク */}
                <div className="p-2.5 sm:p-3 rounded-lg bg-[#241a1a] border border-[#482828]">
                  <div className="text-xs font-bold text-[#f87171] flex items-center gap-1.5 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />
                    <span>最大リスク</span>
                  </div>
                  <p className="text-[#fce7e7] text-[13px] sm:text-sm leading-relaxed">
                    {renderHighlightedText(aiData.diagnosis.max_risk || aiData.diagnosis.risks)}
                  </p>
                </div>

                {/* 診断日メタ情報 */}
                <div className="flex items-center justify-between text-[11px] text-[#698877] pt-1 px-1 font-mono">
                  <span>診断日: {aiData.diagnosedDateLabel}</span>
                  <span>{aiData.nextDiagnosisLabel}</span>
                </div>
              </div>
            )}
          </div>

          {/* スクロール最下部アクション（ChatGPTに相談 ＆ Y!finance / 株探 / 閉じる） */}
          <div className="pt-2 flex flex-col gap-2 pb-1">
            {/* ChatGPTに相談ボタン */}
            <a
              href={chatGptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#10a37f] via-[#0d9488] to-[#047857] hover:from-[#0fa680] hover:to-[#059669] text-white text-xs font-bold shadow-md hover:shadow-lg flex items-center justify-center gap-2 transition-all active:scale-[0.99] border border-[#22c55e]/30 group"
            >
              <MessageSquareShare className="w-3.5 h-3.5 text-white group-hover:rotate-6 transition-transform" />
              <span>ChatGPTに相談</span>
              <ExternalLink className="w-3 h-3 text-white/80 ml-auto" />
            </a>

            {/* 1行アクションボタン（Y!finance / ×閉じる / みんかぶ） */}
            <div className="grid grid-cols-3 gap-2">
              <a
                href={`https://finance.yahoo.co.jp/quote/${stock.code}.T`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 rounded-lg bg-[#18261e] border border-[#273d30] hover:border-[#3d5948] hover:bg-[#203328] text-[#9fc7b0] hover:text-[#f0f5f2] text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
              >
                <span>Y!finance</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
              <button
                type="button"
                onClick={onClose}
                className="py-2 px-2 rounded-lg bg-[#18261e] border border-[#273d30] hover:border-[#3d5948] hover:bg-[#203328] text-[#9fc7b0] hover:text-[#f0f5f2] text-xs font-medium flex items-center justify-center transition-colors whitespace-nowrap"
                aria-label="閉じる"
                title="閉じる"
              >
                <X className="w-4 h-4" />
              </button>
              <a
                href={`https://minkabu.jp/stock/${stock.code}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 rounded-lg bg-[#18261e] border border-[#273d30] hover:border-[#3d5948] hover:bg-[#203328] text-[#9fc7b0] hover:text-[#f0f5f2] text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
              >
                <span>みんかぶ</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
