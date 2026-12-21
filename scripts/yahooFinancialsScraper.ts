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

export const MAX_TANSHIN_PDF_BYTES = 15 * 1024 * 1024; // 15 MB (safe under Gemini 20 MB inline limit)

const YAHOO_FINANCE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
};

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
 * Parses the latest 決算短信 PDF link from Yahoo! Finance Japan's /quote/{code}.T/financials HTML.
 * Returns null if the stock has no published PDF yet (e.g., newly listed companies such as 641A).
 */
export function parseTanshinLinkFromHtml(html: string): TanshinPdfLink | null {
  const $ = cheerio.load(html);
  let bestTanshin: TanshinPdfLink | null = null;
  let fallbackPdf: TanshinPdfLink | null = null;

  $('a[href]').each((_, el) => {
    const rawHref = ($(el).attr('href') || '').trim();
    if (!rawHref) return;
    if (!/\.pdf(\?|$)/i.test(rawHref)) return;

    let pdfUrl = rawHref;
    if (pdfUrl.startsWith('/')) {
      pdfUrl = `https://finance.yahoo.co.jp${pdfUrl}`;
    } else if (!/^https?:\/\//i.test(pdfUrl)) {
      return;
    }

    const title = $(el).text().replace(/\s+/g, ' ').trim() || '決算短信（PDF）';
    const disclosedDate = extractDisclosureDateFromUrl(pdfUrl);
    const candidate: TanshinPdfLink = { title, pdfUrl, disclosedDate };

    if (/決算短信/.test(title) && !bestTanshin) {
      bestTanshin = candidate;
    } else if (!fallbackPdf && /disclosure/i.test(pdfUrl)) {
      fallbackPdf = candidate;
    }
  });

  return bestTanshin ?? fallbackPdf;
}

export async function fetchLatestTanshinLink(
  code: string,
): Promise<TanshinPdfLink | null> {
  const safeCode = code.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!safeCode) return null;

  const url = `https://finance.yahoo.co.jp/quote/${safeCode}.T/financials`;
  const res = await fetch(url, { headers: YAHOO_FINANCE_HEADERS });
  if (!res.ok) {
    throw new Error(`Yahoo Financials fetch failed (${res.status}) for ${safeCode}`);
  }
  const html = await res.text();
  return parseTanshinLinkFromHtml(html);
}

export async function downloadTanshinPdf(
  link: TanshinPdfLink,
): Promise<TanshinPdfData | null> {
  const res = await fetch(link.pdfUrl, {
    headers: {
      'User-Agent': YAHOO_FINANCE_HEADERS['User-Agent'],
      Accept: 'application/pdf,*/*;q=0.8',
    },
  });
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

export async function fetchLatestTanshinLinksBatch(
  codes: string[],
  concurrency = 4,
): Promise<Record<string, TanshinPdfLink | null>> {
  const results: Record<string, TanshinPdfLink | null> = {};
  let cursor = 0;

  async function worker() {
    while (cursor < codes.length) {
      const idx = cursor;
      cursor += 1;
      const code = codes[idx];
      try {
        results[code] = await fetchLatestTanshinLink(code);
      } catch (err) {
        console.warn(
          `[Tanshin Link] ${code} check failed:`,
          err instanceof Error ? err.message : String(err),
        );
        results[code] = null;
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
