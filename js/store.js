var STORAGE_KEY = 'quant_rebalancer_1111_v56';
var CGT_BASIC_DEDUCTION_KRW = 2500000;
var CGT_TAX_RATE = 0.22;
var activeAccountFilter = 'ALL';
var activeTradeSide = 'BUY';
var selectedDividendMonth = null;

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
  'SOLAI반도체TOP2플러스': { symbol: '0167A0', name: 'SOL AI반도체TOP2플러스' },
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
  '411060': 'ACE KRX금현물', '452360': 'SOL 미국배당다우존스', '0167A0': 'SOL AI반도체TOP2플러스',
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
  fxRate: 1327.73, divTaxRate: 15.4, fearGreed: 50, cryptoFearGreed: 50, sellReturnThreshold: 25, stopLossThreshold: 15, todayBudgetMan: 50, budgetSourceMode: 'CASH',
  isaInitialBalanceKRW: 0, isaAnnualUsedKRW: 0, isaAnnualYear: new Date().getFullYear(), nasdaqDrawdownPct: 0,
  extPrices: {}, regularPrices: {},
  projYears: 5, projReturnPct: 8.0, projMonthlyAddMan: 50, projRealValueMode: false,
  projStep2AfterYear: 2, projStep2MonthlyMan: 150,
  goldKrw1g: null, goldSource: 'KRX 금(1g)', lastSync: null,
  priceSources: {}, charts: {}, techMeta: {}, customChartSymbols: [], customChartNames: {}, dailyHistory: [],
  dcaRules: [],
  buckets: JSON.parse(JSON.stringify(DEFAULT_BUCKETS)),
  holdings: [],
  indicators: {
    '금 현물/헤지': { rsi: 48, bb: 'mid' },
    '배당성장': { rsi: 46, bb: 'mid_low' },
    '커버드콜 인컴': { rsi: 51, bb: 'mid' },
    '나스닥 성장': { rsi: 54, bb: 'mid_high' }
  },
  logs: [],
  dividendLogs: [],
  dividendMeta: {},
  krFearGreed: 50,
  krSentiment: null,
  krFlows: {},
  krMarketMeta: {},
  fxDisparity20Pct: 0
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

function formatAccountBadgeText(item) {
  if (!item) return '일반계좌';
  var acctCat = getHoldingAccountCategory(item);
  var rawAcct = String(item.account || '').trim();
  if (!rawAcct || rawAcct === acctCat) return acctCat;

  var parts = rawAcct
    .split(/[·/|+]+/)
    .map(function(s) { return s.trim(); })
    .filter(Boolean);

  var cleaned = [];
  parts.forEach(function(part) {
    if (cleaned.indexOf(part) === -1) cleaned.push(part);
  });

  if (cleaned.indexOf(acctCat) === -1) cleaned.push(acctCat);
  return cleaned.length ? cleaned.join(' · ') : acctCat;
}

function isIsaAccountName(acct) {
  return resolveAccountCategory(acct) === '중개형 ISA';
}

function isTaxFreeAccount(acct) {
  var cat = resolveAccountCategory(acct);
  return cat === '중개형 ISA' || cat === '연금저축';
}

function buildEffectiveAccountLabel(accountType, customAccount) {
  var typeClean = resolveAccountCategory(accountType || '일반계좌');
  var customClean = String(customAccount || '').trim();
  if (!customClean) return typeClean;

  var parts = customClean
    .split(/[·/|+]+/)
    .map(function(s) { return s.trim(); })
    .filter(Boolean);

  var cleaned = [];
  parts.forEach(function(part) {
    var norm = resolveAccountCategory(part);
    if (norm === typeClean && part !== typeClean && parts.indexOf(typeClean) !== -1) return;
    if (cleaned.indexOf(part) === -1) cleaned.push(part);
  });

  if (cleaned.indexOf(typeClean) === -1) cleaned.push(typeClean);
  return cleaned.length ? cleaned.join(' · ') : typeClean;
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

function normalizeKoreanCodeInput(rawSym) {
  var u = String(rawSym || '').trim().toUpperCase().replace(/\.(KS|KQ)$/i, '');
  if (/^A(\d[0-9A-Z]{5})$/.test(u)) u = u.slice(1);
  return u;
}

function isKoreanCodePattern(rawSym) {
  var u = normalizeKoreanCodeInput(rawSym);
  return /^(\d[0-9A-Z]{5}|Q\d{6})$/.test(u);
}

function isDomesticKrwAssetLike(rawSym, rawName) {
  var sym = String(rawSym || '').trim().toUpperCase();
  if (sym === 'CASH_USD') return false;
  if (sym === 'CASH_KRW' || isPhysicalGoldSymbol(sym)) return true;
  if (isKoreanCodePattern(sym) || /\.(KS|KQ)$/i.test(sym)) return true;
  if (KNOWN_NAME_MAP[sym] && !isKoreanCodePattern(sym)) return false;
  var nm = String(rawName || '').trim();
  if (/^(SOL|TIGER|KODEX|ACE|RISE|PLUS|HANARO|KBSTAR|ARIRANG|KOSEF|TIMEFOLIO|WOORI|KOACT|WON|FOCUS|TREX|HK|마이티|히어로즈)\b/i.test(nm)) {
    return true;
  }
  return false;
}

function repairMismatchedKrwHolding(h, sRef, forceByServerKrw) {
  if (!h || typeof h !== 'object') return false;
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  if (isCashSymbol(symU) || h.currencyManual) return false;
  if (h.currency !== 'USD') return false;
  if (!forceByServerKrw && !isDomesticKrwAssetLike(symU, h.name)) return false;

  var fxRef = Number((sRef && sRef.fxRate) || (typeof state !== 'undefined' && state && state.fxRate)) || 1327.73;
  var qty = Math.max(0, Number(h.qty) || 0);
  var curPrice = Math.max(0, Number(h.price) || 0);
  var curAvg = Math.max(0, Number(h.avgBuyPrice) || 0);

  if (curPrice >= 500 && curAvg > 0 && curAvg < (curPrice / 200)) {
    curAvg = Math.round(curAvg * fxRef);
    h.avgBuyPrice = curAvg;
  }

  var unitCostKrw = curAvg > 0 ? curAvg : curPrice;
  var expectedPrinKrw = Math.round(qty * unitCostKrw);
  var prevPrinKrw = Math.max(0, Math.round(Number(h.principalKRW) || 0));

  if (isKoreanCodePattern(symU)) {
    h.symbol = normalizeKoreanCodeInput(symU);
  }
  h.currency = 'KRW';

  if (qty <= 0) {
    h.principalKRW = 0;
  } else if (expectedPrinKrw > 0 && (prevPrinKrw > expectedPrinKrw * 400 || prevPrinKrw === 0)) {
    h.principalKRW = expectedPrinKrw;
    var excessIsa = Math.max(0, prevPrinKrw - expectedPrinKrw);
    if (excessIsa > 1000 && sRef && isIsaAccountName(getHoldingAccountCategory(h))) {
      if (typeof sRef.isaAnnualUsedKRW === 'number' && sRef.isaAnnualUsedKRW > 0) {
        sRef.isaAnnualUsedKRW = Math.max(0, Math.round(sRef.isaAnnualUsedKRW - Math.min(sRef.isaAnnualUsedKRW, excessIsa)));
      }
      if (typeof sRef.isaInitialBalanceKRW === 'number' && sRef.isaInitialBalanceKRW > 0) {
        sRef.isaInitialBalanceKRW = Math.max(sRef.isaAnnualUsedKRW || 0, Math.round(sRef.isaInitialBalanceKRW - Math.min(sRef.isaInitialBalanceKRW, excessIsa)));
      }
    }
  }
  return true;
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
  var upperSym = compact.toUpperCase();
  if (isKoreanCodePattern(upperSym)) {
    upperSym = normalizeKoreanCodeInput(upperSym);
  }
  var isKnownSym = !!KNOWN_NAME_MAP[upperSym] || isKoreanCodePattern(upperSym);
  return { symbol: upperSym, name: KNOWN_NAME_MAP[upperSym] || upperSym, matchedKnown: isKnownSym };
}

async function lookupTickerFromSearch(queryText) {
  var q = String(queryText || '').trim();
  if (!q) return null;
  try {
    var res = await fetch('/api/market?action=search&q=' + encodeURIComponent(q) + '&t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return null;
    var data = await res.json();
    var items = (data && Array.isArray(data.items)) ? data.items : [];
    if (!items.length) return null;
    var exact = items.find(function(it) { return it.name && it.name.toLowerCase() === q.toLowerCase(); }) || items[0];
    if (exact && exact.code) {
      return { symbol: String(exact.code).toUpperCase(), name: exact.name || q, matchedKnown: true };
    }
  } catch (e) {}
  return null;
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

function getHoldingDividendTaxRate(holding, generalTaxRate) {
  var acctCat = getHoldingAccountCategory(holding);
  if (isTaxFreeAccount(acctCat)) return 0;
  if (holding && holding.currency === 'USD') return 15.0;
  return generalTaxRate;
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
    if (sym === 'CASH_USD' && typeof h.principalKRW === 'number' && isFinite(h.principalKRW) && h.principalKRW > 0 && qty > 0) {
      return Math.round(h.principalKRW);
    }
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

function clearCashChangeMarks(cashHolding) {
  if (!cashHolding) return;
  cashHolding.lastCashDeltaQty = 0;
  cashHolding.lastCashChangeText = '';
  cashHolding.lastCashChangeReason = '';
  cashHolding.lastCashWarningText = '';
  cashHolding.lastCashUpdatedAt = '';
  cashHolding.lastCashHighlightSeq = 0;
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
  if (typeof s.stopLossThreshold !== 'number' || isNaN(s.stopLossThreshold) || s.stopLossThreshold <= 0) s.stopLossThreshold = 15;
  if (typeof s.todayBudgetMan !== 'number' || isNaN(s.todayBudgetMan) || s.todayBudgetMan < 0) s.todayBudgetMan = 50;
  if (s.budgetSourceMode !== 'NEW') s.budgetSourceMode = 'CASH';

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
  if (!Array.isArray(s.dividendLogs)) s.dividendLogs = [];
  if (!s.dividendMeta || typeof s.dividendMeta !== 'object') s.dividendMeta = {};
  if (!s.techMeta || typeof s.techMeta !== 'object') s.techMeta = {};
  s.projRealValueMode = !!s.projRealValueMode;
  if (typeof s.krFearGreed !== 'number' || isNaN(s.krFearGreed)) s.krFearGreed = 50;
  if (!s.krFlows || typeof s.krFlows !== 'object') s.krFlows = {};
  if (!s.krMarketMeta || typeof s.krMarketMeta !== 'object') s.krMarketMeta = {};
  if (typeof s.fxDisparity20Pct !== 'number' || isNaN(s.fxDisparity20Pct)) s.fxDisparity20Pct = 0;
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
    repairMismatchedKrwHolding(h, s, false);
    if (isCashSymbol(symU)) {
      var cPrice = getCashUnitPrice(symU);
      var qNow = Number(h.qty) || 0;
      h.price = cPrice;
      h.avgBuyPrice = cPrice;
      h.divYield = 0;
      h.divFreq = 'none';
      if (qNow <= 0) {
        h.principalKRW = 0;
        clearCashChangeMarks(h);
      } else if (symU === 'CASH_USD') {
        if (typeof h.principalKRW !== 'number' || !isFinite(h.principalKRW) || h.principalKRW <= 0) {
          h.principalKRW = Math.round(qNow * cPrice * fx);
        }
      } else {
        h.principalKRW = Math.round(qNow * cPrice);
      }
    }
    if (!h.account) h.account = h.currency === 'USD' ? '일반계좌' : '중개형 ISA';
    h.accountCategory = resolveAccountCategory(h.accountCategory || h.account);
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
    if (!l) return;
    if (!l.side) l.side = 'BUY';
    if (!l.accountCategory) l.accountCategory = resolveAccountCategory(l.account || '일반계좌');
  });
}

function normalizeLoadedSnapshot(parsed) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.holdings)) return null;
  if (!parsed.priceSources) parsed.priceSources = {};
  if (!parsed.charts) parsed.charts = {};
  if (!parsed.techMeta || typeof parsed.techMeta !== 'object') parsed.techMeta = {};
  if (!Array.isArray(parsed.customChartSymbols)) parsed.customChartSymbols = [];
  if (!parsed.customChartNames) parsed.customChartNames = {};
  if (!Array.isArray(parsed.dailyHistory)) parsed.dailyHistory = [];
  if (!Array.isArray(parsed.dcaRules)) parsed.dcaRules = [];
  if (!Array.isArray(parsed.dividendLogs)) parsed.dividendLogs = [];
  if (!parsed.dividendMeta || typeof parsed.dividendMeta !== 'object') parsed.dividendMeta = {};
  if (!parsed.krFlows || typeof parsed.krFlows !== 'object') parsed.krFlows = {};
  if (!parsed.krMarketMeta || typeof parsed.krMarketMeta !== 'object') parsed.krMarketMeta = {};
  parsed.holdings.forEach(function(h) {
    if (!h.symbol) {
      h.symbol = h.id === 'GOLD' ? 'GOLD' : (h.id === 'SOL_SCHD' ? '452360' : (h.id === 'TIGER_CC' ? '441680' : h.id));
    }
  });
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

    var fallbackKeys = [
      'quant_rebalancer_1111_v55',
      'quant_rebalancer_1111_v54',
      'quant_rebalancer_1111_v53',
      'quant_rebalancer_1111_v52',
      'quant_rebalancer_1111_v51',
      'quant_rebalancer_1111_v50',
      'quant_rebalancer_1111_v48',
      'quant_rebalancer_1111_v47',
      'quant_rebalancer_1111_v46'
    ];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('quant_rebalancer') === 0 && k !== STORAGE_KEY && fallbackKeys.indexOf(k) === -1) {
        fallbackKeys.push(k);
      }
    }

    for (var j = 0; j < fallbackKeys.length; j++) {
      var oldRaw = localStorage.getItem(fallbackKeys[j]);
      if (!oldRaw) continue;
      var oldNorm = normalizeLoadedSnapshot(JSON.parse(oldRaw));
      if (oldNorm) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(oldNorm));
        return oldNorm;
      }
    }
  } catch (e) {}

  var fresh = JSON.parse(JSON.stringify(DEFAULT_STATE));
  ensureBucketsAndIndicators(fresh);
  return fresh;
}

var state = loadState();

function saveState() {
  try {
    if (!window._suppressLocalEditStamp && state && typeof state === 'object') {
      state.localEditedAt = new Date().toISOString();
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
}

function escapeHtml(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

var _appDialogState = null;

function closeAppDialog() {
  var modal = document.getElementById('appDialogModal');
  if (modal) modal.classList.remove('is-open');
  _appDialogState = null;
}

function openAppDialog(opts) {
  var options = opts || {};
  var modal = document.getElementById('appDialogModal');
  var card = document.getElementById('appDialogCard');
  var titleEl = document.getElementById('appDialogTitle');
  var msgEl = document.getElementById('appDialogMessage');
  var inpWrap = document.getElementById('appDialogInputWrap');
  var inpEl = document.getElementById('appDialogInput');
  var btnCancel = document.getElementById('btnAppDialogCancel');
  var btnConfirm = document.getElementById('btnAppDialogConfirm');

  if (!modal || !msgEl || !btnConfirm) {
    if (options.mode === 'prompt') {
      var res = prompt(options.message || '', options.defaultValue || '');
      if (res !== null && typeof options.onConfirm === 'function') options.onConfirm(res);
    } else {
      if (confirm(options.message || '') && typeof options.onConfirm === 'function') options.onConfirm(true);
    }
    return;
  }

  var isDanger = !!options.danger;
  var isPrompt = options.mode === 'prompt';
  if (card) card.style.borderTopColor = isDanger ? '#dc2626' : '#1d4ed8';
  if (titleEl) {
    titleEl.textContent = options.title || (isDanger ? '삭제·초기화 확인' : '확인');
    titleEl.style.color = isDanger ? '#b91c1c' : '#0f172a';
  }
  msgEl.textContent = options.message || '';
  if (inpWrap && inpEl) {
    inpWrap.style.display = isPrompt ? 'block' : 'none';
    inpEl.type = options.inputType || 'text';
    inpEl.placeholder = options.placeholder || '';
    inpEl.value = options.defaultValue != null ? String(options.defaultValue) : '';
  }
  if (btnCancel) btnCancel.textContent = options.cancelText || '취소';
  btnConfirm.textContent = options.confirmText || (isDanger ? '삭제' : '확인');
  btnConfirm.classList.toggle('btn-sell-mode', isDanger);

  _appDialogState = { isPrompt: isPrompt, onConfirm: options.onConfirm };
  modal.classList.add('is-open');
  if (isPrompt && inpEl) {
    setTimeout(function() { inpEl.focus(); inpEl.select(); }, 40);
  }
}

function openConfirmDialog(opts) {
  openAppDialog(Object.assign({}, opts, { mode: 'confirm' }));
}

function openPromptDialog(opts) {
  openAppDialog(Object.assign({}, opts, { mode: 'prompt' }));
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', function(e) {
    if (!e.target) return;
    if (e.target.closest('#btnAppDialogCancel') || e.target.id === 'appDialogModal') {
      closeAppDialog();
      return;
    }
    if (e.target.closest('#btnAppDialogConfirm')) {
      var st = _appDialogState;
      var inp = document.getElementById('appDialogInput');
      var val = st && st.isPrompt && inp ? inp.value : true;
      closeAppDialog();
      if (st && typeof st.onConfirm === 'function') st.onConfirm(val);
    }
  });
  document.addEventListener('keydown', function(e) {
    if (!_appDialogState) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeAppDialog();
    } else if (e.key === 'Enter' && _appDialogState.isPrompt) {
      e.preventDefault();
      var st = _appDialogState;
      var inp = document.getElementById('appDialogInput');
      var val = inp ? inp.value : '';
      closeAppDialog();
      if (st && typeof st.onConfirm === 'function') st.onConfirm(val);
    }
  });
}

function showErrorPopup(msg, titleText) {
  var modal = document.getElementById('errorAlertModal');
  var body = document.getElementById('errorAlertModalBody');
  var titleEl = document.getElementById('errorAlertModalTitle');
  if (!modal || !body) {
    alert(String(msg || '오류가 발생했습니다'));
    return;
  }
  if (titleEl) {
    titleEl.textContent = titleText || '⚠️ 확인이 필요합니다';
  }
  body.textContent = String(msg || '오류가 발생했습니다');
  modal.classList.add('is-open');
}

function isErrorLikeMessage(msg) {
  var s = String(msg || '');
  if (/(완료|반영되었습니다|적용되었습니다|복사되었습니다|저장되었습니다|복원되었습니다|업데이트되었습니다|변경되었습니다|삭제되었습니다|등록되었습니다|추가되었습니다|복귀되었습니다|전환되었습니다|채워졌습니다|취소되었습니다|재개되었습니다|일시정지되었습니다|단계:|미반영 적립 회차가 없습니다|적립 규칙이 없습니다|지급 종목이 없습니다|추천 버킷이 없습니다|내 주요 일정이 없습니다)/.test(s)) {
    return false;
  }
  return /(오류|실패|많이 매도할 수 없습니다|올바른 백업|올바른 포트폴리오|형식을 확인해|남겨두어야|인식할 수|인식하지|이미 존재|이미 같은 이름|8자 이상의 전용 키|먼저 종목을 추가|먼저 내 자산 탭에서 종목을 등록|수량과 체결 단가를 입력해|적립 금액을 입력해|배당금.*입력해|종목이름 또는 티커를 입력|백업 코드를 붙여넣어|1개 이상 선택해|유효한 종목이 없습니다|매수 가능 종목이 없습니다|유효한 매수 수량|현재가 확인 후 다시|0 이상의 숫자를 입력해|합칠 동일 종목|합치기 이력이 있는|차트 대상이 아닙니다|투자 자산군 버킷을 먼저 추가)/.test(s);
}

