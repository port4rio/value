import * as cheerio from 'cheerio';

export interface TanshinPdfLink {
  title: string;
  pdfUrl: string;
  disclosedDate: string | null; // YYYY-MM-DD
}

export interface TanshinPdfData extends TanshinPdfLink {
  buffer: Buffer;
  sizeBytes: number;
}

export interface TdnetRawItem {
  Tdnet?: {
    id?: string;
    pubdate?: string;
    company_code?: string;
    company_name?: string;
    title?: string;
    document_url?: string;
  };
}

export const MAX_TANSHIN_PDF_BYTES = 15 * 1024 * 1024; // 15 MB (safe under Gemini 20 MB inline limit)

const YAHOO_FINANCE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
};

const YAHOO_CDN_DISCLOSURE_BASE =
  'https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure';
const TDNET_PDF_BASE = 'https://www.release.tdnet.info/inbs';

/**
 * Extracts YYYY-MM-DD disclosure date from Yahoo Finance disclosure PDF URLs.
 * Example: .../disclosure/20261029/20261027556975.pdf -> "2026-10-29"
 */
export function extractDisclosureDateFromUrl(pdfUrl: string): string | null {
  const match = pdfUrl.match(/\/disclosure\/(\d{4})(\d{2})(\d{2})\//);
  if (!match) return null;
  const [, y, m, d] = match;
  return `${y}-${m}-${d}`;
}

/**
 * Converts a TDnet item (pubdate + document_url) into Yahoo static CDN PDF URL
 * and direct TDnet fallback PDF URL.
 * Example: pubdate="2026-10-29 11:10:00", document_url=".../140120261027556975.pdf"
 * -> yahooUrl="https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20261029/20261027556975.pdf"
 */
export function buildPdfUrlsFromTdnet(
  pubdate: string | undefined,
  documentUrl: string | undefined,
): { disclosedDate: string; yahooCdnUrl: string; tdnetPdfUrl: string } | null {
  if (!pubdate || !documentUrl) return null;
  const dateMatch = pubdate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const fileMatch = documentUrl.match(/\/(\d{4})(\d{14})\.pdf/i);
  if (!dateMatch || !fileMatch) return null;

  const [, y, m, d] = dateMatch;
  const [, prefix, docId14] = fileMatch;
  const disclosedDate = `${y}-${m}-${d}`;
  const dateCompact = `${y}${m}${d}`;

  return {
    disclosedDate,
    yahooCdnUrl: `${YAHOO_CDN_DISCLOSURE_BASE}/${dateCompact}/${docId14}.pdf`,
    tdnetPdfUrl: `${TDNET_PDF_BASE}/${prefix}${docId14}.pdf`,
  };
}

export const EXCLUDED_TANSHIN_TITLE_REGEX = /訂正|レビュー|補足|お知らせ/;

/**
 * Picks the best latest 決算短信 PDF candidate from Yanoshin TDnet JSON items.
 * Strictly excludes notices matching 訂正, レビュー, 補足, or お知らせ.
 */
export function selectLatestTanshinFromTdnetItems(
  items: TdnetRawItem[],
): (TanshinPdfLink & { tdnetPdfUrl: string }) | null {
  const candidates: Array<{
    title: string;
    pubdate: string;
    documentUrl: string;
  }> = [];

  for (const entry of items) {
    const t = entry?.Tdnet;
    if (!t?.title || !t.pubdate || !t.document_url) continue;
    if (!/決算短信/.test(t.title)) continue;
    if (EXCLUDED_TANSHIN_TITLE_REGEX.test(t.title)) continue;
    candidates.push({
      title: t.title.replace(/\s+/g, ' ').trim(),
      pubdate: t.pubdate,
      documentUrl: t.document_url,
    });
  }

  const preferred =
    candidates.find(
      (c) => !/説明|監査|サマリー|英文|English/i.test(c.title),
    ) ?? candidates[0];

  if (!preferred) return null;
  const urls = buildPdfUrlsFromTdnet(preferred.pubdate, preferred.documentUrl);
  if (!urls) return null;

  return {
    title: preferred.title,
    pdfUrl: urls.yahooCdnUrl,
    disclosedDate: urls.disclosedDate,
    tdnetPdfUrl: urls.tdnetPdfUrl,
  };
}

/**
 * Parses the latest 決算短信 PDF link from Yahoo! Finance Japan's /quote/{code}.T/financials HTML.
 * Supports both anchor tags and embedded JSON {"title":"...決算短信...","url":"..."} fallback.
 */
export function parseTanshinLinkFromHtml(html: string): TanshinPdfLink | null {
  const $ = cheerio.load(html);
  let bestTanshin: TanshinPdfLink | null = null;
  let fallbackPdf: TanshinPdfLink | null = null;

  $('a[href]').each((_, el) => {
    const rawHref = ($(el).attr('href') || '').trim();
    if (!rawHref) return;
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    const isPdf = /\.pdf(\?|$)/i.test(rawHref);
    if (!isPdf && !(/決算短信/.test(text) && /disclosure/i.test(rawHref))) return;

    let pdfUrl = rawHref;
    if (pdfUrl.startsWith('/')) {
      pdfUrl = `https://finance.yahoo.co.jp${pdfUrl}`;
    } else if (!/^https?:\/\//i.test(pdfUrl)) {
      return;
    }

    const title = text || '決算短信（PDF）';
    if (EXCLUDED_TANSHIN_TITLE_REGEX.test(title)) return;
    const disclosedDate = extractDisclosureDateFromUrl(pdfUrl);
    const candidate: TanshinPdfLink = { title, pdfUrl, disclosedDate };

    if (/決算短信/.test(title) && !bestTanshin) {
      bestTanshin = candidate;
    } else if (!fallbackPdf && /disclosure/i.test(pdfUrl) && isPdf) {
      fallbackPdf = candidate;
    }
  });

  if (bestTanshin) return bestTanshin;

  // Embedded JSON fallback matching {"title":"...決算短信...","url":"..."}
  const jsonRegex =
    /\{[^}]*"title"\s*:\s*"([^"]*決算短信[^"]*)"\s*,\s*"url"\s*:\s*"([^"]+)"[^}]*\}/g;
  let match: RegExpExecArray | null;
  while ((match = jsonRegex.exec(html)) !== null) {
    let title = match[1];
    let href = match[2].replace(/\\\//g, '/');
    try {
      const parsed = JSON.parse(`{"title":"${match[1]}","url":"${match[2]}"}`) as {
        title: string;
        url: string;
      };
      title = parsed.title;
      href = parsed.url;
    } catch {
      // Keep unescaped fallback strings
    }
    const cleanTitle = title.replace(/\s+/g, ' ').trim() || '決算短信（PDF）';
    if (EXCLUDED_TANSHIN_TITLE_REGEX.test(cleanTitle)) continue;
    if (href.startsWith('/')) {
      href = `https://finance.yahoo.co.jp${href}`;
    }
    if (/^https?:\/\//i.test(href) && /\.pdf(\?|$)/i.test(href)) {
      return {
        title: cleanTitle,
        pdfUrl: href,
        disclosedDate: extractDisclosureDateFromUrl(href),
      };
    }
  }

  return fallbackPdf;
}

