var activeChartGroup = 'ALL';
var activeSparkSpan = '1W';
var activeHistoryMode = 'TOTAL'; // 'TOTAL' | 'BUCKETS_PNL'
var expandedChartKeys = { SP500: true };
var chartMetaByKey = {};
var assetHistoryBarsCache = [];
var assetHistorySvgWidth = 460;
var projectionPointsCache = [];
var projectionSvgWidth = 460;

function isPcLayoutMode() {
  return typeof document !== 'undefined' && document.body && document.body.classList.contains('pc-mode');
}

function getCrispChartWidth(containerEl, pcFallback, mobileFallback) {
  var w = containerEl && containerEl.clientWidth ? Math.round(containerEl.clientWidth) : 0;
  if (w >= 260) return Math.min(w, isPcLayoutMode() ? 680 : 480);
  return isPcLayoutMode() ? (pcFallback || 440) : (mobileFallback || 440);
}
var latestPortfolioSnapshot = { grandTotal: 0, totalPrincipalKRW: 0, annualNetDivKRW: 0, currentWeightGapScore: 0 };

function calcWilderRsiSeries(closes, period) {
  var p = period || 14;
  var out = new Array(closes.length).fill(null);
  if (!closes || closes.length <= p) return out;
  var gainSum = 0, lossSum = 0;
  for (var i = 1; i <= p; i++) {
    var diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff; else lossSum += Math.abs(diff);
  }
  var avgGain = gainSum / p, avgLoss = lossSum / p;
  out[p] = avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss));
  for (var j = p + 1; j < closes.length; j++) {
    var d = closes[j] - closes[j - 1];
    avgGain = (avgGain * (p - 1) + (d > 0 ? d : 0)) / p;
    avgLoss = (avgLoss * (p - 1) + (d < 0 ? Math.abs(d) : 0)) / p;
    out[j] = avgLoss === 0 ? 100 : (100 - 100 / (1 + avgGain / avgLoss));
  }
  return out;
}

async function fetchSingleYahooPrePostLastPrice(yahooSymbol) {
  try {
    var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yahooSymbol) + '?interval=5m&range=5d&includePrePost=true';
    var res = await fetch(url);
    if (!res.ok) return null;
    var json = await res.json();
    var result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result) return null;
    var meta = result.meta || {};
    var mState = String(meta.marketState || '').toUpperCase();
    var closes = (result.indicators && result.indicators.quote && result.indicators.quote[0] && result.indicators.quote[0].close) || [];
    var lastValidClose = null;
    for (var i = closes.length - 1; i >= 0; i--) {
      var val = Number(closes[i]);
      if (!isNaN(val) && val > 0) {
        lastValidClose = Number(val.toFixed(4));
        break;
      }
    }
    var metaReg = (typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0) ? Number(meta.regularMarketPrice.toFixed(4)) : null;
    var metaPost = (typeof meta.postMarketPrice === 'number' && meta.postMarketPrice > 0) ? Number(meta.postMarketPrice.toFixed(4)) : null;
    var metaPre = (typeof meta.preMarketPrice === 'number' && meta.preMarketPrice > 0) ? Number(meta.preMarketPrice.toFixed(4)) : null;
    if (mState === 'REGULAR') {
      return {
        marketState: mState,
        reg: metaReg || lastValidClose || null,
        ext: null,
        lastIntraday: lastValidClose
      };
    }
    var extVal = mState === 'PRE'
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

async function fetchSingleYahooBars(yahooSymbol) {
  var isCrypto = /-USD$/i.test(yahooSymbol);
  var isFutures = /=F$/i.test(yahooSymbol);
  var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yahooSymbol) + '?interval=1d&range=1y&includePrePost=true';

  var results = await Promise.all([
    fetch(url),
    (isCrypto || isFutures) ? fetchSingleYahooPrePostLastPrice(yahooSymbol) : Promise.resolve(null)
  ]);
  var res = results[0];
  var intradaySup = results[1];

  if (!res || !res.ok) return null;
  var json = await res.json();
  var result = json && json.chart && json.chart.result && json.chart.result[0];
  if (!result || !result.timestamp || !result.indicators || !result.indicators.quote || !result.indicators.quote[0]) return null;
  var ts = result.timestamp, q = result.indicators.quote[0], rawBars = [];
  for (var i = 0; i < ts.length; i++) {
    if (q.open[i] == null || q.high[i] == null || q.low[i] == null || q.close[i] == null) continue;
    var dt = new Date(ts[i] * 1000);
    rawBars.push({
      date: String(dt.getMonth() + 1).padStart(2, '0') + '/' + String(dt.getDate()).padStart(2, '0'),
      o: Number(q.open[i]), h: Number(q.high[i]), l: Number(q.low[i]), c: Number(q.close[i])
    });
  }
  if (rawBars.length < 2) return null;

  var meta = Object.assign({}, result.meta || {});
  var mState = String((intradaySup && intradaySup.marketState) || meta.marketState || '').toUpperCase();
  if ((isCrypto || mState === 'REGULAR') && (intradaySup || meta.regularMarketPrice)) {
    var liveP = (intradaySup && intradaySup.lastIntraday) || (intradaySup && intradaySup.ext) || meta.regularMarketPrice || rawBars[rawBars.length - 1].c;
    if (typeof liveP === 'number' && !isNaN(liveP) && liveP > 0) {
      meta.regularMarketPrice = liveP;
      var lastBar = rawBars[rawBars.length - 1];
      lastBar.c = liveP;
      if (liveP > lastBar.h) lastBar.h = liveP;
      if (liveP < lastBar.l) lastBar.l = liveP;
    }
  }

  var rsis = calcWilderRsiSeries(rawBars.map(function(b) { return b.c; }), 14);
  rawBars.forEach(function(b, idx) { b.rsi = rsis[idx]; });
  return {
    bars: rawBars.slice(-45),
    meta: meta
  };
}

async function fetchFallbackYahooBars(rawCode) {
  var resolved = resolveTickerInput(rawCode);
  var code = resolved.symbol;
  if (!code || (typeof isCashSymbol === 'function' && isCashSymbol(code))) return null;
  if (isPhysicalGoldSymbol(code)) return await fetchSingleYahooBars('GLD');
  if (typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(code) : /^\d[0-9A-Z]{5}$/.test(code)) {
    var normC = typeof normalizeKoreanCodeInput === 'function' ? normalizeKoreanCodeInput(code) : code;
    var ksData = await fetchSingleYahooBars(normC + '.KS');
    return (ksData && ksData.bars && ksData.bars.length >= 2) ? ksData : await fetchSingleYahooBars(normC + '.KQ');
  }
  return await fetchSingleYahooBars(code);
}