function showToast(msg, forceToastOnly) {
  var text = String(msg || '');
  if (!forceToastOnly && isErrorLikeMessage(text)) {
    showErrorPopup(text);
    return;
  }
  var t = document.getElementById('toast');
  if (!t) return;
  t.textContent = text;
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

function formatPctSmart(val) {
  var n = Number(val) || 0;
  return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
}

function getTotalAvailableCashKRW(fxRate) {
  var fx = Number(fxRate) || Number(state && state.fxRate) || 1327.73;
  return ((state && state.holdings) || []).reduce(function(sum, h) {
    if (!h) return sum;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    if (!isCashSymbol(sym)) return sum;
    var q = Math.max(0, Number(h.qty) || 0);
    return sum + q * (h.currency === 'USD' ? fx : 1);
  }, 0);
}

function preserveCashHoldingFields(h, fxNow) {
  if (!h) return;
  var sym = String(h.symbol || h.id || '').toUpperCase().trim();
  var cPrice = getCashUnitPrice(sym);
  var q = Math.max(0, Number(h.qty) || 0);
  h.price = cPrice;
  h.avgBuyPrice = cPrice;
  h.divYield = 0;
  h.divFreq = 'none';
  if (q <= 0) {
    h.principalKRW = 0;
  } else if (h.currency === 'USD' || sym === 'CASH_USD') {
    if (!(typeof h.principalKRW === 'number' && isFinite(h.principalKRW) && h.principalKRW > 0)) {
      h.principalKRW = Math.round(q * cPrice * (Number(fxNow) || 1327.73));
    }
  } else {
    h.principalKRW = Math.round(q * cPrice);
  }
}

function findCashHoldingCandidate(accountName, currencyCode, minNeedAmount, accountCategoryHint) {
  var acct = String(accountName || '일반계좌').trim() || '일반계좌';
  var compactAcct = acct.replace(/\s+/g, '');
  var targetCat = resolveAccountCategory(accountCategoryHint || acct);
  var isUsd = String(currencyCode || 'KRW').toUpperCase() === 'USD';
  var cashSym = isUsd ? 'CASH_USD' : 'CASH_KRW';
  var needAmt = Number(minNeedAmount) || 0;
  if (!isFinite(needAmt) || needAmt < 0) needAmt = 0;

  var exactNameCash = (state.holdings || []).find(function(item) {
    if (!item) return false;
    var s = String(item.symbol || item.id || '').toUpperCase().trim();
    var itemAcctCompact = String(item.account || '').trim().replace(/\s+/g, '');
    return s === cashSym && itemAcctCompact === compactAcct;
  });
  if (exactNameCash) {
    return { holding: exactNameCash, matchedAccountType: 'EXACT_NAME', isFallbackToGeneral: false, isUsd: isUsd };
  }

  var sameCategoryCash = (state.holdings || []).find(function(item) {
    if (!item) return false;
    var s = String(item.symbol || item.id || '').toUpperCase().trim();
    return s === cashSym && getHoldingAccountCategory(item) === targetCat;
  });
  if (sameCategoryCash) {
    return { holding: sameCategoryCash, matchedAccountType: 'SAME_CATEGORY', isFallbackToGeneral: false, isUsd: isUsd };
  }

  var generalCategoryCash = (state.holdings || []).find(function(item) {
    if (!item) return false;
    var s = String(item.symbol || item.id || '').toUpperCase().trim();
    return s === cashSym && getHoldingAccountCategory(item) === '일반계좌';
  });
  if (generalCategoryCash) {
    return { holding: generalCategoryCash, matchedAccountType: 'GENERAL_CATEGORY', isFallbackToGeneral: targetCat !== '일반계좌', isUsd: isUsd };
  }

  var anySameCurrencyCash = (state.holdings || []).find(function(item) {
    if (!item) return false;
    var s = String(item.symbol || item.id || '').toUpperCase().trim();
    return s === cashSym;
  });
  if (anySameCurrencyCash) {
    return { holding: anySameCurrencyCash, matchedAccountType: 'OTHER_SAME_CURRENCY', isFallbackToGeneral: targetCat !== '일반계좌', isUsd: isUsd };
  }

  return { holding: null, matchedAccountType: 'NONE', isFallbackToGeneral: false, isUsd: isUsd };
}

function findOrderedCashHoldings(accountName, targetCurrency, accountCategoryHint) {
  var acct = String(accountName || '일반계좌').trim() || '일반계좌';
  var compactAcct = acct.replace(/\s+/g, '');
  var targetCat = resolveAccountCategory(accountCategoryHint || acct);
  var isUsd = String(targetCurrency || 'KRW').toUpperCase() === 'USD';
  var cashSym = isUsd ? 'CASH_USD' : 'CASH_KRW';

  var candidates = (state.holdings || []).filter(function(item) {
    if (!item || (Number(item.qty) || 0) <= 0) return false;
    var s = String(item.symbol || item.id || '').toUpperCase().trim();
    if (s !== cashSym) return false;
    var itemCat = getHoldingAccountCategory(item);
    if (targetCat === '일반계좌') return itemCat === '일반계좌';
    return itemCat === targetCat || itemCat === '일반계좌';
  });

  function rankOf(item) {
    var itemAcctCompact = String(item.account || '').trim().replace(/\s+/g, '');
    if (itemAcctCompact === compactAcct) return 1;
    var itemCat = getHoldingAccountCategory(item);
    if (itemCat === targetCat) return 2;
    if (itemCat === '일반계좌') return 3;
    return 4;
  }

  return candidates.slice().sort(function(a, b) {
    var rDiff = rankOf(a) - rankOf(b);
    return rDiff !== 0 ? rDiff : ((Number(b.qty) || 0) - (Number(a.qty) || 0));
  });
}

function planCashDeduction(accountName, currencyCode, needUnitAmount, fxRate, accountCategoryHint) {
  var isUsdBuy = String(currencyCode || 'KRW').toUpperCase() === 'USD';
  var fx = Number(fxRate) || Number(state && state.fxRate) || 1327.73;
  if (!isFinite(fx) || fx <= 0) fx = 1327.73;
  var needNative = Math.max(0, Number(needUnitAmount) || 0);
  var remNative = needNative;
  var steps = [];

  var sameCurList = findOrderedCashHoldings(accountName, isUsdBuy ? 'USD' : 'KRW', accountCategoryHint);
  var krwFallbackList = isUsdBuy ? findOrderedCashHoldings(accountName, 'KRW', accountCategoryHint) : [];

  sameCurList.forEach(function(ch) {
    if (remNative <= (isUsdBuy ? 0.0001 : 0.5)) return;
    var avail = Math.max(0, Number(ch.qty) || 0);
    var take = Number(Math.min(avail, remNative).toFixed(isUsdBuy ? 4 : 0));
    if (take <= 0) return;
    steps.push({
      holding: ch,
      cashId: ch.id,
      currency: isUsdBuy ? 'USD' : 'KRW',
      isAutoFx: false,
      availBefore: avail,
      deductQty: take,
      remAfter: Math.max(0, Number((avail - take).toFixed(isUsdBuy ? 4 : 0))),
      coveredNative: take,
      krwEquiv: Math.round(take * (isUsdBuy ? fx : 1))
    });
    remNative = Math.max(0, remNative - take);
  });

  if (isUsdBuy && remNative > 0.005 && krwFallbackList.length) {
    var remNeedKRW = Math.round(remNative * fx);
    krwFallbackList.forEach(function(ch) {
      if (remNeedKRW <= 0) return;
      var availKrw = Math.max(0, Math.round(Number(ch.qty) || 0));
      var takeKrw = Math.min(availKrw, remNeedKRW);
      if (takeKrw <= 0) return;
      var coveredUsd = takeKrw / fx;
      steps.push({
        holding: ch,
        cashId: ch.id,
        currency: 'KRW',
        isAutoFx: true,
        availBefore: availKrw,
        deductQty: takeKrw,
        remAfter: Math.max(0, availKrw - takeKrw),
        coveredNative: coveredUsd,
        krwEquiv: takeKrw
      });
      remNeedKRW = Math.max(0, remNeedKRW - takeKrw);
      remNative = Math.max(0, remNative - coveredUsd);
    });
  }

  var totalSameAvail = sameCurList.reduce(function(s, c) { return s + (Number(c.qty) || 0); }, 0);
  var totalKrwFallbackAvail = krwFallbackList.reduce(function(s, c) { return s + (Number(c.qty) || 0); }, 0);
  var totalDeductedKrw = steps.reduce(function(s, st) { return s + st.krwEquiv; }, 0);
  var fullCover = needNative > 0 && remNative <= (isUsdBuy ? 0.01 : 1);
  var partialCover = needNative > 0 && steps.length > 0 && !fullCover;
  var usedAutoFxKrw = steps.some(function(st) { return st.isAutoFx; });

  return {
    isUsdBuy: isUsdBuy,
    fx: fx,
    hasHolding: sameCurList.length > 0 || krwFallbackList.length > 0,
    sameCurrencyAvail: totalSameAvail,
    krwFallbackAvail: totalKrwFallbackAvail,
    canDeduct: steps.length > 0,
    fullCover: fullCover,
    partialCover: partialCover,
    usedAutoFxKrw: usedAutoFxKrw,
    steps: steps,
    totalDeductedKrwEquiv: totalDeductedKrw,
    unfundedKrwEquiv: Math.max(0, Math.round(remNative * (isUsdBuy ? fx : 1)))
  };
}

function getMatchingCashHoldingStatus(accountName, currencyCode, needUnitAmount, accountCategoryHint) {
  var fx = Number(state && state.fxRate) || 1327.73;
  var plan = planCashDeduction(accountName, currencyCode, needUnitAmount, fx, accountCategoryHint);
  var firstStep = plan.steps[0] || null;
  return {
    hasHolding: plan.hasHolding,
    canDeduct: plan.canDeduct,
    fullCover: plan.fullCover,
    partialCover: plan.partialCover,
    usedAutoFxKrw: plan.usedAutoFxKrw,
    availableQty: plan.sameCurrencyAvail,
    krwFallbackAvail: plan.krwFallbackAvail,
    remainingQty: firstStep ? firstStep.remAfter : plan.sameCurrencyAvail,
    totalDeductedKrwEquiv: plan.totalDeductedKrwEquiv,
    unfundedKrwEquiv: plan.unfundedKrwEquiv,
    steps: plan.steps,
    isUsd: plan.isUsdBuy
  };
}

function markCashHoldingChanged(cashHolding, deltaSignedQty, isUsd, reasonText, warningText) {
  if (!cashHolding) return;
  var q = Number(deltaSignedQty) || 0;
  if (!isFinite(q) || q === 0) return;
  var now = new Date();
  var timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  var signPrefix = q > 0 ? '+' : '-';
  var absText = formatCashShortAmt(Math.abs(q), isUsd);
  cashHolding.lastCashDeltaQty = Number(q.toFixed(isUsd ? 4 : 0));
  cashHolding.lastCashChangeText = signPrefix + absText;
  cashHolding.lastCashChangeReason = reasonText || '';
  cashHolding.lastCashWarningText = warningText || '';
  cashHolding.lastCashUpdatedAt = timeStr;
  cashHolding.lastCashHighlightSeq = Date.now() + Math.floor(Math.random() * 1000);
}

function clearHoldingTradeMarks(holding) {
  if (!holding) return;
  holding.lastTradeDeltaQty = 0;
  holding.lastTradeChangeText = '';
  holding.lastTradeChangeReason = '';
  holding.lastTradeUpdatedAt = '';
}

function markHoldingTradeChanged(holding, deltaSignedQty, reasonText) {
  if (!holding) return;
  var q = Number(deltaSignedQty) || 0;
  if (!isFinite(q) || Math.abs(q) < 1e-9) return;
  var now = new Date();
  var timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  var signPrefix = q > 0 ? '+' : '-';
  var absVal = Math.abs(q);
  var qtyStr = Number.isInteger(absVal)
    ? absVal.toLocaleString('ko-KR')
    : Number(absVal.toFixed(4)).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
  var unitLbl = getHoldingUnitLabel(holding);
  holding.lastTradeDeltaQty = Number(q.toFixed(6));
  holding.lastTradeChangeText = signPrefix + qtyStr + unitLbl;
  holding.lastTradeChangeReason = reasonText || (q > 0 ? '매수 반영' : '매도 반영');
  holding.lastTradeUpdatedAt = timeStr;
}

function getAutoConnectedPrice(h) {
  var sym = String(h.symbol || h.id || '').toUpperCase().trim();
  if (isCashSymbol(sym)) return getCashUnitPrice(sym);
  if (isPhysicalGoldSymbol(sym)) {
    return getLiveGoldKrw1g() || Number(h.price) || 0;
  }
  var ext = state.extPrices && (state.extPrices[sym] || state.extPrices[h.id]);
  if (typeof ext === 'number' && ext > 0) return ext;
  var reg = (state.regularPrices && (state.regularPrices[sym] || state.regularPrices[h.id])) || Number(h.price) || 0;
  return reg > 0 ? reg : (Number(h.price) || 0);
}

function isExtendedConnectedForHolding(h) {
  var sym = String(h.symbol || h.id || '').toUpperCase().trim();
  if (isPhysicalGoldSymbol(sym) || isCashSymbol(sym)) return false;
  var ext = state.extPrices && (state.extPrices[sym] || state.extPrices[h.id]);
  return typeof ext === 'number' && ext > 0;
}

function resolvePreferredCashBucketKey(fallbackBucketKey) {
  var buckets = (typeof state !== 'undefined' && state && Array.isArray(state.buckets)) ? state.buckets : [];
  var cashBucket = buckets.find(function(b) {
    return b && /현금|예수금|대기|cash/i.test(String(b.key || ''));
  });
  if (cashBucket && cashBucket.key) return cashBucket.key;
  if (fallbackBucketKey && buckets.some(function(b) { return b && b.key === fallbackBucketKey; })) {
    return fallbackBucketKey;
  }
  return (buckets[0] && buckets[0].key) || fallbackBucketKey || '현금';
}

function creditProceedsToCashHolding(accountName, currencyCode, proceedsUnitAmount, fallbackBucketKey, fxRate, sourceAssetName, accountCategoryHint) {
  var addUnitAmt = Number(proceedsUnitAmount) || 0;
  if (!isFinite(addUnitAmt) || addUnitAmt <= 0) return null;

  var acct = String(accountName || '일반계좌').trim() || '일반계좌';
  var targetCat = resolveAccountCategory(accountCategoryHint || acct);
  var isUsd = String(currencyCode || 'KRW').toUpperCase() === 'USD';
  var cashSym = isUsd ? 'CASH_USD' : 'CASH_KRW';
  var cashName = isUsd ? '달러 현금 (USD)' : '원화 현금 (KRW)';
  var fx = Number(fxRate) || Number(state.fxRate) || 1327.73;
  var addQty = Number(addUnitAmt.toFixed(isUsd ? 4 : 0));
  if (!isFinite(addQty) || addQty <= 0) return null;

  var addPrincipalKRW = Math.round(addQty * (isUsd ? fx : 1));
  var targetBucket = resolvePreferredCashBucketKey(fallbackBucketKey);
  var found = findCashHoldingCandidate(acct, currencyCode, 0, targetCat);
  var targetCashHolding = found.holding;

  var missingIsaCashWarning = '';

  if (targetCashHolding) {
    var prevQ = Number(targetCashHolding.qty) || 0;
    var prevCashPrin = isUsd ? getHoldingPrincipalKRW(targetCashHolding, fx) : Math.round(prevQ);
    var nextQ = Number((prevQ + addQty).toFixed(isUsd ? 4 : 0));
    targetCashHolding.qty = nextQ;
    targetCashHolding.currency = isUsd ? 'USD' : 'KRW';
    targetCashHolding.price = 1;
    targetCashHolding.avgBuyPrice = 1;
    targetCashHolding.divYield = 0;
    targetCashHolding.divFreq = 'none';
    targetCashHolding.accountCategory = getHoldingAccountCategory(targetCashHolding);
    if (!targetCashHolding.bucket) targetCashHolding.bucket = targetBucket;
    targetCashHolding.principalKRW = isUsd ? Math.round(prevCashPrin + addPrincipalKRW) : Math.round(nextQ);
    var reasonLabel = sourceAssetName ? (/배당$/.test(String(sourceAssetName).trim()) ? (sourceAssetName + ' 합산') : (sourceAssetName + ' 매도 합산')) : '매도 대금 합산';
    markCashHoldingChanged(targetCashHolding, addQty, isUsd, reasonLabel, missingIsaCashWarning);
    return { cashId: targetCashHolding.id, addedQty: addQty, addedPrincipalKRW: addPrincipalKRW, currency: isUsd ? 'USD' : 'KRW', bucket: targetCashHolding.bucket, name: targetCashHolding.name || cashName };
  }

  var createdAcct = (acct && acct !== targetCat) ? formatAccountBadgeText({ account: acct, accountCategory: targetCat }) : targetCat;
  var newId = 'CASH_' + cashSym + '_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  var newCashObj = {
    id: newId, symbol: cashSym, name: cashName, bucket: targetBucket,
    account: createdAcct, accountCategory: resolveAccountCategory(createdAcct),
    currency: isUsd ? 'USD' : 'KRW', qty: addQty, price: 1, avgBuyPrice: 1,
    principalKRW: addPrincipalKRW, divYield: 0, divFreq: 'none', builtIn: false
  };
  var newReasonLabel = sourceAssetName ? (/배당$/.test(String(sourceAssetName).trim()) ? (sourceAssetName + ' 합산') : (sourceAssetName + ' 매도 합산')) : '매도 대금 합산';
  markCashHoldingChanged(newCashObj, addQty, isUsd, newReasonLabel, missingIsaCashWarning);
  state.holdings.push(newCashObj);
  return { cashId: newId, addedQty: addQty, addedPrincipalKRW: addPrincipalKRW, currency: isUsd ? 'USD' : 'KRW', bucket: targetBucket, name: cashName };
}

function deductCashForBuyHolding(accountName, currencyCode, buyUnitAmount, fxRate, targetAssetName, accountCategoryHint) {
  var plan = planCashDeduction(accountName, currencyCode, buyUnitAmount, fxRate, accountCategoryHint);
  if (!plan.steps.length) return null;

  var fx = plan.fx;
  var deductions = [];
  var summaryParts = [];

  plan.steps.forEach(function(st) {
    var targetCash = st.holding;
    var isUsdCash = st.currency === 'USD';
    var curCashQty = Math.max(0, Number(targetCash.qty) || 0);
    if (curCashQty <= 0 || st.deductQty <= 0) return;

    var prevCashPrin = isUsdCash ? getHoldingPrincipalKRW(targetCash, fx) : Math.round(curCashQty);
    var deductedPrinKRW = isUsdCash
      ? Math.round(prevCashPrin * Math.min(1, st.deductQty / curCashQty))
      : Math.round(st.deductQty);
    var nextCashQty = Math.max(0, Number((curCashQty - st.deductQty).toFixed(isUsdCash ? 4 : 0)));

    targetCash.qty = nextCashQty;
    targetCash.currency = isUsdCash ? 'USD' : 'KRW';
    targetCash.price = 1;
    targetCash.avgBuyPrice = 1;
    targetCash.divYield = 0;
    targetCash.divFreq = 'none';
    targetCash.principalKRW = nextCashQty <= 0
      ? 0
      : (isUsdCash ? Math.max(0, Math.round(prevCashPrin - deductedPrinKRW)) : Math.round(nextCashQty));

    var reasonTxt = (targetAssetName ? targetAssetName + ' ' : '') + (st.isAutoFx ? '원화환전 매수 차감' : '매수 차감');
    if (nextCashQty <= 0) clearCashChangeMarks(targetCash);
    else markCashHoldingChanged(targetCash, -st.deductQty, isUsdCash, reasonTxt, '');

    deductions.push({
      cashId: targetCash.id,
      currency: st.currency,
      isAutoFx: !!st.isAutoFx,
      deductedQty: st.deductQty,
      deductedPrincipalKRW: deductedPrinKRW,
      remainingQty: nextCashQty,
      name: targetCash.name || (isUsdCash ? '달러 현금 (USD)' : '원화 현금 (KRW)')
    });

    summaryParts.push((st.isAutoFx ? '원화환전 -' : '-') + formatCashShortAmt(st.deductQty, isUsdCash));
  });

  if (!deductions.length) return null;
  var first = deductions[0];
  return {
    cashId: first.cashId,
    deductedQty: first.deductedQty,
    deductedPrincipalKRW: first.deductedPrincipalKRW,
    remainingQty: first.remainingQty,
    currency: first.currency,
    usedAutoFxKrw: plan.usedAutoFxKrw,
    partialCover: plan.partialCover,
    totalDeductedKrwEquiv: plan.totalDeductedKrwEquiv,
    unfundedKrwEquiv: plan.unfundedKrwEquiv,
    summaryText: summaryParts.join(' + '),
    deductions: deductions
  };
}

