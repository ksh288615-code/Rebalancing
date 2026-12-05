// ============================================================================
// [바이오 반영 전 버전] api/market.js
// - 주요 매크로 지표(금·환율·나스닥·코스피·비트코인·이더리움·S&P500·SOX·코스피야간선물) 및 RSI 조회
// - 요청 종목(items 또는 symbols) 시세·변동률·RSI(14) 반환
// ============================================================================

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
  const closes = (result.indicators?.quote?.[0]?.close || []).filter(
    (v) => typeof v === 'number' && !Number.isNaN(v)
  );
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

function isDomesticCode(ticker = '', name = '') {
  const code = String(ticker).trim();
  if (/^\d{6}(\.(KS|KQ))?$/i.test(code)) return true;
  return /[가-힣]/.test(String(name));
}

async function fetchAssetQuote(ticker, name) {
  const raw = String(ticker || '').trim();
  if (!raw) return null;

  if (isDomesticCode(raw, name) && /^\d{6}$/.test(raw)) {
    for (const suffix of ['.KQ', '.KS']) {
      try {
        return await fetchYahooSeries(`${raw}${suffix}`);
      } catch (_) {}
    }
  }
  const normalized = raw.endsWith('.KS') || raw.endsWith('.KQ') ? raw : raw.replace(/\./g, '-');
  return await fetchYahooSeries(normalized);
}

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
        return [
          key,
          {
            symbol: sym,
            price: data.price,
            changePct: data.changePct,
            rsi: data.rsi,
            closes: data.closes
          }
        ];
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
    const querySymbols = String(req.query?.symbols || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const rawItems = Array.isArray(body.items) && body.items.length > 0
      ? body.items
      : querySymbols.map((ticker) => ({ ticker, name: ticker }));

    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const macro = await fetchCoreMacroIndicators();

    const items = await Promise.all(
      rawItems.map(async (item) => {
        const ticker = item.ticker || item.symbol || '';
        const name = item.name || ticker;
        const domestic = isDomesticCode(ticker, name);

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

        return {
          ...item,
          ticker,
          name,
          region: domestic ? 'KR' : 'US',
          ...quote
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
