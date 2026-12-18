var OVERWEIGHT_TRIM_PCT = 30.0;
var ISA_ANNUAL_LIMIT_KRW = 20000000;
var ISA_TOTAL_LIMIT_KRW = 100000000;
var latestFxRates = null;
var latestJpy100Krw = null;

var BB_LABEL_MAP = {
  lower: '하단 (+25)',
  mid_low: '중단 하회 (+10)',
  mid: '중단 (0)',
  mid_high: '중단 상회 (-5)',
  upper: '상단 (-20)'
};

var HYBRID_VOL_PROFILES = {
  HIGH_VOL:   { label: '초고변동', rsiLow: 35, rsiHigh: 75, wRsi: 1.3, wWeight: 1.0, autoTakeProfitPct: 35 },
  MID_VOL:    { label: '중변동',   rsiLow: 38, rsiHigh: 70, wRsi: 1.0, wWeight: 1.1, autoTakeProfitPct: 25 },
  LOW_VOL:    { label: '저변동',   rsiLow: 39, rsiHigh: 68, wRsi: 0.8, wWeight: 1.3, autoTakeProfitPct: 20 },
  SAFE_HAVEN: { label: '안전자산', rsiLow: 40, rsiHigh: 72, wRsi: 0.6, wWeight: 1.4, autoTakeProfitPct: 20 },
  BIOTECH:    { label: '바이오',   rsiLow: 28, rsiHigh: 68, wRsi: 0.55, wWeight: 0.9, autoTakeProfitPct: 30 }
};

function getBucketEffectiveFearGreed(item) {
  var raw = 50;
  if (typeof state !== 'undefined' && state) {
    if (item && item.isCryptoBucket && typeof state.cryptoFearGreed === 'number' && !isNaN(state.cryptoFearGreed)) {
      raw = state.cryptoFearGreed;
    } else if (item && item.isKrEquityBucket && typeof state.krFearGreed === 'number' && !isNaN(state.krFearGreed)) {
      raw = state.krFearGreed;
    } else if (typeof state.fearGreed === 'number' && !isNaN(state.fearGreed)) {
      raw = state.fearGreed;
    }
  }
  return Math.min(100, Math.max(0, Math.round(Number(raw) || 50)));
}

function isIndividualStockHolding(h) {
  if (!h) return false;
  var sym = String(h.symbol || h.id || '').toUpperCase().trim();
  if (!sym) return false;
  if (typeof isCashSymbol === 'function' && isCashSymbol(sym)) return false;
  if (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(sym)) return false;
  if (/^(QQQ|QQQM|QLD|TQQQ|SQQQ|SOXL|SOXS|SPY|VOO|IVV|SCHD|GPIQ|GPIX|JEPI|JEPQ|QYLD|VIG|VTI|VXUS|TLT|IEF|AGG|SGOV|BIL|GLD|IAU|XBI|IBB|XLP|XLU|EWY|BTC-USD|ETH-USD)$/i.test(sym)) return false;
  if (state && state.krMarketMeta && state.krMarketMeta[sym] && state.krMarketMeta[sym].isEtf) return false;
  var nameStr = String(h.name || '');
  if (/(ETF|ETN|TIGER|KODEX|SOL|ACE|RISE|PLUS|KBSTAR|HANARO|ARIRANG|KOSEF|TIMEFOLIO|WOORI|S&P500|S&P 500|나스닥100|배당다우|커버드콜|금현물|인버스|레버리지|울트라|프로셰어즈|뱅가드|인베스코|슈왑|골드만삭스|JPMorgan|SPDR)/i.test(nameStr)) return false;
  return true;
}

function getEffectiveStopLossPct(h) {
  if (h && typeof h.stopLossPct === 'number' && !isNaN(h.stopLossPct) && h.stopLossPct > 0) {
    return Number(h.stopLossPct);
  }
  var globalSl = (typeof state !== 'undefined' && state && Number(state.stopLossThreshold)) || 15;
  return Math.min(90, Math.max(1, globalSl));
}

function isCashBucketKeyOrAssets(bucketKey, bucketHoldings) {
  var keyStr = String(bucketKey || '').trim();
  if (/현금|예수금|대기|cash/i.test(keyStr)) return true;
  var list = Array.isArray(bucketHoldings) ? bucketHoldings : [];
  if (!list.length) return false;
  return list.every(function(h) {
    if (!h) return false;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    return typeof isCashSymbol === 'function' && isCashSymbol(sym);
  });
}

function getBucketCashInfoKRW(bucketHoldings, fx) {
  var rate = Number(fx) || 1327.73;
  var cashKRW = 0;
  var totalKRW = 0;
  (Array.isArray(bucketHoldings) ? bucketHoldings : []).forEach(function(h) {
    if (!h) return;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    var isC = typeof isCashSymbol === 'function' && isCashSymbol(sym);
    var p = isC ? 1 : (Number(h.price) || 0);
    var val = Math.max(0, (Number(h.qty) || 0) * p * (h.currency === 'USD' ? rate : 1));
    totalKRW += val;
    if (isC) cashKRW += val;
  });
  return {
    cashKRW: Math.round(cashKRW),
    totalKRW: Math.round(totalKRW),
    hasCash: cashKRW > 0,
    isPureCash: totalKRW > 0 && Math.abs(cashKRW - totalKRW) < 1
  };
}

function getCashDeploymentStageInfo(refCashKRW, grandTotal, fx) {
  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
  var dd = Number(state.nasdaqDrawdownPct) || 0;
  var cashKRW = Math.max(0, Number(refCashKRW) || 0);
  var cashPct = grandTotal > 0 ? ((cashKRW / grandTotal) * 100) : 0;

  var snapStats = (typeof getBucketTotals === 'function') ? getBucketTotals(false) : null;
  var recInfo = (typeof computeRecommendedCashAllocation === 'function')
    ? computeRecommendedCashAllocation(snapStats, grandTotal, fx)
    : null;
  var recPct = recInfo ? recInfo.recPct : 10.0;
  var excessCashKRW = Math.max(0, cashKRW - Math.round(grandTotal * (recPct / 100)));

  if (grandTotal > 0 && cashPct <= recPct + 2.0 && (dd <= -10 || fng <= 40)) {
    return {
      code: 'CONVERGED',
      badge: '실탄 수렴 · 목표 부합',
      shortTag: '목표 수렴',
      deployKRW: 0,
      ratioPct: 0,
      reason: '보유 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%)가 추천 현금 비율(' + recPct.toFixed(1) + '%) 수준에 도달해 추가 실탄 투입은 마감되었습니다.'
    };
  }

  if (dd <= -20 || fng <= 20) {
    var raw50 = Math.round((cashKRW * 0.5) / 10000) * 10000;
    var deploy50 = excessCashKRW > 0 ? Math.min(raw50, excessCashKRW) : raw50;
    return {
      code: 'CRASH_DEPLOY',
      badge: '급락 집중 투입',
      shortTag: deploy50 > 0 ? (Math.round(deploy50 / 10000).toLocaleString('ko-KR') + '만 집중투입') : '집중 투입',
      deployKRW: deploy50,
      ratioPct: 50,
      reason: '극단 공포 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 잔여 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 중 약 ' + formatKRW(deploy50) + '(50%) 집중 분할 투입 구간'
    };
  }

  if (dd <= -15 || fng <= 30) {
    var raw40 = Math.round((cashKRW * 0.4) / 10000) * 10000;
    var deploy40 = excessCashKRW > 0 ? Math.min(raw40, excessCashKRW) : raw40;
    return {
      code: 'DEEP_DEPLOY',
      badge: '하락 분할 투입',
      shortTag: deploy40 > 0 ? (Math.round(deploy40 / 10000).toLocaleString('ko-KR') + '만 분할투입') : '분할 투입',
      deployKRW: deploy40,
      ratioPct: 40,
      reason: '공포 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 잔여 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 중 약 ' + formatKRW(deploy40) + '(40%) 추가 분할 투입 구간'
    };
  }

  if (dd <= -10 || fng <= 40) {
    var raw25 = Math.round((cashKRW * 0.25) / 10000) * 10000;
    var deploy25 = excessCashKRW > 0 ? Math.min(raw25, excessCashKRW) : raw25;
    return {
      code: 'INITIAL_DEPLOY',
      badge: '조정 분할 투입',
      shortTag: deploy25 > 0 ? (Math.round(deploy25 / 10000).toLocaleString('ko-KR') + '만 분할투입') : '분할 투입',
      deployKRW: deploy25,
      ratioPct: 25,
      reason: '심리 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 잔여 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 중 약 ' + formatKRW(deploy25) + '(25%) 분할 투입 후 추가 하락 대비 실탄 유지'
    };
  }

  if (fng >= 65) {
    return {
      code: 'SECURE_CASH',
      badge: '현금 확보 권장',
      shortTag: '현금 확보',
      deployKRW: 0,
      ratioPct: 0,
      reason: '탐욕 ' + fng + '점 · 과열 구간 → 추격 매수 자제 및 과열 버킷 부분 익절로 현금 확보 권장'
    };
  }

  return {
    code: 'HOLD_CASH',
    badge: '대기 실탄 유지',
    shortTag: '실탄 유지',
    deployKRW: 0,
    ratioPct: 0,
    reason: '중립 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 보유 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 대기 실탄 유지'
  };
}

function getCashRankingMeta(bucketKey, bucketHoldings, grandTotal, fx) {
  var cashSummary = typeof getCashHoldingsSummaryKRW === 'function'
    ? getCashHoldingsSummaryKRW(fx)
    : { totalCashKRW: 0 };
  var bucketCashKRW = 0;

  (Array.isArray(bucketHoldings) ? bucketHoldings : []).forEach(function(h) {
    if (!h) return;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    if (typeof isCashSymbol === 'function' && isCashSymbol(sym)) {
      var q = Math.max(0, Number(h.qty) || 0);
      var rate = Number(fx) || Number(state.fxRate) || 1327.73;
      bucketCashKRW += (sym === 'CASH_USD' || h.currency === 'USD') ? (q * rate) : q;
    }
  });

  var refCashKRW = bucketCashKRW > 0 ? bucketCashKRW : (cashSummary.totalCashKRW || 0);
  var stage = getCashDeploymentStageInfo(refCashKRW, grandTotal, fx);

  return {
    stanceCode: stage.code,
    badge: stage.badge,
    shortTag: stage.shortTag,
    reason: stage.reason
  };
}

function renderTopJpy100Display(jpy100) {
  var el = document.getElementById('jpy100RateDisplay');
  if (!el) return;
  var val = Number(jpy100);
  if (!val || isNaN(val) || val <= 0) return;
  el.textContent = (val >= 100 ? Math.round(val).toLocaleString('ko-KR') : val.toFixed(1)) + '원';
}

function refreshTopJpy100Krw(fxOverride) {
  var jpy100 = 0;

  if (Number(latestJpy100Krw) > 0) {
    jpy100 = Number(latestJpy100Krw);
  } else if (typeof state !== 'undefined' && state) {
    var seriesSource = state.chartSeries || state.charts;
    if (seriesSource) {
      var jpySeries = seriesSource['JPY100'] || seriesSource['JPYKRW=X'] || seriesSource['JPYKRW'] || seriesSource['CUSTOM_JPYKRW=X'];
      if (Array.isArray(jpySeries) && jpySeries.length) {
        var lastBar = jpySeries[jpySeries.length - 1];
        var lastVal = Number((lastBar && (lastBar.c || lastBar.close || lastBar.price)) || 0);
        if (lastVal > 0) {
          jpy100 = lastVal < 50 ? lastVal * 100 : lastVal;
        }
      }
    }
  }

  if (!jpy100) {
    var krwPerUsd = (latestFxRates && Number(latestFxRates.KRW) > 0)
      ? Number(latestFxRates.KRW)
      : (Number(fxOverride) || (typeof state !== 'undefined' && state && Number(state.fxRate)) || 0);
    var jpyPerUsd = (latestFxRates && Number(latestFxRates.JPY) > 0)
      ? Number(latestFxRates.JPY)
      : 0;
    if (krwPerUsd > 0 && jpyPerUsd > 0) {
      jpy100 = (krwPerUsd / jpyPerUsd) * 100;
    }
  }

  if (jpy100 > 0) {
    renderTopJpy100Display(jpy100);
  }
}

function syncJpy100Rate() {
  var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var timer = controller ? setTimeout(function() { controller.abort(); }, 5000) : null;

  return fetch('/api/market?tickers=JPY100', controller ? { signal: controller.signal } : {})
    .then(function(res) { return res && res.ok ? res.json() : null; })
    .then(function(data) {
      if (timer) clearTimeout(timer);
      if (data && Number(data.jpy100Krw) > 0) {
        latestJpy100Krw = Number(data.jpy100Krw);
        if (typeof state !== 'undefined' && state && data.charts && data.charts.JPY100) {
          state.charts = state.charts || {};
          state.charts.JPY100 = data.charts.JPY100;
        }
        renderTopJpy100Display(latestJpy100Krw);
        return latestJpy100Krw;
      }
      return fetch('https://open.er-api.com/v6/latest/USD')
        .then(function(r) { return r && r.ok ? r.json() : null; })
        .then(function(fxJson) {
          if (fxJson && fxJson.rates) {
            latestFxRates = fxJson.rates;
            var krw = Number(fxJson.rates.KRW);
            var jpy = Number(fxJson.rates.JPY);
            if (krw > 0 && jpy > 0) {
              var calc = (krw / jpy) * 100;
              latestJpy100Krw = calc;
              renderTopJpy100Display(calc);
              return calc;
            }
          }
          refreshTopJpy100Krw();
          return null;
        });
    })
    .catch(function() {
      if (timer) clearTimeout(timer);
      refreshTopJpy100Krw();
      return null;
    });
}

function getIsaLimitStatus(fx, budgetKRW) {
  var rate = Number(fx) || 1327.73;
  var holdingsPrincipalKRW = 0;
  var holdingsEvalKRW = 0;
  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var acct = String(h.account || '').trim();
    if (acct.indexOf('ISA') !== -1 || acct.indexOf('이사') !== -1) {
      var mult = h.currency === 'USD' ? rate : 1;
      var pVal = typeof getHoldingPrincipalKRW === 'function'
        ? getHoldingPrincipalKRW(h, rate)
        : (Number(h.qty) || 0) * (Number(h.price) || 0) * mult;
      var eVal = (Number(h.qty) || 0) * (Number(h.price) || 0) * mult;
      holdingsPrincipalKRW += Math.max(0, Number(pVal) || 0);
      holdingsEvalKRW += Math.max(0, Number(eVal) || 0);
    }
  });
  var initialBalanceKRW = Math.max(0, Number(state.isaInitialBalanceKRW) || 0);
  var annualUsedKRW = Math.max(0, Number(state.isaAnnualUsedKRW) || 0);
  var effectivePrincipalKRW = Math.max(holdingsPrincipalKRW, initialBalanceKRW);
  var totalUsedKRW = Math.max(effectivePrincipalKRW, annualUsedKRW);
  var addKRW = Math.max(0, Number(budgetKRW) || 0);
  var annualRemainingKRW = Math.max(0, ISA_ANNUAL_LIMIT_KRW - annualUsedKRW);
  var totalRemainingKRW = Math.max(0, ISA_TOTAL_LIMIT_KRW - totalUsedKRW);
  var effectiveRemainingKRW = Math.min(annualRemainingKRW, totalRemainingKRW);
  var exceedsLimit = addKRW > effectiveRemainingKRW;
  var nearLimit = !exceedsLimit && effectiveRemainingKRW <= 3000000;
  return {
    initialBalanceKRW: initialBalanceKRW,
    annualUsedKRW: annualUsedKRW,
    holdingsPrincipalKRW: holdingsPrincipalKRW,
    holdingsEvalKRW: holdingsEvalKRW,
    effectivePrincipalKRW: effectivePrincipalKRW,
    totalUsedKRW: totalUsedKRW,
    annualRemainingKRW: annualRemainingKRW,
    totalRemainingKRW: totalRemainingKRW,
    effectiveRemainingKRW: effectiveRemainingKRW,
    exceedsLimit: exceedsLimit,
    nearLimit: nearLimit
  };
}