function mergeSameSymbolHoldings(symbolKey) {
  var targetSym = String(symbolKey || '').toUpperCase().trim();
  if (!targetSym) return;
  var matched = state.holdings.filter(function(h) {
    return String(h.symbol || h.id || '').toUpperCase().trim() === targetSym;
  });
  if (matched.length < 2) { showToast('합칠 동일 종목이 2개 이상 필요합니다'); return; }

  var primary = matched[0];
  var fx = Number(state.fxRate) || 1327.73;
  var totalQty = 0, totalPrincipalKRW = 0, weightedCostSum = 0;
  var acctNames = [], snapshotItems = [];

  matched.forEach(function(item) {
    var q = Number(item.qty) || 0;
    var avg = isCashSymbol(targetSym) ? getCashUnitPrice(targetSym) : (Number(item.avgBuyPrice) || Number(item.price) || 0);
    var pVal = getHoldingPrincipalKRW(item, fx);
    totalQty += q;
    weightedCostSum += q * avg;
    totalPrincipalKRW += pVal;
    var a = item.account || getHoldingAccountCategory(item);
    if (acctNames.indexOf(a) === -1) acctNames.push(a);

    snapshotItems.push({
      id: item.id, account: a, accountCategory: getHoldingAccountCategory(item), bucket: item.bucket, qty: q,
      avgBuyPrice: avg, principalKRW: pVal,
      divYield: typeof item.divYield === 'number' ? item.divYield : 0,
      divFreq: item.divFreq || 'quarterly'
    });
  });

  primary.qty = Number(totalQty.toFixed(6));
  primary.avgBuyPrice = isCashSymbol(targetSym)
    ? getCashUnitPrice(targetSym)
    : (totalQty > 0 ? Number((weightedCostSum / totalQty).toFixed(4)) : Number(primary.price) || 0);
  primary.principalKRW = Math.round(totalPrincipalKRW);
  primary.splitSnapshot = snapshotItems;
  if (acctNames.length > 1) primary.account = acctNames.join('+');

  var secondaryIds = matched.slice(1).map(function(x) { return x.id; });
  state.holdings = state.holdings.filter(function(h) { return secondaryIds.indexOf(h.id) === -1; });
  state.logs.forEach(function(l) { if (l && secondaryIds.indexOf(l.tickerId) !== -1) l.tickerId = primary.id; });
  state.dcaRules.forEach(function(r) { if (r && secondaryIds.indexOf(r.tickerId) !== -1) r.tickerId = primary.id; });

  saveState(); populateTradeSelect(); renderAll();
  showToast(primary.name + ' ' + matched.length + '개 계좌 항목이 합쳐졌습니다');
}

function splitMergedHolding(holdingId) {
  var idx = state.holdings.findIndex(function(h) { return h.id === holdingId; });
  if (idx === -1) return;
  var target = state.holdings[idx];
  var snapList = Array.isArray(target.splitSnapshot) ? target.splitSnapshot : [];
  if (!snapList.length) { showToast('합치기 이력이 있는 항목만 원래 계좌별로 분리할 수 있습니다'); return; }

  var fx = Number(state.fxRate) || 1327.73;
  var snapTotalQty = snapList.reduce(function(s, it) { return s + (Number(it.qty) || 0); }, 0);
  var curQty = Number(target.qty) || 0;
  var curPrincipal = getHoldingPrincipalKRW(target, fx);
  var ratio = snapTotalQty > 0 ? (curQty / snapTotalQty) : 1;

  var restored = snapList.map(function(part, pIdx) {
    var partQty = Number(((Number(part.qty) || 0) * ratio).toFixed(6));
    var partPrincipal = snapTotalQty > 0
      ? Math.round(curPrincipal * ((Number(part.qty) || 0) / snapTotalQty))
      : (Number(part.principalKRW) || 0);
    return {
      id: part.id || (target.id + '_SPLIT_' + pIdx + '_' + Date.now()),
      symbol: target.symbol, name: target.name, bucket: part.bucket || target.bucket,
      account: part.account || '일반계좌', accountCategory: part.accountCategory || resolveAccountCategory(part.account || '일반계좌'), currency: target.currency,
      qty: partQty, price: target.price,
      avgBuyPrice: Number(part.avgBuyPrice) || Number(target.avgBuyPrice) || Number(target.price) || 0,
      principalKRW: partPrincipal,
      divYield: typeof part.divYield === 'number' ? part.divYield : target.divYield,
      divFreq: part.divFreq || target.divFreq,
      builtIn: false
    };
  });

  restored[0].id = target.id;
  var secondaryIds = snapList.slice(1).map(function(x) { return x.id; }).filter(Boolean);
  state.logs.forEach(function(l) { if (l && secondaryIds.indexOf(l.tickerId) !== -1) l.tickerId = restored[0].id; });
  state.dcaRules.forEach(function(r) { if (r && secondaryIds.indexOf(r.tickerId) !== -1) r.tickerId = restored[0].id; });

  state.holdings.splice.apply(state.holdings, [idx, 1].concat(restored));
  saveState(); populateTradeSelect(); renderAll();
  showToast(target.name + ' 항목이 ' + restored.length + '개 계좌로 분리되었습니다');
}

