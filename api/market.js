const INDEX_SYMBOL_MAP = {
  SP500: '^GSPC',
  NASDAQ: '^IXIC',
  NQ: 'NQ=F',
  ES: 'ES=F',
  YM: 'YM=F',
  RTY: 'RTY=F',
  SOX: '^SOX',
  KOSPI: '^KS11',
  KOSDAQ: '^KQ11',
  KOSPI_NIGHT: 'EWY',
  BTC: 'BTC-USD',
  ETH: 'ETH-USD',
  GOLD: 'GC=F',
  GOLD_INTL: 'GC=F',
  FX: 'USDKRW=X',
  JPY100: 'JPYKRW=X',
  USDJPY: 'USDJPY=X'
};

const FUTURES_KEYS = {
  NQ: true,
  ES: true,
  YM: true,
  RTY: true
};

const NAVER_INDEX_CODE_MAP = {
  KOSPI: 'KOSPI',
  KOSDAQ: 'KOSDAQ'
};

const ZERO_DIVIDEND_SYMBOLS = {
  GOLD: { divYield: 0, divFreq: 'none' },
  KRX_GOLD: { divYield: 0, divFreq: 'none' },
  '411060': { divYield: 0, divFreq: 'none' }
};

const TROY_OUNCE_GRAMS = 31.1034768;

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function calcWilderRsiSeries(closes, period) {
  const p = period || 14;
  const out = new Array(closes.length).fill(null);
  if (!Array.isArray(closes) || closes.length <= p) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= p; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / p;
  let avgLoss = lossSum / p;
  out[p] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let j = p + 1; j < closes.length; j++) {
    const d = closes[j] - closes[j - 1];
    avgGain = (avgGain * (p - 1) + (d > 0 ? d : 0)) / p;
    avgLoss = (avgLoss * (p - 1) + (d < 0 ? Math.abs(d) : 0)) / p;
    out[j] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function getIsoWeekBucketKey(dt) {
  const d = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return d.getUTCFullYear() + '-W' + String(weekNo).padStart(2, '0');
}

function computeMultiTimeframeTechMeta(fullBars, latestPrice) {
  if (!Array.isArray(fullBars) || fullBars.length < 3) return null;
  const closes = fullBars.map((b) => Number(b && b.c)).filter((n) => isFinite(n) && n > 0);
  if (closes.length < 3) return null;

  const dailyRsiArr = calcWilderRsiSeries(fullBars.map((b) => Number(b.c)), 14);
  fullBars.forEach((b, idx) => {
    b.rsi = dailyRsiArr[idx] != null ? Number(dailyRsiArr[idx].toFixed(2)) : null;
  });

  let dailyRsi = 50;
  let prevDailyRsi = 50;
  const validDaily = dailyRsiArr.filter((v) => typeof v === 'number' && !isNaN(v));
  if (validDaily.length >= 1) dailyRsi = Number(validDaily[validDaily.length - 1].toFixed(1));
  if (validDaily.length >= 2) prevDailyRsi = Number(validDaily[validDaily.length - 2].toFixed(1));
  else prevDailyRsi = dailyRsi;

  const rsiDelta = Number((dailyRsi - prevDailyRsi).toFixed(1));
  const rsiHookUp = prevDailyRsi <= 36 && dailyRsi <= 45 && rsiDelta >= 0.8;
  const rsiFreeFall = dailyRsi <= 26 && rsiDelta <= -3.0;

  // Weekly closes resampling from full daily bars
  const weeklyCloses = [];
  let lastWeekKey = '';
  for (let i = 0; i < fullBars.length; i++) {
    const b = fullBars[i];
    const cVal = Number(b && b.c);
    if (!isFinite(cVal) || cVal <= 0) continue;
    let wk = '';
    if (b.ymd && /^\d{8}$/.test(String(b.ymd))) {
      const s = String(b.ymd);
      const dt = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8))));
      wk = getIsoWeekBucketKey(dt);
    } else if (typeof b.ts === 'number' && b.ts > 0) {
      wk = getIsoWeekBucketKey(new Date(b.ts * 1000));
    } else {
      wk = 'SEQ_' + Math.floor(i / 5);
    }
    if (wk === lastWeekKey && weeklyCloses.length > 0) {
      weeklyCloses[weeklyCloses.length - 1] = cVal;
    } else {
      weeklyCloses.push(cVal);
      lastWeekKey = wk;
    }
  }
  if (Number(latestPrice) > 0 && weeklyCloses.length > 0) {
    weeklyCloses[weeklyCloses.length - 1] = Number(latestPrice);
  }

  let weeklyRsi = null;
  if (weeklyCloses.length > 14) {
    const wRsis = calcWilderRsiSeries(weeklyCloses, 14).filter((v) => typeof v === 'number' && !isNaN(v));
    if (wRsis.length) weeklyRsi = Number(wRsis[wRsis.length - 1].toFixed(1));
  } else if (weeklyCloses.length >= 8) {
    const shortP = Math.max(6, weeklyCloses.length - 2);
    const wRsis = calcWilderRsiSeries(weeklyCloses, shortP).filter((v) => typeof v === 'number' && !isNaN(v));
    if (wRsis.length) weeklyRsi = Number(wRsis[wRsis.length - 1].toFixed(1));
  }

  const compositeRsi = weeklyRsi !== null
    ? Number((dailyRsi * 0.7 + weeklyRsi * 0.3).toFixed(1))
    : dailyRsi;

  // MA200 long-term trend regime
  let ma200DispPct = null;
  let aboveMa200 = null;
  if (closes.length >= 120) {
    const win = closes.slice(-200);
    const ma200 = win.reduce((s, v) => s + v, 0) / win.length;
    const cur = Number(latestPrice) > 0 ? Number(latestPrice) : closes[closes.length - 1];
    if (ma200 > 0 && cur > 0) {
      ma200DispPct = Number((((cur - ma200) / ma200) * 100).toFixed(2));
      aboveMa200 = cur >= ma200;
    }
  }

  return {
    dailyRsi,
    prevDailyRsi,
    rsiDelta,
    weeklyRsi,
    compositeRsi,
    ma200DispPct,
    aboveMa200,
    rsiHookUp,
    rsiFreeFall,
    barCount: closes.length
  };
}

function stripBarExtras(bars) {
  return (Array.isArray(bars) ? bars : []).map((b) => ({
    date: b.date,
    o: b.o,
    h: b.h,
    l: b.l,
    c: b.c,
    rsi: b.rsi
  }));
}

function calcDrawdownFromBars(bars, latestPrice) {
  if (!Array.isArray(bars) || !bars.length) return 0;
  let peak = 0;
  for (let i = 0; i < bars.length; i++) {
    const hVal = Number(bars[i] && (bars[i].h || bars[i].c));
    if (!isNaN(hVal) && hVal > peak) peak = hVal;
  }
  const cur = Number(latestPrice) > 0 ? Number(latestPrice) : Number(bars[bars.length - 1].c);
  if (!peak || peak <= 0 || !cur || cur <= 0) return 0;
  const dd = ((cur - peak) / peak) * 100;
  return Number(Math.min(0, dd).toFixed(1));
}

