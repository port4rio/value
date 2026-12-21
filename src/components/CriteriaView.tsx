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
          滞在日数・卒業生（{ALUMNI_TRACKING_DAYS}日追跡）・AI診断・自動更新スケジュール
        </h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-[#f1f5f9]">滞在日数</strong>: スクリーニングに初めて登場した日からの連続在籍日数を記録・表示します（条件を満たして再登場した場合は <code className="font-mono bg-[#142a1f] text-[#a3e635] px-1 rounded">1日</code> から再カウント）。
          </li>
          <li>
            <strong className="text-[#f1f5f9]">卒業生の1年追跡と取得データ</strong>: 翌日以降にスクリーニング条件から外れた銘柄は「卒業生」へ移行し、卒業日から<strong className="text-[#bef264]">{ALUMNI_TRACKING_DAYS}日間</strong>追跡します。卒業後も <code className="font-mono bg-[#142a1f] text-[#a3e635] px-1 rounded">yahoo-finance2</code> により<strong className="text-[#f1f5f9]">現在株価・前日比%・時価総額・配当利回り・PBR・ROE・6か月日足チャート</strong>を毎回更新し、卒業時株価との比較で<strong className="text-[#f1f5f9]">卒業後騰落率</strong>を算出します（自己資本比率・配当性向・予想DOE・EPS成長率・営利成長率・売上推移などの EDINET DB 財務指標は卒業時の値を保持します）。
          </li>
          <li>
            <strong className="text-[#f1f5f9]">AIバリュースコープ（AI診断＋決算短信PDF丸ごと要約）と ChatGPT セカンドオピニオン</strong>: 詳細パネルでは、Yahoo!ファイナンスの直近決算短信PDFをテキスト抽出せずそのまま <strong className="text-[#bef264]">Gemini Helium</strong> → <strong className="text-[#bef264]">Gemini 4 Hydrogen</strong> → <strong className="text-[#bef264]">Gemini 3.5 Flash Lite（思考: low）</strong> → <strong className="text-[#bef264]">Gemini 3.1 Flash Lite（思考: low）</strong> へ渡し、事業特色・直近決算要約（実績/要因/今後/総評）・利益と配当の継続性・割安の理由・今後注目すべき事を自動作成します（未開示・新規上場直後の銘柄は決算要約が空欄になります）。さらに下部の「ChatGPTに相談」ボタンからセカンドオピニオンも得られます。
          </li>
          <li>
            <strong className="text-[#f1f5f9]">自動更新スケジュール（Cloudflare × GitHub Pages）</strong>: Cloudflare Workers の Cron トリガーから GitHub Actions（<code className="font-mono bg-[#142a1f] text-[#a3e635] px-1 rounded">.github/workflows/daily-update.yml</code>）を起動し、JSON保存と GitHub Pages 公開を自動実行しています。
            <ul className="list-disc pl-5 mt-1 space-y-0.5 text-[#9ab7a8]">
              <li><strong className="text-[#e6efe9]">平日 16:20 JST</strong>: EDINET DB スクリーニング、現役・卒業生の Yahoo Finance 更新、新規・再入生銘柄および新しい決算短信が出た銘柄の AI 診断・決算要約更新</li>
              <li><strong className="text-[#e6efe9]">土曜 09:20 JST</strong>: Yahoo Finance 最新データ更新、および新着決算短信・生成から6日以上経過した銘柄の AI 診断・決算要約を再作成</li>
            </ul>
          </li>
        </ul>
      </div>
    </div>
  );
}
