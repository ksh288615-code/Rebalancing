export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  const symbols = {
    GOLD_PROXY: 'GLD',
    SCHD_PROXY: 'SCHD',
    GPIQ: 'GPIQ',
    QLD: 'QLD',
    QQQM: 'QQQM',
    SOL_SCHD: '452360.KS',
    TIGER_CC: '441680.KS',
    KRX_GOLD: '411060.KS',
    USDKRW: 'KRW=X'
  };

  async function fetchYahoo(symbol) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    const result = data?.chart?.result?.[0];
    if (!result) throw new Error('No result');
    const closesRaw = result.indicators?.quote?.[0]?.close || [];
    const closes = closesRaw.filter((v) => typeof v === 'number' && !isNaN(v));
    const metaPrice = result.meta?.regularMarketPrice;
    const prevClose = result.meta?.chartPreviousClose;
    const lastPrice = typeof metaPrice === 'number' && metaPrice > 0
      ? metaPrice
      : (closes.length ? closes[closes.length - 1] : prevClose);
    return { closes, lastPrice };
  }

  async function fetchNaverPrice(code) {
    const url = `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) throw new Error(`Naver HTTP ${r.status}`);
    const data = await r.json();
    const raw = data?.datas?.[0]?.closePrice || data?.datas?.[0]?.nv;
    if (!raw) throw new Error('No Naver price');
    return Number(String(raw).replace(/,/g, ''));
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
    const yahooEntries = await Promise.allSettled(
      Object.entries(symbols).map(async ([key, sym]) => [key, await fetchYahoo(sym)])
    );

    const fetched = {};
    for (const item of yahooEntries) {
      if (item.status === 'fulfilled') {
        const [k, v] = item.value;
        fetched[k] = v;
      }
    }

    const krCodes = {
      SOL_SCHD: '452360',
      TIGER_CC: '441680',
      GOLD: '411060'
    };
    const naverEntries = await Promise.allSettled(
      Object.entries(krCodes).map(async ([key, code]) => [key, await fetchNaverPrice(code)])
    );
    const naverPrices = {};
    for (const item of naverEntries) {
      if (item.status === 'fulfilled' && item.value[1] > 0) {
        naverPrices[item.value[0]] = item.value[1];
      }
    }

    const fxRate = fetched.USDKRW?.lastPrice ? Math.round(fetched.USDKRW.lastPrice * 100) / 100 : null;

    const prices = {};
    prices.GOLD = naverPrices.GOLD || (fetched.KRX_GOLD?.lastPrice ? Math.round(fetched.KRX_GOLD.lastPrice) : null);
    prices.SOL_SCHD = naverPrices.SOL_SCHD || (fetched.SOL_SCHD?.lastPrice ? Math.round(fetched.SOL_SCHD.lastPrice) : null);
    prices.TIGER_CC = naverPrices.TIGER_CC || (fetched.TIGER_CC?.lastPrice ? Math.round(fetched.TIGER_CC.lastPrice) : null);
    prices.GPIQ = fetched.GPIQ?.lastPrice ? Math.round(fetched.GPIQ.lastPrice * 100) / 100 : null;
    prices.QLD = fetched.QLD?.lastPrice ? Math.round(fetched.QLD.lastPrice * 100) / 100 : null;
    prices.QQQM = fetched.QQQM?.lastPrice ? Math.round(fetched.QQQM.lastPrice * 100) / 100 : null;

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