function analyzeUnderlyingConcentration(fx) {
  var rate = Number(fx) || 1327.73;
  var holdings = Array.isArray(state.holdings) ? state.holdings : [];
  var totalVal = holdings.reduce(function(s, h) {
    var symU = String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
    var p = (typeof isCashSymbol === 'function' && isCashSymbol(symU)) ? 1 : (Number(h.price) || 0);
    return s + Math.max(0, (Number(h.qty) || 0) * p * (h.currency === 'USD' ? rate : 1));
  }, 0);
  if (totalVal <= 0) {
    return { nasdaqEffectivePct: 0, leverageSharePct: 0, hasConcentrationWarning: false, summary: '' };
  }

  var nasdaqEffVal = 0;
  var leverageVal = 0;

  holdings.forEach(function(h) {
    if (!h) return;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    var nm = String(h.name || '').toUpperCase();
    var comb = sym + ' ' + nm;
    var p = (typeof isCashSymbol === 'function' && isCashSymbol(sym)) ? 1 : (Number(h.price) || 0);
    var val = Math.max(0, (Number(h.qty) || 0) * p * (h.currency === 'USD' ? rate : 1));
    var isLev2 = /(QLD|2X|레버리지)/.test(comb);
    var isLev3 = /(TQQQ|SOXL|3X)/.test(comb);
    if (isLev2 || isLev3) leverageVal += val;

    if (/(QQQ|QQQM|QLD|TQQQ|GPIQ|JEPQ|441680|나스닥|NASDAQ)/.test(comb)) {
      var mult = isLev3 ? 3 : (isLev2 ? 2 : 1);
      nasdaqEffVal += val * mult;
    }
  });

  var nasdaqEffectivePct = Number(((nasdaqEffVal / totalVal) * 100).toFixed(1));
  var leverageSharePct = Number(((leverageVal / totalVal) * 100).toFixed(1));
  var hasConcentrationWarning = nasdaqEffectivePct >= 80 || leverageSharePct >= 35;

  var parts = [];
  if (nasdaqEffectivePct >= 80) parts.push('나스닥100 실질노출 ' + nasdaqEffectivePct + '%');
  if (leverageSharePct >= 35) parts.push('레버리지 비중 ' + leverageSharePct + '%');

  return {
    nasdaqEffectivePct: nasdaqEffectivePct,
    leverageSharePct: leverageSharePct,
    hasConcentrationWarning: hasConcentrationWarning,
    summary: parts.length ? ('기초자산·레버리지 편중 주의: ' + parts.join(' · ')) : ''
  };
}

function evaluateGoldNasdaqSwitching(bucketStats, grandTotal, fx) {
  var drawdownPct = Number(state.nasdaqDrawdownPct) || 0;
  var goldBucket = (state.buckets || []).find(function(b) {
    return b && /(금|GOLD|헤지|방어|안전)/i.test(String(b.key || ''));
  });
  var goldKey = goldBucket ? goldBucket.key : '금 현물/헤지';
  var goldTargetPct = goldBucket ? (Number(goldBucket.targetPct) || 25) : 25;
  var goldVal = (bucketStats && bucketStats.totals && bucketStats.totals[goldKey]) || 0;
  var goldPct = grandTotal > 0 ? (goldVal / grandTotal) * 100 : 0;
  var halfTargetPct = goldTargetPct * 0.5;
  var halfTargetKRW = Math.round(grandTotal * (halfTargetPct / 100));
  var goldReachedHalf = goldPct >= halfTargetPct;
  var isNasdaqDeepDip = drawdownPct <= -15;
  var isNasdaqStrongDip = drawdownPct <= -20;

  var activeSwitch = isNasdaqDeepDip && goldReachedHalf;
  var deferredSwitch = isNasdaqDeepDip && !goldReachedHalf;

  var rate = Number(fx) || Number(state.fxRate) || 1327.73;
  var excessGoldKRW = Math.max(0, goldVal - halfTargetKRW);
  var switchRatio = isNasdaqStrongDip ? 1.0 : 0.5;
  var switchKRW = activeSwitch ? Math.max(0, Math.round((excessGoldKRW * switchRatio) / 1000) * 1000) : 0;
  var goldPrice1g = (typeof getLiveGoldKrw1g === 'function' ? getLiveGoldKrw1g() : 0) || 155000;
  var goldSellGrams = (switchKRW > 0 && goldPrice1g > 0) ? Math.floor(switchKRW / goldPrice1g) : 0;

  var nasdaqTargetHoldings = (state.holdings || []).filter(function(h) {
    if (!h) return false;
    var comb = (String(h.symbol || h.id || '') + ' ' + String(h.name || '')).toUpperCase();
    return /(QLD|QQQM|QQQ|TQQQ|나스닥)/.test(comb) && !/(커버드콜|GPIQ|JEPQ|441680)/.test(comb);
  });
  nasdaqTargetHoldings.sort(function(a, b) {
    var aIsQld = /QLD/i.test(String(a.symbol || a.id || ''));
    var bIsQld = /QLD/i.test(String(b.symbol || b.id || ''));
    if (isNasdaqStrongDip) return aIsQld === bIsQld ? 0 : (aIsQld ? -1 : 1);
    return aIsQld === bIsQld ? 0 : (aIsQld ? 1 : -1);
  });
  var swTargetH = nasdaqTargetHoldings[0] || null;
  var nasdaqBuyQty = 0;
  var nasdaqTargetName = swTargetH ? swTargetH.name : (isNasdaqStrongDip ? 'QLD' : 'QQQM');
  if (switchKRW > 0 && swTargetH && Number(swTargetH.price) > 0) {
    var unitNsdqKRW = swTargetH.currency === 'USD' ? (Number(swTargetH.price) * rate) : Number(swTargetH.price);
    if (unitNsdqKRW > 0) nasdaqBuyQty = Number((switchKRW / unitNsdqKRW).toFixed(2));
  }

  var qtyDetailTxt = '';
  if (activeSwitch && switchKRW > 0 && goldSellGrams > 0) {
    qtyDetailTxt = ' · 기준선 초과분 중 금 <b>' + goldSellGrams + 'g</b>(약 ' + formatKRW(goldSellGrams * goldPrice1g) + ') 매도 → <b>' + nasdaqTargetName + '</b>' +
      (nasdaqBuyQty > 0 ? (' 약 <b>' + nasdaqBuyQty.toFixed(1) + '주</b>') : '') + ' 전환 가능';
  } else if (activeSwitch && excessGoldKRW < goldPrice1g) {
    qtyDetailTxt = ' · 현재 금 비중이 목표 50% 방어선(' + halfTargetPct.toFixed(1) + '%) 부근이므로 매도 물량 없음';
  }

  var message = '';
  if (activeSwitch) {
    message = '금 비중 ' + goldPct.toFixed(1) + '%(목표 절반 ' + halfTargetPct.toFixed(1) + '% 이상) 확보 + 나스닥 낙폭 ' + drawdownPct.toFixed(1) + '% → ' +
      (isNasdaqStrongDip ? '금→나스닥 성장 단계적 스위칭 실행 구간' : '금→나스닥 성장 분할 스위칭 검토 구간') + qtyDetailTxt;
  } else if (deferredSwitch) {
    message = '나스닥 낙폭 ' + drawdownPct.toFixed(1) + '%이나 금 비중 ' + goldPct.toFixed(1) + '%로 목표의 50%(' + halfTargetPct.toFixed(1) + '%, 약 ' + formatKRW(halfTargetKRW) + ') 미만 → 스위칭 보류 및 적립 집중';
  }

  return {
    goldKey: goldKey,
    goldPct: Number(goldPct.toFixed(1)),
    goldTargetPct: goldTargetPct,
    halfTargetPct: halfTargetPct,
    halfTargetKRW: halfTargetKRW,
    goldReachedHalf: goldReachedHalf,
    drawdownPct: drawdownPct,
    isNasdaqDeepDip: isNasdaqDeepDip,
    activeSwitch: activeSwitch,
    deferredSwitch: deferredSwitch,
    switchKRW: switchKRW,
    goldSellGrams: goldSellGrams,
    nasdaqTargetName: nasdaqTargetName,
    nasdaqBuyQty: nasdaqBuyQty,
    message: message
  };
}

function getCashHoldingsSummaryKRW(fx) {
  var rate = Number(fx) || (typeof state !== 'undefined' && state && Number(state.fxRate)) || 1327.73;
  var krwCash = 0;
  var usdCash = 0;
  var byBucket = {};
  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    if (typeof isCashSymbol === 'function' && isCashSymbol(sym)) {
      var q = Math.max(0, Number(h.qty) || 0);
      var valKRW = (sym === 'CASH_USD' || h.currency === 'USD') ? (q * rate) : q;
      if (sym === 'CASH_USD' || h.currency === 'USD') usdCash += q;
      else krwCash += q;
      var bKey = h.bucket || '미지정';
      byBucket[bKey] = (byBucket[bKey] || 0) + Math.round(valKRW);
    }
  });
  var totalCashKRW = Math.round(krwCash + usdCash * rate);
  return {
    krwCash: Math.round(krwCash),
    usdCash: Number(usdCash.toFixed(2)),
    totalCashKRW: totalCashKRW,
    byBucket: byBucket
  };
}

function computeCashTranches(cashKRW, grandTotal, fx) {
  var totalCash = Math.max(0, Math.round(Number(cashKRW) || 0));
  var snapStats = (typeof getBucketTotals === 'function') ? getBucketTotals(false) : null;
  var recInfo = (typeof computeRecommendedCashAllocation === 'function')
    ? computeRecommendedCashAllocation(snapStats, grandTotal, fx)
    : null;
  var bufferKRW = recInfo ? Math.min(totalCash, Math.round(recInfo.recAmountKRW)) : Math.round(totalCash * 0.15);
  var deployableKRW = Math.max(0, totalCash - bufferKRW);
  var t1 = Math.round((deployableKRW * 0.30) / 10000) * 10000;
  var t2 = Math.round((deployableKRW * 0.40) / 10000) * 10000;
  var t3 = Math.max(0, deployableKRW - t1 - t2);
  return {
    totalCashKRW: totalCash,
    bufferKRW: bufferKRW,
    deployableKRW: deployableKRW,
    t15PctKRW: t1,
    t20PctKRW: t2,
    t25PctKRW: t3
  };
}

function evaluateCashStance(fngScore, drawdownPct, cashInfo, grandTotal, prioritiesList) {
  var fng = Math.min(100, Math.max(0, Math.round(Number(fngScore) || 50)));
  var dd = Number(drawdownPct) || 0;
  var cashKRW = (cashInfo && Number(cashInfo.totalCashKRW)) || 0;
  var list = Array.isArray(prioritiesList) ? prioritiesList : [];
  var topBuyBucket = list.find(function(p) { return p && p.eligible && !p.isPureCashBucket; });
  var topBuyName = topBuyBucket ? topBuyBucket.key : '1순위 저점 버킷';
  var fx = (typeof state !== 'undefined' && state && Number(state.fxRate)) || 1327.73;

  var trimCandidates = list.filter(function(p) {
    return p && !p.isPureCashBucket && (p.sellRecommend || p.isOver30 || p.isOverReturn);
  });
  var secureSourceText = trimCandidates.length
    ? trimCandidates.map(function(t) {
        var est = t.trimAmountKRW > 0 ? (' 약 ' + formatKRW(t.trimAmountKRW)) : '';
        return t.key + est;
      }).join(', ') + '에서 일부 수익 실현으로 현금 확보 권장'
    : '과열·목표 초과 버킷에서 일부 분할 익절로 현금 확보 권장';

  var stage = getCashDeploymentStageInfo(cashKRW, grandTotal, fx);

  if (stage.code === 'CONVERGED') {
    return {
      mode: 'NEUTRAL_CASH',
      title: stage.badge,
      text: stage.reason
    };
  }

  if (stage.code === 'CRASH_DEPLOY' || stage.code === 'DEEP_DEPLOY' || stage.code === 'INITIAL_DEPLOY') {
    var modeName = stage.code === 'CRASH_DEPLOY' ? 'DEPLOY_CASH' : 'PARTIAL_DEPLOY';
    var actionTxt = cashKRW > 0
      ? (stage.reason + ' — <b>' + topBuyName + '</b> 중심으로 배분하세요.')
      : ('별도 대기 현금 잔고가 없습니다 — 오늘 투자금을 <b>' + topBuyName + '</b>에 분할 투입하세요.');
    return {
      mode: modeName,
      title: stage.badge,
      text: actionTxt
    };
  }

  if (fng >= 65 || trimCandidates.length > 0) {
    var cashPct = grandTotal > 0 ? ((cashKRW / grandTotal) * 100) : 0;
    var holdTxt = cashKRW > 0
      ? ('현재 보유 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%)는 유지하고, ')
      : ('현재 대기 현금이 부족하므로, ');
    return {
      mode: 'ACCUMULATE_CASH',
      title: '현금 확보 권장',
      text: (fng >= 65 ? ('탐욕·과열(' + fng + '점) 구간 — ') : '') + holdTxt + secureSourceText
    };
  }

  var cashPctNeutral = grandTotal > 0 ? ((cashKRW / grandTotal) * 100) : 0;
  var neutralTxt = cashKRW > 0
    ? ('보유 현금 ' + formatKRW(cashKRW) + '(' + cashPctNeutral.toFixed(1) + '%)를 대기 실탄으로 유지하며 ' + topBuyName + ' 적립을 이어가세요.')
    : ('현재 등록된 대기 현금은 없으며, ' + secureSourceText);
  return {
    mode: 'NEUTRAL_CASH',
    title: '현금 보유·관리 안내',
    text: '중립(' + fng + '점) · 나스닥 낙폭 ' + dd.toFixed(1) + '% — ' + neutralTxt
  };
}

function isDomesticOverseasOrGoldEtf(asset) {
  var text = String((asset && asset.name) || '') + ' ' + String((asset && (asset.ticker || asset.symbol)) || '');
  return /(미국|나스닥|S&P|다우|금현물|GOLD|글로벌|일본|인도|차이나|NASDAQ|SP500|411060|452360|441680|360750)/i.test(text);
}

function isDomesticKoreanEtfAsset(asset) {
  var sym = String((asset && (asset.ticker || asset.symbol)) || '').toUpperCase().trim();
  if (state && state.krMarketMeta && state.krMarketMeta[sym] && state.krMarketMeta[sym].isEtf) return true;
  var nameStr = String((asset && asset.name) || '');
  return /(ETF|ETN|TIGER|KODEX|SOL|ACE|RISE|PLUS|KBSTAR|HANARO|ARIRANG|KOSEF|TIMEFOLIO)/i.test(nameStr);
}