function calcMa20DisparityPct(bars, latestVal) {
  if (!Array.isArray(bars) || bars.length < 5) return 0;
  const recent = bars.slice(-20);
  const closes = recent.map((b) => Number(b && b.c)).filter((n) => !isNaN(n) && n > 0);
  if (!closes.length) return 0;
  const ma20 = closes.reduce((s, v) => s + v, 0) / closes.length;
  const cur = Number(latestVal) > 0 ? Number(latestVal) : closes[closes.length - 1];
  if (!ma20 || ma20 <= 0 || !cur || cur <= 0) return 0;
  return Number((((cur - ma20) / ma20) * 100).toFixed(2));
}

function computeIndexSentimentScore(bars, latestVal) {
  if (!Array.isArray(bars) || bars.length < 5) {
    return { score: 50, drawdownPct: 0, rsi: 50, disparity20Pct: 0 };
  }
  const dd = calcDrawdownFromBars(bars, latestVal);
  const disp = calcMa20DisparityPct(bars, latestVal);
  let lastRsi = 50;
  for (let i = bars.length - 1; i >= 0; i--) {
    if (typeof bars[i].rsi === 'number' && !isNaN(bars[i].rsi)) {
      lastRsi = bars[i].rsi;
      break;
    }
  }
  // Map: RSI (0~100) weight 50%, Drawdown (-25%~0% -> 10~85) weight 30%, MA20 Disparity (-8%~+8% -> 10~90) weight 20%
  const ddScore = Math.min(85, Math.max(5, 78 + dd * 3.2));
  const dispScore = Math.min(95, Math.max(5, 50 + disp * 5.0));
  const raw = lastRsi * 0.5 + ddScore * 0.3 + dispScore * 0.2;
  const score = Math.min(100, Math.max(0, Math.round(raw)));
  return {
    score,
    drawdownPct: dd,
    rsi: Number(lastRsi.toFixed(1)),
    disparity20Pct: disp
  };
}

function isLikelyKoreanEtfName(nameStr) {
  const s = String(nameStr || '');
  return /(ETF|ETN|TIGER|KODEX|SOL|ACE|RISE|PLUS|KBSTAR|HANARO|ARIRANG|KOSEF|TIMEFOLIO|WOORI|미국|나스닥|S&P|다우|금현물|커버드콜|인버스|레버리지)/i.test(s);
}

function parseSignedInt(raw) {
  if (raw == null) return 0;
  const cleaned = String(raw).replace(/[^0-9+\-]/g, '');
  const n = parseInt(cleaned, 10);
  return isNaN(n) ? 0 : n;
}

async function fetchNaverInvestorTrend(code) {
  try {
    const url = 'https://m.stock.naver.com/api/stock/' + encodeURIComponent(code) + '/trend?pageSize=5&page=1';
    const res = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://m.stock.naver.com/'
      }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const list = Array.isArray(data) ? data : (Array.isArray(data && data.datas) ? data.datas : (Array.isArray(data && data.items) ? data.items : []));
    if (!list.length) return null;

    let foreign5d = 0;
    let inst5d = 0;
    let days = 0;
    list.slice(0, 5).forEach((row) => {
      if (!row || typeof row !== 'object') return;
      const fVal = parseSignedInt(row.foreignerPureBuyQuant != null ? row.foreignerPureBuyQuant : (row.foreignerNetBuyQuant != null ? row.foreignerNetBuyQuant : row.frgnPureBuyQuant));
      const iVal = parseSignedInt(row.organPureBuyQuant != null ? row.organPureBuyQuant : (row.organNetBuyQuant != null ? row.organNetBuyQuant : row.instPureBuyQuant));
      foreign5d += fVal;
      inst5d += iVal;
      days++;
    });

    if (days === 0) return null;
    let signal = 'NEUTRAL';
    if (foreign5d > 0 && inst5d > 0) signal = 'DOUBLE_BUY';
    else if (foreign5d < 0 && inst5d < 0) signal = 'DOUBLE_SELL';
    else if (foreign5d > 0 || inst5d > 0) signal = 'SINGLE_BUY';

    return {
      days,
      foreign5d,
      inst5d,
      signal
    };
  } catch (e) {
    return null;
  }
}

function normalizeKoreanStockCode(code) {
  let u = String(code || '').trim().toUpperCase().replace(/\.(KS|KQ)$/i, '');
  if (/^A(\d[0-9A-Z]{5})$/.test(u)) u = u.slice(1);
  return u;
}

function isKoreanStockCode(code) {
  const u = normalizeKoreanStockCode(code);
  return /^(\d[0-9A-Z]{5}|Q\d{6})$/.test(u);
}

function inferDividendFromEvents(divEventsObj, refPrice) {
  const empty = {
    divYield: 0,
    divFreq: 'none',
    lastDps: 0,
    avgRecentDps: 0,
    lastPayDate: '',
    confirmedYear: new Date().getUTCFullYear(),
    confirmedByMonth: {},
    recentEvents: []
  };
  if (!divEventsObj || typeof divEventsObj !== 'object' || !refPrice || refPrice <= 0) {
    return empty;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const oneYearAgoSec = nowSec - 366 * 86400;
  const curYear = new Date().getUTCFullYear();

  const allValid = Object.values(divEventsObj)
    .map((ev) => ({
      amount: Number(ev && ev.amount),
      date: Number(ev && ev.date)
    }))
    .filter((ev) => !isNaN(ev.amount) && ev.amount > 0 && !isNaN(ev.date) && ev.date > 0)
    .sort((a, b) => a.date - b.date);

  if (!allValid.length) {
    return empty;
  }

  const confirmedByMonth = {};
  allValid.forEach((ev) => {
    const dt = new Date(ev.date * 1000);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    if (y === curYear) {
      confirmedByMonth[m] = Number(((confirmedByMonth[m] || 0) + ev.amount).toFixed(6));
    }
  });

  const entries = allValid.filter((ev) => ev.date >= oneYearAgoSec);
  const recentSource = entries.length ? entries : allValid.slice(-4);
  const lastEntry = recentSource[recentSource.length - 1];
  const lastDt = new Date(lastEntry.date * 1000);
  const lastPayDate =
    lastDt.getUTCFullYear() +
    '-' +
    String(lastDt.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(lastDt.getUTCDate()).padStart(2, '0');
  const lastDps = Number(lastEntry.amount.toFixed(6));
  const recent3 = recentSource.slice(-3);
  const avgRecentDps = Number(
    (recent3.reduce((s, e) => s + e.amount, 0) / recent3.length).toFixed(6)
  );
  const recentEvents = allValid.slice(-15).map((ev) => {
    const d = new Date(ev.date * 1000);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      date:
        d.getUTCFullYear() +
        '-' +
        String(d.getUTCMonth() + 1).padStart(2, '0') +
        '-' +
        String(d.getUTCDate()).padStart(2, '0'),
      amount: Number(ev.amount.toFixed(6))
    };
  });

  const annualSum = entries.reduce((sum, ev) => sum + ev.amount, 0);
  const rawYield = (annualSum / refPrice) * 100;
  const divYield = Number(Math.min(100, Math.max(0, rawYield)).toFixed(2));

  if (divYield <= 0 && lastDps <= 0) {
    return empty;
  }

  let divFreq = 'quarterly';
  if (entries.length >= 10) {
    divFreq = 'monthly';
  } else if (entries.length >= 3) {
    let gapSum = 0;
    let gapCount = 0;
    for (let i = 1; i < entries.length; i++) {
      const days = (entries[i].date - entries[i - 1].date) / 86400;
      if (days > 0 && days < 400) {
        gapSum += days;
        gapCount++;
      }
    }
    const avgGapDays = gapCount > 0 ? gapSum / gapCount : 365 / entries.length;
    if (avgGapDays <= 45) divFreq = 'monthly';
    else if (avgGapDays <= 125) divFreq = 'quarterly';
    else if (avgGapDays <= 230) divFreq = 'semiannual';
    else divFreq = 'annual';
  } else if (entries.length === 2) {
    const gapDays = (entries[1].date - entries[0].date) / 86400;
    divFreq = gapDays > 0 && gapDays <= 125 ? 'quarterly' : 'semiannual';
  } else {
    divFreq = 'annual';
  }

  return {
    divYield,
    divFreq,
    lastDps,
    avgRecentDps,
    lastPayDate,
    confirmedYear: curYear,
    confirmedByMonth,
    recentEvents
  };
}

function parseNaverCandleXml(xmlText) {
  const itemMatches = String(xmlText || '').match(/<item\s+data="([^"]+)"/gi) || [];
  const bars = [];
  for (let i = 0; i < itemMatches.length; i++) {
    const m = itemMatches[i].match(/data="([^"]+)"/i);
    if (!m || !m[1]) continue;
    const parts = m[1].split('|');
    if (parts.length < 5) continue;
    const ymd = parts[0];
    const o = Number(parts[1]);
    const h = Number(parts[2]);
    const l = Number(parts[3]);
    const c = Number(parts[4]);
    if ([o, h, l, c].some((n) => isNaN(n) || n <= 0)) continue;
    bars.push({
      ymd,
      date: ymd.slice(4, 6) + '/' + ymd.slice(6, 8),
      o,
      h,
      l,
      c
    });
  }
  return bars;
}

