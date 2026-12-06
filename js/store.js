var STORAGE_KEY = 'quant_rebalancer_1111_v56';
var CGT_BASIC_DEDUCTION_KRW = 2500000;
var CGT_TAX_RATE = 0.22;
var activeAccountFilter = 'ALL';
var activeTradeSide = 'BUY';

var BUCKET_PALETTE = ['#1d4ed8', '#047857', '#d97706', '#6d28d9', '#0284c7', '#db2777', '#0f766e', '#4338ca'];

var DCA_WEEKDAY_LABELS = {
  0: '일요일',
  1: '월요일',
  2: '화요일',
  3: '수요일',
  4: '목요일',
  5: '금요일',
  6: '토요일'
};

var NAME_TO_SYMBOL_MAP = {
  '현금': { symbol: 'CASH_KRW', name: '원화 현금 (KRW)' },
  '원화현금': { symbol: 'CASH_KRW', name: '원화 현금 (KRW)' },
  '달러현금': { symbol: 'CASH_USD', name: '달러 현금 (USD)' },
  'USD현금': { symbol: 'CASH_USD', name: '달러 현금 (USD)' },
  '삼성전자': { symbol: '005930', name: '삼성전자' },
  'SK하이닉스': { symbol: '000660', name: 'SK하이닉스' },
  '하이닉스': { symbol: '000660', name: 'SK하이닉스' },
  '삼성전기': { symbol: '009150', name: '삼성전기' },
  '금현물': { symbol: 'GOLD', name: 'KRX 금현물 (1g)' },
  'KRX금현물': { symbol: 'GOLD', name: 'KRX 금현물 (1g)' },
  '금ETF': { symbol: '411060', name: 'ACE KRX금현물' },
  '슈왑배당': { symbol: 'SCHD', name: '슈왑 미국배당다우존스' },
  '슈왑': { symbol: 'SCHD', name: '슈왑 미국배당다우존스' },
  'SOL배당': { symbol: '452360', name: 'SOL 미국배당다우존스' },
  '커버드콜': { symbol: 'GPIQ', name: '골드만삭스 나스닥100 커버드콜' },
  '골드만삭스커버드콜': { symbol: 'GPIQ', name: '골드만삭스 나스닥100 커버드콜' },
  'TIGER커버드콜': { symbol: '441680', name: 'TIGER 미국나스닥100커버드콜(합성)' },
  '나스닥100': { symbol: 'QQQM', name: '인베스코 나스닥100 미니' },
  '나스닥': { symbol: 'QQQM', name: '인베스코 나스닥100 미니' },
  '나스닥2배': { symbol: 'QLD', name: '프로셰어즈 울트라 QQQ (2X)' },
  'S&P500': { symbol: 'VOO', name: '뱅가드 S&P500' },
  'SP500': { symbol: 'VOO', name: '뱅가드 S&P500' },
  '엔비디아': { symbol: 'NVDA', name: '엔비디아' },
  '애플': { symbol: 'AAPL', name: '애플' },
  '테슬라': { symbol: 'TSLA', name: '테슬라' },
  '마이크로소프트': { symbol: 'MSFT', name: '마이크로소프트' },
  '구글': { symbol: 'GOOGL', name: '알파벳 A' },
  '알파벳': { symbol: 'GOOGL', name: '알파벳 A' },
  '아마존': { symbol: 'AMZN', name: '아마존' },
  '메타': { symbol: 'META', name: '메타 플랫폼스' },
  '샌디스크': { symbol: 'SNDK', name: '샌디스크' },
  'SANDISK': { symbol: 'SNDK', name: '샌디스크' },
  '브로드컴': { symbol: 'AVGO', name: '브로드컴' },
  '인텔': { symbol: 'INTC', name: '인텔' },
  '마벨': { symbol: 'MRVL', name: '마벨 테크놀로지' },
  '소파이': { symbol: 'SOFI', name: '소파이 테크놀로지스' },
  '비트코인': { symbol: 'BTC-USD', name: '비트코인' },
  '이더리움': { symbol: 'ETH-USD', name: '이더리움' }
};

