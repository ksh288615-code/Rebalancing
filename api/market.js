module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  async function fetchLiveQuote(symbol) {
    const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
    for (const host of hosts) {
      try {
        const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1m&includePrePost=true&_=${Date.now()}`;
        const r = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            'Cache-Control': 'no-cache'
          }
        });
        if (!r.ok) continue;
        const data = await r.json();
        const result = data && data.chart && data.chart.result && data.chart.result[0];
        if (!result || !result.meta) continue;
        const meta = result.meta;

        const timestamps = result.timestamp || [];
        const closes = (result.indicators && result.indicators.quote && result.indicators.quote[0] && result.indicators.quote[0].close) || [];

        let latestBarPrice = null;
        let latestBarTime = 0;
        for (let i = closes.length - 1; i >= 0; i--) {
          if (typeof closes[i] === 'number' && !isNaN(closes[i]) && closes[i] > 0) {
            latestBarPrice = closes[i];
            latestBarTime = timestamps[i] || 0;
            break;
          }
        }

        const reg = typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0 ? meta.regularMarketPrice : null;
        const pre = typeof meta.preMarketPrice === 'number' && meta.preMarketPrice > 0 ? meta.preMarketPrice : null;
        const post = typeof meta.postMarketPrice === 'number' && meta.postMarketPrice > 0 ? meta.postMarketPrice : null;

        const regTime = meta.regularMarketTime || 0;
        const preTime = meta.preMarketTime || 0;
        const postTime = meta.postMarketTime || 0;
        const st = meta.marketState || '';

        let price = reg;
        let source = '미본장종가';
        let bestTime = regTime;

        if (st === 'PRE' && pre && preTime >= bestTime) {
          price = pre;
          source = '프리마켓실시간';
          bestTime = preTime;
        } else if ((st === 'POST' || st === 'POSTPOST') && post && postTime >= bestTime) {
          price = post;
          source = '애프터실시간';
          bestTime = postTime;
        } else if (st === 'REGULAR' && reg) {
          price = reg;
          source = '미본장실시간';
          bestTime = regTime;
        }

        // If 1m chart bar has a newer timestamp than meta quote, use the newer 1m trade price
        if (latestBarPrice && latestBarTime > bestTime && price && Math.abs(latestBarPrice - price) / price < 0.15) {
          price = latestBarPrice;
          if (st === 'PRE') source = '프리마켓1분봉';
          else if (st === 'POST' || st === 'POSTPOST') source = '애프터1분봉';
          else if (st === 'REGULAR') source = '미본장1분봉';
        }

        if (price) {
          return {
            price: Math.round(price * 100) / 100,
            source,
            state: st
          };
        }
      } catch (e) {}
    }
    return null;
  }

  async function fetchDailyCloses(symbol) {
    const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
    for (const host of hosts) {
      try {
        const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!r.ok) continue;
        const data = await r.json();
        const result = data && data.chart && data.chart.result && data.chart.result[0];
        const quote = result && result.indicators && result.indicators.quote && result.indicators.quote[0];
        const closes = ((quote && quote.close) || []).filter((v) => typeof v === 'number' && !isNaN(v));
        if (closes.length >= 15) return closes;
      } catch (e) {}
    }
    return [];
  }

  async function fetchNaverPrice(code) {
    try {
      const url = `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`;
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) return null;
      const data = await r.json();
      const row = data && data.datas && data.datas[0];
      const raw = row && (row.closePrice || row.nv);
      if (!raw) return null;
      return {
        price: Number(String(raw).replace(/,/g, '')),
        source: row.marketStatus === 'OPEN' ? 'KRX실시간' : 'KRX종가'
      };
    } catch (e) {
      return null;
    }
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
    if (!closes || closes.length < period) return 'mid';
    const slice = closes.slice(-period);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
    const std = Math.sqrt(variance);
    const upper = mean + 2 * std;
    const lower = mean - 2 * std;
    const last = slice[slice.length - 1];
    const pctB = upper === lower ? 0.5 : (last - lower) / (upper - lower);

    if (pctB <= 0.15) return 'lower';
    if (pctB <= 0.40) return 'mid_low';
    if (pctB <= 0.60) return 'mid';
    if (pctB <= 0.85) return 'mid_high';
    return 'upper';
  }

  try {
    const [qld, qqqm, gpiq, fx, krGold, krSol, krTiger, cGold, cSchd, cGpiq, cQld] = await Promise.all([
      fetchLiveQuote('QLD'),
      fetchLiveQuote('QQQM'),
      fetchLiveQuote('GPIQ'),
      fetchLiveQuote('KRW=X'),
      fetchNaverPrice('411060'),
      fetchNaverPrice('452360'),
      fetchNaverPrice('441680'),
      fetchDailyCloses('GLD'),
      fetchDailyCloses('SCHD'),
      fetchDailyCloses('GPIQ'),
      fetchDailyCloses('QLD')
    ]);

    const prices = {};
    const priceSources = {};

    if (qld) { prices.QLD = qld.price; priceSources.QLD = qld.source; }
    if (qqqm) { prices.QQQM = qqqm.price; priceSources.QQQM = qqqm.source; }
    if (gpiq) { prices.GPIQ = gpiq.price; priceSources.GPIQ = gpiq.source; }
    if (krGold) { prices.GOLD = krGold.price; priceSources.GOLD = krGold.source; }
    if (krSol) { prices.SOL_SCHD = krSol.price; priceSources.SOL_SCHD = krSol.source; }
    if (krTiger) { prices.TIGER_CC = krTiger.price; priceSources.TIGER_CC = krTiger.source; }

    const indicators = {
      '금 현물/헤지': { rsi: Math.round(calcRSI(cGold)), bb: calcBollingerPos(cGold) },
      '배당성장': { rsi: Math.round(calcRSI(cSchd)), bb: calcBollingerPos(cSchd) },
      '커버드콜 인컴': { rsi: Math.round(calcRSI(cGpiq)), bb: calcBollingerPos(cGpiq) },
      '나스닥 성장': { rsi: Math.round(calcRSI(cQld)), bb: calcBollingerPos(cQld) }
    };

    const st = (qld && qld.state) || '';
    const mode = st === 'REGULAR' ? 'REGULAR_LIVE' : ((st === 'PRE' || st === 'POST') ? 'EXTENDED_LIVE' : 'CLOSE_SYNC');

    return res.status(200).json({
      ok: true,
      mode,
      updatedAt: new Date().toISOString(),
      fxRate: fx ? fx.price : null,
      futures: { nqPct: 0, ymPct: 0, gcPct: 0 },
      prices,
      priceSources,
      indicators
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
