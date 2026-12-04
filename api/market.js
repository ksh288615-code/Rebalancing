export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // 한글 종목명 -> 코스피/코스닥 6자리 종목코드 검색 (?action=search&q=...)
  if (req.query.action === 'search') {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.status(200).json({ ok: true, items: [] });
    }
    try {
      const searchUrl = `https://ac.stock.naver.com/ac?q=${encodeURIComponent(q)}&target=stock&st=111&r_lt=111&ng=1&cnt=8`;
      const sRes = await fetch(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://m.stock.naver.com/'
        }
      });
      if (sRes.ok) {
        const sJson = await sRes.json();
        const rawList = Array.isArray(sJson?.items) ? sJson.items : [];
        const items = rawList
          .map((row) => {
            const code = String(row?.code || '').trim();
            const name = String(row?.name || '').trim();
            const market = String(row?.typeName || row?.nationCode || '').trim();
            return { code, name, market };
          })
          .filter((it) => /^\d{6}$/.test(it.code) && it.name);
        return res.status(200).json({ ok: true, items });
      }
    } catch (e) {}
    return res.status(200).json({ ok: true, items: [] });
  }

  try {
    const rawTickers = String(req.query.tickers || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const rawExtra = String(req.query.extra || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const EXTRA_ALIAS_MAP = {
      SP500: '^GSPC',
      NASDAQ: '^IXIC',
      NQ: 'NQ=F',
      SOX: '^SOX',
      KOSPI: '^KS11',
      KOSPI_NIGHT: 'EWY',
      BTC: 'BTC-USD',
      ETH: 'ETH-USD',
      GOLD: 'GLD',
      KRX_GOLD: 'GLD',
      FX: 'KRW=X'
    };

    const BUCKET_PROXY_MAP = {
      '금 현물/헤지': 'GLD',
      '배당성장': 'SCHD',
      '커버드콜 인컴': 'GPIQ',
      '나스닥 성장': 'QQQM'
    };

    function toYahooSymbol(sym) {
      const upper = String(sym || '').trim().toUpperCase();
      if (!upper) return '';
      if (EXTRA_ALIAS_MAP[upper]) return EXTRA_ALIAS_MAP[upper];
      if (/^\d{6}$/.test(upper)) return `${upper}.KS`;
      return upper;
    }

    function calcWilderRsiSeries(closes, period = 14) {
      const out = new Array(closes.length).fill(null);
      if (!Array.isArray(closes) || closes.length <= period) return out;
      let gainSum = 0;
      let lossSum = 0;
      for (let i = 1; i <= period; i++) {
        const diff = closes[i] - closes[i - 1];
        if (diff >= 0) gainSum += diff;
        else lossSum += Math.abs(diff);
      }
      let avgGain = gainSum / period;
      let avgLoss = lossSum / period;
      out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

      for (let j = period + 1; j < closes.length; j++) {
        const d = closes[j] - closes[j - 1];
        avgGain = (avgGain * (period - 1) + (d > 0 ? d : 0)) / period;
        avgLoss = (avgLoss * (period - 1) + (d < 0 ? Math.abs(d) : 0)) / period;
        out[j] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
      }
      return out;
    }

    function calcBollingerPos(closes, period = 20) {
      if (!Array.isArray(closes) || closes.length < period) return 'mid';
      const slice = closes.slice(-period);
      const mean = slice.reduce((a, b) => a + b, 0) / period;
      const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
      const std = Math.sqrt(variance);
      if (std <= 0) return 'mid';

      const last = slice[slice.length - 1];
      const upper = mean + 2 * std;
      const lower = mean - 2 * std;

      if (last <= lower) return 'lower';
      if (last < mean - 0.5 * std) return 'mid_low';
      if (last >= upper) return 'upper';
      if (last > mean + 0.5 * std) return 'mid_high';
      return 'mid';
    }

    // 국내 코스피·코스닥 6자리 종목 실시간/당일 종가 조회 (네이버 증권 모바일 API)
    async function fetchNaverKrStockPrice(code) {
      try {
        const url = `https://m.stock.naver.com/api/stock/${encodeURIComponent(code)}/basic`;
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Referer: `https://m.stock.naver.com/domestic/stock/${code}/total`
          },
          cache: 'no-store'
        });
        if (!res.ok) return null;
        const json = await res.json();
        const rawPrice = String(json?.closePrice || '').replace(/,/g, '').trim();
        const numPrice = Number(rawPrice);
        if (!isNaN(numPrice) && numPrice > 0) {
          const marketCode = String(json?.stockExchangeType?.code || json?.marketStatus || '').toUpperCase();
          return {
            price: numPrice,
            isKosdaq: marketCode.includes('KOSDAQ') || marketCode === 'KQ'
          };
        }
      } catch (e) {}
      return null;
    }

    async function fetchLatestPrePostPrice5m(yahooSym) {
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          yahooSym
        )}?interval=5m&range=1d&includePrePost=true`;
        const response = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        if (!response.ok) return null;
        const json = await response.json();
        const result = json?.chart?.result?.[0];
        if (!result) return null;

        const meta = result.meta || {};
        if (typeof meta.postMarketPrice === 'number' && meta.postMarketPrice > 0) {
          return Number(meta.postMarketPrice);
        }
        if (typeof meta.preMarketPrice === 'number' && meta.preMarketPrice > 0) {
          return Number(meta.preMarketPrice);
        }

        const q = result.indicators?.quote?.[0] || {};
        const closes = q.close || [];
        for (let i = closes.length - 1; i >= 0; i--) {
          if (typeof closes[i] === 'number' && closes[i] > 0) {
            return Number(closes[i]);
          }
        }
      } catch (e) {}
      return null;
    }

    async function fetchYahooQuoteAndBars(yahooSym, withPrePost = true) {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        yahooSym
      )}?interval=1d&range=3mo&includePrePost=${withPrePost ? 'true' : 'false'}`;

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0'
        }
      });
      if (!response.ok) return null;

      const json = await response.json();
      const result = json?.chart?.result?.[0];
      if (!result) return null;

      const meta = result.meta || {};
      const ts = result.timestamp || [];
      const q = result.indicators?.quote?.[0] || {};
      const rawBars = [];

      for (let i = 0; i < ts.length; i++) {
        if (q.open?.[i] == null || q.high?.[i] == null || q.low?.[i] == null || q.close?.[i] == null) {
          continue;
        }
        const dt = new Date(ts[i] * 1000);
        rawBars.push({
          date: `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')}`,
          o: Number(q.open[i]),
          h: Number(q.high[i]),
          l: Number(q.low[i]),
          c: Number(q.close[i])
        });
      }

      const closes = rawBars.map((b) => b.c);
      const rsis = calcWilderRsiSeries(closes, 14);
      rawBars.forEach((b, idx) => {
        b.rsi = rsis[idx];
      });

      const regularPrice =
        typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
          ? meta.regularMarketPrice
          : rawBars.length
          ? rawBars[rawBars.length - 1].c
          : null;

      let extPrice = null;
      if (typeof meta.postMarketPrice === 'number' && meta.postMarketPrice > 0) {
        extPrice = meta.postMarketPrice;
      } else if (typeof meta.preMarketPrice === 'number' && meta.preMarketPrice > 0) {
        extPrice = meta.preMarketPrice;
      }

      if (withPrePost && !extPrice) {
        extPrice = await fetchLatestPrePostPrice5m(yahooSym);
      }

      return {
        regularPrice,
        extPrice,
        bars: rawBars.slice(-45),
        latestRsi: rsis.length ? rsis[rsis.length - 1] : null,
        bbPos: calcBollingerPos(closes, 20)
      };
    }

    async function fetchSymbolWithKrFallback(origSym) {
      const upper = String(origSym || '').trim().toUpperCase();
      if (!upper) return null;

      if (/^\d{6}$/.test(upper)) {
        const naverData = await fetchNaverKrStockPrice(upper);
        // 네이버에서 코스닥 여부까지 판별해 .KQ / .KS 순서 최적화
        const firstSuffix = naverData?.isKosdaq ? '.KQ' : '.KS';
        const secondSuffix = naverData?.isKosdaq ? '.KS' : '.KQ';

        let yData = await fetchYahooQuoteAndBars(`${upper}${firstSuffix}`, false);
        if (!yData || (!yData.regularPrice && (!yData.bars || !yData.bars.length))) {
          yData = await fetchYahooQuoteAndBars(`${upper}${secondSuffix}`, false);
        }

        if (naverData && naverData.price > 0) {
          const bars = yData?.bars || [];
          if (bars.length) {
            bars[bars.length - 1].c = naverData.price;
          }
          return {
            regularPrice: naverData.price,
            extPrice: null,
            bars,
            latestRsi: yData?.latestRsi ?? null,
            bbPos: yData?.bbPos || 'mid'
          };
        }
        return yData;
      }

      return await fetchYahooQuoteAndBars(toYahooSymbol(upper), true);
    }

    async function fetchFearGreedIndex() {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        Referer: 'https://edition.cnn.com/markets/fear-and-greed',
        Origin: 'https://edition.cnn.com'
      };

      try {
        const fgRes = await fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', {
          headers,
          cache: 'no-store'
        });
        if (fgRes.ok) {
          const fgJson = await fgRes.json();
          const histArr = fgJson?.fear_and_greed_historical?.data;
          const lastHist = Array.isArray(histArr) && histArr.length ? histArr[histArr.length - 1]?.y : null;
          const rawScore = fgJson?.fear_and_greed?.score ?? lastHist;
          const num = Number(rawScore);
          if (!isNaN(num) && num >= 0 && num <= 100) {
            return Math.round(num);
          }
        }
      } catch (e) {}

      return 50;
    }

    async function fetchCryptoFearGreedIndex() {
      try {
        const cRes = await fetch('https://api.alternative.me/fng/?limit=1', {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          cache: 'no-store'
        });
        if (cRes.ok) {
          const cJson = await cRes.json();
          const val = Number(cJson?.data?.[0]?.value);
          if (!isNaN(val) && val >= 0 && val <= 100) {
            return Math.round(val);
          }
        }
      } catch (e) {}
      return 50;
    }

    const symbolSet = new Set([
      ...rawTickers,
      ...rawExtra,
      'FX',
      'GOLD',
      'SP500',
      'NASDAQ',
      'NQ',
      'SOX',
      'KOSPI',
      'KOSPI_NIGHT',
      'BTC',
      'ETH',
      'SCHD',
      'GPIQ',
      'QQQM'
    ]);

    const fetchedMap = {};
    await Promise.all(
      Array.from(symbolSet).map(async (sym) => {
        try {
          const data = await fetchSymbolWithKrFallback(sym);
          if (data) fetchedMap[sym] = data;
        } catch (e) {}
      })
    );

    const fxRate = fetchedMap.FX?.regularPrice || 1327.73;
    const gldUsd = fetchedMap.GOLD?.regularPrice || null;
    const goldKrw1g =
      gldUsd && fxRate ? Math.round((gldUsd * fxRate) / 31.1034768) : null;

    const prices = {};
    const regularPrices = {};
    const prePostPrices = {};
    const priceSources = {};
    const charts = {};

    Object.keys(fetchedMap).forEach((sym) => {
      const item = fetchedMap[sym];
      if (!item) return;

      if (sym === 'GOLD' || sym === 'KRX_GOLD') {
        if (goldKrw1g) {
          prices[sym] = goldKrw1g;
          regularPrices[sym] = goldKrw1g;
          priceSources[sym] = 'GLD환산(1g)';
        }
      } else if (item.regularPrice) {
        regularPrices[sym] = item.regularPrice;
        const hasExt =
          typeof item.extPrice === 'number' &&
          item.extPrice > 0 &&
          !/^\d{6}$/.test(sym);

        prices[sym] = hasExt ? item.extPrice : item.regularPrice;
        priceSources[sym] = hasExt ? '장외' : '본장';
      }

      if (
        typeof item.extPrice === 'number' &&
        item.extPrice > 0 &&
        sym !== 'GOLD' &&
        sym !== 'KRX_GOLD' &&
        !/^\d{6}$/.test(sym)
      ) {
        prePostPrices[sym] = item.extPrice;
      }

      if (Array.isArray(item.bars) && item.bars.length >= 2) {
        charts[sym] = item.bars;
      }
    });

    const indicators = {};
    Object.keys(BUCKET_PROXY_MAP).forEach((bucketKey) => {
      const proxySym = BUCKET_PROXY_MAP[bucketKey];
      const proxyData = fetchedMap[proxySym];
      indicators[bucketKey] = {
        rsi:
          proxyData && typeof proxyData.latestRsi === 'number' && !isNaN(proxyData.latestRsi)
            ? Math.round(proxyData.latestRsi)
            : 50,
        bb: proxyData?.bbPos || 'mid'
      };
    });

    const [fearGreed, cryptoFearGreed] = await Promise.all([
      fetchFearGreedIndex(),
      fetchCryptoFearGreedIndex()
    ]);

    return res.status(200).json({
      ok: true,
      fxRate,
      goldKrw1g,
      fearGreed,
      cryptoFearGreed,
      prices,
      regularPrices,
      prePostPrices,
      priceSources,
      indicators,
      charts
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'market api error'
    });
  }
}