var KNOWN_NAME_MAP = {
  'CASH_KRW': '원화 현금 (KRW)', 'CASH_USD': '달러 현금 (USD)',
  'GOLD': 'KRX 금현물 (1g)', 'KRX_GOLD': 'KRX 금현물 (1g)',
  'GPIQ': '골드만삭스 나스닥100 커버드콜', 'GPIX': '골드만삭스 S&P500 커버드콜',
  'JEPI': 'JPMorgan 에퀴티 프리미엄 인컴', 'JEPQ': 'JPMorgan 나스닥 에퀴티 프리미엄',
  'SCHD': '슈왑 미국배당다우존스', 'QLD': '프로셰어즈 울트라 QQQ (2X)',
  'QQQM': '인베스코 나스닥100 미니', 'QQQ': '인베스코 나스닥100',
  'SPY': 'SPDR S&P500', 'VOO': '뱅가드 S&P500', 'NVDA': '엔비디아',
  'AAPL': '애플', 'TSLA': '테슬라', 'MSFT': '마이크로소프트',
  'GOOGL': '알파벳 A', 'AMZN': '아마존', 'META': '메타 플랫폼스',
  'SNDK': '샌디스크', 'AVGO': '브로드컴', 'INTC': '인텔',
  'MRVL': '마벨 테크놀로지', 'SOFI': '소파이 테크놀로지스',
  '005930': '삼성전자', '000660': 'SK하이닉스', '009150': '삼성전기',
  '411060': 'ACE KRX금현물', '452360': 'SOL 미국배당다우존스',
  '441680': 'TIGER 미국나스닥100커버드콜(합성)', 'BTC-USD': '비트코인', 'ETH-USD': '이더리움'
};

var KNOWN_DIVIDEND_META = {
  'CASH_KRW': { yieldPct: 0.0, freq: 'none' }, 'CASH_USD': { yieldPct: 0.0, freq: 'none' },
  'GPIQ': { yieldPct: 9.8, freq: 'monthly' }, 'GPIX': { yieldPct: 8.2, freq: 'monthly' },
  'JEPI': { yieldPct: 7.5, freq: 'monthly' }, 'JEPQ': { yieldPct: 9.4, freq: 'monthly' },
  'QYLD': { yieldPct: 11.8, freq: 'monthly' }, '441680': { yieldPct: 11.2, freq: 'monthly' },
  'TIGER_CC': { yieldPct: 11.2, freq: 'monthly' }, '458730': { yieldPct: 11.5, freq: 'monthly' },
  'SCHD': { yieldPct: 3.5, freq: 'quarterly' }, '452360': { yieldPct: 3.4, freq: 'monthly' },
  'SOL_SCHD': { yieldPct: 3.4, freq: 'monthly' }, '360750': { yieldPct: 1.2, freq: 'quarterly' },
  'QQQM': { yieldPct: 0.6, freq: 'quarterly' }, 'QQQ': { yieldPct: 0.6, freq: 'quarterly' },
  'QLD': { yieldPct: 0.2, freq: 'quarterly' }, 'SPY': { yieldPct: 1.2, freq: 'quarterly' },
  'VOO': { yieldPct: 1.3, freq: 'quarterly' }, '411060': { yieldPct: 0.0, freq: 'none' },
  'GOLD': { yieldPct: 0.0, freq: 'none' }, 'KRX_GOLD': { yieldPct: 0.0, freq: 'none' },
  'GLD': { yieldPct: 0.0, freq: 'none' }, 'IAU': { yieldPct: 0.0, freq: 'none' },
  '005930': { yieldPct: 2.1, freq: 'quarterly' }, '000660': { yieldPct: 0.8, freq: 'quarterly' }
};

var DEFAULT_BUCKETS = [
  { key: '금 현물/헤지', color: '#d97706', mainTicker: 'KRX 금현물 / ACE KRX금현물', targetPct: 25 },
  { key: '배당성장', color: '#047857', mainTicker: 'SOL 미국배당다우존스(H)', targetPct: 25 },
  { key: '커버드콜 인컴', color: '#6d28d9', mainTicker: 'GPIQ / TIGER 나스닥100커버드콜', targetPct: 25 },
  { key: '나스닥 성장', color: '#1d4ed8', mainTicker: 'QLD / QQQM', targetPct: 25 }
];