async function fetchNaverMainPageMeta(code) {
  try {
    const url = 'https://finance.naver.com/item/main.naver?code=' + encodeURIComponent(code);
    const res = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://finance.naver.com/'
      }
    });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const ctype = String(res.headers.get('content-type') || '').toLowerCase();
    let html = '';
    if (ctype.indexOf('utf-8') !== -1) {
      html = new TextDecoder('utf-8').decode(buf);
    } else {
      try {
        html = new TextDecoder('euc-kr').decode(buf);
      } catch (decErr) {
        html = new TextDecoder('utf-8').decode(buf);
      }
      if (/charset=["']?utf-8/i.test(html)) {
        html = new TextDecoder('utf-8').decode(buf);
      }
    }

    let htmlYield = null;
    const yMatch =
      html.match(/id="_dvr"[^>]*>([\s\S]*?)<\/em>/i) ||
      html.match(/(?:시가배당률|분배금수익률)[^<0-9]*([0-9]+(?:\.[0-9]+)?)\s*%/i);
    if (yMatch && yMatch[1]) {
      const num = Number(String(yMatch[1]).replace(/[,%\s]/g, ''));
      if (!isNaN(num) && num >= 0 && num <= 100) htmlYield = Number(num.toFixed(2));
    }

    let htmlName = '';
    const titleMatch = html.match(/<title>([^<:]+?)\s*:\s*네이버/i);
    if (titleMatch && titleMatch[1]) {
      htmlName = String(titleMatch[1]).trim();
    }

    let htmlPrice = null;
    const blindPriceMatch = html.match(/현재가\s+([0-9,]+)\s+전일대비/);
    if (blindPriceMatch && blindPriceMatch[1]) {
      const pNum = Number(String(blindPriceMatch[1]).replace(/,/g, ''));
      if (!isNaN(pNum) && pNum > 0) htmlPrice = pNum;
    }

    let htmlMarket = '';
    if (/class="[^"]*kosdaq[^"]*"/i.test(html) || /코스닥/.test(html.slice(0, 12000))) {
      htmlMarket = 'KOSDAQ';
    } else if (/class="[^"]*kospi[^"]*"/i.test(html)) {
      htmlMarket = 'KOSPI';
    }

    return { htmlYield, htmlName, htmlPrice, htmlMarket };
  } catch (e) {
    return null;
  }
}

async function fetchNaverItemSummaryFallback(code) {
  try {
    const url = 'https://api.finance.naver.com/service/itemSummary.nhn?itemcode=' + encodeURIComponent(code);
    const res = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://finance.naver.com/'
      }
    });
    if (!res.ok) return null;
    const json = await res.json();
    const nowP = json && typeof json.now === 'number' && json.now > 0 ? json.now : null;
    return nowP ? { nowPrice: nowP } : null;
  } catch (e) {
    return null;
  }
}

function parseNaverDividendInfo(basicJson, regularPrice, htmlYield) {
  const parseNum = (v) => {
    if (v == null) return NaN;
    const n = Number(String(v).replace(/[,%원\s]/g, ''));
    return isNaN(n) ? NaN : n;
  };

  let yieldVal = NaN;
  if (basicJson && typeof basicJson === 'object') {
    const candidateFields = [
      basicJson.dividendYield,
      basicJson.dividendYieldRatio,
      basicJson.marketDividendYield,
      basicJson.estimatedDividendYield
    ];
    for (let i = 0; i < candidateFields.length; i++) {
      const parsed = parseNum(candidateFields[i]);
      if (!isNaN(parsed) && parsed >= 0) {
        yieldVal = parsed;
        break;
      }
    }
    if (isNaN(yieldVal) && regularPrice > 0) {
      const dps = parseNum(basicJson.dividend || basicJson.perShareDividend);
      if (!isNaN(dps) && dps > 0) {
        yieldVal = (dps / regularPrice) * 100;
      }
    }
  }

  if (isNaN(yieldVal) && typeof htmlYield === 'number' && !isNaN(htmlYield) && htmlYield >= 0) {
    yieldVal = htmlYield;
  }

  if (isNaN(yieldVal)) return null;

  const nameStr = String((basicJson && basicJson.stockName) || '');
  const isMonthlyEtf = /월배당|커버드콜|타겟|프리미엄|데일리|위클리/i.test(nameStr);
  const divYield = Number(Math.min(100, Math.max(0, yieldVal)).toFixed(2));
  const divFreq = divYield <= 0 ? 'none' : (isMonthlyEtf ? 'monthly' : 'quarterly');

  return { divYield, divFreq };
}

