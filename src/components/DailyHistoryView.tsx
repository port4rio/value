import type { DailySnapshot, StockRecord } from '../types/stock';

interface DailyHistoryViewProps {
  history: DailySnapshot[];
  stocksByCode: Record<string, StockRecord>;
  onSelectStock: (stock: StockRecord) => void;
}

export function DailyHistoryView({
  history,
  stocksByCode,
  onSelectStock,
}: DailyHistoryViewProps) {
  return (
    <div className="max-w-5xl mx-auto p-4 lg:p-6">
      <div className="mb-4">
        <h1 className="text-base font-bold text-[#f8fafc]">日次記録ログ</h1>
        <p className="text-xs text-[#8fb09f] mt-1">
          毎日記録されたスクリーニング結果の増減（新規入学・再入学・卒業・1年追跡満了）の履歴です。
        </p>
      </div>

      {history.length === 0 ? (
        <div className="bg-[#102219] border border-[#1f3d2f] rounded-lg p-8 text-center text-xs text-[#8fb09f]">
          日次記録がまだありません。
        </div>
      ) : (
        <div className="bg-[#0e1e16] border border-[#1d392c] rounded-lg overflow-hidden">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#12261c] border-b border-[#214233] text-[#8fb09f]">
              <tr className="h-9">
                <th className="px-3 text-left font-semibold">記録日 (JST)</th>
                <th className="px-3 text-right font-semibold">現役数</th>
                <th className="px-3 text-right font-semibold">新規</th>
                <th className="px-3 text-right font-semibold">再入学</th>
                <th className="px-3 text-right font-semibold">卒業</th>
                <th className="px-3 text-right font-semibold">卒業生追跡中</th>
                <th className="px-3 text-right font-semibold">1年満了</th>
                <th className="px-3 text-left font-semibold">主な変動銘柄</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#173024]">
              {history.map((snap) => (
                <tr key={snap.date} className="hover:bg-[#142a1f]">
                  <td className="px-3 py-2.5 font-mono font-medium text-[#f1f5f9] whitespace-nowrap">
                    {snap.date}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#bef264]">
                    {snap.activeCount}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#4ade80]">
                    +{snap.newEntrants.length}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#a3e635]">
                    {snap.reEntrants.length}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#fbbf24]">
                    {snap.graduated.length}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#c7d9cf]">
                    {snap.alumniCount}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#7ea18f]">
                    {snap.expiredCount}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-[#9ab7a8]">
                    <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                      {snap.graduated.slice(0, 5).map((code) => {
                        const st = stocksByCode[code];
                        return st ? (
                          <button
                            key={`grad-${code}`}
                            type="button"
                            onClick={() => onSelectStock(st)}
                            className="text-[#fbbf24] hover:underline font-mono cursor-pointer"
                          >
                            卒業:{code} {st.name}
                          </button>
                        ) : (
                          <span key={`grad-${code}`} className="font-mono text-[#fbbf24]">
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
                            className="text-[#4ade80] hover:underline font-mono cursor-pointer"
                          >
                            +{code} {st.name}
                          </button>
                        ) : (
                          <span key={`new-${code}`} className="font-mono text-[#4ade80]">
                            +{code}
                          </span>
                        );
                      })}
                      {snap.newEntrants.length > 5 && (
                        <span className="text-[#739484] font-mono">
                          ほか{snap.newEntrants.length - 5}社
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