export const YAHOO_EXCHANGE_SUFFIXES = ['T', 'N', 'S', 'F'] as const;

export type TanshinLookupResult =
  | { status: 'ok'; link: TanshinPdfLink }
  | { status: 'none'; link: null }
  | { status: 'error'; link: null; error: string };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function checkPdfUrlReachable(url: string): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(
      url,
      { method: 'HEAD', headers: YAHOO_FINANCE_HEADERS },
      8000,
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function fetchLatestTanshinFromTdnet(
  safeCode: string,
): Promise<TanshinPdfLink | null> {
  const apiUrl = `https://webapi.yanoshin.jp/webapi/tdnet/list/${safeCode}.json?limit=50`;
  const res = await fetchWithTimeout(apiUrl, { headers: YAHOO_FINANCE_HEADERS }, 15_000);
  if (!res.ok) {
    throw new Error(`TDnet API fetch failed (${res.status}) for ${safeCode}`);
  }
  const data = (await res.json()) as { items?: TdnetRawItem[] };
  const candidate = selectLatestTanshinFromTdnetItems(data?.items ?? []);
  if (!candidate) return null;

  if (await checkPdfUrlReachable(candidate.pdfUrl)) {
    return {
      title: candidate.title,
      pdfUrl: candidate.pdfUrl,
      disclosedDate: candidate.disclosedDate,
    };
  }
  if (await checkPdfUrlReachable(candidate.tdnetPdfUrl)) {
    return {
      title: candidate.title,
      pdfUrl: candidate.tdnetPdfUrl,
      disclosedDate: candidate.disclosedDate,
    };
  }
  return null;
}

async function fetchLatestTanshinFromYahooHtml(
  safeCode: string,
): Promise<TanshinPdfLink | null> {
  for (const suffix of YAHOO_EXCHANGE_SUFFIXES) {
    const url = `https://finance.yahoo.co.jp/quote/${safeCode}.${suffix}/financials`;
    let res = await fetchWithTimeout(url, { headers: YAHOO_FINANCE_HEADERS }, 15_000);
    if (isRetryableHttpStatus(res.status)) {
      await sleep(1000);
      res = await fetchWithTimeout(url, { headers: YAHOO_FINANCE_HEADERS }, 15_000);
    }
    if (res.status === 404) {
      continue;
    }
    if (!res.ok) {
      throw new Error(`Yahoo Financials fetch failed (${res.status}) for ${safeCode}`);
    }
    const html = await res.text();
    return parseTanshinLinkFromHtml(html);
  }
  return null;
}

export async function fetchLatestTanshinLink(
  code: string,
): Promise<TanshinPdfLink | null> {
  const safeCode = code.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!safeCode) return null;

  // Primary: Yanoshin TDnet JSON API -> Yahoo static CDN PDF (avoids /financials 500 throttle)
  let tdnetError: unknown = null;
  try {
    const tdnetLink = await fetchLatestTanshinFromTdnet(safeCode);
    if (tdnetLink) return tdnetLink;
  } catch (err) {
    tdnetError = err;
  }

  // Fallback: Yahoo! Finance Japan /financials HTML (supports older disclosures beyond TDnet's 50-item window)
  try {
    return await fetchLatestTanshinFromYahooHtml(safeCode);
  } catch (yahooErr) {
    if (tdnetError) {
      throw tdnetError;
    }
    throw yahooErr;
  }
}