function isDomesticKoreanEquityAsset(asset) {
  if (!asset) return false;
  var sym = String(asset.ticker || asset.symbol || '').toUpperCase().trim();
  var isKrSym = typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(sym) : /^\d[0-9A-Z]{5}$/.test(sym);
  if (!isKrSym) return false;
  if (isDomesticOverseasOrGoldEtf(asset)) return false;
  return true;
}

function isDomesticKoreanIndividualStock(asset) {
  return isDomesticKoreanEquityAsset(asset) && !isDomesticKoreanEtfAsset(asset);
}

function formatFlowQtyShort(n) {
  var v = Number(n) || 0;
  var sgn = v > 0 ? '+' : (v < 0 ? '-' : '');
  var abs = Math.abs(v);
  if (abs >= 10000) return sgn + (abs / 10000).toFixed(1) + '만';
  return sgn + Math.round(abs).toLocaleString('ko-KR') + '주';
}

function inferKoreanMarketFromBucketOrName(bucketName, assetName) {
  var combined = String(bucketName || '') + ' ' + String(assetName || '');
  if (/코스닥|KOSDAQ/i.test(combined)) return 'KOSDAQ';
  if (/코스피|KOSPI/i.test(combined)) return 'KOSPI';
  if (/국장|국내주식|국내증시|한국주식|KRX(?!\s*금)/i.test(combined)) return 'KR_ALL';
  return '';
}

function evaluateKoreanStockOverlay(asset, rsiVal, bucketName) {
  var res = { isKrEquity: false, isKrIndiv: false, market: '', flowAdj: 0, sentAdj: 0, fxAdj: 0, totalAdj: 0, note: '' };
  if (!isDomesticKoreanEquityAsset(asset)) return res;
  res.isKrEquity = true;
  res.isKrIndiv = isDomesticKoreanIndividualStock(asset);

  var sym = String(asset.ticker || asset.symbol || '').toUpperCase().trim();
  var meta = (state && state.krMarketMeta && state.krMarketMeta[sym]) || null;
  var nameHintMkt = inferKoreanMarketFromBucketOrName(bucketName, asset.name || '');
  var mkt = (nameHintMkt === 'KOSDAQ')
    ? 'KOSDAQ'
    : ((meta && meta.market) || (nameHintMkt === 'KOSPI' ? 'KOSPI' : 'KOSPI'));
  res.market = mkt;

  var notes = [];

  // 1) 5-day Foreign / Institutional flow (individual KR stocks only)
  if (res.isKrIndiv && state && state.krFlows && state.krFlows[sym]) {
    var fl = state.krFlows[sym];
    var f5 = Number(fl.foreign5d) || 0;
    var i5 = Number(fl.inst5d) || 0;
    if (f5 > 0 && i5 > 0) {
      res.flowAdj = 10;
      notes.push('5일간 외인·기관 동반 매수 → +10점');
    } else if (f5 < 0 && i5 < 0) {
      var isExtremeDip = Number(rsiVal) <= 30;
      res.flowAdj = isExtremeDip ? -3 : -8;
      notes.push('5일간 외인·기관 동반 매도 → ' + res.flowAdj + '점');
    } else if (f5 > 0) {
      res.flowAdj = 4;
      notes.push('5일간 외인 매수(' + formatFlowQtyShort(f5) + ') · 기관 매도(' + formatFlowQtyShort(i5) + ') → +4점');
    } else if (i5 > 0) {
      res.flowAdj = 4;
      notes.push('5일간 기관 매수(' + formatFlowQtyShort(i5) + ') · 외인 매도(' + formatFlowQtyShort(f5) + ') → +4점');
    }
  }

  // 2) KOSPI / KOSDAQ split sentiment
  var krSentObj = (state && state.krSentiment) || null;
  var mktSent = krSentObj ? (mkt === 'KOSDAQ' ? krSentObj.kosdaq : krSentObj.kospi) : null;
  var mktScore = (mktSent && typeof mktSent.score === 'number') ? mktSent.score : (Number(state && state.krFearGreed) || 50);
  if (mktScore <= 30) {
    res.sentAdj = 6;
    notes.push((mkt === 'KOSDAQ' ? '코스닥' : '코스피') + ' 공포 구간 (+6점)');
  } else if (mktScore <= 42) {
    res.sentAdj = 3;
  } else if (mktScore >= 75) {
    res.sentAdj = -5;
    notes.push((mkt === 'KOSDAQ' ? '코스닥' : '코스피') + ' 과열 구간 (-5점)');
  }

  // 3) USD/KRW 20-day disparity surge filter (foreign outflow warning)
  var fxDisp = Number(state && state.fxDisparity20Pct) || 0;
  if (res.isKrIndiv && fxDisp >= 1.5) {
    res.fxAdj = -4;
    notes.push('환율 급등 주의 (-4점)');
  }

  res.totalAdj = res.flowAdj + res.sentAdj + res.fxAdj;
  res.note = notes.join(' · ');
  return res;
}

function isBiotechAssetItem(asset) {
  if (!asset) return false;
  if (asset.volType === 'BIOTECH') return true;
  var combined = ((asset.ticker || '') + ' ' + (asset.name || '')).trim();
  var upper = combined.toUpperCase();
  return (
    /(바이오|제약|헬스케어|의료|신약|알테오젠|리가켐|유한양행|셀트리온|삼성바이오|한미약품|삼천당|에이비엘|BIOTECH|PHARMA|THERAPEUTICS|BIOSCIENCES|MODERNA|PFIZER|LILLY|NOVO|XBI|IBB)/i.test(combined) ||
    /(196170|207940|068270|000100|141080)/.test(upper)
  );
}

function inferHybridVolType(asset, bucket) {
  if (asset && asset.volType && HYBRID_VOL_PROFILES[asset.volType]) return asset.volType;
  if (isBiotechAssetItem(asset)) return 'BIOTECH';
  if (bucket && bucket.volType && HYBRID_VOL_PROFILES[bucket.volType]) return bucket.volType;

  var combined = ((asset && asset.ticker) || '') + ' ' + ((asset && asset.name) || '') + ' ' + ((bucket && bucket.name) || '');
  var upper = combined.toUpperCase();
  if (/(바이오|제약|헬스케어|의료|신약|알테오젠|리가켐|유한양행|셀트리온|삼성바이오|BIOTECH|PHARMA|XBI|IBB|196170|207940|068270|000100|141080)/i.test(combined) || /(BIOTECH|PHARMA|XBI|IBB)/.test(upper)) {
    return 'BIOTECH';
  }
  if (/(코인|크립토|암호화폐|가상자산|비트코인|이더리움|솔라나|리플|도지|CRYPTO|BTC|ETH|SOL-USD|XRP-USD|DOGE-USD|-USD)/.test(upper)) return 'HIGH_VOL';
  if (/(QLD|TQQQ|SOXL|NVDA|TSLA|M7|반도체|레버리지|SNDK|샌디스크|하이닉스|삼성전기|AVGO|INTC|MRVL|AI|2X|3X)/.test(upper)) return 'HIGH_VOL';
  if (/(SCHD|배당다우|VIG|JEPI|방어주|필수소비재|유틸리티|리츠|REIT|XLP|XLU)/.test(upper)) return 'LOW_VOL';
  if (/(금|GOLD|KRX|SGOV|BIL|채권|국채|TLT|IEF|AGG)/.test(upper)) return 'SAFE_HAVEN';
  return 'MID_VOL';
}

function evaluateSingleAssetBiotechImpact(asset) {
  var res = { isBio: false, adverse: false, positive: false, note: '', title: '' };
  if (!isBiotechAssetItem(asset)) return res;
  res.isBio = true;
  if (typeof state === 'undefined' || !state || !Array.isArray(state.biotechNews) || !state.biotechNews.length) {
    return res;
  }

  var terms = [];
  if (asset.name) {
    terms.push(String(asset.name).toLowerCase());
    var cleanKor = String(asset.name).replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();
    if (cleanKor.length >= 2) terms.push(cleanKor);
  }
  if (asset.ticker) terms.push(String(asset.ticker).toLowerCase());
  terms = terms.filter(function(t) { return t && t.length >= 2 && !/^\d[0-9a-z]{5}$/i.test(t); });
  if (!terms.length) return res;

  for (var i = 0; i < state.biotechNews.length; i++) {
    var item = state.biotechNews[i];
    if (!item) continue;
    var hay = ((item.title || '') + ' ' + (item.reason || '') + ' ' + (item.warningPoint || '') + ' ' + (item.positivePoint || '')).toLowerCase();
    var matched = terms.some(function(term) { return hay.indexOf(term) !== -1; });
    if (!matched) continue;

    var cat = String(item.category || '');
    var tone = String(item.tone || '');
    var signal = String(item.signal || '');
    var isAdverseKeyword = /유상증자|cb|bw|공모|보류|hold|실패|중단|철회|기각|반려|독성|사망|리콜|소송|파업|조정/.test(hay);
    var isRiskCategory = cat === '자금조달' || cat === '임상' || cat === '허가/규제';

    if (tone === 'caution' || tone === 'mixed' || signal.indexOf('주의') !== -1 || (isAdverseKeyword && isRiskCategory)) {
      res.adverse = true;
      res.note = item.warningPoint || item.reason || '바이오 주의 이슈';
      res.title = item.title || '';
    } else if (tone === 'positive' || signal === '호재') {
      res.positive = true;
      if (!res.note) {
        res.note = item.positivePoint || item.reason || '바이오 호재 이슈';
        res.title = item.title || '';
      }
    }
  }
  return res;
}

function getBucketBiotechStockAlerts(bucketKey, assets) {
  var list = Array.isArray(assets) ? assets : [];
  var bioAssets = list.filter(isBiotechAssetItem);
  if (!bioAssets.length) return [];

  var alerts = [];
  bioAssets.forEach(function(a) {
    var imp = evaluateSingleAssetBiotechImpact(a);
    if (imp.isBio && (imp.adverse || imp.positive)) {
      alerts.push({
        bucketName: bucketKey,
        assetName: (a && (a.name || a.ticker)) || '바이오 종목',
        isCaution: !!imp.adverse,
        isPositive: !!imp.positive && !imp.adverse,
        note: imp.note || '',
        title: imp.title || ''
      });
    }
  });

  if (!alerts.length && typeof state !== 'undefined' && state && Array.isArray(state.biotechNews)) {
    bioAssets.forEach(function(ba) {
      var terms = [];
      if (ba.name) {
        terms.push(String(ba.name).toLowerCase());
        var cleanKor = String(ba.name).replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();
        if (cleanKor.length >= 2) terms.push(cleanKor);
      }
      if (ba.ticker) terms.push(String(ba.ticker).toLowerCase());
      terms = terms.filter(function(t) { return t && t.length >= 2 && !/^\d[0-9a-z]{5}$/i.test(t); });

      var matchedNews = state.biotechNews.find(function(n) {
        if (!n) return false;
        var hay = ((n.title || '') + ' ' + (n.reason || '') + ' ' + (n.positivePoint || '') + ' ' + (n.warningPoint || '')).toLowerCase();
        return terms.some(function(term) { return hay.indexOf(term) !== -1; });
      });

      if (matchedNews) {
        alerts.push({
          bucketName: bucketKey,
          assetName: (ba && (ba.name || ba.ticker)) || '바이오 종목',
          isCaution: false,
          isPositive: false,
          note: matchedNews.reason || '수주·계약 모멘텀 및 단기 변동성 동반 점검',
          title: matchedNews.title || ''
        });
      }
    });
  }

  return alerts;
}

function evaluateBiotechNewsImpact(bucketKey, assets) {
  var result = { adverse: false, positive: false, note: '', stockAlerts: [] };
  var stockAlerts = getBucketBiotechStockAlerts(bucketKey, assets);
  result.stockAlerts = stockAlerts;
  if (stockAlerts.some(function(s) { return s.isCaution; })) {
    result.adverse = true;
    var firstWarn = stockAlerts.find(function(s) { return s.isCaution; });
    result.note = firstWarn ? (firstWarn.assetName + ': ' + firstWarn.note) : '바이오 주의 변수 감지';
  } else if (stockAlerts.some(function(s) { return s.isPositive; })) {
    result.positive = true;
    var firstPos = stockAlerts.find(function(s) { return s.isPositive; });
    result.note = firstPos ? (firstPos.assetName + ': ' + firstPos.note) : '바이오 호재 감지';
  }

  if (typeof state === 'undefined' || !state || !Array.isArray(state.biotechNews) || !state.biotechNews.length) {
    return result;
  }
  var terms = [String(bucketKey || '').toLowerCase()];
  (Array.isArray(assets) ? assets : []).forEach(function(a) {
    if (a && a.name) terms.push(String(a.name).toLowerCase());
    if (a && a.ticker) terms.push(String(a.ticker).toLowerCase());
  });
  terms = terms.filter(function(t) { return t && t.length >= 2 && !/^\d[0-9a-z]{5}$/i.test(t); });

  for (var i = 0; i < state.biotechNews.length; i++) {
    var item = state.biotechNews[i];
    if (!item) continue;
    var hay = ((item.title || '') + ' ' + (item.reason || '') + ' ' + (item.warningPoint || '')).toLowerCase();
    var matched = terms.some(function(term) { return hay.indexOf(term) !== -1; });
    if (!matched) continue;

    var cat = String(item.category || '');
    var tone = String(item.tone || '');
    var signal = String(item.signal || '');
    var isAdverseKeyword = /유상증자|cb|bw|공모|보류|hold|실패|중단|철회|기각|반려|독성|사망|리콜|소송|파업|조정/.test(hay);
    var isRiskCategory = cat === '자금조달' || cat === '임상' || cat === '허가/규제';

    if (tone === 'caution' || tone === 'mixed' || signal.indexOf('주의') !== -1 || (isAdverseKeyword && isRiskCategory)) {
      result.adverse = true;
      if (!result.note) result.note = item.warningPoint || item.reason || '바이오 주의 변수 감지';
    } else if ((tone === 'positive' || signal === '호재') && !result.adverse) {
      result.positive = true;
      if (!result.note) result.note = item.positivePoint || item.reason || '바이오 호재 감지';
    }
  }
  return result;
}

function hasBiotechAdverseNews(bucketKey, assets) {
  return evaluateBiotechNewsImpact(bucketKey, assets).adverse;
}

function scoreHybridAsset(asset, targetWeight, currentBucketWeight, volType) {
  var profile = HYBRID_VOL_PROFILES[volType] || HYBRID_VOL_PROFILES.MID_VOL;
  var rsi = typeof asset.rsi === 'number' && !isNaN(asset.rsi) ? asset.rsi : 50;

  var safeTarget = Number(targetWeight) > 0 ? Number(targetWeight) : 25;
  var weightGapRatio = (safeTarget - currentBucketWeight) / safeTarget;
  var targetSizeFactor = 0.55 + 0.45 * Math.min(1, Math.max(0, safeTarget) / 10);
  var weightScore = weightGapRatio * 50 * profile.wWeight * targetSizeFactor;

  var denom = Math.max(5, 50 - profile.rsiLow);
  var rawRsiRatio = rsi < 50 ? (50 - rsi) / denom : 0;
  var clampedRsiRatio = Math.min(1.5, Math.max(0, rawRsiRatio));
  var rsiScore = clampedRsiRatio * 50 * profile.wRsi;

  return {
    volType: volType,
    profileLabel: profile.label,
    rsi: Number(rsi.toFixed(1)),
    weightScore: Number(weightScore.toFixed(2)),
    rsiScore: Number(rsiScore.toFixed(2)),
    totalScore: Number((weightScore + rsiScore).toFixed(2)),
    isOversold: rsi <= profile.rsiLow,
    isOverbought: rsi >= profile.rsiHigh
  };
}

