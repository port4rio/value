import type { DailySnapshot, StockAiDiagnosis, StockRecord } from '../types/stock';
import { getEarningsUpdatedCodesForDate } from '../utils/aiDiagnosis';

interface DailyHistoryViewProps {
  history: DailySnapshot[];
  stocksByCode: Record<string, StockRecord>;
  diagnosesByCode: Record<string, StockAiDiagnosis>;
  onSelectStock: (stock: StockRecord) => void;
}

function ChangedStocksList({
  snap,
  earningsCodes,
  stocksByCode,
  onSelectStock,
}: {
  snap: DailySnapshot;
  earningsCodes: string[];
  stocksByCode: Record<string, StockRecord>;
  onSelectStock: (stock: StockRecord) => void;
}) {
  if (
    earningsCodes.length === 0 &&
    snap.graduated.length === 0 &&
    snap.newEntrants.length === 0
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-x-2.5 gap-y-1">
      {earningsCodes.slice(0, 5).map((code) => {
        const st = stocksByCode[code];
        return st ? (
          <button
            key={`earn-${code}`}
            type="button"
            onClick={() => onSelectStock(st)}
            className="text-[#bef264] hover:underline font-mono whitespace-nowrap cursor-pointer text-left"
          >
            決算:{code} {st.name}
          </button>
        ) : (
          <span key={`earn-${code}`} className="font-mono text-[#bef264] whitespace-nowrap">
            決算:{code}
          </span>
        );
      })}
      {earningsCodes.length > 5 && (
        <span className="text-[#739484] font-mono whitespace-nowrap">
          ほか決算{earningsCodes.length - 5}社
        </span>
      )}
      {snap.graduated.slice(0, 5).map((code) => {
        const st = stocksByCode[code];
        return st ? (
          <button
            key={`grad-${code}`}
            type="button"
            onClick={() => onSelectStock(st)}
            className="text-[#fbbf24] hover:underline font-mono whitespace-nowrap cursor-pointer text-left"
          >
            卒業:{code} {st.name}
          </button>
        ) : (
          <span key={`grad-${code}`} className="font-mono text-[#fbbf24] whitespace-nowrap">
            卒業:{code}
          </span>
        );
      })}
      {snap.newEntrants.slice(0, 5).map((code) => {
        const st = stocksByCode[code];
        return st ? (
          <button
            key={`new-${code}`}
            type="button"
            onClick={() => onSelectStock(st)}
            className="text-[#4ade80] hover:underline font-mono whitespace-nowrap cursor-pointer text-left"
          >
            +{code} {st.name}
          </button>
        ) : (
          <span key={`new-${code}`} className="font-mono text-[#4ade80] whitespace-nowrap">
            +{code}
          </span>
        );
      })}
      {snap.newEntrants.length > 5 && (
        <span className="text-[#739484] font-mono whitespace-nowrap">
          ほか{snap.newEntrants.length - 5}社
        </span>
      )}
    </div>
  );
}