function parseLocalYmd(ymdStr) {
  var parts = String(ymdStr || '').split('-');
  if (parts.length !== 3) return null;
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function normalizeDcaFrequency(freq) {
  if (freq === 'weekly' || freq === 'monthly' || freq === 'daily') return freq;
  return 'daily';
}

function getDcaFrequencyLabel(rule) {
  var freq = normalizeDcaFrequency(rule && rule.frequency);
  if (freq === 'weekly') {
    var wd = Number(rule && rule.weekday);
    if (isNaN(wd) || wd < 0 || wd > 6) wd = 1;
    return '매주 ' + DCA_WEEKDAY_LABELS[wd];
  }
  if (freq === 'monthly') {
    var md = Number(rule && rule.monthDay);
    if (isNaN(md) || md < 1 || md > 28) md = 1;
    return '매월 ' + md + '일';
  }
  return '평일 매일';
}

function countDueDcaOccurrences(rule, lastAppliedYmd, todayYmd) {
  var start = parseLocalYmd(lastAppliedYmd);
  var end = parseLocalYmd(todayYmd);
  if (!start || !end || end <= start) return 0;

  var freq = normalizeDcaFrequency(rule && rule.frequency);
  var targetWeekday = Number(rule && rule.weekday);
  if (isNaN(targetWeekday) || targetWeekday < 0 || targetWeekday > 6) targetWeekday = 1;

  var targetMonthDay = Number(rule && rule.monthDay);
  if (isNaN(targetMonthDay) || targetMonthDay < 1 || targetMonthDay > 28) targetMonthDay = 1;

  var cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  var count = 0;
  var guard = 0;

  while (cur < end && guard < 730) {
    cur.setDate(cur.getDate() + 1);
    guard++;
    var dayOfWeek = cur.getDay();
    var dayOfMonth = cur.getDate();

    if (freq === 'daily') {
      if (dayOfWeek !== 0 && dayOfWeek !== 6) count++;
    } else if (freq === 'weekly') {
      if (dayOfWeek === targetWeekday) count++;
    } else if (freq === 'monthly') {
      if (dayOfMonth === targetMonthDay) count++;
    }
  }
  return count;
}

function executeDcaForRule(rule, occurrencesCount, customLabel) {
  if (!rule || occurrencesCount <= 0) return false;
  var h = state.holdings.find(function(x) { return x.id === rule.tickerId; });
  if (!h) return false;
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var unitPrice = isCashSymbol(symU) ? getCashUnitPrice(symU) : (Number(h.price) || 0);
  if (unitPrice <= 0) return false;
  var fx = Number(state.fxRate) || 1327.73;
  var unitAmt = Number(rule.amount) || 0;
  if (unitAmt <= 0) return false;

  var totalAmt = unitAmt * occurrencesCount;
  var addedQty = 0, addedPrincipalKRW = 0;
  if (h.currency === 'USD') {
    var totalUsd = rule.currency === 'USD' ? totalAmt : (totalAmt / fx);
    addedQty = Number((totalUsd / unitPrice).toFixed(6));
    addedPrincipalKRW = rule.currency === 'KRW' ? Math.round(totalAmt) : Math.round(totalUsd * fx);
  } else {
    var totalKrw = rule.currency === 'KRW' ? totalAmt : (totalAmt * fx);
    addedQty = Number((totalKrw / unitPrice).toFixed(6));
    addedPrincipalKRW = Math.round(totalKrw);
  }
  if (addedQty <= 0) return false;

  var prevQty = Number(h.qty) || 0;
  var prevAvg = Number(h.avgBuyPrice) || unitPrice;
  var prevPrincipal = getHoldingPrincipalKRW(h, fx);
  var nextQty = Number((prevQty + addedQty).toFixed(6));
  h.qty = nextQty;
  h.avgBuyPrice = isCashSymbol(symU)
    ? unitPrice
    : Number((nextQty > 0 ? ((prevQty * prevAvg + addedQty * unitPrice) / nextQty) : unitPrice).toFixed(4));
  var acctCatDca = getHoldingAccountCategory(h);
  var dcaCashDeduct = (!isCashSymbol(symU) && rule.useCash !== false)
    ? deductCashForBuyHolding(h.account || acctCatDca, h.currency || 'KRW', addedQty * unitPrice, fx, h.name + ' 자동적립', acctCatDca)
    : null;
  h.principalKRW = prevPrincipal + addedPrincipalKRW;
  var dcaFreqLblForMark = getDcaFrequencyLabel(rule);
  if (isCashSymbol(symU)) markCashHoldingChanged(h, addedQty, h.currency === 'USD', '자동적립 (' + dcaFreqLblForMark + ')', '');
  else markHoldingTradeChanged(h, addedQty, '자동적립 (' + dcaFreqLblForMark + ')');

  var isIsaTrade = isIsaAccountName(getHoldingAccountCategory(h));
  var prevIsaBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
  if (isIsaTrade) adjustAnnualIsaDeposit(addedPrincipalKRW);
  var nextIsaBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
  var isaBalDelta = isIsaTrade ? Math.max(0, nextIsaBal - prevIsaBal) : 0;

  var now = new Date();
  var dateStr = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  var amtLabel = rule.currency === 'USD'
    ? '$' + unitAmt.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : Math.round(unitAmt).toLocaleString('ko-KR') + '원';
  var freqLabel = getDcaFrequencyLabel(rule);

  state.logs.unshift({
    logId: Date.now() + Math.floor(Math.random() * 1000), side: 'BUY', year: now.getFullYear(),
    date: dateStr + ' (' + (customLabel || ('자동적립 ' + freqLabel + ' ' + occurrencesCount + '회 · 회당 ' + amtLabel)) + ')',
    tickerId: h.id, name: h.name, account: h.account || '일반계좌', accountCategory: getHoldingAccountCategory(h), currency: h.currency,
    qty: addedQty, price: unitPrice, prevAvgBuyPrice: prevAvg, deltaPrincipalKRW: addedPrincipalKRW,
    isaAnnualAddedKRW: isIsaTrade ? addedPrincipalKRW : 0,
    isaInitialBalanceAddedKRW: isaBalDelta,
    cashDeductedId: dcaCashDeduct ? dcaCashDeduct.cashId : null,
    cashDeductedQty: dcaCashDeduct ? dcaCashDeduct.deductedQty : 0,
    cashDeductedPrincipalKRW: dcaCashDeduct ? dcaCashDeduct.deductedPrincipalKRW : 0,
    cashDeductSummary: dcaCashDeduct ? dcaCashDeduct.summaryText : '',
    cashDeductions: dcaCashDeduct ? dcaCashDeduct.deductions : []
  });
  return true;
}

function processScheduledDca(manualNotify) {
  ensureBucketsAndIndicators(state);
  if (!state.dcaRules.length) {
    if (manualNotify) showToast('등록된 자동 적립 규칙이 없습니다');
    return 0;
  }
  var todayStr = getTodayDateStr();
  var appliedRulesCount = 0, totalOccurrencesApplied = 0;

  state.dcaRules.forEach(function(rule) {
    if (!rule || rule.paused) return;
    rule.frequency = normalizeDcaFrequency(rule.frequency);
    if (!rule.lastAppliedDate) { rule.lastAppliedDate = todayStr; return; }
    var dueCount = countDueDcaOccurrences(rule, rule.lastAppliedDate, todayStr);
    if (dueCount > 0 && executeDcaForRule(rule, dueCount)) {
      rule.lastAppliedDate = todayStr;
      appliedRulesCount++;
      totalOccurrencesApplied += dueCount;
    }
  });

  if (appliedRulesCount > 0) {
    saveState(); populateTradeSelect(); renderAll();
    showToast('자동 적립 ' + appliedRulesCount + '건(' + totalOccurrencesApplied + '회분)이 반영되었습니다');
  } else if (manualNotify) {
    showToast('새로 정산할 미반영 적립 회차가 없습니다');
  }
  return appliedRulesCount;
}

function addDcaRule() {
  var sel = document.getElementById('dcaTickerSelect');
  var freqSel = document.getElementById('dcaFrequencySelect');
  var wdSel = document.getElementById('dcaWeekdaySelect');
  var mdInp = document.getElementById('dcaMonthDayInput');
  var curSel = document.getElementById('dcaCurrencySelect');
  var amtInp = document.getElementById('dcaAmountInput');

  var tickerId = sel ? sel.value : '';
  var frequency = normalizeDcaFrequency(freqSel ? freqSel.value : 'daily');
  var weekday = wdSel ? parseInt(wdSel.value, 10) : 1;
  if (isNaN(weekday) || weekday < 0 || weekday > 6) weekday = 1;
  var monthDay = mdInp ? parseInt(mdInp.value, 10) : 1;
  if (isNaN(monthDay) || monthDay < 1 || monthDay > 28) monthDay = 1;

  var currency = curSel ? curSel.value : 'KRW';
  var amount = amtInp ? parseFloat(amtInp.value) : 0;
  var useCashChk = document.getElementById('dcaUseCashToggle');
  var useCashVal = !useCashChk || !!useCashChk.checked;

  if (!tickerId) { showToast('먼저 내 자산 탭에서 종목을 등록해 주세요'); return; }
  if (!amount || isNaN(amount) || amount <= 0) { showToast('적립 금액을 입력해 주세요'); return; }
  var h = state.holdings.find(function(x) { return x.id === tickerId; });
  if (!h) return;

  var todayStr = getTodayDateStr();
  var existing = state.dcaRules.find(function(r) { return r.tickerId === tickerId; });
  if (existing) {
    existing.frequency = frequency;
    existing.weekday = weekday;
    existing.monthDay = monthDay;
    existing.currency = currency;
    existing.amount = amount;
    existing.useCash = useCashVal;
    existing.paused = false;
    existing.lastAppliedDate = todayStr;
  } else {
    state.dcaRules.push({
      ruleId: 'DCA_' + Date.now(),
      tickerId: tickerId,
      name: h.name,
      frequency: frequency,
      weekday: weekday,
      monthDay: monthDay,
      currency: currency,
      amount: amount,
      useCash: useCashVal,
      paused: false,
      lastAppliedDate: todayStr
    });
  }
  if (amtInp) amtInp.value = '';
  saveState(); renderDcaRules();
  showToast(h.name + ' 자동 적립 규칙이 등록되었습니다');
}

function toggleDcaRulePause(ruleId) {
  var r = state.dcaRules.find(function(x) { return x.ruleId === ruleId; });
  if (!r) return;
  r.paused = !r.paused;
  if (!r.paused) r.lastAppliedDate = getTodayDateStr();
  saveState(); renderDcaRules();
  showToast(r.paused ? '자동 적립이 일시정지되었습니다' : '자동 적립이 재개되었습니다');
}

function runSingleDcaToday(ruleId) {
  var r = state.dcaRules.find(function(x) { return x.ruleId === ruleId; });
  if (!r) return;
  var label = getDcaFrequencyLabel(r) + ' 1회 즉시반영';
  if (executeDcaForRule(r, 1, label)) {
    r.lastAppliedDate = getTodayDateStr();
    saveState(); populateTradeSelect(); renderAll();
    showToast(r.name + ' 1회 적립이 즉시 반영되었습니다');
  } else {
    showToast('현재가 확인 후 다시 시도해 주세요');
  }
}

function deleteDcaRule(ruleId) {
  state.dcaRules = state.dcaRules.filter(function(x) { return x.ruleId !== ruleId; });
  saveState(); renderDcaRules();
  showToast('자동 적립 규칙이 삭제되었습니다');
}

function renderDcaRules() {
  var listEl = document.getElementById('dcaRuleList');
  if (!listEl) return;
  if (!state.dcaRules.length) {
    listEl.innerHTML = '<div class="empty-state">등록된 자동 적립 규칙이 없습니다.</div>';
    return;
  }
  var fx = Number(state.fxRate) || 1327.73;
  listEl.innerHTML = state.dcaRules.map(function(r) {
    var h = state.holdings.find(function(x) { return x.id === r.tickerId; });
    var title = h ? (h.name + ' (' + formatAccountBadgeText(h) + ')') : (r.name || '삭제된 종목');
    var badge = r.currency === 'USD' ? '<span class="dca-badge-usd">USD 정액</span>' : '<span class="dca-badge-krw">KRW 정액</span>';
    var freqText = getDcaFrequencyLabel(r);
    var amtTxt = r.currency === 'USD'
      ? '$' + Number(r.amount).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' (약 ' + Math.round(Number(r.amount) * fx).toLocaleString('ko-KR') + '원)'
      : Math.round(Number(r.amount)).toLocaleString('ko-KR') + '원';
    return '<div class="dca-rule-row' + (r.paused ? ' is-paused' : '') + '"><div><div>' + badge + '<b>' + title + '</b> · ' + freqText + ' <b>' + amtTxt + '</b></div><div style="font-size:0.68rem; color:#64748b; margin-top:2px;">최근 기준일: ' + (r.lastAppliedDate || '-') + (r.paused ? ' · 일시정지됨' : ' · 도래 회차 자동 합산') + (r.useCash !== false ? ' · 현금차감' : ' · 외부자금') + '</div></div><div class="dca-actions"><button type="button" class="quick-pick-btn" data-dcarun="' + r.ruleId + '">1회 반영</button><button type="button" class="btn-ghost" style="padding:3px 7px; font-size:0.69rem;" data-dcapause="' + r.ruleId + '">' + (r.paused ? '재개' : '정지') + '</button><button type="button" class="btn-del-sm" data-dcadel="' + r.ruleId + '">삭제</button></div></div>';
  }).join('');
}

function addCustomBucket() {
  ensureBucketsAndIndicators(state);
  var nameInp = document.getElementById('newBucketName');
  var tickerInp = document.getElementById('newBucketTicker');
  var key = (nameInp && nameInp.value ? nameInp.value : '').trim();
  if (!key) { showToast('추가할 자산군 이름을 입력하세요'); return; }
  if (state.buckets.some(function(b) { return b.key === key; })) { showToast('이미 존재하는 자산군 이름입니다'); return; }
  var mainTicker = (tickerInp && tickerInp.value ? tickerInp.value : '').trim() || key;
  var color = BUCKET_PALETTE[state.buckets.length % BUCKET_PALETTE.length];
  var nextCount = state.buckets.length + 1;
  var eqPct = getEqualTargetPct(nextCount);
  state.buckets.forEach(function(b) { b.targetPct = eqPct; });
  state.buckets.push({ key: key, color: color, mainTicker: mainTicker, targetPct: Number((100 - eqPct * state.buckets.length).toFixed(1)) || eqPct });
  if (!state.indicators[key]) state.indicators[key] = { rsi: 50, bb: 'mid' };
  if (nameInp) nameInp.value = '';
  if (tickerInp) tickerInp.value = '';
  saveState(); populateBucketSelect(); renderAll();
  showToast('"' + key + '" 자산군이 추가되었습니다');
}

function removeBucket(bucketKey) {
  ensureBucketsAndIndicators(state);
  if (state.buckets.length <= 1) { showToast('최소 1개 자산군은 남겨두어야 합니다'); return; }
  var targetIdx = state.buckets.findIndex(function(b) { return b.key === bucketKey; });
  if (targetIdx === -1) return;
  var removed = state.buckets[targetIdx];
  openConfirmDialog({
    title: '버킷 삭제',
    message: '"' + removed.key + '" 자산군을 삭제할까요?\n소속 종목은 첫 번째 남은 자산군으로 이동합니다.',
    confirmText: '삭제',
    danger: true,
    onConfirm: function() {
      var idxNow = state.buckets.findIndex(function(b) { return b.key === bucketKey; });
      if (idxNow === -1 || state.buckets.length <= 1) return;
      state.buckets.splice(idxNow, 1);
      var fallbackBucket = state.buckets[0].key;
      state.holdings.forEach(function(h) { if (h.bucket === bucketKey) h.bucket = fallbackBucket; });
      if (state.indicators && state.indicators.hasOwnProperty(bucketKey)) delete state.indicators[bucketKey];
      saveState(); populateBucketSelect(); renderAll();
      showToast('"' + removed.key + '" 자산군이 삭제되었습니다');
    }
  });
}


function renameBucket(oldKey) {
  ensureBucketsAndIndicators(state);
  var target = state.buckets.find(function(b) { return b && b.key === oldKey; });
  if (!target) return;
  openPromptDialog({
    title: '버킷 이름 변경',
    message: '"' + oldKey + '"의 새 버킷 이름을 입력하세요.',
    defaultValue: oldKey,
    confirmText: '변경',
    onConfirm: function(rawNext) {
      var nextKey = String(rawNext == null ? '' : rawNext).trim();
      if (!nextKey || nextKey === oldKey) return;
      if (state.buckets.some(function(b) { return b && b.key === nextKey; })) {
        showToast('이미 같은 이름의 버킷이 존재합니다');
        return;
      }
      var tgtNow = state.buckets.find(function(b) { return b && b.key === oldKey; });
      if (!tgtNow) return;
      tgtNow.key = nextKey;
      if (tgtNow.mainTicker === oldKey) tgtNow.mainTicker = nextKey;

      (state.holdings || []).forEach(function(h) {
        if (h && h.bucket === oldKey) h.bucket = nextKey;
      });
      if (state.indicators && state.indicators.hasOwnProperty(oldKey)) {
        state.indicators[nextKey] = state.indicators[oldKey];
        delete state.indicators[oldKey];
      }
      (state.dailyHistory || []).forEach(function(snap) {
        if (!snap || typeof snap !== 'object') return;
        ['bucketPnl', 'bucketTotals', 'bucketPcts'].forEach(function(mapField) {
          if (snap[mapField] && snap[mapField].hasOwnProperty(oldKey)) {
            snap[mapField][nextKey] = snap[mapField][oldKey];
            delete snap[mapField][oldKey];
          }
        });
      });
      if (typeof activeHoldingBucketFilter !== 'undefined' && activeHoldingBucketFilter === oldKey) activeHoldingBucketFilter = nextKey;
      if (typeof activeDonutBucketKey !== 'undefined' && activeDonutBucketKey === oldKey) activeDonutBucketKey = nextKey;
      if (typeof expandedPriorityKeys !== 'undefined' && expandedPriorityKeys && expandedPriorityKeys.hasOwnProperty(oldKey)) {
        expandedPriorityKeys[nextKey] = expandedPriorityKeys[oldKey];
        delete expandedPriorityKeys[oldKey];
      }
      saveState(); populateBucketSelect(); renderAll();
      showToast('버킷 이름이 "' + nextKey + '"(으)로 변경되었습니다');
    }
  });
}

function getTargetSum() {
  ensureBucketsAndIndicators(state);
  return state.buckets.reduce(function(sum, b) { return sum + (Number(b.targetPct) || 0); }, 0);
}

function updateBucketTargetPct(bucketKey, newPct) {
  var num = parseFloat(newPct);
  if (isNaN(num) || num < 0) return;
  var target = state.buckets.find(function(b) { return b.key === bucketKey; });
  if (!target) return;
  target.targetPct = Math.min(100, Math.max(0, Number(num.toFixed(1))));
  saveState(); renderAll();
}

function distributeExactTenths(items, totalTenths, weightFn) {
  var n = items.length;
  if (!n) return;
  var wSum = items.reduce(function(s, it) { return s + Math.max(0, Number(weightFn(it)) || 0); }, 0);
  var acc = 0;
  items.forEach(function(it, idx) {
    if (idx === n - 1) {
      it.targetPct = Math.max(0, (totalTenths - acc) / 10);
    } else {
      var share = wSum > 0 ? (Math.max(0, Number(weightFn(it)) || 0) / wSum) : (1 / n);
      var t = Math.round(totalTenths * share);
      if (acc + t > totalTenths) t = Math.max(0, totalTenths - acc);
      it.targetPct = t / 10;
      acc += t;
    }
  });
}

function normalizeBucketTargetsTo100() {
  ensureBucketsAndIndicators(state);
  var count = state.buckets.length;
  if (!count) return;
  distributeExactTenths(state.buckets, 1000, function(b) { return Number(b.targetPct) || 0; });
  saveState(); renderAll();
  showToast('목표 비중 합계가 100.0%로 맞춰졌습니다');
}

function populateBucketSelect() {
  ensureBucketsAndIndicators(state);
  var sel = document.getElementById('newTickerBucket');
  if (!sel) return;
  var cur = sel.value;
  sel.innerHTML = state.buckets.map(function(b) { return '<option value="' + b.key + '">' + b.key + '</option>'; }).join('');
  if (cur && state.buckets.some(function(b) { return b.key === cur; })) sel.value = cur;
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
  var bTotMap = {};
  var bPctMap = {};
  if (bucketTotalsMap && typeof bucketTotalsMap === 'object') {
    Object.keys(bucketTotalsMap).forEach(function(k) {
      var bv = Math.max(0, Math.round(Number(bucketTotalsMap[k]) || 0));
      bTotMap[k] = bv;
      bPctMap[k] = val > 0 ? Number(((bv / val) * 100).toFixed(2)) : 0;
    });
  }
  var existing = state.dailyHistory.find(function(item) { return item.date === today; });
  if (existing) {
    existing.total = val;
    if (pVal > 0) existing.principal = pVal;
    else if (typeof existing.principal !== 'number' || isNaN(existing.principal)) existing.principal = 0;
    existing.bucketPnl = bMap;
    if (Object.keys(bTotMap).length) {
      existing.bucketTotals = bTotMap;
      existing.bucketPcts = bPctMap;
    }
  } else {
    state.dailyHistory.push({ date: today, total: val, principal: pVal, bucketPnl: bMap, bucketTotals: bTotMap, bucketPcts: bPctMap });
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
  var grandTotal = 0, totalPrincipalKRW = 0, totalFxPnlKRW = 0, hasUsdAssets = false, fallbackKey = state.buckets[0].key;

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
    if (h.currency === 'USD' && h.qty > 0 && pKRW > 0) {
      hasUsdAssets = true;
      if (isCashSymbol(sym)) {
        totalFxPnlKRW += (valKRW - pKRW);
      } else {
        var avgC = Number(h.avgBuyPrice) > 0 ? Number(h.avgBuyPrice) : p;
        var usdCostBasis = h.qty * avgC;
        var avgFxH = usdCostBasis > 0 ? (pKRW / usdCostBasis) : fx;
        totalFxPnlKRW += usdCostBasis * (fx - avgFxH);
      }
    }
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
  var roundedFxPnlKRW = Math.round(totalFxPnlKRW);
  var totalPricePnlKRW = Math.round(totalPnlKRW - roundedFxPnlKRW);
  var totalReturnPct = totalPrincipalKRW > 0 ? (totalPnlKRW / totalPrincipalKRW) * 100 : 0;
  return { totals: totals, principalTotals: principalTotals, pnlTotals: pnlTotals, returnPctTotals: returnPctTotals, grandTotal: grandTotal, totalPrincipalKRW: totalPrincipalKRW, totalPnlKRW: totalPnlKRW, totalPricePnlKRW: totalPricePnlKRW, totalFxPnlKRW: roundedFxPnlKRW, hasUsdAssets: hasUsdAssets, totalReturnPct: totalReturnPct, weightDeviationPct: weightDeviationPct, fx: fx };
}

function computeCapitalGainsTax() {
  ensureBucketsAndIndicators(state);
  var curYear = new Date().getFullYear();
  var fx = Number(state.fxRate) || 1327.73;
  if (!isFinite(fx) || fx <= 0) fx = 1327.73;
  var sellLogs = (state.logs || []).filter(function(l) {
    return l && l.side === 'SELL' && (!l.year || Number(l.year) === curYear);
  });

  var taxableNetGainKRW = 0, taxableGrossGainKRW = 0, taxableLossKRW = 0, exemptGainKRW = 0;
  sellLogs.forEach(function(l) {
    var gain = Number(l.realizedGainKRW) || 0;
    if (!isFinite(gain)) gain = 0;
    var isTaxable = typeof l.cgtSubject === 'boolean' ? l.cgtSubject : isOverseasCgtSubject(l);
    if (isTaxable) {
      taxableNetGainKRW += gain;
      if (gain >= 0) taxableGrossGainKRW += gain;
      else taxableLossKRW += Math.abs(gain);
    } else {
      exemptGainKRW += gain;
    }
  });

  var unrealizedGainKRW = 0, unrealizedLossKRW = 0;
  (state.holdings || []).forEach(function(h) {
    if (!h || !isOverseasCgtSubject(h)) return;
    var qty = Number(h.qty) || 0, price = Number(h.price) || 0;
    if (!isFinite(qty)) qty = 0;
    if (!isFinite(price)) price = 0;
    var mult = h.currency === 'USD' ? fx : 1;
    var curValKRW = qty * price * mult;
    var prinKRW = Number(getHoldingPrincipalKRW(h, fx)) || 0;
    var pnl = curValKRW - prinKRW;
    if (!isFinite(pnl)) pnl = 0;
    if (pnl > 0) unrealizedGainKRW += pnl;
    else if (pnl < 0) unrealizedLossKRW += Math.abs(pnl);
  });

  var safeNetGain = Math.round(Number(taxableNetGainKRW) || 0);
  if (!isFinite(safeNetGain)) safeNetGain = 0;
  var remainingDeductionKRW = Math.max(0, CGT_BASIC_DEDUCTION_KRW - Math.max(0, safeNetGain));
  var taxBaseKRW = Math.max(0, safeNetGain - CGT_BASIC_DEDUCTION_KRW);
  var safeUnrealizedGain = Math.round(Number(unrealizedGainKRW) || 0);
  var safeUnrealizedLoss = Math.round(Number(unrealizedLossKRW) || 0);

  return {
    year: curYear,
    taxableGrossGainKRW: Math.round(Number(taxableGrossGainKRW) || 0),
    taxableLossKRW: Math.round(Number(taxableLossKRW) || 0),
    taxableNetGainKRW: safeNetGain,
    remainingDeductionKRW: Math.round(remainingDeductionKRW),
    taxBaseKRW: Math.round(taxBaseKRW),
    estimatedTaxKRW: Math.round(taxBaseKRW * CGT_TAX_RATE),
    exemptGainKRW: Math.round(Number(exemptGainKRW) || 0),
    unrealizedGainKRW: safeUnrealizedGain,
    unrealizedLossKRW: safeUnrealizedLoss
  };
}

function renderCapitalGainsSection(cgt) {
  var titleEl = document.getElementById('cgtCardTitle');
  var box = document.getElementById('cgtSummaryBox');
  var safeCgt = cgt || {};
  var year = Number(safeCgt.year) || new Date().getFullYear();
  var netGain = Number(safeCgt.taxableNetGainKRW) || 0;
  var grossGain = Number(safeCgt.taxableGrossGainKRW) || 0;
  var lossVal = Number(safeCgt.taxableLossKRW) || 0;
  var remDed = Math.max(0, Number(safeCgt.remainingDeductionKRW) || 0);
  var taxBase = Math.max(0, Number(safeCgt.taxBaseKRW) || 0);
  var estTax = Math.max(0, Number(safeCgt.estimatedTaxKRW) || 0);
  var exemptGain = Number(safeCgt.exemptGainKRW) || 0;
  var unGain = Math.max(0, Number(safeCgt.unrealizedGainKRW) || 0);
  var unLoss = Math.max(0, Number(safeCgt.unrealizedLossKRW) || 0);

  if (titleEl) titleEl.textContent = year + '년 예상 양도소득세 (해외주식 기준)';
  if (!box) return;

  var netColor = netGain > 0 ? '#b91c1c' : (netGain < 0 ? '#1d4ed8' : '#0f172a');
  var taxColor = estTax > 0 ? '#b91c1c' : '#047857';
  var taxFreeCapKRW = Math.min(remDed, unGain);
  var lossHarvestCapKRW = Math.min(taxBase, unLoss);
  var estTaxSavedKRW = Math.round(lossHarvestCapKRW * CGT_TAX_RATE);

  var simGuidance = taxBase > 0
    ? '<b>연말 절세 시뮬레이션:</b> 과세표준 ' + formatKRW(taxBase) + ' 발생 중 · 보유 평가손실(' + formatKRW(unLoss) + ') 중 ' + formatKRW(lossHarvestCapKRW) + ' 손실 확정 시 약 <b>' + formatKRW(estTaxSavedKRW) + '</b> 절세 가능'
    : '<b>연말 비과세 한도:</b> 잔여 기본공제 <b>' + formatKRW(remDed) + '</b> 남음 · 보유 평가이익(' + formatKRW(unGain) + ') 중 최대 ' + formatKRW(taxFreeCapKRW) + '까지 세금 0원 익절 가능';

  box.innerHTML =
    '<div class="div-kpi-row">' +
      '<div class="div-kpi-box">' +
        '<div class="k-lbl">과세대상 순양도차익 (이익-손실)</div>' +
        '<div class="k-val" style="color:' + netColor + ';">' + (netGain > 0 ? '+' : '') + formatKRW(netGain) + '</div>' +
        '<div class="k-sub">이익 ' + formatKRW(grossGain) + ' · 손실 ' + formatKRW(lossVal) + '</div>' +
      '</div>' +
      '<div class="div-kpi-box">' +
        '<div class="k-lbl">예상 양도소득세 (공제 250만 후 22%)</div>' +
        '<div class="k-val" style="color:' + taxColor + ';">' + formatKRW(estTax) + '</div>' +
        '<div class="k-sub">과세표준 ' + formatKRW(taxBase) + ' · 잔여공제 ' + formatKRW(remDed) + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="tax-sim-banner">' + simGuidance + '</div>' +
    '<div style="font-size:0.71rem; color:#64748b; line-height:1.45;">비과세·과세이연 계좌(중개형 ISA·연금저축) 및 국내주식 매도 실현손익: <b>' + (exemptGain > 0 ? '+' : '') + formatKRW(exemptGain) + '</b></div>';
}

function updateBuyPreview() {
  var box = document.getElementById('sellPreviewBox');
  if (!box) return;
  if (activeTradeSide !== 'BUY') return;

  var tradeableHoldings = (state.holdings || []).filter(function(x) {
    return x && !isCashSymbol(String(x.symbol || x.id || '').toUpperCase().trim());
  });
  var sel = document.getElementById('tradeTicker');
  var h = sel ? tradeableHoldings.find(function(x) { return x.id === sel.value; }) : null;
  if (!h && tradeableHoldings.length > 0) h = tradeableHoldings[0];
  if (!h) {
    box.innerHTML = '<div>등록된 종목을 선택하면 예상 매수 금액이 표시됩니다.</div>';
    box.style.display = 'block';
    return;
  }

  var qtyInp = document.getElementById('tradeQty');
  var priceInp = document.getElementById('tradePrice');
  var rawQty = qtyInp ? parseFloat(qtyInp.value) : NaN;
  var hasQtyInput = isFinite(rawQty) && rawQty > 0;
  var qty = hasQtyInput ? rawQty : 0;

  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var parsedPrice = priceInp ? parseFloat(priceInp.value) : NaN;
  var fallbackPrice = Number(h.price) || Number(h.avgBuyPrice) || (state.regularPrices && (Number(state.regularPrices[symU]) || Number(state.regularPrices[h.id]))) || 0;
  var buyPrice = (isFinite(parsedPrice) && parsedPrice > 0) ? parsedPrice : fallbackPrice;
  if (!isFinite(buyPrice) || buyPrice < 0) buyPrice = 0;

  var fx = Number(state.fxRate) || 1327.73;
  if (!isFinite(fx) || fx <= 0) fx = 1327.73;

  var totalUnitAmt = qty * buyPrice;
  var unitPriceUsd = h.currency === 'USD' ? buyPrice : (buyPrice / fx);
  var unitPriceKrw = h.currency === 'USD' ? (buyPrice * fx) : buyPrice;
  var usdAmt = hasQtyInput ? (h.currency === 'USD' ? totalUnitAmt : (totalUnitAmt / fx)) : unitPriceUsd;
  var krwAmt = hasQtyInput ? (h.currency === 'USD' ? (totalUnitAmt * fx) : totalUnitAmt) : unitPriceKrw;

  var usdText = (isFinite(usdAmt) && usdAmt > 0)
    ? ('$' + usdAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
    : '$0.00';
  var krwText = (isFinite(krwAmt) && krwAmt > 0) ? formatKRW(krwAmt) : '0원';

  var amountLine = hasQtyInput
    ? (h.currency === 'USD'
        ? ('예상 매수 금액: <b>' + usdText + ' <span style="color:#047857;">(약 ' + krwText + ')</span></b>')
        : ('예상 매수 금액: <b>' + krwText + ' <span style="color:#047857;">(약 ' + usdText + ')</span></b>'))
    : (h.currency === 'USD'
        ? ('1단위 기준: <b>' + usdText + ' <span style="color:#64748b;">(약 ' + krwText + ')</span></b> · 수량 입력 시 합산')
        : ('1단위 기준: <b>' + krwText + ' <span style="color:#64748b;">(약 ' + usdText + ')</span></b> · 수량 입력 시 합산'));

  var useCashEl = document.getElementById('tradeUseCashToggle');
  var useCash = !useCashEl || !!useCashEl.checked;
  var st = getMatchingCashHoldingStatus(h.account || '일반계좌', h.currency || 'KRW', hasQtyInput ? totalUnitAmt : 0, getHoldingAccountCategory(h));
  var cashLine = '';
  if (!useCash) {
    cashLine = '<div style="color:#64748b;">현금 차감: <b>미적용</b> (체크 해제 · 신규 입금/외부 자금 매수로 기록)</div>';
  } else if (!st.hasHolding) {
    cashLine = '<div style="color:#64748b;">현금 차감: <b>미적용</b> (' + getHoldingAccountCategory(h) + ' 예수금 미등록 · 매수만 반영)</div>';
  } else if (!hasQtyInput) {
    var availTxt = st.availableQty > 0
      ? formatCashShortAmt(st.availableQty, st.isUsd)
      : ('원화 ' + formatKRW(st.krwFallbackAvail) + ' (자동환전 가능)');
    cashLine = '<div style="color:#475569;">가용 예수금: <b>' + availTxt + '</b> · 수량 입력 시 차감 예정 확인</div>';
  } else if (st.fullCover) {
    var stepDesc = st.steps.map(function(sp) {
      var uFlag = sp.currency === 'USD';
      return (sp.isAutoFx ? '원화환전 ' : '') + '-' + formatCashShortAmt(sp.deductQty, uFlag) + ' (잔고 ' + formatCashShortAmt(sp.remAfter, uFlag) + ')';
    }).join(' · ');
    cashLine = '<div style="color:#047857;">현금 차감 예정: <b>' + stepDesc + '</b></div>';
  } else if (st.partialCover) {
    cashLine = '<div style="color:#b45309;">부분 현금 차감 예정: <b>-' + formatKRW(st.totalDeductedKrwEquiv) + '</b> 차감 후 부족분 <b>' + formatKRW(st.unfundedKrwEquiv) + '</b>은 외부자금 처리</div>';
  } else {
    cashLine = '<div style="color:#b45309;">현금 차감 없음: <b>가용 예수금 0원</b></div>';
  }

  box.innerHTML =
    '<div>계좌: <b>' + formatAccountBadgeText(h) + '</b> · 보유 <b>' + (Number(h.qty) || 0) + '</b></div>' +
    '<div>' + amountLine + '</div>' +
    cashLine;
  box.style.display = 'block';
}

function applySellRatio(ratio) {
  var sel = document.getElementById('tradeTicker');
  var h = sel ? state.holdings.find(function(x) { return x.id === sel.value; }) : null;
  if (!h || !h.qty) return;
  document.getElementById('tradeQty').value = ratio >= 1 ? Number(h.qty) : Number((h.qty * ratio).toFixed(4));
  updateSellPreview();
}

function updateQtyFromAmountHelper() {
  var sel = document.getElementById('tradeTicker');
  var h = sel ? state.holdings.find(function(x) { return x.id === sel.value; }) : null;
  var amtInp = document.getElementById('tradeAmountInput');
  var priceInp = document.getElementById('tradePrice');
  var qtyInp = document.getElementById('tradeQty');
  if (!h || !amtInp || !priceInp || !qtyInp) return;
  var amt = parseFloat(amtInp.value);
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var p = isCashSymbol(symU) ? getCashUnitPrice(symU) : (parseFloat(priceInp.value) || Number(h.price) || 0);
  if (!amt || amt <= 0 || p <= 0) return;
  qtyInp.value = Number((amt / p).toFixed(6));
}

function updateAmountHelperFromQty() {
  var sel = document.getElementById('tradeTicker');
  var h = sel ? state.holdings.find(function(x) { return x.id === sel.value; }) : null;
  var amtInp = document.getElementById('tradeAmountInput');
  var priceInp = document.getElementById('tradePrice');
  var qtyInp = document.getElementById('tradeQty');
  if (!h || !amtInp || !priceInp || !qtyInp) return;
  var q = parseFloat(qtyInp.value);
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var p = isCashSymbol(symU) ? getCashUnitPrice(symU) : (parseFloat(priceInp.value) || Number(h.price) || 0);
  if (!q || q <= 0 || p <= 0) {
    if (!qtyInp.value) amtInp.value = '';
    return;
  }
  var tot = q * p;
  amtInp.value = h.currency === 'USD' ? Number(tot.toFixed(2)) : Math.round(tot);
}

function selectDividendMonth(monthNum) {
  var m = parseInt(monthNum, 10);
  if (isNaN(m) || m < 1 || m > 12) {
    selectedDividendMonth = null;
  } else {
    selectedDividendMonth = m;
  }
  if (typeof renderAll === 'function') renderAll();
}

function formatUSD(num) {
  var safeNum = Number(num);
  if (!isFinite(safeNum)) safeNum = 0;
  var sign = safeNum < 0 ? '-' : '';
  return sign + '$' + Math.abs(safeNum).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatSplitCurrencyLine(krwVal, usdVal) {
  var k = Math.round(Number(krwVal) || 0);
  var u = Number(usdVal) || 0;
  var parts = [];
  if (k > 0 || u <= 0) parts.push(formatKRW(k));
  if (u > 0) parts.push(formatUSD(u));
  return parts.join(' · ');
}

function getLearnedNetDps(holding) {
  if (!holding) return 0;
  var hId = holding.id;
  var symU = String(holding.symbol || holding.id || '').toUpperCase().trim();
  var hCur = holding.currency === 'USD' ? 'USD' : 'KRW';
  var logs = Array.isArray(state.dividendLogs) ? state.dividendLogs : [];
  var samples = [];
  for (var i = 0; i < logs.length; i++) {
    var dl = logs[i];
    if (!dl) continue;
    var dlCur = dl.currency === 'USD' ? 'USD' : 'KRW';
    if (dlCur !== hCur) continue;
    var sameTarget = (dl.tickerId && dl.tickerId === hId) || (dl.symbol && String(dl.symbol).toUpperCase() === symU);
    if (!sameTarget) continue;
    var dps = Number(dl.netDpsPerUnit) || 0;
    if (dps > 0) {
      samples.push(dps);
      if (samples.length >= 3) break;
    }
  }
  if (!samples.length) return 0;
  var avg = samples.reduce(function(s, v) { return s + v; }, 0) / samples.length;
  return Number(avg.toFixed(6));
}

function getReceivedDividendSummary(fx) {
  ensureBucketsAndIndicators(state);
  var safeFx = Number(fx) || Number(state.fxRate) || 1327.73;
  var curYear = new Date().getFullYear();
  var yearNetKRWOnly = 0, yearNetUSDOnly = 0;
  var totalNetKRWOnly = 0, totalNetUSDOnly = 0;
  var yearCount = 0;

  (state.dividendLogs || []).forEach(function(dl) {
    if (!dl) return;
    var isUsd = dl.currency === 'USD';
    var nativeAmt = isUsd
      ? Math.max(0, Number(dl.netAmount) || 0)
      : Math.max(0, Number(dl.netAmount != null ? dl.netAmount : dl.netAmountKRW) || 0);
    if (isUsd) totalNetUSDOnly += nativeAmt;
    else totalNetKRWOnly += nativeAmt;

    if (!dl.year || Number(dl.year) === curYear) {
      if (isUsd) yearNetUSDOnly += nativeAmt;
      else yearNetKRWOnly += nativeAmt;
      yearCount++;
    }
  });

  var yearNetTotalKRW = Math.round(yearNetKRWOnly + yearNetUSDOnly * safeFx);
  var totalNetTotalKRW = Math.round(totalNetKRWOnly + totalNetUSDOnly * safeFx);
  return {
    year: curYear,
    yearNetKRWOnly: Math.round(yearNetKRWOnly),
    yearNetUSDOnly: Number(yearNetUSDOnly.toFixed(2)),
    yearNetTotalKRW: yearNetTotalKRW,
    yearNetKRW: yearNetTotalKRW,
    totalNetKRWOnly: Math.round(totalNetKRWOnly),
    totalNetUSDOnly: Number(totalNetUSDOnly.toFixed(2)),
    totalNetTotalKRW: totalNetTotalKRW,
    totalNetKRW: totalNetTotalKRW,
    yearCount: yearCount,
    totalCount: (state.dividendLogs || []).length
  };
}

function recordDividendReceipt(holdingId, netAmount, currencyCode, addToCash, customNote) {
  ensureBucketsAndIndicators(state);
  var h = holdingId ? (state.holdings || []).find(function(x) { return x && x.id === holdingId; }) : null;
  var resolvedCur = h ? (h.currency === 'USD' ? 'USD' : 'KRW') : (String(currencyCode || 'KRW').toUpperCase() === 'USD' ? 'USD' : 'KRW');
  var isUsd = resolvedCur === 'USD';
  var amt = Number(netAmount);
  if (!isFinite(amt) || amt <= 0) {
    showToast('수령한 세후 배당금(' + (isUsd ? '$' : '원') + ')을 입력해 주세요');
    return false;
  }
  amt = isUsd ? Number(amt.toFixed(4)) : Math.round(amt);

  var fx = Number(state.fxRate) || 1327.73;
  var amtKRW = isUsd ? Math.round(amt * fx) : Math.round(amt);
  var qtyAtReceipt = h ? (Number(h.qty) || 0) : 0;
  var netDpsPerUnit = qtyAtReceipt > 0 ? Number((amt / qtyAtReceipt).toFixed(6)) : 0;

  var now = new Date();
  var dateStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  var displayName = h ? h.name : (customNote || '직접 입력 배당');
  var symU = h ? String(h.symbol || h.id || '').toUpperCase().trim() : '';
  var acctName = h ? (h.account || getHoldingAccountCategory(h)) : '일반계좌';
  var acctCat = h ? getHoldingAccountCategory(h) : '일반계좌';

  var cashCreditedId = null;
  var cashCreditedQty = 0;
  var cashCreditedPrincipalKRW = 0;
  var cashCurrency = resolvedCur;

  if (addToCash) {
    var creditRes = creditProceedsToCashHolding(acctName, resolvedCur, amt, h ? h.bucket : null, fx, displayName + ' 배당', acctCat);
    if (creditRes && creditRes.addedQty > 0) {
      cashCreditedId = creditRes.cashId;
      cashCreditedQty = creditRes.addedQty;
      cashCreditedPrincipalKRW = creditRes.addedPrincipalKRW || amtKRW;
      cashCurrency = creditRes.currency || resolvedCur;
    }
  }

  state.dividendLogs.unshift({
    divLogId: Date.now() + Math.floor(Math.random() * 1000),
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    date: dateStr,
    tickerId: h ? h.id : null,
    symbol: symU,
    name: displayName,
    account: formatAccountBadgeText(h || { account: acctName, accountCategory: acctCat }),
    currency: resolvedCur,
    netAmount: amt,
    netAmountKRW: amtKRW,
    qtyAtReceipt: qtyAtReceipt,
    netDpsPerUnit: netDpsPerUnit,
    cashCreditedId: cashCreditedId,
    cashCreditedQty: cashCreditedQty,
    cashCreditedPrincipalKRW: cashCreditedPrincipalKRW,
    cashCurrency: cashCurrency,
    note: customNote || ''
  });

  saveState();
  if (typeof populateTradeSelect === 'function') populateTradeSelect();
  if (typeof renderAll === 'function') renderAll();
  var amtTxt = isUsd ? formatUSD(amt) : formatKRW(amt);
  showToast(displayName + ' 배당 ' + amtTxt + ' 수령 기록 완료' + (cashCreditedQty > 0 ? (isUsd ? ' (달러 현금 합산)' : ' (원화 현금 합산)') : ''));
  return true;
}

function receiveSelectedMonthDividendsBatch(addToCash) {
  ensureBucketsAndIndicators(state);
  var res = getBucketTotals(false);
  var divInfo = computeDividends(res.grandTotal, res.fx);
  var selM = divInfo.selectedMonth || divInfo.curMonth;
  var paying = (divInfo.items || []).filter(function(it) {
    return it && it.paysSelectedMonth && Number(it.selectedNetNative) > 0;
  });
  if (!paying.length) {
    showToast(selM + '월에 예정·확정된 지급 종목이 없습니다');
    return;
  }

  var fx = Number(state.fxRate) || 1327.73;
  var now = new Date();
  var dateStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  var totalKrwAdded = 0, totalUsdAdded = 0;

  paying.forEach(function(it, idx) {
    var isUsd = it.currency === 'USD';
    var nativeAmt = isUsd ? Number((Number(it.selectedNetNative) || 0).toFixed(4)) : Math.round(Number(it.selectedNetNative) || 0);
    if (nativeAmt <= 0) return;
    var amtKRW = isUsd ? Math.round(nativeAmt * fx) : Math.round(nativeAmt);

    var h = (state.holdings || []).find(function(x) { return x && x.id === it.id; });
    var qtyAtReceipt = h ? (Number(h.qty) || 0) : 0;
    var netDpsPerUnit = qtyAtReceipt > 0 ? Number((nativeAmt / qtyAtReceipt).toFixed(6)) : 0;
    var acctName = h ? (h.account || getHoldingAccountCategory(h)) : (it.account || '일반계좌');
    var acctCat = h ? getHoldingAccountCategory(h) : (it.accountCategory || '일반계좌');
    var cashCreditedId = null;
    var cashCreditedQty = 0;
    var cashCreditedPrincipalKRW = 0;

    if (addToCash) {
      var creditRes = creditProceedsToCashHolding(acctName, isUsd ? 'USD' : 'KRW', nativeAmt, h ? h.bucket : null, fx, it.name + ' 배당', acctCat);
      if (creditRes && creditRes.addedQty > 0) {
        cashCreditedId = creditRes.cashId;
        cashCreditedQty = creditRes.addedQty;
        cashCreditedPrincipalKRW = creditRes.addedPrincipalKRW || amtKRW;
      }
    }

    var tagNote = selM + '월 일괄 수령' + (it.selectedStatus === 'confirmed' ? ' (공시 확정)' : '');
    state.dividendLogs.unshift({
      divLogId: Date.now() + idx * 7 + Math.floor(Math.random() * 100),
      year: now.getFullYear(),
      month: selM,
      date: dateStr,
      tickerId: it.id,
      symbol: it.symbol || '',
      name: it.name,
      account: it.account,
      currency: isUsd ? 'USD' : 'KRW',
      netAmount: nativeAmt,
      netAmountKRW: amtKRW,
      qtyAtReceipt: qtyAtReceipt,
      netDpsPerUnit: netDpsPerUnit,
      cashCreditedId: cashCreditedId,
      cashCreditedQty: cashCreditedQty,
      cashCreditedPrincipalKRW: cashCreditedPrincipalKRW,
      cashCurrency: isUsd ? 'USD' : 'KRW',
      note: tagNote
    });

    if (isUsd) totalUsdAdded += nativeAmt;
    else totalKrwAdded += nativeAmt;
  });

  saveState();
  if (typeof populateTradeSelect === 'function') populateTradeSelect();
  if (typeof renderAll === 'function') renderAll();
  var summaryParts = [];
  if (totalKrwAdded > 0) summaryParts.push(formatKRW(totalKrwAdded));
  if (totalUsdAdded > 0) summaryParts.push(formatUSD(totalUsdAdded));
  showToast(selM + '월 배당 ' + paying.length + '건 (' + summaryParts.join(' · ') + ') 수령 기록 완료' + (addToCash ? ' · 통화별 현금 합산' : ''));
}

function deleteDividendLog(divLogId) {
  ensureBucketsAndIndicators(state);
  var idx = (state.dividendLogs || []).findIndex(function(dl) { return dl && Number(dl.divLogId) === Number(divLogId); });
  if (idx === -1) return;
  var dl = state.dividendLogs[idx];
  var fx = Number(state.fxRate) || 1327.73;

  if (dl.cashCreditedId && Number(dl.cashCreditedQty) > 0) {
    var cashH = (state.holdings || []).find(function(c) { return c && c.id === dl.cashCreditedId; });
    if (cashH) {
      var isUsdC = cashH.currency === 'USD';
      var prevPrinC = getHoldingPrincipalKRW(cashH, fx);
      var subPrinC = typeof dl.cashCreditedPrincipalKRW === 'number' && dl.cashCreditedPrincipalKRW > 0
        ? dl.cashCreditedPrincipalKRW
        : Math.round(Number(dl.cashCreditedQty) * (isUsdC ? fx : 1));
      var nextQ = Math.max(0, Number(((Number(cashH.qty) || 0) - Number(dl.cashCreditedQty)).toFixed(isUsdC ? 4 : 0)));
      cashH.qty = nextQ;
      cashH.principalKRW = nextQ <= 0 ? 0 : (isUsdC ? Math.max(0, Math.round(prevPrinC - subPrinC)) : Math.round(nextQ));
      clearCashChangeMarks(cashH);
    }
  }

  state.dividendLogs.splice(idx, 1);
  saveState();
  if (typeof populateTradeSelect === 'function') populateTradeSelect();
  if (typeof renderAll === 'function') renderAll();
  showToast('배당 수령 기록이 취소되었습니다');
}

function syncDivReceiveFormInputs() {
  var selEl = document.getElementById('divReceiveTicker');
  var curEl = document.getElementById('divReceiveCurrency');
  var amtEl = document.getElementById('divReceiveAmount');
  if (!selEl || !amtEl) return;

  var hId = selEl.value;
  var divInfo = window._lastDivInfo;
  if (!hId) {
    if (curEl) curEl.disabled = false;
    var isU = curEl && curEl.value === 'USD';
    amtEl.placeholder = isU ? '세후 입금액($)' : '세후 입금액(원)';
    return;
  }

  var item = divInfo && Array.isArray(divInfo.items)
    ? divInfo.items.find(function(it) { return it && it.id === hId; })
    : null;
  var isUsd = item ? item.currency === 'USD' : false;
  if (curEl) {
    curEl.value = isUsd ? 'USD' : 'KRW';
    curEl.disabled = true;
  }
  amtEl.placeholder = isUsd ? '세후 입금액($)' : '세후 입금액(원)';

  if (item && Number(item.selectedNetNative) > 0) {
    amtEl.value = isUsd
      ? Number(item.selectedNetNative).toFixed(2)
      : Math.round(Number(item.selectedNetNative));
  } else {
    amtEl.value = '';
  }
}

function computeDividends(grandTotal, fx) {
  ensureBucketsAndIndicators(state);
  var taxEl = document.getElementById('divTaxRate');
  var generalTaxRate = taxEl ? parseFloat(taxEl.value) : state.divTaxRate;
  if (isNaN(generalTaxRate) || generalTaxRate < 0) generalTaxRate = 15.4;
  state.divTaxRate = generalTaxRate;

  var curYear = new Date().getFullYear();
  var curMonth = new Date().getMonth() + 1;
  var selMonth = (selectedDividendMonth >= 1 && selectedDividendMonth <= 12) ? selectedDividendMonth : curMonth;

  var annualGrossKRW = 0, annualNetKRW = 0, annualTaxSavedKRW = 0;
  var annualNetKRWOnly = 0, annualNetUSDOnly = 0;
  var thisMonthGrossKRW = 0, thisMonthNetKRW = 0;
  var thisMonthNetKRWOnly = 0, thisMonthNetUSDOnly = 0;
  var selectedMonthNetKRWOnly = 0, selectedMonthNetUSDOnly = 0;
  var selectedMonthConfirmedCount = 0;

  var monthlyGrossSeries = new Array(12).fill(0);
  var monthlyNetSeries = new Array(12).fill(0);
  var accountTotals = {}, items = [];

  state.holdings.forEach(function(h) {
    var symU = String(h.symbol || h.id || '').toUpperCase().trim();
    var baseSym = symU.replace(/\.(KS|KQ)$/i, '');
    var isUsd = h.currency === 'USD';
    var mult = isUsd ? fx : 1;
    var acctCat = getHoldingAccountCategory(h);
    var p = isCashSymbol(symU) ? getCashUnitPrice(symU) : (Number(h.price) || 0);
    var qty = Math.max(0, Number(h.qty) || 0);
    var valNative = qty * p;
    var valKRW = valNative * mult;
    accountTotals[acctCat] = (accountTotals[acctCat] || 0) + valKRW;

    var appliedTaxRate = getHoldingDividendTaxRate(h, generalTaxRate);
    var taxFactor = Math.max(0, 1 - appliedTaxRate / 100);
    var yPct = isCashSymbol(symU) ? 0 : Math.max(0, Number(h.divYield) || 0);
    var freq = isCashSymbol(symU) ? 'none' : (h.divFreq || 'quarterly');

    var meta = (state.dividendMeta && (state.dividendMeta[symU] || state.dividendMeta[baseSym])) || null;
    var confirmedMap = (meta && meta.confirmedByMonth && (!meta.confirmedYear || Number(meta.confirmedYear) === curYear))
      ? meta.confirmedByMonth
      : {};
    var apiLastDps = (!isCashSymbol(symU) && meta && Number(meta.lastDps) > 0) ? Number(meta.lastDps) : 0;
    var learnedNetDps = !isCashSymbol(symU) ? getLearnedNetDps(h) : 0;

    var freqLabel = '무배당';
    var scheduledMonths = [];
    if (freq === 'monthly' && (yPct > 0 || apiLastDps > 0 || learnedNetDps > 0)) {
      freqLabel = '월배당';
      scheduledMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    } else if (freq === 'quarterly' && (yPct > 0 || apiLastDps > 0 || learnedNetDps > 0)) {
      freqLabel = '분기배당 (3·6·9·12월)';
      scheduledMonths = [3, 6, 9, 12];
    } else if (freq === 'semiannual' && (yPct > 0 || apiLastDps > 0 || learnedNetDps > 0)) {
      freqLabel = '반기배당 (6·12월)';
      scheduledMonths = [6, 12];
    } else if (freq === 'annual' && (yPct > 0 || apiLastDps > 0 || learnedNetDps > 0)) {
      freqLabel = '연배당 (12월)';
      scheduledMonths = [12];
    }
    var payoutCount = scheduledMonths.length;

    var itemMonthlyGrossNative = new Array(12).fill(0);
    var itemMonthlyNetNative = new Array(12).fill(0);
    var itemMonthlyStatus = new Array(12).fill('none');
    var itemAnnualGrossNative = 0, itemAnnualNetNative = 0;

    for (var m = 1; m <= 12; m++) {
      var mi = m - 1;
      var confirmedDps = (!isCashSymbol(symU) && Number(confirmedMap[m]) > 0) ? Number(confirmedMap[m]) : 0;
      var gNative = 0, nNative = 0, st = 'none';

      if (confirmedDps > 0 && qty > 0) {
        gNative = qty * confirmedDps;
        nNative = gNative * taxFactor;
        st = 'confirmed';
      } else if (payoutCount > 0 && scheduledMonths.indexOf(m) !== -1 && qty > 0) {
        if (learnedNetDps > 0) {
          nNative = qty * learnedNetDps;
          gNative = taxFactor > 0 ? (nNative / taxFactor) : nNative;
          st = 'learned';
        } else if (apiLastDps > 0) {
          gNative = qty * apiLastDps;
          nNative = gNative * taxFactor;
          st = 'lastDps';
        } else if (yPct > 0) {
          gNative = (valNative * (yPct / 100)) / payoutCount;
          nNative = gNative * taxFactor;
          st = 'estimated';
        }
      }

      itemMonthlyGrossNative[mi] = gNative;
      itemMonthlyNetNative[mi] = nNative;
      itemMonthlyStatus[mi] = st;
      itemAnnualGrossNative += gNative;
      itemAnnualNetNative += nNative;

      monthlyGrossSeries[mi] += gNative * mult;
      monthlyNetSeries[mi] += nNative * mult;
    }

    var itemAnnualGrossKRW = itemAnnualGrossNative * mult;
    var itemAnnualNetKRW = itemAnnualNetNative * mult;
    annualGrossKRW += itemAnnualGrossKRW;
    annualNetKRW += itemAnnualNetKRW;
    if (isUsd) annualNetUSDOnly += itemAnnualNetNative;
    else annualNetKRWOnly += itemAnnualNetNative;

    var compareRate = isUsd ? 15.0 : generalTaxRate;
    if (appliedTaxRate < compareRate && itemAnnualGrossKRW > 0) {
      annualTaxSavedKRW += itemAnnualGrossKRW * ((compareRate - appliedTaxRate) / 100);
    }

    var curIdx = curMonth - 1;
    var selIdx = selMonth - 1;
    var curGrossKRW = itemMonthlyGrossNative[curIdx] * mult;
    var curNetNative = itemMonthlyNetNative[curIdx];
    var curNetKRW = curNetNative * mult;
    thisMonthGrossKRW += curGrossKRW;
    thisMonthNetKRW += curNetKRW;
    if (isUsd) thisMonthNetUSDOnly += curNetNative;
    else thisMonthNetKRWOnly += curNetNative;

    var selGrossNative = itemMonthlyGrossNative[selIdx];
    var selNetNative = itemMonthlyNetNative[selIdx];
    var selStatus = itemMonthlyStatus[selIdx];
    if (isUsd) selectedMonthNetUSDOnly += selNetNative;
    else selectedMonthNetKRWOnly += selNetNative;
    if (selStatus === 'confirmed') selectedMonthConfirmedCount++;

    items.push({
      id: h.id,
      symbol: symU,
      name: h.name,
      currency: isUsd ? 'USD' : 'KRW',
      account: formatAccountBadgeText(h),
      accountCategory: acctCat,
      appliedTaxRate: appliedTaxRate,
      divYield: yPct,
      freqLabel: freqLabel,
      paysThisMonth: curNetNative > 0,
      paysSelectedMonth: selNetNative > 0,
      selectedStatus: selStatus,
      annualGrossKRW: itemAnnualGrossKRW,
      annualNetKRW: itemAnnualNetKRW,
      annualNetNative: itemAnnualNetNative,
      monthGrossKRW: curGrossKRW,
      monthNetKRW: curNetKRW,
      selectedGrossNative: selGrossNative,
      selectedNetNative: selNetNative,
      selectedGrossKRW: selGrossNative * mult,
      selectedNetKRW: selNetNative * mult
    });
  });

  var received = getReceivedDividendSummary(fx);
  var selIdxAll = selMonth - 1;
  var result = {
    curMonth: curMonth,
    selectedMonth: selMonth,
    generalTaxRate: generalTaxRate,
    annualGrossKRW: annualGrossKRW,
    annualNetKRW: annualNetKRW,
    annualNetKRWOnly: Math.round(annualNetKRWOnly),
    annualNetUSDOnly: Number(annualNetUSDOnly.toFixed(2)),
    annualTaxSavedKRW: annualTaxSavedKRW,
    thisMonthGrossKRW: thisMonthGrossKRW,
    thisMonthNetKRW: thisMonthNetKRW,
    thisMonthNetKRWOnly: Math.round(thisMonthNetKRWOnly),
    thisMonthNetUSDOnly: Number(thisMonthNetUSDOnly.toFixed(2)),
    selectedMonthGrossKRW: monthlyGrossSeries[selIdxAll] || 0,
    selectedMonthNetKRW: monthlyNetSeries[selIdxAll] || 0,
    selectedMonthNetKRWOnly: Math.round(selectedMonthNetKRWOnly),
    selectedMonthNetUSDOnly: Number(selectedMonthNetUSDOnly.toFixed(2)),
    selectedMonthConfirmedCount: selectedMonthConfirmedCount,
    receivedYearKRW: received.yearNetTotalKRW,
    receivedYearKRWOnly: received.yearNetKRWOnly,
    receivedYearUSDOnly: received.yearNetUSDOnly,
    receivedTotalKRW: received.totalNetTotalKRW,
    receivedTotalKRWOnly: received.totalNetKRWOnly,
    receivedTotalUSDOnly: received.totalNetUSDOnly,
    receivedYearCount: received.yearCount,
    receivedTotalCount: received.totalCount,
    monthlyGrossSeries: monthlyGrossSeries,
    monthlyNetSeries: monthlyNetSeries,
    portfolioYieldPct: grandTotal > 0 ? (annualGrossKRW / grandTotal) * 100 : 0,
    accountTotals: accountTotals,
    items: items
  };
  window._lastDivInfo = result;
  return result;
}

function renderDividendSection(divInfo, grandTotal) {
  var curM = divInfo.curMonth;
  var selM = divInfo.selectedMonth || curM;
  var isCustomMonth = selM !== curM;

  var curBannerSplit = formatSplitCurrencyLine(divInfo.thisMonthNetKRWOnly, divInfo.thisMonthNetUSDOnly);
  document.getElementById('bannerDivTitle').textContent = curM + '월 배당금 (확정·예상 세후)';
  document.getElementById('bannerDivNet').textContent = curBannerSplit + (divInfo.thisMonthNetUSDOnly > 0 ? (' (총 ' + formatKRW(divInfo.thisMonthNetKRW) + ')') : '');
  document.getElementById('bannerDivSub').textContent = '연간 예상 세후 ' + formatKRW(divInfo.annualNetKRW) + ' · 실제 수령 누적 ' + formatKRW(divInfo.receivedTotalKRW);
  document.getElementById('divCardTitle').textContent = selM + '월 배당금 상세 & 실제 누적';
  document.getElementById('divYieldBadge').textContent = '연배당률 ' + divInfo.portfolioYieldPct.toFixed(2) + '%';
  renderDividendCalendarChart(divInfo);

  var detailBox = document.getElementById('dividendDetailBox');
  if (!detailBox) return;

  var dividendPayingItems = (divInfo.items || []).filter(function(it) {
    return it && (Number(it.divYield) > 0 || Number(it.annualNetKRW) > 0 || it.paysSelectedMonth) && it.freqLabel !== '무배당';
  });

  var monthGuideHtml =
    '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:7px; font-size:0.69rem; color:#64748b;">' +
      '<span>공시 확정된 달은 확정 배당금($)을 우선 반영하며, 실제 수령 기록 시 통화별(원/달러)로 누적됩니다</span>' +
      (isCustomMonth ? '<button type="button" class="quick-pick-btn" data-resetdivmonth="1" style="padding:2px 7px; font-size:0.66rem;">이번 달(' + curM + '월)로</button>' : '') +
    '</div>';

  var acctKeys = Object.keys(divInfo.accountTotals);
  var acctHtml = acctKeys.length ? '<div class="acct-chips">' + acctKeys.map(function(ak) {
    var v = divInfo.accountTotals[ak] || 0, pct = grandTotal > 0 ? ((v / grandTotal) * 100).toFixed(1) : '0.0';
    var taxNote = isTaxFreeAccount(ak) ? '0%' : ('국내 ' + divInfo.generalTaxRate + '% · 미국 15%');
    return '<span class="acct-chip">' + ak + ' ' + pct + '% (' + formatKRW(v) + ' · ' + taxNote + ')</span>';
  }).join('') + '</div>' : '';

  var taxSavedKRW = Math.round(Number(divInfo.annualTaxSavedKRW) || 0);
  var selSplitLine = formatSplitCurrencyLine(divInfo.selectedMonthNetKRWOnly, divInfo.selectedMonthNetUSDOnly);
  var recYearSplitLine = formatSplitCurrencyLine(divInfo.receivedYearKRWOnly, divInfo.receivedYearUSDOnly);
  var recTotalSplitLine = formatSplitCurrencyLine(divInfo.receivedTotalKRWOnly, divInfo.receivedTotalUSDOnly);
  var annSplitLine = formatSplitCurrencyLine(divInfo.annualNetKRWOnly, divInfo.annualNetUSDOnly);

  var summaryHtml =
    monthGuideHtml +
    '<div class="div-kpi-row">' +
      '<div class="div-kpi-box">' +
        '<div class="k-lbl">' + selM + '월 세후 (' + (divInfo.selectedMonthConfirmedCount > 0 ? '확정 ' + divInfo.selectedMonthConfirmedCount + '건 포함' : '예상') + ')</div>' +
        '<div class="k-val" style="color:#047857;">' + formatKRW(divInfo.selectedMonthNetKRW) + '</div>' +
        '<div class="k-sub">' + selSplitLine + '</div>' +
      '</div>' +
      '<div class="div-kpi-box">' +
        '<div class="k-lbl">실제 수령 누적 (올해 / 전체)</div>' +
        '<div class="k-val" style="color:#1d4ed8;">' + formatKRW(divInfo.receivedYearKRW) + '</div>' +
        '<div class="k-sub">올해 ' + recYearSplitLine + ' · 전체 ' + recTotalSplitLine + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="div-kpi-row">' +
      '<div class="div-kpi-box">' +
        '<div class="k-lbl">연간 예상 세후 (원화·달러 합산)</div>' +
        '<div class="k-val">' + formatKRW(divInfo.annualNetKRW) + '</div>' +
        '<div class="k-sub">' + annSplitLine + '</div>' +
      '</div>' +
      '<div class="div-kpi-box">' +
        '<div class="k-lbl">절세 계좌 연간 절세액</div>' +
        '<div class="k-val" style="color:' + (taxSavedKRW > 0 ? '#047857' : '#64748b') + ';">' + (taxSavedKRW > 0 ? '+' : '') + formatKRW(taxSavedKRW) + '</div>' +
        '<div class="k-sub">ISA·연금 0% vs 과세 계좌</div>' +
      '</div>' +
    '</div>' +
    acctHtml;

  var fx = Number(state.fxRate) || 1327.73;
  var refReinvestAmt = divInfo.selectedMonthNetKRW > 0 ? divInfo.selectedMonthNetKRW : divInfo.annualNetKRW;
  var refReinvestLabel = divInfo.selectedMonthNetKRW > 0 ? (selM + '월 세후 배당 재투자 환산') : '연간 세후 배당 재투자 환산';
  var reinvestHints = [];
  if (refReinvestAmt > 0) {
    var seenSym = {};
    (state.holdings || []).forEach(function(h) {
      if (!h || reinvestHints.length >= 3) return;
      var symU = String(h.symbol || h.id || '').toUpperCase().trim();
      if (!symU || isCashSymbol(symU) || seenSym[symU]) return;
      var p = Number(h.price) || 0;
      if (p <= 0) return;
      var unitKRW = h.currency === 'USD' ? (p * fx) : p;
      if (unitKRW <= 0) return;
      seenSym[symU] = true;
      var qVal = refReinvestAmt / unitKRW;
      var uLbl = isPhysicalGoldSymbol(symU) ? 'g' : '주';
      reinvestHints.push(h.name + ' 약 ' + (qVal >= 10 ? Math.floor(qVal) + uLbl : qVal.toFixed(2) + uLbl));
    });
  }
  var reinvestBannerHtml = reinvestHints.length
    ? '<div class="tax-sim-banner" style="background:#ecfdf5; border-color:#a7f3d0; color:#065f46;"><b>' + refReinvestLabel + ':</b> ' + reinvestHints.join(' · ') + '</div>'
    : '';

  var divOptsHtml = dividendPayingItems.map(function(it) {
    var curTag = it.currency === 'USD' ? '$' : '원';
    return '<option value="' + it.id + '">' + it.name + ' [' + curTag + '] (' + it.account + ')</option>';
  }).join('') + '<option value="">직접 입력 (기타 배당)</option>';

  var receiptFormHtml =
    '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 10px; margin-bottom:9px;">' +
      '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px; flex-wrap:wrap;">' +
        '<span style="font-size:0.72rem; font-weight:800; color:#0f172a;">실제 배당 수령 기록 (원/달러 분리)</span>' +
        '<button type="button" class="quick-pick-btn" data-batchdiv="1" style="background:#ecfdf5; color:#047857; border-color:#a7f3d0;">' + selM + '월 배당 일괄 수령</button>' +
      '</div>' +
      '<div style="display:grid; grid-template-columns:1.35fr 0.65fr 1fr; gap:5px; margin-bottom:6px;">' +
        '<select id="divReceiveTicker" class="inline-inp" style="padding:6px 6px; font-size:0.71rem; min-width:0;">' + divOptsHtml + '</select>' +
        '<select id="divReceiveCurrency" class="inline-inp" style="padding:6px 5px; font-size:0.71rem; min-width:0;">' +
          '<option value="KRW">KRW</option>' +
          '<option value="USD">USD</option>' +
        '</select>' +
        '<input type="number" id="divReceiveAmount" class="inline-inp" placeholder="세후 입금액" min="0" step="any" style="padding:6px 6px; font-size:0.71rem; min-width:0;" />' +
      '</div>' +
      '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">' +
        '<label style="display:inline-flex; align-items:center; gap:5px; font-size:0.7rem; font-weight:700; color:#475569; cursor:pointer;">' +
          '<input type="checkbox" id="divAddToCashChk" checked /> 보유 현금(원/달러 예수금)에 합산' +
        '</label>' +
        '<button type="button" class="btn-sync" data-adddivlog="1" style="padding:5px 10px; font-size:0.71rem;">수령 기록</button>' +
      '</div>' +
    '</div>';

  var rowsHtml = !dividendPayingItems.length
    ? '<div class="empty-state" style="margin-bottom:8px;">배당이 지급되는 보유 종목이 없습니다.</div>'
    : dividendPayingItems.map(function(it) {
        var paysSel = !!it.paysSelectedMonth;
        var isUsd = it.currency === 'USD';
        var st = it.selectedStatus || 'none';
        var statusBadge = !paysSel
          ? '<span class="pill-nopay">미지급</span>'
          : (st === 'confirmed'
              ? '<span class="pill-pay" style="background:#047857; color:#ffffff;">' + selM + '월 공시 확정</span>'
              : (st === 'learned'
                  ? '<span class="pill-pay" style="background:#eff6ff; color:#1d4ed8;">' + selM + '월 실수령 보정</span>'
                  : (st === 'lastDps'
                      ? '<span class="pill-pay">' + selM + '월 최근공시 예상</span>'
                      : '<span class="pill-pay">' + selM + '월 배당률 예상</span>')));

        var rightHtml = paysSel
          ? (isUsd
              ? '<div style="text-align:right; flex-shrink:0;"><div style="font-weight:800; color:#047857;">세후 ' + formatUSD(it.selectedNetNative) + '</div><div style="font-size:0.69rem; color:#64748b;">약 ' + formatKRW(it.selectedNetKRW) + ' (세율 ' + it.appliedTaxRate + '%)</div></div>'
              : '<div style="text-align:right; flex-shrink:0;"><div style="font-weight:800; color:#047857;">세후 ' + formatKRW(it.selectedNetKRW) + '</div><div style="font-size:0.69rem; color:#64748b;">세전 ' + formatKRW(it.selectedGrossKRW) + ' (' + it.appliedTaxRate + '%)</div></div>')
          : '<div style="text-align:right; flex-shrink:0;"><div style="font-weight:700; color:#94a3b8;">' + (isUsd ? '$0.00' : '0원') + '</div><div style="font-size:0.69rem; color:#94a3b8;">연 세후 ' + (isUsd ? formatUSD(it.annualNetNative) : formatKRW(it.annualNetKRW)) + '</div></div>';

        return '<div class="div-row"><div><div style="font-weight:700; color:#0f172a;">' + it.name + '<span class="acct-tag">' + it.account + '</span>' + statusBadge + '</div><div style="font-size:0.7rem; color:#64748b; margin-top:2px;">연 ' + it.divYield.toFixed(1) + '% · ' + it.freqLabel + '</div></div>' + rightHtml + '</div>';
      }).join('');

  var divLogs = Array.isArray(state.dividendLogs) ? state.dividendLogs.slice(0, 8) : [];
  var logsHtml = divLogs.length
    ? '<div style="margin-top:9px; padding-top:8px; border-top:1px dashed #cbd5e1;">' +
        '<div style="font-size:0.71rem; font-weight:800; color:#475569; margin-bottom:5px;">최근 배당 수령 내역 (' + state.dividendLogs.length + '건)</div>' +
        divLogs.map(function(dl) {
          var isU = dl.currency === 'USD';
          var amtShow = isU
            ? ('+' + formatUSD(dl.netAmount) + ' <span style="font-size:0.67rem; color:#64748b;">(약 ' + formatKRW(dl.netAmountKRW) + ')</span>')
            : ('+' + formatKRW(dl.netAmount != null ? dl.netAmount : dl.netAmountKRW));
          var cashTag = Number(dl.cashCreditedQty) > 0
            ? (' · <span style="color:#047857; font-weight:700;">' + (dl.cashCurrency === 'USD' ? '달러 현금 합산' : '원화 현금 합산') + '</span>')
            : '';
          return '<div class="trade-row" style="padding:6px 9px; margin-bottom:5px;">' +
            '<div><b>' + dl.name + '</b> <span class="acct-tag">' + (dl.account || '일반계좌') + '</span> · <b style="color:#1d4ed8;">' + amtShow + '</b>' + cashTag +
              '<div style="font-size:0.66rem; color:#64748b; margin-top:1px;">' + dl.date + (dl.note ? ' · ' + dl.note : '') + '</div>' +
            '</div>' +
            '<button type="button" class="btn-del-sm" data-deldivlog="' + dl.divLogId + '">취소</button>' +
          '</div>';
        }).join('') +
      '</div>'
    : '';

  detailBox.innerHTML = summaryHtml + reinvestBannerHtml + receiptFormHtml + rowsHtml + logsHtml;
  syncDivReceiveFormInputs();
}

function populateTradeSelect() {
  var sel = document.getElementById('tradeTicker');
  var dcaSel = document.getElementById('dcaTickerSelect');
  var tradeableHoldings = (state.holdings || []).filter(function(h) {
    return h && !isCashSymbol(String(h.symbol || h.id || '').toUpperCase().trim());
  });

  var optsHtml = !tradeableHoldings.length
    ? '<option value="">등록된 종목이 없습니다</option>'
    : tradeableHoldings.map(function(h) {
        var unitLbl = getHoldingUnitLabel(h);
        var avgTxt = h.currency === 'USD'
          ? '평단 $' + (Number(h.avgBuyPrice) || Number(h.price) || 0).toFixed(2)
          : '평단 ' + Math.round(Number(h.avgBuyPrice) || Number(h.price) || 0).toLocaleString('ko-KR') + '원';
        return '<option value="' + h.id + '">' + h.name + ' · ' + formatAccountBadgeText(h) + ' (' + h.qty + unitLbl + ' · ' + avgTxt + ')</option>';
      }).join('');

  if (sel) {
    var cur = sel.value;
    sel.innerHTML = optsHtml;
    if (cur && tradeableHoldings.some(function(h) { return h.id === cur; })) sel.value = cur;
  }
  if (dcaSel) {
    var allOptsHtml = !(state.holdings || []).length
      ? '<option value="">등록된 종목이 없습니다</option>'
      : (state.holdings || []).map(function(h) {
          var symU = String(h.symbol || h.id || '').toUpperCase().trim();
          var unitLbl = getHoldingUnitLabel(h);
          var avgTxt = isCashSymbol(symU)
            ? (h.currency === 'USD' ? '단가 $1' : '단가 1원')
            : (h.currency === 'USD'
                ? '평단 $' + (Number(h.avgBuyPrice) || Number(h.price) || 0).toFixed(2)
                : '평단 ' + Math.round(Number(h.avgBuyPrice) || Number(h.price) || 0).toLocaleString('ko-KR') + '원');
          return '<option value="' + h.id + '">' + h.name + ' · ' + formatAccountBadgeText(h) + ' (' + h.qty + unitLbl + ' · ' + avgTxt + ')</option>';
        }).join('');
    var curDca = dcaSel.value;
    dcaSel.innerHTML = allOptsHtml;
    if (curDca && (state.holdings || []).some(function(h) { return h.id === curDca; })) dcaSel.value = curDca;
  }
  prefillTradePrice();
}

function prefillTradePrice() {
  var sel = document.getElementById('tradeTicker');
  var h = sel ? state.holdings.find(function(x) { return x.id === sel.value; }) : null;
  var helperLbl = document.getElementById('buyAmtHelperLabel');
  if (!h) {
    document.getElementById('tradePrice').value = '';
    if (helperLbl) helperLbl.textContent = '금액 입력 시 수량 자동환산';
    if (activeTradeSide === 'SELL') updateSellPreview();
    else updateBuyPreview();
    return;
  }
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var unitTxt = h.currency === 'USD' ? 'USD' : 'KRW';
  document.getElementById('tradePriceLabel').textContent = '체결 단가 (' + unitTxt + ')';
  if (helperLbl) helperLbl.textContent = '금액 입력 시 수량 자동환산 (' + unitTxt + ')';
  document.getElementById('tradePrice').value = isCashSymbol(symU) ? getCashUnitPrice(symU) : h.price;
  if (activeTradeSide === 'SELL') updateSellPreview();
  else updateBuyPreview();
}

async function verifyTickerAvailability(rawCode, matchedKnown) {
  var code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { ok: false, price: null, reason: '종목이름 또는 티커를 입력해 주세요' };
  if (isCashSymbol(code)) return { ok: true, price: getCashUnitPrice(code), reason: '' };
  if (isPhysicalGoldSymbol(code)) return { ok: true, price: getLiveGoldKrw1g() || 155000, reason: '' };

  try {
    var res = await fetch('/api/market?tickers=' + encodeURIComponent(code) + '&t=' + Date.now(), { cache: 'no-store' });
    if (res.ok) {
      var data = await res.json();
      var baseSym = normalizeKoreanCodeInput(code);
      var liveP = data && data.prices && (data.prices[code] || data.prices[baseSym]);
      var liveNm = data && data.names && (data.names[code] || data.names[baseSym]) || '';
      var liveCur = data && data.currencies && (data.currencies[code] || data.currencies[baseSym]) || '';
      var liveDiv = data && data.dividends && (data.dividends[code] || data.dividends[baseSym]) || null;
      if (typeof liveP === 'number' && !isNaN(liveP) && liveP > 0) {
        return { ok: true, price: liveP, name: liveNm, currency: liveCur, dividendInfo: liveDiv, reason: '' };
      }
    }
  } catch (e) {}

  try {
    var fb = await fetchFallbackYahooBars(code);
    var lastBar = fb && fb.bars && fb.bars.length ? fb.bars[fb.bars.length - 1] : null;
    var metaReg = fb && fb.meta && typeof fb.meta.regularMarketPrice === 'number' && fb.meta.regularMarketPrice > 0 ? fb.meta.regularMarketPrice : null;
    var fbNm = fb && fb.meta && (fb.meta.shortName || fb.meta.longName) ? String(fb.meta.shortName || fb.meta.longName).trim() : '';
    var fbCur = fb && fb.meta && fb.meta.currency ? String(fb.meta.currency).trim().toUpperCase() : '';
    var resolvedPrice = metaReg || (lastBar && typeof lastBar.c === 'number' && lastBar.c > 0 ? lastBar.c : null);
    if (resolvedPrice) return { ok: true, price: resolvedPrice, name: fbNm, currency: fbCur, reason: '' };
  } catch (e) {}

  if (!matchedKnown && !/^[A-Z0-9.\-^=]{1,12}$/.test(code)) {
    return { ok: false, price: null, reason: '등록 오류: "' + code + '" 종목명을 자동 인식하지 못했습니다' };
  }
  return { ok: false, price: null, reason: '등록 오류: "' + code + '" 종목 시세를 인식할 수 없어 추가되지 않았습니다' };
}

async function addCustomStock() {
  var addBtn = document.getElementById('btnAddCustomStock');
  if (addBtn && addBtn.disabled) return;
  var rawCodeInput = (document.getElementById('newTickerCode').value || '').trim();
  if (!rawCodeInput) { showToast('등록 오류: 종목이름 또는 티커를 입력해 주세요'); return; }

  var rawName = (document.getElementById('newTickerName').value || '').trim();
  var bucket = document.getElementById('newTickerBucket').value;
  var accountType = resolveAccountCategory(document.getElementById('newTickerAccount').value || '일반계좌');
  var customAccount = (document.getElementById('newTickerCustomAccount').value || '').trim();
  var finalAccount = customAccount ? (customAccount + ' · ' + accountType) : accountType;

  var qty = parseFloat(document.getElementById('newTickerQty').value);
  if (isNaN(qty) || qty < 0) qty = 0;
  var rawAvgCost = parseFloat(document.getElementById('newTickerAvgCost').value);
  var rawYield = parseFloat(document.getElementById('newTickerDivYield').value);
  var rawFreq = document.getElementById('newTickerDivFreq').value;
  var curSelEl = document.getElementById('newTickerCurrency');
  var rawCurChoice = curSelEl ? String(curSelEl.value || 'AUTO').toUpperCase() : 'AUTO';

  var resolved = resolveTickerInput(rawCodeInput);
  if (!resolved.matchedKnown && rawCodeInput) {
    if (addBtn) { addBtn.disabled = true; addBtn.textContent = '종목 검색 중...'; }
    var searched = await lookupTickerFromSearch(rawCodeInput);
    if (searched) resolved = searched;
  }
  var rawCode = resolved.symbol;
  if (addBtn) { addBtn.disabled = true; addBtn.textContent = '종목 인식 확인 중...'; }

  try {
    var check = await verifyTickerAvailability(rawCode, resolved.matchedKnown);
    if (!check || !check.ok || !check.price || check.price <= 0) {
      showToast((check && check.reason) || ('등록 오류: "' + rawCodeInput + '" 종목을 인식할 수 없습니다'));
      return;
    }
    var isCashItem = isCashSymbol(rawCode);
    var isGold1g = isPhysicalGoldSymbol(rawCode);
    var isUsdCash = rawCode === 'CASH_USD';
    var autoFetchedName = (check && check.name) ? String(check.name).trim() : '';
    var resolvedName = rawName || ((resolved.name && resolved.name !== rawCode) ? resolved.name : (autoFetchedName || resolved.name || rawCode));
    var srvCur = (check && (check.currency === 'KRW' || check.currency === 'USD')) ? check.currency : '';
    var hasManualCur = !isCashItem && !isGold1g && (rawCurChoice === 'KRW' || rawCurChoice === 'USD');
    var finalCur = 'USD';
    if (isCashItem) {
      finalCur = isUsdCash ? 'USD' : 'KRW';
    } else if (isGold1g) {
      finalCur = 'KRW';
    } else if (hasManualCur) {
      finalCur = rawCurChoice;
    } else if (srvCur === 'KRW' || srvCur === 'USD') {
      finalCur = srvCur;
    } else if (isDomesticKrwAssetLike(rawCode, resolvedName)) {
      finalCur = 'KRW';
    }
    var isKorean = (finalCur === 'KRW');
    var fx = Number(state.fxRate) || 1327.73;
    var verifiedPrice = isCashItem ? getCashUnitPrice(rawCode) : Number(check.price);
    var initialAvgCost = isCashItem ? verifiedPrice : ((!isNaN(rawAvgCost) && rawAvgCost > 0) ? rawAvgCost : verifiedPrice);
    var addPrincipalKRW = Math.round(qty * initialAvgCost * (isKorean ? 1 : fx));

    var guessed = guessDividendInfo(rawCode, resolvedName, bucket);
    var srvDiv = check && check.dividendInfo;
    var autoYieldVal = (srvDiv && typeof srvDiv.divYield === 'number' && !isNaN(srvDiv.divYield) && srvDiv.divYield > 0)
      ? srvDiv.divYield
      : guessed.divYield;
    var autoFreqVal = (srvDiv && srvDiv.divFreq && srvDiv.divFreq !== 'none')
      ? srvDiv.divFreq
      : guessed.divFreq;
    var finalYield = isCashItem ? 0 : ((!isNaN(rawYield) && rawYield >= 0) ? Math.min(100, rawYield) : autoYieldVal);
    var finalFreq = isCashItem ? 'none' : ((rawFreq && rawFreq !== 'auto') ? rawFreq : autoFreqVal);
    if (finalFreq === 'none') finalYield = 0;

    if (!state.regularPrices) state.regularPrices = {};
    if (!isGold1g && !isCashItem) state.regularPrices[rawCode] = verifiedPrice;

    var existing = state.holdings.find(function(h) {
      if (!h) return false;
      var hSym = String(h.symbol || h.id || '').toUpperCase().trim();
      if (hSym !== rawCode || getHoldingAccountCategory(h) !== accountType) return false;
      var hAcct = String(h.account || '').trim();
      if (!hAcct || hAcct === accountType || hAcct === finalAccount) return true;
      var baseCustom = String(customAccount || '').trim();
      return baseCustom && hAcct.indexOf(baseCustom) !== -1;
    });

    if (existing) {
      if (!isCashItem && existing.currency !== finalCur) {
        if (finalCur === 'KRW') repairMismatchedKrwHolding(existing, state, true);
        existing.currency = finalCur;
        existing.principalKRW = Math.round((Number(existing.qty) || 0) * (Number(existing.avgBuyPrice) || verifiedPrice) * (finalCur === 'USD' ? fx : 1));
      }
      if (hasManualCur) existing.currencyManual = true;
      var oldCostTotal = existing.qty * (existing.avgBuyPrice || existing.price);
      var newQty = Number((existing.qty + qty).toFixed(6));
      existing.qty = newQty;
      if (!isCashItem && newQty > 0) existing.avgBuyPrice = Number(((oldCostTotal + qty * initialAvgCost) / newQty).toFixed(4));
      if (isCashItem) existing.avgBuyPrice = verifiedPrice;
      existing.principalKRW = getHoldingPrincipalKRW(existing, fx) + addPrincipalKRW;
      if (rawName) existing.name = rawName;
      else if (autoFetchedName && (!existing.name || existing.name === rawCode)) existing.name = autoFetchedName;
      existing.bucket = bucket; existing.price = verifiedPrice;
      existing.account = finalAccount; existing.accountCategory = accountType;
      existing.divYield = finalYield; existing.divFreq = finalFreq;
      delete existing.splitSnapshot;
      if (qty > 0) {
        if (isCashItem) markCashHoldingChanged(existing, qty, isUsdCash, '현금 추가', '');
        else markHoldingTradeChanged(existing, qty, '추가 등록');
      }
    } else {
      var newHoldingObj = {
        id: (isCashItem ? 'CASH_' : 'CUSTOM_') + rawCode + '_' + Date.now() + '_' + Math.floor(Math.random() * 100),
        symbol: rawCode, name: resolvedName, bucket: bucket, account: finalAccount, accountCategory: accountType,
        currency: finalCur, currencyManual: hasManualCur, qty: qty, price: verifiedPrice, avgBuyPrice: initialAvgCost,
        principalKRW: addPrincipalKRW, divYield: finalYield, divFreq: finalFreq, builtIn: false
      };
      if (qty > 0) {
        if (isCashItem) markCashHoldingChanged(newHoldingObj, qty, isUsdCash, '현금 등록', '');
        else markHoldingTradeChanged(newHoldingObj, qty, '신규 등록');
      }
      state.holdings.push(newHoldingObj);
    }

    if (!isCashItem && isIsaAccountName(accountType) && addPrincipalKRW > 0) {
      adjustAnnualIsaDeposit(addPrincipalKRW);
    }

    ['newTickerCode', 'newTickerName', 'newTickerCustomAccount', 'newTickerQty', 'newTickerAvgCost', 'newTickerDivYield'].forEach(function(id) { document.getElementById(id).value = ''; });
    document.getElementById('newTickerDivFreq').value = 'auto';
    if (curSelEl) curSelEl.value = 'AUTO';
    if (typeof window !== 'undefined' && typeof window.syncNewTickerCashMode === 'function') window.syncNewTickerCashMode();
    saveState(); populateTradeSelect(); renderAll();
    if (!isCashItem) syncMarketData(false);
    showToast(resolvedName + ' (' + formatAccountBadgeText({ account: finalAccount, accountCategory: accountType }) + ') 등록 완료');
  } finally {
    if (addBtn) { addBtn.disabled = false; addBtn.textContent = '종목 등록'; }
  }
}

function removeHolding(id) {
  var h = state.holdings.find(function(x) { return x.id === id; });
  if (!h) return;
  openConfirmDialog({
    title: '종목 삭제',
    message: h.name + ' (' + formatAccountBadgeText(h) + ') 항목을 삭제할까요?',
    confirmText: '삭제',
    danger: true,
    onConfirm: function() {
      state.holdings = state.holdings.filter(function(x) { return x.id !== id; });
      state.dcaRules = state.dcaRules.filter(function(r) { return r.tickerId !== id; });
      saveState(); populateTradeSelect(); renderAll(); showToast(h.name + ' 삭제 완료');
    }
  });
}

function submitTrade() {
  var id = document.getElementById('tradeTicker').value;
  var qty = parseFloat(document.getElementById('tradeQty').value);
  var rawPrice = parseFloat(document.getElementById('tradePrice').value);
  if (!id) { showToast('먼저 종목을 추가해 주세요'); return; }
  var h = state.holdings.find(function(x) { return x.id === id; });
  if (!h) return;
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var isCashItem = isCashSymbol(symU);
  var price = isCashItem ? getCashUnitPrice(symU) : rawPrice;
  if (!qty || qty <= 0 || (!isCashItem && (!price || price <= 0))) { showToast('수량과 체결 단가를 입력해 주세요'); return; }

  var now = new Date();
  var todayYmd = getTodayDateStr();
  var tradeDateInp = document.getElementById('tradeDate');
  var rawTradeDate = tradeDateInp && tradeDateInp.value ? String(tradeDateInp.value).trim() : '';
  var logYear = now.getFullYear();
  var dateStr = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawTradeDate)) {
    var dParts = rawTradeDate.split('-');
    var parsedYr = parseInt(dParts[0], 10);
    if (!isNaN(parsedYr) && parsedYr >= 2000 && parsedYr <= 2100) logYear = parsedYr;
    if (rawTradeDate !== todayYmd) {
      dateStr = rawTradeDate + ' (소급)';
    }
  }
  var useCashEl = document.getElementById('tradeUseCashToggle');
  var useCash = !useCashEl || !!useCashEl.checked;
  var fx = Number(state.fxRate) || 1327.73, mult = h.currency === 'USD' ? fx : 1;
  var acctCat = getHoldingAccountCategory(h);
  var acctBadge = formatAccountBadgeText(h);

  if (activeTradeSide === 'SELL') {
    if (qty > h.qty + 0.00001) { showToast('보유 수량(' + h.qty + ')보다 많이 매도할 수 없습니다'); return; }
    var avgCost = Number(h.avgBuyPrice) || Number(h.price) || price;
    var prevPrincipal = getHoldingPrincipalKRW(h, fx);
    var sellRatio = h.qty > 0 ? Math.min(1, qty / h.qty) : 1;
    var reducedPrincipalKRW = Math.round(prevPrincipal * sellRatio);
    var grossProceedsKRW = Math.round(price * qty * mult);
    var realizedGainKRW = isCashItem
      ? 0
      : ((h.currency === 'USD' && prevPrincipal > 0)
          ? (grossProceedsKRW - reducedPrincipalKRW)
          : Math.round((price - avgCost) * qty * mult));
    var proceedsUnit = qty * price;
    var cashCredit = (!isCashItem && useCash)
      ? creditProceedsToCashHolding(h.account || acctCat, h.currency || 'KRW', proceedsUnit, h.bucket, fx, h.name, acctCat)
      : null;

    h.qty = Math.max(0, Number((h.qty - qty).toFixed(6)));
    h.principalKRW = Math.max(0, prevPrincipal - reducedPrincipalKRW);
    if (!isCashItem) {
      h.price = price;
      var sellPriceDisp = h.currency === 'USD' ? ('$' + Number(price).toFixed(2)) : (Math.round(price).toLocaleString('ko-KR') + '원');
      markHoldingTradeChanged(h, -qty, '매도 반영 · ' + sellPriceDisp);
    }

    state.logs.unshift({
      logId: Date.now(), side: 'SELL', year: logYear, date: dateStr, tickerId: h.id, name: h.name,
      account: h.account || acctCat, accountCategory: acctCat, currency: h.currency, qty: qty, price: price,
      avgBuyPrice: avgCost, realizedGainKRW: realizedGainKRW, deltaPrincipalKRW: -reducedPrincipalKRW,
      cgtSubject: isOverseasCgtSubject(h),
      cashCreditedId: cashCredit ? cashCredit.cashId : null,
      cashCreditedQty: cashCredit ? cashCredit.addedQty : 0,
      cashCreditedPrincipalKRW: cashCredit ? cashCredit.addedPrincipalKRW : 0
    });
    document.getElementById('tradeQty').value = '';
    saveState(); populateTradeSelect(); renderAll();
    if (cashCredit && cashCredit.addedQty > 0) {
      var cashToastAmt = formatCashShortAmt(cashCredit.addedQty, h.currency === 'USD');
      showToast(h.name + ' 매도 완료 · ' + cashToastAmt + ' 현금 합산');
    } else {
      showToast(h.name + ' (' + acctBadge + ') -' + qty + ' 매도 완료' + (!useCash ? ' (현금 미합산)' : ''));
    }
  } else {
    var prevAvg = Number(h.avgBuyPrice) || Number(h.price) || price, prevQty = Number(h.qty) || 0;
    var prevPrincipalBuy = getHoldingPrincipalKRW(h, fx);
    var addedPrincipalKRW = Math.round(qty * price * mult);
    var nextQty = Number((prevQty + qty).toFixed(6));
    var buyUnitAmt = qty * price;
    var cashDeduct = (!isCashItem && useCash)
      ? deductCashForBuyHolding(h.account || acctCat, h.currency || 'KRW', buyUnitAmt, fx, h.name, acctCat)
      : null;

    h.qty = nextQty;
    h.avgBuyPrice = isCashItem ? price : Number((nextQty > 0 ? ((prevQty * prevAvg + qty * price) / nextQty) : price).toFixed(4));
    h.principalKRW = prevPrincipalBuy + addedPrincipalKRW;
    if (!isCashItem) {
      h.price = price;
      var buyPriceDisp = h.currency === 'USD' ? ('$' + Number(price).toFixed(2)) : (Math.round(price).toLocaleString('ko-KR') + '원');
      markHoldingTradeChanged(h, qty, '매수 반영 · ' + buyPriceDisp);
    }

    var isIsaTrade = !isCashItem && isIsaAccountName(acctCat) && logYear === now.getFullYear();
    var prevIsaBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
    if (isIsaTrade) adjustAnnualIsaDeposit(addedPrincipalKRW);
    var nextIsaBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
    var isaBalDelta = isIsaTrade ? Math.max(0, nextIsaBal - prevIsaBal) : 0;

    state.logs.unshift({
      logId: Date.now(), side: 'BUY', year: logYear, date: dateStr, tickerId: h.id, name: h.name,
      account: h.account || acctCat, accountCategory: acctCat, currency: h.currency, qty: qty, price: price,
      prevAvgBuyPrice: prevAvg, deltaPrincipalKRW: addedPrincipalKRW,
      isaAnnualAddedKRW: isIsaTrade ? addedPrincipalKRW : 0,
      isaInitialBalanceAddedKRW: isaBalDelta,
      cashDeductedId: cashDeduct ? cashDeduct.cashId : null,
      cashDeductedQty: cashDeduct ? cashDeduct.deductedQty : 0,
      cashDeductedPrincipalKRW: cashDeduct ? cashDeduct.deductedPrincipalKRW : 0,
      cashDeductSummary: cashDeduct ? cashDeduct.summaryText : '',
      cashDeductions: cashDeduct ? cashDeduct.deductions : []
    });
    document.getElementById('tradeQty').value = '';
    var amtInp = document.getElementById('tradeAmountInput');
    if (amtInp) amtInp.value = '';
    saveState(); populateTradeSelect(); renderAll();
    if (cashDeduct && cashDeduct.deductions && cashDeduct.deductions.length) {
      var extraPartial = cashDeduct.partialCover ? (' · 부족 ' + formatKRW(cashDeduct.unfundedKrwEquiv) + ' 외부자금') : '';
      showToast(h.name + ' (' + acctBadge + ') +' + qty + ' 매수 완료 · 현금 ' + cashDeduct.summaryText + extraPartial);
    } else {
      showToast(h.name + ' (' + acctBadge + ') +' + qty + ' 매수 완료 (현금 차감 없음)');
    }
  }
}

function deleteLog(logId) {
  var idx = state.logs.findIndex(function(l) { return l.logId === logId; });
  if (idx === -1) return;
  var log = state.logs[idx];
  var h = state.holdings.find(function(x) { return x.id === log.tickerId; });
  var fx = Number(state.fxRate) || 1327.73;

  if (h) {
    clearHoldingTradeMarks(h);
    var curP = getHoldingPrincipalKRW(h, fx);
    var symCancel = String(h.symbol || h.id || '').toUpperCase().trim();
    if (log.side === 'SELL') {
      h.qty = Number(((Number(h.qty) || 0) + (Number(log.qty) || 0)).toFixed(6));
      if (typeof log.deltaPrincipalKRW === 'number') h.principalKRW = Math.max(0, curP - log.deltaPrincipalKRW);
      if (log.cashCreditedId && Number(log.cashCreditedQty) > 0) {
        var cashH = state.holdings.find(function(c) { return c && c.id === log.cashCreditedId; });
        if (cashH) {
          var isUsdC = cashH.currency === 'USD';
          var prevCashPrinS = getHoldingPrincipalKRW(cashH, fx);
          var subCashPrinS = (typeof log.cashCreditedPrincipalKRW === 'number' && log.cashCreditedPrincipalKRW > 0)
            ? log.cashCreditedPrincipalKRW
            : Math.round(Number(log.cashCreditedQty) * (isUsdC ? fx : 1));
          var nextCashQ = Math.max(0, Number(((Number(cashH.qty) || 0) - Number(log.cashCreditedQty)).toFixed(isUsdC ? 4 : 0)));
          cashH.qty = nextCashQ;
          cashH.principalKRW = nextCashQ <= 0 ? 0 : (isUsdC ? Math.max(0, Math.round(prevCashPrinS - subCashPrinS)) : Math.round(nextCashQ));
          clearCashChangeMarks(cashH);
        }
      }
    } else {
      var prevHoldQty = Number(h.qty) || 0;
      var curHoldAvg = Number(h.avgBuyPrice) || Number(h.price) || 0;
      var nextHoldQty = Math.max(0, Number((prevHoldQty - (Number(log.qty) || 0)).toFixed(6)));
      var nextHoldPrin = typeof log.deltaPrincipalKRW === 'number'
        ? Math.max(0, curP - log.deltaPrincipalKRW)
        : Math.round(nextHoldQty * curHoldAvg * (h.currency === 'USD' ? fx : 1));
      h.qty = nextHoldQty;
      h.principalKRW = nextHoldQty <= 0 ? 0 : nextHoldPrin;
      if (!isCashSymbol(symCancel)) {
        if (nextHoldQty <= 0) {
          if (typeof log.prevAvgBuyPrice === 'number' && log.prevAvgBuyPrice > 0) h.avgBuyPrice = log.prevAvgBuyPrice;
        } else {
          var remNativeCost = prevHoldQty * curHoldAvg - (Number(log.qty) || 0) * (Number(log.price) || 0);
          if (remNativeCost > 0) {
            h.avgBuyPrice = Number((remNativeCost / nextHoldQty).toFixed(4));
          } else if (nextHoldPrin > 0) {
            h.avgBuyPrice = Number((nextHoldPrin / (nextHoldQty * (h.currency === 'USD' ? fx : 1))).toFixed(4));
          } else if (typeof log.prevAvgBuyPrice === 'number' && log.prevAvgBuyPrice > 0) {
            h.avgBuyPrice = log.prevAvgBuyPrice;
          }
        }
      }
      var deductList = (Array.isArray(log.cashDeductions) && log.cashDeductions.length)
        ? log.cashDeductions
        : ((log.cashDeductedId && Number(log.cashDeductedQty) > 0)
            ? [{
                cashId: log.cashDeductedId,
                deductedQty: Number(log.cashDeductedQty),
                deductedPrincipalKRW: Number(log.cashDeductedPrincipalKRW) || 0
              }]
            : []);
      deductList.forEach(function(dItem) {
        if (!dItem || !dItem.cashId || !(Number(dItem.deductedQty) > 0)) return;
        var cashBuyH = state.holdings.find(function(c) { return c && c.id === dItem.cashId; });
        if (!cashBuyH) return;
        var isUsdB = cashBuyH.currency === 'USD';
        var prevCashPrinB = getHoldingPrincipalKRW(cashBuyH, fx);
        var addCashPrinB = (typeof dItem.deductedPrincipalKRW === 'number' && dItem.deductedPrincipalKRW > 0)
          ? dItem.deductedPrincipalKRW
          : Math.round(Number(dItem.deductedQty) * (isUsdB ? fx : 1));
        var restoredCashQ = Number(((Number(cashBuyH.qty) || 0) + Number(dItem.deductedQty)).toFixed(isUsdB ? 4 : 0));
        cashBuyH.qty = restoredCashQ;
        cashBuyH.principalKRW = isUsdB ? Math.round(prevCashPrinB + addCashPrinB) : Math.round(restoredCashQ);
        clearCashChangeMarks(cashBuyH);
      });
    }
  }

  if (log.side !== 'SELL') {
    var mult = log.currency === 'USD' ? fx : 1;
    var fallbackAmt = Math.round((Number(log.qty) || 0) * (Number(log.price) || 0) * mult);
    var logCat = resolveAccountCategory(log.accountCategory || log.account);
    var annualRestore = (typeof log.isaAnnualAddedKRW === 'number' && log.isaAnnualAddedKRW > 0)
      ? log.isaAnnualAddedKRW
      : (isIsaAccountName(logCat) ? fallbackAmt : 0);
    var balRestore = (typeof log.isaInitialBalanceAddedKRW === 'number' && log.isaInitialBalanceAddedKRW > 0)
      ? log.isaInitialBalanceAddedKRW
      : annualRestore;

    if (annualRestore > 0) {
      var curAnnual = Math.max(0, Math.round(Number(state.isaAnnualUsedKRW) || 0));
      state.isaAnnualUsedKRW = Math.max(0, curAnnual - annualRestore);
    }
    if (balRestore > 0) {
      var curBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
      state.isaInitialBalanceKRW = Math.max(0, curBal - balRestore);
    }
  }

  state.logs.splice(idx, 1);
  if (typeof syncIsaInputsFromState === 'function') syncIsaInputsFromState();
  saveState(); populateTradeSelect(); renderAll();
  showToast('체결 내역이 취소되었습니다');
}

function promptAdjustPrincipal(id) {
  var h = state.holdings.find(function(x) { return x.id === id; });
  if (!h) return;
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  if (isCashSymbol(symU)) { showToast('현금 항목은 수량(금액) 변경으로 바로 반영됩니다', true); return; }
  var fx = Number(state.fxRate) || 1327.73;
  var curP = getHoldingPrincipalKRW(h, fx);
  openPromptDialog({
    title: '순투입 원금 보정',
    message: h.name + ' (' + formatAccountBadgeText(h) + ') 순투입 원금(원)을 입력하세요.\n현재 원금: ' + curP.toLocaleString('ko-KR') + '원',
    defaultValue: String(curP),
    inputType: 'number',
    confirmText: '보정 적용',
    onConfirm: function(input) {
      var num = parseFloat(String(input == null ? '' : input).replace(/,/g, ''));
      if (isNaN(num) || num < 0) { showToast('0 이상의 숫자를 입력해 주세요'); return; }
      var tgt = state.holdings.find(function(x) { return x.id === id; });
      if (!tgt) return;
      tgt.principalKRW = Math.round(num);
      if (tgt.qty > 0) {
        var mult = tgt.currency === 'USD' ? fx : 1;
        tgt.avgBuyPrice = Number((tgt.principalKRW / (tgt.qty * mult)).toFixed(4));
      }
      saveState(); renderAll();
      showToast(tgt.name + ' 투입 원금이 보정되었습니다');
    }
  });
}

function updateHoldingDirect(id, field, val) {
  var h = state.holdings.find(function(x) { return x.id === id; });
  if (!h) return;
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  if (field === 'bucket') {
    if (!state.buckets.some(function(b) { return b && b.key === val; })) return;
    h.bucket = val; saveState(); renderAll(); showToast(h.name + ' → "' + val + '" 자산군으로 변경됨'); return;
  }
  if (field === 'divFreq') {
    if (isCashSymbol(symU)) { h.divFreq = 'none'; h.divYield = 0; saveState(); renderAll(); return; }
    h.divFreq = val; h.divManual = true; if (val === 'none') h.divYield = 0;
  }
  else if (field === 'account') {
    var nextCat = resolveAccountCategory(val);
    h.accountCategory = nextCat;
    var rawCurAcct = String(h.account || '').trim();
    var partsCur = rawCurAcct ? rawCurAcct.split(/[·/|+]+/).map(function(s) { return s.trim(); }).filter(Boolean) : [];
    var customOnly = partsCur.filter(function(p) {
      return p !== '중개형 ISA' && p !== '연금저축' && p !== '일반계좌' && p !== '기타' && resolveAccountCategory(p) !== nextCat;
    });
    h.account = customOnly.length ? (customOnly.join(' · ') + ' · ' + nextCat) : nextCat;
    saveState(); populateTradeSelect(); renderAll();
    showToast(h.name + ' 계좌 유형이 "' + nextCat + '"(으)로 변경되었습니다');
    return;
  }
  else if (field === 'customAccount') {
    var catForCustom = getHoldingAccountCategory(h);
    var cleanCustomVal = String(val == null ? '' : val).trim();
    if (typeof window !== 'undefined' && window._pendingCustomAcctMap && window._pendingCustomAcctMap.hasOwnProperty(id)) {
      delete window._pendingCustomAcctMap[id];
    }
    h.accountCategory = catForCustom;
    h.account = cleanCustomVal ? (cleanCustomVal + ' · ' + catForCustom) : catForCustom;
    saveState(); populateTradeSelect(); renderAll();
    showToast(h.name + ' 계좌명이 "' + h.account + '"(으)로 반영되었습니다');
    return;
  }
  else if (field === 'stopLossPct') {
    var trimmedSl = String(val == null ? '' : val).trim();
    if (!trimmedSl) {
      delete h.stopLossPct;
    } else {
      var slNum = parseFloat(trimmedSl);
      if (isNaN(slNum) || slNum <= 0) {
        delete h.stopLossPct;
      } else {
        h.stopLossPct = Math.min(90, Math.max(1, Number(slNum.toFixed(1))));
      }
    }
    saveState(); renderAll();
    showToast(h.name + (h.stopLossPct ? (' 개별 손절 기준 -' + h.stopLossPct + '% 적용') : ' 기본 손절 기준 사용'));
    return;
  }
  else if (field === 'currency') {
    if (isCashSymbol(symU) || isPhysicalGoldSymbol(symU)) return;
    var nextCurVal = String(val || '').toUpperCase() === 'USD' ? 'USD' : 'KRW';
    h.currency = nextCurVal;
    h.currencyManual = true;
    var fxForCur = Number(state.fxRate) || 1327.73;
    var avgForCur = Number(h.avgBuyPrice) > 0 ? Number(h.avgBuyPrice) : (Number(h.price) || 0);
    h.principalKRW = Math.round((Number(h.qty) || 0) * avgForCur * (nextCurVal === 'USD' ? fxForCur : 1));
    saveState(); populateTradeSelect(); renderAll();
    showToast(h.name + ' 통화 단위가 ' + (nextCurVal === 'USD' ? 'USD($)' : 'KRW(원)') + '(으)로 변경되었습니다');
    return;
  }
  else if (field === 'avgBuyPrice') {
    if (isCashSymbol(symU)) return;
    var avgNum = parseFloat(val);
    if (isNaN(avgNum) || avgNum < 0) return;
    var fxAvg = Number(state.fxRate) || 1327.73;
    var multAvg = h.currency === 'USD' ? fxAvg : 1;
    h.avgBuyPrice = Number(avgNum.toFixed(4));
    h.principalKRW = Math.round((Number(h.qty) || 0) * h.avgBuyPrice * multAvg);
    saveState(); populateTradeSelect(); renderAll();
    showToast(h.name + ' 평단가 및 투입 원금이 반영되었습니다');
    return;
  }
  else if (field === 'qty' || field === 'divYield') {
    var num = parseFloat(val);
    if (isNaN(num) || num < 0) return;
    if (field === 'qty') {
      var fx = Number(state.fxRate) || 1327.73;
      var mult = h.currency === 'USD' ? fx : 1;
      var prevQtyDirect = Number(h.qty) || 0;
      var deltaDirect = num - prevQtyDirect;
      if (isCashSymbol(symU)) {
        var cPrice = getCashUnitPrice(symU);
        var prevCashPrinDirect = getHoldingPrincipalKRW(h, fx);
        h.price = cPrice;
        h.avgBuyPrice = cPrice;
        if (num <= 0) {
          h.principalKRW = 0;
          clearCashChangeMarks(h);
        } else if (symU === 'CASH_USD') {
          if (deltaDirect > 0) {
            h.principalKRW = Math.round(prevCashPrinDirect + deltaDirect * fx);
          } else if (deltaDirect < 0 && prevQtyDirect > 0) {
            h.principalKRW = Math.max(0, Math.round(prevCashPrinDirect * (num / prevQtyDirect)));
          } else if (prevCashPrinDirect <= 0) {
            h.principalKRW = Math.round(num * fx);
          }
          if (Math.abs(deltaDirect) > 1e-9) {
            markCashHoldingChanged(h, deltaDirect, true, deltaDirect > 0 ? '현금 직접 추가' : '현금 직접 차감', '');
          }
        } else {
          h.principalKRW = Math.round(num * cPrice);
          if (Math.abs(deltaDirect) > 1e-9) {
            markCashHoldingChanged(h, deltaDirect, false, deltaDirect > 0 ? '현금 직접 추가' : '현금 직접 차감', '');
          }
        }
      } else {
        var avgCost = Number(h.avgBuyPrice) > 0 ? Number(h.avgBuyPrice) : Number(h.price);
        h.principalKRW = Math.round(num * avgCost * mult);
        if (num <= 0) clearHoldingTradeMarks(h);
        else if (Math.abs(deltaDirect) > 1e-9) {
          markHoldingTradeChanged(h, deltaDirect, '수량 직접 수정');
        }
      }
    } else if (field === 'divYield') {
      if (isCashSymbol(symU)) num = 0;
      h.divManual = true;
    }
    h[field] = num;
  }
  saveState(); populateTradeSelect(); renderAll();
}

function resetAllData() {
  openConfirmDialog({
    title: '전체 데이터 초기화',
    message: '모든 보유 종목·체결·배당 데이터를 초기 상태로 되돌릴까요?\n(실행 전 백업 코드 복사를 권장합니다)',
    confirmText: '전체 초기화',
    danger: true,
    onConfirm: function() {
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      ensureBucketsAndIndicators(state);
      var taxEl = document.getElementById('divTaxRate');
      if (taxEl) taxEl.value = state.divTaxRate;
      saveState(); populateBucketSelect(); populateTradeSelect(); renderAll(); syncMarketData(false);
      showToast('초기 상태로 리셋되었습니다');
    }
  });
}

function computeRecommendedCashAllocation(bucketStats, grandTotal, fx) {
  var safeGrand = Math.max(0, Number(grandTotal) || 0);
  var safeFx = Number(fx) || Number(state.fxRate) || 1327.73;
  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
  var dd = Number(state.nasdaqDrawdownPct) || 0;

  var goldBucket = (state.buckets || []).find(function(b) { return b && /금|gold|헤지/i.test(String(b.key || '')); });
  var goldTargetPct = goldBucket ? (Number(goldBucket.targetPct) || 0) : 0;
  var nonCashTargetSum = (state.buckets || []).reduce(function(sum, b) {
    if (!b || /현금|예수금|대기|cash/i.test(String(b.key || ''))) return sum;
    return sum + Math.max(0, Number(b.targetPct) || 0);
  }, 0);
  var goldShareInInvestPct = nonCashTargetSum > 0 ? ((goldTargetPct / nonCashTargetSum) * 100) : goldTargetPct;
  var hasHeavyGoldHedge = goldShareInInvestPct >= 19.5;

  var basePct = hasHeavyGoldHedge ? 8.0 : 10.0;
  var minPct = hasHeavyGoldHedge ? 3.0 : 5.0;
  var maxPct = hasHeavyGoldHedge ? 15.0 : 25.0;

  var moodDelta = 0;
  if (fng <= 20) moodDelta = -2.5;
  else if (fng <= 35) moodDelta = -1.5;
  else if (fng <= 45) moodDelta = -0.5;
  else if (fng >= 75) moodDelta = 4.0;
  else if (fng >= 65) moodDelta = 2.5;

  var ddDelta = 0;
  if (dd <= -20) ddDelta = -3.0;
  else if (dd <= -15) ddDelta = -2.0;
  else if (dd <= -10) ddDelta = -1.0;
  else if (dd >= -2 && fng >= 65) ddDelta = 1.5;

  var actualCashKRW = 0;
  var goldKRW = 0;
  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var symU = String(h.symbol || h.id || '').toUpperCase().trim();
    var p = isCashSymbol(symU) ? getCashUnitPrice(symU) : (Number(h.price) || 0);
    var val = Math.max(0, (Number(h.qty) || 0) * p * (h.currency === 'USD' ? safeFx : 1));
    if (isCashSymbol(symU) || /현금|예수금|cash/i.test(String(h.name || ''))) actualCashKRW += val;
    if (isPhysicalGoldSymbol(symU) || /금현물|gold/i.test(String(h.name || ''))) goldKRW += val;
  });

  var hasOverweightGainBucket = false;
  var bucketCount = Math.max(1, (state.buckets || []).length);
  var overCut = typeof OVERWEIGHT_TRIM_PCT === 'number' ? OVERWEIGHT_TRIM_PCT : 30;
  (state.buckets || []).forEach(function(b) {
    if (!b || !b.key) return;
    var bVal = (bucketStats && bucketStats.totals && bucketStats.totals[b.key]) || 0;
    var bRet = (bucketStats && bucketStats.returnPctTotals && bucketStats.returnPctTotals[b.key]) || 0;
    var bPct = safeGrand > 0 ? (bVal / safeGrand) * 100 : 0;
    var tPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(bucketCount);
    if (safeGrand > 0 && (bPct > overCut || bPct > tPct * 1.3) && bRet > 0) hasOverweightGainBucket = true;
  });

  var budgetInp = document.getElementById('todayBudget');
  var budgetMan = budgetInp ? parseFloat(budgetInp.value) : Number(state.todayBudgetMan || 0);
  var budgetKRW = (!isNaN(budgetMan) && budgetMan > 0) ? budgetMan * 10000 : 0;
  var effectiveTotal = safeGrand + budgetKRW;
  var totalRetPct = Number((bucketStats && bucketStats.totalReturnPct) || 0);
  var isEarlyOrLoss = (effectiveTotal > 0 && effectiveTotal < 10000000) || totalRetPct < 0;

  var portDelta = 0;
  if (hasOverweightGainBucket && !isEarlyOrLoss) portDelta += 1.5;
  if (isEarlyOrLoss) portDelta -= 1.0;

  var recPct = Number(Math.min(maxPct, Math.max(minPct, basePct + moodDelta + ddDelta + portDelta)).toFixed(1));
  var actualPct = safeGrand > 0 ? Number(((actualCashKRW / safeGrand) * 100).toFixed(1)) : 0;
  var gapPct = Number((actualPct - recPct).toFixed(1));
  var recAmountKRW = Math.round(safeGrand * (recPct / 100));

  var guide = '';
  if (gapPct >= 3.0) {
    guide = '실제 현금(' + actualPct.toFixed(1) + '%)이 추천(' + recPct.toFixed(1) + '%)보다 +' + gapPct.toFixed(1) + '%p 여유 → 공포·낙폭 시 실탄 분할 투입 유리';
  } else if (gapPct <= -3.0) {
    guide = '실제 현금(' + actualPct.toFixed(1) + '%)이 추천(' + recPct.toFixed(1) + '%)보다 ' + gapPct.toFixed(1) + '%p 부족 → 수익·초과분 익절 또는 적립 완충 검토';
  } else {
    guide = '실제 현금(' + actualPct.toFixed(1) + '%)이 추천(' + recPct.toFixed(1) + '%) 수준에 부합';
  }

  var effectiveGoldTarget = goldTargetPct > 0 ? goldTargetPct : 25;
  var goldPct = safeGrand > 0 ? (goldKRW / safeGrand) * 100 : 0;
  var goldNote = (dd <= -15 && goldPct < effectiveGoldTarget * 0.5)
    ? ' · 금 비중(' + goldPct.toFixed(1) + '%)이 목표 절반(' + (effectiveGoldTarget * 0.5).toFixed(1) + '%) 미만이므로 스위칭은 보수 점검'
    : '';

  return {
    recPct: recPct,
    minPct: minPct,
    maxPct: maxPct,
    actualPct: actualPct,
    actualCashKRW: Math.round(actualCashKRW),
    recAmountKRW: recAmountKRW,
    gapPct: gapPct,
    guide: guide + goldNote
  };
}

