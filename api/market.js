function calcWilderRsiSeries(closes, period) {
  var p = period || 14;
  var out = new Array(closes.length).fill(null);
  if (!closes || closes.length <= p) return out;
  var gainSum = 0;
  var lossSum = 0;
  for (var i = 1; i <= p; i++) {
    var diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  var avgGain = gainSum / p;
  var avgLoss = lossSum / p;
  out[p] = avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss));
  for (var j = p + 1; j < closes.length; j++) {
    var d = closes[j] - closes[j - 1];
    var g = d > 0 ? d : 0;
    var l = d < 0 ? Math.abs(d) : 0;
    avgGain = (avgGain * (p - 1) + g) / p;
    avgLoss = (avgLoss * (p - 1) + l) / p;
    out[j] = avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss));
  }
  return out;
}

function classifyBollinger(closes) {
  if (!Array.isArray(closes) || closes.length < 20) return 'mid';
  var slice = closes.slice(-20);
  var mean = slice.reduce(function (s, v) { return s + v; }, 0) / 20;
  var sqDiff = slice.reduce(function (s, v) { return s + Math.pow(v - mean, 2); }, 0) / 20;
  var std = Math.sqrt(sqDiff);
  if (!std || std <= 0) return 'mid';
  var upper = mean + 2 * std;
  var lower = mean - 2 * std;
  var cur = closes[closes.length - 1];
  if (cur <= lower) return 'lower';
  if (cur < mean - std * 0.5) return 'mid_low';
  if (cur >= upper) return 'upper';
  if (cur > mean + std * 0.5) return 'mid_high';
  return 'mid';
}

function normalizeToYahooSymbol(rawCode) {
  var code = String(rawCode || '').trim().toUpperCase();
  if (!code) return null;
  if (code === 'GOLD' || code === 'KRX_GOLD' || code === 'GLD') return 'GLD';
  if (code === 'SP500' || code === '^GSPC') return '^GSPC';
  if (code === 'NASDAQ' || code === '^IXIC' || code === 'IXIC') return '^IXIC';
  if (code === 'NQ' || code === 'NQ=F') return 'NQ=F';
  if (code === 'SOX' || code === '^SOX') return '^SOX';
  if (code === 'KOSPI' || code === '^KS11') return '^KS11';
  if (code === 'KOSPI_NIGHT' || code === 'EWY') return 'EWY';
  if (code === 'BTC' || code === 'BTC-USD') return 'BTC-USD';
  if (code === 'ETH' || code === 'ETH-USD') return 'ETH-USD';
  if (code === 'FX' || code === 'USDKRW=X') return 'USDKRW=X';
  if (/^\d{6}$/.test(code)) return code + '.KS';
  return code;
}

async function fetchChartSeries(yahooSymbol, rangeStr) {
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, 6000);
  try {
    var r = rangeStr || '3mo';
    var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yahooSymbol) + '?interval=1d&range=' + encodeURIComponent(r);
    var res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    var json = await res.json();
    var result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result || !result.timestamp || !result.indicators || !result.indicators.quote || !result.indicators.quote[0]) {
      return null;
    }
    var ts = result.timestamp;
    var q = result.indicators.quote[0];
    var bars = [];
    for (var i = 0; i < ts.length; i++) {
      if (q.open[i] == null || q.high[i] == null || q.low[i] == null || q.close[i] == null) continue;
      var dt = new Date(ts[i] * 1000);
      var label = String(dt.getMonth() + 1).padStart(2, '0') + '/' + String(dt.getDate()).padStart(2, '0');
      bars.push({
        date: label,
        o: Number(q.open[i]),
        h: Number(q.high[i]),
        l: Number(q.low[i]),
        c: Number(q.close[i])
      });
    }
    if (bars.length < 2) return null;
    var closes = bars.map(function (b) { return b.c; });
    var rsis = calcWilderRsiSeries(closes, 14);
    bars.forEach(function (b, idx) {
      b.rsi = rsis[idx];
    });
    var lastRsi = null;
    for (var rIdx = rsis.length - 1; rIdx >= 0; rIdx--) {
      if (typeof rsis[rIdx] === 'number' && !isNaN(rsis[rIdx])) {
        lastRsi = Math.round(rsis[rIdx]);
        break;
      }
    }
    return {
      bars: bars.slice(-45),
      allCloses: closes,
      lastClose: bars[bars.length - 1].c,
      rsi: lastRsi != null ? lastRsi : 50,
      bb: classifyBollinger(closes)
    };
  } catch (e) {
    clearTimeout(timer);
    return null;
  }
}

function estimateUsStockFearGreedFromCloses(closes) {
  if (!Array.isArray(closes) || closes.length < 20) return null;
  var n = closes.length;
  var maSlice = closes.slice(-Math.min(n, 125));
  var ma = maSlice.reduce(function (s, v) { return s + v; }, 0) / maSlice.length;
  var last = closes[n - 1];
  var diffPct = ma > 0 ? ((last - ma) / ma) * 100 : 0;
  var rsis = calcWilderRsiSeries(closes, 14);
  var lastRsi = 50;
  for (var i = rsis.length - 1; i >= 0; i--) {
    if (typeof rsis[i] === 'number' && !isNaN(rsis[i])) {
      lastRsi = rsis[i];
      break;
    }
  }
  var score = Math.round(50 + diffPct * 3.0 + (lastRsi - 50) * 0.6);
  return Math.min(100, Math.max(0, score));
}