export function DailyHistoryView({
  history,
  stocksByCode,
  diagnosesByCode,
  onSelectStock,
}: DailyHistoryViewProps) {
  const rows = history.map((snap) => ({
    snap,
    earningsCodes: getEarningsUpdatedCodesForDate(
      snap.date,
      diagnosesByCode,
      snap.earningsUpdated,
    ),
  }));

  return (
    <div className="max-w-5xl mx-auto p-3 sm:p-4 lg:p-6">
      <div className="mb-4">
        <h1 className="text-base font-bold text-[#f8fafc]">出席簿</h1>
        <p className="text-xs text-[#8fb09f] mt-1">
          毎日記録されたスクリーニング結果の増減（決算更新・新規入学・再入学・卒業・1年追跡満了）の履歴です。
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="bg-[#102219] border border-[#1f3d2f] rounded-lg p-8 text-center text-xs text-[#8fb09f]">
          出席簿の記録がまだありません。
        </div>
      ) : (
        <>
          {/* Mobile card layout: all counts and changed stocks fit without horizontal clipping */}
          <div className="md:hidden space-y-2">
            {rows.map(({ snap, earningsCodes }) => {
              const hasChanges =
                earningsCodes.length > 0 ||
                snap.graduated.length > 0 ||
                snap.newEntrants.length > 0;
              return (
                <article
                  key={`m-${snap.date}`}
                  className="bg-[#0e1e16] border border-[#1d392c] rounded-lg px-3 py-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] font-semibold text-[#f1f5f9]">
                      {snap.date}
                    </span>
                    <div className="flex items-center gap-1.5 font-mono text-[13px] whitespace-nowrap">
                      <span
                        className={
                          earningsCodes.length > 0
                            ? 'font-semibold text-[#bef264]'
                            : 'text-[#7ea18f]'
                        }
                      >
                        決算 {earningsCodes.length}
                      </span>
                      <span className="text-[#456656]">/</span>
                      <span className="font-medium text-[#e6efe9]">
                        現役 {snap.activeCount}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-1 pt-1.5 border-t border-[#173024] text-center font-mono text-[12px]">
                    <div>
                      <div className="text-[10px] text-[#7ea18f]">新規</div>
                      <div className="text-[#4ade80] mt-0.5">+{snap.newEntrants.length}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7ea18f]">再入学</div>
                      <div className="text-[#a3e635] mt-0.5">{snap.reEntrants.length}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7ea18f]">卒業</div>
                      <div className="text-[#fbbf24] mt-0.5">{snap.graduated.length}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7ea18f]">追跡中</div>
                      <div className="text-[#c7d9cf] mt-0.5">{snap.alumniCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7ea18f]">1年満了</div>
                      <div className="text-[#7ea18f] mt-0.5">{snap.expiredCount}</div>
                    </div>
                  </div>

                  {hasChanges && (
                    <div className="pt-1.5 border-t border-[#173024] text-xs">
                      <ChangedStocksList
                        snap={snap}
                        earningsCodes={earningsCodes}
                        stocksByCode={stocksByCode}
                        onSelectStock={onSelectStock}
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Desktop/tablet table with horizontal scroll safety and constrained wrapping column */}
          <div className="hidden md:block bg-[#0e1e16] border border-[#1d392c] rounded-lg overflow-hidden">
            <div className="overflow-x-auto table-scroll">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#12261c] border-b border-[#214233] text-[#8fb09f]">
                  <tr className="h-9">
                    <th className="px-3 text-left font-semibold whitespace-nowrap">記録日 (JST)</th>
                    <th className="px-3 text-right font-semibold whitespace-nowrap">現役数</th>
                    <th className="px-3 text-right font-semibold whitespace-nowrap">決算</th>
                    <th className="px-3 text-right font-semibold whitespace-nowrap">新規</th>
                    <th className="px-3 text-right font-semibold whitespace-nowrap">再入学</th>
                    <th className="px-3 text-right font-semibold whitespace-nowrap">卒業</th>
                    <th className="px-3 text-right font-semibold whitespace-nowrap">卒業生追跡中</th>
                    <th className="px-3 text-right font-semibold whitespace-nowrap">1年満了</th>
                    <th className="px-3 text-left font-semibold whitespace-nowrap">主な変動銘柄</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#173024]">
                  {rows.map(({ snap, earningsCodes }) => (
                    <tr key={snap.date} className="hover:bg-[#142a1f] align-top">
                      <td className="px-3 py-2.5 font-mono font-medium text-[#f1f5f9] whitespace-nowrap">
                        {snap.date}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#e6efe9] whitespace-nowrap">
                        {snap.activeCount}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono whitespace-nowrap ${
                          earningsCodes.length > 0
                            ? 'font-semibold text-[#bef264]'
                            : 'text-[#7ea18f]'
                        }`}
                      >
                        {earningsCodes.length}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#4ade80] whitespace-nowrap">
                        +{snap.newEntrants.length}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#a3e635] whitespace-nowrap">
                        {snap.reEntrants.length}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#fbbf24] whitespace-nowrap">
                        {snap.graduated.length}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#c7d9cf] whitespace-nowrap">
                        {snap.alumniCount}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#7ea18f] whitespace-nowrap">
                        {snap.expiredCount}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#9ab7a8] min-w-[200px] max-w-[360px]">
                        <ChangedStocksList
                          snap={snap}
                          earningsCodes={earningsCodes}
                          stocksByCode={stocksByCode}
                          onSelectStock={onSelectStock}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