var DEFAULT_STATE = {
  fxRate: 1327.73, divTaxRate: 15.4, fearGreed: 50, cryptoFearGreed: 50, sellReturnThreshold: 25,
  isaInitialBalanceKRW: 0, isaAnnualUsedKRW: 0, isaAnnualYear: new Date().getFullYear(), nasdaqDrawdownPct: 0,
  extPrices: {}, regularPrices: {},
  projYears: 5, projReturnPct: 8.0, projMonthlyAddMan: 50,
  projStep2AfterYear: 2, projStep2MonthlyMan: 150,
  goldKrw1g: null, goldSource: 'KRX 금(1g)', lastSync: null,
  priceSources: {}, charts: {}, customChartSymbols: [], customChartNames: {}, dailyHistory: [],
  dcaRules: [],
  buckets: JSON.parse(JSON.stringify(DEFAULT_BUCKETS)),
  holdings: [],
  indicators: {
    '금 현물/헤지': { rsi: 48, bb: 'mid' },
    '배당성장': { rsi: 46, bb: 'mid_low' },
    '커버드콜 인컴': { rsi: 51, bb: 'mid' },
    '나스닥 성장': { rsi: 54, bb: 'mid_high' }
  },
  logs: []
};

function isPhysicalGoldSymbol(sym) {
  var u = String(sym || '').toUpperCase().trim();
  return u === 'GOLD' || u === 'KRX_GOLD';
}

function isCashSymbol(sym) {
  var u = String(sym || '').toUpperCase().trim();
  return u === 'CASH_KRW' || u === 'CASH_USD' || u === 'CASH';
}

function getCashUnitPrice(sym) {
  var u = String(sym || '').toUpperCase().trim();
  if (u === 'CASH_USD') return 1;
  return 1;
}

function getHoldingUnitLabel(h) {
  var sym = String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
  if (isPhysicalGoldSymbol(sym)) return 'g';
  if (sym === 'CASH_USD') return '$';
  if (isCashSymbol(sym)) return '원';
  return '주';
}

function resolveAccountCategory(acct) {
  var s = String(acct || '').trim();
  if (!s) return '일반계좌';
  if (s === '중개형 ISA' || s === '연금저축' || s === '일반계좌' || s === '기타') return s;
  var lower = s.toLowerCase();
  if (lower.indexOf('isa') !== -1 || s.indexOf('이사') !== -1) return '중개형 ISA';
  if (s.indexOf('연금저축') !== -1 || s.indexOf('연금') !== -1) return '연금저축';
  return '일반계좌';
}

function getHoldingAccountCategory(item) {
  if (!item) return '일반계좌';
  if (item.accountCategory && String(item.accountCategory).trim()) {
    return resolveAccountCategory(item.accountCategory);
  }
  return resolveAccountCategory(item.account || '일반계좌');
}

function isIsaAccountName(acct) {
  return resolveAccountCategory(acct) === '중개형 ISA';
}

function isTaxFreeAccount(acct) {
  var cat = resolveAccountCategory(acct);
  return cat === '중개형 ISA' || cat === '연금저축';
}

function buildEffectiveAccountLabel(accountType, customAccount) {
  var typeClean = String(accountType || '일반계좌').trim() || '일반계좌';
  var customClean = String(customAccount || '').trim();
  if (!customClean) return typeClean;
  return customClean;
}

function syncIsaInputsFromState() {
  var annualWon = Math.round(Number(state.isaAnnualUsedKRW) || 0);
  var initWon = Math.round(Number(state.isaInitialBalanceKRW) || 0);
  ['isaAnnualUsedMan', 'portfolioIsaAnnualMan'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = annualWon;
  });
  var initEl = document.getElementById('portfolioIsaBalanceMan');
  if (initEl && document.activeElement !== initEl) {
    initEl.value = initWon;
  }
}

function setAnnualIsaDepositWon(nextWon) {
  ensureBucketsAndIndicators(state);
  var prevAnnual = Math.max(0, Math.round(Number(state.isaAnnualUsedKRW) || 0));
  var cleanNext = Math.max(0, Math.round(Number(nextWon) || 0));
  var delta = cleanNext - prevAnnual;

  state.isaAnnualUsedKRW = cleanNext;

  var prevBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
  if (delta > 0) {
    state.isaInitialBalanceKRW = Math.max(prevBal + delta, cleanNext);
  } else if (prevBal < cleanNext) {
    state.isaInitialBalanceKRW = cleanNext;
  }

  syncIsaInputsFromState();
}