async function fetchNaverStockQuoteAndBars(code) {
  const cleanCode = normalizeKoreanStockCode(code);
  if (!isKoreanStockCode(cleanCode)) return null;

  try {
    const [basicRes, candleRes, pageMeta] = await Promise.all([
      fetchWithTimeout('https://m.stock.naver.com/api/stock/' + encodeURIComponent(cleanCode) + '/basic', {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://m.stock.naver.com/'
        }
      }).catch(() => null),
      fetchWithTimeout(
        'https://fchart.stock.naver.com/sise.nhn?symbol=' +
          encodeURIComponent(cleanCode) +
          '&timeframe=day&count=300&requestType=0',
        {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Referer: 'https://finance.naver.com/'
          }
        }
      ).catch(() => null),
      fetchNaverMainPageMeta(cleanCode)
    ]);

    const basicJson = basicRes && basicRes.ok ? await basicRes.json().catch(() => null) : null;
    const xmlText = candleRes && candleRes.ok ? await candleRes.text().catch(() => '') : '';
    const bars = parseNaverCandleXml(xmlText);

    const rawClose = basicJson && basicJson.closePrice
      ? Number(String(basicJson.closePrice).replace(/[^0-9.-]/g, ''))
      : NaN;
    let regularPrice = !isNaN(rawClose) && rawClose > 0
      ? rawClose
      : ((pageMeta && pageMeta.htmlPrice) || (bars.length ? bars[bars.length - 1].c : null));

    if (!regularPrice) {
      const sumFb = await fetchNaverItemSummaryFallback(cleanCode);
      if (sumFb && sumFb.nowPrice) regularPrice = sumFb.nowPrice;
    }

    if (!regularPrice && !bars.length) return null;

    if (!bars.length && typeof regularPrice === 'number' && regularPrice > 0) {
      const nowD = new Date();
      const mmdd = String(nowD.getMonth() + 1).padStart(2, '0') + '/' + String(nowD.getDate()).padStart(2, '0');
      bars.push({ date: mmdd, o: regularPrice, h: regularPrice, l: regularPrice, c: regularPrice });
    } else if (bars.length && typeof regularPrice === 'number' && regularPrice > 0) {
      const lastB = bars[bars.length - 1];
      lastB.c = regularPrice;
      if (regularPrice > lastB.h) lastB.h = regularPrice;
      if (regularPrice < lastB.l) lastB.l = regularPrice;
    }

    const tech = computeMultiTimeframeTechMeta(bars, regularPrice);
    const slicedBars = stripBarExtras(bars.slice(-45));

    const htmlYield = pageMeta ? pageMeta.htmlYield : null;
    const stockNameStr = String((basicJson && basicJson.stockName) || (pageMeta && pageMeta.htmlName) || '').trim();
    const dividendInfo = parseNaverDividendInfo(
      basicJson || (stockNameStr ? { stockName: stockNameStr } : null),
      regularPrice,
      htmlYield
    );
    const exchRaw = String(
      (basicJson && basicJson.stockExchangeType && (basicJson.stockExchangeType.name || basicJson.stockExchangeType.code)) ||
      (basicJson && basicJson.marketName) ||
      (pageMeta && pageMeta.htmlMarket) ||
      ''
    ).toUpperCase();
    const krMarket = exchRaw.indexOf('KOSDAQ') !== -1 || exchRaw.indexOf('코스닥') !== -1 ? 'KOSDAQ' : 'KOSPI';
    const isEtf = isLikelyKoreanEtfName(stockNameStr) || String((basicJson && basicJson.stockEndType) || '').toLowerCase() === 'etf';
    const krFlow = !isEtf ? await fetchNaverInvestorTrend(cleanCode) : null;

    return {
      bars: slicedBars,
      techMeta: tech,
      regularPrice,
      extPrice: null,
      stockName: stockNameStr || null,
      currency: 'KRW',
      dividendInfo,
      krMarket,
      isEtf,
      krFlow,
      source: 'NAVER'
    };
  } catch (e) {
    return null;
  }
}

async function fetchNaverIndexBars(indexKey) {
  const naverCode = NAVER_INDEX_CODE_MAP[String(indexKey || '').toUpperCase()];
  if (!naverCode) return null;

  try {
    const res = await fetchWithTimeout(
      'https://fchart.stock.naver.com/sise.nhn?symbol=' +
        encodeURIComponent(naverCode) +
        '&timeframe=day&count=300&requestType=0',
      {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://finance.naver.com/'
        }
      }
    );
    const xmlText = res && res.ok ? await res.text() : '';
    const bars = parseNaverCandleXml(xmlText);
    if (!bars.length) return null;

    const regP = bars[bars.length - 1].c;
    const tech = computeMultiTimeframeTechMeta(bars, regP);
    const slicedBars = stripBarExtras(bars.slice(-45));

    return {
      bars: slicedBars,
      techMeta: tech,
      regularPrice: regP,
      extPrice: null,
      dividendInfo: { divYield: 0, divFreq: 'none' },
      source: 'NAVER_IDX'
    };
  } catch (e) {
    return null;
  }
}

async function fetchKrxGold1gPrice() {
  const candidateSymbols = ['M040200000', '040200000', 'GOLD1KG'];
  for (let i = 0; i < candidateSymbols.length; i++) {
    const sym = candidateSymbols[i];
    try {
      const res = await fetchWithTimeout(
        'https://fchart.stock.naver.com/sise.nhn?symbol=' +
          encodeURIComponent(sym) +
          '&timeframe=day&count=300&requestType=0',
        {
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Referer: 'https://finance.naver.com/'
          }
        }
      );
      if (!res.ok) continue;
      const xmlText = await res.text();
      const bars = parseNaverCandleXml(xmlText);
      if (bars.length) {
        const lastClose = bars[bars.length - 1].c;
        if (typeof lastClose === 'number' && lastClose >= 10000 && lastClose <= 1000000) {
          const tech = computeMultiTimeframeTechMeta(bars, Math.round(lastClose));
          const sliced = stripBarExtras(bars.slice(-45));
          return {
            price1g: Math.round(lastClose),
            bars: sliced,
            techMeta: tech,
            source: 'KRX 금(1g)'
          };
        }
      }
    } catch (e) {}
  }
  return null;
}

function toYahooSymbol(rawCode) {
  const u = String(rawCode || '').trim().toUpperCase();
  if (!u) return '';
  if (INDEX_SYMBOL_MAP[u]) return INDEX_SYMBOL_MAP[u];
  if (u === 'KRX_GOLD') return 'GC=F';
  if (/\.(KS|KQ)$/i.test(u)) return u;
  if (isKoreanStockCode(u)) return normalizeKoreanStockCode(u) + '.KS';
  return u;
}