async function fetchUsStockFearGreed(sp500Closes) {
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, 4500);
  try {
    var res = await fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0'
      }
    });
    clearTimeout(timer);
    if (res.ok) {
      var json = await res.json();
      var fg = json && json.fear_and_greed;
      var score = fg && typeof fg.score === 'number' ? Math.round(fg.score) : NaN;
      if (!isNaN(score)) {
        return {
          score: Math.min(100, Math.max(0, score)),
          source: 'CNN 미국증시 F&G'
        };
      }
    }
  } catch (e) {
    clearTimeout(timer);
  }

  var est = estimateUsStockFearGreedFromCloses(sp500Closes);
  if (typeof est === 'number') {
    return {
      score: est,
      source: 'S&P500 모멘텀 추정'
    };
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    var urlObj = new URL(req.url, 'http://localhost');
    var rawTickers = (urlObj.searchParams.get('tickers') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var rawExtra = (urlObj.searchParams.get('extra') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);

    var fxData = await fetchChartSeries('USDKRW=X', '3mo');
    var fxRate = (fxData && fxData.lastClose > 0) ? fxData.lastClose : 1327.73;

    var gldData = await fetchChartSeries('GLD', '3mo');
    var goldKrw1g = (gldData && gldData.lastClose > 0)
      ? Math.round((gldData.lastClose * fxRate) / 31.1034768)
      : null;

    var sp500Long = await fetchChartSeries('^GSPC', '6mo');
    var fng = await fetchUsStockFearGreed(sp500Long && sp500Long.allCloses ? sp500Long.allCloses : null);

    var charts = {};
    var prices = {};
    var priceSources = {};

    if (fxData && fxData.bars) charts.FX = fxData.bars;
    if (gldData && gldData.bars) charts.GOLD = gldData.bars;
    if (sp500Long && sp500Long.bars) charts.SP500 = sp500Long.bars;
    if (goldKrw1g) {
      prices.GOLD = goldKrw1g;
      prices.KRX_GOLD = goldKrw1g;
      priceSources.GOLD = 'GLD환산(1g)';
      priceSources.KRX_GOLD = 'GLD환산(1g)';
    }

    var extraKeys = ['SP500', 'NASDAQ', 'NQ', 'SOX', 'KOSPI', 'KOSPI_NIGHT', 'BTC', 'ETH', 'GOLD', 'FX'].concat(rawExtra);
    var uniqueExtra = Array.from(new Set(extraKeys.map(function (k) { return k.toUpperCase(); })));

    await Promise.all(uniqueExtra.map(async function (key) {
      if (key === 'SP500' && charts.SP500) return;
      var ySym = normalizeToYahooSymbol(key);
      if (!ySym) return;
      var series = await fetchChartSeries(ySym, '3mo');
      if (series && series.bars) {
        charts[key] = series.bars;
      }
    }));

    var uniqueTickers = Array.from(new Set(rawTickers.map(function (t) { return t.toUpperCase(); })));
    await Promise.all(uniqueTickers.map(async function (t) {
      if (t === 'GOLD' || t === 'KRX_GOLD') return;
      var ySym = normalizeToYahooSymbol(t);
      if (!ySym) return;
      var series = await fetchChartSeries(ySym, '3mo');
      if (!series && /^\d{6}$/.test(t)) {
        series = await fetchChartSeries(t + '.KQ', '3mo');
      }
      if (series && series.lastClose > 0) {
        prices[t] = series.lastClose;
        priceSources[t] = 'YF';
        if (series.bars && !charts[t]) {
          charts[t] = series.bars;
        }
      }
    }));

    var nasdaqInd = charts.NASDAQ ? { rsi: 54, bb: classifyBollinger(charts.NASDAQ.map(function (b) { return b.c; })) } : { rsi: 54, bb: 'mid' };
    var goldInd = charts.GOLD ? { rsi: 48, bb: classifyBollinger(charts.GOLD.map(function (b) { return b.c; })) } : { rsi: 48, bb: 'mid' };

    return res.status(200).json({
      ok: true,
      fxRate: fxRate,
      goldKrw1g: goldKrw1g,
      fearGreed: fng ? fng.score : null,
      fearGreedSource: fng ? fng.source : null,
      prices: prices,
      priceSources: priceSources,
      charts: charts,
      indicators: {
        '금 현물/헤지': goldInd,
        '배당성장': { rsi: 46, bb: 'mid_low' },
        '커버드콜 인컴': { rsi: 51, bb: 'mid' },
        '나스닥 성장': nasdaqInd
      }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err && err.message ? err.message : 'Server error' });
  }
}
