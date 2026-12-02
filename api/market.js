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
    USDKRW: 'KRW=X',
    NQ_FUT: 'NQ=F',
    YM_FUT: 'YM=F',
    GC_FUT: 'GC=F'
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
    const meta = result.meta || {};
    const metaPrice = meta.regularMarketPrice;
    const prevClose = meta.chartPreviousClose || meta.previousClose || (closes.length >= 2 ? closes[closes.length - 2] : closes[closes.length - 1]);
    const lastPrice = typeof metaPrice === 'number' && metaPrice > 0
      ? metaPrice
      : (closes.length ? closes[closes.length - 1] : prevClose);
    return { closes, lastPrice, prevClose, marketState: meta.marketState || '' };
  }

  async function fetchNaverPrice(code) {
    const url = `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) throw new Error(`Naver HTTP ${r.status}`);
    const data = await r.json();
    const row = data?.datas?.[0];
    const raw = row?.closePrice || row?.nv;
    if (!raw) throw new Error('No Naver price');
    return {
      price: Number(String(raw).replace(/,/g, '')),
      status: row?.marketStatus || ''
    };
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

  function getFuturesChangePct(fut) {
    if (!fut || !fut.lastPrice || !fut.prevClose || fut.prevClose <= 0) return 0;
    return (fut.lastPrice - fut.prevClose) / fut.prevClose;
  }

  function withLiveClose(closes, pctChange, mult = 1) {
    if (!closes || !closes.length) return closes;
    const base = closes[closes.length - 1];
    const synthetic = base * (1 + pctChange * mult);
    return [...closes, synthetic];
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
    const naverData = {};
    for (const item of naverEntries) {
      if (item.status === 'fulfilled' && item.value[1]?.price > 0) {
        naverData[item.value[0]] = item.value[1];
      }
    }

    const fxRate = fetched.USDKRW?.lastPrice ? Math.round(fetched.USDKRW.lastPrice * 100) / 100 : null;

    const nqPct = getFuturesChangePct(fetched.NQ_FUT);
    const ymPct = getFuturesChangePct(fetched.YM_FUT);
    const gcPct = getFuturesChangePct(fetched.GC_FUT);

    const usRegularOpen = fetched.QLD?.marketState === 'REGULAR' || fetched.QQQM?.marketState === 'REGULAR';
    const ccPct = nqPct >= 0 ? nqPct * 0.5 : nqPct * 0.85;

    const prices = {};
    const priceSources = {};

    const krOpen = naverData.GOLD?.status === 'OPEN';
    const baseGold = naverData.GOLD?.price || fetched.KRX_GOLD?.lastPrice;
    if (baseGold) {
      if (krOpen) {
        prices.GOLD = Math.round(baseGold);
        priceSources.GOLD = 'KRX실시간';
      } else {
        prices.GOLD = Math.round(baseGold * (1 + gcPct));
        priceSources.GOLD = `금선물(${gcPct >= 0 ? '+' : ''}${(gcPct * 100).toFixed(2)}%)`;
      }
    }

    const baseSol = naverData.SOL_SCHD?.price || fetched.SOL_SCHD?.lastPrice;
    if (baseSol) {
      if (naverData.SOL_SCHD?.status === 'OPEN') {
        prices.SOL_SCHD = Math.round(baseSol);
        priceSources.SOL_SCHD = 'KRX실시간';
      } else {
        prices.SOL_SCHD = Math.round(baseSol * (1 + ymPct));
        priceSources.SOL_SCHD = `다우선물(${ymPct >= 0 ? '+' : ''}${(ymPct * 100).toFixed(2)}%)`;
      }
    }

    const baseTiger = naverData.TIGER_CC?.price || fetched.TIGER_CC?.lastPrice;
    if (baseTiger) {
      if (naverData.TIGER_CC?.status === 'OPEN') {
        prices.TIGER_CC = Math.round(baseTiger);
        priceSources.TIGER_CC = 'KRX실시간';
      } else {
        prices.TIGER_CC = Math.round(baseTiger * (1 + ccPct));
        priceSources.TIGER_CC = `나스닥선물반영`;
      }
    }

    if (fetched.GPIQ?.lastPrice) {
      if (usRegularOpen) {
        prices.GPIQ = Math.round(fetched.GPIQ.lastPrice * 100) / 100;
        priceSources.GPIQ = '미본장실시간';
      } else {
        prices.GPIQ = Math.round(fetched.GPIQ.lastPrice * (1 + ccPct) * 100) / 100;
        priceSources.GPIQ = `나스닥선물반영`;
      }
    }

    if (fetched.QLD?.lastPrice) {
      if (usRegularOpen) {
        prices.QLD = Math.round(fetched.QLD.lastPrice * 100) / 100;
        priceSources.QLD = '미본장실시간';
      } else {
        prices.QLD = Math.round(fetched.QLD.lastPrice * (1 + nqPct * 2) * 100) / 100;
        priceSources.QLD = `NQ선물2x(${nqPct * 2 >= 0 ? '+' : ''}${(nqPct * 200).toFixed(2)}%)`;
      }
    }

    if (fetched.QQQM?.lastPrice) {
      if (usRegularOpen) {
        prices.QQQM = Math.round(fetched.QQQM.lastPrice * 100) / 100;
        priceSources.QQQM = '미본장실시간';
      } else {
        prices.QQQM = Math.round(fetched.QQQM.lastPrice * (1 + nqPct) * 100) / 100;
        priceSources.QQQM = `NQ선물(${nqPct >= 0 ? '+' : ''}${(nqPct * 100).toFixed(2)}%)`;
      }
    }

    const indicators = {};
    if (fetched.GOLD_PROXY?.closes?.length) {
      const c = usRegularOpen ? fetched.GOLD_PROXY.closes : withLiveClose(fetched.GOLD_PROXY.closes, gcPct, 1);
      indicators['금 현물/헤지'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }
    if (fetched.SCHD_PROXY?.closes?.length) {
      const c = usRegularOpen ? fetched.SCHD_PROXY.closes : withLiveClose(fetched.SCHD_PROXY.closes, ymPct, 1);
      indicators['배당성장'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }
    if (fetched.GPIQ?.closes?.length) {
      const c = usRegularOpen ? fetched.GPIQ.closes : withLiveClose(fetched.GPIQ.closes, ccPct, 1);
      indicators['커버드콜 인컴'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }
    if (fetched.QLD?.closes?.length) {
      const c = usRegularOpen ? fetched.QLD.closes : withLiveClose(fetched.QLD.closes, nqPct, 2);
      indicators['나스닥 성장'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }

    return res.status(200).json({
      ok: true,
      mode: usRegularOpen ? 'REGULAR_LIVE' : 'FUTURES_LIVE',
      updatedAt: new Date().toISOString(),
      fxRate,
      futures: {
        nqPct: Math.round(nqPct * 10000) / 100,
        ymPct: Math.round(ymPct * 10000) / 100,
        gcPct: Math.round(gcPct * 10000) / 100
      },
      prices,
      priceSources,
      indicators
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