async function hydrateMissingIndexCharts(onlyMissing) {
  if (!state.charts) state.charts = {};
  if (!state.extPrices) state.extPrices = {};
  if (!state.regularPrices) state.regularPrices = {};

  var extraMap = [
    { key: 'SP500', query: '^GSPC' }, { key: 'NQ', query: 'NQ=F' }, { key: 'ES', query: 'ES=F' },
    { key: 'YM', query: 'YM=F' }, { key: 'RTY', query: 'RTY=F' }, { key: 'SOX', query: '^SOX' },
    { key: 'KOSDAQ', query: '^KQ11' }, { key: 'KOSPI_NIGHT', query: 'EWY' }, { key: 'BTC', query: 'BTC-USD' }, { key: 'ETH', query: 'ETH-USD' }, { key: 'GOLD_INTL', query: 'GC=F' }
  ];
  var seenKey = {};
  extraMap.forEach(function(it) { seenKey[it.key] = true; });

  function pushCustomIfNeeded(rawSym) {
    var u = String(rawSym || '').trim().toUpperCase();
    if (!u || isPhysicalGoldSymbol(u) || (typeof isCashSymbol === 'function' && isCashSymbol(u))) return;
    var cKey = 'CUSTOM_' + u;
    if (seenKey[cKey]) return;
    seenKey[cKey] = true;
    extraMap.push({ key: cKey, query: u });
  }

  (state.customChartSymbols || []).forEach(pushCustomIfNeeded);
  (state.holdings || []).forEach(function(h) { if (h) pushCustomIfNeeded(h.symbol || h.id); });

  var updated = false;
  var missingQueries = [];
  var missingItems = [];

  extraMap.forEach(function(item) {
    var symKey = item.key.indexOf('CUSTOM_') === 0 ? item.key.replace('CUSTOM_', '') : item.key;
    if (Array.isArray(state.charts[symKey]) && state.charts[symKey].length >= 2 && (!Array.isArray(state.charts[item.key]) || state.charts[item.key].length < 2)) {
      state.charts[item.key] = state.charts[symKey];
      updated = true;
    }
    var hasBars = Array.isArray(state.charts[item.key]) && state.charts[item.key].length >= 2;
    if (onlyMissing !== false && hasBars) return;
    missingItems.push(item);
    missingQueries.push(symKey);
  });

  if (missingItems.length) {
    var serverResolved = false;
    try {
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? setTimeout(function() { controller.abort(); }, 4500) : null;
      var qStr = Array.from(new Set(missingQueries)).join(',');
      var apiRes = await fetch('/api/market?tickers=' + encodeURIComponent(qStr) + '&extra=' + encodeURIComponent(qStr) + '&extended=1&t=' + Date.now(), {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (apiRes && apiRes.ok) {
        var apiData = await apiRes.json();
        if (apiData && apiData.ok && apiData.charts) {
          serverResolved = true;
          missingItems.forEach(function(item) {
            var symKey = item.key.indexOf('CUSTOM_') === 0 ? item.key.replace('CUSTOM_', '') : item.key;
            var bars = apiData.charts[item.key] || apiData.charts[symKey];
            if (Array.isArray(bars) && bars.length >= 2) {
              state.charts[symKey] = bars;
              state.charts[item.key] = bars;
              updated = true;
            }
          });
        }
      }
    } catch (e) {}

    if (!serverResolved) {
      for (var i = 0; i < missingItems.length; i++) {
        var item = missingItems[i];
        try {
          var fetched = await fetchFallbackYahooBars(item.query);
          if (fetched && fetched.bars && fetched.bars.length >= 2) {
            var symKeyFb = item.key.indexOf('CUSTOM_') === 0 ? item.key.replace('CUSTOM_', '') : item.key;
            state.charts[symKeyFb] = fetched.bars;
            state.charts[item.key] = fetched.bars;
            updated = true;
          }
        } catch (e) {}
      }
    }
  }

  var derivedGold = getLiveGoldKrw1g();
  if (derivedGold) {
    state.goldKrw1g = derivedGold;
    state.goldSource = 'KRX 금(1g)';
    state.priceSources.GOLD = 'KRX 금(1g)';
    if (Array.isArray(state.charts.GOLD) && state.charts.GOLD.length >= 2) {
      state.charts.CUSTOM_GOLD = state.charts.GOLD;
      state.charts.CUSTOM_KRX_GOLD = state.charts.GOLD;
    }
  }

  var fxNow = Number(state.fxRate) || 1327.73;
  state.holdings.forEach(function(h) {
    var sym = String(h.symbol || h.id || '').trim().toUpperCase();
    if (typeof isCashSymbol === 'function' && isCashSymbol(sym)) {
      if (typeof preserveCashHoldingFields === 'function') {
        preserveCashHoldingFields(h, fxNow);
      }
      return;
    }
    var autoP = getAutoConnectedPrice(h);
    if (autoP > 0) {
      h.price = autoP;
      if (!h.avgBuyPrice || h.avgBuyPrice <= 0) h.avgBuyPrice = autoP;
      updated = true;
    }
  });

  if (updated) { saveState(); }
}

async function addCustomChartTicker(rawInput) {
  var trimmed = String(rawInput || '').trim();
  var resolved = resolveTickerInput(trimmed);
  if (!resolved.matchedKnown && trimmed) {
    var searched = await lookupTickerFromSearch(trimmed);
    if (searched) resolved = searched;
  }
  var code = resolved.symbol;
  if (!code) { showToast('종목이름 또는 티커를 입력하세요'); return; }
  if (typeof isCashSymbol === 'function' && isCashSymbol(code)) {
    showToast('현금 항목은 차트 대상이 아닙니다');
    return;
  }
  if (!Array.isArray(state.customChartSymbols)) state.customChartSymbols = [];
  if (!state.customChartNames) state.customChartNames = {};
  if (state.customChartSymbols.indexOf(code) === -1) state.customChartSymbols.push(code);
  if (resolved.name && resolved.name !== code) state.customChartNames[code] = resolved.name;
  expandedChartKeys['CUSTOM_' + code] = true;
  var inp = document.getElementById('customChartInput');
  if (inp) inp.value = '';
  saveState();
  renderCharts();
  showToast((resolved.name || code) + ' 차트를 자동으로 불러오는 중입니다');

  var loaded = false;
  try {
    var bioParam = typeof getUserBioSearchQueryParam === 'function' ? getUserBioSearchQueryParam() : '';
    var apiRes = await fetch('/api/market?tickers=' + encodeURIComponent(code) + '&extra=' + encodeURIComponent(code) + '&extended=1' + bioParam + '&t=' + Date.now(), { cache: 'no-store' });
    if (apiRes && apiRes.ok) {
      var apiData = await apiRes.json();
      if (apiData && apiData.ok && apiData.charts) {
        var serverBars = apiData.charts[code] || apiData.charts['CUSTOM_' + code] || (isPhysicalGoldSymbol(code) ? apiData.charts.GOLD : null);
        if (Array.isArray(serverBars) && serverBars.length >= 2) {
          state.charts = state.charts || {};
          state.charts[code] = serverBars;
          state.charts['CUSTOM_' + code] = serverBars;
          loaded = true;
        }
        if (apiData.regularPrices && typeof apiData.regularPrices[code] === 'number' && apiData.regularPrices[code] > 0) {
          state.regularPrices = state.regularPrices || {};
          state.regularPrices[code] = apiData.regularPrices[code];
        }
        var extP = apiData.prePostPrices && apiData.prePostPrices[code];
        if (typeof extP === 'number' && extP > 0) {
          state.extPrices = state.extPrices || {};
          state.extPrices[code] = extP;
        }
        if (apiData.names && apiData.names[code]) {
          state.customChartNames = state.customChartNames || {};
          if (!state.customChartNames[code] || state.customChartNames[code] === code) {
            state.customChartNames[code] = apiData.names[code];
          }
        }
        if (apiData.techMeta && typeof apiData.techMeta === 'object') {
          state.techMeta = Object.assign({}, state.techMeta || {}, apiData.techMeta);
        }
        if (typeof apiData.fxRate === 'number' && apiData.fxRate > 0) state.fxRate = apiData.fxRate;
        if (typeof apiData.goldKrw1g === 'number' && apiData.goldKrw1g > 0) state.goldKrw1g = apiData.goldKrw1g;
      }
    }
  } catch (e) {}

  if (!loaded) {
    try {
      var fetched = await fetchFallbackYahooBars(code);
      if (fetched && fetched.bars && fetched.bars.length >= 2) {
        state.charts = state.charts || {};
        state.charts['CUSTOM_' + code] = fetched.bars;
        loaded = true;
      }
    } catch (e) {}
  }

  saveState();
  renderCharts();
  if (typeof renderAll === 'function') renderAll();

  if (loaded) {
    showToast((resolved.name || code) + ' 차트가 업데이트되었습니다');
  } else {
    showToast((resolved.name || code) + ' 일봉 데이터를 일시적으로 불러오지 못했습니다');
  }
}

function removeCustomChartTicker(code) {
  var target = String(code || '').toUpperCase();
  state.customChartSymbols = (state.customChartSymbols || []).filter(function(s) { return s !== target; });
  if (state.customChartNames) delete state.customChartNames[target];
  delete expandedChartKeys['CUSTOM_' + target];
  if (state.charts && state.charts['CUSTOM_' + target]) delete state.charts['CUSTOM_' + target];
  saveState(); renderCharts();
  showToast(target + ' 차트가 삭제되었습니다');
}

function renderDividendCalendarChart(divInfo) {
  var box = document.getElementById('dividendCalendarChart');
  if (!box) return;
  var series = divInfo.monthlyNetSeries || [], maxVal = Math.max.apply(null, series);
  if (!maxVal || maxVal <= 0) { box.innerHTML = ''; return; }
  var isPc = isPcLayoutMode(); var W = getCrispChartWidth(box, 440, 440), H = isPc ? 104 : 98, padL = 10, padR = 10, padT = 18, padB = 22, plotW = W - padL - padR, plotH = H - padT - padB;
  var colW = plotW / 12, barW = colW * 0.58;
  var curIdx = (divInfo.curMonth || 1) - 1;
  var selIdx = (divInfo.selectedMonth || divInfo.curMonth || 1) - 1;

  var barsSvg = series.map(function(val, idx) {
    var colX = padL + idx * colW;
    var cx = colX + colW / 2;
    var bh = Math.max(3, (val / maxVal) * plotH);
    var by = padT + plotH - bh;
    var isSel = idx === selIdx;
    var isCur = idx === curIdx;
    var valTxt = val >= 10000
      ? Math.round(val / 10000) + '만'
      : (val >= 1000 ? (val / 10000).toFixed(1) + '만' : '');
    var barFill = isSel ? '#047857' : (isCur ? '#1d4ed8' : '#94a3b8');
    var barOpacity = isSel ? '1' : (isCur ? '0.68' : '0.42');
    var labelFill = isSel ? '#047857' : (isCur ? '#1d4ed8' : '#64748b');
    var showValTxt = valTxt && (isSel || idx % 3 === 2);

    return (
      '<g class="div-bar-col" data-divmonth="' + (idx + 1) + '" style="cursor:pointer;">' +
        '<rect x="' + colX.toFixed(1) + '" y="0" width="' + colW.toFixed(1) + '" height="' + H + '" fill="transparent" />' +
        '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" fill="' + barFill + '" opacity="' + barOpacity + '" rx="2.8" />' +
        (showValTxt ? '<text x="' + cx.toFixed(1) + '" y="' + Math.max(10, by - 3).toFixed(1) + '" text-anchor="middle" fill="' + labelFill + '" font-size="8" font-weight="bold">' + valTxt + '</text>' : '') +
        '<text x="' + cx.toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="' + labelFill + '" font-size="8.5" font-weight="' + (isSel || isCur ? 'bold' : 'normal') + '">' + (idx + 1) + '월</text>' +
      '</g>'
    );
  }).join('');

  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%; height:auto; display:block; background:#f8fafc; border-radius:9px; user-select:none;">' + barsSvg + '</svg>';
}

var SIM_CLASS_CORR = {
  'US_TECH|US_TECH': 0.88,
  'US_TECH|US_BROAD': 0.86,
  'US_TECH|US_CC': 0.82,
  'US_TECH|US_DIV': 0.66,
  'US_TECH|BIOTECH': 0.58,
  'US_TECH|KR_EQ': 0.56,
  'US_TECH|CRYPTO': 0.45,
  'US_BROAD|US_DIV': 0.78,
  'US_BROAD|US_CC': 0.80,
  'US_DIV|US_CC': 0.72,
  'GOLD|US_TECH': 0.08,
  'GOLD|US_BROAD': 0.09,
  'GOLD|US_DIV': 0.10,
  'GOLD|US_CC': 0.08,
  'GOLD|KR_EQ': 0.10,
  'GOLD|BOND': 0.28,
  'GOLD|CRYPTO': 0.18,
  'BOND|US_TECH': 0.14,
  'BOND|US_DIV': 0.20,
  'BOND|US_BROAD': 0.18
};

function getSimClassCorrelation(c1, c2) {
  if (!c1 || !c2) return 0.5;
  if (c1 === c2) return 1.0;
  if (c1 === 'CASH' || c2 === 'CASH') return 0.0;
  var k1 = c1 + '|' + c2, k2 = c2 + '|' + c1;
  if (SIM_CLASS_CORR.hasOwnProperty(k1)) return SIM_CLASS_CORR[k1];
  if (SIM_CLASS_CORR.hasOwnProperty(k2)) return SIM_CLASS_CORR[k2];
  return 0.42;
}

function classifyAssetSimProfile(textStr, divYieldVal, acctCategory, currencyCode, isPhysGold, isCash) {
  var comb = String(textStr || '').toUpperCase();
  var mu = 8.8, vol = 17.5, cls = 'US_BROAD';

  if (isCash || /(CASH_KRW|CASH_USD|현금|예수금|CMA|파킹|SGOV|BIL)/i.test(comb)) {
    return { mu: 2.5, vol: 1.0, cls: 'CASH', taxDrag: 0 };
  }
  if (/(채권|국채|TLT|IEF|AGG|BOND)/i.test(comb)) {
    mu = 4.6; vol = 9.0; cls = 'BOND';
  } else if (isPhysGold || /(금현물|KRX_GOLD|GOLD|411060|GLD|IAU|^금\s|\s금$|금\/|헤지)/i.test(comb)) {
    mu = 6.8; vol = 15.0; cls = 'GOLD';
  } else if (/(TQQQ|SOXL|3X|3배)/i.test(comb)) {
    // 3x Leverage: high arithmetic mu (25.5%), severe standalone vol (58% -> -16.8%p vol drag => ~8.7% standalone geom)
    mu = 25.5; vol = 58.0; cls = 'US_TECH';
  } else if (/(QLD|SSO|2X|2배|레버리지|울트라)/i.test(comb)) {
    // 2x Leverage: arithmetic mu 18.8%, vol 38.5% (-7.4%p standalone drag => ~11.4% standalone geom, higher when rebalanced)
    mu = 18.8; vol = 38.5; cls = 'US_TECH';
  } else if (/(코인|크립토|암호화폐|가상자산|비트코인|이더리움|CRYPTO|BTC|ETH|SOL-USD)/i.test(comb)) {
    mu = 20.5; vol = 48.0; cls = 'CRYPTO';
  } else if (/(반도체|NVDA|엔비디아|AVGO|브로드컴|SNDK|샌디스크|하이닉스|000660|삼성전기|009150|INTC|MRVL|SOX|AI)/i.test(comb)) {
    mu = 13.4; vol = 27.5; cls = 'US_TECH';
  } else if (/(빅테크|매그니피센트|M7|BIG\s*TECH|AAPL|애플|MSFT|마이크로소프트|GOOGL|GOOG|알파벳|구글|AMZN|아마존|META|메타|TSLA|테슬라)/i.test(comb)) {
    mu = 12.6; vol = 23.5; cls = 'US_TECH';
  } else if (/(바이오|제약|헬스케어|의료|알테오젠|바이젠셀|셀트리온|삼성바이오|유한양행|리가켐|BIO|BIOTECH|PHARMA|XBI|IBB)/i.test(comb)) {
    mu = 11.8; vol = 30.0; cls = 'BIOTECH';
  } else if (/(커버드콜|GPIQ|GPIX|JEPI|JEPQ|QYLD|441680|458730|인컴|프리미엄)/i.test(comb)) {
    var dy = Math.max(0, Number(divYieldVal) || 8.5);
    mu = Math.min(10.2, Math.max(8.6, Number((dy * 0.55 + 4.3).toFixed(2))));
    vol = 15.0; cls = 'US_CC';
  } else if (/(SCHD|452360|배당성장|배당다우|배당|VIG|DGRO)/i.test(comb)) {
    mu = 8.8; vol = 14.0; cls = 'US_DIV';
  } else if (/(방어주|필수소비재|유틸리티|리츠|REIT|XLP|XLU|O\b)/i.test(comb)) {
    mu = 7.0; vol = 13.0; cls = 'US_DIV';
  } else if (/(QQQ|QQQM|나스닥|성장)/i.test(comb)) {
    mu = 11.8; vol = 20.5; cls = 'US_TECH';
  } else if (/(VOO|SPY|IVV|360750|S&P|SP500)/i.test(comb)) {
    mu = 10.2; vol = 16.5; cls = 'US_BROAD';
  } else if (currencyCode === 'KRW') {
    mu = 8.5; vol = 20.0; cls = 'KR_EQ';
  }

  // Account-specific annual tax drag (%p)
  var isTaxFreeAcct = acctCategory === '중개형 ISA' || acctCategory === '연금저축';
  var taxDrag = 0;
  if (!isTaxFreeAcct && !isPhysGold) {
    var effDiv = Math.max(0, Number(divYieldVal) || (cls === 'US_CC' ? 9.0 : (cls === 'US_DIV' ? 3.4 : 0.6)));
    var divTaxDrag = effDiv * 0.154;
    var isKrwOverseasEtf = currencyCode === 'KRW' && /(미국|나스닥|S&P|다우|금현물|411060|452360|441680|360750)/i.test(comb);
    var capGainFriction = isKrwOverseasEtf ? 0.45 : (currencyCode === 'USD' ? 0.18 : 0.03);
    taxDrag = Number(Math.min(1.8, divTaxDrag + capGainFriction).toFixed(2));
  } else if (isTaxFreeAcct && currencyCode === 'KRW') {
    // Minimal deferred 5.5~9.9% pension/ISA exit friction
    taxDrag = 0.06;
  }

  return { mu: mu, vol: vol, cls: cls, taxDrag: taxDrag };
}

function estimateBucketSimProfile(bucket) {
  var fx = (typeof state !== 'undefined' && state && Number(state.fxRate)) || 1327.73;
  var key = String((bucket && bucket.key) || '');
  var mainT = String((bucket && bucket.mainTicker) || '');
  var isCashB = /현금|예수금|대기|cash/i.test(key);
  if (isCashB) return { mu: 2.5, vol: 1.0, cls: 'CASH', taxDrag: 0, isCash: true };

  var matched = (state.holdings || []).filter(function(h) {
    if (!h || h.bucket !== key || (Number(h.qty) || 0) <= 0) return false;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    return !(typeof isCashSymbol === 'function' && isCashSymbol(sym));
  });

  if (!matched.length) {
    var fallbackAcct = /(금현물|KRX)/i.test(key + ' ' + mainT) ? '일반계좌' : (/(배당|커버드콜|인컴)/i.test(key) ? '중개형 ISA' : '일반계좌');
    var fallbackIsPhysGold = /(금현물|KRX)/i.test(key + ' ' + mainT) && !/ETF|411060/i.test(mainT);
    var prof = classifyAssetSimProfile(key + ' ' + mainT, 0, fallbackAcct, 'USD', fallbackIsPhysGold, false);
    return Object.assign({ isCash: false }, prof);
  }

  var totalVal = 0;
  var items = matched.map(function(h) {
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    var p = Number(h.price) || Number(h.avgBuyPrice) || 1;
    var val = Math.max(0, (Number(h.qty) || 0) * p * (h.currency === 'USD' ? fx : 1));
    totalVal += val;
    var acctCat = typeof getHoldingAccountCategory === 'function' ? getHoldingAccountCategory(h) : '일반계좌';
    var isPhysG = typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(sym);
    var prof = classifyAssetSimProfile(sym + ' ' + (h.name || '') + ' ' + key, h.divYield, acctCat, h.currency || 'KRW', isPhysG, false);
    return { val: val, prof: prof };
  });

  var eqW = 1 / items.length;
  var muSum = 0, varSum = 0, taxSum = 0;
  var topVal = -1, domCls = items[0].prof.cls;
  items.forEach(function(it) {
    var w = totalVal > 0 ? (it.val / totalVal) : eqW;
    muSum += w * it.prof.mu;
    var s = it.prof.vol / 100;
    varSum += w * (s * s);
    taxSum += w * it.prof.taxDrag;
    if (it.val > topVal) { topVal = it.val; domCls = it.prof.cls; }
  });

  return {
    mu: Number(muSum.toFixed(2)),
    vol: Number((Math.sqrt(varSum) * 100).toFixed(2)),
    cls: domCls,
    taxDrag: Number(taxSum.toFixed(2)),
    isCash: false
  };
}

function estimateBucketAnnualReturnPct(bucket) {
  var p = estimateBucketSimProfile(bucket);
  var s = p.vol / 100;
  var geom = p.mu - 0.5 * (s * s) * 100 - p.taxDrag;
  return Number(Math.max(1.5, geom).toFixed(2));
}

function computePortfolioSimBreakdown(weightMode) {
  var buckets = Array.isArray(state.buckets) && state.buckets.length ? state.buckets : [];
  if (!buckets.length) {
    return { arithPct: 8.5, unrebalVolDragPct: 1.1, portVolPct: 14.0, taxDragPct: 0.2, geomUnrebalPct: 7.2, rebalBonusPct: 0.6, geomRebalPct: 7.8 };
  }

  var res = (weightMode === 'CURRENT' || weightMode === 'CURRENT_NONCASH') && typeof getBucketTotals === 'function'
    ? getBucketTotals(false)
    : null;
  var profiles = buckets.map(function(b) {
    var rawW = 0;
    if (weightMode === 'CURRENT' && res && res.grandTotal > 0) {
      rawW = Math.max(0, Number((res.totals && res.totals[b.key]) || 0));
    } else if (weightMode === 'CURRENT_NONCASH' && res && res.grandTotal > 0) {
      var isCashBk = /현금|예수금|대기|cash/i.test(String(b.key || ''));
      rawW = isCashBk ? 0 : Math.max(0, Number((res.totals && res.totals[b.key]) || 0));
    } else {
      rawW = Math.max(0, Number(b.targetPct) || 0);
    }
    return { bucket: b, rawW: rawW, prof: estimateBucketSimProfile(b) };
  });

  var wSum = profiles.reduce(function(s, x) { return s + x.rawW; }, 0);
  if (wSum <= 0 && weightMode === 'CURRENT_NONCASH') {
    return computePortfolioSimBreakdown('TARGET');
  }

  var n = profiles.length;
  var muArith = 0, avgAssetVar = 0, taxDrag = 0, activeInvestCount = 0;
  profiles.forEach(function(x) {
    x.w = wSum > 0 ? (x.rawW / wSum) : (1 / n);
    muArith += x.w * x.prof.mu;
    var sig = x.prof.vol / 100;
    avgAssetVar += x.w * (sig * sig);
    taxDrag += x.w * x.prof.taxDrag;
    if (!x.prof.isCash && x.w >= 0.03) activeInvestCount++;
  });

  var portVar = 0;
  for (var i = 0; i < n; i++) {
    for (var j = 0; j < n; j++) {
      var rho = i === j ? 1.0 : getSimClassCorrelation(profiles[i].prof.cls, profiles[j].prof.cls);
      portVar += profiles[i].w * profiles[j].w * (profiles[i].prof.vol / 100) * (profiles[j].prof.vol / 100) * rho;
    }
  }

  var unrebalVolDragPct = 0.5 * avgAssetVar * 100;
  var rebalVolDragPct = 0.5 * portVar * 100;
  // Booth-Fama / Bernstein Diversification Return = 0.5 * (sum w_i sigma_i^2 - sigma_p^2) + active RSI/band trim alpha
  var bernsteinBonus = Math.max(0, unrebalVolDragPct - rebalVolDragPct);
  var bandTrimAlpha = activeInvestCount >= 3 ? 0.18 : (activeInvestCount === 2 ? 0.08 : 0);
  var rebalBonusPct = Number(Math.min(1.35, bernsteinBonus + bandTrimAlpha).toFixed(2));
  var geomUnrebalPct = Number((muArith - unrebalVolDragPct - taxDrag).toFixed(2));
  var geomRebalPct = Number((geomUnrebalPct + rebalBonusPct).toFixed(2));

  return {
    arithPct: Number(muArith.toFixed(2)),
    unrebalVolDragPct: Number(unrebalVolDragPct.toFixed(2)),
    portVolPct: Number((Math.sqrt(Math.max(0, portVar)) * 100).toFixed(1)),
    taxDragPct: Number(taxDrag.toFixed(2)),
    geomUnrebalPct: geomUnrebalPct,
    rebalBonusPct: rebalBonusPct,
    geomRebalPct: geomRebalPct
  };
}

function computeAutoTargetReturnPct() {
  var bd = computePortfolioSimBreakdown('TARGET');
  return Number(bd.geomUnrebalPct.toFixed(1));
}

function computeCurrentWeightReturnPct() {
  var res = typeof getBucketTotals === 'function' ? getBucketTotals(false) : null;
  if (!res || !(Number(res.grandTotal) > 0)) return computeAutoTargetReturnPct();
  var bd = computePortfolioSimBreakdown('CURRENT');
  return Number(bd.geomUnrebalPct.toFixed(2));
}

function syncProjectionInputs() {
  var autoRate = computeAutoTargetReturnPct();
  if (!state.projRateManual) {
    state.projReturnPct = autoRate;
  }
  var yInp = document.getElementById('projYearsInput');
  var rInp = document.getElementById('projReturnRate');
  var mInp = document.getElementById('projMonthlyAdd');
  var s2Y = document.getElementById('projStep2AfterYear');
  var s2M = document.getElementById('projStep2MonthlyMan');
  if (yInp && document.activeElement !== yInp) yInp.value = state.projYears || 5;
  if (rInp && document.activeElement !== rInp) rInp.value = state.projReturnPct;
  var resetAutoBtn = document.getElementById('btnResetProjRateAuto');
  if (resetAutoBtn) resetAutoBtn.style.display = state.projRateManual ? 'inline-block' : 'none';
  var realBtn = document.getElementById('btnToggleProjRealMode');
  if (realBtn) {
    var isReal = !!state.projRealValueMode;
    realBtn.textContent = isReal ? '실질가치 (물가 -2.5%)' : '명목 금액';
    realBtn.style.background = isReal ? '#eff6ff' : '';
    realBtn.style.color = isReal ? '#1d4ed8' : '';
    realBtn.style.borderColor = isReal ? '#93c5fd' : '';
  }
  if (mInp && document.activeElement !== mInp) mInp.value = state.projMonthlyAddMan;
  if (s2Y && document.activeElement !== s2Y) s2Y.value = state.projStep2AfterYear;
  if (s2M && document.activeElement !== s2M) s2M.value = state.projStep2MonthlyMan;
  document.querySelectorAll('#projHorizonChips .filter-chip').forEach(function(chip) {
    chip.classList.toggle('active', Number(chip.getAttribute('data-projyears')) === Number(state.projYears || 5));
  });
}

function computeProjectionSeries(snap) {
  var years = Math.min(30, Math.max(1, Math.round(Number(state.projYears) || 5)));
  var targetBd = computePortfolioSimBreakdown('TARGET');
  var curLumpBd = computePortfolioSimBreakdown('CURRENT');
  var curDcaBd = computePortfolioSimBreakdown('CURRENT_NONCASH');

  var autoTargetPct = targetBd.geomUnrebalPct;
  var rateSource = state.projRateManual ? Number(state.projReturnPct) : autoTargetPct;
  var manualShift = (Number(rateSource) || 0) - autoTargetPct;

  var targetAnnualRate = (Number(rateSource) || 0) / 100;
  var rebalBonusRate = targetBd.rebalBonusPct / 100;
  var hybridAnnualRate = targetAnnualRate + rebalBonusRate;

  // Existing lump sum grows at current weights (including temporary dry-powder cash),
  // while future monthly DCA flows into current non-cash investment weights!
  var curLumpAnnualRate = Math.max(-0.2, (curLumpBd.geomUnrebalPct + manualShift) / 100);
  var curDcaAnnualRate = Math.max(-0.2, (curDcaBd.geomUnrebalPct + manualShift) / 100);

  var isRealMode = !!state.projRealValueMode;
  var inflationAnnual = 0.025;

  var step1AddKRW = Math.max(0, Number(state.projMonthlyAddMan) || 0) * 10000;
  var step2AfterYear = Math.max(0, Number(state.projStep2AfterYear) || 0);
  var step2AddKRW = Math.max(0, Number(state.projStep2MonthlyMan) || 0) * 10000;

  var startAsset = Math.max(0, Number(snap && snap.grandTotal) || 0);
  var startPrincipal = Math.max(0, Number(snap && snap.totalPrincipalKRW) || 0);

  var aCurLump = startAsset, aCurDca = 0;
  var aTarget = startAsset, aHybrid = startAsset, principal = startPrincipal;

  function calcCumRetPct(val, pVal) {
    if (pVal <= 0) return val > 0 ? 100 : 0;
    return ((val - pVal) / pVal) * 100;
  }

  var points = [{
    year: 0, label: '현재',
    principal: Math.round(principal),
    curAsset: Math.round(startAsset), curRetPct: calcCumRetPct(startAsset, principal),
    targetAsset: Math.round(aTarget), targetRetPct: calcCumRetPct(aTarget, principal),
    hybridAsset: Math.round(aHybrid), hybridRetPct: calcCumRetPct(aHybrid, principal)
  }];

  var mCurLump = Math.pow(1 + curLumpAnnualRate, 1 / 12) - 1;
  var mCurDca = Math.pow(1 + curDcaAnnualRate, 1 / 12) - 1;
  var mTgt = Math.pow(1 + targetAnnualRate, 1 / 12) - 1;
  var mHyb = Math.pow(1 + hybridAnnualRate, 1 / 12) - 1;

  for (var y = 1; y <= years; y++) {
    var useStep2 = y > step2AfterYear;
    var addKRW = useStep2 ? step2AddKRW : step1AddKRW;

    for (var m = 0; m < 12; m++) {
      aCurLump = aCurLump * (1 + mCurLump);
      aCurDca = aCurDca * (1 + mCurDca) + addKRW;
      aTarget = aTarget * (1 + mTgt) + addKRW;
      aHybrid = aHybrid * (1 + mHyb) + addKRW;
      principal += addKRW;
    }

    var deflator = isRealMode ? Math.pow(1 + inflationAnnual, y) : 1;
    var curTotalNominal = aCurLump + aCurDca;
    var dispPrin = Math.round(principal / deflator);
    var dispCur = Math.round(curTotalNominal / deflator);
    var dispTgt = Math.round(aTarget / deflator);
    var dispHyb = Math.round(aHybrid / deflator);

    points.push({
      year: y, label: y + '년',
      principal: dispPrin,
      curAsset: dispCur, curRetPct: calcCumRetPct(dispCur, dispPrin),
      targetAsset: dispTgt, targetRetPct: calcCumRetPct(dispTgt, dispPrin),
      hybridAsset: dispHyb, hybridRetPct: calcCumRetPct(dispHyb, dispPrin)
    });
  }
  return {
    years: years,
    isRealMode: isRealMode,
    breakdown: targetBd,
    effectiveTargetPct: Number((targetAnnualRate * 100).toFixed(2)),
    effectiveHybridPct: Number((hybridAnnualRate * 100).toFixed(2)),
    points: points
  };
}

function updateProjectionCrosshair(clientX) {
  var ptsData = projectionPointsCache;
  if (!ptsData || !ptsData.length) return;
  var container = document.getElementById('projectionChart'), hud = document.getElementById('projHud');
  if (!container || !hud) return;
  var rect = container.getBoundingClientRect();
  if (!rect.width) return;
  var W = projectionSvgWidth || 460, padL = 10, padR = 64, plotW = W - padL - padR;
  var svgX = (Math.max(0, Math.min(rect.width, clientX - rect.left)) / rect.width) * W;
  var ratio = ptsData.length === 1 ? 0 : Math.max(0, Math.min(1, (svgX - padL) / plotW));
  var idx = Math.min(ptsData.length - 1, Math.max(0, Math.round(ratio * (ptsData.length - 1))));
  var item = ptsData[idx];
  if (!item) return;

  var cx = (padL + (idx / Math.max(1, ptsData.length - 1)) * plotW).toFixed(1);
  var vLine = document.getElementById('proj-xhair-v');
  if (vLine) { vLine.setAttribute('x1', cx); vLine.setAttribute('x2', cx); vLine.style.display = 'block'; }

  var hSgn = item.hybridRetPct >= 0 ? '+' : '';
  var tSgn = item.targetRetPct >= 0 ? '+' : '';
  var cSgn = item.curRetPct >= 0 ? '+' : '';
  hud.innerHTML =
    '<span><b>' + item.label + '</b> · 초과비중 리밸런싱 <b>' + hSgn + item.hybridRetPct.toFixed(1) + '%</b> (' + Math.round(item.hybridAsset / 10000).toLocaleString('ko-KR') + '만)</span>' +
    '<span>목표 <b>' + tSgn + item.targetRetPct.toFixed(1) + '%</b> · 현재비중 <b>' + cSgn + item.curRetPct.toFixed(1) + '%</b></span>';
}

function clearProjectionCrosshair() {
  var vLine = document.getElementById('proj-xhair-v');
  if (vLine) vLine.style.display = 'none';
  var hud = document.getElementById('projHud');
  if (hud) {
    hud.innerHTML = '<span>차트를 터치하거나 드래그하면 연차별 예상 자산·누적 수익률을 볼 수 있습니다</span><span id="projHudRight">초과비중 리밸런싱 반영</span>';
  }
}

function renderProjectionChart(snap) {
  syncProjectionInputs();
  var container = document.getElementById('projectionChart');
  var sumEl = document.getElementById('projFinalSummary');
  var gainEl = document.getElementById('projTotalGainText');
  var cardsEl = document.getElementById('projCompareCards');
  if (!container) return;

  var proj = computeProjectionSeries(snap || latestPortfolioSnapshot);
  var ptsData = proj.points;
  projectionPointsCache = ptsData;

  var diagEl = document.getElementById('projEngineDiagnostic');
  if (diagEl && proj.breakdown) {
    var bd = proj.breakdown;
    var modeNote = proj.isRealMode ? ' · <b>물가 -2.5%/년 차감 실질구매력</b>' : '';
    diagEl.innerHTML =
      '보유종목 기반 산출: 산술 <b>' + bd.arithPct.toFixed(1) + '%</b> − 변동성감쇠 <b>' + bd.unrebalVolDragPct.toFixed(1) + '%p</b> − 세금마찰 <b>' + bd.taxDragPct.toFixed(2) + '%p</b> = 목표 기하 <b>' + proj.effectiveTargetPct.toFixed(1) + '%</b> · 분산 리밸런싱 보너스 <b style="color:#047857;">+' + bd.rebalBonusPct.toFixed(2) + '%p</b> (최종 <b style="color:#047857;">연 ' + proj.effectiveHybridPct.toFixed(2) + '%</b>, 포트 변동성 ' + bd.portVolPct.toFixed(1) + '%)' + modeNote;
  }

  var lastItem = ptsData[ptsData.length - 1];
  var hybridGain = lastItem.hybridAsset - lastItem.principal;
  var hSgn = hybridGain > 0 ? '+' : '';
  var rSgn = lastItem.hybridRetPct >= 0 ? '+' : '';

  if (sumEl) sumEl.textContent = proj.years + '년 후 ' + rSgn + lastItem.hybridRetPct.toFixed(1) + '% (' + Math.round(lastItem.hybridAsset / 10000).toLocaleString('ko-KR') + '만)';
  if (gainEl) {
    gainEl.style.color = hybridGain >= 0 ? '#047857' : '#b91c1c';
    gainEl.textContent = '리밸런싱 차익 ' + hSgn + formatKRW(hybridGain);
  }

  if (cardsEl) {
    function fmtRet(v) { return (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; }
    function fmtManShort(v) { return Math.round(v / 10000).toLocaleString('ko-KR') + '만'; }
    cardsEl.innerHTML =
      '<div class="proj-compare-card">' +
        '<div class="pc-lbl">현재 비중 유지</div>' +
        '<div class="pc-val">' + fmtManShort(lastItem.curAsset) + '</div>' +
        '<div class="pc-ret" style="color:#475569;">누적 ' + fmtRet(lastItem.curRetPct) + '</div>' +
      '</div>' +
      '<div class="proj-compare-card">' +
        '<div class="pc-lbl">목표 비중 완성</div>' +
        '<div class="pc-val">' + fmtManShort(lastItem.targetAsset) + '</div>' +
        '<div class="pc-ret" style="color:#1d4ed8;">누적 ' + fmtRet(lastItem.targetRetPct) + '</div>' +
      '</div>' +
      '<div class="proj-compare-card" style="background:#ecfdf5; border-color:#a7f3d0;">' +
        '<div class="pc-lbl" style="color:#047857;">목표+리밸런싱</div>' +
        '<div class="pc-val" style="color:#047857;">' + fmtManShort(lastItem.hybridAsset) + '</div>' +
        '<div class="pc-ret" style="color:#047857;">누적 ' + fmtRet(lastItem.hybridRetPct) + '</div>' +
      '</div>';
  }

  if (lastItem.hybridAsset <= 0 && lastItem.principal <= 0) {
    container.innerHTML = '<div class="empty-state" style="height:145px; display:flex; align-items:center; justify-content:center;">보유 종목을 추가하거나 월 적립금을 입력하면 향후 3궤적 예측선이 표시됩니다.</div>';
    return;
  }

  var isPc = isPcLayoutMode(); var W = getCrispChartWidth(container, 440, 440); projectionSvgWidth = W; var H = isPc ? 156 : 148, padL = 10, padR = 60, padT = 18, padB = 22, plotW = W - padL - padR, plotH = H - padT - padB;
  var allVals = [];
  ptsData.forEach(function(d) { allVals.push(d.curAsset, d.targetAsset, d.hybridAsset, d.principal); });
  var minV = Math.min.apply(null, allVals), maxV = Math.max.apply(null, allVals);
  if (minV === maxV) { minV = Math.max(0, minV * 0.95); maxV = maxV * 1.05 || 1000000; }
  else { var span = maxV - minV; minV = Math.max(0, minV - span * 0.08); maxV = maxV + span * 0.1; }

  function yOf(v) { return padT + ((maxV - v) / (maxV - minV)) * plotH; }
  function fmtMan(v) { return Math.round(v / 10000).toLocaleString('ko-KR') + '만'; }

  var gridSvg = [maxV, (maxV + minV) / 2, minV].map(function(gv) {
    var gy = yOf(gv).toFixed(1);
    return '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="2,3" /><text x="' + (W - padR + 5) + '" y="' + (Number(gy) + 3) + '" fill="#64748b" font-size="9.5">' + fmtMan(gv) + '</text>';
  }).join('');

  var coords = ptsData.map(function(d, idx) {
    var x = ptsData.length <= 1 ? padL + plotW / 2 : padL + (idx / (ptsData.length - 1)) * plotW;
    return { x: x, cy: yOf(d.curAsset), ty: yOf(d.targetAsset), hy: yOf(d.hybridAsset), py: yOf(d.principal), label: d.label, hybridAsset: d.hybridAsset };
  });

  var curPoly = coords.map(function(c) { return c.x.toFixed(1) + ',' + c.cy.toFixed(1); }).join(' ');
  var tgtPoly = coords.map(function(c) { return c.x.toFixed(1) + ',' + c.ty.toFixed(1); }).join(' ');
  var hybPoly = coords.map(function(c) { return c.x.toFixed(1) + ',' + c.hy.toFixed(1); }).join(' ');
  var prnPoly = coords.map(function(c) { return c.x.toFixed(1) + ',' + c.py.toFixed(1); }).join(' ');

  var areaSvg = '<polygon points="' + coords[0].x.toFixed(1) + ',' + (padT + plotH).toFixed(1) + ' ' + hybPoly + ' ' + coords[coords.length - 1].x.toFixed(1) + ',' + (padT + plotH).toFixed(1) + '" fill="#047857" opacity="0.09" />';
  var prnSvg = '<polyline fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="4,3" stroke-linecap="round" points="' + prnPoly + '" />';
  var curSvg = '<polyline fill="none" stroke="#64748b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="' + curPoly + '" />';
  var tgtSvg = '<polyline fill="none" stroke="#1d4ed8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="' + tgtPoly + '" />';
  var hybSvg = '<polyline fill="none" stroke="#047857" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="' + hybPoly + '" />';

  var dotsSvg = coords.map(function(c, idx) {
    var isEnd = idx === 0 || idx === coords.length - 1;
    return '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.hy.toFixed(1) + '" r="' + (isEnd ? 3.5 : 2.2) + '" fill="#047857" stroke="#ffffff" stroke-width="1.1" />';
  }).join('');

  var endCoord = coords[coords.length - 1];
  var calloutSvg = '<text x="' + Math.min(W - padR - 62, Math.max(padL, endCoord.x - 32)).toFixed(1) + '" y="' + Math.max(11, endCoord.hy - 7).toFixed(1) + '" fill="#047857" font-size="9.5" font-weight="bold">' + fmtMan(endCoord.hybridAsset) + '원</text>';

  var midIdx = Math.floor(coords.length / 2);
  var dateSvg =
    '<text x="' + padL + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + coords[0].label + '</text>' +
    '<text x="' + (padL + plotW / 2 - 10) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + coords[midIdx].label + '</text>' +
    '<text x="' + (W - padR - 22) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + endCoord.label + '</text>';

  container.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="plot-svg">' + gridSvg + areaSvg + prnSvg + curSvg + tgtSvg + hybSvg + dotsSvg + calloutSvg + dateSvg + '<line id="proj-xhair-v" x1="-10" y1="' + padT + '" x2="-10" y2="' + (padT + plotH) + '" stroke="#475569" stroke-width="1" stroke-dasharray="2,2" style="display:none;" /></svg>';
}

function updateAssetHistoryCrosshair(clientX) {
  var hist = assetHistoryBarsCache;
  if (!hist || !hist.length) return;
  var container = document.getElementById('assetHistoryChart'), hud = document.getElementById('assetHistoryHud');
  if (!container || !hud) return;
  var rect = container.getBoundingClientRect();
  if (!rect.width) return;
  var W = assetHistorySvgWidth || 460, padL = 10, padR = 64, plotW = W - padL - padR;
  var svgX = (Math.max(0, Math.min(rect.width, clientX - rect.left)) / rect.width) * W;
  var ratio = hist.length === 1 ? 0.5 : Math.max(0, Math.min(1, (svgX - padL) / plotW));
  var idx = hist.length === 1 ? 0 : Math.min(hist.length - 1, Math.max(0, Math.round(ratio * (hist.length - 1))));
  var item = hist[idx];
  if (!item) return;
  var cx = hist.length === 1 ? (padL + plotW / 2).toFixed(1) : (padL + (idx / (hist.length - 1)) * plotW).toFixed(1);
  var vLine = document.getElementById('asset-xhair-v');
  if (vLine) { vLine.setAttribute('x1', cx); vLine.setAttribute('x2', cx); vLine.style.display = 'block'; }

  if (activeHistoryMode === 'BUCKETS_PNL') {
    var bPnl = item.bucketPnl || {};
    var summaryParts = (state.buckets || []).map(function(b) {
      var v = Number(bPnl[b.key]) || 0;
      var sgn = v > 0 ? '+' : '';
      return b.key.split(' ')[0] + ' <b>' + sgn + Math.round(v / 10000).toLocaleString('ko-KR') + '만</b>';
    });
    hud.innerHTML = '<span><b>' + item.date.slice(5).replace('-', '/') + '</b> · ' + summaryParts.slice(0, 2).join(' · ') + '</span><span>' + summaryParts.slice(2).join(' · ') + '</span>';
    return;
  }

  var pVal = typeof item.principal === 'number' ? item.principal : 0;
  var pnl = item.total - pVal;
  var retPct = pVal > 0 ? (pnl / pVal) * 100 : 0;
  var sgn = pnl > 0 ? '+' : '';
  hud.innerHTML =
    '<span><b>' + item.date.slice(5).replace('-', '/') + '</b> · 평가 <b>' + formatKRW(item.total) + '</b> · 원금 <b>' + formatKRW(pVal) + '</b></span>' +
    '<span style="color:' + (pnl >= 0 ? '#b91c1c' : '#1d4ed8') + '; font-weight:700;">' + sgn + formatKRW(pnl) + ' (' + sgn + retPct.toFixed(1) + '%)</span>';
}

function clearAssetHistoryCrosshair() {
  var vLine = document.getElementById('asset-xhair-v');
  if (vLine) vLine.style.display = 'none';
  var hud = document.getElementById('assetHistoryHud'), hist = assetHistoryBarsCache || [];
  var rangeTxt = hist.length ? (hist[0].date.slice(5).replace('-', '/') + ' ~ ' + hist[hist.length - 1].date.slice(5).replace('-', '/')) : '일별 마감 기록';
  if (hud) hud.innerHTML = '<span>차트를 터치하거나 드래그하면 일자별 수치를 볼 수 있습니다</span><span id="assetHistoryRange">' + rangeTxt + '</span>';
}

function renderAssetHistoryChart(currentPrincipalKRW) {
  var container = document.getElementById('assetHistoryChart'), deltaEl = document.getElementById('assetHistoryDelta'), rangeEl = document.getElementById('assetHistoryRange'), countEl = document.getElementById('assetHistoryCount'), legendEl = document.getElementById('assetHistoryLegend');
  if (!container) return;

  var curRes = getBucketTotals(false);
  var liveTotal = Math.max(0, Math.round(Number(curRes.grandTotal) || 0));
  var livePrincipal = Math.max(0, Math.round(Number(curRes.totalPrincipalKRW) || Number(currentPrincipalKRW) || 0));

  var rawHist = Array.isArray(state.dailyHistory) ? state.dailyHistory.slice(-60) : [];
  if (!rawHist.length && (liveTotal > 0 || livePrincipal > 0)) {
    var todayStr = typeof getTodayKey === 'function' ? getTodayKey() : new Date().toISOString().slice(0, 10);
    rawHist = [{ date: todayStr, total: liveTotal, principal: livePrincipal, bucketPnl: curRes.pnlTotals || {} }];
  }

  var hist = rawHist.map(function(d, idx, arr) {
    var isLast = idx === arr.length - 1;
    var bPnl = (d.bucketPnl && typeof d.bucketPnl === 'object') ? Object.assign({}, d.bucketPnl) : {};
    if (isLast) {
      bPnl = Object.assign({}, bPnl, curRes.pnlTotals || {});
    }
    return {
      date: d.date,
      total: isLast ? liveTotal : Math.max(0, Math.round(Number(d.total) || 0)),
      principal: isLast ? livePrincipal : ((typeof d.principal === 'number' && !isNaN(d.principal) && d.principal > 0) ? Math.round(d.principal) : livePrincipal),
      bucketPnl: bPnl
    };
  });

  assetHistoryBarsCache = hist;
  if (countEl) countEl.textContent = hist.length + '일';
  if (!hist.length) {
    container.innerHTML = '<div class="empty-state" style="height:145px; display:flex; align-items:center; justify-content:center;">보유 수량을 입력하면 일별 추이가 표시됩니다.</div>';
    return;
  }

  var first = hist[0], last = hist[hist.length - 1], prev = hist.length >= 2 ? hist[hist.length - 2] : first;
  var isPc = isPcLayoutMode(); var W = getCrispChartWidth(container, 440, 440); assetHistorySvgWidth = W; var H = isPc ? 156 : 148, padL = 10, padR = 60, padT = 18, padB = 22, plotW = W - padL - padR, plotH = H - padT - padB;

  if (activeHistoryMode === 'BUCKETS_PNL') {
    if (legendEl) {
      legendEl.innerHTML = (state.buckets || []).map(function(b) {
        return '<span style="margin-right:8px;"><span class="legend-line-swatch" style="border-top:2px solid ' + (b.color || '#1d4ed8') + ';"></span>' + b.key + '</span>';
      }).join('');
    }
    var lastPnlMap = last.bucketPnl || {};
    var sumLastPnl = (state.buckets || []).reduce(function(s, b) { return s + (Number(lastPnlMap[b.key]) || 0); }, 0);
    if (deltaEl) {
      var pSgn = sumLastPnl > 0 ? '+' : '';
      deltaEl.style.color = sumLastPnl >= 0 ? '#b91c1c' : '#1d4ed8';
      deltaEl.textContent = '버킷 합계 수익 ' + pSgn + formatKRW(sumLastPnl);
    }
    if (rangeEl) rangeEl.textContent = first.date.slice(5).replace('-', '/') + ' ~ ' + last.date.slice(5).replace('-', '/');

    var pnlVals = [];
    hist.forEach(function(d) {
      (state.buckets || []).forEach(function(b) {
        pnlVals.push(Number((d.bucketPnl && d.bucketPnl[b.key]) || 0));
      });
    });
    var minP = Math.min.apply(null, pnlVals.concat([0]));
    var maxP = Math.max.apply(null, pnlVals.concat([0]));
    if (minP === maxP) { minP = -100000; maxP = 100000; }
    else { var pSpan = maxP - minP; minP -= pSpan * 0.12; maxP += pSpan * 0.12; }

    function yPnl(v) { return padT + ((maxP - v) / (maxP - minP)) * plotH; }
    function fmtManPnl(v) {
      var sgn = v > 0 ? '+' : '';
      return sgn + Math.round(v / 10000).toLocaleString('ko-KR') + '만';
    }

    var zeroLineSvg = (minP < 0 && maxP > 0)
      ? '<line x1="' + padL + '" y1="' + yPnl(0).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yPnl(0).toFixed(1) + '" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3,2" />'
      : '';

    var pGridSvg = [maxP, (maxP + minP) / 2, minP].map(function(gv) {
      var gy = yPnl(gv).toFixed(1);
      return '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="2,3" /><text x="' + (W - padR + 5) + '" y="' + (Number(gy) + 3) + '" fill="#64748b" font-size="9.5">' + fmtManPnl(gv) + '</text>';
    }).join('');

    var bucketLinesSvg = (state.buckets || []).map(function(b, bIdx) {
      var bColor = b.color || (typeof BUCKET_PALETTE !== 'undefined' ? BUCKET_PALETTE[bIdx % BUCKET_PALETTE.length] : '#1d4ed8');
      var bPts = hist.map(function(d, idx) {
        var x = hist.length === 1 ? padL + plotW / 2 : padL + (idx / (hist.length - 1)) * plotW;
        var val = Number((d.bucketPnl && d.bucketPnl[b.key]) || 0);
        return { x: x, y: yPnl(val), val: val };
      });
      if (bPts.length >= 2) {
        var poly = bPts.map(function(p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
        var endP = bPts[bPts.length - 1];
        return '<polyline fill="none" stroke="' + bColor + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="' + poly + '" /><circle cx="' + endP.x.toFixed(1) + '" cy="' + endP.y.toFixed(1) + '" r="3" fill="' + bColor + '" />';
      }
      var onlyP = bPts[0];
      return '<circle cx="' + onlyP.x.toFixed(1) + '" cy="' + onlyP.y.toFixed(1) + '" r="3.5" fill="' + bColor + '" />';
    }).join('');

    var pDateSvg = hist.length === 1
      ? '<text x="' + (padL + plotW / 2 - 14) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + last.date.slice(5).replace('-', '/') + '</text>'
      : '<text x="' + padL + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + first.date.slice(5).replace('-', '/') + '</text><text x="' + (padL + plotW / 2 - 12) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + hist[Math.floor(hist.length / 2)].date.slice(5).replace('-', '/') + '</text><text x="' + (W - padR - 26) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + last.date.slice(5).replace('-', '/') + '</text>';

    container.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="plot-svg">' + pGridSvg + zeroLineSvg + bucketLinesSvg + pDateSvg + '<line id="asset-xhair-v" x1="-10" y1="' + padT + '" x2="-10" y2="' + (padT + plotH) + '" stroke="#475569" stroke-width="1" stroke-dasharray="2,2" style="display:none;" /></svg>';
    return;
  }

  if (legendEl) {
    legendEl.innerHTML = '<span class="legend-line-swatch" style="border-top:2px solid #047857;"></span>평가액 · <span class="legend-line-swatch" style="border-top:2px dashed #d97706;"></span>원금 기준선';
  }

  var diff = last.total - prev.total, pct = prev.total > 0 ? (diff / prev.total) * 100 : 0;
  if (deltaEl) {
    if (hist.length === 1) { deltaEl.style.color = '#1d4ed8'; deltaEl.textContent = '시작 ' + formatKRW(last.total); }
    else { deltaEl.style.color = diff >= 0 ? '#b91c1c' : '#1d4ed8'; deltaEl.textContent = (diff >= 0 ? '+' : '-') + formatKRW(Math.abs(diff)) + ' (' + (diff >= 0 ? '+' : '') + pct.toFixed(2) + '%)'; }
  }
  if (rangeEl) rangeEl.textContent = first.date.slice(5).replace('-', '/') + ' ~ ' + last.date.slice(5).replace('-', '/');

  var allVals = [];
  hist.forEach(function(d) {
    allVals.push(d.total);
    if (d.principal > 0) allVals.push(d.principal);
  });
  var minV = Math.min.apply(null, allVals), maxV = Math.max.apply(null, allVals);
  if (minV === maxV) { minV = Math.max(0, minV * 0.98); maxV = maxV * 1.02; } else { var span = maxV - minV; minV = Math.max(0, minV - span * 0.12); maxV = maxV + span * 0.12; }
  function yOf(v) { return padT + ((maxV - v) / (maxV - minV)) * plotH; }
  function fmtMan(v) { return Math.round(v / 10000).toLocaleString('ko-KR') + '만'; }

  var gridSvg = [maxV, (maxV + minV) / 2, minV].map(function(gv) {
    var gy = yOf(gv).toFixed(1);
    return '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="2,3" /><text x="' + (W - padR + 5) + '" y="' + (Number(gy) + 3) + '" fill="#64748b" font-size="9.5">' + fmtMan(gv) + '</text>';
  }).join('');

  var pts = hist.map(function(d, idx) {
    var x = hist.length === 1 ? padL + plotW / 2 : padL + (idx / (hist.length - 1)) * plotW;
    return { x: x, y: yOf(d.total), py: yOf(d.principal), date: d.date.slice(5).replace('-', '/'), total: d.total, principal: d.principal };
  });

  var lineColor = diff >= 0 ? '#047857' : '#1d4ed8', areaSvg = '', lineSvg = '', principalLineSvg = '';
  if (pts.length >= 2) {
    var polyStr = pts.map(function(p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    areaSvg = '<polygon points="' + pts[0].x.toFixed(1) + ',' + (padT + plotH).toFixed(1) + ' ' + polyStr + ' ' + pts[pts.length - 1].x.toFixed(1) + ',' + (padT + plotH).toFixed(1) + '" fill="' + lineColor + '" opacity="0.12" />';
    lineSvg = '<polyline fill="none" stroke="' + lineColor + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="' + polyStr + '" />';
    if (pts.some(function(p) { return p.principal > 0; })) {
      var pPolyStr = pts.map(function(p) { return p.x.toFixed(1) + ',' + p.py.toFixed(1); }).join(' ');
      principalLineSvg = '<polyline fill="none" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4,3" stroke-linecap="round" points="' + pPolyStr + '" />';
    }
  } else if (pts.length === 1 && pts[0].principal > 0) {
    var singlePy = pts[0].py.toFixed(1);
    principalLineSvg = '<line x1="' + padL + '" y1="' + singlePy + '" x2="' + (W - padR) + '" y2="' + singlePy + '" stroke="#d97706" stroke-width="1.5" stroke-dasharray="4,3" />';
  }

  var dotsSvg = pts.map(function(p, idx) { var r = idx === pts.length - 1 ? 3.8 : (pts.length <= 20 ? 2.4 : 0); return r ? '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r + '" fill="' + lineColor + '" stroke="#ffffff" stroke-width="1.2" />' : ''; }).join('');
  var lastPt = pts[pts.length - 1];
  var calloutSvg = '<text x="' + Math.min(W - padR - 58, Math.max(padL, lastPt.x - 28)).toFixed(1) + '" y="' + Math.max(11, lastPt.y - 7).toFixed(1) + '" fill="#0f172a" font-size="9.5" font-weight="bold">' + fmtMan(lastPt.total) + '원</text>';
  var dateSvg = pts.length === 1
    ? '<text x="' + (padL + plotW / 2 - 14) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + lastPt.date + '</text>'
    : '<text x="' + padL + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + pts[0].date + '</text><text x="' + (padL + plotW / 2 - 12) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + pts[Math.floor(pts.length / 2)].date + '</text><text x="' + (W - padR - 26) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9.5">' + lastPt.date + '</text>';
  container.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="plot-svg">' + gridSvg + areaSvg + principalLineSvg + lineSvg + dotsSvg + calloutSvg + dateSvg + '<line id="asset-xhair-v" x1="-10" y1="' + padT + '" x2="-10" y2="' + (padT + plotH) + '" stroke="#475569" stroke-width="1" stroke-dasharray="2,2" style="display:none;" /></svg>';
}

function getSparkSlice(bars) {
  if (!bars || !bars.length) return [];
  return bars.slice(-(activeSparkSpan === '1W' ? 5 : (activeSparkSpan === '1M' ? 22 : 45)));
}

function buildSparklineSVG(bars) {
  var slice = getSparkSlice(bars);
  if (!slice || slice.length < 2) return '<svg class="cs-spark" viewBox="0 0 68 26"></svg>';
  var vals = slice.map(function(b) { return b.c; }), minV = Math.min.apply(null, vals), maxV = Math.max.apply(null, vals);
  if (minV === maxV) { minV *= 0.99; maxV *= 1.01; }
  var span = maxV - minV, isTrendUp = slice[slice.length - 1].c >= slice[0].c;
  var pts = slice.map(function(b, idx) {
    return (2 + (idx / (slice.length - 1)) * 64).toFixed(1) + ',' + (3 + ((maxV - b.c) / span) * 20).toFixed(1);
  }).join(' ');
  return '<svg class="cs-spark" viewBox="0 0 68 26"><polyline fill="none" stroke="' + (isTrendUp ? '#dc2626' : '#2563eb') + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="' + pts + '" /></svg>';
}

function buildCandlestickSVG(bars, chartKey, customW, avgBuyPrice) {
  if (!bars || bars.length < 2) return '<div class="empty-state" style="height:155px; display:flex; align-items:center; justify-content:center;">차트 데이터를 불러오는 중입니다.</div>';
  var isPc = isPcLayoutMode();
  var W = customW || (isPc ? 680 : 460), H = isPc ? 210 : 164, padL = 8, padR = isPc ? 58 : 52, padT = 12, padB = 20, plotW = W - padL - padR, plotH = H - padT - padB;
  var hasAvg = typeof avgBuyPrice === 'number' && isFinite(avgBuyPrice) && avgBuyPrice > 0;
  var minP = Infinity, maxP = -Infinity;
  bars.forEach(function(b) { if (b.l < minP) minP = b.l; if (b.h > maxP) maxP = b.h; });
  if (hasAvg) {
    if (avgBuyPrice < minP) minP = avgBuyPrice;
    if (avgBuyPrice > maxP) maxP = avgBuyPrice;
  }
  if (minP === maxP) { minP *= 0.99; maxP *= 1.01; }
  var span = maxP - minP; minP -= span * 0.05; maxP += span * 0.05;
  function yOf(val) { return padT + ((maxP - val) / (maxP - minP)) * plotH; }
  var step = plotW / bars.length, candleW = Math.max(2.8, Math.min(isPc ? 10.5 : 7.5, step * 0.62)), maPts = [];
  for (var i = 19; i < bars.length; i++) {
    var sum = 0; for (var j = i - 19; j <= i; j++) sum += bars[j].c;
    maPts.push((padL + i * step + step / 2).toFixed(1) + ',' + yOf(sum / 20).toFixed(1));
  }
  var gridSvg = [maxP, (maxP + minP) / 2, minP].map(function(gv) {
    var gy = yOf(gv).toFixed(1);
    return '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="#e2e8f0" stroke-width="0.9" stroke-dasharray="2,3" /><text x="' + (W - padR + 4) + '" y="' + (Number(gy) + 3) + '" fill="#64748b" font-size="9">' + (gv >= 1000 ? Math.round(gv).toLocaleString() : gv.toFixed(2)) + '</text>';
  }).join('');
  var candlesSvg = bars.map(function(b, idx) {
    var cx = padL + idx * step + step / 2, color = b.c >= b.o ? '#dc2626' : '#2563eb';
    var yTop = yOf(Math.max(b.o, b.c)).toFixed(1), yBot = yOf(Math.min(b.o, b.c)).toFixed(1);
    return '<line x1="' + cx.toFixed(1) + '" y1="' + yOf(b.h).toFixed(1) + '" x2="' + cx.toFixed(1) + '" y2="' + yOf(b.l).toFixed(1) + '" stroke="' + color + '" stroke-width="1.1" /><rect x="' + (cx - candleW / 2).toFixed(1) + '" y="' + yTop + '" width="' + candleW.toFixed(1) + '" height="' + Math.max(1.5, Number(yBot) - Number(yTop)).toFixed(1) + '" fill="' + color + '" rx="0.8" />';
  }).join('');
  var maSvg = maPts.length > 1 ? '<polyline fill="none" stroke="#d97706" stroke-width="1.4" points="' + maPts.join(' ') + '" />' : '';
  var avgLineSvg = '';
  if (hasAvg) {
    var ay = yOf(avgBuyPrice).toFixed(1);
    var avgFmt = avgBuyPrice >= 1000 ? Math.round(avgBuyPrice).toLocaleString() : avgBuyPrice.toFixed(2);
    var labelY = Math.max(padT + 9, Math.min(padT + plotH - 3, Number(ay) - 3)).toFixed(1);
    var avgLabelTxt = '평단 ' + avgFmt;
    var avgBoxW = Math.max(54, Math.round(avgLabelTxt.length * 5.6 + 14));
    avgLineSvg =
      '<line x1="' + padL + '" y1="' + ay + '" x2="' + (W - padR) + '" y2="' + ay + '" stroke="#059669" stroke-width="1.3" stroke-dasharray="4,3" />' +
      '<rect x="' + (padL + 2) + '" y="' + (Number(labelY) - 8).toFixed(1) + '" width="' + avgBoxW + '" height="11" rx="2.5" fill="#ecfdf5" opacity="0.92" />' +
      '<text x="' + (padL + 5) + '" y="' + labelY + '" fill="#047857" font-size="8.5" font-weight="bold">' + avgLabelTxt + '</text>';
  }
  var dateSvg = '<text x="' + padL + '" y="' + (H - 4) + '" fill="#64748b" font-size="9">' + bars[0].date + '</text><text x="' + (padL + plotW / 2 - 12) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9">' + bars[Math.floor(bars.length / 2)].date + '</text><text x="' + (W - padR - 24) + '" y="' + (H - 4) + '" fill="#64748b" font-size="9">' + bars[bars.length - 1].date + '</text>';
  var crossSvg = '<line id="xhair-v-' + chartKey + '" x1="-10" y1="' + padT + '" x2="-10" y2="' + (padT + plotH) + '" stroke="#475569" stroke-width="1" stroke-dasharray="2,2" style="display:none;" /><line id="xhair-h-' + chartKey + '" x1="' + padL + '" y1="-10" x2="' + (W - padR) + '" y2="-10" stroke="#475569" stroke-width="1" stroke-dasharray="2,2" style="display:none;" />';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="plot-svg">' + gridSvg + candlesSvg + maSvg + avgLineSvg + dateSvg + crossSvg + '</svg>';
}

function buildRsiSVG(bars, chartKey, customW) {
  var pts = [];
  if (bars && bars.length) bars.forEach(function(b, idx) { if (typeof b.rsi === 'number' && !isNaN(b.rsi)) pts.push({ idx: idx, val: b.rsi }); });
  if (pts.length < 2) return '<div class="empty-state" style="height:76px; display:flex; align-items:center; justify-content:center; margin-top:4px;">RSI(14) 차트 데이터를 불러오는 중입니다.</div>';
  var isPc = isPcLayoutMode();
  var W = customW || (isPc ? 680 : 460), H = isPc ? 84 : 76, padL = 8, padR = isPc ? 58 : 52, padT = 8, padB = 8, plotW = W - padL - padR, plotH = H - padT - padB, step = plotW / bars.length;
  function yRsi(v) { return padT + ((100 - Math.max(0, Math.min(100, v))) / 100) * plotH; }
  var y70 = yRsi(70).toFixed(1), y30 = yRsi(30).toFixed(1);
  var guideSvg = '<line x1="' + padL + '" y1="' + y70 + '" x2="' + (W - padR) + '" y2="' + y70 + '" stroke="#dc2626" stroke-width="0.8" stroke-dasharray="2,3" opacity="0.65" /><text x="' + (W - padR + 4) + '" y="' + (Number(y70) + 3) + '" fill="#dc2626" font-size="8.5">70</text><line x1="' + padL + '" y1="' + y30 + '" x2="' + (W - padR) + '" y2="' + y30 + '" stroke="#047857" stroke-width="0.8" stroke-dasharray="2,3" opacity="0.7" /><text x="' + (W - padR + 4) + '" y="' + (Number(y30) + 3) + '" fill="#047857" font-size="8.5">30</text>';
  var polyPts = pts.map(function(p) { return (padL + p.idx * step + step / 2).toFixed(1) + ',' + yRsi(p.val).toFixed(1); }).join(' ');
  var lastPt = pts[pts.length - 1];
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="rsi-svg">' + guideSvg + '<polyline fill="none" stroke="#1d4ed8" stroke-width="1.5" points="' + polyPts + '" /><circle cx="' + (padL + lastPt.idx * step + step / 2).toFixed(1) + '" cy="' + yRsi(lastPt.val).toFixed(1) + '" r="2.8" fill="' + (lastPt.val <= 30 ? '#047857' : (lastPt.val >= 70 ? '#dc2626' : '#1d4ed8')) + '" /><line id="xhair-r-' + chartKey + '" x1="-10" y1="' + padT + '" x2="-10" y2="' + (padT + plotH) + '" stroke="#475569" stroke-width="1" stroke-dasharray="2,2" style="display:none;" /></svg>';
}

function formatChartNum(val, unit) {
  if (val == null || isNaN(val)) return '-';
  if (unit === '$') return '$' + Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (unit === '원') return Math.round(Number(val)).toLocaleString('ko-KR') + '원';
  return Number(val).toLocaleString('ko-KR', { maximumFractionDigits: 2 });
}

function updateChartCrosshair(chartKey, clientX) {
  var meta = chartMetaByKey[chartKey];
  if (!meta || !meta.bars || meta.bars.length < 2) return;
  var stage = document.getElementById('stage-' + chartKey), hud = document.getElementById('hud-' + chartKey);
  if (!stage || !hud) return;
  var rect = stage.getBoundingClientRect();
  if (!rect.width) return;
  var W = meta.w || (isPcLayoutMode() ? 680 : 460);
  var H = meta.h || (isPcLayoutMode() ? 210 : 164);
  var svgX = (Math.max(0, Math.min(rect.width, clientX - rect.left)) / rect.width) * W;
  var padL = 8, padR = isPcLayoutMode() ? 58 : 52, padT = 12, padB = 20, plotW = W - padL - padR, plotH = H - padT - padB;
  var idx = Math.min(meta.bars.length - 1, Math.max(0, Math.floor(Math.max(0, Math.min(1, (svgX - padL) / plotW)) * meta.bars.length)));
  var b = meta.bars[idx];
  if (!b) return;
  var step = plotW / meta.bars.length, cx = (padL + idx * step + step / 2).toFixed(1);
  var minP = Infinity, maxP = -Infinity;
  meta.bars.forEach(function(item) { if (item.l < minP) minP = item.l; if (item.h > maxP) maxP = item.h; });
  if (typeof meta.avgBuyPrice === 'number' && isFinite(meta.avgBuyPrice) && meta.avgBuyPrice > 0) {
    if (meta.avgBuyPrice < minP) minP = meta.avgBuyPrice;
    if (meta.avgBuyPrice > maxP) maxP = meta.avgBuyPrice;
  }
  if (minP === maxP) { minP *= 0.99; maxP *= 1.01; }
  var span = maxP - minP; minP -= span * 0.05; maxP += span * 0.05;
  var cy = (padT + ((maxP - b.c) / (maxP - minP)) * plotH).toFixed(1);
  var vLine = document.getElementById('xhair-v-' + chartKey), hLine = document.getElementById('xhair-h-' + chartKey), rLine = document.getElementById('xhair-r-' + chartKey);
  if (vLine) { vLine.setAttribute('x1', cx); vLine.setAttribute('x2', cx); vLine.style.display = 'block'; }
  if (hLine) { hLine.setAttribute('y1', cy); hLine.setAttribute('y2', cy); hLine.style.display = 'block'; }
  if (rLine) { rLine.setAttribute('x1', cx); rLine.setAttribute('x2', cx); rLine.style.display = 'block'; }
  hud.innerHTML = '<span><b>' + b.date + '</b> · 종가 <b>' + formatChartNum(b.c, meta.unit) + '</b>' + (typeof b.rsi === 'number' && !isNaN(b.rsi) ? ' · RSI ' + b.rsi.toFixed(1) : '') + '</span><span>시 ' + formatChartNum(b.o, meta.unit) + ' · 고 ' + formatChartNum(b.h, meta.unit) + ' · 저 ' + formatChartNum(b.l, meta.unit) + '</span>';
}

function clearChartCrosshair(chartKey) {
  ['xhair-v-', 'xhair-h-', 'xhair-r-'].forEach(function(prefix) {
    var el = document.getElementById(prefix + chartKey);
    if (el) el.style.display = 'none';
  });
  var hud = document.getElementById('hud-' + chartKey);
  if (hud) hud.innerHTML = '<span>차트를 터치하거나 드래그하면 일자별 시세·RSI가 표시됩니다</span><span>20일선 · RSI(14)</span>';
}

function renderSparkSpanControlHTML() {
  return '<div class="span-chip-group" id="sparkSpanGroup">' + ['1W', '1M', '2M'].map(function(k) {
    return '<button type="button" class="span-chip' + (activeSparkSpan === k ? ' active' : '') + '" data-sparkspan="' + k + '">' + k + '</button>';
  }).join('') + '</div>';
}

function getLatestQuoteForChartSpec(sp, lastBar) {
  if (typeof sp.liveOverride === 'number' && sp.liveOverride > 0) return sp.liveOverride;
  var sym = String(sp.customCode || sp.key || '').replace(/^CUSTOM_/i, '').toUpperCase().trim();
  var isCryptoSym = /-USD$/i.test(sym) || sym === 'BTC' || sym === 'ETH';
  var isKrChartSym = typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(sym) : /^\d[0-9A-Z]{5}$/.test(sym);
  if (sym && !isCryptoSym && !isPhysicalGoldSymbol(sym) && !isKrChartSym) {
    var extP = state.extPrices && state.extPrices[sym];
    if (typeof extP === 'number' && extP > 0) return extP;
  }
  var regP = sym && state.regularPrices && state.regularPrices[sym];
  if (typeof regP === 'number' && regP > 0) return regP;
  return lastBar ? lastBar.c : null;
}

function getWeightedAvgBuyPriceForSymbol(sym) {
  var u = String(sym || '').toUpperCase().trim();
  if (!u || u === 'GOLD_INTL' || !state || !Array.isArray(state.holdings)) return 0;
  var matched = state.holdings.filter(function(h) {
    if (!h || (Number(h.qty) || 0) <= 0) return false;
    var hs = String(h.symbol || h.id || '').toUpperCase().trim();
    if (typeof isCashSymbol === 'function' && isCashSymbol(hs)) return false;
    return hs === u || (isPhysicalGoldSymbol(u) && isPhysicalGoldSymbol(hs));
  });
  if (!matched.length) return 0;
  var totQ = 0, totCost = 0;
  matched.forEach(function(h) {
    var q = Number(h.qty) || 0;
    var c = Number(h.avgBuyPrice) > 0 ? Number(h.avgBuyPrice) : (Number(h.price) || 0);
    if (q > 0 && c > 0) {
      totQ += q;
      totCost += q * c;
    }
  });
  return totQ > 0 ? Number((totCost / totQ).toFixed(4)) : 0;
}

function renderChartCardHTML(sp, cData) {
  var bars = cData[sp.key] || (sp.fallbackKey ? cData[sp.fallbackKey] : null) || [];
  var chartW = isPcLayoutMode() ? 680 : 460;
  var chartH = isPcLayoutMode() ? 210 : 164;
  var symForAvg = String(sp.customCode || sp.key || '').replace(/^CUSTOM_/i, '').toUpperCase().trim();
  var avgBuyVal = sp.disableAvgLine ? 0 : getWeightedAvgBuyPriceForSymbol(symForAvg);
  chartMetaByKey[sp.key] = { bars: bars, unit: sp.unit, w: chartW, h: chartH, avgBuyPrice: avgBuyVal };
  var lastBar = bars.length ? bars[bars.length - 1] : null, prevBar = bars.length >= 2 ? bars[bars.length - 2] : lastBar;
  var curVal = getLatestQuoteForChartSpec(sp, lastBar), prevVal = prevBar ? prevBar.c : curVal;
  var diff = (curVal && prevVal) ? curVal - prevVal : 0, pct = (prevVal && prevVal > 0) ? (diff / prevVal) * 100 : 0;
  var lastRsi = null;
  for (var i = bars.length - 1; i >= 0; i--) {
    if (typeof bars[i].rsi === 'number' && !isNaN(bars[i].rsi)) { lastRsi = bars[i].rsi; break; }
  }
  var rsiPill = lastRsi !== null ? '<span class="rsi-pill' + (lastRsi <= 30 ? ' is-low' : (lastRsi >= 70 ? ' is-high' : '')) + '">RSI ' + Math.round(lastRsi) + '</span>' : '';
  var chgHtml = curVal ? '<span class="cs-chg ' + (diff >= 0 ? 'chg-up' : 'chg-dn') + '">' + (diff >= 0 ? '▲' : '▼') + Math.abs(pct).toFixed(2) + '%</span>' : '';
  var avgLegendBadge = avgBuyVal > 0 ? (' · <b style="color:#047857;">평단 ' + formatChartNum(avgBuyVal, sp.unit) + '</b>') : '';
  return '<div class="chart-item' + (expandedChartKeys[sp.key] ? ' is-open' : '') + '"><div class="chart-summary" data-togglechart="' + sp.key + '"><div class="cs-left"><div class="cs-name">' + sp.title + '</div><div class="cs-sub">' + rsiPill + chgHtml + '</div></div>' + buildSparklineSVG(bars) + '<div class="cs-right"><div class="cs-price">' + (curVal ? formatChartNum(curVal, sp.unit) : '로딩중') + '</div><span class="cs-chev">▼</span></div></div><div class="chart-detail"><div class="crosshair-hud" id="hud-' + sp.key + '"><span>차트를 터치하거나 드래그하면 일자별 시세·RSI가 표시됩니다</span><span>20일선 · RSI(14)</span></div><div class="chart-stage" id="stage-' + sp.key + '" data-stagekey="' + sp.key + '">' + buildCandlestickSVG(bars, sp.key, chartW, avgBuyVal) + buildRsiSVG(bars, sp.key, chartW) + '</div><div class="chart-legend"><span>일봉 캔들 · 20일선' + avgLegendBadge + ' · RSI(14)</span>' + (sp.removable ? '<button type="button" class="btn-del-sm" data-delchart="' + sp.customCode + '">차트 삭제</button>' : '<span>과매도 ≤30 · 과열 ≥70</span>') + '</div></div></div>';
}

function renderCharts() {
  var container = document.getElementById('chartsContainer');
  if (!container) return;
  var cData = state.charts || {}; chartMetaByKey = {};
  var quickBar = document.getElementById('holdingsChartQuickBar');
  if (quickBar) {
    var seen = {}, held = [];
    (state.holdings || []).forEach(function(h) {
      var sym = String(h.symbol || h.id || '').trim().toUpperCase();
      if (sym && !isPhysicalGoldSymbol(sym) && !(typeof isCashSymbol === 'function' && isCashSymbol(sym)) && !seen[sym]) {
        seen[sym] = true;
        held.push({ sym: sym, name: h.name || sym });
      }
    });
    quickBar.innerHTML = held.map(function(it) {
      var safeSym = typeof escapeHtml === 'function' ? escapeHtml(it.sym) : it.sym;
      var safeNm = typeof escapeHtml === 'function' ? escapeHtml(it.name) : it.name;
      return '<button type="button" class="quick-pick-btn" data-quickchart="' + safeSym + '">+ 보유: ' + safeNm + '</button>';
    }).join('');
  }
  var baseSpecs = [
    { key: 'SP500', group: 'INDEX', title: 'S&P 500 지수 (^GSPC)', unit: '' },
    { key: 'NASDAQ', group: 'INDEX', title: '나스닥 종합 (IXIC)', unit: '' },
    { key: 'NQ', group: 'INDEX', title: '나스닥 100 선물 (NQ=F)', unit: '' },
    { key: 'ES', group: 'INDEX', title: 'S&P 500 선물 (ES=F)', unit: '' },
    { key: 'YM', group: 'INDEX', title: '다우 선물 (YM=F)', unit: '' },
    { key: 'RTY', group: 'INDEX', title: '러셀 2000 선물 (RTY=F)', unit: '' },
    { key: 'SOX', group: 'INDEX', title: '필라델피아 반도체지수 (^SOX)', unit: '' },
    { key: 'KOSPI', group: 'INDEX', title: '코스피 지수 (KOSPI)', unit: '' },
    { key: 'KOSDAQ', group: 'INDEX', title: '코스닥 지수 (KOSDAQ)', unit: '' },
    { key: 'KOSPI_NIGHT', group: 'INDEX', title: '코스피 야간선물 대리 · MSCI 한국 (EWY)', unit: '$' },
    { key: 'BTC', group: 'MACRO', title: '비트코인 (BTC-USD)', unit: '$' },
    { key: 'ETH', group: 'MACRO', title: '이더리움 (ETH-USD)', unit: '$' },
    { key: 'GOLD_INTL', fallbackKey: 'GLD', group: 'MACRO', title: '국제 금 선물 (GC=F)', unit: '$', disableAvgLine: true },
    { key: 'FX', group: 'MACRO', title: '원/달러 환율 (USD/KRW)', unit: '원', liveOverride: state.fxRate }
  ];
  var customSpecs = (state.customChartSymbols || []).map(function(sym) {
    var isGold1g = isPhysicalGoldSymbol(sym), isKr = isGold1g || (typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(sym) : /^\d[0-9A-Z]{5}$/.test(sym));
    var mH = (state.holdings || []).find(function(h) { return String(h.symbol || h.id || '').toUpperCase() === sym; });
    var baseTitle = (mH && mH.name !== sym) ? mH.name : (state.customChartNames && state.customChartNames[sym] || '');
    return { key: 'CUSTOM_' + sym, fallbackKey: isGold1g ? 'GOLD' : sym, group: 'CUSTOM', title: baseTitle ? baseTitle + ' (' + sym + ')' : sym, unit: isKr ? '원' : '$', liveOverride: isGold1g ? getLiveGoldKrw1g() : null, removable: true, customCode: sym };
  });

  if (activeChartGroup === 'CUSTOM') {
    container.innerHTML = customSpecs.length
      ? '<div class="chart-section-label"><span>추가 · 보유종목 (' + customSpecs.length + ')</span>' + renderSparkSpanControlHTML() + '</div>' + customSpecs.map(function(sp) { return renderChartCardHTML(sp, cData); }).join('')
      : '<div class="empty-state">등록된 추가·보유종목 차트가 없습니다.</div>';
    return;
  }
  var filtered = baseSpecs.filter(function(sp) { return activeChartGroup === 'ALL' || sp.group === activeChartGroup; });
  var html = [];
  if (activeChartGroup === 'ALL' && customSpecs.length) {
    html.push(
      '<div class="chart-section-label"><span>추가 · 보유종목 (' + customSpecs.length + ')</span>' + renderSparkSpanControlHTML() + '</div>',
      customSpecs.map(function(sp) { return renderChartCardHTML(sp, cData); }).join(''),
      '<div class="chart-section-label"><span>주요 지수 · 선물 · 거시 지표</span><span>탭하면 일봉 상세 열림</span></div>'
    );
  } else {
    html.push('<div class="chart-section-label"><span>미니 추세 구간 (' + activeSparkSpan + ')</span>' + renderSparkSpanControlHTML() + '</div>');
  }
  html.push(filtered.map(function(sp) { return renderChartCardHTML(sp, cData); }).join(''));
  container.innerHTML = html.join('');
}