async function fetchYahooPrePostLastPrice(yahooSym) {
  try {
    const url =
      'https://query1.finance.yahoo.com/v8/finance/chart/' +
      encodeURIComponent(yahooSym) +
      '?interval=5m&range=5d&includePrePost=true';
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!res.ok) return null;
    const json = await res.json();
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result) return null;

    const meta = result.meta || {};
    const mState = String(meta.marketState || '').toUpperCase();
    const closes =
      (result.indicators &&
        result.indicators.quote &&
        result.indicators.quote[0] &&
        result.indicators.quote[0].close) ||
      [];

    let lastValidClose = null;
    for (let i = closes.length - 1; i >= 0; i--) {
      const val = Number(closes[i]);
      if (!isNaN(val) && val > 0) {
        lastValidClose = Number(val.toFixed(4));
        break;
      }
    }

    const metaReg =
      typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
        ? Number(meta.regularMarketPrice.toFixed(4))
        : null;
    const metaPost =
      typeof meta.postMarketPrice === 'number' && meta.postMarketPrice > 0
        ? Number(meta.postMarketPrice.toFixed(4))
        : null;
    const metaPre =
      typeof meta.preMarketPrice === 'number' && meta.preMarketPrice > 0
        ? Number(meta.preMarketPrice.toFixed(4))
        : null;

    if (mState === 'REGULAR') {
      return {
        marketState: mState,
        reg: metaReg || lastValidClose || null,
        ext: null,
        lastIntraday: lastValidClose
      };
    }

    const extVal = mState === 'PRE'
      ? (metaPre || lastValidClose || metaPost || null)
      : (metaPost || metaPre || lastValidClose || null);

    return {
      marketState: mState,
      reg: metaReg,
      ext: extVal,
      lastIntraday: lastValidClose
    };
  } catch (e) {
    return null;
  }
}

async function fetchYahooChart(yahooSym, allowIntradayExt, includeDivEvents, customRange) {
  if (!yahooSym) return null;
  const isFutures = /=F$/i.test(yahooSym);
  const isCrypto = /-USD$/i.test(yahooSym);
  const needIntraday = allowIntradayExt || isFutures || isCrypto;
  const rangeStr = customRange || (includeDivEvents ? '2y' : '1y');
  const eventsQuery = includeDivEvents ? '&events=div' : '';

  const dailyUrl =
    'https://query1.finance.yahoo.com/v8/finance/chart/' +
    encodeURIComponent(yahooSym) +
    '?interval=1d&range=' +
    rangeStr +
    '&includePrePost=true' +
    eventsQuery;

  const [res, intradaySup] = await Promise.all([
    fetchWithTimeout(dailyUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } }),
    needIntraday ? fetchYahooPrePostLastPrice(yahooSym) : Promise.resolve(null)
  ]);

  if (!res.ok && !intradaySup) return null;
  const json = res.ok ? await res.json() : null;
  const result = json && json.chart && json.chart.result && json.chart.result[0];

  const rawBars = [];
  if (result && result.timestamp && result.indicators && result.indicators.quote && result.indicators.quote[0]) {
    const ts = result.timestamp;
    const q = result.indicators.quote[0];
    for (let i = 0; i < ts.length; i++) {
      if (q.open[i] == null || q.high[i] == null || q.low[i] == null || q.close[i] == null) continue;
      const dt = new Date(ts[i] * 1000);
      rawBars.push({
        ts: Number(ts[i]),
        date: String(dt.getMonth() + 1).padStart(2, '0') + '/' + String(dt.getDate()).padStart(2, '0'),
        o: Number(q.open[i]),
        h: Number(q.high[i]),
        l: Number(q.low[i]),
        c: Number(q.close[i])
      });
    }
  }

  const meta = (result && result.meta) || {};
  const mState = String((intradaySup && intradaySup.marketState) || meta.marketState || '').toUpperCase();
  const isRegularSession = mState === 'REGULAR';
  const metaReg =
    typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
      ? Number(meta.regularMarketPrice.toFixed(4))
      : null;

  const latestLivePrice =
    (intradaySup && intradaySup.lastIntraday) ||
    (intradaySup && intradaySup.ext) ||
    metaReg ||
    (rawBars.length ? rawBars[rawBars.length - 1].c : null) ||
    (typeof meta.previousClose === 'number' && meta.previousClose > 0 ? meta.previousClose : null);

  const regularPrice = (isFutures || isCrypto)
    ? latestLivePrice
    : (metaReg ||
      (intradaySup && intradaySup.reg) ||
      (rawBars.length ? rawBars[rawBars.length - 1].c : null) ||
      (typeof meta.previousClose === 'number' && meta.previousClose > 0 ? meta.previousClose : null));

  if ((isCrypto || isRegularSession) && rawBars.length && typeof regularPrice === 'number' && regularPrice > 0) {
    const lastBar = rawBars[rawBars.length - 1];
    lastBar.c = regularPrice;
    if (regularPrice > lastBar.h) lastBar.h = regularPrice;
    if (regularPrice < lastBar.l) lastBar.l = regularPrice;
  }

  const tech = rawBars.length ? computeMultiTimeframeTechMeta(rawBars, regularPrice) : null;

  const metaExt =
    typeof meta.postMarketPrice === 'number' && meta.postMarketPrice > 0
      ? Number(meta.postMarketPrice.toFixed(4))
      : typeof meta.preMarketPrice === 'number' && meta.preMarketPrice > 0
      ? Number(meta.preMarketPrice.toFixed(4))
      : null;

  const candidateExt = isRegularSession ? null : ((intradaySup && intradaySup.ext) || metaExt || null);
  const extPrice =
    !isRegularSession &&
    !isFutures &&
    !isCrypto &&
    candidateExt &&
    (!regularPrice || Math.abs(candidateExt - regularPrice) >= 0.005)
      ? candidateExt
      : null;

  const divEvents = result && result.events && result.events.dividends;
  const dividendInfo = includeDivEvents ? inferDividendFromEvents(divEvents, regularPrice) : null;

  if (!rawBars.length && !regularPrice && !extPrice) return null;

  const yahooName = String(meta.shortName || meta.longName || '').trim() || null;
  const metaCur = String(meta.currency || '').trim().toUpperCase();
  const yahooCurrency = (metaCur === 'KRW' || /\.(KS|KQ)$/i.test(yahooSym))
    ? 'KRW'
    : (metaCur === 'USD' ? 'USD' : null);
  return {
    bars: stripBarExtras(rawBars.slice(-45)),
    fullBars: rawBars,
    techMeta: tech,
    regularPrice,
    extPrice,
    stockName: yahooName,
    currency: yahooCurrency,
    marketState: mState,
    dividendInfo,
    meta,
    source: 'YAHOO'
  };
}

async function resolveSymbolWithFallback(code, isHoldingTicker) {
  const u = String(code || '').trim().toUpperCase();
  if (!u) return null;

  if (NAVER_INDEX_CODE_MAP[u]) {
    const naverIdx = await fetchNaverIndexBars(u);
    if (naverIdx && naverIdx.bars && naverIdx.bars.length) return naverIdx;
  }

  if (isKoreanStockCode(u)) {
    const normKr = normalizeKoreanStockCode(u);
    const naverStock = await fetchNaverStockQuoteAndBars(normKr);
    if (naverStock && (naverStock.regularPrice || (naverStock.bars && naverStock.bars.length))) {
      if (!naverStock.dividendInfo && isHoldingTicker) {
        const yKs = await fetchYahooChart(normKr + '.KS', false, true);
        if (yKs && yKs.dividendInfo) {
          naverStock.dividendInfo = yKs.dividendInfo;
        } else {
          const yKq = await fetchYahooChart(normKr + '.KQ', false, true);
          naverStock.dividendInfo = (yKq && yKq.dividendInfo) || { divYield: 0, divFreq: 'none' };
        }
      } else if (!naverStock.dividendInfo) {
        naverStock.dividendInfo = { divYield: 0, divFreq: 'none' };
      }
      return naverStock;
    }
    const ks = await fetchYahooChart(normKr + '.KS', false, isHoldingTicker);
    if (ks && (ks.regularPrice || (ks.bars && ks.bars.length))) return ks;
    return await fetchYahooChart(normKr + '.KQ', false, isHoldingTicker);
  }

  const yahooSym = toYahooSymbol(u);
  const isUsOrFutures = (!INDEX_SYMBOL_MAP[u] || !!FUTURES_KEYS[u]) && u !== 'GOLD' && u !== 'KRX_GOLD';
  const needDiv = isHoldingTicker && isUsOrFutures && !FUTURES_KEYS[u];
  const customRange = u === 'NASDAQ' ? '1y' : null;
  return await fetchYahooChart(yahooSym, isUsOrFutures, needDiv, customRange);
}