function moveCashHoldingsToBucket(cashBucketKey) {
  if (!cashBucketKey || !Array.isArray(state.holdings)) return 0;
  var moved = 0;
  state.holdings.forEach(function(h) {
    if (!h) return;
    var symU = String(h.symbol || h.id || '').toUpperCase().trim();
    if (isCashSymbol(symU) && h.bucket !== cashBucketKey) {
      h.bucket = cashBucketKey;
      moved++;
    }
  });
  return moved;
}

function applyCashTargetPctToBuckets(targetCashPct) {
  ensureBucketsAndIndicators(state);
  var cashTenths = Math.round(Math.min(25.0, Math.max(3.0, Number(targetCashPct) || 8.0)) * 10);
  var cleanCashPct = cashTenths / 10;
  var remainTenths = Math.max(0, 1000 - cashTenths);
  var buckets = state.buckets || [];
  if (!buckets.length) return;

  var cashBucket = buckets.find(function(b) { return b && /현금|예수금|대기|cash/i.test(String(b.key || '')); });
  if (cashBucket) {
    var others = buckets.filter(function(b) { return b.key !== cashBucket.key; });
    if (!others.length) {
      cashBucket.targetPct = 100.0;
      moveCashHoldingsToBucket(cashBucket.key);
      saveState();
      if (typeof renderAll === 'function') renderAll();
      showToast('투자 자산군 버킷을 먼저 추가해 주세요 (단일 현금 버킷 100% 유지)');
      return;
    }
    cashBucket.targetPct = cleanCashPct;
    distributeExactTenths(others, remainTenths, function(b) { return Number(b.targetPct) || 0; });
    var movedExist = moveCashHoldingsToBucket(cashBucket.key);
    saveState();
    if (typeof renderAll === 'function') renderAll();
    showToast('현금 목표 비중이 ' + cleanCashPct.toFixed(1) + '%로 적용되었습니다' + (movedExist > 0 ? ' (보유 현금 ' + movedExist + '건 자동 이동)' : ''));
    return;
  }

  distributeExactTenths(buckets, remainTenths, function(b) { return Number(b.targetPct) || 0; });
  buckets.push({ key: '현금', color: '#0f766e', mainTicker: '원화/달러 현금', targetPct: cleanCashPct });
  if (!state.indicators['현금']) state.indicators['현금'] = { rsi: 50, bb: 'mid' };
  var movedNew = moveCashHoldingsToBucket('현금');
  saveState();
  if (typeof populateBucketSelect === 'function') populateBucketSelect();
  if (typeof renderAll === 'function') renderAll();
  showToast('추천 현금 비중 ' + cleanCashPct.toFixed(1) + '%가 버킷에 반영되었습니다' + (movedNew > 0 ? ' (보유 현금 ' + movedNew + '건 자동 이동)' : ''));
}
