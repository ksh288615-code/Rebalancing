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
  HIGH_VOL:   { label: '초고변동', rsiLow: 35, rsiHigh: 75, wRsi: 1.3, wWeight: 1.0 },
  MID_VOL:    { label: '중변동',   rsiLow: 38, rsiHigh: 70, wRsi: 1.0, wWeight: 1.1 },
  LOW_VOL:    { label: '저변동',   rsiLow: 42, rsiHigh: 68, wRsi: 0.8, wWeight: 1.3 },
  SAFE_HAVEN: { label: '안전자산', rsiLow: 45, rsiHigh: 72, wRsi: 0.6, wWeight: 1.4 },
  BIOTECH:    { label: '바이오',   rsiLow: 28, rsiHigh: 68, wRsi: 0.55, wWeight: 0.9 }
};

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

  var cashSummary = (typeof getCashHoldingsSummaryKRW === 'function') ? getCashHoldingsSummaryKRW(fx) : null;
  var txCount = cashSummary ? cashSummary.txCount : 0;
  var spentKRW = cashSummary ? cashSummary.spentKRW : 0;
  var trackerTxt = (txCount > 0 || spentKRW > 0)
    ? (' · 누적 차감 ' + formatKRW(spentKRW) + ' (' + txCount + '회)')
    : '';

  if (grandTotal > 0 && cashPct <= recPct + 2.0 && (dd <= -10 || fng <= 40)) {
    return {
      code: 'CONVERGED',
      badge: '실탄 수렴 · 목표 부합',
      shortTag: '목표 수렴',
      deployKRW: 0,
      ratioPct: 0,
      reason: '보유 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%)가 추천 현금 비율(' + recPct.toFixed(1) + '%) 수준에 도달해 추가 실탄 투입은 마감되었습니다.' + trackerTxt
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
      reason: '극단 공포 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 잔여 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 중 약 ' + formatKRW(deploy50) + '(50%) 집중 분할 투입 구간' + trackerTxt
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
      reason: '공포 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 잔여 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 중 약 ' + formatKRW(deploy40) + '(40%) 추가 분할 투입 구간' + trackerTxt
    };
  }

  if (dd <= -10 || fng <= 40) {
    var raw25 = Math.round((cashKRW * 0.25) / 10000) * 10000;
    var deploy25 = excessCashKRW > 0 ? Math.min(raw25, excessCashKR) : raw25;
    return {
      code: 'INITIAL_DEPLOY',
      badge: '조정 분할 투입',
      shortTag: deploy25 > 0 ? (Math.round(deploy25 / 10000).toLocaleString('ko-KR') + '만 분할투입') : '분할 투입',
      deployKRW: deploy25,
      ratioPct: 25,
      reason: '심리 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 잔여 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 중 약 ' + formatKRW(deploy25) + '(25%) 분할 투입 후 추가 하락 대비 실탄 유지' + trackerTxt
    };
  }

  if (fng >= 65) {
    return {
      code: 'SECURE_CASH',
      badge: '현금 확보 권장',
      shortTag: '현금 확보',
      deployKRW: 0,
      ratioPct: 0,
      reason: '탐욕 ' + fng + '점 · 과열 구간 → 추격 매수 자제 및 과열 버킷 부분 익절로 현금 확보 권장' + trackerTxt
    };
  }

  return {
    code: 'HOLD_CASH',
    badge: '대기 실탄 유지',
    shortTag: '실탄 유지',
    deployKRW: 0,
    ratioPct: 0,
    reason: '중립 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 보유 현금 ' + formatKRW(cashKRW) + '(' + cashPct.toFixed(1) + '%) 대기 실탄 유지' + trackerTxt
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

  var suggestedSwitchKRW = Math.max(0, Math.round((goldVal - halfTargetKRW) * (isNasdaqStrongDip ? 0.5 : 0.3)));

  var activeSwitch = isNasdaqDeepDip && goldReachedHalf;
  var deferredSwitch = isNasdaqDeepDip && !goldReachedHalf;

  var message = '';
  if (activeSwitch) {
    var amtTxt = suggestedSwitchKRW > 0 ? (' · 예상 전환 규모 약 ' + formatKRW(suggestedSwitchKRW) + ' (절반선 초과분 일부)') : '';
    message = '금 비중 ' + goldPct.toFixed(1) + '%(목표 절반 ' + halfTargetPct.toFixed(1) + '% 이상) 확보 + 나스닥 낙폭 ' + drawdownPct.toFixed(1) + '% → ' +
      (isNasdaqStrongDip ? '금→나스닥 성장 단계적 스위칭 실행 구간' : '금→나스닥 성장 분할 스위칭 검토 구간') + amtTxt;
  } else if (deferredSwitch) {
    message = '나스닥 낙폭 ' + drawdownPct.toFixed(1) + '%이나 금 비중 ' + goldPct.toFixed(1) + '%로 목표의 50%(' + halfTargetPct.toFixed(1) + '%, 약 ' + formatKRW(halfTargetKRW) + ') 미만 → 스위칭 보류 및 적립 집중';
  }

  return {
    goldKey: goldKey,
    goldPct: Number(goldPct.toFixed(1)),
    goldTargetPct: goldTargetPct,
    halfTargetPct: halfTargetPct,
    halfTargetKRW: halfTargetKRW,
    suggestedSwitchKRW: suggestedSwitchKRW,
    goldReachedHalf: goldReachedHalf,
    drawdownPct: drawdownPct,
    isNasdaqDeepDip: isNasdaqDeepDip,
    activeSwitch: activeSwitch,
    deferredSwitch: deferredSwitch,
    message: message
  };
}