function computePortfolioPriority(buckets, totalPortfolioValue, isaStatus, concentrationInfo, switchInfo) {
  var list = Array.isArray(buckets) ? buckets : [];
  var safeTotal = Number(totalPortfolioValue) > 0 ? Number(totalPortfolioValue) : 1;
  var defaultTarget = 100 / Math.max(1, list.length);

  var evaluatedBuckets = list.map(function(bucket, idx) {
    var assets = Array.isArray(bucket.assets) ? bucket.assets : [];
    var bucketValue = assets.reduce(function(acc, item) { return acc + (Number(item.value) || 0); }, 0);
    var currentWeight = (bucketValue / safeTotal) * 100;
    var hasExplicitTarget = typeof bucket.targetWeight === 'number' && !isNaN(bucket.targetWeight);
    var isZeroTarget = hasExplicitTarget && bucket.targetWeight <= 0;
    var targetWeight = isZeroTarget ? 0 : (hasExplicitTarget ? Number(bucket.targetWeight) : defaultTarget);
    var bucketVolType = inferHybridVolType({ name: '' }, bucket);
    var bucketProfile = HYBRID_VOL_PROFILES[bucketVolType] || HYBRID_VOL_PROFILES.MID_VOL;

    var weightedRsiScore = 0;
    var weightedRsi = 0;
    var weightedDailyRsi = 0;
    var weightedWeeklyRsiSum = 0;
    var weightedWeeklyRsiWeight = 0;
    var nonCashAssets = assets.filter(function(a) { return !a.isCash; });
    var nonCashBucketVal = nonCashAssets.reduce(function(acc, item) { return acc + (Number(item.value) || 0); }, 0);
    var equalShare = 1 / Math.max(1, nonCashAssets.length || assets.length);

    var rankedAssets = assets
      .map(function(asset) {
        var val = Number(asset.value) || 0;
        var shareInBucket = bucketValue > 0 ? val / bucketValue : equalShare;
        var weightForRsi = asset.isCash
          ? 0
          : (nonCashBucketVal > 0 ? (val / nonCashBucketVal) : (1 / Math.max(1, nonCashAssets.length)));
        var assetVolType = inferHybridVolType(asset, bucket);
        var scored = scoreHybridAsset(asset, targetWeight, currentWeight, assetVolType);
        var bioItemImp = evaluateSingleAssetBiotechImpact(asset);
        var acctName = String(asset.account || '일반계좌');
        var isIsaAsset = acctName.indexOf('ISA') !== -1 || acctName.indexOf('이사') !== -1;
        var isaPenalty = 0;
        var isaBlockedByLimit = false;
        if (isIsaAsset && isaStatus) {
          if (isaStatus.exceedsLimit) {
            isaPenalty = -35;
            isaBlockedByLimit = true;
          } else if (isaStatus.nearLimit) {
            isaPenalty = -10;
          }
        }

        var symUpper = String(asset.ticker || asset.name || '').toUpperCase();
        var nameUpper = String(asset.name || '').toUpperCase();
        var combUpper = symUpper + ' ' + nameUpper;
        var isLevSym = /(QLD|TQQQ|SOXL|2X|3X|레버리지)/.test(combUpper);
        var isNasdaq1xOrCc = /(QQQ|QQQM|GPIQ|JEPQ|441680|나스닥100|커버드콜)/.test(combUpper) && !isLevSym;
        var concPenalty = (concentrationInfo && concentrationInfo.hasConcentrationWarning && isLevSym) ? -12 : 0;

        var curFng = Math.min(100, Math.max(0, Math.round(Number(state && state.fearGreed) || 50)));
        var curDd = Number(state && state.nasdaqDrawdownPct) || 0;
        var isFearRegimeNow = (curFng <= 30 || curDd <= -15);
        var isCrashRegimeNow = (curDd <= -20);
        var highNasdaqBase = concentrationInfo && (concentrationInfo.nasdaqEffectivePct >= 42 || concentrationInfo.leverageSharePct >= 14);
        var fearLevAdj = 0;
        var blockedByFearGuardrail = false;
        var fearGuardrailNote = '';

        if (isFearRegimeNow && !isCrashRegimeNow && highNasdaqBase) {
          if (isLevSym) {
            fearLevAdj = -45;
            blockedByFearGuardrail = true;
            fearGuardrailNote = '공포장 레버리지 제한: 낙폭 -20% 도달 전 2배 레버리지 잠금';
          } else if (isNasdaq1xOrCc) {
            fearLevAdj = 14;
            fearGuardrailNote = '공포장 1배수·커버드콜 우회: 레버리지 고정 · 1배수/커버드콜 우선 (+14점)';
          }
        } else if (isCrashRegimeNow && isLevSym) {
          fearLevAdj = 14;
          fearGuardrailNote = '급락장(-20%↓) 레버리지 실탄 투입 해제 (+14점)';
        }

        var fxDispVal = Number(state && state.fxDisparity20Pct) || 0;
        var isUsdDirectAsset = asset.currency === 'USD' && !(typeof isCashSymbol === 'function' && isCashSymbol(symUpper));
        var isKrwOverseasEtf = asset.currency === 'KRW' && isDomesticOverseasOrGoldEtf(asset) && !/(금현물|GOLD|411060)/.test(combUpper);
        var fxDispAdj = 0;
        var fxDispNote = '';
        if (fxDispVal >= 1.5) {
          if (isUsdDirectAsset) {
            fxDispAdj = -6;
            fxDispNote = '환율 20일 이격 +' + fxDispVal.toFixed(1) + '% (달러 직투 감점 -6점)';
          } else if (isKrwOverseasEtf) {
            fxDispAdj = 5;
            fxDispNote = '환율 급등기 원화상장 해외ETF 우대 (+5점)';
          }
        } else if (fxDispVal <= -1.5 && isUsdDirectAsset) {
          fxDispAdj = 4;
          fxDispNote = '환율 20일 이격 ' + fxDispVal.toFixed(1) + '% (달러 직투 우대 +4점)';
        }

        weightedRsiScore += scored.rsiScore * weightForRsi;
        weightedRsi += scored.rsi * weightForRsi;
        var assetDailyRsi = (typeof asset.dailyRsi === 'number' && !isNaN(asset.dailyRsi)) ? asset.dailyRsi : scored.rsi;
        weightedDailyRsi += assetDailyRsi * weightForRsi;
        if (typeof asset.weeklyRsi === 'number' && !isNaN(asset.weeklyRsi) && weightForRsi > 0) {
          weightedWeeklyRsiSum += asset.weeklyRsi * weightForRsi;
          weightedWeeklyRsiWeight += weightForRsi;
        }

        // v49: MA20 Disparity Composite Dip Bonus
        var ma20Disp = findLatestMa20DisparityForSymbol(symUpper);
        var ma20Bonus = 0;
        var ma20Note = '';
        if (typeof ma20Disp === 'number' && !isNaN(ma20Disp)) {
          if (ma20Disp <= -7.0) {
            ma20Bonus = 12;
            ma20Note = '20일선 이격 ' + ma20Disp.toFixed(1) + '% 심화 눌림목 (+12점)';
          } else if (ma20Disp <= -4.0) {
            ma20Bonus = 6;
            ma20Note = '20일선 이격 ' + ma20Disp.toFixed(1) + '% 눌림목 (+6점)';
          }
        }

        // v51: Korean Tax Law Account x Asset Character Alignment
        var acctCatNorm = asset.accountCategory || (typeof resolveAccountCategory === 'function' ? resolveAccountCategory(acctName) : acctName);
        var isPensionOrIsa = isIsaAsset || acctCatNorm === '연금저축' || acctName.indexOf('연금') !== -1;
        var isPhysGold = typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(symUpper);
        var isKrSymForTax = typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(symUpper) : /^\d[0-9A-Z]{5}$/.test(symUpper);
        var isKrwListedOverseasOrGoldEtf = asset.currency === 'KRW' && isKrSymForTax && (isDomesticOverseasOrGoldEtf(asset) || /(금현물|GOLD|411060)/i.test(combUpper));
        var isIncomeOrDivAsset = /(SCHD|452360|GPIQ|GPIX|JEPI|JEPQ|QYLD|441680|배당|커버드콜|인컴)/i.test(combUpper);
        var isGrowthCapGainAsset = /(QLD|QQQM|QQQ|TQQQ|VOO|SPY|NVDA|MSFT|AAPL|GOOGL|AMZN|META|AVGO|TSLA|나스닥|성장|S&P)/i.test(combUpper) && !isIncomeOrDivAsset;
        var taxMatchBonus = 0;
        var taxMatchNote = '';
        if (!asset.isCash) {
          if (isPhysGold) {
            if (!isPensionOrIsa) {
              taxMatchBonus = 6;
              taxMatchNote = 'KRX 금현물 매매차익 비과세 매칭 (+6점)';
            }
          } else if (isKrwListedOverseasOrGoldEtf) {
            if (isPensionOrIsa && !isaBlockedByLimit) {
              taxMatchBonus = isIncomeOrDivAsset ? 8 : 7;
              taxMatchNote = '절세계좌×국내상장 해외·금ETF 과세이연·비과세 최적 매칭 (+' + taxMatchBonus + '점)';
            } else if (!isPensionOrIsa) {
              taxMatchBonus = -4;
              taxMatchNote = '일반계좌 국내상장 해외·금ETF 배당소득세(15.4%) 비효율 (-4점)';
            }
          } else if (isPensionOrIsa && isIncomeOrDivAsset && !isaBlockedByLimit) {
            taxMatchBonus = 7;
            taxMatchNote = '절세계좌×배당·인컴 최적 매칭 (+7점)';
          } else if (!isPensionOrIsa && asset.currency === 'USD' && isGrowthCapGainAsset) {
            taxMatchBonus = 5;
            taxMatchNote = '일반계좌×해외직투 성장(250만 공제·분류과세) 매칭 (+5점)';
          } else if (!isPensionOrIsa && asset.currency === 'KRW' && !isIncomeOrDivAsset) {
            taxMatchBonus = 3;
            taxMatchNote = '일반계좌×국내주식 매매차익 비과세 (+3점)';
          }
        }

        // v52: Multi-Timeframe (Weekly RSI + MA200 Regime + Oversold Hook-up / Falling-Knife Guard)
        var tmObj = asset.techMeta || null;
        var mtfAdj = 0;
        var mtfNoteParts = [];
        if (!asset.isCash && tmObj) {
          if (typeof tmObj.weeklyRsi === 'number' && !isNaN(tmObj.weeklyRsi)) {
            if (tmObj.weeklyRsi <= 38) {
              mtfAdj += 6;
              mtfNoteParts.push('주봉 RSI ' + tmObj.weeklyRsi.toFixed(1) + ' 중기 바닥 (+6점)');
            } else if (tmObj.weeklyRsi >= 72) {
              var wPen = isLevSym ? -10 : -6;
              mtfAdj += wPen;
              mtfNoteParts.push('주봉 RSI ' + tmObj.weeklyRsi.toFixed(1) + ' 중기 과열 (' + wPen + '점)');
            }
          }
          if (tmObj.aboveMa200 === true && assetDailyRsi <= 40) {
            mtfAdj += 4;
            mtfNoteParts.push('200일선 상회 강세 눌림목 (+4점)');
          } else if (tmObj.aboveMa200 === false) {
            if (isLevSym && !isCrashRegimeNow) {
              mtfAdj -= 6;
              mtfNoteParts.push('200일선 하회 역배열 레버리지 경계 (-6점)');
            } else if (!isLevSym && (isIncomeOrDivAsset || isNasdaq1xOrCc)) {
              mtfAdj += 3;
              mtfNoteParts.push('200일선 하회 1배수·배당 모아감 (+3점)');
            }
          }
          if (tmObj.rsiHookUp) {
            mtfAdj += 4;
            mtfNoteParts.push('과매도 반등(Hook) 확인 (+4점)');
          } else if (tmObj.rsiFreeFall) {
            mtfAdj -= 3;
            mtfNoteParts.push('수직 급락 진행 중 · 분할 대기 (-3점)');
          }
        }
        var mtfNote = mtfNoteParts.join(' · ');

        var targetAssetShare = equalShare;
        var underweightInBucket = bucketValue > 0 ? Math.max(0, targetAssetShare - shareInBucket) : 0.25;
        var krOv = evaluateKoreanStockOverlay(asset, assetDailyRsi, bucket.name);
        var bioAdj = bioItemImp.adverse ? -20 : (bioItemImp.positive ? 6 : 0);
        var internalBuyScore = (scored.rsiScore * 0.65) + (underweightInBucket * 100 * 0.35) + bioAdj + isaPenalty + concPenalty + krOv.totalAdj + fearLevAdj + fxDispAdj + ma20Bonus + taxMatchBonus + mtfAdj;

        return Object.assign({}, asset, {
          value: val,
          shareInBucket: Number((shareInBucket * 100).toFixed(1)),
          isBioAsset: bioItemImp.isBio,
          bioAssetCaution: !!bioItemImp.adverse,
          bioAssetPositive: !!bioItemImp.positive && !bioItemImp.adverse,
          bioAssetNote: bioItemImp.note || '',
          isKrEquity: krOv.isKrEquity,
          krMarket: krOv.market,
          krOverlayAdj: krOv.totalAdj,
          krOverlayNote: krOv.note,
          isaBlockedByLimit: isaBlockedByLimit,
          blockedByFearGuardrail: blockedByFearGuardrail,
          fearGuardrailNote: fearGuardrailNote,
          fxDispAdj: fxDispAdj,
          fxDispNote: fxDispNote,
          ma20Disp: ma20Disp,
          ma20Bonus: ma20Bonus,
          ma20Note: ma20Note,
          taxMatchBonus: taxMatchBonus,
          taxMatchNote: taxMatchNote,
          mtfAdj: mtfAdj,
          mtfNote: mtfNote,
          dailyRsi: Number(assetDailyRsi.toFixed(1)),
          weeklyRsi: (typeof asset.weeklyRsi === 'number' && !isNaN(asset.weeklyRsi)) ? Number(asset.weeklyRsi.toFixed(1)) : null,
          isLevSym: isLevSym,
          isNasdaq1xOrCc: isNasdaq1xOrCc
        }, scored, {
          internalBuyScore: Number(internalBuyScore.toFixed(2))
        });
      })
      .sort(function(a, b) {
        if (!!a.isCash !== !!b.isCash) return a.isCash ? 1 : -1;
        if (a.bioAssetCaution !== b.bioAssetCaution) return a.bioAssetCaution ? 1 : -1;
        if (a.blockedByFearGuardrail !== b.blockedByFearGuardrail) return a.blockedByFearGuardrail ? 1 : -1;
        if (a.isaBlockedByLimit !== b.isaBlockedByLimit) return a.isaBlockedByLimit ? 1 : -1;
        return b.internalBuyScore - a.internalBuyScore;
      });

    var bNameForRsi = String(bucket.name || '');
    var isCryptoNameBucket = /(코인|크립토|암호화폐|가상자산|비트코인|이더리움|CRYPTO|BTC|ETH)/i.test(bNameForRsi);
    var bucketKrHintForRsi = inferKoreanMarketFromBucketOrName(bNameForRsi, '');

    if (!nonCashAssets.length) {
      var refTm = null;
      if (isCryptoNameBucket) {
        refTm = getSymbolTechMeta('BTC') || getSymbolTechMeta('ETH');
      } else if (bucketKrHintForRsi) {
        refTm = bucketKrHintForRsi === 'KOSDAQ'
          ? (getSymbolTechMeta('KOSDAQ') || getSymbolTechMeta('KOSPI'))
          : (getSymbolTechMeta('KOSPI') || getSymbolTechMeta('KOSDAQ'));
      } else if (/반도체|SOX/i.test(bNameForRsi)) {
        refTm = getSymbolTechMeta('SOX');
      } else if (/나스닥|성장|빅테크|기술/i.test(bNameForRsi)) {
        refTm = getSymbolTechMeta('NASDAQ') || getSymbolTechMeta('NQ');
      } else if (/금|GOLD|헤지/i.test(bNameForRsi)) {
        refTm = getSymbolTechMeta('GOLD') || getSymbolTechMeta('GOLD_INTL');
      }
      var fbDaily = (refTm && typeof refTm.dailyRsi === 'number')
        ? refTm.dailyRsi
        : ((typeof bucket.fallbackRsi === 'number' && !isNaN(bucket.fallbackRsi)) ? bucket.fallbackRsi : 50);
      weightedDailyRsi = Number(fbDaily.toFixed(1));
      if (refTm && typeof refTm.weeklyRsi === 'number') {
        weightedWeeklyRsiSum = refTm.weeklyRsi;
        weightedWeeklyRsiWeight = 1;
      }
      weightedRsi = (refTm && typeof refTm.compositeRsi === 'number') ? Number(refTm.compositeRsi.toFixed(1)) : weightedDailyRsi;
      var fallbackScored = scoreHybridAsset({ rsi: weightedRsi }, targetWeight, currentWeight, bucketVolType);
      weightedRsiScore = fallbackScored.rsiScore;
    }
    var bucketWeeklyRsi = weightedWeeklyRsiWeight > 0
      ? Number((weightedWeeklyRsiSum / weightedWeeklyRsiWeight).toFixed(1))
      : null;

    var bucketSizeFactor = 0.55 + 0.45 * Math.min(1, Math.max(0, targetWeight) / 10);
    var bucketWeightScore = isZeroTarget ? 0 : (((targetWeight - currentWeight) / Math.max(1, targetWeight)) * 50 * bucketProfile.wWeight * bucketSizeFactor);
    var isaAllBlocked = assets.length > 0 && rankedAssets.every(function(ra) { return !!ra.isaBlockedByLimit; });
    var bucketIsaAdj = (isaStatus && isaStatus.exceedsLimit && isaAllBlocked) ? -12 : 0;
    var switchAdj = 0;
    var bName = String(bucket.name || '');
    if (switchInfo && switchInfo.activeSwitch) {
      if (bName === switchInfo.goldKey) switchAdj = -15;
      else if (/나스닥|성장|QLD|QQQ/i.test(bName)) switchAdj = 15;
    }
    var weightedKrAdj = 0;
    var krNoteList = [];
    var bucketKrHint = inferKoreanMarketFromBucketOrName(bucket.name, '');
    if (assets.length) {
      rankedAssets.forEach(function(ra) {
        var wShare = bucketValue > 0 ? ((Number(ra.value) || 0) / bucketValue) : equalShare;
        if (ra.krOverlayAdj) weightedKrAdj += ra.krOverlayAdj * wShare;
        if (ra.krOverlayNote && krNoteList.length < 2) {
          krNoteList.push('[' + (ra.name || ra.ticker) + '] ' + ra.krOverlayNote);
        }
      });
    } else if (bucketKrHint) {
      var krSentB = (state && state.krSentiment) || null;
      var mktSentB = krSentB
        ? (bucketKrHint === 'KOSDAQ' ? krSentB.kosdaq : (bucketKrHint === 'KOSPI' ? krSentB.kospi : null))
        : null;
      var mktScoreB = (mktSentB && typeof mktSentB.score === 'number')
        ? mktSentB.score
        : (Number(state && state.krFearGreed) || 50);
      var mktLabelB = bucketKrHint === 'KOSDAQ' ? '코스닥' : (bucketKrHint === 'KOSPI' ? '코스피' : '국장');
      if (mktScoreB <= 30) {
        weightedKrAdj = 6;
        krNoteList.push(mktLabelB + ' 공포 구간 (+6점)');
      } else if (mktScoreB <= 42) {
        weightedKrAdj = 3;
        krNoteList.push(mktLabelB + ' 약세 구간 (+3점)');
      } else if (mktScoreB >= 75) {
        weightedKrAdj = -5;
        krNoteList.push(mktLabelB + ' 과열 구간 (-5점)');
      } else {
        krNoteList.push(mktLabelB + ' 중립 구간 (' + mktScoreB + '점)');
      }
    }
    var isCryptoBucket = /(코인|크립토|암호화폐|가상자산|비트코인|이더리움|CRYPTO|BTC|ETH)/i.test(String(bucket.name || '')) ||
      rankedAssets.some(function(ra) {
        return /(BTC|ETH|SOL-USD|XRP-USD|DOGE-USD|-USD|비트코인|이더리움|코인|크립토)/i.test(String((ra.ticker || '') + ' ' + (ra.name || '')));
      });
    var cryptoAdj = 0;
    var cryptoOverlaySummary = '';
    var cryptoOverheatTrim = false;
    if (isCryptoBucket) {
      var cfngVal = Math.min(100, Math.max(0, Math.round(Number(state && state.cryptoFearGreed) || 50)));
      var cParts = ['코인 공탐 ' + cfngVal + '점'];
      if (cfngVal <= 25) {
        cryptoAdj += 10;
        cParts.push('극단 공포 +10점');
      } else if (cfngVal <= 40) {
        cryptoAdj += 5;
        cParts.push('공포 +5점');
      } else if (cfngVal >= 75) {
        cryptoAdj -= 8;
        cParts.push('과열 -8점');
      } else {
        cParts.push('중립');
      }

      var maxCryptoDd = 0;
      if (state && state.charts) {
        var cKeys = ['BTC', 'ETH', 'CUSTOM_BTC-USD', 'CUSTOM_ETH-USD', 'CUSTOM_BTC', 'CUSTOM_ETH'];
        rankedAssets.forEach(function(ra) {
          var tU = String((ra && ra.ticker) || '').toUpperCase().trim();
          if (tU) cKeys.push('CUSTOM_' + tU, tU);
        });
        cKeys.forEach(function(ck) {
          var bars = state.charts[ck];
          if (!Array.isArray(bars) || bars.length < 5) return;
          var peak = 0;
          for (var bi = 0; bi < bars.length; bi++) {
            var hv = Number(bars[bi] && (bars[bi].h || bars[bi].c));
            if (!isNaN(hv) && hv > peak) peak = hv;
          }
          var lastC = Number(bars[bars.length - 1] && bars[bars.length - 1].c);
          if (peak > 0 && lastC > 0) {
            var ddPct = ((lastC - peak) / peak) * 100;
            if (ddPct < maxCryptoDd) maxCryptoDd = ddPct;
          }
        });
      }

      if (maxCryptoDd <= -20 && weightedRsi <= 40) {
        cryptoAdj += 6;
        cParts.push('고점대비 ' + maxCryptoDd.toFixed(1) + '% 낙폭 +6점');
      } else if (maxCryptoDd <= -15) {
        cParts.push('낙폭 ' + maxCryptoDd.toFixed(1) + '%');
      }

      if (cfngVal >= 80 && weightedRsi >= 75 && bucketValue > 0) {
        cryptoOverheatTrim = true;
        cParts.push('극과열 15% 분할익절 검토');
      }

      cryptoOverlaySummary = cParts.join(' · ');
    }
    var allBlockedByFearLev = assets.length > 0 && rankedAssets.every(function(ra) { return !!ra.blockedByFearGuardrail; });
    var anyNasdaq1xOrCc = rankedAssets.some(function(ra) { return !!ra.isNasdaq1xOrCc && !ra.blockedByFearGuardrail; });
    var bucketFearAdj = allBlockedByFearLev ? -22 : ((anyNasdaq1xOrCc && ((Math.min(100, Math.max(0, Math.round(Number(state && state.fearGreed) || 50))) <= 30) || (Number(state && state.nasdaqDrawdownPct) || 0) <= -15)) ? 8 : 0);
    var weightedFxDispAdj = 0;
    var fxDispNotes = [];
    rankedAssets.forEach(function(ra) {
      var wSh = bucketValue > 0 ? ((Number(ra.value) || 0) / bucketValue) : equalShare;
      if (ra.fxDispAdj) weightedFxDispAdj += ra.fxDispAdj * wSh;
      if (ra.fxDispNote && fxDispNotes.length < 1) fxDispNotes.push(ra.fxDispNote);
    });
    var weightedMa20AndTaxBonus = 0;
    var weightedMtfBonus = 0;
    var algoBoostNotes = [];
    var mtfNotes = [];
    rankedAssets.forEach(function(ra) {
      if (ra.isCash) return;
      var wSh = nonCashBucketVal > 0 ? ((Number(ra.value) || 0) / nonCashBucketVal) : equalShare;
      var comboB = (Number(ra.ma20Bonus) || 0) + (Number(ra.taxMatchBonus) || 0);
      if (comboB !== 0) weightedMa20AndTaxBonus += comboB * wSh;
      if (ra.mtfAdj) weightedMtfBonus += (Number(ra.mtfAdj) || 0) * wSh;
      if (ra.ma20Note && algoBoostNotes.indexOf(ra.ma20Note) === -1 && algoBoostNotes.length < 2) algoBoostNotes.push(ra.ma20Note);
      if (ra.taxMatchNote && algoBoostNotes.indexOf(ra.taxMatchNote) === -1 && algoBoostNotes.length < 2) algoBoostNotes.push(ra.taxMatchNote);
      if (ra.mtfNote && mtfNotes.indexOf(ra.mtfNote) === -1 && mtfNotes.length < 2) mtfNotes.push(ra.mtfNote);
    });
    var finalBucketScore = isZeroTarget ? 0 : Number((bucketWeightScore + weightedRsiScore + bucketIsaAdj + switchAdj + weightedKrAdj + cryptoAdj + bucketFearAdj + weightedFxDispAdj + weightedMa20AndTaxBonus + weightedMtfBonus).toFixed(2));
    var rebalanceThreshold = Number(bucket.rebalanceThreshold) || (targetWeight + 5);

    return {
      id: bucket.id || ('bucket_' + idx),
      name: bucket.name || ('버킷 ' + (idx + 1)),
      volType: bucketVolType,
      profileLabel: bucketProfile.label,
      bucketValue: Math.round(bucketValue),
      currentWeight: Number(currentWeight.toFixed(1)),
      targetWeight: Number(targetWeight.toFixed(1)),
      rebalanceThreshold: Number(rebalanceThreshold.toFixed(1)),
      bucketRsi: Number(weightedRsi.toFixed(1)),
      bucketDailyRsi: Number(weightedDailyRsi.toFixed(1)),
      bucketWeeklyRsi: bucketWeeklyRsi,
      mtfOverlaySummary: mtfNotes.join(' / '),
      weightScore: Number(bucketWeightScore.toFixed(2)),
      rsiScore: Number(weightedRsiScore.toFixed(2)),
      finalBucketScore: finalBucketScore,
      rebalanceAlert: currentWeight >= rebalanceThreshold,
      krOverlayAdj: Number(weightedKrAdj.toFixed(2)),
      krOverlaySummary: krNoteList.join(' / '),
      fxOverlaySummary: fxDispNotes.join(' · '),
      algoBoostSummary: algoBoostNotes.join(' · '),
      fearLeverageLocked: allBlockedByFearLev,
      isKrEquityBucket: rankedAssets.some(function(ra) { return !!ra.isKrEquity; }) || !!bucketKrHint,
      isCryptoBucket: isCryptoBucket,
      cryptoOverlaySummary: cryptoOverlaySummary,
      cryptoOverheatTrim: cryptoOverheatTrim,
      topPickAsset: rankedAssets[0] || null,
      rankedAssets: rankedAssets
    };
  });

  var buyRanking = evaluatedBuckets.slice().sort(function(a, b) { return b.finalBucketScore - a.finalBucketScore; });
  var rebalanceAlerts = evaluatedBuckets
    .filter(function(b) { return b.rebalanceAlert; })
    .sort(function(a, b) { return (b.currentWeight - b.rebalanceThreshold) - (a.currentWeight - a.rebalanceThreshold); });

  var primaryBucket = buyRanking[0] || null;

  return {
    primaryBucket: primaryBucket,
    primarySubPicks: primaryBucket ? primaryBucket.rankedAssets.slice(0, 2) : [],
    buyRanking: buyRanking,
    rebalanceAlerts: rebalanceAlerts
  };
}

