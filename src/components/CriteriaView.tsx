import { ExternalLink } from 'lucide-react';
import { EDINET_SCREENER_URL } from '../utils/screenerLogic';

export function CriteriaView() {
  const rules = [
    { metric: '配当利回り', condition: '3.0% 以上', source: 'EDINET DB抽出 / Yahoo Finance更新' },
    { metric: 'PBR', condition: '1.2倍 以下', source: 'EDINET DB抽出 / Yahoo Finance更新' },
    { metric: 'ROE', condition: '8.0% 以上', source: 'EDINET DB抽出 / Yahoo Finance更新' },
    { metric: '自己資本比率', condition: '48.0% 以上', source: 'EDINET DB' },
    { metric: '並び・取得上限', condition: '時価総額 降順 / 500件', source: 'EDINET DB' },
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

      <div className="bg-[#0e1e16] border border-[#1d392c] rounded-lg p-5 space-y-5 text-xs text-[#b4c8bd] leading-relaxed">
        <div className="space-y-2.5">
          <h2 className="text-sm font-bold text-[#f8fafc]">
            各機能と情報の扱い方
          </h2>
          <ol className="space-y-1.5 text-[13px] text-[#cfe0d7]">
            <li>
              <span className="text-[#a3e635] font-semibold mr-1.5">①</span>
              <strong className="text-[#f1f5f9]">EDINET DB</strong>：割安高配当株をスクリーニング（年1回の有価証券報告書ベース）
            </li>
            <li>
              <span className="text-[#a3e635] font-semibold mr-1.5">②</span>
              <strong className="text-[#f1f5f9]">yahoo-finance2</strong>：最新の指標に更新（直近4四半期ベース。※日米の計算式の違いや遅延あり）
            </li>
            <li>
              <span className="text-[#a3e635] font-semibold mr-1.5">③</span>
              <strong className="text-[#f1f5f9]">直近の決算短信</strong>：最新の数値と定性情報を取得
            </li>
            <li>
              <span className="text-[#a3e635] font-semibold mr-1.5">④</span>
              <strong className="text-[#f1f5f9]">Gemini最新AIモデル</strong>：豊富な知識と決算内容から診断書を作成。ChatGPTに相談も可能
            </li>
            <li>
              <span className="text-[#a3e635] font-semibold mr-1.5">⑤</span>
              <strong className="text-[#f1f5f9]">滞在日数を記録</strong>：ずっと割安なままのバリュートラップでないか見守る
            </li>
            <li>
              <span className="text-[#a3e635] font-semibold mr-1.5">⑥</span>
              <strong className="text-[#f1f5f9]">卒業後も1年追跡</strong>：スクリーニング条件から外れた好調銘柄も見逃さない
            </li>
          </ol>
        </div>

        <div className="pt-4 border-t border-[#1d392c] space-y-2.5 text-[13px] text-[#cfe0d7]">
          <p className="font-semibold text-[#f8fafc]">
            EDINET値とY!finance値が乖離している時は、決算短信の営業利益などに注意。
          </p>
          <p className="text-[#b4c8bd]">
            年1回の有価証券報告書発行時から直近4四半期までの間に、業績が好転・悪化している可能性がある。
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong className="text-[#f1f5f9]">本業の稼ぐ力</strong>: 営業利益は前年同期比でプラスかマイナスか？減収減益・減益なら ⇒ <strong className="text-[#fb7185] whitespace-nowrap">真の悪化</strong>
            </li>
            <li>
              <strong className="text-[#f1f5f9]">一過性要因の有無</strong>: 営業利益は堅調なのに純利益だけが落ちている場合、減損損失や投資有価証券売却損などの特別損失が原因 ⇒ <strong className="text-[#fbbf24] whitespace-nowrap">一時的なノイズ</strong>
            </li>
            <li>
              <strong className="text-[#f1f5f9]">通期見通しの変化</strong>: 通期の純利益予想が下方修正されているか？修正がなければ ⇒ <strong className="text-[#a3e635] whitespace-nowrap">季節性や下期偏重の可能性</strong>
            </li>
          </ul>
        </div>

        <div className="pt-4 border-t border-[#1d392c] text-xs text-[#8fb09f] leading-relaxed">
          <p>※当サイトの情報は参考であり投資の最終判断は自己責任でお願いします。</p>
          <p className="pl-3">取得している指標・AI要約等の正確性は保証されません。</p>
        </div>
      </div>
    </div>
  );
}
