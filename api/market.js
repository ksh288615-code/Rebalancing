// ============================================================================
// [덮어쓰기 통합본] api/market.js
// - 기존 시세·RSI·다중 지수/환율/야간선물/시간외/공포탐욕 응답 구조 유지
// - 국내(KR) / 해외(US) 바이오 종목 이슈 사유(issueCategory, issueReason, issueUpdatedAt) 자동 부착
// ============================================================================

const BIO_TAGS = {
  CLINICAL:   '임상 결과/진행',
  REGULATORY: 'FDA·식약처 허가/심사',
  FINANCING:  '유상증자·전환사채·자금조달',
  DEAL:       '기술이전·파트너십·M&A',
  GENERAL:    '공시·시장 이슈'
};

function isDomesticTicker(ticker = '', name = '') {
  const code = String(ticker).trim();
  if (/^\d{6}(\.(KS|KQ))?$/i.test(code)) return true;
  return /[가-힣]/.test(String(name));
}

function isBiotechAsset(item = {}) {
  if (item?.volType === 'BIOTECH') return true;
  const text = `${item?.ticker || ''} ${item?.symbol || ''} ${item?.name || ''} ${item?.sector || ''}`.toUpperCase();
  return /(BIO|BIOTECH|PHARMA|THERAPEUTICS|MRNA|LLY|VRTX|XBI|IBB|바이오|제약|헬스케어|신약)/.test(text);
}

function classifyBioHeadline(headline = '') {
  const h = String(headline).toLowerCase();
  if (/임상|phase|trial|데이터|평가지표|top-?line|cohort/.test(h)) {
    return { category: 'CLINICAL', label: BIO_TAGS.CLINICAL };
  }
  if (/fda|식약처|승인|심사|보류|crl|허가|bla|nda|pdufa/.test(h)) {
    return { category: 'REGULATORY', label: BIO_TAGS.REGULATORY };
  }
  if (/유상증자|전환사채|cb|bw|공모|희석|offering|dilution|자금/.test(h)) {
    return { category: 'FINANCING', label: BIO_TAGS.FINANCING };
  }
  if (/기술이전|라이선스|파트너십|m&a|인수|계약|licensing|deal/.test(h)) {
    return { category: 'DEAL', label: BIO_TAGS.DEAL };
  }
  return { category: 'GENERAL', label: BIO_TAGS.GENERAL };
}

function calculateRsi(closes = [], period = 14) {
  if (!Array.isArray(closes) || closes.length <= period) return 50;
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = ((avgGain * (period - 1)) + gain) / period;
    avgLoss = ((avgLoss * (period - 1)) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - (100 / (1 + rs))).toFixed(1));
}