function adjustAnnualIsaDeposit(deltaKRW) {
  ensureBucketsAndIndicators(state);
  var cur = Math.max(0, Math.round(Number(state.isaAnnualUsedKRW) || 0));
  var cleanDelta = Math.round(Number(deltaKRW) || 0);
  var next = Math.max(0, cur + cleanDelta);
  state.isaAnnualUsedKRW = next;

  var prevBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
  if (cleanDelta > 0) {
    state.isaInitialBalanceKRW = Math.max(prevBal + cleanDelta, next);
  } else if (prevBal < next) {
    state.isaInitialBalanceKRW = next;
  }

  syncIsaInputsFromState();
}

function computeKrwGoldPerGram(gldUsd, fxRate) {
  if (!gldUsd || gldUsd <= 0 || !fxRate || fxRate <= 0) return null;
  return Math.round((gldUsd * fxRate) / 31.1034768);
}

function getLiveGoldKrw1g() {
  if (typeof state.goldKrw1g === 'number' && state.goldKrw1g > 0) return Math.round(state.goldKrw1g);
  var gldBars = state.charts && state.charts.GOLD;
  if (Array.isArray(gldBars) && gldBars.length) {
    var calc = computeKrwGoldPerGram(gldBars[gldBars.length - 1].c, Number(state.fxRate) || 1327.73);
    if (calc) return calc;
  }
  return null;
}

function getFearGreedStateLabel(score) {
  var s = Number(score);
  if (isNaN(s)) s = 50;
  if (s <= 25) return '극도의 공포';
  if (s <= 45) return '공포';
  if (s < 55) return '중립';
  if (s < 75) return '탐욕';
  return '극도의 탐욕';
}

function getFearGreedLabel(score) {
  var s = Number(score);
  if (isNaN(s)) s = 50;
  return getFearGreedStateLabel(s) + ' · ' + Math.round(s) + '점';
}

function resolveTickerInput(rawInput) {
  var trimmed = String(rawInput || '').trim();
  if (!trimmed) return { symbol: '', name: '', matchedKnown: false };
  var compact = trimmed.replace(/\s+/g, '');
  if (NAME_TO_SYMBOL_MAP[compact]) {
    return { symbol: NAME_TO_SYMBOL_MAP[compact].symbol, name: NAME_TO_SYMBOL_MAP[compact].name, matchedKnown: true };
  }
  var keys = Object.keys(NAME_TO_SYMBOL_MAP);
  for (var i = 0; i < keys.length; i++) {
    if (compact.toUpperCase() === keys[i].toUpperCase()) {
      return { symbol: NAME_TO_SYMBOL_MAP[keys[i]].symbol, name: NAME_TO_SYMBOL_MAP[keys[i]].name, matchedKnown: true };
    }
  }
  var upperSym = trimmed.toUpperCase();
  var isKnownSym = !!KNOWN_NAME_MAP[upperSym] || /^\d{6}$/.test(upperSym);
  return { symbol: upperSym, name: KNOWN_NAME_MAP[upperSym] || trimmed, matchedKnown: isKnownSym };
}

function guessDividendInfo(symbol, name, bucket) {
  var sym = String(symbol || '').toUpperCase().trim();
  if (isCashSymbol(sym)) return { divYield: 0, divFreq: 'none' };
  if (KNOWN_DIVIDEND_META[sym]) return { divYield: KNOWN_DIVIDEND_META[sym].yieldPct, divFreq: KNOWN_DIVIDEND_META[sym].freq };
  var text = (sym + ' ' + (name || '') + ' ' + (bucket || '')).toUpperCase();
  if (text.indexOf('현금') !== -1 || text.indexOf('CASH') !== -1 || text.indexOf('금') !== -1 || text.indexOf('GOLD') !== -1 || text.indexOf('GLD') !== -1) return { divYield: 0, freq: 'none' };
  if (text.indexOf('커버드콜') !== -1 || text.indexOf('COVERED') !== -1 || text.indexOf('월배당') !== -1) return { divYield: 10.0, freq: 'monthly' };
  if (text.indexOf('배당') !== -1 || text.indexOf('DIV') !== -1 || text.indexOf('SCHD') !== -1) return { divYield: 3.5, freq: 'quarterly' };
  if (text.indexOf('QLD') !== -1 || text.indexOf('TQQQ') !== -1) return { divYield: 0.2, freq: 'quarterly' };
  return { divYield: 1.5, freq: 'quarterly' };
}

function getAccountTaxRate(accountType, generalTaxRate) {
  return isTaxFreeAccount(accountType) ? 0 : generalTaxRate;
}