function findLatestMa20DisparityForSymbol(sym) {
  var u = String(sym || '').toUpperCase().trim();
  if (!u || !state || !state.charts) return null;
  var candidates = [
    state.charts['CUSTOM_' + u],
    state.charts[u],
    (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(u)) ? state.charts.GOLD : null
  ];
  if (typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(u) : /^\d[0-9A-Z]{5}$/.test(u)) {
    candidates.push(state.charts['CUSTOM_' + u + '.KS'], state.charts[u + '.KS'], state.charts['CUSTOM_' + u + '.KQ'], state.charts[u + '.KQ']);
  }
  for (var c = 0; c < candidates.length; c++) {
    var bars = candidates[c];
    if (!Array.isArray(bars) || bars.length < 15) continue;
    var recent = bars.slice(-20);
    var closes = recent.map(function(b) { return Number(b && b.c); }).filter(function(n) { return isFinite(n) && n > 0; });
    if (closes.length < 10) continue;
    var ma20 = closes.reduce(function(s, v) { return s + v; }, 0) / closes.length;
    var latest = closes[closes.length - 1];
    if (ma20 > 0 && latest > 0) {
      return Number((((latest - ma20) / ma20) * 100).toFixed(2));
    }
  }
  return null;
}

function findLatestRsiForSymbol(sym) {
  var u = String(sym || '').toUpperCase().trim();
  if (!u) return null;
  var baseU = u.replace(/\.(KS|KQ)$/i, '');
  if (state && state.techMeta) {
    var tm = state.techMeta[u] || state.techMeta[baseU] || ((typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(u)) ? state.techMeta.GOLD : null);
    if (tm && typeof tm.dailyRsi === 'number' && !isNaN(tm.dailyRsi)) {
      return tm.dailyRsi;
    }
  }
  if (!state || !state.charts) return null;
  var candidates = [
    state.charts['CUSTOM_' + u],
    state.charts[u],
    (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(u)) ? state.charts.GOLD : null
  ];
  if (typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(u) : /^\d[0-9A-Z]{5}$/.test(u)) {
    candidates.push(state.charts['CUSTOM_' + u + '.KS'], state.charts[u + '.KS'], state.charts['CUSTOM_' + u + '.KQ'], state.charts[u + '.KQ']);
  }
  for (var c = 0; c < candidates.length; c++) {
    var bars = candidates[c];
    if (!Array.isArray(bars)) continue;
    for (var i = bars.length - 1; i >= 0; i--) {
      if (typeof bars[i].rsi === 'number' && !isNaN(bars[i].rsi)) {
        return bars[i].rsi;
      }
    }
  }
  return null;
}

