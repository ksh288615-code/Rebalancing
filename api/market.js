module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  const defaultUs = ['GPIQ', 'QLD', 'QQQM'];
  const defaultKr = ['411060', '452360', '441680'];

  const extraRaw = (req.query && req.query.tickers) ? String(req.query.tickers) : '';
  const extraList = extraRaw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s.length > 0 && s.length <= 15);

  const usSet = new Set(defaultUs);
  const krSet = new Set(defaultKr);

  for (const sym of extraList) {
    if (/^\d{6}$/.test(sym)) { krSet.add(sym); } else if (/^[A-Z0-9.\-^=]+$/.test(sym)) {
      usSet.add(sym);
    }
  }

  async function fetchLiveQuote(symbol) {
    const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
    for (const host of hosts) {
      try {
        const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1m&includePrePost=true&_=${Date.now()}`;
        const r = await fetch(url, {
          signal: AbortSignal.timeout(6500),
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

  async function fetchDailySeries(symbol) {
    const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
    for (const host of hosts) {
      try {
        const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
        const r = await fetch(url, { signal: AbortSignal.timeout(6500), headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!r.ok) continue;
        const data = await r.json();
        const result = data && data.chart && data.chart.result && data.chart.result[0];
        if (!result) continue;
        const timestamps = result.timestamp || [];
        const quote = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
        const rawCloses = quote.close || [];
        const rawOpens = quote.open || [];
        const rawHighs = quote.high || [];
        const rawLows = quote.low || [];

        const bars = [];
        for (let i = 0; i < rawCloses.length; i++) {
          const c = rawCloses[i];
          if (typeof c === 'number' && !isNaN(c) && c > 0) {
            const ts = timestamps[i] ? timestamps[i] * 1000 : Date.now();
            const d = new Date(ts);
            const dateStr = (d.getMonth() + 1) + '/' + d.getDate();
            bars.push({
              date: dateStr,
              o: typeof rawOpens[i] === 'number' && !isNaN(rawOpens[i]) ? Math.round(rawOpens[i] * 100) / 100 : Math.round(c * 100) / 100,
              h: typeof rawHighs[i] === 'number' && !isNaN(rawHighs[i]) ? Math.round(rawHighs[i] * 100) / 100 : Math.round(c * 100) / 100,
              l: typeof rawLows[i] === 'number' && !isNaN(rawLows[i]) ? Math.round(rawLows[i] * 100) / 100 : Math.round(c * 100) / 100,
              c: Math.round(c * 100) / 100
            });
          }
        }
        if (bars.length >= 15) return bars;
      } catch (e) {}
    }
    return [];
  }

  async function fetchNaverPrice(code) {
    try {
      const url = `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'Mozilla/5.0' } });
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

  async function fetchKrxGoldSpot() {
    try {
      const url = 'https://m.stock.naver.com/front-api/marketIndex/productDetail?category=metals&reutersCode=M04020000';
      const r = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) return null;
      const data = await r.json();
      const raw = data && data.result && (data.result.closePrice || data.result.calcPrice);
      if (!raw) return null;
      const val = Number(String(raw).replace(/,/g, ''));
      return val > 0 ? Math.round(val) : null;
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

  function calcRSISeries(closes, period = 14) {
    const out = [];
    if (!closes || closes.length < period + 2) return out;
    for (let endIdx = period + 1; endIdx < closes.length; endIdx++) {
      const slice = closes.slice(0, endIdx + 1);
      out.push(Math.round(calcRSI(slice, period) * 10) / 10);
    }
    return out;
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
    const usArray = Array.from(usSet);
    const krArray = Array.from(krSet);

    const [
      usResults,
      krResults,
      fx,
      goldOz,
      krxGold1g,
      sGold,
      sSchd,
      sGpiq,
      sQld,
      sFx,
      sNdx,
      sKospi
    ] = await Promise.all([
      Promise.all(usArray.map(async (sym) => [sym, await fetchLiveQuote(sym)])),
      Promise.all(krArray.map(async (code) => [code, await fetchNaverPrice(code)])),
      fetchLiveQuote('KRW=X'),
      fetchLiveQuote('GC=F'),
      fetchKrxGoldSpot(),
      fetchDailySeries('GLD'),
      fetchDailySeries('SCHD'),
      fetchDailySeries('GPIQ'),
      fetchDailySeries('QLD'),
      fetchDailySeries('KRW=X'),
      fetchDailySeries('^IXIC'),
      fetchDailySeries('^KS11')
    ]);

    const quotes = {};
    const quoteSources = {};
    let qldState = '';

    for (const [sym, info] of usResults) {
      if (info) {
        quotes[sym] = info.price;
        quoteSources[sym] = info.source;
        if (sym === 'QLD') qldState = info.state || '';
      }
    }

    for (const [code, info] of krResults) {
      if (info) {
        quotes[code] = info.price;
        quoteSources[code] = info.source;
      }
    }

    const fxVal = fx ? fx.price : null;
    const goldOzVal = goldOz ? goldOz.price : null;
    const intlGold1gKrw = (fxVal && goldOzVal) ? Math.round((goldOzVal * fxVal) / 31.1034768) : null;
    const goldKrw1g = krxGold1g || intlGold1gKrw;

    const prices = { ...quotes };
    const priceSources = { ...quoteSources };
    if (goldKrw1g) {
      prices.GOLD = goldKrw1g;
      priceSources.GOLD = krxGold1g ? 'KRX금1g' : '국제금환산';
    } else if (quotes['411060']) {
      prices.GOLD = quotes['411060'];
      priceSources.GOLD = quoteSources['411060'];
    }
    if (quotes['452360']) { prices.SOL_SCHD = quotes['452360']; priceSources.SOL_SCHD = quoteSources['452360']; }
    if (quotes['441680']) { prices.TIGER_CC = quotes['441680']; priceSources.TIGER_CC = quoteSources['441680']; }

    const cGold = sGold.map((b) => b.c);
    const cSchd = sSchd.map((b) => b.c);
    const cGpiq = sGpiq.map((b) => b.c);
    const cQld = sQld.map((b) => b.c);

    const indicators = {
      '금 현물/헤지': { rsi: Math.round(calcRSI(cGold)), bb: calcBollingerPos(cGold) },
      '배당성장': { rsi: Math.round(calcRSI(cSchd)), bb: calcBollingerPos(cSchd) },
      '커버드콜 인컴': { rsi: Math.round(calcRSI(cGpiq)), bb: calcBollingerPos(cGpiq) },
      '나스닥 성장': { rsi: Math.round(calcRSI(cQld)), bb: calcBollingerPos(cQld) }
    };

    function attachRsi(bars) {
      const sliced = bars.slice(-45);
      const allCloses = bars.map((b) => b.c);
      const rsiAll = calcRSISeries(allCloses, 14);
      const offset = allCloses.length - sliced.length;
      return sliced.map((b, idx) => {
        const fullIdx = offset + idx;
        const rsiIdx = fullIdx - (allCloses.length - rsiAll.length);
        const rsiVal = (rsiIdx >= 0 && rsiIdx < rsiAll.length) ? rsiAll[rsiIdx] : null;
        return { ...b, rsi: rsiVal };
      });
    }

    const charts = {
      GOLD: attachRsi(sGold),
      FX: attachRsi(sFx),
      NASDAQ: attachRsi(sNdx),
      KOSPI: attachRsi(sKospi)
    };

    const mode = qldState === 'REGULAR' ? 'REGULAR_LIVE' : ((qldState === 'PRE' || qldState === 'POST') ? 'EXTENDED_LIVE' : 'CLOSE_SYNC');

    return res.status(200).json({
      ok: true,
      mode,
      updatedAt: new Date().toISOString(),
      fxRate: fxVal,
      goldKrw1g,
      goldUsdOz: goldOzVal,
      prices,
      priceSources,
      indicators,
      charts
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