function isOverseasCgtSubject(holdingOrLog) {
  var sym = String((holdingOrLog && (holdingOrLog.symbol || holdingOrLog.id)) || '').toUpperCase().trim();
  if (isCashSymbol(sym)) return false;
  var acct = holdingOrLog.account || '일반계좌';
  if (isTaxFreeAccount(holdingOrLog.accountCategory || acct)) return false;
  return holdingOrLog.currency === 'USD';
}

function getEqualTargetPct(count) {
  return Number((100 / Math.max(1, count || 1)).toFixed(1));
}

function getHoldingPrincipalKRW(h, fx) {
  if (!h || typeof h !== 'object') return 0;
  var sym = String((h.symbol || h.id) || '').toUpperCase().trim();
  var safeFx = Number(fx) || Number(state.fxRate) || 1327.73;
  if (!isFinite(safeFx) || safeFx <= 0) safeFx = 1327.73;
  var mult = h.currency === 'USD' ? safeFx : 1;
  var qty = Number(h.qty) || 0;
  if (!isFinite(qty)) qty = 0;

  if (isCashSymbol(sym)) {
    var valCash = qty * getCashUnitPrice(sym) * mult;
    return isFinite(valCash) ? Math.round(valCash) : 0;
  }
  if (typeof h.principalKRW === 'number' && isFinite(h.principalKRW) && h.principalKRW >= 0) {
    return Math.round(h.principalKRW);
  }
  var avgCost = Number(h.avgBuyPrice) > 0 ? Number(h.avgBuyPrice) : (Number(h.price) || 0);
  if (!isFinite(avgCost)) avgCost = 0;
  var calcPrin = qty * avgCost * mult;
  return isFinite(calcPrin) ? Math.round(calcPrin) : 0;
}