function getSymbolTechMeta(sym) {
  var u = String(sym || '').toUpperCase().trim();
  if (!u) return null;
  var baseU = u.replace(/\.(KS|KQ)$/i, '');
  if (state && state.techMeta) {
    var tm = state.techMeta[u] || state.techMeta[baseU] || ((typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(u)) ? state.techMeta.GOLD : null);
    if (tm && typeof tm.dailyRsi === 'number' && !isNaN(tm.dailyRsi)) {
      return tm;
    }
  }
  if (!state || !state.charts) return null;
  var candidates = [
    state.charts['CUSTOM_' + u],
    state.charts[u],
    (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(u)) ? state.charts.GOLD : null
  ];
  if (typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(u) : /^\d[0-9A-Z]{5}$/.test(u)) {
    candidates.push(state.charts['CUSTOM_' + u + '.KS'], state.charts[u + '.KS'], state.charts['CUSTOM_' + u + '.KQ'], state.charts[u + '.KQ']);
  }
  for (var c = 0; c < candidates.length; c++) {
    var bars = candidates[c];
    if (!Array.isArray(bars) || bars.length < 3) continue;
    var rsis = [];
    for (var i = 0; i < bars.length; i++) {
      if (typeof bars[i].rsi === 'number' && !isNaN(bars[i].rsi)) rsis.push(bars[i].rsi);
    }
    if (!rsis.length) continue;
    var dRsi = Number(rsis[rsis.length - 1].toFixed(1));
    var pRsi = rsis.length >= 2 ? Number(rsis[rsis.length - 2].toFixed(1)) : dRsi;
    var delta = Number((dRsi - pRsi).toFixed(1));
    return {
      dailyRsi: dRsi,
      prevDailyRsi: pRsi,
      rsiDelta: delta,
      weeklyRsi: null,
      compositeRsi: dRsi,
      ma200DispPct: null,
      aboveMa200: null,
      rsiHookUp: pRsi <= 36 && dRsi <= 45 && delta >= 0.8,
      rsiFreeFall: dRsi <= 26 && delta <= -3.0
    };
  }
  return null;
}

function buildHybridBucketsInput(fx) {
  ensureBucketsAndIndicators(state);
  var rate = Number(fx) || 1327.73;
  return state.buckets.map(function(b, idx) {
    var ind = state.indicators[b.key] || { rsi: 50 };
    var bucketRsi = typeof ind.rsi === 'number' && !isNaN(ind.rsi) ? ind.rsi : 50;
    var matchedHoldings = state.holdings.filter(function(h) { return h.bucket === b.key; });

    var assets = matchedHoldings.map(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var isCashAsset = typeof isCashSymbol === 'function' && isCashSymbol(sym);
      var p = isCashAsset ? 1 : (Number(h.price) || 0);
      var valKRW = (Number(h.qty) || 0) * p * (h.currency === 'USD' ? rate : 1);
      var tm = isCashAsset ? null : getSymbolTechMeta(sym);
      var latestDailyRsi = tm ? tm.dailyRsi : findLatestRsiForSymbol(sym);
      var effectiveCompositeRsi = (tm && typeof tm.compositeRsi === 'number' && !isNaN(tm.compositeRsi))
        ? tm.compositeRsi
        : (latestDailyRsi !== null ? latestDailyRsi : bucketRsi);
      return {
        ticker: sym,
        name: h.name || sym,
        account: h.account || '일반계좌',
        accountCategory: typeof getHoldingAccountCategory === 'function' ? getHoldingAccountCategory(h) : '일반계좌',
        currency: h.currency || (sym === 'CASH_USD' ? 'USD' : 'KRW'),
        isCash: isCashAsset,
        value: Math.round(valKRW),
        rsi: effectiveCompositeRsi,
        dailyRsi: latestDailyRsi !== null ? latestDailyRsi : bucketRsi,
        weeklyRsi: (tm && typeof tm.weeklyRsi === 'number' && !isNaN(tm.weeklyRsi)) ? tm.weeklyRsi : null,
        techMeta: tm
      };
    });

    var tPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(state.buckets.length);
    return {
      id: 'bucket_' + idx,
      name: b.key,
      targetWeight: tPct,
      rebalanceThreshold: Math.min(OVERWEIGHT_TRIM_PCT, tPct + 5),
      fallbackRsi: bucketRsi,
      assets: assets
    };
  });
}

function getBucketQtyHint(bucketKey, allocKRW, fx) {
  if (!allocKRW || allocKRW <= 0) return '';
  var matched = (state.holdings || []).filter(function(h) {
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    if (typeof isCashSymbol === 'function' && isCashSymbol(sym)) return false;
    return h.bucket === bucketKey && Number(h.price) > 0;
  });
  if (!matched.length) return '';
  var hints = matched.map(function(h) {
    var unitKRW = h.currency === 'USD' ? Number(h.price) * fx : Number(h.price);
    if (!unitKRW || unitKRW <= 0) return '';
    var approxQty = allocKRW / unitKRW;
    var uLbl = (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(h.symbol || h.id)) ? 'g' : '주';
    return h.name + ' 약 ' + (approxQty >= 10 ? Math.floor(approxQty) + uLbl : approxQty.toFixed(1) + uLbl);
  }).filter(Boolean);
  return hints.length ? '참고 환산: ' + hints.join(' · ') : '';
}

function getRsiStatusLabel(rsi) {
  if (rsi <= 30) return rsi + ' (과매도)';
  if (rsi >= 70) return rsi + ' (과열)';
  return rsi + ' (중립)';
}