async function searchNaverStocks(queryText) {
  const q = String(queryText || '').trim();
  if (!q) return [];
  try {
    const url =
      'https://ac.stock.naver.com/ac?q=' +
      encodeURIComponent(q) +
      '&target=stock,etf,etn&st=111&r_lt=111&ng=1';
    const res = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://m.stock.naver.com/'
      }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data && data.items) ? data.items : [];
    return list
      .map((it) => {
        const code = String(it.code || '').trim().toUpperCase();
        const name = String(it.name || '').trim();
        const market = String(it.typeName || it.market || '').trim();
        if (!code || !name) return null;
        return { code, name, market };
      })
      .filter(Boolean);
  } catch (e) {
    return [];
  }
}

async function handleSearch(queryText) {
  const q = String(queryText || '').trim();
  if (!q) return { ok: true, items: [] };

  const naverItems = await searchNaverStocks(q);
  if (naverItems.length) {
    return { ok: true, items: naverItems.slice(0, 8) };
  }

  if (isKoreanStockCode(q)) {
    const normKr = normalizeKoreanStockCode(q);
    const directKr = await fetchNaverStockQuoteAndBars(normKr);
    if (directKr && (directKr.regularPrice || (directKr.bars && directKr.bars.length))) {
      return {
        ok: true,
        items: [{
          code: normKr,
          name: directKr.stockName || normKr,
          market: directKr.isEtf ? 'ETF' : (directKr.krMarket || 'KRX')
        }]
      };
    }
  }

  try {
    const url =
      'https://query1.finance.yahoo.com/v1/finance/search?q=' +
      encodeURIComponent(q) +
      '&quotesCount=8&newsCount=0';
    const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return { ok: true, items: [] };
    const data = await res.json();
    const quotes = Array.isArray(data && data.quotes) ? data.quotes : [];
    const items = quotes
      .map((item) => {
        const rawSym = String(item.symbol || '').toUpperCase();
        const cleanCode = rawSym.replace(/\.(KS|KQ)$/i, '');
        return {
          code: cleanCode || rawSym,
          name: item.shortname || item.longname || cleanCode || rawSym,
          market: item.exchange || item.quoteType || ''
        };
      })
      .filter((it) => it.code);
    return { ok: true, items };
  } catch (e) {
    return { ok: true, items: [] };
  }
}

async function fetchCryptoFearGreed() {
  try {
    const res = await fetchWithTimeout('https://api.alternative.me/fng/?limit=1', {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!res.ok) return 50;
    const data = await res.json();
    const val = Number(data && data.data && data.data[0] && data.data[0].value);
    return Number.isNaN(val) ? 50 : Math.min(100, Math.max(0, Math.round(val)));
  } catch (e) {
    return 50;
  }
}

async function fetchUsFearGreed() {
  try {
    const res = await fetchWithTimeout('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: 'https://www.cnn.com/markets/fear-and-greed'
      }
    });
    if (!res.ok) return 50;
    const data = await res.json();
    const score = Number(data && data.fear_and_greed && data.fear_and_greed.score);
    return Number.isNaN(score) ? 50 : Math.min(100, Math.max(0, Math.round(score)));
  } catch (e) {
    return 50;
  }
}