async function fetchYahooSeries(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`Chart HTTP ${res.status}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error('Empty chart result');

  const meta = result.meta || {};
  const closes = (result.indicators?.quote?.[0]?.close || []).filter((v) => typeof v === 'number' && !Number.isNaN(v));
  const price = Number(meta.regularMarketPrice ?? closes[closes.length - 1] ?? 0);
  const prevClose = Number(meta.chartPreviousClose ?? closes[closes.length - 2] ?? price);
  const changePct = prevClose > 0 ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0;
  const rsi = calculateRsi(closes, 14);

  return {
    symbol: meta.symbol || symbol,
    price,
    changePct,
    rsi,
    preMarketPrice: meta.preMarketPrice ?? null,
    postMarketPrice: meta.postMarketPrice ?? null,
    currency: meta.currency || 'USD',
    closes
  };
}

async function fetchAssetQuote(ticker, name) {
  const raw = String(ticker || '').trim();
  if (!raw) return null;

  if (isDomesticTicker(raw, name) && /^\d{6}$/.test(raw)) {
    for (const suffix of ['.KQ', '.KS']) {
      try {
        return await fetchYahooSeries(`${raw}${suffix}`);
      } catch (_) {}
    }
  }
  const normalized = raw.endsWith('.KS') || raw.endsWith('.KQ') ? raw : raw.replace(/\./g, '-');
  return await fetchYahooSeries(normalized);
}

function decodeXml(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function fetchBiotechHeadline(item) {
  const domestic = isDomesticTicker(item.ticker, item.name);
  const query = domestic
    ? `${item.name || item.ticker} 바이오 임상 OR FDA OR 유상증자 OR 기술이전`
    : `${item.ticker || item.name} biotech OR FDA OR clinical OR trial OR offering`;

  const rssUrl = domestic
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`
    : `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;

  try {
    const res = await fetch(rssUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return '';
    const xml = await res.text();
    const itemMatch = xml.match(/<item>([\s\S]*?)<\/item>/i);
    if (!itemMatch) return '';
    const titleMatch = itemMatch[1].match(/<title>([\s\S]*?)<\/title>/i);
    if (!titleMatch) return '';
    return decodeXml(titleMatch[1]).replace(/\s+-\s+[^-]+$/, '').trim();
  } catch (_) {
    return '';
  }
}

// 기존 앱의 주요 지수/원자재/환율/야간선물 일봉 및 RSI 묶음 조회
async function fetchCoreMacroIndicators() {
  const targets = {
    GOLD: 'GC=F',
    FX: 'USDKRW=X',
    NASDAQ: '^IXIC',
    KOSPI: '^KS11',
    BTC: 'BTC-USD',
    ETH: 'ETH-USD',
    SP500: '^GSPC',
    SOX: '^SOX',
    KOSPI_NIGHT: 'KS200'
  };

  const entries = await Promise.all(
    Object.entries(targets).map(async ([key, sym]) => {
      try {
        const data = await fetchYahooSeries(sym);
        return [key, {
          symbol: sym,
          price: data.price,
          changePct: data.changePct,
          rsi: data.rsi,
          closes: data.closes
        }];
      } catch (err) {
        return [key, { symbol: sym, price: null, changePct: null, rsi: null, error: err.message }];
      }
    })
  );

  return Object.fromEntries(entries);
}

export default async function handler(req, res) {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const querySymbols = String(req.query?.symbols || '').split(',').map((s) => s.trim()).filter(Boolean);
    const rawItems = Array.isArray(body.items) && body.items.length > 0
      ? body.items
      : querySymbols.map((ticker) => ({ ticker, name: ticker }));

    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const macro = await fetchCoreMacroIndicators();

    const items = await Promise.all(
      rawItems.map(async (item) => {
        const ticker = item.ticker || item.symbol || '';
        const name = item.name || ticker;
        const domestic = isDomesticTicker(ticker, name);
        const biotech = isBiotechAsset({ ...item, ticker, name });

        let quote = {
          symbol: ticker,
          price: Number(item.price) || 0,
          changePct: Number(item.changePct) || 0,
          rsi: typeof item.rsi === 'number' ? item.rsi : 50,
          preMarketPrice: item.preMarketPrice ?? null,
          postMarketPrice: item.postMarketPrice ?? null,
          currency: domestic ? 'KRW' : 'USD'
        };

        try {
          const fetched = await fetchAssetQuote(ticker, name);
          if (fetched) quote = fetched;
        } catch (err) {
          quote.error = err.message;
        }

        const baseItem = {
          ...item,
          ticker,
          name,
          region: domestic ? 'KR' : 'US',
          ...quote
        };

        if (!biotech) return baseItem;

        const regionLabel = domestic ? '국내 바이오' : '해외 바이오';
        const headline = (item.issueReason && !item.autoIssue)
          ? String(item.issueReason).trim()
          : await fetchBiotechHeadline(baseItem);

        if (!headline) {
          return {
            ...baseItem,
            volType: 'BIOTECH',
            issueCategory: item.issueCategory || 'GENERAL',
            issueReason: `[${regionLabel}] 최근 수집된 이슈 없음 — 임상·공시·유증 여부 확인 권장`,
            issueUpdatedAt: item.issueUpdatedAt || nowStr
          };
        }

        const classified = classifyBioHeadline(headline);
        return {
          ...baseItem,
          volType: 'BIOTECH',
          issueCategory: classified.category,
          issueReason: `[${regionLabel}] ${headline}`,
          issueUpdatedAt: nowStr
        };
      })
    );

    return res.status(200).json({
      ok: true,
      updatedAt: nowStr,
      macro,
      items
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error.message || 'Market API error'
    });
  }
}