function ensureBucketsAndIndicators(targetState) {
  var s = targetState || state;
  if (!s || typeof s !== 'object') return;
  if (typeof s.divTaxRate !== 'number' || isNaN(s.divTaxRate) || s.divTaxRate < 0) s.divTaxRate = 15.4;
  if (typeof s.fearGreed !== 'number' || isNaN(s.fearGreed)) s.fearGreed = 50;
  s.fearGreed = Math.min(100, Math.max(0, Math.round(s.fearGreed)));
  if (typeof s.cryptoFearGreed !== 'number' || isNaN(s.cryptoFearGreed)) s.cryptoFearGreed = 50;
  s.cryptoFearGreed = Math.min(100, Math.max(0, Math.round(s.cryptoFearGreed)));
  if (typeof s.sellReturnThreshold !== 'number' || isNaN(s.sellReturnThreshold) || s.sellReturnThreshold <= 0) s.sellReturnThreshold = 25;

  var curYr = new Date().getFullYear();
  if (typeof s.isaAnnualYear !== 'number' || isNaN(s.isaAnnualYear)) s.isaAnnualYear = curYr;
  if (s.isaAnnualYear !== curYr) {
    s.isaAnnualYear = curYr;
    s.isaAnnualUsedKRW = 0;
  }
  if (typeof s.isaInitialBalanceKRW !== 'number' || isNaN(s.isaInitialBalanceKRW) || s.isaInitialBalanceKRW < 0) s.isaInitialBalanceKRW = 0;
  if (typeof s.isaAnnualUsedKRW !== 'number' || isNaN(s.isaAnnualUsedKRW) || s.isaAnnualUsedKRW < 0) s.isaAnnualUsedKRW = 0;
  if (s.isaInitialBalanceKRW < s.isaAnnualUsedKRW) s.isaInitialBalanceKRW = s.isaAnnualUsedKRW;
  if (typeof s.nasdaqDrawdownPct !== 'number' || isNaN(s.nasdaqDrawdownPct)) s.nasdaqDrawdownPct = 0;

  if (!s.extPrices || typeof s.extPrices !== 'object') s.extPrices = {};
  if (!s.regularPrices || typeof s.regularPrices !== 'object') s.regularPrices = {};
  if (!Array.isArray(s.dcaRules)) s.dcaRules = [];
  if (typeof s.projYears !== 'number' || isNaN(s.projYears) || s.projYears < 1) s.projYears = 5;
  if (typeof s.projReturnPct !== 'number' || isNaN(s.projReturnPct)) s.projReturnPct = 8.0;
  if (typeof s.projMonthlyAddMan !== 'number' || isNaN(s.projMonthlyAddMan) || s.projMonthlyAddMan < 0) s.projMonthlyAddMan = 50;
  if (typeof s.projStep2AfterYear !== 'number' || isNaN(s.projStep2AfterYear) || s.projStep2AfterYear < 0) s.projStep2AfterYear = 2;
  if (typeof s.projStep2MonthlyMan !== 'number' || isNaN(s.projStep2MonthlyMan) || s.projStep2MonthlyMan < 0) s.projStep2MonthlyMan = 150;

  if (!Array.isArray(s.buckets) || !s.buckets.length) s.buckets = JSON.parse(JSON.stringify(DEFAULT_BUCKETS));
  if (!Array.isArray(s.holdings)) s.holdings = [];
  if (!Array.isArray(s.logs)) s.logs = [];
  if (!Array.isArray(s.customChartSymbols)) s.customChartSymbols = [];
  if (!s.customChartNames || typeof s.customChartNames !== 'object') s.customChartNames = {};
  if (!s.indicators || typeof s.indicators !== 'object') s.indicators = {};

  var fallbackPct = getEqualTargetPct(s.buckets.length);
  s.buckets.forEach(function(b, idx) {
    if (!b || !b.key) return;
    if (!b.mainTicker) b.mainTicker = b.key;
    if (!b.color) b.color = BUCKET_PALETTE[idx % BUCKET_PALETTE.length];
    if (typeof b.targetPct !== 'number' || isNaN(b.targetPct) || b.targetPct < 0) b.targetPct = fallbackPct;
    if (!s.indicators[b.key]) s.indicators[b.key] = { rsi: 50, bb: 'mid' };
  });

  var fx = Number(s.fxRate) || 1327.73;
  var fallbackKey = s.buckets[0] ? s.buckets[0].key : '나스닥 성장';
  s.holdings.forEach(function(h) {
    if (!h) return;
    var symU = String(h.symbol || h.id || '').toUpperCase().trim();
    if (!s.buckets.some(function(b) { return b && b.key === h.bucket; })) h.bucket = fallbackKey;
    if (isPhysicalGoldSymbol(symU) || symU === 'CASH_KRW') h.currency = 'KRW';
    if (symU === 'CASH_USD') h.currency = 'USD';
    if (isCashSymbol(symU)) {
      var cPrice = getCashUnitPrice(symU);
      h.price = cPrice;
      h.avgBuyPrice = cPrice;
      h.divYield = 0;
      h.divFreq = 'none';
      h.principalKRW = Math.round((Number(h.qty) || 0) * cPrice * (h.currency === 'USD' ? fx : 1));
    }
    if (!h.account) h.account = h.currency === 'USD' ? '일반계좌' : '중개형 ISA';
    if (!h.accountCategory) h.accountCategory = resolveAccountCategory(h.account);
    if (typeof h.avgBuyPrice !== 'number' || isNaN(h.avgBuyPrice) || h.avgBuyPrice <= 0) h.avgBuyPrice = Number(h.price) || 0;
    if (typeof h.principalKRW !== 'number' || isNaN(h.principalKRW) || h.principalKRW < 0) {
      var mult = h.currency === 'USD' ? fx : 1;
      h.principalKRW = Math.round((Number(h.qty) || 0) * h.avgBuyPrice * mult);
    }
    var guessed = guessDividendInfo(h.symbol || h.id, h.name, h.bucket);
    if (typeof h.divYield !== 'number' || isNaN(h.divYield) || h.divYield < 0) h.divYield = guessed.divYield;
    if (!h.divFreq) h.divFreq = guessed.divFreq;
  });
  s.logs.forEach(function(l) {
    if (l && !l.side) l.side = 'BUY';
  });
}

function normalizeLoadedSnapshot(parsed) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.holdings)) return null;
  if (!parsed.priceSources) parsed.priceSources = {};
  if (!parsed.charts) parsed.charts = {};
  if (!Array.isArray(parsed.customChartSymbols)) parsed.customChartSymbols = [];
  if (!parsed.customChartNames) parsed.customChartNames = {};
  if (!Array.isArray(parsed.dailyHistory)) parsed.dailyHistory = [];
  if (!Array.isArray(parsed.dcaRules)) parsed.dcaRules = [];
  ensureBucketsAndIndicators(parsed);
  return parsed;
}

