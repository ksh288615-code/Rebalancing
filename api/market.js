export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const q = req.query || {};
  const action = String(q.action || '').trim().toLowerCase();

  if (action === 'search') {
    const term = String(q.q || '').trim();
    if (!term) {
      return res.status(200).json({ ok: true, items: [] });
    }
    try {
      const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(term)}&quotesCount=8&newsCount=0`;
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const data = r && r.ok ? await r.json() : null;
      const quotes = (data && Array.isArray(data.quotes)) ? data.quotes : [];
      const items = quotes
        .filter((it) => it && it.symbol)
        .map((it) => ({
          code: String(it.symbol).toUpperCase(),
          name: it.shortname || it.longname || it.symbol,
          exchange: it.exchange || ''
        }));
      return res.status(200).json({ ok: true, items });
    } catch (e) {
      return res.status(200).json({ ok: true, items: [] });
    }
  }

  let fxRate = 1327.73;
  try {
    const fxRes = await fetch('https://open.er-api.com/v6/latest/USD');
    if (fxRes && fxRes.ok) {
      const fxJson = await fxRes.json();
      if (fxJson && fxJson.rates && Number(fxJson.rates.KRW) > 0) {
        fxRate = Number(fxJson.rates.KRW);
      }
    }
  } catch (e) {}

  let jpy100Krw = null;
  try {
    const jpyRes = await fetch('https://open.er-api.com/v6/latest/JPY');
    if (jpyRes && jpyRes.ok) {
      const jpyJson = await jpyRes.json();
      if (jpyJson && jpyJson.rates && Number(jpyJson.rates.KRW) > 0) {
        jpy100Krw = Number((Number(jpyJson.rates.KRW) * 100).toFixed(2));
      }
    }
  } catch (e) {}

  let fearGreed = 50;
  try {
    const cnnRes = await fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Referer': 'https://www.cnn.com/'
      }
    });
    if (cnnRes && cnnRes.ok) {
      const cnnJson = await cnnRes.json();
      const score = cnnJson && cnnJson.fear_and_greed && Number(cnnJson.fear_and_greed.score);
      if (isFinite(score) && score >= 0 && score <= 100) {
        fearGreed = Math.round(score);
      }
    }
  } catch (e) {}

  let cryptoFearGreed = 50;
  try {
    const fngRes = await fetch('https://api.alternative.me/fng/?limit=1');
    if (fngRes && fngRes.ok) {
      const fngJson = await fngRes.json();
      const first = fngJson && Array.isArray(fngJson.data) && fngJson.data[0];
      if (first && !isNaN(Number(first.value))) {
        cryptoFearGreed = Math.min(100, Math.max(0, Math.round(Number(first.value))));
      }
    }
  } catch (e) {}

  const rawTickers = String(q.tickers || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  const extraMap = {
    SP500: '^GSPC',
    NQ: 'NQ=F',
    ES: 'ES=F',
    YM: 'YM=F',
    RTY: 'RTY=F',
    SOX: '^SOX',
    KOSPI: '^KS11',
    KOSPI_NIGHT: '^KS11',
    BTC: 'BTC-USD',
    ETH: 'ETH-USD',
    GOLD: 'GC=F',
    USDKRW: 'KRW=X',
    JPY100: 'JPYKRW=X'
  };

  const extraKeys = String(q.extra || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((k) => extraMap[k]);

  if (extraKeys.indexOf('USDKRW') === -1) extraKeys.push('USDKRW');
  if (extraKeys.indexOf('JPY100') === -1) extraKeys.push('JPY100');

  const prices = {};
  const regularPrices = {};
  const prePostPrices = {};
  const priceSources = {};
  const charts = {};
  const dividends = {};

  async function fetchYahooQuote(symKey, yahooSym) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=3mo&interval=1d`;
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r || !r.ok) return;
      const json = await r.json();
      const result = json && json.chart && Array.isArray(json.chart.result) && json.chart.result[0];
      if (!result) return;

      const meta = result.meta || {};
      const regP = Number(meta.regularMarketPrice) || 0;
      const postP = Number(meta.postMarketPrice) || 0;
      const preP = Number(meta.preMarketPrice) || 0;
      const extP = postP > 0 ? postP : (preP > 0 ? preP : 0);

      if (regP > 0) regularPrices[symKey] = regP;
      if (extP > 0) prePostPrices[symKey] = extP;
      const bestPrice = extP > 0 ? extP : regP;
      if (bestPrice > 0) {
        prices[symKey] = bestPrice;
        priceSources[symKey] = extP > 0 ? 'Yahoo장외' : 'Yahoo';
      }

      const ts = Array.isArray(result.timestamp) ? result.timestamp : [];
      const qObj = (result.indicators && Array.isArray(result.indicators.quote) && result.indicators.quote[0]) || {};
      const closes = Array.isArray(qObj.close) ? qObj.close : [];
      const opens = Array.isArray(qObj.open) ? qObj.open : [];
      const highs = Array.isArray(qObj.high) ? qObj.high : [];
      const lows = Array.isArray(qObj.low) ? qObj.low : [];

      const bars = [];
      for (let i = 0; i < ts.length; i++) {
        const cVal = Number(closes[i]);
        if (!isFinite(cVal) || cVal <= 0) continue;
        const d = new Date(Number(ts[i]) * 1000);
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const adjC = (symKey === 'JPY100' && cVal < 50) ? Number((cVal * 100).toFixed(2)) : cVal;
        bars.push({
          t: dateStr,
          o: Number(opens[i]) || adjC,
          h: Number(highs[i]) || adjC,
          l: Number(lows[i]) || adjC,
          c: adjC
        });
      }
      if (bars.length) {
        charts[symKey] = bars;
        if (symKey === 'JPY100') {
          const lastAdj = bars[bars.length - 1].c;
          if (lastAdj > 0) jpy100Krw = lastAdj;
        }
      }
    } catch (e) {}
  }

  const tasks = [];
  rawTickers.forEach((t) => {
    if (/^\d{6}$/.test(t)) {
      tasks.push(fetchYahooQuote(t, `${t}.KS`));
    } else {
      tasks.push(fetchYahooQuote(t, t));
    }
  });
  extraKeys.forEach((ek) => {
    tasks.push(fetchYahooQuote(ek, extraMap[ek]));
  });
  await Promise.all(tasks);

  let goldKrw1g = null;
  if (prices.GOLD && prices.GOLD > 0) {
    goldKrw1g = Math.round((Number(prices.GOLD) * fxRate) / 31.1034768);
  }

  let nasdaqDrawdownPct = 0;
  const nqBars = charts.NQ || charts.QQQ || charts.QQQM;
  if (Array.isArray(nqBars) && nqBars.length) {
    const highMax = Math.max.apply(null, nqBars.map((b) => Number(b.h || b.c) || 0));
    const curLast = Number(nqBars[nqBars.length - 1].c) || 0;
    if (highMax > 0 && curLast > 0) {
      nasdaqDrawdownPct = Number((((curLast - highMax) / highMax) * 100).toFixed(1));
    }
  }

  return res.status(200).json({
    ok: true,
    fxRate,
    jpy100Krw,
    goldKrw1g,
    nasdaqDrawdownPct,
    fearGreed,
    cryptoFearGreed,
    prices,
    regularPrices,
    prePostPrices,
    priceSources,
    charts,
    dividends,
    biotechNews: []
  });
}