export async function downloadTanshinPdf(
  link: TanshinPdfLink,
): Promise<TanshinPdfData | null> {
  const res = await fetchWithTimeout(
    link.pdfUrl,
    {
      headers: {
        'User-Agent': YAHOO_FINANCE_HEADERS['User-Agent'],
        Accept: 'application/pdf,*/*;q=0.8',
      },
    },
    25_000,
  );
  if (!res.ok) {
    console.warn(`[Tanshin PDF] download failed (${res.status}): ${link.pdfUrl}`);
    return null;
  }

  const contentLength = Number(res.headers.get('content-length') || '0');
  if (contentLength > MAX_TANSHIN_PDF_BYTES) {
    console.warn(
      `[Tanshin PDF] skipped oversized PDF (${contentLength} bytes): ${link.pdfUrl}`,
    );
    return null;
  }

  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  if (buffer.byteLength < 1024 || buffer.byteLength > MAX_TANSHIN_PDF_BYTES) {
    console.warn(
      `[Tanshin PDF] skipped invalid PDF size (${buffer.byteLength} bytes): ${link.pdfUrl}`,
    );
    return null;
  }

  const magic = buffer.subarray(0, 5).toString('ascii');
  if (magic !== '%PDF-') {
    console.warn(`[Tanshin PDF] skipped non-PDF response: ${link.pdfUrl}`);
    return null;
  }

  return {
    ...link,
    buffer,
    sizeBytes: buffer.byteLength,
  };
}

export async function fetchLatestTanshinPdf(
  code: string,
): Promise<TanshinPdfData | null> {
  const link = await fetchLatestTanshinLink(code);
  if (!link) return null;
  return downloadTanshinPdf(link);
}

export interface TanshinBatchOptions {
  concurrency?: number;
  delayMs?: number;
}

export async function fetchLatestTanshinLinksWithStatus(
  codes: string[],
  options: TanshinBatchOptions = {},
): Promise<Record<string, TanshinLookupResult>> {
  const { concurrency = 2, delayMs = 200 } = options;
  const results: Record<string, TanshinLookupResult> = {};
  let cursor = 0;

  async function worker() {
    while (cursor < codes.length) {
      const idx = cursor;
      cursor += 1;
      const code = codes[idx];
      if (delayMs > 0 && idx > 0) {
        await sleep(delayMs);
      }
      try {
        const link = await fetchLatestTanshinLink(code);
        results[code] = link
          ? { status: 'ok', link }
          : { status: 'none', link: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[Tanshin Link] ${code} check failed: ${message}`);
        results[code] = { status: 'error', link: null, error: message };
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, codes.length)) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

export async function fetchLatestTanshinLinksBatch(
  codes: string[],
  concurrency = 2,
): Promise<Record<string, TanshinPdfLink | null>> {
  const detailed = await fetchLatestTanshinLinksWithStatus(codes, { concurrency });
  const results: Record<string, TanshinPdfLink | null> = {};
  for (const [code, entry] of Object.entries(detailed)) {
    results[code] = entry.link;
  }
  return results;
}