function computeUnifiedPriorities(bucketStats, grandTotal, fx) {
  refreshTopJpy100Krw(fx);
  ensureBucketsAndIndicators(state);
  var totals = bucketStats.totals || {}, principalTotals = bucketStats.principalTotals || {}, returnPctTotals = bucketStats.returnPctTotals || {};
  var budgetInp = document.getElementById('todayBudget');
  var budgetMan = budgetInp ? parseFloat(budgetInp.value) : Number(state.todayBudgetMan || 0);
  var budgetKRW = (!isNaN(budgetMan) && budgetMan > 0) ? budgetMan * 10000 : 0;
  var fng = Number(state.fearGreed); if (isNaN(fng)) fng = 50;
  var sellRetLimit = Number(state.sellReturnThreshold) || 25;
  var isFearMarket = fng <= 40, isGreedMarket = fng >= 70;
  var availCashForStageKRW = typeof getTotalAvailableCashKRW === 'function' ? getTotalAvailableCashKRW(fx) : 0;
  var isCashBudgetMode = (state.budgetSourceMode !== 'NEW');
  var addedExternalStageKRW = isCashBudgetMode ? Math.max(0, budgetKRW - availCashForStageKRW) : budgetKRW;
  var effectiveTotalForStage = Math.max(0, Number(grandTotal) || 0) + addedExternalStageKRW;
  var isEarlyStage = effectiveTotalForStage > 0 && effectiveTotalForStage < 10000000;
  var isaStatus = getIsaLimitStatus(fx, budgetKRW);
  var concentrationInfo = analyzeUnderlyingConcentration(fx);
  var switchInfo = evaluateGoldNasdaqSwitching(bucketStats, grandTotal, fx);

  var hybridBuckets = buildHybridBucketsInput(fx);
  var hybridResult = computePortfolioPriority(hybridBuckets, grandTotal, isaStatus, concentrationInfo, switchInfo);
  var hybridMap = {};
  (hybridResult.buyRanking || []).forEach(function(hb) { hybridMap[hb.name] = hb; });

  var items = state.buckets.map(function(b) {
    var hb = hybridMap[b.key];
    var bucketHoldings = state.holdings.filter(function(h) { return h.bucket === b.key && Number(h.qty) > 0; });
    var bucketCashInfo = getBucketCashInfoKRW(bucketHoldings, fx);
    var isPureCashBucket = isCashBucketKeyOrAssets(b.key, bucketHoldings) || bucketCashInfo.isPureCash;
    var hasCashInBucket = isPureCashBucket || bucketCashInfo.hasCash;

    var targetPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(state.buckets.length);
    var val = totals[b.key] || 0, principal = principalTotals[b.key] || 0, retPct = returnPctTotals[b.key] || 0;
    var pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0, gapPct = targetPct - pct;
    var ind = state.indicators[b.key] || { rsi: 50, bb: 'mid' };
    var rsi = hb ? hb.bucketRsi : (Number(ind.rsi) || 50);
    var dailyRsi = (hb && typeof hb.bucketDailyRsi === 'number') ? hb.bucketDailyRsi : rsi;
    var weeklyRsi = (hb && typeof hb.bucketWeeklyRsi === 'number') ? hb.bucketWeeklyRsi : null;
    var volLabel = isPureCashBucket ? '현금/대기' : (hb ? hb.profileLabel : '중변동');
    var volType = hb ? hb.volType : 'MID_VOL';
    var unifiedScore = isPureCashBucket ? -9999 : (hb ? hb.finalBucketScore : 0);
    var cashMeta = isPureCashBucket ? getCashRankingMeta(b.key, bucketHoldings, grandTotal, fx) : null;

    var buyCandidates = (!isPureCashBucket && hb && Array.isArray(hb.rankedAssets)) ? hb.rankedAssets.filter(function(ra) { return !ra.isCash; }) : [];
    var isaNote = '';
    if (!isPureCashBucket && isaStatus && isaStatus.exceedsLimit && buyCandidates.some(function(c) { return String(c.account || '').indexOf('ISA') !== -1; })) {
      isaNote = 'ISA 한도 초과(잔여 ' + formatKRW(isaStatus.effectiveRemainingKRW) + ') → 타 계좌 우선';
    } else if (!isPureCashBucket && isaStatus && isaStatus.nearLimit && buyCandidates.some(function(c) { return String(c.account || '').indexOf('ISA') !== -1; })) {
      isaNote = 'ISA 잔여 한도 ' + formatKRW(isaStatus.effectiveRemainingKRW);
    }

    var isBioBucket = !isPureCashBucket && volType === 'BIOTECH';
    var bioImpact = isPureCashBucket ? { adverse: false, positive: false, note: '', stockAlerts: [] } : evaluateBiotechNewsImpact(b.key, buyCandidates);
    var bioStockAlerts = bioImpact.stockAlerts || [];
    var bioAdverse = isBioBucket && !!bioImpact.adverse;
    var bioPositive = !!bioImpact.positive && !bioAdverse;

    if (!isPureCashBucket) {
      if (bioAdverse) {
        unifiedScore = Number((unifiedScore - 25).toFixed(2));
      } else if (isBioBucket && bioPositive) {
        unifiedScore = Number((unifiedScore + 10).toFixed(2));
      } else if (!isBioBucket && bioStockAlerts.some(function(s) { return s.isCaution; })) {
        unifiedScore = Number((unifiedScore - 5).toFixed(2));
      } else if (!isBioBucket && bioStockAlerts.some(function(s) { return s.isPositive; })) {
        unifiedScore = Number((unifiedScore + 3).toFixed(2));
      }
    }

    var nonCashVal = Math.max(0, val - bucketCashInfo.cashKRW);
    var nonCashPct = grandTotal > 0 ? (nonCashVal / grandTotal) * 100 : 0;
    var rel130Cut = Math.max(OVERWEIGHT_TRIM_PCT, targetPct * 1.3);
    var isOver30 = !isPureCashBucket && grandTotal > 0 && (nonCashPct > OVERWEIGHT_TRIM_PCT || nonCashPct > rel130Cut);
    var bucketVolProfForTp = HYBRID_VOL_PROFILES[volType] || HYBRID_VOL_PROFILES.MID_VOL;
    var autoTpLimit = Number(bucketVolProfForTp.autoTakeProfitPct) || 25;
    var isOverReturn = !isPureCashBucket && principal > 0 && retPct >= autoTpLimit;
    var isCryptoOverheat = !!(hb && hb.cryptoOverheatTrim && retPct > 0);
    var bucketMood = getBucketEffectiveFearGreed({
      isCryptoBucket: !!(hb && hb.isCryptoBucket),
      isKrEquityBucket: !!(hb && hb.isKrEquityBucket)
    });
    var isBucketFear = bucketMood <= 40;
    var isBucketGreed = bucketMood >= 70;
    var dualTimeframeOverheat = (dailyRsi >= 68 && typeof weeklyRsi === 'number' && weeklyRsi >= 68);
    var weeklyFreshHoldTp = (!isOver30 && !isCryptoOverheat && isOverReturn && typeof weeklyRsi === 'number' && weeklyRsi < 58 && dailyRsi < 74);
    var rawTpTrigger = isOverReturn && !weeklyFreshHoldTp && (isBucketGreed || dailyRsi >= 66 || dualTimeframeOverheat || nonCashPct > targetPct + 5);
    var rawSellFlag = !isPureCashBucket && nonCashVal > 0 && grandTotal > 0 && (isOver30 || isCryptoOverheat || rawTpTrigger);
    var suppressSellForDilution = !isPureCashBucket && rawSellFlag && (isEarlyStage || retPct < 0 || isBucketFear);
    var sellRecommend = !isPureCashBucket && rawSellFlag && !suppressSellForDilution;
    var weeklyTrendHoldNote = (!sellRecommend && weeklyFreshHoldTp && retPct > 0)
      ? ('수익률 +' + retPct.toFixed(1) + '% 도달이나 주봉 RSI ' + weeklyRsi.toFixed(1) + '(중기 상승 초중반)으로 조기 익절 보류')
      : '';

    var sellReasons = [];
    if (sellRecommend) {
      if (isOver30) sellReasons.push('비중 30%/130% 초과 (' + nonCashPct.toFixed(1) + '%)');
      if (isOverReturn) sellReasons.push('자동 익절기준(+' + autoTpLimit + '%) 도달 · +' + retPct.toFixed(1) + '%');
      if (dualTimeframeOverheat) sellReasons.push('일·주봉 RSI 동시 과열');
    }

    var trimAmountKRW = 0;
    if (sellRecommend) {
      var trimCapPct = Math.min(OVERWEIGHT_TRIM_PCT, rel130Cut);
      if (isOver30) trimAmountKRW = Math.max(0, Math.round((nonCashVal - grandTotal * (trimCapPct / 100)) / 1000) * 1000);
      else if (isCryptoOverheat && nonCashVal > 0) trimAmountKRW = Math.max(0, Math.round((nonCashVal * 0.15) / 1000) * 1000);
      else if (isOverReturn && nonCashVal > 0) trimAmountKRW = Math.max(0, Math.round((nonCashVal * 0.2) / 1000) * 1000);
    }

    var sellCandidates = isPureCashBucket ? [] : bucketHoldings.filter(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      return !(typeof isCashSymbol === 'function' && isCashSymbol(sym));
    }).map(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var p = Number(h.price) || 0;
      var mult = h.currency === 'USD' ? fx : 1;
      var hVal = h.qty * p * mult;
      var hPrin = getHoldingPrincipalKRW(h, fx);
      var hRet = hPrin > 0 ? ((hVal - hPrin) / hPrin) * 100 : 0;
      var hTm = getSymbolTechMeta(sym);
      var hRsi = hTm ? hTm.dailyRsi : (findLatestRsiForSymbol(sym) || dailyRsi);
      var hWeeklyRsi = (hTm && typeof hTm.weeklyRsi === 'number') ? hTm.weeklyRsi : weeklyRsi;
      var dualOverheatBonus = (hRsi >= 68 && typeof hWeeklyRsi === 'number' && hWeeklyRsi >= 68) ? 10 : 0;
      var acctName = h.account || '일반계좌';
      var isCgtTaxable = typeof isOverseasCgtSubject === 'function' && isOverseasCgtSubject(h);
      var generalBonus = (typeof isTaxFreeAccount === 'function' && !isTaxFreeAccount(acctName)) ? 8 : 0;
      var sellUrgency = (hRsi - 50) * 1.2 + Math.max(0, hRet) * 0.6 + generalBonus + dualOverheatBonus;
      var avgC = Number(h.avgBuyPrice) > 0 ? Number(h.avgBuyPrice) : p;
      var unitCostKRW = (Number(h.qty) > 0 && hPrin > 0) ? (hPrin / Number(h.qty)) : (avgC * mult);
      var gainPerUnitKRW = isCgtTaxable ? Math.max(0, (p * mult) - unitCostKRW) : 0;
      return {
        name: h.name,
        symbol: sym,
        account: acctName,
        currency: h.currency,
        qty: Number(h.qty) || 0,
        isCgtTaxable: isCgtTaxable,
        gainPerUnitKRW: gainPerUnitKRW,
        taxFreeMaxQty: null,
        rsi: Number(hRsi.toFixed(1)),
        retPct: Number(hRet.toFixed(1)),
        valKRW: hVal,
        sellUrgency: sellUrgency
      };
    }).sort(function(a, b) { return b.sellUrgency - a.sellUrgency; });

    var isOverweight = grandTotal > 0 && (pct >= targetPct || isOver30);
    var volProfile = HYBRID_VOL_PROFILES[volType] || HYBRID_VOL_PROFILES.MID_VOL;
    var eligible = !isPureCashBucket && (!isOverweight || (rsi <= volProfile.rsiLow && !isOver30)) && !bioAdverse;

    return {
      key: b.key, color: b.color, mainTicker: b.mainTicker || b.key, volLabel: volLabel, volType: volType,
      isCashBucket: isPureCashBucket,
      isPureCashBucket: isPureCashBucket,
      hasCashInBucket: hasCashInBucket,
      bucketCashKRW: bucketCashInfo.cashKRW,
      cashMeta: cashMeta,
      bioAdverse: bioAdverse,
      bioPositive: bioPositive,
      bioNote: bioImpact.note || '',
      bioStockAlerts: bioStockAlerts,
      krOverlaySummary: (hb && hb.krOverlaySummary) || '',
      fxOverlaySummary: (hb && hb.fxOverlaySummary) || '',
      algoBoostSummary: (hb && hb.algoBoostSummary) || '',
      mtfOverlaySummary: (hb && hb.mtfOverlaySummary) || '',
      weeklyTrendHoldNote: weeklyTrendHoldNote,
      fearLeverageLocked: !!(hb && hb.fearLeverageLocked),
      isKrEquityBucket: !!(hb && hb.isKrEquityBucket),
      isCryptoBucket: !!(hb && hb.isCryptoBucket),
      cryptoOverlaySummary: (hb && hb.cryptoOverlaySummary) || '',
      cryptoOverheatTrim: !!(hb && hb.cryptoOverheatTrim),
      autoTakeProfitPct: autoTpLimit,
      stopLossAlerts: isPureCashBucket ? [] : bucketHoldings.filter(function(h) {
        return isIndividualStockHolding(h);
      }).map(function(h) {
        var p = Number(h.price) || 0;
        var mult = h.currency === 'USD' ? fx : 1;
        var hVal = (Number(h.qty) || 0) * p * mult;
        var hPrin = getHoldingPrincipalKRW(h, fx);
        var hRet = hPrin > 0 ? ((hVal - hPrin) / hPrin) * 100 : 0;
        var slCut = getEffectiveStopLossPct(h);
        if (hPrin > 0 && hRet <= -slCut) {
          return {
            name: h.name,
            account: h.account || '일반계좌',
            retPct: Number(hRet.toFixed(1)),
            stopLossPct: slCut,
            isCustom: typeof h.stopLossPct === 'number' && h.stopLossPct > 0
          };
        }
        return null;
      }).filter(Boolean),
      isaNote: isaNote,
      isaStatus: isaStatus,
      concentrationInfo: concentrationInfo,
      switchInfo: switchInfo,
      targetPct: targetPct, val: val, principal: principal, retPct: retPct, pct: pct, gapPct: gapPct,
      rsi: rsi, dailyRsi: dailyRsi, weeklyRsi: weeklyRsi, bb: ind.bb, isOver30: isOver30, isOverReturn: isOverReturn, sellReasons: sellReasons,
      sellRecommend: sellRecommend, suppressSellForDilution: suppressSellForDilution, trimAmountKRW: trimAmountKRW,
      extremeOversold: !isPureCashBucket && !bioAdverse && (dailyRsi <= volProfile.rsiLow || (bucketMood <= 25 && dailyRsi <= 38)),
      eligible: eligible, score: unifiedScore,
      buyCandidates: buyCandidates,
      sellCandidates: sellCandidates
    };
  });

  items.sort(function(a, b) {
    if (a.isPureCashBucket !== b.isPureCashBucket) return a.isPureCashBucket ? 1 : -1;
    return a.eligible !== b.eligible ? (a.eligible ? -1 : 1) : b.score - a.score;
  });

  var allActionable = items.filter(function(i) {
    if (!i.eligible || i.isPureCashBucket) return false;
    var itemMood = getBucketEffectiveFearGreed(i);
    var itemBuyCut = itemMood <= 40 ? 35 : (itemMood >= 70 ? 48 : 40);
    var gap = (Number(i.targetPct) || 0) - (Number(i.pct) || 0);
    return i.extremeOversold || (Number(i.score) >= itemBuyCut && Number(i.rsi) <= 58 && gap > 0);
  });

  var usedFallbackPick = false;
  if (!allActionable.length) {
    var fallbackTop = items.find(function(i) { return i.eligible && !i.isPureCashBucket; });
    if (fallbackTop) {
      allActionable = [fallbackTop];
      usedFallbackPick = true;
    }
  }

  items.forEach(function(item) {
    item.allocKRW = 0;
    item.qtyHint = '';
    item.unallocatedBudgetKRW = 0;
    item.zeroAllocBadge = '';
    item.zeroAllocReason = '';
  });

  var cgtNow = typeof computeCapitalGainsTax === 'function' ? computeCapitalGainsTax() : null;
  var remCgtDedKRW = cgtNow ? Math.max(0, Number(cgtNow.remainingDeductionKRW) || 0) : 2500000;
  items.forEach(function(it) {
    (it.sellCandidates || []).forEach(function(sc) {
      if (sc.isCgtTaxable && sc.gainPerUnitKRW > 0) {
        sc.taxFreeMaxQty = remCgtDedKRW <= 0
          ? 0
          : Math.min(sc.qty, Number((remCgtDedKRW / sc.gainPerUnitKRW).toFixed(2)));
      }
    });
  });

  var ddNow = Number(state.nasdaqDrawdownPct) || 0;
  var isPlanBFearRegime = (fng <= 30 || ddNow <= -15);
  var isExtremeCrashRegime = (ddNow <= -20);
  var regimeModeLabel = isExtremeCrashRegime
    ? '급락장 집중형 (-20%↓ 실탄 해제)'
    : (isPlanBFearRegime ? '공포장 분할·방어형' : '평시 원칙·방어형');

  var cleanBudgetKRW = Math.floor(Math.max(0, Number(budgetKRW) || 0) / 1000) * 1000;
  var addedExternalCleanKRW = isCashBudgetMode ? Math.max(0, cleanBudgetKRW - availCashForStageKRW) : cleanBudgetKRW;

  if (cleanBudgetKRW > 0 && items.some(function(i) { return i.eligible && !i.isPureCashBucket; })) {
    var projectedTotal = Math.max(0, Number(grandTotal) || 0) + addedExternalCleanKRW;
    var maxPickCount = cleanBudgetKRW >= 1000000 ? 3 : 2;

    function isGoldDefenseBucketItem(it) {
      return /(금|GOLD|헤지|방어|안전)/i.test(String((it && it.key) || ''));
    }

    function isEquityOrNasdaqBucketItem(it) {
      return /(나스닥|성장|커버드콜|인컴|반도체|빅테크|QQQ|GPIQ|SCHD|배당|주식|바이오)/i.test(String((it && it.key) || '')) && !isGoldDefenseBucketItem(it);
    }

    function getBucketAllocWeight(item) {
      var baseS = Math.max(5, Number(item.score) || 0);
      var bioFactor = item.volType === 'BIOTECH' ? (item.bioPositive ? 0.8 : 0.6) : 1;
      var fearLevFactor = (isPlanBFearRegime && !isExtremeCrashRegime && item.fearLeverageLocked) ? 0.25 : 1;
      return baseS * baseS * bioFactor * fearLevFactor;
    }

    var goldFloorSkippedMap = {};

    function getBucketAllocCapKRW(item, allowOversoldStretch) {
      var tPct = Math.max(0, Number(item.targetPct) || 0);
      if (tPct <= 0) return 0;

      if (isPlanBFearRegime && isGoldDefenseBucketItem(item)) {
        var halfFloorPct = tPct * 0.5;
        if (item.pct >= halfFloorPct) {
          goldFloorSkippedMap[item.key] = halfFloorPct;
          return 0;
        }
        var halfFloorValAfter = projectedTotal * (halfFloorPct / 100);
        var halfGapKRW = Math.max(0, halfFloorValAfter - (Number(item.val) || 0));
        return Math.ceil(halfGapKRW / 1000) * 1000;
      }

      var capPct = (allowOversoldStretch && item.extremeOversold)
        ? Math.min(OVERWEIGHT_TRIM_PCT - 1, Math.max(tPct, tPct * 1.15))
        : tPct;
      var targetValAfter = projectedTotal * (capPct / 100);
      var gapKRW = Math.max(0, targetValAfter - (Number(item.val) || 0));
      return Math.floor(gapKRW / 1000) * 1000;
    }

    var capMap = {};
    var allocMap = {};
    items.forEach(function(it) {
      if (!it || it.isPureCashBucket || !it.eligible) return;
      capMap[it.key] = getBucketAllocCapKRW(it, false);
      allocMap[it.key] = 0;
    });

    function distributePool(pool, availKRW) {
      var rem = Math.floor(Math.max(0, availKRW) / 1000) * 1000;
      if (rem <= 0 || !pool.length) return rem;

      var active = pool.filter(function(it) { return (capMap[it.key] - allocMap[it.key]) >= 1000; });
      var guard = 0;
      while (rem >= 1000 && active.length && guard < 12) {
        guard++;
        var wSum = active.reduce(function(s, it) { return s + getBucketAllocWeight(it); }, 0);
        if (wSum <= 0) break;

        var cappedAny = false;
        var nextActive = [];
        var roundSum = 0;
        var roundAlloc = {};

        active.forEach(function(it) {
          var room = capMap[it.key] - allocMap[it.key];
          var rawShare = rem * (getBucketAllocWeight(it) / wSum);
          var rounded = Math.round(rawShare / 1000) * 1000;
          if (rounded >= room) {
            allocMap[it.key] += room;
            rem -= room;
            cappedAny = true;
          } else {
            roundAlloc[it.key] = rounded;
            roundSum += rounded;
            nextActive.push(it);
          }
        });

        if (cappedAny) {
          active = nextActive.filter(function(it) { return (capMap[it.key] - allocMap[it.key]) >= 1000; });
          continue;
        }

        var diff = rem - roundSum;
        if (diff !== 0 && nextActive.length) {
          var step = diff > 0 ? 1000 : -1000;
          var steps = Math.abs(Math.round(diff / 1000));
          for (var sIdx = 0; sIdx < steps; sIdx++) {
            var adjusted = false;
            var ordered = step > 0 ? nextActive : nextActive.slice().reverse();
            for (var k = 0; k < ordered.length; k++) {
              var cand = ordered[k];
              var curTry = (roundAlloc[cand.key] || 0) + step;
              var roomCand = capMap[cand.key] - allocMap[cand.key];
              if (curTry >= 0 && curTry <= roomCand) {
                roundAlloc[cand.key] = curTry;
                adjusted = true;
                break;
              }
            }
            if (!adjusted) break;
          }
        }

        nextActive.forEach(function(it) {
          var addV = roundAlloc[it.key] || 0;
          allocMap[it.key] += addV;
          rem -= addV;
        });
        break;
      }
      return Math.max(0, rem);
    }

    var budgetToDistribute = cleanBudgetKRW;
    if (isPlanBFearRegime) {
      var equityCandidates = items.filter(function(it) {
        return it.eligible && !it.isPureCashBucket && !it.bioAdverse && isEquityOrNasdaqBucketItem(it);
      });
      if (equityCandidates.length) {
        var minEquitySlotKRW = Math.floor((cleanBudgetKRW * 0.30) / 1000) * 1000;
        var eqTarget = equityCandidates[0];
        if (!capMap.hasOwnProperty(eqTarget.key)) {
          capMap[eqTarget.key] = Math.max(minEquitySlotKRW, getBucketAllocCapKRW(eqTarget, false));
          allocMap[eqTarget.key] = 0;
        } else {
          capMap[eqTarget.key] = Math.max(minEquitySlotKRW, capMap[eqTarget.key]);
        }
        if (allActionable.indexOf(eqTarget) === -1) allActionable.push(eqTarget);
        var guaranteed = Math.min(minEquitySlotKRW, capMap[eqTarget.key]);
        if (guaranteed >= 1000) {
          allocMap[eqTarget.key] = (allocMap[eqTarget.key] || 0) + guaranteed;
          budgetToDistribute -= guaranteed;
        }
      }
    }

    var primaryPool = allActionable.slice(0, maxPickCount);
    var overflowPool = usedFallbackPick ? [] : allActionable.slice(maxPickCount);

    var remBudget = distributePool(primaryPool, budgetToDistribute);
    if (remBudget >= 1000 && overflowPool.length) {
      remBudget = distributePool(overflowPool, remBudget);
    }

    if (remBudget >= 1000) {
      var satelliteFillPool = items.filter(function(it) {
        if (!it || !it.eligible || it.isPureCashBucket || it.bioAdverse) return false;
        if (allActionable.indexOf(it) !== -1) return false;
        var dRsi = typeof it.dailyRsi === 'number' ? it.dailyRsi : it.rsi;
        return (it.targetPct - it.pct) > 0.15 && dRsi < 60 && ((capMap[it.key] || 0) - (allocMap[it.key] || 0)) >= 1000;
      });
      if (satelliteFillPool.length) {
        remBudget = distributePool(satelliteFillPool, remBudget);
        satelliteFillPool.forEach(function(sf) {
          if ((allocMap[sf.key] || 0) >= 1000 && allActionable.indexOf(sf) === -1) {
            allActionable.push(sf);
          }
        });
      }
    }

    if (remBudget >= 1000) {
      var stretchPool = allActionable.filter(function(it) {
        return it && it.extremeOversold && !isGoldDefenseBucketItem(it);
      });
      stretchPool.forEach(function(it) {
        capMap[it.key] = Math.max(capMap[it.key] || 0, getBucketAllocCapKRW(it, true));
      });
      if (stretchPool.length) {
        remBudget = distributePool(stretchPool, remBudget);
      }
    }

    allActionable.forEach(function(item) {
      var finalAlloc = Math.max(0, Math.round((allocMap[item.key] || 0) / 1000) * 1000);
      item.allocKRW = finalAlloc;
      item.qtyHint = finalAlloc > 0 ? getBucketQtyHint(item.key, finalAlloc, fx || 1327.73) : '';
    });

    if (items.length && remBudget >= 1000) {
      items[0].unallocatedBudgetKRW = remBudget;
    }

    items.forEach(function(item) {
      if (!item || item.isPureCashBucket || !item.eligible || item.allocKRW > 0) return;
      if (goldFloorSkippedMap.hasOwnProperty(item.key)) {
        var hf = goldFloorSkippedMap[item.key];
        item.zeroAllocBadge = '방어선 충족';
        item.zeroAllocReason = '공포장 금 최소 방어선(' + hf.toFixed(1) + '%) 달성(' + item.pct.toFixed(1) + '%) · 저점 주식 버킷에 실탄 우선 배분';
      } else if (capMap.hasOwnProperty(item.key) && capMap[item.key] < 1000) {
        item.zeroAllocBadge = '목표 상한';
        item.zeroAllocReason = '이번 투자금 투입 후 목표 비중 상한에 도달해 하위 버킷으로 이월됨';
      } else if (allActionable.indexOf(item) !== -1) {
        item.zeroAllocBadge = '상위 우선배정';
        item.zeroAllocReason = '상위 우선순위 버킷에 오늘 투자금이 먼저 배정되어 잔여 한도가 없음';
      }
    });
  } else if (cleanBudgetKRW <= 0) {
    items.forEach(function(item) {
      if (item && !item.isPureCashBucket && item.eligible) {
        item.zeroAllocBadge = '투자금 0원';
      }
    });
  }

  var beforeNsdqKRW = Math.max(0, Number(grandTotal) || 0) * ((concentrationInfo ? concentrationInfo.nasdaqEffectivePct : 0) / 100);
  var beforeLevKRW = Math.max(0, Number(grandTotal) || 0) * ((concentrationInfo ? concentrationInfo.leverageSharePct : 0) / 100);
  var addedNsdqKRW = 0;
  var addedLevKRW = 0;
  var totalPlannedBuyKRW = 0;

  items.forEach(function(it) {
    var aKRW = Number(it.allocKRW) || 0;
    if (aKRW <= 0) return;
    totalPlannedBuyKRW += aKRW;
    var topPick = it.buyCandidates && it.buyCandidates[0];
    var comb = ((topPick ? (topPick.ticker + ' ' + topPick.name) : '') + ' ' + it.key).toUpperCase();
    var isLev2 = /(QLD|2X|레버리지)/.test(comb);
    var isLev3 = /(TQQQ|SOXL|3X)/.test(comb);
    if (isLev2 || isLev3) addedLevKRW += aKRW;
    if (/(QQQ|QQQM|QLD|TQQQ|GPIQ|JEPQ|441680|나스닥|NASDAQ)/.test(comb)) {
      var m = isLev3 ? 3 : (isLev2 ? 2 : 1);
      addedNsdqKRW += aKRW * m;
    }
  });

  var afterDenom = Math.max(1, (Number(grandTotal) || 0) + totalPlannedBuyKRW);
  var afterNasdaqPct = Number((((beforeNsdqKRW + addedNsdqKRW) / afterDenom) * 100).toFixed(1));
  var afterLevPct = Number((((beforeLevKRW + addedLevKRW) / afterDenom) * 100).toFixed(1));

  if (items.length) {
    items[0].planBMeta = {
      regimeModeLabel: regimeModeLabel,
      isPlanBFearRegime: isPlanBFearRegime,
      isExtremeCrashRegime: isExtremeCrashRegime,
      totalPlannedBuyKRW: totalPlannedBuyKRW,
      beforeNasdaqPct: concentrationInfo ? concentrationInfo.nasdaqEffectivePct : 0,
      afterNasdaqPct: afterNasdaqPct,
      beforeLevPct: concentrationInfo ? concentrationInfo.leverageSharePct : 0,
      afterLevPct: afterLevPct
    };
  }

  return items;
}

