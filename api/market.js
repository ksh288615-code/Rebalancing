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

        const latestClose = closes.length ? closes[closes.length - 1] : null;
        const regPrice = typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
          ? meta.regularMarketPrice
          : latestClose;

        const prevClose = (typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0)
          ? meta.chartPreviousClose
          : (closes.length >= 2 ? closes[closes.length - 2] : regPrice);

        const prePrice = typeof meta.preMarketPrice === 'number' && meta.preMarketPrice > 0 ? meta.preMarketPrice : null;
        const postPrice = typeof meta.postMarketPrice === 'number' && meta.postMarketPrice > 0 ? meta.postMarketPrice : null;

        return {
          closes,
          lastPrice: regPrice,
          prePrice,
          postPrice,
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
    const rawPct = (fut.lastPrice - fut.prevClose) / fut.prevClose;
    // Guard against bogus futures quotes (> 8% daily jump)
    if (Math.abs(rawPct) > 0.08) return 0;
    return rawPct;
  }

  function withLiveClose(closes, pctChange, mult = 1) {
    if (!closes || !closes.length) return closes;
    const base = closes[closes.length - 1];
    const synthetic = base * (1 +
