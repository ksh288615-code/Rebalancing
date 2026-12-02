module.exports = async function handler(req, res) {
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
    const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
    let lastErr = null;

    for (const host of hosts) {
      try {
        const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d&includePrePost=true`;
        const r = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        if (!r.ok) {
          lastErr = new Error(`HTTP ${r.status}`);
          continue;
        }
        const data = await r.json();
        const result = data && data.chart && data.chart.result && data.chart.result[0];
        if (!result) {
          lastErr = new Error('No result');
          continue;
        }
        const quote = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
        const closes = (quote.close || []).filter((v) => typeof v === 'number' && !isNaN(v));
        const meta = result.meta || {};
        const regPrice = meta.regularMarketPrice;
        const prePrice = meta.preMarketPrice;
        const postPrice = meta.postMarketPrice;
        const prevClose = meta.chartPreviousClose || meta.previousClose || (closes.length >= 2 ? closes[closes.length - 2] : closes[closes.length - 1]);
        const lastPrice = typeof regPrice === 'number' && regPrice > 0
          ? regPrice
          : (closes.length ? closes[closes.length - 1] : prevClose);

        return {
          closes,
          lastPrice,
          prePrice: typeof prePrice === 'number' && prePrice > 0 ? prePrice : null,
          postPrice: typeof postPrice === 'number' && postPrice > 0 ? postPrice : null,
          prevClose,
          marketState: meta.marketState || ''
        };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error(`Failed ${symbol}`);
  }

  async function fetchNaverPrice(code) {
    const url = `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) throw new Error(`Naver HTTP ${r.status}`);
    const data = await r.json();
    const row = data && data.datas && data.datas[0];
    const raw = row && (row.closePrice || row.nv);
    if (!raw) throw new Error('No Naver price');
    return {
      price: Number(String(raw).replace(/,/g, '')),
      status: row.marketStatus || ''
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

  function resolveUsAsset(item, futPct, mult = 1, futLabel = 'NQ선물') {
    if (!item || !item.lastPrice) return null;
    const st = item.marketState;

    if (st === 'REGULAR') {
      return {
        price: Math.round(item.lastPrice * 100) / 100,
        source: '미본장실시간',
        effectivePct: item.prevClose > 0 ? (item.lastPrice - item.prevClose) / item.prevClose : 0
      };
    }

    if (st === 'PRE' && item.prePrice) {
      return {
        price: Math.round(item.prePrice * 100) / 100,
        source: '프리마켓실시간',
        effectivePct: (item.prePrice - item.lastPrice) / item.lastPrice
      };
    }

    if ((st === 'POST' || st === 'POSTPOST') && item.postPrice) {
      return {
        price: Math.round(item.postPrice * 100) / 100,
        source: '애프터실시간',
        effectivePct: (item.postPrice - item.lastPrice) / item.lastPrice
      };
    }

    const projected = item.lastPrice * (1 + futPct * mult);
    const pctDisp = futPct * mult * 100;
    return {
      price: Math.round(projected * 100) / 100,
      source: `${futLabel}(${pctDisp >= 0 ? '+' : ''}${pctDisp.toFixed(2)}%)`,
      effectivePct: futPct * mult
    };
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
      if (item.status === 'fulfilled' && item.value[1] && item.value[1].price > 0) {
        naverData[item.value[0]] = item.value[1];
      }
    }

    const fxRate = fetched.USDKRW && fetched.USDKRW.lastPrice
      ? Math.round(fetched.USDKRW.lastPrice * 100) / 100
      : null;

    const nqPct = getFuturesChangePct(fetched.NQ_FUT);
    const ymPct = getFuturesChangePct(fetched.YM_FUT);
    const gcPct = getFuturesChangePct(fetched.GC_FUT);

    const usState = (fetched.QLD && fetched.QLD.marketState) || (fetched.QQQM && fetched.QQQM.marketState) || '';
    const usRegularOpen = usState === 'REGULAR';
    const usExtendedOpen = usState === 'PRE' || usState === 'POST' || usState === 'POSTPOST';

    const ccPct = nqPct >= 0 ? nqPct * 0.5 : nqPct * 0.85;

    const prices = {};
    const priceSources = {};

    const krGoldOpen = naverData.GOLD && naverData.GOLD.status === 'OPEN';
    const baseGold = (naverData.GOLD && naverData.GOLD.price) || (fetched.KRX_GOLD && fetched.KRX_GOLD.lastPrice);
    if (baseGold) {
      if (krGoldOpen) {
        prices.GOLD = Math.round(baseGold);
        priceSources.GOLD = 'KRX실시간';
      } else {
        prices.GOLD = Math.round(baseGold * (1 + gcPct));
        priceSources.GOLD = `금선물(${gcPct >= 0 ? '+' : ''}${(gcPct * 100).toFixed(2)}%)`;
      }
    }

    const baseSol = (naverData.SOL_SCHD && naverData.SOL_SCHD.price) || (fetched.SOL_SCHD && fetched.SOL_SCHD.lastPrice);
    if (baseSol) {
      if (naverData.SOL_SCHD && naverData.SOL_SCHD.status === 'OPEN') {
        prices.SOL_SCHD = Math.round(baseSol);
        priceSources.SOL_SCHD = 'KRX실시간';
      } else {
        prices.SOL_SCHD = Math.round(baseSol * (1 + ymPct));
        priceSources.SOL_SCHD = `다우선물(${ymPct >= 0 ? '+' : ''}${(ymPct * 100).toFixed(2)}%)`;
      }
    }

    const baseTiger = (naverData.TIGER_CC && naverData.TIGER_CC.price) || (fetched.TIGER_CC && fetched.TIGER_CC.lastPrice);
    if (baseTiger) {
      if (naverData.TIGER_CC && naverData.TIGER_CC.status === 'OPEN') {
        prices.TIGER_CC = Math.round(baseTiger);
        priceSources.TIGER_CC = 'KRX실시간';
      } else {
        prices.TIGER_CC = Math.round(baseTiger * (1 + ccPct));
        priceSources.TIGER_CC = '나스닥선물반영';
      }
    }

    const gpiqRes = resolveUsAsset(fetched.GPIQ, nqPct >= 0 ? 0.5 : 0.85, nqPct, 'NQ선물');
    if (gpiqRes) {
      prices.GPIQ = gpiqRes.price;
      priceSources.GPIQ = gpiqRes.source;
    }

    const qldRes = resolveUsAsset(fetched.QLD, nqPct, 2, 'NQ선물2x');
    if (qldRes) {
      prices.QLD = qldRes.price;
      priceSources.QLD = qldRes.source;
    }

    const qqqmRes = resolveUsAsset(fetched.QQQM, nqPct, 1, 'NQ선물');
    if (qqqmRes) {
      prices.QQQM = qqqmRes.price;
      priceSources.QQQM = qqqmRes.source;
    }

    const indicators = {};
    if (fetched.GOLD_PROXY && fetched.GOLD_PROXY.closes && fetched.GOLD_PROXY.closes.length) {
      const c = usRegularOpen ? fetched.GOLD_PROXY.closes : withLiveClose(fetched.GOLD_PROXY.closes, gcPct, 1);
      indicators['금 현물/헤지'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }
    if (fetched.SCHD_PROXY && fetched.SCHD_PROXY.closes && fetched.SCHD_PROXY.closes.length) {
      const c = usRegularOpen ? fetched.SCHD_PROXY.closes : withLiveClose(fetched.SCHD_PROXY.closes, ymPct, 1);
      indicators['배당성장'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }
    if (fetched.GPIQ && fetched.GPIQ.closes && fetched.GPIQ.closes.length) {
      const eff = gpiqRes ? gpiqRes.effectivePct : ccPct;
      const c = usRegularOpen ? fetched.GPIQ.closes : withLiveClose(fetched.GPIQ.closes, eff, 1);
      indicators['커버드콜 인컴'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }
    if (fetched.QLD && fetched.QLD.closes && fetched.QLD.closes.length) {
      const eff = qldRes ? qldRes.effectivePct : nqPct * 2;
      const c = usRegularOpen ? fetched.QLD.closes : withLiveClose(fetched.QLD.closes, eff, 1);
      indicators['나스닥 성장'] = {
        rsi: Math.round(calcRSI(c)),
        bb: calcBollingerPos(c).bb
      };
    }

    const mode = usRegularOpen
      ? 'REGULAR_LIVE'
      : (usExtendedOpen ? 'EXTENDED_LIVE' : 'FUTURES_LIVE');

    return res.status(200).json({
      ok: true,
      mode,
      usMarketState: usState,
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
};