var isAlertDiagExpanded = false;

function renderRebalanceAlert(priorities, grandTotal) {
  refreshTopJpy100Krw();
  var box = document.getElementById('rebalAlertBox');
  if (!box) return;
  var list = Array.isArray(priorities) ? priorities : [];
  var sellList = list.filter(function(p) { return p.sellRecommend && !p.isPureCashBucket; });
  var dilutionList = list.filter(function(p) { return !p.isPureCashBucket && !p.sellRecommend && p.suppressSellForDilution; });
  var overRetOnlyList = list.filter(function(p) { return !p.isPureCashBucket && !p.sellRecommend && p.isOverReturn && p.principal > 0; });
  var dipList = list.filter(function(p) { return !p.isPureCashBucket && p.rsi <= 30 && !p.bioAdverse; });
  var fng = Number(state.fearGreed);
  if (isNaN(fng)) fng = 50;
  var drawdownPct = Number(state.nasdaqDrawdownPct) || 0;
  var fx = (typeof state !== 'undefined' && state && Number(state.fxRate)) || 1327.73;
  var cashInfo = getCashHoldingsSummaryKRW(fx);
  var cashStance = evaluateCashStance(fng, drawdownPct, cashInfo, grandTotal, list);
  box.className = 'alert-banner';

  if (grandTotal <= 0) {
    box.innerHTML = '<div class="alert-line">현재 심리: <b>' + getFearGreedLabel(fng) + '</b> · 종목 등록 후 매수 우선순위와 매도 추천이 표시됩니다.</div>';
    return;
  }

  var primaryLines = [];
  var secondaryLines = [];
  var firstItem = list[0];

  if (firstItem && firstItem.planBMeta) {
    var pm = firstItem.planBMeta;
    var modeCol = pm.isExtremeCrashRegime ? '#b91c1c' : (pm.isPlanBFearRegime ? '#1d4ed8' : '#047857');
    var expShiftTxt = pm.totalPlannedBuyKRW > 0
      ? (' · 나스닥 노출 <b>' + pm.beforeNasdaqPct.toFixed(1) + '% → ' + pm.afterNasdaqPct.toFixed(1) + '%</b> · 레버리지 <b>' + pm.beforeLevPct.toFixed(1) + '% → ' + pm.afterLevPct.toFixed(1) + '%</b>')
      : (' · 현재 나스닥 노출 <b>' + pm.beforeNasdaqPct.toFixed(1) + '%</b> · 레버리지 <b>' + pm.beforeLevPct.toFixed(1) + '%</b>');
    primaryLines.push(
      '<div class="alert-line" style="padding:7px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.9); border-left:3px solid ' + modeCol + '; word-break:keep-all;">' +
        '<b style="color:' + modeCol + ';">' + pm.regimeModeLabel + '</b>' + expShiftTxt +
      '</div>'
    );
  }

  var cashBorderColor = cashStance.mode === 'DEPLOY_CASH' ? '#047857' : (cashStance.mode === 'PARTIAL_DEPLOY' ? '#0284c7' : '#d97706');
  var cashTitleColor = cashStance.mode === 'DEPLOY_CASH' ? '#047857' : (cashStance.mode === 'PARTIAL_DEPLOY' ? '#0369a1' : '#b45309');
  primaryLines.push(
    '<div class="alert-line" style="padding:7px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.86); border-left:3px solid ' + cashBorderColor + '; word-break:keep-all;">' +
      '<b style="color:' + cashTitleColor + ';">' + cashStance.title + ':</b> ' + cashStance.text +
    '</div>'
  );

  if (sellList.length) {
    sellList.forEach(function(x) {
      var topSell = x.sellCandidates && x.sellCandidates[0];
      var amtStr = x.trimAmountKRW > 0 ? formatKRW(x.trimAmountKRW) : '일부 축소';
      var reasonStr = x.sellReasons.join(', ');
      var cgtHintTxt = (topSell && topSell.isCgtTaxable && topSell.taxFreeMaxQty !== null)
        ? (topSell.taxFreeMaxQty > 0
            ? (' · <span style="color:#047857; font-weight:700;">세금 0원 한도 최대 ' + topSell.taxFreeMaxQty + '주</span>')
            : ' · <span style="color:#b91c1c; font-weight:700;">기본공제 소진(22% 과세)</span>')
        : '';
      var targetLine = topSell
        ? '<div class="rebal-sub">• 매도 대상: <b>' + topSell.name + '</b> <span class="rebal-acct">[' + formatAccountBadgeText(topSell) + ']</span> · 예상 정리액: <span class="rebal-amt">' + amtStr + '</span>' + cgtHintTxt + '</div>'
        : '<div class="rebal-sub">• 예상 정리액: <span class="rebal-amt">' + amtStr + '</span></div>';

      primaryLines.push(
        '<div class="rebal-item" style="border-left:3px solid #b91c1c; background:rgba(255,255,255,0.88);">' +
          '<div class="rebal-top">' +
            '<span class="rebal-badge" style="color:#b91c1c;">매도 추천 · ' + x.key + '</span>' +
            '<span class="rebal-amt" style="color:#b91c1c;">' + amtStr + '</span>' +
          '</div>' +
          '<div class="rebal-reason">' + reasonStr + '</div>' +
          targetLine +
        '</div>'
      );
    });
  }

  var allStopLossItems = [];
  list.forEach(function(p) {
    if (Array.isArray(p.stopLossAlerts) && p.stopLossAlerts.length) {
      p.stopLossAlerts.forEach(function(sl) { allStopLossItems.push(sl); });
    }
  });
  if (allStopLossItems.length) {
    primaryLines.push(
      '<div class="alert-line" style="padding:7px 10px; margin-bottom:6px; border-radius:8px; background:#fef2f2; border-left:3px solid #dc2626; word-break:keep-all;">' +
        '<b style="color:#b91c1c;">개별주 손절 검토:</b> ' +
        allStopLossItems.map(function(sl) {
          return '<b>' + sl.name + '</b> ' + sl.retPct.toFixed(1) + '% (기준 -' + sl.stopLossPct + '%)';
        }).join(' · ') +
      '</div>'
    );
  }

  var tranches = computeCashTranches(cashInfo.totalCashKRW, grandTotal, fx);
  if (tranches.deployableKRW >= 100000) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.82); border-left:3px solid #0284c7; word-break:keep-all;">' +
        '<b style="color:#0369a1;">하락 구간별 실탄 배분</b> (유지현금 제외 ' + formatKRW(tranches.deployableKRW) + '): ' +
        '<b>-15% ' + formatKRW(tranches.t15PctKRW) + '(30%)</b> · <b>-20% ' + formatKRW(tranches.t20PctKRW) + '(40%)</b> · <b>-25%↓ ' + formatKRW(tranches.t25PctKRW) + '(30%)</b>' +
      '</div>'
    );
  }

  var snapStats = (typeof getBucketTotals === 'function') ? getBucketTotals(false) : null;
  var recCashInfo = (typeof computeRecommendedCashAllocation === 'function')
    ? computeRecommendedCashAllocation(snapStats, grandTotal, fx)
    : null;
  if (recCashInfo) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.82); border-left:3px solid #1d4ed8; word-break:keep-all;">' +
        '<b style="color:#1d4ed8;">추천 현금 비율 ' + recCashInfo.recPct.toFixed(1) + '%</b> (약 ' + formatKRW(recCashInfo.recAmountKRW) + ') · ' +
        '현재 ' + recCashInfo.actualPct.toFixed(1) + '% — ' + recCashInfo.guide +
      '</div>'
    );
  }

  if (firstItem && Number(firstItem.unallocatedBudgetKRW) >= 1000) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.82); border-left:3px solid #0f766e; word-break:keep-all;">' +
        '<b style="color:#0f766e;">미배분 현금 보류:</b> ' + formatKRW(firstItem.unallocatedBudgetKRW) + ' — 매수 신호 버킷의 목표 부족분을 모두 채워 잔여 투자금은 대기 실탄으로 유지합니다.' +
      '</div>'
    );
  }
  if (firstItem && firstItem.switchInfo && (firstItem.switchInfo.activeSwitch || firstItem.switchInfo.deferredSwitch)) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.82); border-left:3px solid #dc2626; word-break:keep-all;">' +
        '<b style="color:#b91c1c;">스위칭 점검:</b> ' + firstItem.switchInfo.message +
      '</div>'
    );
  }
  if (firstItem && firstItem.concentrationInfo && firstItem.concentrationInfo.hasConcentrationWarning) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.82); border-left:3px solid #dc2626; word-break:keep-all;">' +
        '<b style="color:#b91c1c;">중복·레버리지 점검:</b> ' + firstItem.concentrationInfo.summary +
      '</div>'
    );
  }
  if (dilutionList.length) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.82); border-left:3px solid #dc2626; word-break:keep-all;">' +
        '<b style="color:#b91c1c;">매도 보류 · 적립 희석:</b> ' +
        dilutionList.map(function(d) { return d.key + ' (' + d.pct.toFixed(1) + '%)'; }).join(', ') +
        ' — 손실·공포 또는 초기 구간이므로 신규 적립금 투입으로 비중 희석을 우선합니다.' +
      '</div>'
    );
  }
  if (overRetOnlyList.length) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:6px; border-radius:8px; background:rgba(255,255,255,0.8); border-left:3px solid #d97706; word-break:keep-all;">' +
        '<b style="color:#b45309;">원금 수익률 기준 도달:</b> ' + overRetOnlyList.map(function(x) { return x.key + ' (+' + x.retPct.toFixed(1) + '%)'; }).join(', ') +
      '</div>'
    );
  }
  if (dipList.length || fng <= 30) {
    secondaryLines.push(
      '<div class="alert-line" style="padding:6px 10px; margin-bottom:4px; border-radius:8px; background:rgba(255,255,255,0.78); border-left:3px solid #047857; word-break:keep-all;">' +
        '<b style="color:#047857;">역발상 매수 신호:</b> ' + (dipList.length ? dipList.map(function(x) { return x.key + ' (RSI ' + x.rsi + ')'; }).join(', ') : '시장 심리 ' + fng + '점') +
      '</div>'
    );
  }

  var toggleHtml = '';
  if (secondaryLines.length) {
    toggleHtml =
      '<div id="alertDiagExtraBox" style="display:' + (isAlertDiagExpanded ? 'block' : 'none') + '; margin-top:4px;">' +
        secondaryLines.join('') +
      '</div>' +
      '<button type="button" class="alert-diag-toggle" data-togglealertdiag="1">' +
        (isAlertDiagExpanded ? '진단 상세 접기 ▲' : ('실탄·현금비율·스위칭 진단 상세 (' + secondaryLines.length + '건) ▼')) +
      '</button>';
  }

  box.classList.add(sellList.length ? 'is-warn' : 'is-dip');
  box.innerHTML = primaryLines.join('') + toggleHtml;
}

if (typeof document !== 'undefined') {
  var bootJpy100 = function() {
    refreshTopJpy100Krw();
    syncJpy100Rate();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootJpy100);
  } else {
    bootJpy100();
  }
}
