var STORAGE_KEY = 'portfolio_hybrid_state_v122';
var OVERWEIGHT_TRIM_PCT = 30;
var DEFAULT_FX_RATE = 1327.73;

var BUCKET_COLORS = [
  '#1d4ed8',
  '#047857',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#be123c',
  '#4f46e5',
  '#15803d'
];

var DEFAULT_BUCKETS = [
  { key: '나스닥 성장', targetPct: 25, color: '#1d4ed8', mainTicker: 'QLD' },
  { key: '배당성장', targetPct: 25, color: '#047857', mainTicker: 'SCHD' },
  { key: '커버드콜 인컴', targetPct: 25, color: '#d97706', mainTicker: 'GPIQ' },
  { key: '금 현물/헤지', targetPct: 25, color: '#7c3aed', mainTicker: 'KRX 금현물' }
];

var latestPortfolioSnapshot = {
  grandTotal: 0,
  totalPrincipalKRW: 0,
  annualNetDivKRW: 0,
  currentWeightGapScore: 0
};

var activeAccountFilter = 'ALL';
var activeChartGroup = 'ALL';
var activeSparkSpan = '1W';
var activeHistoryMode = 'TOTAL';
var activeHistoryUnit = 'DAY';
var expandedChartKeys = {};

function showToast(msg) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(function() {
    el.classList.remove('show');
  }, 1800);
}

function formatKRW(num) {
  var v = Number(num) || 0;
  return Math.round(v).toLocaleString('ko-KR') + '원';
}

function getEqualTargetPct(count) {
  if (!count || count <= 0) return 100;
  return Number((100 / count).toFixed(1));
}

function getTargetSum() {
  if (!state.buckets || !state.buckets.length) return 0;
  return state.buckets.reduce(function(acc, b) {
    return acc + (Number(b.targetPct) || 0);
  }, 0);
}

