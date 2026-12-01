export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');

  // Representative liquid tickers for each bucket + KR tickers + USD/KRW
  // Note: Yahoo Finance chart API provides daily OHLC closes without API key
  const symbols = {
    GOLD_PROXY: 'GLD',        // Gold spot proxy for RSI/BB
    SCHD_PROXY: 'SCHD',       // US Dividend Dow Jones proxy for RSI/BB
    GPIQ: 'GPIQ',             // Covered call income
    QLD: 'QLD',               // Nasdaq 100 2x
    QQQM: 'QQQM',             // Nasdaq 100
    SOL_SCHD: '452360.KS',    // SOL 미국배당다우존스(H)
    TIGER_CC: '441680.KS',    // TIGER 미국나스닥100커버드콜(합성)
    KRX_GOLD: '411060.KS',    // ACE KRX금현물
    USDKRW: 'KRW=X'
  };

  async function fetchHistory(symbol) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${symbol}`);
    const data = await r.json();
    const result = data?.chart?.result?.[0];
    if (!result) throw new Error(`No data for ${symbol}`);
    const closesRaw = result.indicators?.quote?.[0]?.close || [];
    const closes = closesRaw.filter((v) => typeof v === 'number' && !isNaN(v));
    const metaPrice = result.meta?.regularMarketPrice;
    const lastPrice = typeof metaPrice === 'number' ? metaPrice : closes[closes.length - 1];
    return { closes, lastPrice };
  }

  function calcRSI(closes, period = 14) {
    if (!closes || closes.length < period + 1) return 50;
    let gains = 0;
    let losses = 0;
    for (let i = 1; i <= period; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    let avgGain = gains / period;
    let avgLoss = losses / period;
    for (let i = period + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return Math.round((100 - 100 / (1 + rs)) * 10) / 10;
  }

  function calcBollingerPos(closes, period = 20) {
    if (!closes || closes.length < period) return { bb: 'mid', pctB: 0.5 };
    const slice = closes.slice(-period);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
    const std = Math.sqrt(variance);
    const upper = mean + 2 * std;
    const lower = mean - 2 * std;
    const last = slice[slice.length - 1];
    const pctB = upper === lower ? 0.5 : (last - lower) / (upper - lower);

    let bb = 'mid';
    if (pctB <= 0.15) bb = 'lower';
    else if (pctB <= 0.40) bb = 'mid_low';
    else if (pctB <= 0.60) bb = 'mid';
    else if (pctB <= 0.85) bb = 'mid_high';
    else bb = 'upper';

    return { bb, pctB: Math.round(pctB * 100) / 100 };
  }

  try {
    const entries = await Promise.allSettled(
      Object.entries(symbols).map(async ([key, sym]) => [key, await fetchHistory(sym)])
    );

    const fetched = {};
    for (const item of entries) {
      if (item.status === 'fulfilled') {
        const [k, v] = item.value;
        fetched[k] = v;
      }
    }

    const fxRate = fetched.USDKRW?.lastPrice ? Math.round(fetched.USDKRW.lastPrice * 100) / 100 : null;

    const prices = {};
    if (fetched.KRX_GOLD?.lastPrice) prices.GOLD = Math.round(fetched.KRX_GOLD.lastPrice);
    if (fetched.SOL_SCHD?.lastPrice) prices.SOL_SCHD = Math.round(fetched.SOL_SCHD.lastPrice);
    if (fetched.TIGER_CC?.lastPrice) prices.TIGER_CC = Math.round(fetched.TIGER_CC.lastPrice);
    if (fetched.GPIQ?.lastPrice) prices.GPIQ = Math.round(fetched.GPIQ.lastPrice * 100) / 100;
    if (fetched.QLD?.lastPrice) prices.QLD = Math.round(fetched.QLD.lastPrice * 100) / 100;
    if (fetched.QQQM?.lastPrice) prices.QQQM = Math.round(fetched.QQQM.lastPrice * 100) / 100;

    const indicators = {};
    if (fetched.GOLD_PROXY?.closes?.length) {
      indicators['금 현물/헤지'] = {
        rsi: Math.round(calcRSI(fetched.GOLD_PROXY.closes)),
        bb: calcBollingerPos(fetched.GOLD_PROXY.closes).bb
      };
    }
    if (fetched.SCHD_PROXY?.closes?.length) {
      indicators['배당성장'] = {
        rsi: Math.round(calcRSI(fetched.SCHD_PROXY.closes)),
        bb: calcBollingerPos(fetched.SCHD_PROXY.closes).bb
      };
    }
    if (fetched.GPIQ?.closes?.length) {
      indicators['커버드콜 인컴'] = {
        rsi: Math.round(calcRSI(fetched.GPIQ.closes)),
        bb: calcBollingerPos(fetched.GPIQ.closes).bb
      };
    }
    if (fetched.QLD?.closes?.length) {
      indicators['나스닥 성장'] = {
        rsi: Math.round(calcRSI(fetched.QLD.closes)),
        bb: calcBollingerPos(fetched.QLD.closes).bb
      };
    }

    return res.status(200).json({
      ok: true,
      updatedAt: new Date().toISOString(),
      fxRate,
      prices,
      indicators
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
