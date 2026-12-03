const INDEX_CHART_SYMBOLS = {
  SP500: '^GSPC',
  NASDAQ: '^IXIC',
  NQ: 'NQ=F',
  SOX: '^SOX',
  KOSPI: '^KS11',
  KOSPI_NIGHT: 'EWY',
  BTC: 'BTC-USD',
  ETH: 'ETH-USD',
  GOLD: 'GLD',
  FX: 'KRW=X'
};

function calcWilderRsi(closes, period = 14) {
  const result = new Array(closes.length).fill(null);
  if (!Array.isArray(closes) || closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
  }

  return result;
}

async function fetchYahooDailyBars(symbol, limit = 45) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=3mo`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': 'application/json'
      },
      signal: controller.signal
    });
    if (!res.ok) return [];

    const json = await res.json();
    const chartResult = json?.chart?.result?.[0];
    const timestamps = chartResult?.timestamp;
    const quote = chartResult?.indicators?.quote?.[0];

    if (!Array.isArray(timestamps) || !quote) return [];

    const bars = [];
    for (let i = 0; i < timestamps.length; i++) {
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      if (o == null || h == null || l == null || c == null) continue;

      const dt = new Date(timestamps[i] * 1000);
      const dateStr = `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')}`;
      bars.push({
        date: dateStr,
        o: Number(o),
        h: Number(h),
        l: Number(l),
        c: Number(c)
      });
    }

    if (bars.length < 2) return [];

    const closes = bars.map((b) => b.c);
    const rsis = calcWilderRsi(closes, 14);
    const enriched = bars.map((b, idx) => ({
      date: b.date,
      o: b.o,
      h: b.h,
      l: b.l,
      c: b.c,
      rsi: rsis[idx]
    }));

    return enriched.slice(-limit);
  } catch (err) {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function toYahooTicker(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return null;
  if (/^\d{6}$/.test(code)) return `${code}.KS`;
  return code;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');

  try {
    const rawTickers = String(req.query?.tickers || '')
      .split(',')
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);

    const uniqueTickers = Array.from(new Set(rawTickers));

    const chartEntries = await Promise.all(
      Object.entries(INDEX_CHART_SYMBOLS).map(async ([key, yahooSym]) => {
        const bars = await fetchYahooDailyBars(yahooSym, 45);
        return [key, bars];
      })
    );

    const charts = Object.fromEntries(chartEntries);

    const fxBars = charts.FX || [];
    const latestFx = fxBars.length ? fxBars[fxBars.length - 1].c : 1327.73;

    const prices = {};
    const priceSources = {};

    if (charts.GOLD && charts.GOLD.length) {
      const lastGoldUsd = charts.GOLD[charts.GOLD.length - 1].c;
      const gldKrw = (lastGoldUsd * latestFx) / 31.1034768;
      if (gldKrw > 0) {
        prices.GOLD = Math.round(gldKrw);
        priceSources.GOLD = 'GLD환산';
      }
    }

    await Promise.all(
      uniqueTickers.map(async (code) => {
        if (code === 'GOLD') return;
        const ySym = toYahooTicker(code);
        if (!ySym) return;
        const bars = await fetchYahooDailyBars(ySym, 10);
        if (bars.length) {
          const lastPrice = bars[bars.length - 1].c;
          if (typeof lastPrice === 'number' && lastPrice > 0) {
            prices[code] = Number(lastPrice.toFixed(2));
            priceSources[code] = 'YF';
          }
        }
      })
    );

    const getLatestRsi = (bars, fallback = 50) => {
      if (!Array.isArray(bars)) return fallback;
      for (let i = bars.length - 1; i >= 0; i--) {
        if (typeof bars[i]?.rsi === 'number' && !Number.isNaN(bars[i].rsi)) {
          return Math.round(bars[i].rsi);
        }
      }
      return fallback;
    };

    const indicators = {
      '금 현물/헤지': { rsi: getLatestRsi(charts.GOLD, 50), bb: 'mid' },
      '나스닥 성장': { rsi: getLatestRsi(charts.NASDAQ, 50), bb: 'mid' }
    };

    return res.status(200).json({
      ok: true,
      fxRate: Number(latestFx.toFixed(2)),
      goldKrw1g: prices.GOLD || null,
      goldSource: priceSources.GOLD || 'KRX 금(1g)',
      prices,
      priceSources,
      charts,
      indicators
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error?.message || '시장 데이터 조회 실패'
    });
  }
}