function loadState() {
  try {
    var curRaw = localStorage.getItem(STORAGE_KEY);
    if (curRaw) {
      var curNorm = normalizeLoadedSnapshot(JSON.parse(curRaw));
      if (curNorm) return curNorm;
    }
  } catch (e) {}
  var fresh = JSON.parse(JSON.stringify(DEFAULT_STATE));
  ensureBucketsAndIndicators(fresh);
  return fresh;
}

var state = loadState();

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

function showToast(msg) {
  var t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(function() { t.style.display = 'none'; }, 2600);
}

function getTodayDateStr() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function formatKRW(num) {
  var safeNum = Number(num);
  if (!isFinite(safeNum)) safeNum = 0;
  var sign = safeNum < 0 ? '-' : '';
  return sign + Math.round(Math.abs(safeNum)).toLocaleString('ko-KR') + '원';
}

function formatCashShortAmt(qty, isUsd) {
  var q = Number(qty) || 0;
  if (!isFinite(q)) q = 0;
  return isUsd
    ? ('$' + q.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
    : formatKRW(q);
}

function resetCashMarkFields(cashItem) {
  if (!cashItem) return;
  cashItem.lastCashDeltaQty = 0;
  cashItem.lastCashChangeText = '';
  cashItem.lastCashChangeReason = '';
  cashItem.lastCashWarningText = '';
  cashItem.lastCashUpdatedAt = '';
  cashItem.lastCashHighlightSeq = 0;
}

function recordDailySnapshot(grandTotal, totalPrincipalKRW, bucketPnlMap, bucketTotalsMap) {
  if (!grandTotal || isNaN(grandTotal) || grandTotal <= 0) return;
  if (!Array.isArray(state.dailyHistory)) state.dailyHistory = [];
  var today = getTodayDateStr();
  var val = Math.round(grandTotal);
  var pVal = Math.max(0, Math.round(Number(totalPrincipalKRW) || 0));
  var bMap = {};
  if (bucketPnlMap && typeof bucketPnlMap === 'object') {
    Object.keys(bucketPnlMap).forEach(function(k) {
      bMap[k] = Math.round(Number(bucketPnlMap[k]) || 0);
    });
  }
  var bPctMap = {};
  var bValMap = {};
  if (bucketTotalsMap && typeof bucketTotalsMap === 'object' && val > 0) {
    Object.keys(bucketTotalsMap).forEach(function(k) {
      var bVal = Number(bucketTotalsMap[k]) || 0;
      bValMap[k] = Math.round(bVal);
      bPctMap[k] = Number(((bVal / val) * 100).toFixed(2));
    });
  }
  var existing = state.dailyHistory.find(function(item) { return item.date === today; });
  if (existing) {
    existing.total = val;
    if (pVal > 0) existing.principal = pVal;
    else if (typeof existing.principal !== 'number' || isNaN(existing.principal)) existing.principal = 0;
    existing.bucketPnl = bMap;
    existing.bucketPct = bPctMap;
    existing.bucketVal = bValMap;
  } else {
    state.dailyHistory.push({ date: today, total: val, principal: pVal, bucketPnl: bMap, bucketPct: bPctMap, bucketVal: bValMap });
    state.dailyHistory.sort(function(a, b) { return a.date.localeCompare(b.date); });
    if (state.dailyHistory.length > 365) state.dailyHistory = state.dailyHistory.slice(-365);
  }
  saveState();
}

function getBucketTotals(useSnapshotBasePrice) {
  ensureBucketsAndIndicators(state);
  var fx = Number(state.fxRate) || 1327.73;
  var totals = {}, principalTotals = {}, pnlTotals = {}, returnPctTotals = {};
  state.buckets.forEach(function(b) { totals[b.key] = 0; principalTotals[b.key] = 0; pnlTotals[b.key] = 0; returnPctTotals[b.key] = 0; });
  var grandTotal = 0, totalPrincipalKRW = 0, fallbackKey = state.buckets[0].key;

  state.holdings.forEach(function(h) {
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    var p = isCashSymbol(sym) ? getCashUnitPrice(sym) : (Number(h.price) || 0);
    if (useSnapshotBasePrice && !isPhysicalGoldSymbol(sym) && !isCashSymbol(sym)) {
      var reg = state.regularPrices && (state.regularPrices[sym] || state.regularPrices[h.id]);
      if (typeof reg === 'number' && reg > 0) p = reg;
    }
    var mult = h.currency === 'USD' ? fx : 1;
    var valKRW = h.qty * p * mult;
    var pKRW = getHoldingPrincipalKRW(h, fx);
    var bKey = totals.hasOwnProperty(h.bucket) ? h.bucket : fallbackKey;
    totals[bKey] = (totals[bKey] || 0) + valKRW;
    principalTotals[bKey] = (principalTotals[bKey] || 0) + pKRW;
    grandTotal += valKRW;
    totalPrincipalKRW += pKRW;
  });

  var weightDeviationPct = 0;
  state.buckets.forEach(function(b) {
    var v = totals[b.key] || 0, p = principalTotals[b.key] || 0, pnl = v - p;
    pnlTotals[b.key] = pnl;
    returnPctTotals[b.key] = p > 0 ? (pnl / p) * 100 : 0;
    if (grandTotal > 0) {
      var curPct = (v / grandTotal) * 100;
      var tPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(state.buckets.length);
      weightDeviationPct += Math.abs(curPct - tPct);
    }
  });

  var totalPnlKRW = grandTotal - totalPrincipalKRW;
  var totalReturnPct = totalPrincipalKRW > 0 ? (totalPnlKRW / totalPrincipalKRW) * 100 : 0;
  return { totals: totals, principalTotals: principalTotals, pnlTotals: pnlTotals, returnPctTotals: returnPctTotals, grandTotal: grandTotal, totalPrincipalKRW: totalPrincipalKRW, totalPnlKRW: totalPnlKRW, totalReturnPct: totalReturnPct, weightDeviationPct: weightDeviationPct, fx: fx };
}

function deleteLog(logId) {
  var idx = state.logs.findIndex(function(l) { return l.logId === logId; });
  if (idx === -1) return;
  var log = state.logs[idx];
  var h = state.holdings.find(function(x) { return x.id === log.tickerId; });
  var fx = Number(state.fxRate) || 1327.73;

  if (h) {
    var curP = getHoldingPrincipalKRW(h, fx);
    if (log.side === 'SELL') {
      h.qty = Number((h.qty + log.qty).toFixed(6));
      if (typeof log.deltaPrincipalKRW === 'number') h.principalKRW = Math.max(0, curP - log.deltaPrincipalKRW);
      if (log.cashCreditedId && Number(log.cashCreditedQty) > 0) {
        var cashH = state.holdings.find(function(c) { return c && c.id === log.cashCreditedId; });
        if (cashH) {
          var isUsdC = cashH.currency === 'USD';
          var nextCashQ = Math.max(0, Number(((Number(cashH.qty) || 0) - Number(log.cashCreditedQty)).toFixed(isUsdC ? 4 : 0)));
          cashH.qty = nextCashQ;
          cashH.principalKRW = Math.round(nextCashQ * (isUsdC ? fx : 1));
          resetCashMarkFields(cashH);
        }
      }
    } else {
      h.qty = Math.max(0, Number((h.qty - log.qty).toFixed(6)));
      if (typeof log.prevAvgBuyPrice === 'number' && log.prevAvgBuyPrice > 0) h.avgBuyPrice = log.prevAvgBuyPrice;
      if (typeof log.deltaPrincipalKRW === 'number') h.principalKRW = Math.max(0, curP - log.deltaPrincipalKRW);
      if (log.cashDeductedId && Number(log.cashDeductedQty) > 0) {
        var cashBuyH = state.holdings.find(function(c) { return c && c.id === log.cashDeductedId; });
        if (cashBuyH) {
          var isUsdB = cashBuyH.currency === 'USD';
          var restoredCashQ = Math.max(0, Number(((Number(cashBuyH.qty) || 0) + Number(log.cashDeductedQty)).toFixed(isUsdB ? 4 : 0)));
          cashBuyH.qty = restoredCashQ;
          cashBuyH.principalKRW = Math.round(restoredCashQ * (isUsdB ? fx : 1));
          resetCashMarkFields(cashBuyH);
        }
      }
    }
  }

  state.logs.splice(idx, 1);
  saveState();
  renderAll();
  showToast('체결 내역이 취소되었습니다');
}

function resetAllData() {
  if (!confirm('모든 데이터를 초기 상태로 되돌릴까요?')) return;
  state = JSON.parse(JSON.stringify(DEFAULT_STATE));
  ensureBucketsAndIndicators(state);
  saveState();
  renderAll();
  showToast('초기 상태로 리셋되었습니다');
}