function classifyBiotechIssue(title, summary) {
  const text = (String(title || '') + ' ' + String(summary || '')).toLowerCase();
  const hasPositive = /수주|계약|성공|허가|승인|기각|완화|호재|성장|확대|흑자|돌파|win|wins|approved|approval|deal|partnership|boost/.test(text);
  const hasWarning = /유상증자|신주|희석|오버행|조정|하락|파업|갈등|보류|실패|기각|소송|분쟁|리스크|주의|offering|dilution|hold|lawsuit|drop|fall/.test(text);

  const signal = hasPositive && hasWarning
    ? '호재+주의'
    : hasPositive
    ? '호재'
    : hasWarning
    ? '주의'
    : '호재+주의';

  const tone = hasPositive && hasWarning
    ? 'mixed'
    : hasPositive
    ? 'positive'
    : hasWarning
    ? 'caution'
    : 'mixed';

  if (/임상|phase|톱라인|topline|투약|환자|코호트|trial|cohort|효능|독성|보류|hold/.test(text)) {
    return {
      category: '임상',
      signal,
      tone,
      positivePoint: '임상 단계 진전 및 데이터·마일스톤 기대 요인',
      warningPoint: '임상 지연·독성/유효성 변수 및 변동성 주의',
      reason: '호재(임상/데이터 기대)와 주의(일정·변동성 변수) 동반 점검'
    };
  }
  if (/fda|식약처|허가|승인|신약|nda|bla|pdufa|심사|규제|특허|approval|regulatory|patent/.test(text)) {
    return {
      category: '허가/규제',
      signal,
      tone,
      positivePoint: '규제 심사 진전 및 특허 불확실성 완화 모멘텀',
      warningPoint: '심사 일정 변동·경쟁 구도 및 수급 등락 주의',
      reason: '호재(규제·특허 완화 기대)와 주의(일정·변동성 변수) 동반 점검'
    };
  }
  if (/기술이전|라이선스|계약|수주|협약|파트너|공급|판권|위탁생산|cmo|deal|license|partnership|royalty|milestone/.test(text)) {
    return {
      category: '계약/딜',
      signal,
      tone,
      positivePoint: '위탁생산(CMO) 수주·파트너십 확대 및 매출 연결 기대',
      warningPoint: '최종 물량·일정 확정 변수 및 신주/단기 조정 물량 주의',
      reason: '호재(수주·계약 확대)와 주의(물량 확정·단기 조정/오버행) 동반 점검'
    };
  }
  if (/유상증자|cb|bw|공모|투자|지분|상장|자금|조달|offering|financing|raise|ipo/.test(text)) {
    return {
      category: '자금조달',
      signal,
      tone,
      positivePoint: '설비 투자·인수 등 중장기 성장 재원 확보 요인',
      warningPoint: '유상증자·신주 물량에 따른 희석·단기 수급 부담 주의',
      reason: '호재(성장 재원 확보)와 주의(신주 물량·단기 수급 부담) 동반 점검'
    };
  }
  return {
    category: '일반',
    signal,
    tone,
    positivePoint: '바이오 섹터 수급 유입 및 사업 확장 기대',
    warningPoint: '단기 주가 변동성 및 수급 수축 가능성 주의',
    reason: '호재(사업·수급 기대)와 주의(단기 변동성) 동반 점검'
  };
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

async function fetchRssBiotechFeed(feedUrl, regionLabel, maxItems) {
  const limit = maxItems || 8;
  try {
    const res = await fetchWithTimeout(feedUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    return itemMatches
      .slice(0, limit)
      .map((block, idx) => {
        const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
        const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
        const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
        const title = decodeXmlEntities(titleMatch ? titleMatch[1] : '');
        const link = decodeXmlEntities(linkMatch ? linkMatch[1] : '');
        const pubDate = decodeXmlEntities(pubMatch ? pubMatch[1] : '');
        const meta = classifyBiotechIssue(title, '');
        return {
          id: regionLabel + '_' + idx + '_' + title.slice(0, 12),
          region: regionLabel,
          category: meta.category,
          signal: meta.signal,
          tone: meta.tone,
          positivePoint: meta.positivePoint,
          warningPoint: meta.warningPoint,
          reason: meta.reason,
          title: title || '바이오 주요 소식',
          link,
          publishedAt: pubDate
        };
      })
      .filter((it) => it.title);
  } catch (e) {
    return [];
  }
}

async function fetchBiotechNews(bioNamesList) {
  const cleanNames = Array.isArray(bioNamesList)
    ? bioNamesList
        .map((n) => String(n || '').trim())
        .filter((n) => n.length >= 2 && !/^(바이오|제약|헬스케어|의료|bio|biotech|pharma)$/i.test(n))
        .slice(0, 6)
    : [];

  const targetFeedPromises = cleanNames.map((name) => {
    const isAscii = /^[A-Za-z0-9\s.&-]+$/.test(name);
    const feedUrl = isAscii
      ? 'https://news.google.com/rss/search?q=' +
        encodeURIComponent(name + ' (biotech OR FDA OR trial OR drug OR stock)') +
        '&hl=en-US&gl=US&ceid=US:en'
      : 'https://news.google.com/rss/search?q=' +
        encodeURIComponent(name) +
        '&hl=ko&gl=KR&ceid=KR:ko';
    return fetchRssBiotechFeed(feedUrl, isAscii ? '해외' : '국내', 3);
  });

  const krFeed =
    'https://news.google.com/rss/search?q=' +
    encodeURIComponent('바이오 임상 OR FDA OR 기술이전') +
    '&hl=ko&gl=KR&ceid=KR:ko';
  const usFeed =
    'https://news.google.com/rss/search?q=' +
    encodeURIComponent('biotech FDA OR clinical trial OR licensing') +
    '&hl=en-US&gl=US&ceid=US:en';

  const [targetLists, krList, usList] = await Promise.all([
    Promise.all(targetFeedPromises),
    fetchRssBiotechFeed(krFeed, '국내', 5),
    fetchRssBiotechFeed(usFeed, '해외', 5)
  ]);

  const seenTitles = {};
  const merged = [];
  const pushUnique = (arr) => {
    (Array.isArray(arr) ? arr : []).forEach((item) => {
      if (!item || !item.title) return;
      const key = item.title.replace(/\s+/g, ' ').trim().toLowerCase();
      if (seenTitles[key]) return;
      seenTitles[key] = true;
      merged.push(item);
    });
  };

  targetLists.forEach((list) => pushUnique(list.slice(0, 2)));
  pushUnique(krList.slice(0, 5));
  pushUnique(usList.slice(0, 5));

  if (merged.length) return merged.slice(0, 14);

  return [
    {
      id: 'fallback_kr_1',
      region: '국내',
      category: '계약/딜',
      signal: '호재+주의',
      tone: 'mixed',
      positivePoint: '위탁생산(CMO) 수주·신약 파이프라인 모멘텀',
      warningPoint: '유상증자 후 물량 출회 및 단기 주가 변동성 주의',
      reason: '호재(수주·파이프라인 기대)와 주의(신주 물량·단기 변동성) 동반 점검',
      title: '국내 바이오 수주·임상 모멘텀 및 단기 수급 변동성 점검',
      link: '',
      publishedAt: ''
    },
    {
      id: 'fallback_us_1',
      region: '해외',
      category: '허가/규제',
      signal: '호재+주의',
      tone: 'mixed',
      positivePoint: '글로벌 임상 진전 및 특허·규제 불확실성 완화 기대',
      warningPoint: '최종 승인/상업화 일정 변수 및 섹터 변동성 주의',
      reason: '호재(임상·특허 완화 기대)와 주의(일정·변동성 변수) 동반 점검',
      title: '글로벌 바이오 임상·특허 이슈 및 규제 심사 동향',
      link: '',
      publishedAt: ''
    }
  ];
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  const urlObj = new URL(req.url, 'http://localhost');
  const action = (urlObj.searchParams.get('action') || '').trim();
  if (action === 'search') {
    const searchPayload = await handleSearch(urlObj.searchParams.get('q') || '');
    return res.status(200).json(searchPayload);
  }

  const tickersParam = (urlObj.searchParams.get('tickers') || '').trim();
  const extraParam = (urlObj.searchParams.get('extra') || '').trim();
  const bioNamesParam = (urlObj.searchParams.get('bioNames') || '').trim();
  const useExtended = urlObj.searchParams.get('extended') === '1';

  const requestedTickers = tickersParam
    ? tickersParam.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
    : [];
  const holdingSet = new Set(requestedTickers);

  const requestedExtras = extraParam
    ? extraParam.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
    : [];
  const requestedBioNames = bioNamesParam
    ? bioNamesParam.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  const allSymbols = Array.from(
    new Set(['FX', 'JPY100', 'GOLD', 'GOLD_INTL', 'SP500', 'NASDAQ', 'NQ', 'ES', 'YM', 'RTY', 'SOX', 'KOSPI', 'KOSDAQ', 'KOSPI_NIGHT', 'BTC', 'ETH', ...requestedTickers, ...requestedExtras])
  );

  const prices = {};
  const regularPrices = {};
  const prePostPrices = {};
  const priceSources = {};
  const charts = {};
  const techMeta = {};
  const dividends = {};
  const names = {};
  const currencies = { GOLD: 'KRW', KRX_GOLD: 'KRW' };
  const krFlows = {};
  const krMarketMeta = {};
  let nasdaqFullBars = null;

  await Promise.all(
    allSymbols.map(async (sym) => {
      try {
        const isHoldingTicker = holdingSet.has(sym);
        const fetched = await resolveSymbolWithFallback(sym, isHoldingTicker);
        if (!fetched) {
          dividends[sym] = ZERO_DIVIDEND_SYMBOLS[sym] || { divYield: 0, divFreq: 'none' };
          return;
        }
        if (sym === 'NASDAQ' && Array.isArray(fetched.fullBars) && fetched.fullBars.length) {
          nasdaqFullBars = fetched.fullBars;
        }
        if (Array.isArray(fetched.bars) && fetched.bars.length) {
          charts[sym] = fetched.bars;
        }
        if (fetched.techMeta) {
          techMeta[sym] = fetched.techMeta;
        }
        if (fetched.stockName) {
          names[sym] = fetched.stockName;
        }
        if (fetched.currency === 'KRW' || fetched.currency === 'USD') {
          currencies[sym] = fetched.currency;
        } else if (isKoreanStockCode(sym)) {
          currencies[sym] = 'KRW';
        }
        if (typeof fetched.regularPrice === 'number' && fetched.regularPrice > 0) {
          regularPrices[sym] = fetched.regularPrice;
        }
        if (fetched.dividendInfo) {
          dividends[sym] = fetched.dividendInfo;
        } else {
          dividends[sym] = ZERO_DIVIDEND_SYMBOLS[sym] || { divYield: 0, divFreq: 'none' };
        }
        if (fetched.krFlow) {
          krFlows[sym] = fetched.krFlow;
        }
        if (fetched.krMarket) {
          krMarketMeta[sym] = { market: fetched.krMarket, isEtf: !!fetched.isEtf };
        }

        const isUsOrTicker = (!INDEX_SYMBOL_MAP[sym] || !!FUTURES_KEYS[sym]) && !isKoreanStockCode(sym) && sym !== 'GOLD' && sym !== 'GOLD_INTL' && sym !== 'KRX_GOLD';
        const isRegularNow = String(fetched.marketState || '').toUpperCase() === 'REGULAR';
        if (!isRegularNow && typeof fetched.extPrice === 'number' && fetched.extPrice > 0 && isUsOrTicker) {
          prePostPrices[sym] = fetched.extPrice;
        }
        if (!isRegularNow && useExtended && isUsOrTicker && typeof fetched.extPrice === 'number' && fetched.extPrice > 0) {
          prices[sym] = fetched.extPrice;
          priceSources[sym] = '장외';
        } else if (typeof fetched.regularPrice === 'number' && fetched.regularPrice > 0) {
          prices[sym] = fetched.regularPrice;
          if (isUsOrTicker) priceSources[sym] = '본장';
          else if (fetched.source && fetched.source !== 'NAVER' && fetched.source !== 'NAVER_IDX') {
            priceSources[sym] = fetched.source;
          }
        }
      } catch (e) {}
    })
  );

  const fxRate =
    typeof regularPrices.FX === 'number' && regularPrices.FX > 0
      ? Number(regularPrices.FX.toFixed(2))
      : 1327.73;

  const rawJpy100 =
    typeof regularPrices.JPY100 === 'number' && regularPrices.JPY100 > 0
      ? regularPrices.JPY100
      : charts.JPY100 && charts.JPY100.length
      ? charts.JPY100[charts.JPY100.length - 1].c
      : null;

  const jpy100Krw =
    typeof rawJpy100 === 'number' && rawJpy100 > 0
      ? Number(((rawJpy100 < 50 ? rawJpy100 * 100 : rawJpy100)).toFixed(2))
      : null;

  if (jpy100Krw) {
    prices.JPY100 = jpy100Krw;
  }

  const nasdaqLatest = prices.NASDAQ || regularPrices.NASDAQ || (charts.NASDAQ && charts.NASDAQ.length ? charts.NASDAQ[charts.NASDAQ.length - 1].c : null);
  const nasdaqDrawdownPct = calcDrawdownFromBars(nasdaqFullBars || charts.NASDAQ, nasdaqLatest);

  const krxGoldData = await fetchKrxGold1gPrice();
  const goldOzUsd =
    typeof regularPrices.GOLD_INTL === 'number' && regularPrices.GOLD_INTL > 0
      ? regularPrices.GOLD_INTL
      : typeof regularPrices.GOLD === 'number' && regularPrices.GOLD > 0
      ? regularPrices.GOLD
      : charts.GOLD_INTL && charts.GOLD_INTL.length
      ? charts.GOLD_INTL[charts.GOLD_INTL.length - 1].c
      : charts.GOLD && charts.GOLD.length
      ? charts.GOLD[charts.GOLD.length - 1].c
      : null;

  const fallbackGoldKrw1g =
    typeof goldOzUsd === 'number' && goldOzUsd > 0
      ? Math.round((goldOzUsd * fxRate) / TROY_OUNCE_GRAMS)
      : null;

  const goldKrw1g = (krxGoldData && krxGoldData.price1g) || fallbackGoldKrw1g;

  if (goldKrw1g) {
    prices.GOLD = goldKrw1g;
    regularPrices.GOLD = goldKrw1g;
    priceSources.GOLD = 'KRX 금(1g)';

    if (holdingSet.has('KRX_GOLD')) {
      prices.KRX_GOLD = goldKrw1g;
      regularPrices.KRX_GOLD = goldKrw1g;
      priceSources.KRX_GOLD = priceSources.GOLD;
    }

    if (krxGoldData && krxGoldData.techMeta) {
      techMeta.GOLD = krxGoldData.techMeta;
      if (holdingSet.has('KRX_GOLD')) techMeta.KRX_GOLD = krxGoldData.techMeta;
    } else if (techMeta.GOLD_INTL && !techMeta.GOLD) {
      techMeta.GOLD = techMeta.GOLD_INTL;
    }
    if (krxGoldData && Array.isArray(krxGoldData.bars) && krxGoldData.bars.length) {
      charts.GOLD = krxGoldData.bars;
    } else if (Array.isArray(charts.GOLD) && charts.GOLD.length) {
      charts.GOLD = charts.GOLD.map((b) => ({
        date: b.date,
        o: Math.round((b.o * fxRate) / TROY_OUNCE_GRAMS),
        h: Math.round((b.h * fxRate) / TROY_OUNCE_GRAMS),
        l: Math.round((b.l * fxRate) / TROY_OUNCE_GRAMS),
        c: Math.round((b.c * fxRate) / TROY_OUNCE_GRAMS),
        rsi: b.rsi
      }));
    }
  }

  const [cryptoFearGreed, fearGreed, biotechNews] = await Promise.all([
    fetchCryptoFearGreed(),
    fetchUsFearGreed(),
    fetchBiotechNews(requestedBioNames)
  ]);

  const kospiSent = computeIndexSentimentScore(charts.KOSPI, prices.KOSPI || regularPrices.KOSPI);
  const kosdaqSent = computeIndexSentimentScore(charts.KOSDAQ, prices.KOSDAQ || regularPrices.KOSDAQ);
  const krFearGreed = Math.round((kospiSent.score + kosdaqSent.score) / 2);
  const fxDisparity20Pct = calcMa20DisparityPct(charts.FX, fxRate);

  return res.status(200).json({
    ok: true,
    fxRate,
    fxDisparity20Pct,
    jpy100Krw,
    goldKrw1g,
    nasdaqDrawdownPct,
    fearGreed,
    cryptoFearGreed,
    krFearGreed,
    krSentiment: {
      overall: krFearGreed,
      kospi: kospiSent,
      kosdaq: kosdaqSent
    },
    krFlows,
    krMarketMeta,
    prices,
    regularPrices,
    prePostPrices,
    priceSources,
    names,
    currencies,
    dividends,
    charts,
    techMeta,
    biotechNews
  });
}