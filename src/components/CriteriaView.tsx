import { ExternalLink } from 'lucide-react';
import { ALUMNI_TRACKING_DAYS, EDINET_SCREENER_URL } from '../utils/screenerLogic';

export function CriteriaView() {
  const rules = [
    { metric: '配当利回り', condition: '3.0% 以上', source: 'EDINET DB抽出 / Yahoo Finance更新' },
    { metric: 'PBR', condition: '1.2倍 以下', source: 'EDINET DB抽出 / Yahoo Finance更新' },
    { metric: 'ROE', condition: '8.0% 以上', source: 'EDINET DB抽出 / Yahoo Finance更新' },
    { metric: '自己資本比率', condition: '48.0% 以上', source: 'EDINET DB' },
    { metric: '並び順・取得上限', condition: '時価総額 降順 / 500件', source: 'EDINET DB' },
  ];

  return (
    <div className="max-w-4xl mx-auto p-4 lg:p-6 space-y-6">
      <div className="bg-[#0e1e16] border border-[#1d392c] rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-base font-bold text-[#f8fafc]">
              スクリーニング抽出条件と追跡ルール
            </h1>
            <p className="text-xs text-[#8fb09f] mt-1">
              EDINET DBのスクリーニング結果を毎日記録し、Yahoo Finance APIで最新株価・指標を更新します。
            </p>
          </div>
          <a
            href={EDINET_SCREENER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#bef264] border border-[#2f5b46] bg-[#13281e] hover:bg-[#1a3729] rounded-md whitespace-nowrap"
          >
            <span>EDINET DB で条件を開く</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <table className="w-full text-xs border border-[#1d392c] rounded-md overflow-hidden">
          <thead className="bg-[#12261c] text-[#8fb09f]">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">指標</th>
              <th className="px-3 py-2 text-left font-semibold">条件</th>
              <th className="px-3 py-2 text-left font-semibold">データソース</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#173024] bg-[#09140f]">
            {rules.map((r) => (
              <tr key={r.metric}>
                <td className="px-3 py-2 font-medium text-[#f1f5f9]">{r.metric}</td>
                <td className="px-3 py-2 font-mono text-[#a3e635]">{r.condition}</td>
                <td className="px-3 py-2 text-[#9ab7a8]">{r.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-[#0e1e16] border border-[#1d392c] rounded-lg p-5 space-y-3 text-xs text-[#b4c8bd] leading-relaxed">
        <h2 className="text-sm font-bold text-[#f8fafc]">
          滞在日数・卒業生（{ALUMNI_TRACKING_DAYS}日追跡）・GitHub Pages 自動運用
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong className="text-[#f1f5f9]">滞在日数</strong>: スクリーニングに初めて登場した日からの連続在籍日数を記録・表示します。
          </li>
          <li>
            <strong className="text-[#f1f5f9]">卒業生の1年追跡</strong>: 翌日以降の記録でスクリーニング条件から外れた銘柄は「卒業生」へ移行し、卒業日の株価を基準として<strong className="text-[#bef264]">{ALUMNI_TRACKING_DAYS}日間</strong>、現在値・前日比・卒業後騰落率・6か月チャートを毎日追跡します。
          </li>
          <li>
            <strong className="text-[#f1f5f9]">Yahoo Finance 更新</strong>: <code className="font-mono bg-[#142a1f] text-[#a3e635] px-1 rounded">yahoo-finance2</code> により現在株価、前日比%、配当利回り、PBR、ROE、6か月日足チャートを取得して最新値へ上書きします。
          </li>
          <li>
            <strong className="text-[#f1f5f9]">GitHub Pages 自動更新</strong>: 同梱の <code className="font-mono bg-[#142a1f] text-[#a3e635] px-1 rounded">.github/workflows/daily-update.yml</code> を有効にすると、平日16:40 JST に自動スクレイピング・JSON保存・GitHub Pagesデプロイが行われます。
          </li>
        </ul>
      </div>
    </div>
  );
}