function getCashHoldingsSummaryKRW(fx) {
  var rate = Number(fx) || (typeof state !== 'undefined' && state && Number(state.fxRate)) || 1327.73;
  var krwCash = 0;
  var usdCash = 0;
  var byBucket = {};
  var txCount = 0;
  var spentKRW = 0;
  var addedKRW = 0;

  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    if (typeof isCashSymbol === 'function' && isCashSymbol(sym)) {
      var q = Math.max(0, Number(h.qty) || 0);
      var isUsdH = (sym === 'CASH_USD' || h.currency === 'USD');
      var mult = isUsdH ? rate : 1;
      var valKRW = q * mult;
      if (isUsdH) usdCash += q;
      else krwCash += q;
      var bKey = h.bucket || '미지정';
      byBucket[bKey] = (byBucket[bKey] || 0) + Math.round(valKRW);
      txCount += Math.max(0, Math.round(Number(h.cashTxCount) || 0));
      spentKRW += Math.max(0, Number(h.cashSpentTotal) || 0) * mult;
      addedKRW += Math.max(0, Number(h.cashAddedTotal) || 0) * mult;
    }
  });
  var totalCashKRW = Math.round(krwCash + usdCash * rate);
  return {
    krwCash: Math.round(krwCash),
    usdCash: Number(usdCash.toFixed(2)),
    totalCashKRW: totalCashKRW,
    byBucket: byBucket,
    txCount: txCount,
    spentKRW: Math.round(spentKRW),
    addedKRW: Math.round(addedKRW)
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
    return p && !p.isPureCashBucket && !p.hasCashInBucket && (p.sellRecommend || p.isOver30 || p.isOverReturn);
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
  if (/(QLD|TQQQ|SOXL|NVDA|TSLA|M7|반도체|레버리지)/.test(upper)) return 'HIGH_VOL';
  if (/(SCHD|배당다우|VIG|JEPI)/.test(upper)) return 'LOW_VOL';
  if (/(금|GOLD|KRX|SGOV|BIL|채권)/.test(upper)) return 'SAFE_HAVEN';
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
  terms = terms.filter(function(t) { return t && t.length >= 2 && !/^\d{6}$/.test(t); });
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
      terms = terms.filter(function(t) { return t && t.length >= 2 && !/^\d{6}$/.test(t); });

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
  terms = terms.filter(function(t) { return t && t.
