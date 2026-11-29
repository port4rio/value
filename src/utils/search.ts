import { StockItem } from '../types';

/**
 * 検索用の文字列正規化（全角英数・スペースなどをNFKCで統一し小文字化）
 */
export function normalizeSearchText(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

/**
 * 検索クエリを空白区切りのトークン配列へ分解（AND検索用）
 */
export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeSearchText(query).trim();
  if (!normalized) return [];
  return normalized.split(/\s+/).filter(Boolean);
}

/**
 * AI診断エントリから検索対象の正規化済みテキストを構築
 */
export function buildDiagnosisSearchText(entry: any): string {
  if (!entry) return '';
  const d = entry.diagnosis || entry;
  const parts = [
    d.business_summary,
    d.undervalued_reason || d.valuation_appeal,
    d.dividend_sustainability || d.contrarian_appeal,
    d.revaluation_scenario || d.catalyst,
    d.max_risk || d.risks,
  ].filter((v): v is string => typeof v === 'string' && v.length > 0);

  return normalizeSearchText(parts.join(' '));
}

/**
 * 銘柄（コード・銘柄名・AI診断内容）がすべての検索トークンに一致するか判定
 */
export function matchesStockSearch(
  stock: StockItem,
  tokens: string[],
  normalizedDiagnosisText?: string,
  includeDiagnosis = true
): boolean {
  if (tokens.length === 0) return true;

  const normalizedCode = normalizeSearchText(stock.code || '');
  const normalizedName = normalizeSearchText(stock.name || '');
  const diagText = includeDiagnosis && normalizedDiagnosisText ? normalizedDiagnosisText : '';

  return tokens.every(
    (token) =>
      normalizedCode.includes(token) ||
      normalizedName.includes(token) ||
      (diagText ? diagText.includes(token) : false)
  );
}

/**
 * テキストを検索クエリのトークン（NFKC正規化・大文字小文字無視）で分割し、ハイライト区間を返す
 */
export function splitTextBySearchQuery(
  text: string | undefined | null,
  searchQuery?: string
): Array<{ text: string; matched: boolean }> {
  if (!text) return [];
  const tokens = tokenizeSearchQuery(searchQuery || '');
  if (tokens.length === 0) return [{ text, matched: false }];

  const chars = Array.from(text);
  let normalizedText = '';
  const normIndexToOrigStart: number[] = [];
  const normIndexToOrigEnd: number[] = [];

  let origOffset = 0;
  for (const ch of chars) {
    const origStart = origOffset;
    const origEnd = origOffset + ch.length;
    origOffset = origEnd;

    const normCh = ch.normalize('NFKC').toLowerCase();
    for (let i = 0; i < normCh.length; i++) {
      normalizedText += normCh[i];
      normIndexToOrigStart.push(origStart);
      normIndexToOrigEnd.push(origEnd);
    }
  }

  const intervals: Array<[number, number]> = [];
  for (const token of tokens) {
    if (!token) continue;
    let fromIndex = 0;
    while (fromIndex < normalizedText.length) {
      const idx = normalizedText.indexOf(token, fromIndex);
      if (idx === -1) break;
      const startOrig = normIndexToOrigStart[idx];
      const endOrig = normIndexToOrigEnd[idx + token.length - 1];
      intervals.push([startOrig, endOrig]);
      fromIndex = idx + token.length;
    }
  }

  if (intervals.length === 0) return [{ text, matched: false }];

  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of intervals) {
    if (merged.length === 0 || s > merged[merged.length - 1][1]) {
      merged.push([s, e]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    }
  }

  const result: Array<{ text: string; matched: boolean }> = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    if (cursor < s) {
      result.push({ text: text.slice(cursor, s), matched: false });
    }
    result.push({ text: text.slice(s, e), matched: true });
    cursor = e;
  }
  if (cursor < text.length) {
    result.push({ text: text.slice(cursor), matched: false });
  }

  return result;
}