function getTodayDateStr() {
  var now = new Date();
  var y = now.getFullYear();
  var m = String(now.getMonth() + 1).padStart(2, '0');
  var d = String(now.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function createInitialState() {
  return {
    fxRate: DEFAULT_FX_RATE,
    goldKrw1g: 0,
    goldSource: 'KRX 금(1g)',
    divTaxRate: 15.4,
    sellReturnThreshold: 25,
    fearGreed: 50,
    cryptoFearGreed: 50,
    buckets: DEFAULT_BUCKETS.map(function(b) { return Object.assign({}, b); }),
    holdings: [],
    logs: [],
    history: [],
    dcaRules: [],
    customChartTickers: [],
    biotechNews: [],
    priceSources: {},
    extendedQuotes: {},
    chartSeries: {},
    projYears: 5,
    projReturnPct: 8.0,
    projRateManual: false,
    projMonthlyAddMan: 0,
    projStep2AfterYear: 0,
    projStep2MonthlyMan: 0,
    lastSyncAt: ''
  };
}

function loadState() {
  var initial = createInitialState();
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initial;
    var parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return initial;
    return Object.assign({}, initial, parsed);
  } catch (e) {
    return initial;
  }
}

var state = loadState();

function saveState() {
  try {
    var taxEl = document.getElementById('divTaxRate');
    if (taxEl) {
      var tr = parseFloat(taxEl.value);
      if (!isNaN(tr) && tr >= 0 && tr <= 50) state.divTaxRate = tr;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
}

function ensureBucketsAndIndicators(st) {
  if (!st || typeof st !== 'object') return;
  if (!Array.isArray(st.buckets) || !st.buckets.length) {
    st.buckets = DEFAULT_BUCKETS.map(function(b) { return Object.assign({}, b); });
  }
  st.buckets.forEach(function(b, idx) {
    if (!b.color) b.color = BUCKET_COLORS[idx % BUCKET_COLORS.length];
    if (typeof b.targetPct !== 'number' || isNaN(b.targetPct)) {
      b.targetPct = getEqualTargetPct(st.buckets.length);
    }
  });
  if (!Array.isArray(st.holdings)) st.holdings = [];
  if (!Array.isArray(st.logs)) st.logs = [];
  if (!Array.isArray(st.history)) st.history = [];
  if (!Array.isArray(st.dcaRules)) st.dcaRules = [];
  if (!Array.isArray(st.customChartTickers)) st.customChartTickers = [];
  if (!Array.isArray(st.biotechNews)) st.biotechNews = [];
  if (!st.priceSources || typeof st.priceSources !== 'object') st.priceSources = {};
  if (!st.extendedQuotes || typeof st.extendedQuotes !== 'object') st.extendedQuotes = {};
  if (!st.chartSeries || typeof st.chartSeries !== 'object') st.chartSeries = {};
  if (!st.fxRate || Number(st.fxRate) <= 0) st.fxRate = DEFAULT_FX_RATE;
  if (typeof st.divTaxRate !== 'number' || isNaN(st.divTaxRate)) st.divTaxRate = 15.4;
  if (!st.sellReturnThreshold || Number(st.sellReturnThreshold) <= 0) st.sellReturnThreshold = 25;
  if (typeof st.fearGreed !== 'number' || isNaN(st.fearGreed)) st.fearGreed = 50;
  if (typeof st.cryptoFearGreed !== 'number' || isNaN(st.cryptoFearGreed)) st.cryptoFearGreed = 50;
  if (!st.projYears || Number(st.projYears) < 1) st.projYears = 5;
  if (typeof st.projReturnPct !== 'number' || isNaN(st.projReturnPct)) st.projReturnPct = 8.0;
  if (typeof st.projMonthlyAddMan !== 'number' || isNaN(st.projMonthlyAddMan)) st.projMonthlyAddMan = 0;
  if (typeof st.projStep2AfterYear !== 'number' || isNaN(st.projStep2AfterYear)) st.projStep2AfterYear = 0;
  if (typeof st.projStep2MonthlyMan !== 'number' || isNaN(st.projStep2MonthlyMan)) st.projStep2MonthlyMan = 0;
}

function isPhysicalGoldSymbol(sym) {
  var s = String(sym || '').toUpperCase().trim();
  return s === 'KRX_GOLD' || s === 'GOLD1G' || s === '금현물' || s === 'KRX 금현물';
}

function getLiveGoldKrw1g() {
  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var manualGold = Number(state.goldKrw1g) || 0;
  if (manualGold > 0) return manualGold;
  var gldSeries = state.chartSeries && state.chartSeries['GLD'];
  if (Array.isArray(gldSeries) && gldSeries.length) {
    var lastGld = Number(gldSeries[gldSeries.length - 1].close || gldSeries[gldSeries.length - 1].price || 0);
    if (lastGld > 0) return (lastGld * fx) / 31.1034768;
  }
  return 0;
}

function getHoldingPrincipalKRW(h, fx) {
  var rate = Number(fx) || Number(state.fxRate) || DEFAULT_FX_RATE;
  if (typeof h.principalKRW === 'number' && !isNaN(h.principalKRW) && h.principalKRW >= 0) {
    return h.principalKRW;
  }
  var qty = Number(h.qty) || 0;
  var avg = Number(h.avgBuyPrice) || Number(h.price) || 0;
  return h.currency === 'USD' ? qty * avg * rate : qty * avg;
}

function isExtendedConnectedForHolding(h) {
  if (!h || !state.extendedQuotes) return false;
  var sym = String(h.symbol || h.id || '').toUpperCase().trim();
  return !!(state.extendedQuotes[h.id] || state.extendedQuotes[sym]);
}

function getBucketTotals(includeZero) {
  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var totals = {};
  var principalTotals = {};
  var pnlTotals = {};
  var returnPctTotals = {};
  var grandTotal = 0;
  var totalPrincipalKRW = 0;

  (state.buckets || []).forEach(function(b) {
    totals[b.key] = 0;
    principalTotals[b.key] = 0;
    pnlTotals[b.key] = 0;
    returnPctTotals[b.key] = 0;
  });

  (state.holdings || []).forEach(function(h) {
    var qty = Number(h.qty) || 0;
    if (!includeZero && qty <= 0) return;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    var unitPrice = isPhysicalGoldSymbol(sym) ? (getLiveGoldKrw1g() || Number(h.price) || 0) : (Number(h.price) || 0);
    var mult = h.currency === 'USD' ? fx : 1;
    var valKRW = qty * unitPrice * mult;
    var pKRW = getHoldingPrincipalKRW(h, fx);

    var bKey = h.bucket;
    if (!totals.hasOwnProperty(bKey)) {
      bKey = (state.buckets[0] && state.buckets[0].key) || '나스닥 성장';
    }
    totals[bKey] = (totals[bKey] || 0) + valKRW;
    principalTotals[bKey] = (principalTotals[bKey] || 0) + pKRW;
    grandTotal += valKRW;
    totalPrincipalKRW += pKRW;
  });

  var weightDeviationPct = 0;
  (state.buckets || []).forEach(function(b) {
    var val = totals[b.key] || 0;
    var pKRW = principalTotals[b.key] || 0;
    var pnl = val - pKRW;
    pnlTotals[b.key] = pnl;
    returnPctTotals[b.key] = pKRW > 0 ? (pnl / pKRW) * 100 : 0;

    var curPct = grandTotal > 0 ? (val / grandTotal) * 100 : 0;
    var tPct = Number(b.targetPct) || 0;
    weightDeviationPct += Math.abs(curPct - tPct);
  });

  var totalPnlKRW = grandTotal - totalPrincipalKRW;
  var totalReturnPct = totalPrincipalKRW > 0 ? (totalPnlKRW / totalPrincipalKRW) * 100 : 0;

  return {
    fx: fx,
    totals: totals,
    principalTotals: principalTotals,
    pnlTotals: pnlTotals,
    returnPctTotals: returnPctTotals,
    grandTotal: grandTotal,
    totalPrincipalKRW: totalPrincipalKRW,
    totalPnlKRW: totalPnlKRW,
    totalReturnPct: totalReturnPct,
    weightDeviationPct: weightDeviationPct
  };
}

function recordDailySnapshot(grandTotal, totalPrincipalKRW, pnlTotals) {
  if (!Array.isArray(state.history)) state.history = [];
  if (grandTotal <= 0 && totalPrincipalKRW <= 0) return;

  var today = getTodayDateStr();
  var bucketPnlCopy = Object.assign({}, pnlTotals || {});
  var entry = {
    date: today,
    totalKRW: Math.round(grandTotal),
    principalKRW: Math.round(totalPrincipalKRW),
    bucketPnl: bucketPnlCopy
  };

  var lastIdx = state.history.length - 1;
  if (lastIdx >= 0 && state.history[lastIdx].date === today) {
    state.history[lastIdx] = entry;
  } else {
    state.history.push(entry);
  }

  if (state.history.length > 1095) {
    state.history = state.history.slice(-1095);
  }
}

function getFearGreedLabel(val) {
  var v = Math.min(100, Math.max(0, Math.round(Number(val) || 50)));
  if (v <= 24) return '극단적 공포 (' + v + ')';
  if (v <= 44) return '공포 (' + v + ')';
  if (v <= 55) return '중립 (' + v + ')';
  if (v <= 74) return '탐욕 (' + v + ')';
  return '극단적 탐욕 (' + v + ')';
}

function getFearGreedStateLabel(val) {
  var v = Math.min(100, Math.max(0, Math.round(Number(val) || 50)));
  if (v <= 24) return '극단적 공포';
  if (v <= 44) return '공포';
  if (v <= 55) return '중립';
  if (v <= 74) return '탐욕';
  return '극단적 탐욕';
}

function getRsiStatusLabel(rsi) {
  var r = Number(rsi);
  if (isNaN(r)) r = 50;
  if (r <= 30) return r.toFixed(1) + ' (과매도)';
  if (r >= 70) return r.toFixed(1) + ' (과열)';
  return r.toFixed(1) + ' (중립)';
}
