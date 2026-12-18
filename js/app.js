var activeTradeLogSide = 'ALL';
var activeTradeLogSearch = '';
var activeBioCategory = 'ALL';
var isBioNewsExpanded = false;
var expandedPriorityKeys = {};
var expandedHoldingEditIds = {};
var activeHoldingSort = 'DEFAULT';
var activeHoldingBucketFilter = 'ALL';
var activeDonutBucketKey = null;

var HOLDING_SORT_LABELS = {
  DEFAULT: '등록순',
  RET_DESC: '수익률 높은순',
  RET_ASC: '수익률 낮은순',
  VAL_DESC: '평가액 큰순',
  DIV_DESC: '배당률 높은순'
};

function getCustomAccountNameOnly(h) {
  if (!h) return '';
  var cat = getHoldingAccountCategory(h);
  var raw = String(h.account || '').trim();
  if (!raw || raw === cat) return '';
  var parts = raw.split(/[·/|+]+/).map(function(s) { return s.trim(); }).filter(Boolean);
  var filtered = parts.filter(function(p) {
    if (!p) return false;
    if (p === '중개형 ISA' || p === '연금저축' || p === '일반계좌' || p === '기타') return false;
    if (resolveAccountCategory(p) === cat && parts.length > 1) return false;
    return true;
  });
  return filtered.join(' · ');
}

function isCashHoldingItem(h) {
  if (!h) return false;
  var sym = String(h.symbol || h.id || '').toUpperCase().trim();
  return typeof isCashSymbol === 'function' && isCashSymbol(sym);
}

function getHoldingSortMetrics(h, fx) {
  var sym = String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
  var isCashItem = isCashHoldingItem(h);
  var effPrice = isCashItem ? getCashUnitPrice(sym) : (Number(h.price) || 0);
  var mult = h.currency === 'USD' ? fx : 1;
  var valKRW = (Number(h.qty) || 0) * effPrice * mult;
  var pKRW = typeof getHoldingPrincipalKRW === 'function' ? getHoldingPrincipalKRW(h, fx) : valKRW;
  var itemPnlKRW = valKRW - pKRW;
  var itemRetPct = pKRW > 0 ? (itemPnlKRW / pKRW) * 100 : 0;
  var divYield = isCashItem ? 0 : (Number(h.divYield) || 0);
  return {
    isCash: isCashItem,
    valKRW: valKRW,
    retPct: itemRetPct,
    divYield: divYield
  };
}

function sortHoldingsList(list, sortMode, fx) {
  var arr = Array.isArray(list) ? list.slice() : [];
  if (!sortMode || sortMode === 'DEFAULT') return arr;

  return arr.sort(function(a, b) {
    var ma = getHoldingSortMetrics(a, fx);
    var mb = getHoldingSortMetrics(b, fx);

    if (sortMode === 'RET_DESC') return mb.retPct - ma.retPct;
    if (sortMode === 'RET_ASC') return ma.retPct - mb.retPct;
    if (sortMode === 'VAL_DESC') return mb.valKRW - ma.valKRW;
    if (sortMode === 'DIV_DESC') return mb.divYield - ma.divYield;
    return 0;
  });
}

function renderBucketFilterStrip(nonCashHoldings) {
  var stripEl = document.getElementById('bucketFilterStrip');
  if (!stripEl) return;

  var bucketKeys = [];
  (state.buckets || []).forEach(function(b) {
    if (b && b.key && bucketKeys.indexOf(b.key) === -1) bucketKeys.push(b.key);
  });
  (nonCashHoldings || []).forEach(function(h) {
    if (h && h.bucket && bucketKeys.indexOf(h.bucket) === -1) bucketKeys.push(h.bucket);
  });

  if (activeHoldingBucketFilter !== 'ALL' && bucketKeys.indexOf(activeHoldingBucketFilter) === -1) {
    activeHoldingBucketFilter = 'ALL';
  }

  var chips = ['<button type="button" class="filter-chip' + (activeHoldingBucketFilter === 'ALL' ? ' active' : '') + '" data-hbucket="ALL">전체 버킷</button>'];
  bucketKeys.forEach(function(k) {
    var isAct = activeHoldingBucketFilter === k;
    var safeKey = encodeURIComponent(k);
    chips.push('<button type="button" class="filter-chip' + (isAct ? ' active' : '') + '" data-hbucket="' + safeKey + '">' + k + '</button>');
  });
  stripEl.innerHTML = chips.join('');
}

function renderCashHoldingsSection(fx, grandTotal) {
  var listEl = document.getElementById('cashHoldingsList');
  var sumEl = document.getElementById('cashSectionSummary');
  if (!listEl) return;

  var cashItems = (state.holdings || []).filter(function(h) {
    return h && isCashHoldingItem(h);
  });

  var totalCashKRW = cashItems.reduce(function(acc, h) {
    var q = Number(h.qty) || 0;
    return acc + (h.currency === 'USD' ? q * fx : q);
  }, 0);

  if (sumEl) {
    var pctTxt = grandTotal > 0 ? (' (' + ((totalCashKRW / grandTotal) * 100).toFixed(1) + '%)') : '';
    sumEl.textContent = formatKRW(totalCashKRW) + pctTxt;
  }

  if (!cashItems.length) {
    listEl.innerHTML = '<div class="empty-state">등록된 현금/예수금이 없습니다. 위 "새 종목 / 현금 추가"에서 원화 또는 달러 현금을 추가해 보세요.</div>';
    return;
  }

  listEl.innerHTML = cashItems.map(function(h) {
    var isUsd = h.currency === 'USD';
    var q = Number(h.qty) || 0;
    var valKRW = isUsd ? q * fx : q;
    var acctBadgeText = getCleanAccountBadgeText(h);
    var amtDisplay = isUsd
      ? ('$' + q.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
      : formatKRW(q);
    var usdCashFxHtml = '';
    if (isUsd && q > 0) {
      var cashPrinKRW = getHoldingPrincipalKRW(h, fx);
      if (cashPrinKRW > 0) {
        var avgCashFx = cashPrinKRW / q;
        var cashFxPnlKRW = Math.round(valKRW - cashPrinKRW);
        var cashFxRetPct = avgCashFx > 0 ? ((fx - avgCashFx) / avgCashFx) * 100 : 0;
        var cfSign = cashFxPnlKRW > 0 ? '+' : '';
        var cfCol = cashFxPnlKRW > 50 ? '#b91c1c' : (cashFxPnlKRW < -50 ? '#1d4ed8' : '#64748b');
        usdCashFxHtml =
          '<div style="font-size:0.67rem; color:#64748b; margin-top:2px;">' +
            '환차손익 <b style="color:' + cfCol + ';">' + cfSign + formatKRW(cashFxPnlKRW) + ' (' + cfSign + cashFxRetPct.toFixed(1) + '%)</b> ' +
            '<span>(평환 ' + Math.round(avgCashFx).toLocaleString('ko-KR') + '원)</span>' +
          '</div>';
      }
    }

    var subDisplay = isUsd
      ? (h.bucket + ' · 원화 환산 약 ' + formatKRW(valKRW) + ' · 비중 ' + (grandTotal > 0 ? ((valKRW / grandTotal) * 100).toFixed(1) : '0.0') + '%')
      : (h.bucket + ' · 비중 ' + (grandTotal > 0 ? ((valKRW / grandTotal) * 100).toFixed(1) : '0.0') + '%');

    var cashChangeHtml = '';
    if (q > 0 && h.lastCashChangeText) {
      var isPos = String(h.lastCashChangeText).indexOf('+') === 0;
      var pillBg = isPos ? '#fef2f2' : '#eff6ff';
      var pillColor = isPos ? '#b91c1c' : '#1d4ed8';
      var pillBorder = isPos ? '#fecaca' : '#bfdbfe';
      var reasonTxt = h.lastCashChangeReason ? (' · ' + h.lastCashChangeReason + (h.lastCashUpdatedAt ? ' (' + h.lastCashUpdatedAt + ')' : '')) : '';
      cashChangeHtml =
        '<div style="margin-top:4px; font-size:0.68rem; color:' + pillColor + '; font-weight:700;">' +
          '<span style="display:inline-block; padding:1px 6px; border-radius:4px; background:' + pillBg + '; border:1px solid ' + pillBorder + ';">' + h.lastCashChangeText + '</span>' +
          reasonTxt +
        '</div>';
    }

    var isEditOpen = !!expandedHoldingEditIds[h.id];
    var bucketOpts = state.buckets.map(function(b) {
      return '<option value="' + b.key + '"' + (h.bucket === b.key ? ' selected' : '') + '>' + b.key + '</option>';
    }).join('');
    var acctCat = getHoldingAccountCategory(h);
    var acctOptionsList = ['중개형 ISA', '연금저축', '일반계좌', '기타'];
    if (acctCat && acctOptionsList.indexOf(acctCat) === -1) acctOptionsList.unshift(acctCat);
    var acctOpts = acctOptionsList.map(function(opt) {
      return '<option value="' + opt + '"' + (acctCat === opt ? ' selected' : '') + '>' + opt + '</option>';
    }).join('');

    return (
      '<div class="holding-card" style="border-left:3px solid #0f766e;">' +
        '<div class="h-top">' +
          '<div>' +
            '<div class="h-title">' + h.name + '<span class="acct-tag">' + acctBadgeText + '</span><span class="src-tag">현금</span></div>' +
            '<div class="h-sub">' + subDisplay + '</div>' +
            usdCashFxHtml +
            cashChangeHtml +
          '</div>' +
          '<div class="h-amount">' +
            '<div>' + amtDisplay + '</div>' +
            (isUsd ? ('<div class="h-pnl pnl-flat">' + formatKRW(valKRW) + '</div>') : '') +
          '</div>' +
        '</div>' +
        '<div class="h-footer-mini">' +
          '<span>' + (isUsd ? '환율 ' + Number(fx).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '원 기준' : '원화 예수금 기준') + '</span>' +
          '<div style="display:flex; gap:4px; align-items:center;">' +
            '<button type="button" class="btn-edit-sm" data-toggleholdedit="' + h.id + '">' + (isEditOpen ? '닫기' : '편집') + '</button>' +
            '<button type="button" class="btn-del-sm" data-removeid="' + h.id + '">삭제</button>' +
          '</div>' +
        '</div>' +
        '<div class="h-bottom ' + (isEditOpen ? 'is-open' : 'is-collapsed') + '" id="holdEdit_' + h.id + '">' +
          '<div class="h-controls">' +
            '<select class="hold-input inline-inp" data-id="' + h.id + '" data-field="bucket">' + bucketOpts + '</select>' +
            '<select class="hold-input inline-inp" data-id="' + h.id + '" data-field="account">' + acctOpts + '</select>' +
            '<span>' + (isUsd ? '$' : '원') + ' <input type="number" class="hold-input inline-inp" data-id="' + h.id + '" data-field="qty" value="' + q + '" step="any" style="width:96px;" /></span>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }).join('');
}

function refreshTradePreview() {
  if (activeTradeSide === 'SELL') {
    if (typeof updateSellPreview === 'function') updateSellPreview();
  } else {
    if (typeof updateBuyPreview === 'function') updateBuyPreview();
  }
}

function getCleanAccountBadgeText(h) {
  if (!h) return '일반계좌';
  if (typeof formatAccountBadgeText === 'function') {
    return formatAccountBadgeText(h);
  }
  var acctCat = typeof getHoldingAccountCategory === 'function'
    ? getHoldingAccountCategory(h)
    : String(h.account || '일반계좌').trim();
  var rawAcct = String(h.account || '').trim();
  if (!rawAcct || rawAcct === acctCat) return acctCat;

  var parts = rawAcct
    .split(/[·/|+]+/)
    .map(function(s) { return s.trim(); })
    .filter(Boolean);

  var result = [];
  parts.forEach(function(p) {
    var norm = typeof resolveAccountCategory === 'function' ? resolveAccountCategory(p) : p;
    if (norm === acctCat && p !== acctCat && parts.indexOf(acctCat) !== -1) return;
    if (result.indexOf(p) === -1) result.push(p);
  });

  if (result.indexOf(acctCat) === -1) result.push(acctCat);
  return result.join(' · ');
}

function getCashBucketGuidance(p) {
  var rawFngSrc = (p && p.isKrEquityBucket && typeof state.krFearGreed === 'number' && !isNaN(state.krFearGreed)) ? state.krFearGreed : state.fearGreed;
  var fng = Math.min(100, Math.max(0, Math.round(Number(rawFngSrc) || 50)));
  var dd = Number(state.nasdaqDrawdownPct) || 0;
  var cashAmt = Number((p && (p.bucketCashKRW || p.val)) || 0);

  if (typeof getCashDeploymentStageInfo === 'function') {
    var grandTotal = Number((latestPortfolioSnapshot && latestPortfolioSnapshot.grandTotal) || 0);
    var fx = Number(state.fxRate) || 1327.73;
    var stage = getCashDeploymentStageInfo(cashAmt, grandTotal, fx);
    return {
      level: stage.code === 'CRASH_DEPLOY' ? 'STRONG_BUY' : (stage.code === 'CONVERGED' || stage.code === 'HOLD_CASH' ? 'WAIT' : 'BUY'),
      badge: stage.badge,
      shortTag: stage.shortTag,
      reason: stage.reason
    };
  }

  if (dd <= -15 || fng <= 30) {
    var deploy40 = Math.round((cashAmt * 0.4) / 10000) * 10000;
    return {
      level: 'STRONG_BUY',
      badge: '하락 분할 투입',
      shortTag: deploy40 > 0 ? (Math.round(deploy40 / 10000).toLocaleString('ko-KR') + '만 분할투입') : '분할 투입',
      reason: '공포 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 보유 현금 ' + formatKRW(cashAmt) + ' 중 약 ' + formatKRW(deploy40) + '(40%) 분할 투입 준비'
    };
  }
  if (dd <= -10 || fng <= 40) {
    var deploy25 = Math.round((cashAmt * 0.25) / 10000) * 10000;
    return {
      level: 'BUY',
      badge: '조정 분할 투입',
      shortTag: deploy25 > 0 ? (Math.round(deploy25 / 10000).toLocaleString('ko-KR') + '만 분할투입') : '분할 투입',
      reason: '심리 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 보유 현금 ' + formatKRW(cashAmt) + ' 중 약 ' + formatKRW(deploy25) + '(25%) 투입 준비'
    };
  }
  if (fng >= 65) {
    return {
      level: 'BUY',
      badge: '현금 확보 권장',
      shortTag: '현금 확보',
      reason: '탐욕 ' + fng + '점 · 과열 구간 → 추격 매수 자제 및 과열 버킷 부분 익절로 현금 확보 권장'
    };
  }
  return {
    level: 'WAIT',
    badge: '대기 실탄 유지',
    shortTag: '실탄 유지',
    reason: '중립 ' + fng + '점 · 낙폭 ' + dd.toFixed(1) + '% → 보유 현금 ' + formatKRW(cashAmt) + ' 대기 실탄으로 유지'
  };
}

function evaluateBuyActionSignal(p) {
  if (!p) {
    return { level: 'WAIT', badge: '대기', reason: '' };
  }

  var isPureCash = !!p.isPureCashBucket || !!p.isCashBucket || /현금|예수금|대기|cash/i.test(String(p.key || ''));
  if (isPureCash) {
    return p.cashMeta || getCashBucketGuidance(p);
  }

  var hasMixedCash = !!p.hasCashInBucket;
  var fng = typeof getBucketEffectiveFearGreed === 'function'
    ? getBucketEffectiveFearGreed(p)
    : Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
  var isFearMarket = fng <= 40;
  var isGreedMarket = fng >= 70;
  var budgetInp = document.getElementById('todayBudget');
  var budgetMan = budgetInp ? parseFloat(budgetInp.value) : Number(state.todayBudgetMan || 0);
  var budgetKRW = (!isNaN(budgetMan) && budgetMan > 0) ? budgetMan * 10000 : 0;
  var grandTotal = Number((latestPortfolioSnapshot && latestPortfolioSnapshot.grandTotal) || 0);
  var effectiveTotalForStage = Math.max(0, grandTotal) + budgetKRW;
  var isEarlyStage = effectiveTotalForStage > 0 && effectiveTotalForStage < 10000000;
  var bucketRetPct = Number(p.retPct) || 0;

  if (!isPureCash && (p.sellRecommend || p.suppressSellForDilution)) {
    var shouldSuppress = !!p.suppressSellForDilution || ((isEarlyStage || bucketRetPct < 0 || isFearMarket) && p.sellRecommend);
    if (shouldSuppress) {
      return {
        level: 'HOLD',
        badge: '매도 보류·적립 희석',
        reason: '손실/공포·초기 구간 손절 지양 → 신규 적립금으로 비중 희석'
      };
    }
    if (p.sellRecommend) {
      return {
        level: 'SELL',
        badge: '매도·현금확보',
        reason: '목표 대비 130%/30% 초과 또는 수익률 도달 → 부분 익절로 현금 확보'
      };
    }
  }

  if (p.bioAdverse) {
    return { level: 'HOLD', badge: '이슈·보류', reason: '바이오 임상·허가·자금 변수 감지' };
  }
  if (!p.eligible) {
    if (hasMixedCash) {
      return getCashBucketGuidance(p);
    }
    return { level: 'HOLD', badge: '매수 보류', reason: '목표 비중 초과' };
  }

  var score = Number(p.score) || 0;
  var rsi = Number(p.rsi) || 50;
  var gapPct = (Number(p.targetPct) || 0) - (Number(p.pct) || 0);

  var strongScoreCut = isFearMarket ? 58 : (isGreedMarket ? 72 : 65);
  var normalScoreCut = isFearMarket ? 35 : (isGreedMarket ? 48 : 40);

  if (p.extremeOversold || score >= strongScoreCut || (rsi <= 35 && gapPct > 0.5)) {
    var sParts = [];
    if (rsi <= 35) sParts.push('RSI ' + rsi.toFixed(1));
    if (gapPct > 0.5) sParts.push('목표 -' + gapPct.toFixed(1) + '%p');
    if (isFearMarket) sParts.push('공포 ' + fng);
    return {
      level: 'STRONG_BUY',
      badge: '적극 매수',
      reason: sParts.length ? sParts.join(' · ') + ' (집중 배분)' : '강세 신호 (집중 배분)'
    };
  }

  if (score >= normalScoreCut && rsi <= 58 && gapPct > 0) {
    return {
      level: 'BUY',
      badge: '분할 매수',
      reason: 'RSI ' + rsi.toFixed(1) + ' · 목표 -' + gapPct.toFixed(1) + '%p'
    };
  }

  var wParts = [];
  if (rsi >= 60) wParts.push('RSI ' + rsi.toFixed(1) + ' 과열');
  if (score < normalScoreCut) wParts.push('기준 ' + normalScoreCut + '점 미만');
  if (gapPct <= 0) wParts.push('목표 충족');

  return {
    level: 'WAIT',
    badge: '관망',
    reason: wParts.length ? wParts.join(' · ') : '보통 구간'
  };
}

function getUserBioMatchKeywords() {
  var keywords = [];
  var bioBuckets = {};

  (state.buckets || []).forEach(function(b) {
    if (!b || !b.key) return;
    var k = String(b.key).trim();
    if (/바이오|제약|헬스케어|의료|bio|biotech|pharma|health/i.test(k)) {
      bioBuckets[k] = true;
    }
  });

  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var inBioBucket = !!(h.bucket && bioBuckets[h.bucket]);
    var nameStr = String(h.name || '').trim();
    var symStr = String(h.symbol || h.id || '').trim();
    var looksBio = inBioBucket || (typeof isBiotechAssetItem === 'function'
      ? isBiotechAssetItem({ name: nameStr, ticker: symStr })
      : /바이오|제약|헬스케어|셀트리온|삼성바이오|알테오젠|유한양행|한미약품|삼천당|리가켐|에이비엘|bio|biotech|pharma|therapeutics|biosciences|moderna|pfizer|lilly|novo/i.test(nameStr + ' ' + symStr));

    if (looksBio) {
      if (nameStr.length >= 2) {
        keywords.push(nameStr);
        var cleanKor = nameStr.replace(/\s*\(.*?\)\s*/g, '').trim();
        if (cleanKor.length >= 2) keywords.push(cleanKor);
      }
      if (symStr.length >= 2 && !(typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(symStr) : /^\d[0-9A-Z]{5}$/.test(symStr))) {
        keywords.push(symStr);
      }
    }
  });

  var stopWords = { '바이오': true, '제약': true, '헬스케어': true, '의료': true, 'bio': true, 'biotech': true, 'pharma': true };
  var seen = {};
  return keywords.filter(function(w) {
    var key = w.toLowerCase();
    if (stopWords[key] || seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function getUserBioSearchQueryParam() {
  var kws = getUserBioMatchKeywords().slice(0, 6);
  return kws.length ? '&bioNames=' + encodeURIComponent(kws.join(',')) : '';
}

function findMatchedBioKeywords(item, keywords) {
  if (!item || !Array.isArray(keywords) || !keywords.length) return [];
  var hay = ((item.title || '') + ' ' + (item.reason || '') + ' ' + (item.positivePoint || '') + ' ' + (item.warningPoint || '')).toLowerCase();
  return keywords.filter(function(kw) {
    return hay.indexOf(String(kw).toLowerCase()) !== -1;
  });
}

function renderBiotechNews() {
  var listEl = document.getElementById('biotechNewsList');
  if (!listEl) return;
  var items = Array.isArray(state.biotechNews) ? state.biotechNews : [];
  var bioKeywords = getUserBioMatchKeywords();

  var enriched = items.map(function(it) {
    var matched = findMatchedBioKeywords(it, bioKeywords);
    return Object.assign({}, it, { matchedKeywords: matched });
  });

  if (activeBioCategory === 'ALL' && bioKeywords.length) {
    enriched.sort(function(a, b) {
      var aHit = a.matchedKeywords.length > 0 ? 1 : 0;
      var bHit = b.matchedKeywords.length > 0 ? 1 : 0;
      return bHit - aHit;
    });
  }

  var filtered = enriched.filter(function(it) {
    if (!it) return false;
    if (activeBioCategory === 'MINE') return it.matchedKeywords.length > 0;
    return activeBioCategory === 'ALL' || it.category === activeBioCategory;
  });

  if (!filtered.length) {
    var emptyMsg = activeBioCategory === 'MINE'
      ? (bioKeywords.length
          ? '내 바이오 종목(' + bioKeywords.slice(0, 4).join(', ') + ') 관련 최신 이슈가 없습니다.'
          : '등록된 바이오 종목이 없습니다.')
      : '표시할 바이오 이슈가 없습니다.';
    listEl.innerHTML = '<div class="empty-state">' + emptyMsg + '</div>';
    return;
  }

  var esc = typeof escapeHtml === 'function' ? escapeHtml : function(s) { return String(s || ''); };
  var visibleItems = isBioNewsExpanded ? filtered : filtered.slice(0, 3);
  var cardsHtml = visibleItems.map(function(it) {
    var safeTitle = esc(it.title);
    var safeLink = /^https?:\/\//i.test(String(it.link || '').trim()) ? esc(String(it.link).trim()) : '';
    var titleHtml = safeLink
      ? '<a href="' + safeLink + '" target="_blank" rel="noopener noreferrer">' + safeTitle + '</a>'
      : safeTitle;
    var hasMatch = it.matchedKeywords && it.matchedKeywords.length > 0;
    var matchBadge = hasMatch ? '<span class="bio-match-pill">내 바이오</span>' : '';
    var matchSub = hasMatch
      ? '<div class="bio-match-sub">종목: ' + esc(it.matchedKeywords.join(', ')) + '</div>'
      : '';

    var sigText = esc(it.signal || '중립');
    var sigStyle = it.tone === 'positive'
      ? 'background:#ecfdf5; color:#047857; border:1px solid #a7f3d0;'
      : it.tone === 'caution'
      ? 'background:#fef2f2; color:#b91c1c; border:1px solid #fecaca;'
      : it.tone === 'mixed'
      ? 'background:#fffbeb; color:#b45309; border:1px solid #fde68a;'
      : 'background:#f1f5f9; color:#475569; border:1px solid #e2e8f0;';
    var signalBadge = '<span style="font-size:0.65rem; font-weight:800; padding:1px 6px; border-radius:4px; ' + sigStyle + '">' + sigText + '</span>';

    var detailLines = [];
    if (it.positivePoint) {
      detailLines.push('<div style="font-size:0.69rem; color:#047857; margin-top:3px;"><b>호재:</b> ' + esc(it.positivePoint) + '</div>');
    }
    if (it.warningPoint) {
      detailLines.push('<div style="font-size:0.69rem; color:#b91c1c; margin-top:2px;"><b>주의:</b> ' + esc(it.warningPoint) + '</div>');
    }
    if (!detailLines.length && it.reason) {
      detailLines.push('<div class="bio-item-reason line-clamp-1">' + esc(it.reason) + '</div>');
    }

    return (
      '<div class="bio-item-card">' +
        '<div class="bio-item-head">' +
          '<div class="bio-badges">' +
            signalBadge +
            '<span class="bio-cat-pill">' + (it.category || '일반') + '</span>' +
            '<span class="bio-reg-pill">' + (it.region || '국내외') + '</span>' +
            matchBadge +
          '</div>' +
          (it.publishedAt ? '<span style="font-size:0.66rem; color:#64748b;">' + it.publishedAt.slice(0, 16) + '</span>' : '') +
        '</div>' +
        matchSub +
        '<div class="bio-item-title line-clamp-2">' + titleHtml + '</div>' +
        detailLines.join('') +
      '</div>'
    );
  }).join('');

  var toggleBtnHtml = '';
  if (filtered.length > 3) {
    var remainCount = filtered.length - 3;
    var btnLabel = isBioNewsExpanded ? '접기' : '더보기 (+' + remainCount + '건)';
    toggleBtnHtml = '<button type="button" id="btnToggleBioNews" class="btn-ghost" style="width:100%; padding:8px; margin-top:2px;">' + btnLabel + '</button>';
  }

  listEl.innerHTML = cardsHtml + toggleBtnHtml;
}

function getFearGreedColor(score) {
  var s = Math.min(100, Math.max(0, Math.round(Number(score) || 50)));
  if (s <= 45) return '#dc2626';
  if (s >= 65) return '#047857';
  return '#0f172a';
}

function renderFearGreedVisual() {
  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
  var cfng = Math.min(100, Math.max(0, Math.round(Number(state.cryptoFearGreed) || 50)));
  var scoreEl = document.getElementById('fngBigScore');
  var pillEl = document.getElementById('fngStatePill');
  var markerEl = document.getElementById('fngMarker');
  var guideEl = document.getElementById('fngGuideText');
  var stopInp = document.getElementById('stopLossThreshold');
  var cryptoEl = document.getElementById('cryptoFngText');

  if (scoreEl) {
    scoreEl.textContent = fng + '점';
    scoreEl.style.color = getFearGreedColor(fng);
  }
  if (pillEl) {
    pillEl.className = 'fng-state-pill' + (fng <= 45 ? ' is-fear' : (fng >= 65 ? ' is-greed' : ''));
    pillEl.textContent = getFearGreedStateLabel(fng);
    if (fng <= 45) {
      pillEl.style.background = '#fef2f2';
      pillEl.style.color = '#b91c1c';
      pillEl.style.borderColor = '#fecaca';
    } else if (fng >= 65) {
      pillEl.style.background = '#ecfdf5';
      pillEl.style.color = '#047857';
      pillEl.style.borderColor = '#a7f3d0';
    } else {
      pillEl.style.background = '';
      pillEl.style.color = '';
      pillEl.style.borderColor = '';
    }
  }
  if (markerEl) markerEl.style.left = fng + '%';
  if (cryptoEl) {
    cryptoEl.textContent = getFearGreedLabel(cfng);
    cryptoEl.style.color = getFearGreedColor(cfng);
  }
  var krEl = document.getElementById('krFngText');
  if (krEl) {
    var kfng = Math.min(100, Math.max(0, Math.round(Number(state.krFearGreed) || 50)));
    var krS = state.krSentiment;
    var krSub = (krS && krS.kospi && krS.kosdaq)
      ? (' (코스피 ' + krS.kospi.score + ' · 코스닥 ' + krS.kosdaq.score + ')')
      : '';
    krEl.textContent = getFearGreedLabel(kfng) + krSub;
    krEl.style.color = getFearGreedColor(kfng);
  }
  if (guideEl) {
    guideEl.textContent = fng <= 45 ? '공포 · 저점 분할매수 우위' : (fng >= 65 ? '탐욕 · 과열 경계' : '중립 · 지표 기준');
  }
  if (stopInp && document.activeElement !== stopInp) stopInp.value = state.stopLossThreshold || 15;

  if (typeof syncIsaInputsFromState === 'function') syncIsaInputsFromState();
  var ddInp = document.getElementById('nasdaqDrawdownInput');
  if (ddInp && document.activeElement !== ddInp) ddInp.value = Number(state.nasdaqDrawdownPct) || 0;
  var budgetInpSync = document.getElementById('todayBudget');
  if (budgetInpSync && document.activeElement !== budgetInpSync && typeof state.todayBudgetMan === 'number' && !isNaN(state.todayBudgetMan)) {
    budgetInpSync.value = state.todayBudgetMan;
  }
  var bModeSync = document.getElementById('budgetSourceModeToggle');
  if (bModeSync) {
    var curBMode = state.budgetSourceMode === 'NEW' ? 'NEW' : 'CASH';
    bModeSync.querySelectorAll('.bmode-btn').forEach(function(b) {
      b.classList.toggle('active', b.getAttribute('data-bmode') === curBMode);
    });
  }
}

function formatKoreanManWonBadge(wonVal) {
  var v = Math.max(0, Math.round(Number(wonVal) || 0));
  if (v <= 0) return '0원';
  var eok = Math.floor(v / 100000000);
  var man = Math.round((v % 100000000) / 10000);
  if (eok > 0 && man > 0) return eok + '억 ' + man.toLocaleString('ko-KR') + '만 원';
  if (eok > 0) return eok + '억 원';
  if (v >= 10000) return Math.round(v / 10000).toLocaleString('ko-KR') + '만 원';
  return v.toLocaleString('ko-KR') + '원';
}

function renderParamLiveFeedback(res, grandTotal, fx) {
  var fbEl = document.getElementById('paramLiveFeedback');
  var portHintEl = document.getElementById('portfolioIsaStatusHint');
  var isaKorHint = document.getElementById('isaAnnualKoreanHint');
  var portKorHint = document.getElementById('portfolioIsaKoreanHint');
  if (isaKorHint) isaKorHint.textContent = '= ' + formatKoreanManWonBadge(state.isaAnnualUsedKRW || 0);
  if (portKorHint) {
    portKorHint.textContent = '잔고 ' + formatKoreanManWonBadge(state.isaInitialBalanceKRW || 0) + ' · 올해 납입 ' + formatKoreanManWonBadge(state.isaAnnualUsedKRW || 0);
  }
  var budgetInp = document.getElementById('todayBudget');
  var budgetMan = budgetInp ? parseFloat(budgetInp.value) : Number(state.todayBudgetMan || 0);
  var budgetKRW = (!isNaN(budgetMan) && budgetMan > 0) ? budgetMan * 10000 : 0;

  var isaInfo = typeof getIsaLimitStatus === 'function' ? getIsaLimitStatus(fx, budgetKRW) : null;
  var swInfo = typeof evaluateGoldNasdaqSwitching === 'function' ? evaluateGoldNasdaqSwitching(res, grandTotal, fx) : null;

  if (portHintEl && isaInfo) {
    portHintEl.innerHTML = '등록 종목 평가액 <b>' + formatKRW(isaInfo.holdingsEvalKRW) + '</b> · 보유 기준 <b>' + formatKRW(isaInfo.effectivePrincipalKRW) + '</b> · 올해 잔여 <b>' + formatKRW(isaInfo.annualRemainingKRW) + '</b>';
  }

  if (!fbEl) return;
  var isaTxt = isaInfo
    ? ('ISA 올해 잔여 ' + formatKRW(isaInfo.annualRemainingKRW) + ' (보유 ' + formatKRW(Math.max(isaInfo.holdingsEvalKRW, isaInfo.initialBalanceKRW)) + ')')
    : 'ISA 한도 미산출';

  var swTxt = swInfo
    ? (swInfo.activeSwitch
        ? '스위칭 활성(금≥50%, 낙폭 ' + swInfo.drawdownPct.toFixed(1) + '%)'
        : (swInfo.deferredSwitch
            ? '스위칭 보류(금 ' + swInfo.goldPct.toFixed(1) + '% < 절반 ' + swInfo.halfTargetPct.toFixed(1) + '%)'
            : '낙폭 ' + swInfo.drawdownPct.toFixed(1) + '% · 금 ' + swInfo.goldPct.toFixed(1) + '%/목표' + (typeof formatPctSmart === 'function' ? formatPctSmart(swInfo.goldTargetPct) : swInfo.goldTargetPct.toFixed(1)) + '%'))
    : '스위칭 대기';

  fbEl.innerHTML = '<b>' + isaTxt + '</b> · ' + swTxt;
}

function renderBucketDonut(totals, grandTotal) {
  var box = document.getElementById('bucketDonutBox');
  if (!box) return;
  if (grandTotal <= 0) { box.innerHTML = ''; return; }

  if (activeDonutBucketKey && !state.buckets.some(function(b) { return b && b.key === activeDonutBucketKey; })) {
    activeDonutBucketKey = null;
  }

  var r = 34, cx = 42, cy = 42, strokeW = 12, circumference = 2 * Math.PI * r;
  var palette = (typeof BUCKET_PALETTE !== 'undefined' && Array.isArray(BUCKET_PALETTE))
    ? BUCKET_PALETTE
    : ['#1d4ed8', '#047857', '#d97706', '#6d28d9', '#0284c7', '#db2777', '#0f766e', '#4338ca'];

  if (activeDonutBucketKey) {
    var fx = Number(state.fxRate) || 1327.73;
    var bHoldings = (state.holdings || []).filter(function(h) { return h && h.bucket === activeDonutBucketKey; });
    var grouped = [];
    var byKey = {};
    var bTotal = 0;

    bHoldings.forEach(function(h) {
      var symU = String(h.symbol || h.id || '').toUpperCase().trim();
      var p = isCashHoldingItem(h) ? getCashUnitPrice(symU) : (Number(h.price) || 0);
      var valKRW = Math.max(0, (Number(h.qty) || 0) * p * (h.currency === 'USD' ? fx : 1));
      if (valKRW <= 0) return;
      bTotal += valKRW;
      var gKey = h.name || symU;
      if (!byKey[gKey]) {
        byKey[gKey] = { name: gKey, val: 0 };
        grouped.push(byKey[gKey]);
      }
      byKey[gKey].val += valKRW;
    });

    grouped.sort(function(a, b) { return b.val - a.val; });

    var offsetIn = 0;
    var subSlicesSvg = bTotal > 0 ? grouped.map(function(item, idx) {
      var col = palette[idx % palette.length];
      var dashLen = (item.val / bTotal) * circumference;
      var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="' + strokeW + '" stroke-dasharray="' + dashLen.toFixed(2) + ' ' + circumference.toFixed(2) + '" stroke-dashoffset="' + (-offsetIn).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />';
      offsetIn += dashLen;
      return seg;
    }).join('') : '';

    var subLegendHtml = grouped.length
      ? grouped.map(function(item, idx) {
          var col = palette[idx % palette.length];
          var inPct = bTotal > 0 ? ((item.val / bTotal) * 100).toFixed(1) : '0.0';
          var manTxt = item.val >= 10000 ? (Math.round(item.val / 10000).toLocaleString('ko-KR') + '만') : formatKRW(item.val);
          return (
            '<div class="dl-item" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:7px; padding:4px 7px; min-width:0; gap:6px;">' +
              '<span style="display:flex; align-items:center; min-width:0; flex:1; overflow:hidden;">' +
                '<span class="dl-dot" style="background:' + col + '; flex-shrink:0;"></span>' +
                '<b style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:0.69rem;">' + item.name + '</b>' +
              '</span>' +
              '<span style="white-space:nowrap; flex-shrink:0; font-size:0.69rem;"><b>' + inPct + '%</b> <span style="color:#64748b;">(' + manTxt + ')</span></span>' +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:0.71rem; color:#64748b;">이 버킷에 보유 중인 종목이 없습니다.</div>';

    var bShareAll = grandTotal > 0 ? ((bTotal / grandTotal) * 100).toFixed(1) : '0.0';
    var todayStrDonut = typeof getTodayDateStr === 'function' ? getTodayDateStr() : '';
    var histDonut = Array.isArray(state.dailyHistory) ? state.dailyHistory : [];
    var prevSnapDonut = null;
    for (var di = histDonut.length - 1; di >= 0; di--) {
      var dh = histDonut[di];
      if (dh && dh.date && dh.date !== todayStrDonut && dh.bucketTotals && typeof dh.bucketTotals === 'object') {
        prevSnapDonut = dh;
        break;
      }
    }
    var prevDeltaBadgeHtml = '';
    if (prevSnapDonut) {
      var prevBVal = Number(prevSnapDonut.bucketTotals[activeDonutBucketKey]) || 0;
      var diffBVal = Math.round(bTotal - prevBVal);
      var diffBPct = prevBVal > 0 ? ((diffBVal / prevBVal) * 100) : 0;
      var dbSgn = diffBVal > 0 ? '+' : '';
      var dbCol = diffBVal > 0 ? '#b91c1c' : (diffBVal < 0 ? '#1d4ed8' : '#64748b');
      prevDeltaBadgeHtml = ' · <span style="color:' + dbCol + '; font-weight:800;">전일 ' + dbSgn + diffBPct.toFixed(1) + '% (' + dbSgn + formatKRW(diffBVal) + ')</span>';
    }
    box.innerHTML =
      '<div class="donut-wrap" style="flex-direction:column; align-items:stretch; gap:8px; overflow:hidden;">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; font-size:0.71rem;">' +
          '<button type="button" class="quick-pick-btn" data-donutback="1" style="padding:3px 9px; font-size:0.69rem; background:#eff6ff; color:#1d4ed8; border-color:#bfdbfe;">← 전체 버킷</button>' +
          '<span style="font-weight:800; color:#0f172a; word-break:keep-all;">' + activeDonutBucketKey + ' 내부 <span style="color:#64748b; font-weight:600;">(전체의 ' + bShareAll + '%)</span>' + prevDeltaBadgeHtml + '</span>' +
        '</div>' +
        '<div style="display:flex; align-items:center; gap:10px; min-width:0;">' +
          '<svg width="84" height="84" viewBox="0 0 84 84" data-donutback="1" style="flex-shrink:0; cursor:pointer;" title="탭하면 전체 버킷으로 복귀">' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#e2e8f0" stroke-width="' + strokeW + '" />' +
            subSlicesSvg +
            '<text x="' + cx + '" y="' + (cy + 3) + '" text-anchor="middle" fill="#0f172a" font-size="9.5" font-weight="800">전체</text>' +
          '</svg>' +
          '<div class="donut-legend" style="min-width:0; flex:1;">' + subLegendHtml + '</div>' +
        '</div>' +
      '</div>';
    return;
  }

  var offset = 0;
  var slicesSvg = state.buckets.map(function(b) {
    var dashLen = ((totals[b.key] || 0) / grandTotal) * circumference;
    var encKey = encodeURIComponent(b.key);
    var seg = '<circle data-donutbucket="' + encKey + '" style="cursor:pointer;" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + (b.color || '#1d4ed8') + '" stroke-width="' + strokeW + '" stroke-dasharray="' + dashLen.toFixed(2) + ' ' + circumference.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />';
    offset += dashLen;
    return seg;
  }).join('');

  var legendHtml = state.buckets.map(function(b) {
    var pct = ((totals[b.key] || 0) / grandTotal * 100).toFixed(1);
    var encKey = encodeURIComponent(b.key);
    return (
      '<div class="dl-item" data-donutbucket="' + encKey + '" style="cursor:pointer; background:#ffffff; border:1px solid #e2e8f0; border-radius:7px; padding:4px 7px; min-width:0; gap:6px;">' +
        '<span style="display:flex; align-items:center; min-width:0; flex:1; overflow:hidden;">' +
          '<span class="dl-dot" style="background:' + (b.color || '#1d4ed8') + '; flex-shrink:0;"></span>' +
          '<b style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:0.7rem;">' + b.key + '</b>' +
        '</span>' +
        '<span style="white-space:nowrap; flex-shrink:0; font-size:0.7rem;"><b>' + pct + '%</b> <span style="color:#64748b;">/ ' + (typeof formatPctSmart === 'function' ? formatPctSmart(b.targetPct || 0) : (b.targetPct || 0).toFixed(1)) + '%</span> <span style="color:#1d4ed8; font-weight:800;">›</span></span>' +
      '</div>'
    );
  }).join('');

  box.innerHTML =
    '<div class="donut-wrap" style="flex-direction:column; align-items:stretch; gap:8px; overflow:hidden;">' +
      '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">' +
        '<span style="font-size:0.69rem; font-weight:800; color:#1d4ed8; background:#eff6ff; border:1px solid #bfdbfe; border-radius:99px; padding:2px 8px;">버킷 탭 → 내부 종목 비중 보기</span>' +
      '</div>' +
      '<div style="display:flex; align-items:center; gap:10px; min-width:0;">' +
        '<svg width="84" height="84" viewBox="0 0 84 84" style="flex-shrink:0;">' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#e2e8f0" stroke-width="' + strokeW + '" />' +
          slicesSvg +
          '<text x="' + cx + '" y="' + (cy + 3) + '" text-anchor="middle" fill="#0f172a" font-size="9.5" font-weight="800">배분</text>' +
        '</svg>' +
        '<div class="donut-legend" style="min-width:0; flex:1;">' + legendHtml + '</div>' +
      '</div>' +
    '</div>';
}

function renderAll() {
  ensureBucketsAndIndicators(state);
  renderFearGreedVisual();
  renderDcaRules();
  renderBiotechNews();
  if (typeof renderMarketCalendarStrip === 'function') renderMarketCalendarStrip();

  document.getElementById('fxRateDisplay').textContent = Number(state.fxRate || 1327.73).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '원';
  document.getElementById('divTaxRate').value = state.divTaxRate;
  document.getElementById('goldRateLabel').textContent = state.goldSource || 'KRX 금(1g)';
  var displayGold = getLiveGoldKrw1g();
  document.getElementById('goldRateDisplay').textContent = displayGold ? Math.round(displayGold).toLocaleString('ko-KR') + '원' : '수동입력';

  var res = getBucketTotals(false);
  var totals = res.totals, principalTotals = res.principalTotals, pnlTotals = res.pnlTotals, returnPctTotals = res.returnPctTotals;
  var grandTotal = res.grandTotal, totalPrincipalKRW = res.totalPrincipalKRW, totalPnlKRW = res.totalPnlKRW, totalReturnPct = res.totalReturnPct, fx = res.fx;

  renderParamLiveFeedback(res, grandTotal, fx);

  document.getElementById('starterGuideBox').style.display = (state.holdings.length === 0 && state.logs.length === 0) ? 'block' : 'none';
  var divInfo = computeDividends(grandTotal, fx);
  renderDividendSection(divInfo, grandTotal);
  renderCapitalGainsSection(computeCapitalGainsTax());
  var priorities = computeUnifiedPriorities(res, grandTotal, fx);
  renderRebalanceAlert(priorities, grandTotal);

  var recCashForCard = (typeof computeRecommendedCashAllocation === 'function')
    ? computeRecommendedCashAllocation(res, grandTotal, fx)
    : null;

  var btnApplyRecCashLabel = document.getElementById('btnApplyRecCash');
  if (btnApplyRecCashLabel && recCashForCard) {
    btnApplyRecCashLabel.textContent = '추천 현금 ' + recCashForCard.recPct.toFixed(1) + '% 적용';
  }

  var targetSum = getTargetSum(), targetSummaryEl = document.getElementById('bucketTargetSummary');
  targetSummaryEl.style.color = Math.abs(targetSum - 100) < 0.15 ? '#047857' : '#b45309';
  targetSummaryEl.textContent = '합계 ' + targetSum.toFixed(1) + '%';

  recordDailySnapshot(grandTotal, totalPrincipalKRW, pnlTotals, totals);
  latestPortfolioSnapshot = {
    grandTotal: grandTotal,
    totalPrincipalKRW: totalPrincipalKRW,
    annualNetDivKRW: divInfo.annualNetKRW || 0,
    currentWeightGapScore: res.weightDeviationPct || 0
  };

  document.getElementById('kpiTotal').textContent = formatKRW(grandTotal);
  var deltaEl = document.getElementById('kpiDelta');
  var fxBadgesEl = document.getElementById('kpiFxBadges');
  if (grandTotal <= 0 && totalPrincipalKRW <= 0) {
    deltaEl.style.color = '#64748b';
    deltaEl.textContent = '종목 입력 대기';
    if (fxBadgesEl) { fxBadgesEl.style.display = 'none'; fxBadgesEl.innerHTML = ''; }
  } else {
    var pnlSign = totalPnlKRW > 0 ? '+' : '';
    deltaEl.style.color = totalPnlKRW > 0 ? '#b91c1c' : (totalPnlKRW < 0 ? '#1d4ed8' : '#64748b');
    deltaEl.textContent = '원금 ' + Math.round(totalPrincipalKRW / 10000).toLocaleString('ko-KR') + '만 · ' + pnlSign + formatKRW(totalPnlKRW) + ' (' + pnlSign + totalReturnPct.toFixed(1) + '%)';
    if (fxBadgesEl) {
      if (res.hasUsdAssets && (Math.abs(res.totalFxPnlKRW || 0) >= 1000 || Math.abs(res.totalPricePnlKRW || 0) >= 1000)) {
        var pVal = Number(res.totalPricePnlKRW) || 0;
        var fVal = Number(res.totalFxPnlKRW) || 0;
        var pSgn = pVal > 0 ? '+' : '';
        var fSgn = fVal > 0 ? '+' : '';
        var pCls = pVal > 500 ? 'is-up' : (pVal < -500 ? 'is-dn' : '');
        var fCls = fVal > 500 ? 'is-up' : (fVal < -500 ? 'is-dn' : '');
        var pTxt = Math.abs(pVal) >= 10000 ? (pSgn + Math.round(pVal / 10000).toLocaleString('ko-KR') + '만') : (pSgn + formatKRW(pVal));
        var fTxt = Math.abs(fVal) >= 10000 ? (fSgn + Math.round(fVal / 10000).toLocaleString('ko-KR') + '만') : (fSgn + formatKRW(fVal));
        fxBadgesEl.innerHTML =
          '<span class="kpi-fx-pill ' + pCls + '">주가 ' + pTxt + '</span>' +
          '<span class="kpi-fx-pill ' + fCls + '">환차 ' + fTxt + '</span>';
        fxBadgesEl.style.display = 'flex';
      } else {
        fxBadgesEl.style.display = 'none';
        fxBadgesEl.innerHTML = '';
      }
    }
  }

  var top = priorities.find(function(p) { return !p.isPureCashBucket; }) || priorities[0];
  if (top) {
    var hasPortfolioData = grandTotal > 0 || state.holdings.length > 0;
    var topSig = evaluateBuyActionSignal(top);
    document.getElementById('kpiTopPick').textContent = hasPortfolioData ? top.key : '준비 중';
    document.getElementById('kpiTopGap').textContent = hasPortfolioData
      ? '[' + topSig.badge + '] ' + top.score + '점 · ' + top.pct.toFixed(1) + '%/' + (typeof formatPctSmart === 'function' ? formatPctSmart(top.targetPct) : top.targetPct.toFixed(1)) + '%'
      : '종목 추가 필요';
  }

  var totalAllocKRWAll = priorities.reduce(function(sum, item) {
    return sum + (item && !item.isPureCashBucket && item.allocKRW > 0 ? item.allocKRW : 0);
  }, 0);
  var availCashAllKRW = typeof getTotalAvailableCashKRW === 'function' ? getTotalAvailableCashKRW(fx) : 0;
  var addedExtForAfter = (state.budgetSourceMode !== 'NEW')
    ? Math.max(0, totalAllocKRWAll - availCashAllKRW)
    : totalAllocKRWAll;
  var projectedGrandTotalAll = Math.max(0, Number(grandTotal) || 0) + addedExtForAfter;

  document.getElementById('priorityList').innerHTML = priorities.map(function(p, idx) {
    var rankNum = idx + 1;
    var isPureCash = !!p.isPureCashBucket || !!p.isCashBucket || /현금|예수금|대기|cash/i.test(String(p.key || ''));
    var hasMixedCash = !!p.hasCashInBucket;
    var cashMeta = isPureCash && p.cashMeta ? p.cashMeta : null;
    var sig = evaluateBuyActionSignal(p);
    var isTrimActive = !isPureCash && p.sellRecommend && sig.level === 'SELL';
    var hasBuyAlloc = !isPureCash && !isTrimActive && p.eligible && p.allocKRW > 0;
    var defaultOpen = hasBuyAlloc || isTrimActive;
    var isOpen = expandedPriorityKeys.hasOwnProperty(p.key) ? !!expandedPriorityKeys[p.key] : defaultOpen;
    var itemClass = (isTrimActive ? 'trim-alert ' : (hasBuyAlloc ? 'top-pick has-alloc ' : (!p.eligible ? 'hold-pick ' : 'wait-pick '))) +
      (isOpen ? 'is-expanded' : 'is-compact');
    var tagClass = isTrimActive ? 'tag-trim' : (rankNum === 1 && p.eligible ? 'tag-top' : '');
    var tagText = isPureCash
      ? (cashMeta ? cashMeta.badge : sig.badge)
      : (isTrimActive ? '매도·현금확보' : (!p.eligible ? sig.badge : rankNum + '위 · ' + sig.badge));
    var cleanRetPct = Math.abs(Number(p.retPct) || 0) < 0.05 ? 0 : Number(p.retPct);
    var bSign = cleanRetPct > 0 ? '+' : '';

    var rightBadgeHtml = isPureCash
      ? '<span class="p-hold-pill">' + ((cashMeta && cashMeta.shortTag) || sig.shortTag || '실탄 유지') + '</span>'
      : (isTrimActive
          ? '<span class="p-hold-pill">현금확보 ' + formatKRW(p.trimAmountKRW) + '</span>'
          : (p.eligible && p.allocKRW > 0
              ? '<span class="p-alloc-pill">' + formatKRW(p.allocKRW) + '</span>'
              : '<span class="p-hold-pill">' + (p.bioAdverse ? '주의 보류' : (p.zeroAllocBadge ? p.zeroAllocBadge : (hasMixedCash ? (sig.shortTag || '현금 포함') : ((p.sellRecommend || p.suppressSellForDilution) ? '적립 희석' : ((p.eligible && (sig.level === 'STRONG_BUY' || sig.level === 'BUY')) ? '상위 우선배정' : '관망/보류'))))) + '</span>'));

    var topBuy = p.buyCandidates && p.buyCandidates[0];
    var topBuyRsiTxt = topBuy
      ? ('일RSI ' + (typeof topBuy.dailyRsi === 'number' ? topBuy.dailyRsi : topBuy.rsi) + (typeof topBuy.weeklyRsi === 'number' ? (' · 주RSI ' + topBuy.weeklyRsi) : ''))
      : '';
    var buyPickHtml = (!isPureCash && !isTrimActive && p.eligible && topBuy)
      ? '<div class="p-pick-line">추천: ' + topBuy.name + ' [' + getHoldingAccountCategory(topBuy) + '] · ' + topBuyRsiTxt + '</div>'
      : '';

    var cashDetailHtml = (isPureCash || hasMixedCash)
      ? '<div class="p-qty-hint">포함 현금 ' + formatKRW(p.bucketCashKRW || p.val) + ' (전체 자산의 ' + (grandTotal > 0 ? (((p.bucketCashKRW || p.val) / grandTotal) * 100).toFixed(1) : '0.0') + '%)' +
        (isPureCash && recCashForCard ? (' · 추천 ' + recCashForCard.recPct.toFixed(1) + '%') : '') +
        '</div>'
      : '';

    var isaHintHtml = (!isPureCash && !isTrimActive && p.eligible && p.isaNote)
      ? '<div class="p-qty-hint">' + p.isaNote + '</div>'
      : '';

    var qtyHintHtml = (!isPureCash && !isTrimActive && p.eligible && p.qtyHint)
      ? '<div class="p-qty-hint">' + p.qtyHint + '</div>'
      : '';

    var stockAlerts = isPureCash ? [] : (Array.isArray(p.bioStockAlerts) ? p.bioStockAlerts : []);
    var firstWarnAlert = stockAlerts.find(function(s) { return s.isCaution; });
    var firstPosAlert = stockAlerts.find(function(s) { return s.isPositive; });
    var firstAnyBioAlert = firstWarnAlert || firstPosAlert || stockAlerts[0];

    var compactBioTag = '';
    if (firstWarnAlert) {
      compactBioTag = '<div class="p-bio-badge-row"><span class="p-bio-badge is-caution">' + firstWarnAlert.assetName + ' 주의</span></div>';
    } else if (firstPosAlert) {
      compactBioTag = '<div class="p-bio-badge-row"><span class="p-bio-badge is-positive">' + firstPosAlert.assetName + ' 호재</span></div>';
    } else if (firstAnyBioAlert) {
      compactBioTag = '<div class="p-bio-badge-row"><span class="p-bio-badge is-check">' + firstAnyBioAlert.assetName + ' 주의·점검</span></div>';
    }

    var bioCautionHtml = '';
    if (firstWarnAlert) {
      bioCautionHtml = '<div class="bio-caution-line">' + p.key + ' 내 바이오 [' + firstWarnAlert.assetName + '] 주의: ' + firstWarnAlert.note + '</div>';
    } else if (firstPosAlert) {
      bioCautionHtml = '<div class="bio-positive-line">' + p.key + ' 내 바이오 [' + firstPosAlert.assetName + '] 호재: ' + firstPosAlert.note + '</div>';
    } else if (firstAnyBioAlert) {
      bioCautionHtml = '<div class="bio-caution-line">' + p.key + ' 내 바이오 [' + firstAnyBioAlert.assetName + '] 주의·점검: ' + (firstAnyBioAlert.note || '수주 기대 및 단기 변동성 점검') + '</div>';
    }

    var sellDetailHtml = '';
    if (isTrimActive) {
      var sellListStr = (p.sellCandidates || []).slice(0, 2).map(function(sc) {
        var rSign = sc.retPct > 0 ? '+' : '';
        var taxFreeNote = (sc.isCgtTaxable && sc.taxFreeMaxQty !== null)
          ? (sc.taxFreeMaxQty > 0 ? (' · 비과세한도 ' + sc.taxFreeMaxQty + '주') : ' · 공제소진')
          : '';
        return sc.name + ' [' + getCleanAccountBadgeText(sc) + '] (' + rSign + sc.retPct + '%' + taxFreeNote + ')';
      }).join(', ');
      sellDetailHtml =
        '<div class="sell-detail-box">' +
          '<span class="sell-reason-pill">' + p.sellReasons.join(' · ') + '</span>' +
          '<span class="sell-amount-strong">현금 확보 ' + formatKRW(p.trimAmountKRW) + '</span>' +
          (sellListStr ? '<div class="sell-target-line">' + sellListStr + '</div>' : '') +
        '</div>';
    } else if (!isPureCash && !hasMixedCash && (p.sellRecommend || p.suppressSellForDilution)) {
      sellDetailHtml =
        '<div class="p-qty-hint">합산 1,000만 원 미만 초기 구간이거나 손실·공포 구간이므로 매도 대신 신규 적립금 투입으로 비중 희석을 우선합니다.</div>';
    }

    var pctDisplayHtml = '<b>' + p.pct.toFixed(1) + '%</b>';
    if (!isPureCash && hasBuyAlloc && projectedGrandTotalAll > 0) {
      var afterPct = ((p.val + p.allocKRW) / projectedGrandTotalAll) * 100;
      pctDisplayHtml = '<b>' + p.pct.toFixed(1) + '%</b> <span style="color:#047857; font-weight:800;">→ ' + afterPct.toFixed(1) + '%</span>';
    }

    var tgtPctSmart = typeof formatPctSmart === 'function' ? formatPctSmart(p.targetPct) : p.targetPct.toFixed(1);
    var cashPctHtml = '<b>' + p.pct.toFixed(1) + '%</b>';
    if (isPureCash && state.budgetSourceMode !== 'NEW' && totalAllocKRWAll > 0 && projectedGrandTotalAll > 0) {
      var afterCashPct = (Math.max(0, p.val - totalAllocKRWAll) / projectedGrandTotalAll) * 100;
      cashPctHtml = '<b>' + p.pct.toFixed(1) + '%</b> <span style="color:#0369a1; font-weight:800;">→ ' + afterCashPct.toFixed(1) + '%</span>';
    }
    var bucketRsiDisp = (typeof p.dailyRsi === 'number' ? p.dailyRsi : p.rsi) + (typeof p.weeklyRsi === 'number' ? ('(주 ' + Math.round(p.weeklyRsi) + ')') : '');
    var statLineHtml = isPureCash
      ? ('<span>' + cashPctHtml + ' / ' + tgtPctSmart + '% · 보유 <b>' + formatKRW(p.val) + '</b></span>')
      : ('<span>' + pctDisplayHtml + ' / ' + tgtPctSmart + '% · RSI ' + bucketRsiDisp + ' · <b>' + bSign + cleanRetPct.toFixed(1) + '%</b></span>');

    var quickBuyBtnHtml = '';
    if (hasBuyAlloc) {
      var qbHolding = null;
      if (topBuy) {
        qbHolding = (state.holdings || []).find(function(x) {
          if (!x || isCashHoldingItem(x)) return false;
          var xSym = String(x.symbol || x.id || '').toUpperCase().trim();
          return x.bucket === p.key && xSym === String(topBuy.ticker || '').toUpperCase().trim() &&
            String(x.account || '일반계좌') === String(topBuy.account || '일반계좌');
        }) || (state.holdings || []).find(function(x) {
          if (!x || isCashHoldingItem(x)) return false;
          var xSym = String(x.symbol || x.id || '').toUpperCase().trim();
          return x.bucket === p.key && xSym === String(topBuy.ticker || '').toUpperCase().trim();
        });
      }
      if (!qbHolding) {
        qbHolding = (state.holdings || []).find(function(x) {
          return x && !isCashHoldingItem(x) && x.bucket === p.key;
        });
      }
      if (qbHolding) {
        quickBuyBtnHtml =
          '<button type="button" class="btn-main" data-quickbuyid="' + qbHolding.id + '" data-quickbuyamt="' + p.allocKRW + '" style="margin-top:8px; padding:7px 10px; font-size:0.75rem;">' +
            qbHolding.name + ' · ' + formatKRW(p.allocKRW) + ' 매수 기록 →' +
          '</button>';
      }
    }

    var quickSellBtnHtml = '';
    if (isTrimActive) {
      var topSellCand = p.sellCandidates && p.sellCandidates[0];
      var qsHolding = null;
      if (topSellCand) {
        qsHolding = (state.holdings || []).find(function(x) {
          if (!x || isCashHoldingItem(x)) return false;
          var xSym = String(x.symbol || x.id || '').toUpperCase().trim();
          return x.bucket === p.key && xSym === String(topSellCand.symbol || '').toUpperCase().trim() &&
            String(x.account || '일반계좌') === String(topSellCand.account || '일반계좌');
        }) || (state.holdings || []).find(function(x) {
          if (!x || isCashHoldingItem(x)) return false;
          var xSym = String(x.symbol || x.id || '').toUpperCase().trim();
          return x.bucket === p.key && xSym === String(topSellCand.symbol || '').toUpperCase().trim();
        });
      }
      if (!qsHolding) {
        qsHolding = (state.holdings || []).find(function(x) {
          return x && !isCashHoldingItem(x) && x.bucket === p.key && (Number(x.qty) || 0) > 0;
        });
      }
      if (qsHolding) {
        var qsAmt = Number(p.trimAmountKRW) || 0;
        quickSellBtnHtml =
          '<button type="button" class="btn-main btn-sell-mode" data-quicksellid="' + qsHolding.id + '" data-quicksellamt="' + qsAmt + '" style="margin-top:8px; padding:7px 10px; font-size:0.75rem;">' +
            qsHolding.name + (qsAmt > 0 ? (' · ' + formatKRW(qsAmt)) : '') + ' 매도 기록 →' +
          '</button>';
      }
    }

    return (
      '<div class="priority-item ' + itemClass + '" data-priokey="' + encodeURIComponent(p.key) + '">' +
        '<div class="p-head">' +
          '<div><span class="p-tag ' + tagClass + '">' + tagText + '</span><span class="p-name">' + p.key + '</span></div>' +
          '<span class="p-score">' +
            '<span>' + (isPureCash ? '대기 실탄' : (p.score + '점 · ' + p.volLabel)) + '</span>' +
            '<span class="p-chev-pill">' + (isOpen ? '접기' : '상세') + '<span class="p-chev-icon">▼</span></span>' +
          '</span>' +
        '</div>' +
        '<div class="p-compact-row">' +
          statLineHtml +
          rightBadgeHtml +
        '</div>' +
        compactBioTag +
        (Array.isArray(p.stopLossAlerts) && p.stopLossAlerts.length
          ? '<div class="p-bio-badge-row">' + p.stopLossAlerts.map(function(sl) {
              return '<span class="p-bio-badge is-caution">손절 검토 · ' + sl.name + ' ' + sl.retPct.toFixed(1) + '%</span>';
            }).join('') + '</div>'
          : '') +
        '<div class="p-detail-collapse">' +
          '<div class="p-rec">' +
            (sig.reason ? '<div class="p-qty-hint">' + sig.reason + '</div>' : '') +
            cashDetailHtml +
            buyPickHtml +
            (p.krOverlaySummary ? '<div class="p-qty-hint" style="color:#1e40af;"><b>국장 수급·심리</b> · ' + p.krOverlaySummary + '</div>' : '') +
            (p.fxOverlaySummary ? '<div class="p-qty-hint" style="color:#0f766e;"><b>환율 이격 조절</b> · ' + p.fxOverlaySummary + '</div>' : '') +
            (p.zeroAllocReason ? '<div class="p-qty-hint" style="color:#b45309;"><b>배분 건너뜀 사유</b> · ' + p.zeroAllocReason + '</div>' : '') +
            (p.mtfOverlaySummary ? '<div class="p-qty-hint" style="color:#0369a1;"><b>주봉·200일선·변곡점</b> · ' + p.mtfOverlaySummary + '</div>' : '') +
            (p.weeklyTrendHoldNote ? '<div class="p-qty-hint" style="color:#047857;"><b>주봉 추세 유지</b> · ' + p.weeklyTrendHoldNote + '</div>' : '') +
            (p.algoBoostSummary ? '<div class="p-qty-hint" style="color:#4338ca;"><b>이격·절세 보정</b> · ' + p.algoBoostSummary + '</div>' : '') +
            (p.cryptoOverlaySummary ? '<div class="p-qty-hint" style="color:#6d28d9;"><b>코인 심리</b> · ' + p.cryptoOverlaySummary + '</div>' : '') +
            isaHintHtml +
            qtyHintHtml +
            bioCautionHtml +
            (Array.isArray(p.stopLossAlerts) && p.stopLossAlerts.length
              ? '<div class="bio-caution-line" style="background:#fef2f2; color:#b91c1c; border-color:#fecaca;">개별주 손절 기준 도달: ' +
                p.stopLossAlerts.map(function(sl) {
                  return sl.name + ' ' + sl.retPct.toFixed(1) + '% (기준 -' + sl.stopLossPct + '%)';
                }).join(' · ') + '</div>'
              : '') +
            sellDetailHtml +
            quickBuyBtnHtml +
            quickSellBtnHtml +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }).join('');
  window._latestPrioritiesCache = priorities;
  var batchWrapEl = document.getElementById('batchBuyActionWrap');
  if (batchWrapEl) {
    var allocBuckets = priorities.filter(function(p) { return p && !p.isPureCashBucket && p.eligible && Number(p.allocKRW) >= 1000; });
    if (allocBuckets.length >= 1) {
      var sumAlloc = allocBuckets.reduce(function(s, p) { return s + (Number(p.allocKRW) || 0); }, 0);
      batchWrapEl.innerHTML =
        '<button type="button" class="btn-main" id="btnOpenBatchBuyModal" style="background:#047857; box-shadow:0 3px 10px rgba(4,120,87,0.18);">' +
          '오늘 배분안 한 번에 체결 기록 (' + allocBuckets.length + '건 · 총 ' + formatKRW(sumAlloc) + ')' +
        '</button>';
      batchWrapEl.style.display = 'block';
    } else {
      batchWrapEl.style.display = 'none';
      batchWrapEl.innerHTML = '';
    }
  }
  if (typeof syncToggleAllPrioBtnLabel === 'function') syncToggleAllPrioBtnLabel();

  renderBucketDonut(totals, grandTotal);

  var canDeleteBucket = state.buckets.length > 1;
  var todayStrForBucket = typeof getTodayDateStr === 'function' ? getTodayDateStr() : '';
  var histListForBucket = Array.isArray(state.dailyHistory) ? state.dailyHistory : [];
  var prevSnapForBucket = null;
  for (var hi = histListForBucket.length - 1; hi >= 0; hi--) {
    var hItem = histListForBucket[hi];
    if (hItem && hItem.date && hItem.date !== todayStrForBucket && hItem.bucketTotals && typeof hItem.bucketTotals === 'object') {
      prevSnapForBucket = hItem;
      break;
    }
  }

  document.getElementById('bucketBars').innerHTML = state.buckets.map(function(b) {
    var tPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(state.buckets.length);
    var val = totals[b.key] || 0, principal = principalTotals[b.key] || 0, rawPnl = pnlTotals[b.key] || 0, rawRetPct = returnPctTotals[b.key] || 0;
    var pnl = Math.abs(rawPnl) < 0.5 ? 0 : rawPnl;
    var retPct = Math.abs(rawRetPct) < 0.05 ? 0 : rawRetPct;
    var pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0, gapVal = Math.max(0, grandTotal * (tPct / 100) - val);

    var bHoldings = (state.holdings || []).filter(function(h) { return h && h.bucket === b.key; });
    var isCashBucket = /현금|예수금|대기|cash/i.test(String(b.key || '')) || (bHoldings.length > 0 && bHoldings.every(isCashHoldingItem));

    var overBadge = (!isCashBucket && grandTotal > 0 && pct > OVERWEIGHT_TRIM_PCT)
      ? '<span style="margin-left:5px; font-size:0.64rem; background:#fef2f2; color:#b91c1c; padding:1px 5px; border-radius:4px;">30% 초과</span>'
      : '';

    var rightMetricHtml = '';
    if (isCashBucket) {
      var latestCashDeltaItem = bHoldings
        .filter(function(h) { return h && isCashHoldingItem(h) && h.lastCashChangeText; })
        .sort(function(a, c) { return (Number(c.lastCashHighlightSeq) || 0) - (Number(a.lastCashHighlightSeq) || 0); })[0];
      if (latestCashDeltaItem) {
        var isPosCash = String(latestCashDeltaItem.lastCashChangeText).indexOf('+') === 0;
        var cColor = isPosCash ? '#b91c1c' : '#1d4ed8';
        rightMetricHtml = '<span style="color:' + cColor + '; font-weight:700;">최근 ' + latestCashDeltaItem.lastCashChangeText + '</span>';
      } else {
        rightMetricHtml = '<span style="color:#64748b; font-weight:700;">대기 현금</span>';
      }
    } else {
      var pnlSign = pnl > 0 ? '+' : '';
      var pnlColor = pnl > 0 ? '#b91c1c' : (pnl < 0 ? '#1d4ed8' : '#64748b');
      rightMetricHtml = '<span style="color:' + pnlColor + '; font-weight:700;">' + pnlSign + formatKRW(pnl) + ' (' + pnlSign + retPct.toFixed(1) + '%)</span>';
    }

    var deltaRowHtml = '';
    if (prevSnapForBucket) {
      var prevVal = Number(prevSnapForBucket.bucketTotals[b.key]) || 0;
      var prevPct = (prevSnapForBucket.bucketPcts && typeof prevSnapForBucket.bucketPcts[b.key] === 'number')
        ? prevSnapForBucket.bucketPcts[b.key]
        : (prevSnapForBucket.total > 0 ? (prevVal / prevSnapForBucket.total) * 100 : 0);
      var valDiff = Math.round(val - prevVal);
      var valDiffPct = prevVal > 0 ? ((valDiff / prevVal) * 100) : (valDiff > 0 ? 100 : 0);
      var pctDiff = pct - prevPct;
      var dSign = valDiff > 0 ? '+' : '';
      var pSign = pctDiff > 0 ? '+' : '';
      var dColor = valDiff > 0 ? '#b91c1c' : (valDiff < 0 ? '#1d4ed8' : '#64748b');
      var pctDiffStr = Math.abs(pctDiff) < 0.05 ? '0.0%p' : (pSign + pctDiff.toFixed(1) + '%p');
      var valChgStr = prevVal > 0
        ? (dSign + valDiffPct.toFixed(1) + '% (' + dSign + formatKRW(valDiff) + ')')
        : (valDiff !== 0 ? (dSign + formatKRW(valDiff)) : '0.0% (0원)');
      deltaRowHtml = '<div class="b-meta" style="margin-top:2px;"><span style="color:' + dColor + '; font-weight:700;">전일 대비 ' + valChgStr + '</span><span style="color:#475569; font-weight:700;">비중 ' + pctDiffStr + '</span></div>';
    } else if (grandTotal > 0) {
      deltaRowHtml = '<div class="b-meta" style="margin-top:2px;"><span style="color:#94a3b8;">전일 대비 변화율 · 내일부터 표시</span><span></span></div>';
    }

    var renameBtnHtml = '<button type="button" class="btn-edit-sm" data-renamebucket="' + encodeURIComponent(b.key) + '">이름</button>';
    var delBtnHtml = canDeleteBucket ? '<button type="button" class="btn-del-sm" data-delbucket="' + encodeURIComponent(b.key) + '">삭제</button>' : '';
    return '<div class="bucket-row-card"><div class="b-top"><span>' + b.key + overBadge + '</span><div class="b-right"><span class="target-box">목표 <input type="number" class="target-pct-input" data-bucket="' + b.key + '" value="' + tPct + '" min="0" max="100" step="0.5" />%</span>' + renameBtnHtml + delBtnHtml + '</div></div><div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, pct) + '%; background:' + b.color + ';"></div><div class="progress-pin" style="left:' + Math.min(98, Math.max(2, tPct)).toFixed(1) + '%;"></div></div><div class="b-meta"><span><b>' + pct.toFixed(1) + '%</b> · ' + formatKRW(val) + '</span>' + rightMetricHtml + '</div><div class="b-meta" style="margin-top:2px;"><span>원금 ' + formatKRW(principal) + '</span><span>부족 ' + formatKRW(gapVal) + '</span></div></div>';
  }).join('');

  renderCashHoldingsSection(fx, grandTotal);

  var nonCashHoldings = state.holdings.filter(function(item) {
    return item && !isCashHoldingItem(item);
  });
  renderBucketFilterStrip(nonCashHoldings);

  var symbolCountMap = {};
  nonCashHoldings.forEach(function(item) {
    var sKey = String(item.symbol || item.id || '').toUpperCase().trim();
    symbolCountMap[sKey] = (symbolCountMap[sKey] || 0) + 1;
  });
  var mergedShownSet = {};

  var accountFiltered = nonCashHoldings.filter(function(h) {
    if (activeAccountFilter !== 'ALL') {
      var acctCat = getHoldingAccountCategory(h);
      var acct = h.account || '일반계좌';
      if (acctCat !== activeAccountFilter && acct !== activeAccountFilter) return false;
    }
    if (activeHoldingBucketFilter !== 'ALL' && h.bucket !== activeHoldingBucketFilter) {
      return false;
    }
    return true;
  });
  var filtered = sortHoldingsList(accountFiltered, activeHoldingSort, fx);
  var filteredSum = filtered.reduce(function(acc, h) {
    var p = Number(h.price) || 0;
    return acc + (h.currency === 'USD' ? h.qty * p * fx : h.qty * p);
  }, 0);
  var sortLabel = HOLDING_SORT_LABELS[activeHoldingSort] || '등록순';
  var acctLabel = activeAccountFilter === 'ALL' ? '전체 계좌' : activeAccountFilter;
  var bucketLabel = activeHoldingBucketFilter === 'ALL' ? '전체 버킷' : activeHoldingBucketFilter;
  document.getElementById('accountFilterSummary').textContent = acctLabel + ' · ' + bucketLabel + ' · ' + sortLabel + ' · ' + filtered.length + '종목 · ' + formatKRW(filteredSum);

  var holdingsEl = document.getElementById('holdingsList');
  if (!filtered.length) {
    holdingsEl.innerHTML = nonCashHoldings.length ? '<div class="empty-state">선택한 계좌·버킷 조건에 맞는 투자 종목이 없습니다.</div>' : '<div class="empty-state">등록된 투자 종목이 없습니다.</div>';
  } else {
    holdingsEl.innerHTML = filtered.map(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var effPrice = Number(h.price) || 0;
      var mult = h.currency === 'USD' ? fx : 1, valKRW = h.qty * effPrice * mult, pKRW = getHoldingPrincipalKRW(h, fx);
      var itemPnlKRW = valKRW - pKRW;
      var itemRetPct = pKRW > 0 ? (itemPnlKRW / pKRW) * 100 : 0;
      var pnlClass = itemPnlKRW > 0 ? 'pnl-up' : (itemPnlKRW < 0 ? 'pnl-dn' : 'pnl-flat'), pnlSign = itemPnlKRW > 0 ? '+' : '';
      var isGold1g = isPhysicalGoldSymbol(sym), unitLabel = getHoldingUnitLabel(h);
      var extActive = isExtendedConnectedForHolding(h);
      var sessionTag = isGold1g ? '' : (extActive ? '<span class="ext-tag">장외</span>' : '<span class="src-tag">본장</span>');

      var freq = h.divFreq || 'quarterly';
      var divY = Number(h.divYield) || 0;
      var weightPctStr = (grandTotal > 0 ? (valKRW / grandTotal) * 100 : 0).toFixed(1) + '%';
      var subMetaStr = activeHoldingSort === 'DIV_DESC'
        ? ('배당 ' + divY.toFixed(1) + '% · ' + h.bucket + ' · ' + h.qty + unitLabel + ' · 비중 ' + weightPctStr)
        : (h.bucket + ' · ' + h.qty + unitLabel + ' · 비중 ' + weightPctStr + (divY > 0 ? (' · 배당 ' + divY.toFixed(1) + '%') : ''));

      var acctCat = getHoldingAccountCategory(h);
      var acctBadgeText = getCleanAccountBadgeText(h);
      var avgTxt = h.currency === 'USD'
        ? '$' + (Number(h.avgBuyPrice) || effPrice || 0).toFixed(2)
        : Math.round(Number(h.avgBuyPrice) || effPrice || 0).toLocaleString('ko-KR') + '원';
      var priceTxt = h.currency === 'USD' ? '$' + effPrice.toFixed(2) : Math.round(effPrice).toLocaleString('ko-KR') + '원';
      var bucketOpts = state.buckets.map(function(b) { return '<option value="' + b.key + '"' + (h.bucket === b.key ? ' selected' : '') + '>' + b.key + '</option>'; }).join('');

      var acctOptionsList = ['중개형 ISA', '연금저축', '일반계좌', '기타'];
      if (acctCat && acctOptionsList.indexOf(acctCat) === -1) acctOptionsList.unshift(acctCat);
      var acctOpts = acctOptionsList.map(function(opt) {
        return '<option value="' + opt + '"' + (acctCat === opt ? ' selected' : '') + '>' + opt + '</option>';
      }).join('');

      var isEditOpen = !!expandedHoldingEditIds[h.id];
      var actionBtns = [
        '<button type="button" class="btn-edit-sm" data-toggleholdedit="' + h.id + '">' + (isEditOpen ? '닫기' : '편집') + '</button>'
      ];
      if (symbolCountMap[sym] > 1 && !mergedShownSet[sym]) {
        mergedShownSet[sym] = true;
        actionBtns.push('<button type="button" class="btn-merge-sm" data-mergesym="' + encodeURIComponent(sym) + '">합치기(' + symbolCountMap[sym] + ')</button>');
      }
      if (Array.isArray(h.splitSnapshot) && h.splitSnapshot.length > 1) {
        actionBtns.push('<button type="button" class="btn-split-sm" data-splitid="' + h.id + '">분리</button>');
      }
      actionBtns.push('<button type="button" class="btn-del-sm" data-removeid="' + h.id + '">삭제</button>');

      var fxBreakdownHtml = '';
      var avgCostNum = Number(h.avgBuyPrice) || 0;
      if (h.currency === 'USD' && h.qty > 0 && pKRW > 0 && avgCostNum > 0 && effPrice > 0) {
        var avgFxVal = pKRW / (h.qty * avgCostNum);
        var stockRet = ((effPrice - avgCostNum) / avgCostNum) * 100;
        var fxRet = avgFxVal > 0 ? ((fx - avgFxVal) / avgFxVal) * 100 : 0;
        var fxPnlKRW = Math.round(h.qty * avgCostNum * (fx - avgFxVal));
        var stockPnlKRW = Math.round(itemPnlKRW - fxPnlKRW);
        var sSign = stockRet > 0 ? '+' : '';
        var fSign = fxRet > 0 ? '+' : '';
        var spSign = stockPnlKRW > 0 ? '+' : '';
        var fpSign = fxPnlKRW > 0 ? '+' : '';
        var sCol = stockRet > 0.05 ? '#b91c1c' : (stockRet < -0.05 ? '#1d4ed8' : '#64748b');
        var fCol = fxRet > 0.05 ? '#b91c1c' : (fxRet < -0.05 ? '#1d4ed8' : '#64748b');
        var sAmtTxt = Math.abs(stockPnlKRW) >= 10000 ? (spSign + Math.round(stockPnlKRW / 10000).toLocaleString('ko-KR') + '만') : (spSign + formatKRW(stockPnlKRW));
        var fAmtTxt = Math.abs(fxPnlKRW) >= 10000 ? (fpSign + Math.round(fxPnlKRW / 10000).toLocaleString('ko-KR') + '만') : (fpSign + formatKRW(fxPnlKRW));
        fxBreakdownHtml =
          '<div style="font-size:0.67rem; color:#64748b; margin-top:2px;">' +
            '주가 <b style="color:' + sCol + ';">' + sSign + stockRet.toFixed(1) + '% (' + sAmtTxt + ')</b> · ' +
            '환율 <b style="color:' + fCol + ';">' + fSign + fxRet.toFixed(1) + '% (' + fAmtTxt + ')</b> ' +
            '<span>(평환 ' + Math.round(avgFxVal).toLocaleString('ko-KR') + '원)</span>' +
          '</div>';
      }

      var holdingChangeHtml = '';
      if (h.lastTradeChangeText) {
        var isPosTr = String(h.lastTradeChangeText).indexOf('+') === 0;
        var trBg = isPosTr ? '#fef2f2' : '#eff6ff';
        var trColor = isPosTr ? '#b91c1c' : '#1d4ed8';
        var trBorder = isPosTr ? '#fecaca' : '#bfdbfe';
        var trReason = h.lastTradeChangeReason ? (' · ' + h.lastTradeChangeReason + (h.lastTradeUpdatedAt ? ' (' + h.lastTradeUpdatedAt + ')' : '')) : '';
        holdingChangeHtml =
          '<div style="margin-top:4px; font-size:0.68rem; color:' + trColor + '; font-weight:700;">' +
            '<span style="display:inline-block; padding:1px 6px; border-radius:4px; background:' + trBg + '; border:1px solid ' + trBorder + ';">' + h.lastTradeChangeText + '</span>' +
            trReason +
          '</div>';
      }

      return (
        '<div class="holding-card">' +
          '<div class="h-top">' +
            '<div>' +
              '<div class="h-title">' + h.name + '<span class="acct-tag">' + acctBadgeText + '</span>' + sessionTag +
                ((typeof isIndividualStockHolding === 'function' && isIndividualStockHolding(h) && pKRW > 0 && itemRetPct <= -(typeof getEffectiveStopLossPct === 'function' ? getEffectiveStopLossPct(h) : (state.stopLossThreshold || 15)))
                  ? '<span class="p-bio-badge is-caution" style="margin-left:4px;">손절 검토</span>'
                  : '') +
              '</div>' +
              '<div class="h-sub">' + subMetaStr + '</div>' +
              fxBreakdownHtml +
              holdingChangeHtml +
            '</div>' +
            '<div class="h-amount">' +
              '<div>' + formatKRW(valKRW) + '</div>' +
              '<div class="h-pnl ' + pnlClass + '">' + pnlSign + formatKRW(itemPnlKRW) + ' (' + pnlSign + itemRetPct.toFixed(1) + '%)</div>' +
            '</div>' +
          '</div>' +
          '<div class="h-footer-mini">' +
            '<span>단가 ' + priceTxt + ' · 평단 ' + avgTxt + ' · 원금 ' + Math.round(pKRW / 10000).toLocaleString('ko-KR') + '만</span>' +
            '<div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">' + actionBtns.join('') + '</div>' +
          '</div>' +
          '<div class="h-bottom ' + (isEditOpen ? 'is-open' : 'is-collapsed') + '" id="holdEdit_' + h.id + '">' +
            '<div class="h-edit-grid">' +
              '<div class="h-edit-field"><label>자산군(버킷)</label><select class="hold-input" data-id="' + h.id + '" data-field="bucket">' + bucketOpts + '</select></div>' +
              '<div class="h-edit-field"><label>계좌 유형</label><select class="hold-input" data-id="' + h.id + '" data-field="account">' + acctOpts + '</select></div>' +
              '<div class="h-edit-field"><label>계좌명 (선택)</label><input type="text" class="hold-input" data-id="' + h.id + '" data-field="customAccount" value="' + getCustomAccountNameOnly(h).replace(/"/g, '&quot;') + '" placeholder="예: 토스, KB" /></div>' +
              '<div class="h-edit-field"><label>보유 수량 (' + unitLabel + ')</label><input type="number" class="hold-input" data-id="' + h.id + '" data-field="qty" value="' + h.qty + '" step="any" /></div>' +
              '<div class="h-edit-field"><label>통화 단위</label><select class="hold-input" data-id="' + h.id + '" data-field="currency"' + (isGold1g ? ' disabled' : '') + '>' +
                '<option value="KRW"' + (h.currency !== 'USD' ? ' selected' : '') + '>KRW (원)</option>' +
                '<option value="USD"' + (h.currency === 'USD' ? ' selected' : '') + '>USD ($)</option>' +
              '</select></div>' +
              '<div class="h-edit-field"><label>매수 평단가 (' + (h.currency === 'USD' ? '$' : '원') + ')</label><input type="number" class="hold-input" data-id="' + h.id + '" data-field="avgBuyPrice" value="' + (Number(h.avgBuyPrice) || effPrice || 0) + '" step="any" min="0" /></div>' +
              '<div class="h-edit-field"><label>연 배당률 (%)</label><input type="number" class="hold-input" data-id="' + h.id + '" data-field="divYield" value="' + (h.divYield || 0) + '" step="0.1" min="0" max="100" /></div>' +
              '<div class="h-edit-field"><label>배당 주기</label><select class="hold-input" data-id="' + h.id + '" data-field="divFreq">' +
                '<option value="monthly"' + (freq === 'monthly' ? ' selected' : '') + '>월배당</option>' +
                '<option value="quarterly"' + (freq === 'quarterly' ? ' selected' : '') + '>분기</option>' +
                '<option value="semiannual"' + (freq === 'semiannual' ? ' selected' : '') + '>반기</option>' +
                '<option value="annual"' + (freq === 'annual' ? ' selected' : '') + '>연배당</option>' +
                '<option value="none"' + (freq === 'none' ? ' selected' : '') + '>무배당</option>' +
              '</select></div>' +
              ((typeof isIndividualStockHolding === 'function' && isIndividualStockHolding(h))
                ? '<div class="h-edit-field"><label>개별 손절 (-%)</label><input type="number" class="hold-input" data-id="' + h.id + '" data-field="stopLossPct" value="' + (typeof h.stopLossPct === 'number' && h.stopLossPct > 0 ? h.stopLossPct : '') + '" placeholder="기본 ' + (state.stopLossThreshold || 15) + '%" step="1" min="1" max="90" /></div>'
                : '') +
            '</div>' +
            '<div class="h-edit-actions">' +
              '<button type="button" class="btn-ghost" data-editprincipal="' + h.id + '" style="flex:1; padding:8px 10px;">원금 보정</button>' +
              '<button type="button" class="btn-main" data-applyacct="' + h.id + '" style="flex:1.6; margin-top:0; padding:8px 10px; font-size:0.78rem;">변경 내용 적용</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  var logEl = document.getElementById('tradeLogList');
  var logCountBadge = document.getElementById('tradeLogCountBadge');
  var allLogs = Array.isArray(state.logs) ? state.logs : [];
  var qTerm = String(activeTradeLogSearch || '').trim().toLowerCase();
  var filteredLogs = allLogs.filter(function(l) {
    if (!l) return false;
    var sideVal = l.side === 'SELL' ? 'SELL' : 'BUY';
    if (activeTradeLogSide !== 'ALL' && sideVal !== activeTradeLogSide) return false;
    if (qTerm) {
      var hay = (String(l.name || '') + ' ' + String(l.account || '') + ' ' + String(l.date || '')).toLowerCase();
      if (hay.indexOf(qTerm) === -1) return false;
    }
    return true;
  });
  if (logCountBadge) {
    logCountBadge.textContent = filteredLogs.length === allLogs.length
      ? (allLogs.length + '건')
      : (filteredLogs.length + ' / ' + allLogs.length + '건');
  }
  if (!allLogs.length) {
    logEl.innerHTML = '<div class="empty-state">매수·매도 내역이 없습니다.</div>';
  } else if (!filteredLogs.length) {
    logEl.innerHTML = '<div class="empty-state">검색·필터 조건에 맞는 체결 내역이 없습니다.</div>';
  } else {
    logEl.innerHTML = filteredLogs.map(function(l) {
      var isSell = l.side === 'SELL';
      var logBadge = getCleanAccountBadgeText(l);
      var priceTxt = l.currency === 'USD' ? '$' + l.price : Number(l.price).toLocaleString('ko-KR') + '원';
      var gainVal = Number(l.realizedGainKRW) || 0;
      var gainHtml = isSell
        ? ' · <b style="color:' + (gainVal >= 0 ? '#b91c1c' : '#1d4ed8') + ';">' + (gainVal > 0 ? '+' : '') + formatKRW(gainVal) + '</b>'
        : '';
      var creditQty = Number(l.cashCreditedQty) || 0;
      var creditHtml = (isSell && creditQty > 0)
        ? ' · <span style="color:#047857; font-weight:700;">현금 +' + formatCashShortAmt(creditQty, l.currency === 'USD') + '</span>'
        : '';
      var deductQty = Number(l.cashDeductedQty) || 0;
      var deductHtml = (!isSell && l.cashDeductSummary)
        ? ' · <span style="color:#047857; font-weight:700;">현금 ' + (typeof escapeHtml === 'function' ? escapeHtml(l.cashDeductSummary) : l.cashDeductSummary) + '</span>'
        : ((!isSell && deductQty > 0)
            ? ' · <span style="color:#047857; font-weight:700;">현금 -' + formatCashShortAmt(deductQty, l.currency === 'USD') + '</span>'
            : '');
      return '<div class="trade-row"><div>' + (isSell ? '<span class="side-tag-sell">매도</span>' : '<span class="side-tag-buy">매수</span>') + '<b>' + l.name + '</b> · ' + logBadge + ' ' + (isSell ? '-' : '+') + l.qty + ' (' + priceTxt + ')' + gainHtml + creditHtml + deductHtml + '<div style="font-size:0.67rem; color:#64748b; margin-top:1px;">' + l.date + '</div></div><button type="button" class="btn-del-sm" data-logid="' + l.logId + '">취소</button></div>';
    }).join('');
  }

  refreshTradePreview();
  if (typeof renderAssetHistoryChart === 'function') renderAssetHistoryChart(totalPrincipalKRW);
  if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot);
  if (typeof renderCharts === 'function') renderCharts();
}

function setTradeSide(side) {
  activeTradeSide = side === 'SELL' ? 'SELL' : 'BUY';
  var btnBuy = document.getElementById('btnModeBuy'), btnSell = document.getElementById('btnModeSell');
  var qtyLbl = document.getElementById('tradeQtyLabel'), ratioRow = document.getElementById('sellRatioChips'), submitBtn = document.getElementById('btnAddTrade');
  var amtHelper = document.getElementById('buyAmountHelperBox');
  var qtyInp = document.getElementById('tradeQty');
  var amtInp = document.getElementById('tradeAmountInput');
  var box = document.getElementById('sellPreviewBox');

  if (qtyInp) qtyInp.value = '';
  if (amtInp) amtInp.value = '';
  if (box) {
    box.style.display = 'block';
    box.style.visibility = 'visible';
  }

  if (btnBuy) btnBuy.className = 'side-btn' + (activeTradeSide === 'BUY' ? ' active-buy' : '');
  if (btnSell) btnSell.className = 'side-btn' + (activeTradeSide === 'SELL' ? ' active-sell' : '');
  if (ratioRow) ratioRow.style.display = activeTradeSide === 'SELL' ? 'flex' : 'none';
  if (amtHelper) amtHelper.style.display = activeTradeSide === 'BUY' ? 'flex' : 'none';
  var cashLbl = document.getElementById('tradeUseCashLabel');
  if (activeTradeSide === 'SELL') {
    if (qtyLbl) qtyLbl.textContent = '매도 수량';
    if (cashLbl) cashLbl.textContent = '매도 대금을 보유 현금에 합산';
    if (submitBtn) { submitBtn.textContent = '매도 반영 및 비중 재계산'; submitBtn.classList.add('btn-sell-mode'); }
    updateSellPreview();
  } else {
    if (qtyLbl) qtyLbl.textContent = '매수 수량';
    if (cashLbl) cashLbl.textContent = '보유 현금에서 자동 차감';
    if (submitBtn) { submitBtn.textContent = '매수 반영 및 비중 재계산'; submitBtn.classList.remove('btn-sell-mode'); }
    updateBuyPreview();
  }
}

function updateSellPreview() {
  var box = document.getElementById('sellPreviewBox');
  if (!box) return;
  if (activeTradeSide !== 'SELL') { box.style.display = 'none'; return; }
  var sel = document.getElementById('tradeTicker');
  var h = sel ? state.holdings.find(function(x) { return x.id === sel.value; }) : null;
  if (!h) { box.style.display = 'none'; return; }
  var qty = parseFloat(document.getElementById('tradeQty').value) || 0;
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var sellPrice = isCashSymbol(symU) ? getCashUnitPrice(symU) : (parseFloat(document.getElementById('tradePrice').value) || 0);
  var avgCost = Number(h.avgBuyPrice) || Number(h.price) || 0;
  var fx = Number(state.fxRate) || 1327.73;
  var maxQty = Number(h.qty) || 0;
  var curPrinSell = typeof getHoldingPrincipalKRW === 'function' ? getHoldingPrincipalKRW(h, fx) : Math.round(maxQty * avgCost * (h.currency === 'USD' ? fx : 1));
  var sellRatioPrev = maxQty > 0 ? Math.min(1, qty / maxQty) : 1;
  var reducedPrinPrev = Math.round(curPrinSell * sellRatioPrev);
  var gainKRW = (h.currency === 'USD' && curPrinSell > 0)
    ? (Math.round(sellPrice * qty * fx) - reducedPrinPrev)
    : ((sellPrice - avgCost) * qty * (h.currency === 'USD' ? fx : 1));
  var proceedsUnit = qty * sellPrice;
  var proceedsTxt = proceedsUnit > 0
    ? (h.currency === 'USD'
        ? '$' + proceedsUnit.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' (약 ' + formatKRW(proceedsUnit * fx) + ')'
        : formatKRW(proceedsUnit))
    : '-';
  var isOverQty = qty > maxQty + 1e-9;
  var overWarnHtml = isOverQty
    ? '<div style="color:#b91c1c; font-weight:800; margin-top:2px;">⚠️ 보유 수량(' + maxQty + ')을 초과했습니다. 최대 ' + maxQty + '까지만 매도할 수 있습니다.</div>'
    : '';

  box.style.display = 'block';
  var unitTxt = h.currency === 'USD' ? '평단 $' + avgCost.toFixed(2) + ' → 매도 $' + sellPrice.toFixed(2) : '평단 ' + Math.round(avgCost).toLocaleString('ko-KR') + '원 → 매도 ' + Math.round(sellPrice).toLocaleString('ko-KR') + '원';
  var useCashElSell = document.getElementById('tradeUseCashToggle');
  var useCashSell = !useCashElSell || !!useCashElSell.checked;
  var sellCashLine = !isCashSymbol(symU)
    ? (useCashSell
        ? ('<div>매도 현금 합산 예정: <b style="color:#047857;">' + proceedsTxt + '</b></div>')
        : '<div style="color:#64748b;">매도 현금 합산: <b>미적용</b> (체크 해제 · 외부 출금/수동 관리)</div>')
    : '';
  box.innerHTML =
    '<div>계좌: <b>' + getCleanAccountBadgeText(h) + '</b> · 보유 <b>' + maxQty + '</b> · ' + unitTxt + '</div>' +
    overWarnHtml +
    sellCashLine +
    '<div>예상 실현손익: <b style="color:' + (gainKRW >= 0 ? '#b91c1c' : '#1d4ed8') + ';">' + (gainKRW > 0 ? '+' : '') + formatKRW(gainKRW) + '</b></div>';
}

async function syncMarketData(manualNotify) {
  var btn = document.getElementById('btnSyncMarket');
  var statusEl = document.getElementById('syncStatus');
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = '시세·환율·장외가 동기화 중...';

  try {
    var holdingTickers = (state.holdings || []).map(function(h) {
      return String(h.symbol || h.id || '').trim().toUpperCase();
    }).filter(function(sym) {
      return sym && !isCashSymbol(sym);
    });
    var customTickers = Array.isArray(state.customChartSymbols) ? state.customChartSymbols : [];
    var tickersQuery = Array.from(new Set(holdingTickers.concat(customTickers))).join(',');
    var bioQuery = getUserBioSearchQueryParam();
    var url = '/api/market?tickers=' + encodeURIComponent(tickersQuery) + '&extra=SP500,NQ,ES,YM,RTY,SOX,KOSPI,KOSDAQ,KOSPI_NIGHT,BTC,ETH,GOLD,GOLD_INTL&extended=1' + bioQuery + '&t=' + Date.now();

    var res = await fetch(url, { cache: 'no-store' });
    if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'error'));
    var data = await res.json();
    if (!data || !data.ok) throw new Error('데이터 오류');

    if (typeof data.fxRate === 'number' && data.fxRate > 0) state.fxRate = data.fxRate;
    if (typeof data.jpy100Krw === 'number' && data.jpy100Krw > 0) {
      if (typeof latestJpy100Krw !== 'undefined') latestJpy100Krw = data.jpy100Krw;
      if (typeof renderTopJpy100Display === 'function') renderTopJpy100Display(data.jpy100Krw);
    }
    if (typeof data.goldKrw1g === 'number' && data.goldKrw1g > 0) {
      state.goldKrw1g = data.goldKrw1g;
      state.goldSource = (data.priceSources && data.priceSources.GOLD) || 'KRX 금(1g)';
    }
    if (typeof data.nasdaqDrawdownPct === 'number' && !isNaN(data.nasdaqDrawdownPct)) {
      state.nasdaqDrawdownPct = data.nasdaqDrawdownPct;
    }
    if (typeof data.fearGreed === 'number' && !isNaN(data.fearGreed)) state.fearGreed = data.fearGreed;
    if (typeof data.cryptoFearGreed === 'number' && !isNaN(data.cryptoFearGreed)) state.cryptoFearGreed = data.cryptoFearGreed;
    if (typeof data.krFearGreed === 'number' && !isNaN(data.krFearGreed)) state.krFearGreed = data.krFearGreed;
    if (data.krSentiment && typeof data.krSentiment === 'object') state.krSentiment = data.krSentiment;
    if (data.krFlows && typeof data.krFlows === 'object') state.krFlows = Object.assign({}, state.krFlows || {}, data.krFlows);
    if (data.krMarketMeta && typeof data.krMarketMeta === 'object') state.krMarketMeta = Object.assign({}, state.krMarketMeta || {}, data.krMarketMeta);
    if (typeof data.fxDisparity20Pct === 'number' && !isNaN(data.fxDisparity20Pct)) state.fxDisparity20Pct = data.fxDisparity20Pct;
    if (data.regularPrices) state.regularPrices = Object.assign({}, state.regularPrices || {}, data.regularPrices);
    state.extPrices = (data.prePostPrices && typeof data.prePostPrices === 'object') ? Object.assign({}, data.prePostPrices) : {};
    if (data.priceSources) state.priceSources = Object.assign({}, state.priceSources || {}, data.priceSources);
    if (data.techMeta && typeof data.techMeta === 'object') {
      state.techMeta = Object.assign({}, state.techMeta || {}, data.techMeta);
    }
    if (data.charts) {
      state.charts = Object.assign({}, state.charts || {}, data.charts);
      Object.keys(data.charts).forEach(function(k) {
        if (Array.isArray(data.charts[k]) && data.charts[k].length >= 2 && k.indexOf('CUSTOM_') !== 0) {
          state.charts['CUSTOM_' + k] = data.charts[k];
        }
      });
      if (Array.isArray(state.charts.GOLD) && state.charts.GOLD.length >= 2) {
        state.charts.CUSTOM_GOLD = state.charts.GOLD;
        state.charts.CUSTOM_KRX_GOLD = state.charts.GOLD;
      }
    }
    if (Array.isArray(data.biotechNews)) state.biotechNews = data.biotechNews;

    var derivedGold = getLiveGoldKrw1g();
    if (derivedGold && (!state.goldKrw1g || state.goldKrw1g <= 0)) {
      state.goldKrw1g = derivedGold;
    }

    var priceMap = data.prices || {};
    var extMap = data.prePostPrices || {};
    var divMap = data.dividends || {};
    var nameMap = data.names || {};
    var curMap = data.currencies || {};
    if (data.names && typeof data.names === 'object') {
      state.customChartNames = state.customChartNames || {};
      Object.keys(data.names).forEach(function(nk) {
        if (data.names[nk] && (!state.customChartNames[nk] || state.customChartNames[nk] === nk)) {
          state.customChartNames[nk] = data.names[nk];
        }
      });
    }
    if (data.dividends && typeof data.dividends === 'object') state.dividendMeta = Object.assign({}, state.dividendMeta || {}, data.dividends);
    var fxNow = Number(state.fxRate) || 1327.73;

    (state.holdings || []).forEach(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var baseSym = sym.replace(/\.(KS|KQ)$/i, '');
      if (isCashSymbol(sym)) {
        if (typeof preserveCashHoldingFields === 'function') {
          preserveCashHoldingFields(h, fxNow);
        }
        return;
      }
      if (isPhysicalGoldSymbol(sym)) {
        var gP = getLiveGoldKrw1g();
        if (gP > 0) h.price = gP;
      } else {
        var extP = extMap[sym] || extMap[baseSym] || null;
        var nextP = (typeof extP === 'number' && !isNaN(extP) && extP > 0)
          ? extP
          : (priceMap[sym] || priceMap[baseSym]);
        if (typeof nextP === 'number' && !isNaN(nextP) && nextP > 0) {
          h.price = nextP;
        }
      }

      var fetchedNm = nameMap[sym] || nameMap[baseSym];
      if (fetchedNm && (!h.name || String(h.name).toUpperCase().trim() === sym || String(h.name).toUpperCase().trim() === baseSym)) {
        h.name = fetchedNm;
      }
      var srvIsKrw = (curMap[sym] === 'KRW' || curMap[baseSym] === 'KRW');
      if (typeof repairMismatchedKrwHolding === 'function') {
        repairMismatchedKrwHolding(h, state, srvIsKrw);
      }
      if (!h.divManual) {
        var dInfo = divMap[sym] || divMap[baseSym];
        if (dInfo) {
          if (typeof dInfo.divYield === 'number' && !isNaN(dInfo.divYield) && dInfo.divYield >= 0) h.divYield = dInfo.divYield;
          if (dInfo.divFreq) h.divFreq = dInfo.divFreq;
        }
      }
    });

    if (typeof processScheduledDca === 'function') processScheduledDca(false);
    if (typeof hydrateMissingIndexCharts === 'function') await hydrateMissingIndexCharts(true);

    var now = new Date();
    var label = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    state.lastSync = label;
    if (statusEl) statusEl.textContent = '최근 동기화: ' + label;
    window._suppressLocalEditStamp = true;
    try { saveState(); } finally { window._suppressLocalEditStamp = false; }
    populateTradeSelect();
    renderAll();
    if (manualNotify) showToast('시세·환율·장외가 정보가 업데이트되었습니다');
  } catch (err) {
    if (typeof hydrateMissingIndexCharts === 'function') {
      try { await hydrateMissingIndexCharts(); } catch (e) {}
    }
    renderAll();
    if (statusEl) statusEl.textContent = state.lastSync ? '오프라인 모드 · 마지막 갱신 ' + state.lastSync : '동기화 실패 · 기존 데이터 표시 중';
    if (manualNotify) showToast('동기화 중 오류가 발생했습니다');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function copyReport() {
  var res = getBucketTotals(false), pnlSign = res.totalPnlKRW > 0 ? '+' : '';
  var divInfo = computeDividends(res.grandTotal, res.fx), cgtInfo = computeCapitalGainsTax(), priorities = computeUnifiedPriorities(res, res.grandTotal, res.fx);
  var proj = typeof computeProjectionSeries === 'function' ? computeProjectionSeries(latestPortfolioSnapshot) : { years: state.projYears || 5, points: [] };
  var lastP = proj.points && proj.points[proj.points.length - 1];

  var lines = ['[Portfolio 현황 · 평가 ' + formatKRW(res.grandTotal) + ' / 원금 ' + formatKRW(res.totalPrincipalKRW) + ' (' + pnlSign + res.totalReturnPct.toFixed(2) + '%)]'];
  lines.push('[미국증시 공포·탐욕] ' + getFearGreedLabel(state.fearGreed) + ' · [국장 심리] ' + getFearGreedLabel(state.krFearGreed) + ' · [코인 공탐] ' + getFearGreedLabel(state.cryptoFearGreed));
  if (priorities[0]) {
    var topS = evaluateBuyActionSignal(priorities[0]);
    lines.push('[1순위 시그널] ' + priorities[0].key + ' · ' + topS.badge + (topS.reason ? ' (' + topS.reason + ')' : ''));
  }
  lines.push('[' + divInfo.curMonth + '월 예상 배당금] 세후 ' + formatKRW(divInfo.thisMonthNetKRW) + ' · 세전 ' + formatKRW(divInfo.thisMonthGrossKRW));
  lines.push('[' + cgtInfo.year + '년 예상 양도세(일반계좌 해외)] ' + formatKRW(cgtInfo.estimatedTaxKRW));
  lines.push('');

  state.buckets.forEach(function(b) {
    var v = res.totals[b.key] || 0, rp = res.returnPctTotals[b.key] || 0;
    lines.push('- ' + b.key + ': ' + (res.grandTotal > 0 ? ((v / res.grandTotal) * 100).toFixed(2) : '0.00') + '% (목표 ' + (b.targetPct || 0).toFixed(1) + '%) · 원금 수익률 ' + (rp > 0 ? '+' : '') + rp.toFixed(2) + '% (' + formatKRW(v) + ')');
  });

  var sells = priorities.filter(function(p) { return p.sellRecommend; });
  if (sells.length) {
    lines.push('');
    lines.push('[매도 추천]');
    sells.forEach(function(s) {
      var topSell = s.sellCandidates && s.sellCandidates[0];
      var targetTxt = topSell ? (' · 대상: ' + topSell.name + ' [' + getCleanAccountBadgeText(topSell) + ']') : '';
      lines.push('- ' + s.key + ': ' + s.sellReasons.join(', ') + targetTxt + (s.trimAmountKRW > 0 ? ' · 권장 정리 약 ' + formatKRW(s.trimAmountKRW) : ''));
    });
  }

  if (lastP) {
    lines.push('');
    lines.push('[' + proj.years + '년 예측 · 1단계 월 ' + state.projMonthlyAddMan + '만 → ' + state.projStep2AfterYear + '년 후 월 ' + state.projStep2MonthlyMan + '만]');
    lines.push('- 현재비중 유지: ' + (lastP.curRetPct >= 0 ? '+' : '') + lastP.curRetPct.toFixed(1) + '% (' + Math.round(lastP.curAsset / 10000).toLocaleString('ko-KR') + '만)');
    lines.push('- 목표비중 완성: ' + (lastP.targetRetPct >= 0 ? '+' : '') + lastP.targetRetPct.toFixed(1) + '% (' + Math.round(lastP.targetAsset / 10000).toLocaleString('ko-KR') + '만)');
    lines.push('- 목표+초과비중 리밸런싱: ' + (lastP.hybridRetPct >= 0 ? '+' : '') + lastP.hybridRetPct.toFixed(1) + '% (' + Math.round(lastP.hybridAsset / 10000).toLocaleString('ko-KR') + '만)');
  }

  var text = lines.join('\n'), box = document.getElementById('copyBox');
  box.style.display = 'block'; box.value = text; box.focus(); box.select();
  try { document.execCommand('copy'); } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function() {});
  showToast('요약 텍스트가 복사되었습니다');
}

function copyAiReviewPrompt() {
  var res = getBucketTotals(false);
  var pnlSign = res.totalPnlKRW > 0 ? '+' : '';
  var divInfo = computeDividends(res.grandTotal, res.fx);
  var cgtInfo = computeCapitalGainsTax();
  var priorities = computeUnifiedPriorities(res, res.grandTotal, res.fx);
  var proj = typeof computeProjectionSeries === 'function'
    ? computeProjectionSeries(latestPortfolioSnapshot)
    : { years: state.projYears || 10, points: [] };
  var lastP = proj.points && proj.points[proj.points.length - 1];

  var computedYieldPct = (typeof divInfo.portfolioYieldPct === 'number' && !isNaN(divInfo.portfolioYieldPct) && divInfo.portfolioYieldPct > 0)
    ? divInfo.portfolioYieldPct
    : ((typeof divInfo.yieldPct === 'number' && !isNaN(divInfo.yieldPct) && divInfo.yieldPct > 0)
        ? divInfo.yieldPct
        : (res.grandTotal > 0 ? (((Number(divInfo.annualGrossKRW) || Number(divInfo.annualNetKRW) || 0) / res.grandTotal) * 100) : 0));

  var budgetMan = Number(state.todayBudgetMan);
  var budgetInp = document.getElementById('todayBudget');
  if (budgetInp && !isNaN(parseFloat(budgetInp.value))) budgetMan = parseFloat(budgetInp.value);
  var availableCashKRW = (!isNaN(budgetMan) && budgetMan > 0) ? Math.round(budgetMan * 10000) : 0;

  var isaSt = typeof getIsaLimitStatus === 'function' ? getIsaLimitStatus(res.fx, availableCashKRW) : null;
  var concSt = typeof analyzeUnderlyingConcentration === 'function' ? analyzeUnderlyingConcentration(res.fx) : null;
  var swSt = typeof evaluateGoldNasdaqSwitching === 'function' ? evaluateGoldNasdaqSwitching(res, res.grandTotal, res.fx) : null;
  var recCashSt = typeof computeRecommendedCashAllocation === 'function' ? computeRecommendedCashAllocation(res, res.grandTotal, res.fx) : null;

  var accountTotals = {}, accountCounts = {};
  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var symU = String(h.symbol || h.id || '').toUpperCase().trim();
    var p = isCashSymbol(symU) ? getCashUnitPrice(symU) : (Number(h.price) || 0);
    var acctCat = getHoldingAccountCategory(h);
    var mult = h.currency === 'USD' ? res.fx : 1;
    var val = (Number(h.qty) || 0) * p * mult;
    accountTotals[acctCat] = (accountTotals[acctCat] || 0) + val;
    if (!isCashHoldingItem(h)) accountCounts[acctCat] = (accountCounts[acctCat] || 0) + 1;
  });

  var baseAccounts = ['일반계좌', '중개형 ISA', '연금저축'];
  var extraAccounts = Object.keys(accountTotals).filter(function(k) { return baseAccounts.indexOf(k) === -1; });
  var orderedAccounts = baseAccounts.concat(extraAccounts);

  var accountSummaryParts = orderedAccounts.map(function(acct) {
    var v = accountTotals[acct] || 0;
    var cnt = accountCounts[acct] || 0;
    var isIsa = typeof isIsaAccountName === 'function' ? isIsaAccountName(acct) : (acct.indexOf('ISA') !== -1);
    var initIsaKRW = isIsa ? Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0)) : 0;
    var displayVal = isIsa ? Math.max(v, initIsaKRW) : v;
    if (displayVal <= 0 && cnt === 0) return acct + ' 0원 (미보유/미개설)';
    var share = res.grandTotal > 0 ? ((displayVal / res.grandTotal) * 100).toFixed(1) : '0.0';
    var extraNote = (isIsa && initIsaKRW > v) ? (' · 기준잔고 ' + formatKRW(initIsaKRW)) : '';
    return acct + ' ' + formatKRW(displayVal) + ' (' + share + '%, ' + cnt + '종목' + extraNote + ')';
  });

  var hasGoldHolding = (state.holdings || []).some(function(h) {
    if (!h || (Number(h.qty) || 0) <= 0) return false;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    return (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(sym)) || /금현물|gold/i.test(String(h.name || ''));
  });
  accountSummaryParts.push('KRX금현물계좌 ' + (hasGoldHolding ? '보유중' : '0원/미보유'));

  function fmtUnitPrice(h) {
    if (!h) return '-';
    var symU = String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
    if (isCashSymbol(symU)) return h.currency === 'USD' ? '$1.00' : '1원';
    var p = Number(h.price) || 0;
    return h.currency === 'USD'
      ? '$' + p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : Math.round(p).toLocaleString('ko-KR') + '원';
  }

  var step1Man = Number(state.projMonthlyAddMan || 0);
  var step2AfterYr = Number(state.projStep2AfterYear || 0);
  var step2Man = Number(state.projStep2MonthlyMan || 0);
  var expRatePct = Number(state.projReturnPct || 0);

  var lines = [
    '아래 내 현재 포트폴리오 현황과 버킷별 종목 구성을 보고 다음 5가지를 냉정하고 실전적으로 평가해 줘.',
    '',
    '[운용 원칙]',
    '1. 비중 관리: 목표 비중의 130%(예: 목표 25% 기준 32.5%, 앱 경고선 30%) 초과 시 리밸런싱 경고를 띄우되, 총자산 1,000만 원 미만 초기 구간이거나 손실(-%)·공포 구간에서는 기존 자산 손절매보다 \'신규 적립금 우선 배분(무매도 리밸런싱)\'을 최우선으로 함.',
    '2. 저점 매수: RSI·공포탐욕 기반 저점 우선 분할매수 (단, 버킷을 초월한 동일 기초자산 중복·레버리지 편중 경계).',
    '3. 방어 및 스위칭: 방어 자산(KRX 금현물 등) 목표 비중 우선 확보. 금 비중이 목표의 50% 미만일 때는 하락장 스위칭을 보류하고 적립에 집중하며, 50% 이상 확보 시 나스닥 고점 대비 -15~-20% 하락 구간에서 단계적 스위칭 실행.',
    '4. 절세 배분: 일반계좌(해외직접투자)는 성장주(매매차익, 연 250만 원 공제) 위주, 중개형 ISA·연금저축은 고배당·커버드콜(배당소득세 절세) 위주, 금 현물은 KRX 금현물 계좌 위주로 배치.',
    '',
    '[산식 및 데이터 안내]',
    '- 총평가액(' + formatKRW(res.grandTotal) + ')은 현재 보유 종목 및 현금 평가액 기준이며, 가용 예수금(' + formatKRW(availableCashKRW) + ')은 이번 회차 즉시 투입 예정 금액임.',
    (isaSt ? ('- 중개형 ISA 한도: 보유/초기잔고 ' + formatKRW(isaSt.effectivePrincipalKRW) + ' · 올해 납입 ' + formatKRW(isaSt.annualUsedKRW) + ' (연간 잔여 ' + formatKRW(isaSt.annualRemainingKRW) + ')') : ''),
    (concSt ? ('- 기초자산 중복·레버리지: 나스닥100 실질노출 ' + concSt.nasdaqEffectivePct + '% · 레버리지 비중 ' + concSt.leverageSharePct + '%') : ''),
    (swSt ? ('- 나스닥 낙폭·금 스위칭 기준: 나스닥 낙폭 ' + swSt.drawdownPct.toFixed(1) + '% · 금 목표 절반선 ' + swSt.halfTargetPct.toFixed(1) + '%(' + formatKRW(swSt.halfTargetKRW) + ')') : ''),
    '',
    '[평가 요청 5가지]',
    '1) 버킷별 목표 비중 대비 괴리율 분석 및 초과비중(목표 130% / 30% 기준) 버킷에 대한 \'매도 실행 vs 신규 적립금 희석\' 적합성 판정',
    '2) 버킷을 초월한 기초자산(나스닥100 등) 실질 중복·레버리지 편중도 진단 및 당일 가용 예수금(' + formatKRW(availableCashKRW) + ') 매수 배분 검증',
    '3) 방어 자산(금 현물 등) 현재 달성도 평가 및 스위칭 가동이 가능해지는 최소 확보 기준선(목표의 50% 도달 시점·금액) 제시',
    '4) 계좌별(일반계좌·중개형 ISA·연금저축·금현물계좌) 현재 종목·현금 배치의 세무적 적정성 및 절세 개선점',
    '5) 1단계(월 ' + step1Man + '만 원 적립, ' + step2AfterYr + '년 후 2단계 월 ' + step2Man + '만 원 전환 전까지) 기간 동안 괴리를 줄이고 핵심 비중을 채우기 위한 월별 구체적 액션 플랜',
    '',
    '=== [1. 계좌·자산 총괄] ===',
    '- 총평가액: ' + formatKRW(res.grandTotal) + ' / 총원금: ' + formatKRW(res.totalPrincipalKRW) + ' / 총손익: ' + pnlSign + formatKRW(res.totalPnlKRW) + ' (' + pnlSign + res.totalReturnPct.toFixed(2) + '%)' +
      (res.hasUsdAssets ? (' [순수 주가손익 ' + ((res.totalPricePnlKRW || 0) > 0 ? '+' : '') + formatKRW(res.totalPricePnlKRW || 0) + ' · 누적 환차손익 ' + ((res.totalFxPnlKRW || 0) > 0 ? '+' : '') + formatKRW(res.totalFxPnlKRW || 0) + ']') : ''),
    '- 계좌별 현황: ' + accountSummaryParts.join(' · '),
    '- 환율 기준: USD/KRW ' + Number(state.fxRate || 1327.73).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '원',
    '- 시장 심리: 미국 공포·탐욕 ' + getFearGreedLabel(state.fearGreed) + ' · 국장 심리 ' + getFearGreedLabel(state.krFearGreed) + ' · 코인 공탐 ' + getFearGreedLabel(state.cryptoFearGreed) + ' · 투자금 재원: ' + (state.budgetSourceMode === 'NEW' ? '외부 신규 입금' : '보유 현금 투입'),
    (recCashSt ? ('- 현금 비중 점검: 실제 ' + recCashSt.actualPct.toFixed(1) + '%(' + formatKRW(recCashSt.actualCashKRW) + ') vs 추천 ' + recCashSt.recPct.toFixed(1) + '%(' + formatKRW(recCashSt.recAmountKRW) + ')') : ''),
    '- 배당 전망·실적: ' + divInfo.curMonth + '월 세후 ' + formatSplitCurrencyLine(divInfo.thisMonthNetKRWOnly, divInfo.thisMonthNetUSDOnly) + ' (총 ' + formatKRW(divInfo.thisMonthNetKRW) + ') / 연간 예상 세후 ' + formatKRW(divInfo.annualNetKRW) + ' (연배당률 ' + computedYieldPct.toFixed(2) + '%, 절세 계좌 연간 절세액 ' + formatKRW(divInfo.annualTaxSavedKRW || 0) + ') / 올해 실제 수령 누적 ' + formatSplitCurrencyLine(divInfo.receivedYearKRWOnly, divInfo.receivedYearUSDOnly) + ' (총 ' + formatKRW(divInfo.receivedYearKRW || 0) + ')',
    '- 세금 전망: ' + cgtInfo.year + '년 예상 양도세(일반계좌 해외주식) ' + formatKRW(cgtInfo.estimatedTaxKRW) + ' (매도기준 +' + (state.sellReturnThreshold || 25) + '%)',
    '',
    '=== [2. 버킷별 현황 및 보유 종목] ==='
  ].filter(Boolean);

  (state.buckets || []).forEach(function(b) {
    var bVal = (res.totals && res.totals[b.key]) || 0;
    var bPrin = (res.principalTotals && res.principalTotals[b.key]) || 0;
    var bRet = (res.returnPctTotals && res.returnPctTotals[b.key]) || 0;
    var bPct = res.grandTotal > 0 ? (bVal / res.grandTotal) * 100 : 0;
    var tPct = typeof b.targetPct === 'number' ? b.targetPct : 0;
    var gapPct = bPct - tPct;
    lines.push('■ 버킷: ' + b.key + ' | 현재 ' + bPct.toFixed(1) + '% (목표 ' + tPct.toFixed(1) + '%, 괴리 ' + (gapPct > 0 ? '+' : '') + gapPct.toFixed(1) + '%p) | 평가 ' + formatKRW(bVal) + ' (원금 ' + formatKRW(bPrin) + ', ' + (bRet > 0 ? '+' : '') + bRet.toFixed(1) + '%)');
    var bucketHoldings = (state.holdings || []).filter(function(h) { return h && h.bucket === b.key; });
    if (!bucketHoldings.length) {
      lines.push('   └ (보유 종목 없음)');
    } else {
      bucketHoldings.forEach(function(h) {
        var sym = String(h.symbol || h.id || '').toUpperCase().trim();
        var p = isCashSymbol(sym) ? getCashUnitPrice(sym) : (Number(h.price) || 0);
        var mult = h.currency === 'USD' ? res.fx : 1;
        var hVal = (Number(h.qty) || 0) * p * mult;
        var hPrin = typeof getHoldingPrincipalKRW === 'function' ? getHoldingPrincipalKRW(h, res.fx) : hVal;
        var hRet = hPrin > 0 ? ((hVal - hPrin) / hPrin) * 100 : 0;
        lines.push('   └ ' + (h.name || sym) + ' [' + getCleanAccountBadgeText(h) + '] · ' + (Number(h.qty) || 0) + getHoldingUnitLabel(h) + ' · 단가 ' + fmtUnitPrice(h) + ' · 평가 ' + formatKRW(hVal) + ' · 수익 ' + (hRet > 0 ? '+' : '') + hRet.toFixed(1) + '%');
      });
    }
  });

  if (lastP) {
    lines.push(
      '',
      '=== [3. 장기 적립 예측 (' + proj.years + '년 · 연 기대수익률 ' + expRatePct.toFixed(1) + '%)] ===',
      '- 현재비중 유지: ' + (lastP.curRetPct >= 0 ? '+' : '') + lastP.curRetPct.toFixed(1) + '% (' + Math.round(lastP.curAsset / 10000).toLocaleString('ko-KR') + '만)',
      '- 목표비중 완성: ' + (lastP.targetRetPct >= 0 ? '+' : '') + lastP.targetRetPct.toFixed(1) + '% (' + Math.round(lastP.targetAsset / 10000).toLocaleString('ko-KR') + '만)',
      '- 목표+초과비중 리밸런싱: ' + (lastP.hybridRetPct >= 0 ? '+' : '') + lastP.hybridRetPct.toFixed(1) + '% (' + Math.round(lastP.hybridAsset / 10000).toLocaleString('ko-KR') + '만)'
    );
  }

  var text = lines.join('\n'), box = document.getElementById('copyBox');
  if (box) { box.style.display = 'block'; box.value = text; box.focus(); box.select(); }
  try { document.execCommand('copy'); } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function() {});
  showToast('AI 평가 질문 프롬프트가 복사되었습니다');
}

function exportBackupJson() {
  var box = document.getElementById('backupJsonBox');
  if (!box) return;
  var raw = JSON.stringify(state);
  box.value = raw; box.focus(); box.select();
  try { document.execCommand('copy'); } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(raw).catch(function() {});
  showToast('백업 코드가 복사되었습니다');
}

function importBackupJson() {
  var box = document.getElementById('backupJsonBox');
  if (!box || !box.value.trim()) { showToast('복원할 백업 코드를 붙여넣어 주세요'); return; }
  try {
    var parsed = JSON.parse(box.value.trim());
    if (!parsed || !Array.isArray(parsed.holdings)) { showToast('올바른 백업 코드가 아닙니다'); return; }
    state = parsed;
    ensureBucketsAndIndicators(state); saveState(); populateBucketSelect(); populateTradeSelect(); renderAll();
    showToast('데이터 복원이 완료되었습니다');
  } catch (e) { showToast('백업 코드 형식을 확인해 주세요'); }
}

function downloadBackupJsonFile() {
  try {
    var raw = JSON.stringify(state, null, 2);
    var blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var today = typeof getTodayDateStr === 'function' ? getTodayDateStr() : new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = 'portfolio-backup-' + today + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    showToast('백업 파일(.json)이 저장되었습니다');
  } catch (e) {
    showToast('파일 저장 중 오류가 발생했습니다');
  }
}

function handleBackupJsonFileSelected(file) {
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(evt) {
    try {
      var parsed = JSON.parse(String(evt.target.result || ''));
      if (!parsed || !Array.isArray(parsed.holdings)) {
        showToast('올바른 포트폴리오 백업 파일이 아닙니다');
        return;
      }
      state = parsed;
      ensureBucketsAndIndicators(state);
      saveState();
      populateBucketSelect();
      populateTradeSelect();
      renderAll();
      showToast('백업 파일에서 데이터가 복원되었습니다');
    } catch (err) {
      showToast('JSON 파일 형식을 확인해 주세요');
    }
  };
  reader.readAsText(file, 'UTF-8');
}


var REMOTE_SYNC_KEY_STORAGE = 'quant_rebalancer_remote_sync_key_v1';
var REMOTE_SYNC_LAST_STORAGE = 'quant_rebalancer_remote_sync_last_v1';
var REMOTE_AUTO_SYNC_STORAGE = 'quant_rebalancer_remote_auto_sync_v1';
var REMOTE_LAST_PUSHED_SIG_STORAGE = 'quant_rebalancer_remote_last_pushed_sig_v1';
var REMOTE_LAST_APPLIED_AT_STORAGE = 'quant_rebalancer_remote_last_applied_at_v1';
var REMOTE_SYNC_STORAGE_MODE = 'quant_rebalancer_remote_storage_mode_v1';

var _remoteAutoPushTimer = null;
var _remoteSyncInFlight = false;
var _remoteLastAutoPullMs = 0;

function isRemoteAutoSyncEnabled() {
  var chk = document.getElementById('remoteAutoSyncToggle');
  if (chk) return !!chk.checked;
  try {
    var raw = localStorage.getItem(REMOTE_AUTO_SYNC_STORAGE);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch (e) {
    return true;
  }
}

function setRemoteAutoSyncEnabled(enabled) {
  var flag = !!enabled;
  try { localStorage.setItem(REMOTE_AUTO_SYNC_STORAGE, flag ? '1' : '0'); } catch (e) {}
  var chk = document.getElementById('remoteAutoSyncToggle');
  if (chk && chk.checked !== flag) chk.checked = flag;
}

function getSavedRemoteSyncKey() {
  var inp = document.getElementById('remoteSyncKeyInput');
  if (inp && String(inp.value || '').trim()) return String(inp.value).trim();
  try {
    return String(localStorage.getItem(REMOTE_SYNC_KEY_STORAGE) || '').trim();
  } catch (e) {
    return '';
  }
}

function saveRemoteSyncKeyToLocal(keyStr) {
  var clean = String(keyStr || '').trim();
  try {
    if (clean) localStorage.setItem(REMOTE_SYNC_KEY_STORAGE, clean);
    else localStorage.removeItem(REMOTE_SYNC_KEY_STORAGE);
  } catch (e) {}
}

function hasMeaningfulPortfolioData(obj) {
  if (!obj || typeof obj !== 'object') return false;
  var hasH = Array.isArray(obj.holdings) && obj.holdings.some(function(h) { return h && (Number(h.qty) > 0 || h.symbol); });
  var hasL = Array.isArray(obj.logs) && obj.logs.length > 0;
  var hasD = Array.isArray(obj.dcaRules) && obj.dcaRules.length > 0;
  var hasDiv = Array.isArray(obj.dividendLogs) && obj.dividendLogs.length > 0;
  return hasH || hasL || hasD || hasDiv;
}

function buildCompactSyncPayload() {
  ensureBucketsAndIndicators(state);
  return {
    fxRate: state.fxRate,
    divTaxRate: state.divTaxRate,
    fearGreed: state.fearGreed,
    cryptoFearGreed: state.cryptoFearGreed,
    krFearGreed: state.krFearGreed,
    sellReturnThreshold: state.sellReturnThreshold,
    stopLossThreshold: state.stopLossThreshold,
    todayBudgetMan: state.todayBudgetMan,
    budgetSourceMode: state.budgetSourceMode,
    isaInitialBalanceKRW: state.isaInitialBalanceKRW,
    isaAnnualUsedKRW: state.isaAnnualUsedKRW,
    isaAnnualYear: state.isaAnnualYear,
    nasdaqDrawdownPct: state.nasdaqDrawdownPct,
    projYears: state.projYears,
    projReturnPct: state.projReturnPct,
    projRateManual: !!state.projRateManual,
    projRealValueMode: !!state.projRealValueMode,
    projMonthlyAddMan: state.projMonthlyAddMan,
    projStep2AfterYear: state.projStep2AfterYear,
    projStep2MonthlyMan: state.projStep2MonthlyMan,
    goldKrw1g: state.goldKrw1g,
    goldSource: state.goldSource,
    customChartSymbols: Array.isArray(state.customChartSymbols) ? state.customChartSymbols : [],
    customChartNames: state.customChartNames || {},
    dailyHistory: Array.isArray(state.dailyHistory) ? state.dailyHistory.slice(-180) : [],
    dcaRules: Array.isArray(state.dcaRules) ? state.dcaRules : [],
    buckets: Array.isArray(state.buckets) ? state.buckets : [],
    holdings: Array.isArray(state.holdings) ? state.holdings : [],
    indicators: state.indicators || {},
    logs: Array.isArray(state.logs) ? state.logs : [],
    dividendLogs: Array.isArray(state.dividendLogs) ? state.dividendLogs : [],
    dividendMeta: state.dividendMeta || {},
    updatedAt: new Date().toISOString()
  };
}

function getSyncContentSignature(payloadObj) {
  if (!payloadObj || typeof payloadObj !== 'object') return '';
  var clone = Object.assign({}, payloadObj);
  delete clone.updatedAt;
  delete clone.syncedAt;
  try {
    return JSON.stringify(clone);
  } catch (e) {
    return '';
  }
}

function renderRemoteSyncStatusUi(statusLabel, detailText, isConnected, storageMode) {
  var badge = document.getElementById('remoteSyncStatusBadge');
  var meta = document.getElementById('remoteSyncMetaText');
  var topPill = document.getElementById('topCloudSyncPill');
  var mode = storageMode || '';
  if (!mode) {
    try { mode = String(localStorage.getItem(REMOTE_SYNC_STORAGE_MODE) || ''); } catch (e) {}
  } else {
    try { localStorage.setItem(REMOTE_SYNC_STORAGE_MODE, mode); } catch (e) {}
  }
  var isMem = !!isConnected && mode === 'memory';
  if (badge) {
    badge.textContent = statusLabel || '대기';
    badge.style.color = isMem ? '#b45309' : (isConnected ? '#047857' : '#64748b');
  }
  if (topPill) {
    var isErr = String(statusLabel || '').indexOf('오류') !== -1 || String(statusLabel || '').indexOf('충돌') !== -1;
    var shortTxt = isErr
      ? (String(statusLabel || '').indexOf('충돌') !== -1 ? '☁ 충돌보호' : '☁ 오류')
      : (isConnected ? (isMem ? '☁ 임시메모리' : (isRemoteAutoSyncEnabled() ? '☁ 자동동기화' : '☁ 연결됨')) : '☁ 미연결');
    topPill.textContent = shortTxt;
    topPill.classList.toggle('is-connected', !!isConnected && !isErr && !isMem);
    topPill.classList.toggle('is-memory', isMem && !isErr);
    topPill.classList.toggle('is-error', isErr);
  }
  if (meta && detailText) {
    meta.textContent = detailText;
  }
}

function consumeSyncKeyFromUrlIfPresent() {
  try {
    var extractedKey = '';
    var hashStr = String(window.location.hash || '');
    var mHash = hashStr.match(/synckey=([^&]+)/i);
    if (mHash && mHash[1]) extractedKey = decodeURIComponent(mHash[1]).trim();

    if (!extractedKey && window.location.search) {
      var params = new URLSearchParams(window.location.search);
      var qKey = params.get('synckey');
      if (qKey) extractedKey = String(qKey).trim();
    }

    if (extractedKey && extractedKey.length >= 8) {
      saveRemoteSyncKeyToLocal(extractedKey);
      setRemoteAutoSyncEnabled(true);
      var inp = document.getElementById('remoteSyncKeyInput');
      if (inp) inp.value = extractedKey;
      if (window.history && typeof window.history.replaceState === 'function') {
        var cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState(null, '', cleanUrl);
      }
      return extractedKey;
    }
  } catch (e) {}
  return '';
}

function copyTextToClipboardSafe(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function() { return true; }).catch(function() {
      return fallbackCopyText(text);
    });
  }
  return Promise.resolve(fallbackCopyText(text));
}

function fallbackCopyText(text) {
  try {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) {
    return false;
  }
}

function initRemoteSyncUi() {
  setRemoteAutoSyncEnabled(isRemoteAutoSyncEnabled());
  var inp = document.getElementById('remoteSyncKeyInput');
  var savedKey = '';
  try { savedKey = String(localStorage.getItem(REMOTE_SYNC_KEY_STORAGE) || '').trim(); } catch (e) {}
  if (inp && savedKey && !inp.value) inp.value = savedKey;

  var lastMeta = '';
  try { lastMeta = String(localStorage.getItem(REMOTE_SYNC_LAST_STORAGE) || '').trim(); } catch (e) {}
  if (savedKey) {
    renderRemoteSyncStatusUi(
      isRemoteAutoSyncEnabled() ? '자동 동기화 활성' : '키 설정됨',
      lastMeta || '전용 키가 저장되었습니다. 데이터 변경 시 자동 올리기 및 기기 복귀 시 불러오기가 동작합니다.',
      true
    );
  } else {
    renderRemoteSyncStatusUi('미연결', '차트·뉴스 캐시를 제외한 핵심 자산/버킷/체결/적립/ISA/추이 데이터를 전용 키로 주고받습니다.', false);
  }
}

function generateRandomSyncKey() {
  var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  var out = 'sync_';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    var arr = new Uint8Array(24);
    crypto.getRandomValues(arr);
    for (var i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
  } else {
    for (var j = 0; j < 24; j++) out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

async function pushPortfolioToRemoteSync(options) {
  var opts = options || {};
  var isSilent = !!opts.silent;
  var key = getSavedRemoteSyncKey();
  if (!key || key.length < 8) {
    if (!isSilent) showToast('8자 이상의 전용 키를 입력해 주세요');
    return false;
  }
  saveRemoteSyncKeyToLocal(key);

  var payload = buildCompactSyncPayload();
  var sig = getSyncContentSignature(payload);
  var lastSig = '';
  try { lastSig = String(localStorage.getItem(REMOTE_LAST_PUSHED_SIG_STORAGE) || ''); } catch (e) {}

  if (isSilent && sig && sig === lastSig) {
    return true;
  }
  if (isSilent && !hasMeaningfulPortfolioData(payload)) {
    return false;
  }
  if (_remoteSyncInFlight) return false;
  _remoteSyncInFlight = true;

  var btnPush = document.getElementById('btnPushRemoteSync');
  if (btnPush && !isSilent) btnPush.disabled = true;
  if (!isSilent) {
    renderRemoteSyncStatusUi('업로드 중...', '클라우드에 포트폴리오 데이터를 저장하는 중입니다.', true);
  }

  var baseUpdatedAt = '';
  try { baseUpdatedAt = String(localStorage.getItem(REMOTE_LAST_APPLIED_AT_STORAGE) || ''); } catch (e) {}

  try {
    var res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        key: key,
        updatedAt: payload.updatedAt,
        baseUpdatedAt: baseUpdatedAt,
        forceOverwrite: !!opts.forceOverwrite,
        payload: payload
      })
    });
    var data = await res.json();
    if (res.status === 409 && data && data.conflict && data.payload) {
      var remoteMs = Date.parse(String(data.updatedAt || '')) || 0;
      var localMs = Date.parse(String((state && state.localEditedAt) || payload.updatedAt || '')) || 0;
      var remoteFmt = remoteMs > 0 ? new Date(remoteMs).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '최신';
      var localFmt = localMs > 0 ? new Date(localMs).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '현재';
      window._pendingRemoteSyncData = {
        remote: data.payload,
        updatedAt: data.updatedAt || '',
        remoteSig: getSyncContentSignature(data.payload)
      };
      renderRemoteSyncStatusUi('충돌 감지 · 보호됨', '클라우드에 다른 기기의 최신 데이터(' + remoteFmt + ')가 있어 자동 덮어쓰기를 차단했습니다.', true, data.storage);
      var cModal = document.getElementById('syncConflictModal');
      var cBody = document.getElementById('syncConflictModalBody');
      if (cModal && cBody) {
        cBody.innerHTML =
          '클라우드에 다른 기기에서 먼저 저장한 최신 데이터가 있어 덮어쓰기를 보류했습니다.<br><br>' +
          '• <b>현재 기기 수정 시각:</b> ' + localFmt + '<br>' +
          '• <b>클라우드 저장 시각:</b> ' + remoteFmt + '<br><br>' +
          '어느 쪽 데이터로 맞출지 선택해 주세요.';
        cModal.classList.add('is-open');
      }
      return false;
    }
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || ('HTTP ' + res.status));
    }
    var now = new Date();
    var stamp = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    var storeTag = data.storage === 'supabase' ? 'Supabase 영구DB' : '서버 임시메모리 · 영구보관은 Supabase 연동 권장';
    var infoLine = (isSilent ? '자동 업로드: ' : '마지막 업로드: ') + stamp + ' (' + storeTag + ')';
    try {
      localStorage.setItem(REMOTE_SYNC_LAST_STORAGE, infoLine);
      if (sig) localStorage.setItem(REMOTE_LAST_PUSHED_SIG_STORAGE, sig);
      if (data.updatedAt) localStorage.setItem(REMOTE_LAST_APPLIED_AT_STORAGE, String(data.updatedAt));
    } catch (e) {}
    renderRemoteSyncStatusUi(isRemoteAutoSyncEnabled() ? '자동 동기화 활성' : '연결됨', infoLine, true, data.storage);
    if (!isSilent) showToast('클라우드에 포트폴리오가 저장되었습니다');
    return true;
  } catch (err) {
    if (!isSilent) {
      renderRemoteSyncStatusUi('오류', '업로드 실패: ' + (err && err.message ? err.message : '네트워크 오류'), false);
      showToast('동기화 업로드 실패: ' + (err && err.message ? err.message : '오류'));
    }
    return false;
  } finally {
    _remoteSyncInFlight = false;
    if (btnPush && !isSilent) btnPush.disabled = false;
  }
}

async function pullPortfolioFromRemoteSync(options) {
  var opts = options || {};
  var isSilent = !!opts.silent;
  var key = getSavedRemoteSyncKey();
  if (!key || key.length < 8) {
    if (!isSilent) showToast('8자 이상의 전용 키를 입력해 주세요');
    return false;
  }
  saveRemoteSyncKeyToLocal(key);
  if (_remoteSyncInFlight) return false;
  _remoteSyncInFlight = true;

  var btnPull = document.getElementById('btnPullRemoteSync');
  if (btnPull && !isSilent) btnPull.disabled = true;
  if (!isSilent) {
    renderRemoteSyncStatusUi('불러오는 중...', '클라우드에서 최신 데이터를 내려받는 중입니다.', true);
  }

  try {
    var res = await fetch('/api/sync?key=' + encodeURIComponent(key) + '&t=' + Date.now(), { cache: 'no-store' });
    var data = await res.json();
    if (!res.ok || !data || !data.ok || !data.payload) {
      throw new Error((data && data.error) || ('HTTP ' + res.status));
    }

    var remote = data.payload;
    var remoteSig = getSyncContentSignature(remote);
    var localSig = getSyncContentSignature(buildCompactSyncPayload());
    var remoteUpdatedMs = Date.parse(String(data.updatedAt || remote.updatedAt || '')) || 0;
    var lastAppliedMs = 0;
    try {
      lastAppliedMs = Date.parse(String(localStorage.getItem(REMOTE_LAST_APPLIED_AT_STORAGE) || '')) || 0;
    } catch (e) {}

    if (isSilent && remoteSig && remoteSig === localSig) {
      try {
        if (data.updatedAt) localStorage.setItem(REMOTE_LAST_APPLIED_AT_STORAGE, String(data.updatedAt));
      } catch (e) {}
      return false;
    }

    if (isSilent && remoteUpdatedMs > 0 && lastAppliedMs > 0 && remoteUpdatedMs <= lastAppliedMs) {
      return false;
    }

    var localEditedMs = Date.parse(String((state && state.localEditedAt) || '')) || 0;
    var hasLocalUnsyncedEdits =
      hasMeaningfulPortfolioData(state) &&
      localEditedMs > 0 &&
      (lastAppliedMs === 0 || localEditedMs > lastAppliedMs + 2000) &&
      remoteSig !== localSig;

    if (hasLocalUnsyncedEdits && !opts.forceOverwrite) {
      var localFmt = new Date(localEditedMs).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      var remoteFmt = remoteUpdatedMs > 0
        ? new Date(remoteUpdatedMs).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
        : '알 수 없음';
      window._pendingRemoteSyncData = {
        remote: remote,
        updatedAt: data.updatedAt || remote.updatedAt || '',
        remoteSig: remoteSig
      };
      renderRemoteSyncStatusUi('충돌 감지 · 보호됨', '내 기기 수정(' + localFmt + ')과 클라우드(' + remoteFmt + ')가 달라 자동 덮어쓰기를 보류했습니다.', true);
      var cModal = document.getElementById('syncConflictModal');
      var cBody = document.getElementById('syncConflictModalBody');
      if (cModal && cBody) {
        cBody.innerHTML =
          '현재 기기에서 아직 클라우드에 올라가지 않은 수정 내역이 있습니다.<br><br>' +
          '• <b>현재 기기 마지막 수정:</b> ' + localFmt + '<br>' +
          '• <b>클라우드 저장 시각:</b> ' + remoteFmt + '<br><br>' +
          '어느 쪽 데이터로 맞출지 선택해 주세요.';
        cModal.classList.add('is-open');
      }
      return false;
    }

    var merged = Object.assign({}, state, remote, {
      charts: state.charts || {},
      techMeta: state.techMeta || {},
      biotechNews: Array.isArray(state.biotechNews) ? state.biotechNews : []
    });
    var normalized = typeof normalizeLoadedSnapshot === 'function' ? normalizeLoadedSnapshot(merged) : merged;
    if (!normalized || !Array.isArray(normalized.holdings)) {
      throw new Error('원격 데이터 형식이 올바르지 않습니다.');
    }

    state = normalized;
    if (data.updatedAt || remote.updatedAt) {
      state.localEditedAt = String(data.updatedAt || remote.updatedAt);
    }
    ensureBucketsAndIndicators(state);
    window._suppressLocalEditStamp = true;
    try { saveState(); } finally { window._suppressLocalEditStamp = false; }
    populateBucketSelect();
    populateTradeSelect();
    renderAll();

    var now = new Date();
    var stamp = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    var infoLine = (isSilent ? '자동 불러오기: ' : '마지막 불러오기: ') + stamp + (data.updatedAt ? (' (원격 갱신 ' + String(data.updatedAt).slice(0, 16).replace('T', ' ') + ')') : '');
    try {
      localStorage.setItem(REMOTE_SYNC_LAST_STORAGE, infoLine);
      if (remoteSig) localStorage.setItem(REMOTE_LAST_PUSHED_SIG_STORAGE, remoteSig);
      if (data.updatedAt) localStorage.setItem(REMOTE_LAST_APPLIED_AT_STORAGE, String(data.updatedAt));
    } catch (e) {}
    renderRemoteSyncStatusUi(isRemoteAutoSyncEnabled() ? '자동 동기화 활성' : '동기화 완료', infoLine, true, data.storage);
    if (!isSilent) showToast('클라우드에서 포트폴리오를 불러왔습니다');
    return true;
  } catch (err) {
    if (!isSilent) {
      renderRemoteSyncStatusUi('오류', '불러오기 실패: ' + (err && err.message ? err.message : '데이터 없음'), false);
      showToast('불러오기 실패: ' + (err && err.message ? err.message : '오류'));
    }
    return false;
  } finally {
    _remoteSyncInFlight = false;
    if (btnPull && !isSilent) btnPull.disabled = false;
  }
}

function scheduleAutoRemotePush(delayMs) {
  if (!isRemoteAutoSyncEnabled()) return;
  var key = getSavedRemoteSyncKey();
  if (!key || key.length < 8) return;
  if (_remoteAutoPushTimer) clearTimeout(_remoteAutoPushTimer);
  _remoteAutoPushTimer = setTimeout(function() {
    _remoteAutoPushTimer = null;
    pushPortfolioToRemoteSync({ silent: true });
  }, typeof delayMs === 'number' ? delayMs : 2200);
}

function triggerAutoRemotePullIfDue() {
  if (!isRemoteAutoSyncEnabled()) return;
  var key = getSavedRemoteSyncKey();
  if (!key || key.length < 8) return;
  var nowMs = Date.now();
  if (nowMs - _remoteLastAutoPullMs < 15000) return;
  _remoteLastAutoPullMs = nowMs;
  pullPortfolioFromRemoteSync({ silent: true });
}

document.addEventListener('DOMContentLoaded', function() {
  var importedUrlSyncKey = consumeSyncKeyFromUrlIfPresent();
  initRemoteSyncUi();
  if (importedUrlSyncKey) {
    showToast('링크의 전용 키가 자동 연결되었습니다 · 클라우드 불러오는 중...');
    setTimeout(function() { pullPortfolioFromRemoteSync({ silent: false }); }, 250);
  }
  var topCloudPill = document.getElementById('topCloudSyncPill');
  if (topCloudPill) {
    topCloudPill.addEventListener('click', function() {
      var rSync = document.getElementById('radio-sync');
      if (rSync) rSync.checked = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  var syncKeyInp = document.getElementById('remoteSyncKeyInput');
  if (syncKeyInp) {
    syncKeyInp.addEventListener('change', function() {
      saveRemoteSyncKeyToLocal(this.value);
      initRemoteSyncUi();
      if (isRemoteAutoSyncEnabled() && String(this.value || '').trim().length >= 8) {
        pullPortfolioFromRemoteSync({ silent: true });
      }
    });
  }
  var autoSyncChk = document.getElementById('remoteAutoSyncToggle');
  if (autoSyncChk) {
    autoSyncChk.addEventListener('change', function() {
      setRemoteAutoSyncEnabled(this.checked);
      initRemoteSyncUi();
      if (this.checked) {
        triggerAutoRemotePullIfDue();
        showToast('자동 동기화가 켜졌습니다');
      } else {
        showToast('자동 동기화가 꺼졌습니다 (수동 버튼 사용)');
      }
    });
  }
  var btnToggleKeyVis = document.getElementById('btnToggleSyncKeyVis');
  if (btnToggleKeyVis && syncKeyInp) {
    btnToggleKeyVis.addEventListener('click', function() {
      var isPwd = syncKeyInp.type === 'password';
      syncKeyInp.type = isPwd ? 'text' : 'password';
      btnToggleKeyVis.textContent = isPwd ? '숨김' : '표시';
    });
  }
  var btnGenKey = document.getElementById('btnGenSyncKey');
  if (btnGenKey && syncKeyInp) {
    btnGenKey.addEventListener('click', function() {
      var newKey = generateRandomSyncKey();
      syncKeyInp.type = 'text';
      syncKeyInp.value = newKey;
      saveRemoteSyncKeyToLocal(newKey);
      if (btnToggleKeyVis) btnToggleKeyVis.textContent = '숨김';
      renderRemoteSyncStatusUi('새 키 생성됨', '생성된 전용 키를 다른 기기에도 동일하게 입력하면 자동 동기화가 연결됩니다.', true);
      showToast('새 전용 키가 생성되어 이 기기에 저장되었습니다');
      scheduleAutoRemotePush(400);
    });
  }
  var btnCopyKey = document.getElementById('btnCopySyncKey');
  if (btnCopyKey) {
    btnCopyKey.addEventListener('click', function() {
      var k = getSavedRemoteSyncKey();
      if (!k || k.length < 8) { showToast('먼저 8자 이상의 전용 키를 입력하거나 생성해 주세요'); return; }
      copyTextToClipboardSafe(k).then(function() { showToast('전용 키가 클립보드에 복사되었습니다'); });
    });
  }
  var btnCopyLink = document.getElementById('btnCopySyncLink');
  if (btnCopyLink) {
    btnCopyLink.addEventListener('click', function() {
      var k = getSavedRemoteSyncKey();
      if (!k || k.length < 8) { showToast('먼저 8자 이상의 전용 키를 입력하거나 생성해 주세요'); return; }
      saveRemoteSyncKeyToLocal(k);
      var linkUrl = window.location.origin + window.location.pathname + '#synckey=' + encodeURIComponent(k);
      copyTextToClipboardSafe(linkUrl).then(function() {
        showToast('연결 링크 복사 완료 · 모바일에서 열면 전용 키가 자동 적용됩니다');
      });
    });
  }
  var btnPushSync = document.getElementById('btnPushRemoteSync');
  if (btnPushSync) btnPushSync.addEventListener('click', function() { pushPortfolioToRemoteSync({ silent: false }); });
  var btnPullSync = document.getElementById('btnPullRemoteSync');
  if (btnPullSync) btnPullSync.addEventListener('click', function() { pullPortfolioFromRemoteSync({ silent: false }); });

  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible') {
      triggerAutoRemotePullIfDue();
    }
  });
  window.addEventListener('focus', function() {
    triggerAutoRemotePullIfDue();
  });

  if (typeof window !== 'undefined' && typeof saveState === 'function' && !window._quantAutoSyncWrappedSaveState) {
    var origSaveState = saveState;
    window._quantAutoSyncWrappedSaveState = true;
    saveState = function() {
      var ret = origSaveState.apply(this, arguments);
      scheduleAutoRemotePush(2200);
      return ret;
    };
  }

  document.getElementById('btnSyncMarket').addEventListener('click', function() { syncMarketData(true); });
  document.getElementById('divTaxRate').addEventListener('change', function() { saveState(); renderAll(); });

  var divChartEl = document.getElementById('dividendCalendarChart');
  if (divChartEl) {
    divChartEl.addEventListener('click', function(e) {
      var col = e.target.closest('[data-divmonth]');
      if (!col) return;
      var m = parseInt(col.getAttribute('data-divmonth'), 10);
      if (!isNaN(m) && typeof selectDividendMonth === 'function') {
        selectDividendMonth(m);
      }
    });
  }
  var divDetailEl = document.getElementById('dividendDetailBox');
  if (divDetailEl) {
    divDetailEl.addEventListener('click', function(e) {
      var resetBtn = e.target.closest('[data-resetdivmonth]');
      if (resetBtn) {
        if (typeof selectDividendMonth === 'function') selectDividendMonth(null);
        return;
      }
      var batchBtn = e.target.closest('[data-batchdiv]');
      if (batchBtn) {
        var chkB = document.getElementById('divAddToCashChk');
        var addCashB = chkB ? !!chkB.checked : true;
        if (typeof receiveSelectedMonthDividendsBatch === 'function') receiveSelectedMonthDividendsBatch(addCashB);
        return;
      }
      var addBtn = e.target.closest('[data-adddivlog]');
      if (addBtn) {
        var selEl = document.getElementById('divReceiveTicker');
        var curEl = document.getElementById('divReceiveCurrency');
        var amtEl = document.getElementById('divReceiveAmount');
        var chkEl = document.getElementById('divAddToCashChk');
        var hId = selEl ? selEl.value : '';
        var curVal = curEl ? curEl.value : 'KRW';
        var amtVal = amtEl ? parseFloat(amtEl.value) : 0;
        var addCash = chkEl ? !!chkEl.checked : true;
        if (typeof recordDividendReceipt === 'function') recordDividendReceipt(hId, amtVal, curVal, addCash, '');
        return;
      }
      var delBtn = e.target.closest('[data-deldivlog]');
      if (delBtn) {
        if (typeof deleteDividendLog === 'function') deleteDividendLog(Number(delBtn.getAttribute('data-deldivlog')));
      }
    });
  }
  if (divDetailEl) {
    divDetailEl.addEventListener('change', function(e) {
      if (e.target && (e.target.id === 'divReceiveTicker' || e.target.id === 'divReceiveCurrency')) {
        if (typeof syncDivReceiveFormInputs === 'function') syncDivReceiveFormInputs();
      }
    });
  }
  document.getElementById('todayBudget').addEventListener('input', function() {
    var v = parseFloat(this.value);
    state.todayBudgetMan = (!isNaN(v) && v >= 0) ? v : 0;
    saveState();
    renderAll();
  });

  function handleAnnualIsaInput(rawVal) {
    var v = parseFloat(rawVal);
    var cleanWon = (!isNaN(v) && v >= 0) ? Math.round(v) : 0;
    if (typeof setAnnualIsaDepositWon === 'function') setAnnualIsaDepositWon(cleanWon);
    saveState();
    renderAll();
  }

  var isaInp = document.getElementById('isaAnnualUsedMan');
  if (isaInp) isaInp.addEventListener('input', function() { handleAnnualIsaInput(this.value); });
  var portIsaAnnualInp = document.getElementById('portfolioIsaAnnualMan');
  if (portIsaAnnualInp) portIsaAnnualInp.addEventListener('input', function() { handleAnnualIsaInput(this.value); });
  var portIsaBalInp = document.getElementById('portfolioIsaBalanceMan');
  if (portIsaBalInp) {
    portIsaBalInp.addEventListener('input', function() {
      var v = parseFloat(this.value);
      state.isaInitialBalanceKRW = (!isNaN(v) && v >= 0) ? Math.round(v) : 0;
      saveState();
      renderAll();
    });
  }

  var ddInp = document.getElementById('nasdaqDrawdownInput');
  if (ddInp) {
    ddInp.addEventListener('input', function() {
      var v = parseFloat(this.value);
      state.nasdaqDrawdownPct = !isNaN(v) ? v : 0;
      saveState();
      renderAll();
    });
  }

  var btnApplyRecCashEl = document.getElementById('btnApplyRecCash');
  if (btnApplyRecCashEl) {
    btnApplyRecCashEl.addEventListener('click', function() {
      var snapRes = getBucketTotals(false);
      var recInfo = typeof computeRecommendedCashAllocation === 'function'
        ? computeRecommendedCashAllocation(snapRes, snapRes.grandTotal, snapRes.fx)
        : null;
      var targetPct = recInfo ? recInfo.recPct : 10.0;
      if (typeof applyCashTargetPctToBuckets === 'function') {
        applyCashTargetPctToBuckets(targetPct);
      }
    });
  }

  document.getElementById('btnNormalizeTargets').addEventListener('click', normalizeBucketTargetsTo100);
  document.getElementById('btnAddBucket').addEventListener('click', addCustomBucket);
  document.getElementById('newBucketName').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addCustomBucket(); } });
  var stopLossEl = document.getElementById('stopLossThreshold');
  if (stopLossEl) {
    stopLossEl.addEventListener('input', function() {
      var v = parseFloat(this.value);
      if (!isNaN(v) && v > 0) { state.stopLossThreshold = Math.min(90, Math.max(1, v)); saveState(); renderAll(); }
    });
  }

  var manualModal = document.getElementById('manualModal');
  var btnOpenManual = document.getElementById('btnOpenManual');
  var btnCloseManual = document.getElementById('btnCloseManual');
  var btnManualPage1 = document.getElementById('btnManualPage1');
  var btnManualPage2 = document.getElementById('btnManualPage2');
  var manualPage1 = document.getElementById('manualPage1');
  var manualPage2 = document.getElementById('manualPage2');
  var manualPageIndicator = document.getElementById('manualPageIndicator');

  function setManualPage(pageNum) {
    var isFirst = pageNum !== 2;
    if (manualPage1) manualPage1.classList.toggle('is-active', isFirst);
    if (manualPage2) manualPage2.classList.toggle('is-active', !isFirst);
    if (btnManualPage1) btnManualPage1.classList.toggle('active', isFirst);
    if (btnManualPage2) btnManualPage2.classList.toggle('active', !isFirst);
    if (manualPageIndicator) manualPageIndicator.textContent = isFirst ? '(1/2)' : '(2/2)';
  }

  if (btnOpenManual && manualModal) {
    btnOpenManual.addEventListener('click', function() { setManualPage(1); manualModal.classList.add('is-open'); });
  }
  if (btnCloseManual && manualModal) {
    btnCloseManual.addEventListener('click', function() { manualModal.classList.remove('is-open'); });
  }
  if (btnManualPage1) btnManualPage1.addEventListener('click', function() { setManualPage(1); });
  if (btnManualPage2) btnManualPage2.addEventListener('click', function() { setManualPage(2); });
  if (manualModal) {
    manualModal.addEventListener('click', function(e) { if (e.target === manualModal) manualModal.classList.remove('is-open'); });
  }

  var prioListEl = document.getElementById('priorityList');
  if (prioListEl) {
    prioListEl.addEventListener('click', function(e) {
      var qbBtn = e.target.closest('[data-quickbuyid]');
      if (qbBtn) {
        e.stopPropagation();
        var qbId = qbBtn.getAttribute('data-quickbuyid');
        var qbAmtKRW = Number(qbBtn.getAttribute('data-quickbuyamt')) || 0;
        var qbH = (state.holdings || []).find(function(x) { return x && x.id === qbId; });
        if (qbH) {
          var rTradeEl = document.getElementById('radio-trade');
          if (rTradeEl) rTradeEl.checked = true;
          setTradeSide('BUY');
          var tSel = document.getElementById('tradeTicker');
          if (tSel) {
            tSel.value = qbH.id;
            prefillTradePrice();
          }
          var fxNow = Number(state.fxRate) || 1327.73;
          var amtInp = document.getElementById('tradeAmountInput');
          if (amtInp && qbAmtKRW > 0) {
            amtInp.value = qbH.currency === 'USD'
              ? Number((qbAmtKRW / fxNow).toFixed(2))
              : Math.round(qbAmtKRW);
            updateQtyFromAmountHelper();
            refreshTradePreview();
          }
          var formTitleEl = document.getElementById('tradeFormTitle');
          if (formTitleEl && typeof formTitleEl.scrollIntoView === 'function') {
            setTimeout(function() { formTitleEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
          }
          showToast(qbH.name + ' ' + formatKRW(qbAmtKRW) + ' 매수 입력이 채워졌습니다');
        }
        return;
      }
      var qsBtn = e.target.closest('[data-quicksellid]');
      if (qsBtn) {
        e.stopPropagation();
        var qsId = qsBtn.getAttribute('data-quicksellid');
        var qsAmtKRW = Number(qsBtn.getAttribute('data-quicksellamt')) || 0;
        var qsH = (state.holdings || []).find(function(x) { return x && x.id === qsId; });
        if (qsH) {
          var rTradeSellEl = document.getElementById('radio-trade');
          if (rTradeSellEl) rTradeSellEl.checked = true;
          setTradeSide('SELL');
          var tSelSell = document.getElementById('tradeTicker');
          if (tSelSell) {
            tSelSell.value = qsH.id;
            prefillTradePrice();
          }
          var fxNowSell = Number(state.fxRate) || 1327.73;
          var sellPriceNow = Number(qsH.price) || 0;
          var unitKrwSell = qsH.currency === 'USD' ? (sellPriceNow * fxNowSell) : sellPriceNow;
          var qtySellInp = document.getElementById('tradeQty');
          if (qtySellInp && qsAmtKRW > 0 && unitKrwSell > 0) {
            var estSellQty = Math.min(Number(qsH.qty) || 0, Number((qsAmtKRW / unitKrwSell).toFixed(4)));
            if (estSellQty > 0) qtySellInp.value = estSellQty;
          }
          refreshTradePreview();
          var formTitleSellEl = document.getElementById('tradeFormTitle');
          if (formTitleSellEl && typeof formTitleSellEl.scrollIntoView === 'function') {
            setTimeout(function() { formTitleSellEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
          }
          showToast(qsH.name + (qsAmtKRW > 0 ? (' ' + formatKRW(qsAmtKRW)) : '') + ' 매도 입력이 채워졌습니다');
        }
        return;
      }
      if (e.target.closest('a, button, input, select')) return;
      var card = e.target.closest('[data-priokey]');
      if (!card) return;
      var pKey = decodeURIComponent(card.getAttribute('data-priokey') || '');
      if (!pKey) return;
      var nextOpen = !card.classList.contains('is-expanded');
      expandedPriorityKeys[pKey] = nextOpen;
      card.classList.toggle('is-expanded', nextOpen);
      card.classList.toggle('is-compact', !nextOpen);
      var pill = card.querySelector('.p-chev-pill');
      if (pill) pill.innerHTML = (nextOpen ? '접기' : '상세') + '<span class="p-chev-icon">▼</span>';
      syncToggleAllPrioBtnLabel();
    });
  }

  function syncToggleAllPrioBtnLabel() {
    var btn = document.getElementById('btnToggleAllPrioDetails');
    var list = document.getElementById('priorityList');
    if (!btn || !list) return;
    var cards = list.querySelectorAll('.priority-item');
    if (!cards.length) return;
    var allExpanded = Array.prototype.every.call(cards, function(c) { return c.classList.contains('is-expanded'); });
    btn.textContent = allExpanded ? '상세 전체 접기' : '상세 전체 펼치기';
  }

  var btnToggleAllPrio = document.getElementById('btnToggleAllPrioDetails');
  if (btnToggleAllPrio) {
    btnToggleAllPrio.addEventListener('click', function() {
      var list = document.getElementById('priorityList');
      if (!list) return;
      var cards = list.querySelectorAll('.priority-item[data-priokey]');
      if (!cards.length) return;
      var allExpanded = Array.prototype.every.call(cards, function(c) { return c.classList.contains('is-expanded'); });
      var nextState = !allExpanded;
      cards.forEach(function(c) {
        var k = decodeURIComponent(c.getAttribute('data-priokey') || '');
        if (k) expandedPriorityKeys[k] = nextState;
        c.classList.toggle('is-expanded', nextState);
        c.classList.toggle('is-compact', !nextState);
        var pill = c.querySelector('.p-chev-pill');
        if (pill) pill.innerHTML = (nextState ? '접기' : '상세') + '<span class="p-chev-icon">▼</span>';
      });
      syncToggleAllPrioBtnLabel();
    });
  }

  var bioChips = document.getElementById('bioCategoryChips');
  if (bioChips) {
    bioChips.addEventListener('click', function(e) {
      var chip = e.target.closest('[data-biocat]');
      if (!chip) return;
      activeBioCategory = chip.getAttribute('data-biocat') || 'ALL';
      isBioNewsExpanded = false;
      bioChips.querySelectorAll('.filter-chip').forEach(function(c) { c.classList.toggle('active', c === chip); });
      renderBiotechNews();
    });
  }

  var bioListEl = document.getElementById('biotechNewsList');
  if (bioListEl) {
    bioListEl.addEventListener('click', function(e) {
      var toggleBtn = e.target.closest('#btnToggleBioNews');
      if (!toggleBtn) return;
      isBioNewsExpanded = !isBioNewsExpanded;
      renderBiotechNews();
    });
  }

  var dcaFreqSel = document.getElementById('dcaFrequencySelect');
  var dcaWeeklyGroup = document.getElementById('dcaWeeklyDayGroup');
  var dcaMonthlyGroup = document.getElementById('dcaMonthlyDayGroup');
  var dcaCurSel = document.getElementById('dcaCurrencySelect');

  function syncDcaScheduleUi() {
    var freq = dcaFreqSel ? dcaFreqSel.value : 'daily';
    if (dcaWeeklyGroup) dcaWeeklyGroup.style.display = freq === 'weekly' ? 'block' : 'none';
    if (dcaMonthlyGroup) dcaMonthlyGroup.style.display = freq === 'monthly' ? 'block' : 'none';
    var isUsd = dcaCurSel && dcaCurSel.value === 'USD';
    var amtLbl = document.getElementById('dcaAmountLabel');
    var amtInp = document.getElementById('dcaAmountInput');
    var prefix = freq === 'weekly' ? '매주 ' : (freq === 'monthly' ? '매월 ' : '평일 일일 ');
    if (amtLbl) amtLbl.textContent = isUsd ? (prefix + '적립액 ($)') : (prefix + '적립액 (원)');
    if (amtInp) amtInp.placeholder = isUsd ? '예: 10' : '예: 10000';
  }

  if (dcaFreqSel) dcaFreqSel.addEventListener('change', syncDcaScheduleUi);
  if (dcaCurSel) dcaCurSel.addEventListener('change', syncDcaScheduleUi);
  syncDcaScheduleUi();

  document.getElementById('btnAddDcaRule').addEventListener('click', addDcaRule);
  document.getElementById('btnRunDcaNow').addEventListener('click', function() { processScheduledDca(true); });
  document.getElementById('dcaRuleList').addEventListener('click', function(e) {
    var runBtn = e.target.closest('[data-dcarun]');
    if (runBtn) { runSingleDcaToday(runBtn.getAttribute('data-dcarun')); return; }
    var pauseBtn = e.target.closest('[data-dcapause]');
    if (pauseBtn) { toggleDcaRulePause(pauseBtn.getAttribute('data-dcapause')); return; }
    var delBtn = e.target.closest('[data-dcadel]');
    if (delBtn) { deleteDcaRule(delBtn.getAttribute('data-dcadel')); return; }
  });

  document.getElementById('tradeAmountInput').addEventListener('input', function() {
    updateQtyFromAmountHelper();
    refreshTradePreview();
  });

  document.getElementById('projHorizonChips').addEventListener('click', function(e) {
    var chip = e.target.closest('[data-projyears]');
    if (!chip) return;
    state.projYears = Number(chip.getAttribute('data-projyears')) || 5;
    saveState();
    if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot);
  });
  document.getElementById('projYearsInput').addEventListener('input', function() {
    var v = parseInt(this.value, 10);
    if (!isNaN(v) && v >= 1 && v <= 30) { state.projYears = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
  });
  document.getElementById('projReturnRate').addEventListener('input', function() {
    var v = parseFloat(this.value);
    if (!isNaN(v)) { state.projReturnPct = v; state.projRateManual = true; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
  });
  var btnResetProjAuto = document.getElementById('btnResetProjRateAuto');
  if (btnResetProjAuto) {
    btnResetProjAuto.addEventListener('click', function() {
      state.projRateManual = false;
      saveState();
      if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot);
      showToast('기대수익률이 보유종목 기반 자동 계산으로 복귀되었습니다');
    });
  }
  var btnToggleProjReal = document.getElementById('btnToggleProjRealMode');
  if (btnToggleProjReal) {
    btnToggleProjReal.addEventListener('click', function() {
      state.projRealValueMode = !state.projRealValueMode;
      saveState();
      if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot);
      showToast(state.projRealValueMode ? '실질 구매력(연 물가 2.5% 차감) 기준으로 전환되었습니다' : '명목 금액 기준으로 전환되었습니다');
    });
  }
  document.getElementById('projMonthlyAdd').addEventListener('input', function() {
    var v = parseFloat(this.value);
    if (!isNaN(v) && v >= 0) { state.projMonthlyAddMan = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
  });
  document.getElementById('projStep2AfterYear').addEventListener('input', function() {
    var v = parseInt(this.value, 10);
    if (!isNaN(v) && v >= 0 && v <= 30) { state.projStep2AfterYear = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
  });
  document.getElementById('projStep2MonthlyMan').addEventListener('input', function() {
    var v = parseFloat(this.value);
    if (!isNaN(v) && v >= 0) { state.projStep2MonthlyMan = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
  });

  var historyCard = document.getElementById('assetHistoryChart') ? document.getElementById('assetHistoryChart').parentElement : null;
  if (historyCard) {
    var headerEl = historyCard.querySelector('.panel-header');
    if (headerEl && !document.getElementById('historyModeToggleBtn')) {
      var modeBtn = document.createElement('button');
      modeBtn.type = 'button';
      modeBtn.id = 'historyModeToggleBtn';
      modeBtn.className = 'btn-ghost';
      modeBtn.textContent = '버킷별 수익선';
      modeBtn.addEventListener('click', function() {
        if (typeof activeHistoryMode !== 'undefined') {
          activeHistoryMode = activeHistoryMode === 'TOTAL' ? 'BUCKETS_PNL' : 'TOTAL';
          modeBtn.textContent = activeHistoryMode === 'TOTAL' ? '버킷별 수익선' : '총평가·원금선';
        }
        var snapRes = getBucketTotals(false);
        if (typeof renderAssetHistoryChart === 'function') renderAssetHistoryChart(snapRes.totalPrincipalKRW);
      });
      headerEl.appendChild(modeBtn);
    }
    var legendRow = historyCard.querySelector('.chart-legend');
    if (legendRow && !document.getElementById('assetHistoryLegend')) {
      var spanEl = legendRow.querySelector('span');
      if (spanEl) spanEl.id = 'assetHistoryLegend';
    }
  }

  var projChartEl = document.getElementById('projectionChart');
  if (projChartEl) {
    projChartEl.addEventListener('mousemove', function(e) { if (typeof updateProjectionCrosshair === 'function') updateProjectionCrosshair(e.clientX); });
    projChartEl.addEventListener('mouseleave', function() { if (typeof clearProjectionCrosshair === 'function') clearProjectionCrosshair(); });
    projChartEl.addEventListener('touchstart', function(e) { if (e.touches && e.touches[0] && typeof updateProjectionCrosshair === 'function') updateProjectionCrosshair(e.touches[0].clientX); }, { passive: true });
    projChartEl.addEventListener('touchmove', function(e) { if (e.touches && e.touches[0] && typeof updateProjectionCrosshair === 'function') updateProjectionCrosshair(e.touches[0].clientX); }, { passive: true });
    projChartEl.addEventListener('touchend', function() { if (typeof clearProjectionCrosshair === 'function') clearProjectionCrosshair(); }, { passive: true });
  }

  var assetChartEl = document.getElementById('assetHistoryChart');
  if (assetChartEl) {
    assetChartEl.addEventListener('mousemove', function(e) { if (typeof updateAssetHistoryCrosshair === 'function') updateAssetHistoryCrosshair(e.clientX); });
    assetChartEl.addEventListener('mouseleave', function() { if (typeof clearAssetHistoryCrosshair === 'function') clearAssetHistoryCrosshair(); });
    assetChartEl.addEventListener('touchstart', function(e) { if (e.touches && e.touches[0] && typeof updateAssetHistoryCrosshair === 'function') updateAssetHistoryCrosshair(e.touches[0].clientX); }, { passive: true });
    assetChartEl.addEventListener('touchmove', function(e) { if (e.touches && e.touches[0] && typeof updateAssetHistoryCrosshair === 'function') updateAssetHistoryCrosshair(e.touches[0].clientX); }, { passive: true });
    assetChartEl.addEventListener('touchend', function() { if (typeof clearAssetHistoryCrosshair === 'function') clearAssetHistoryCrosshair(); }, { passive: true });
  }

  function activatePortfolioSubSection(secKey, scrollTargetEl) {
    var radioPort = document.getElementById('radio-portfolio');
    if (radioPort) radioPort.checked = true;
    var subBar = document.getElementById('portfolioSubTabBar');
    if (subBar) {
      var targetChip = subBar.querySelector('[data-psec-filter="' + (secKey || 'ALL') + '"]') || subBar.querySelector('[data-psec-filter="ALL"]');
      if (targetChip) targetChip.click();
    }
    setTimeout(function() {
      if (scrollTargetEl && typeof scrollTargetEl.scrollIntoView === 'function') {
        scrollTargetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 60);
  }

  function handleGuidedStepAction(actionKey) {
    var modalEl = document.getElementById('manualModal');
    if (modalEl) modalEl.classList.remove('is-open');

    if (actionKey === 'BUCKETS') {
      var bCard = document.querySelector('#panel-portfolio [data-psec="BUCKETS"]');
      activatePortfolioSubSection('BUCKETS', bCard);
      showToast('1단계: 목표 비중을 설정하고 100% 맞추기를 눌러보세요');
    } else if (actionKey === 'ADD_STOCK') {
      var addBtn = document.getElementById('btnAddCustomStock');
      var addCard = addBtn ? addBtn.closest('.panel-card') : null;
      activatePortfolioSubSection('MANAGE', addCard);
      var codeInp = document.getElementById('newTickerCode');
      if (codeInp) setTimeout(function() { codeInp.focus(); }, 180);
      showToast('2단계: 종목/티커와 계좌·수량을 입력해 보세요');
    } else if (actionKey === 'TRADE') {
      var rTrade = document.getElementById('radio-trade');
      if (rTrade) rTrade.checked = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('실제 매수·매도 체결이나 자동 적립을 등록해 보세요');
    } else if (actionKey === 'SYNC_AND_TRADE') {
      var rPrio = document.getElementById('radio-priority');
      if (rPrio) rPrio.checked = true;
      syncMarketData(true);
    } else {
      var rPrioDefault = document.getElementById('radio-priority');
      if (rPrioDefault) rPrioDefault.checked = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  var starterBoxEl = document.getElementById('starterGuideBox');
  if (starterBoxEl) {
    starterBoxEl.addEventListener('click', function(e) {
      var stepCard = e.target.closest('[data-guideaction]');
      if (!stepCard) return;
      handleGuidedStepAction(stepCard.getAttribute('data-guideaction'));
    });
  }

  if (manualModal) {
    manualModal.addEventListener('click', function(e) {
      var jumpBtn = e.target.closest('[data-guidejump]');
      if (!jumpBtn) return;
      handleGuidedStepAction(jumpBtn.getAttribute('data-guidejump'));
    });
  }
  document.getElementById('budgetQuickChips').addEventListener('click', function(e) {
    var chip = e.target.closest('[data-budget]');
    if (chip) {
      var bVal = parseFloat(chip.getAttribute('data-budget')) || 0;
      document.getElementById('todayBudget').value = bVal;
      state.todayBudgetMan = bVal;
      saveState();
      renderAll();
    }
  });

  var bModeWrap = document.getElementById('budgetSourceModeToggle');
  if (bModeWrap) {
    bModeWrap.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-bmode]');
      if (!btn) return;
      var nextMode = btn.getAttribute('data-bmode') === 'NEW' ? 'NEW' : 'CASH';
      state.budgetSourceMode = nextMode;
      bModeWrap.querySelectorAll('.bmode-btn').forEach(function(b) {
        b.classList.toggle('active', b.getAttribute('data-bmode') === nextMode);
      });
      saveState();
      renderAll();
      showToast(nextMode === 'NEW' ? '외부 신규 입금(총자산 분모 합산) 기준으로 전환되었습니다' : '보유 현금 투입(총자산 분모 고정) 기준으로 전환되었습니다');
    });
  }
  document.getElementById('sellRatioChips').addEventListener('click', function(e) {
    var chip = e.target.closest('[data-sellratio]');
    if (chip) applySellRatio(parseFloat(chip.getAttribute('data-sellratio')));
  });

  var tradeDateDefaultEl = document.getElementById('tradeDate');
  if (tradeDateDefaultEl && !tradeDateDefaultEl.value && typeof getTodayDateStr === 'function') {
    tradeDateDefaultEl.value = getTodayDateStr();
  }
  var tradeUseCashChkEl = document.getElementById('tradeUseCashToggle');
  if (tradeUseCashChkEl) {
    tradeUseCashChkEl.addEventListener('change', refreshTradePreview);
  }
  document.getElementById('btnModeBuy').addEventListener('click', function() { setTradeSide('BUY'); });
  document.getElementById('btnModeSell').addEventListener('click', function() { setTradeSide('SELL'); });
  document.getElementById('tradeTicker').addEventListener('change', prefillTradePrice);
  var qtyInputEl = document.getElementById('tradeQty');
  if (qtyInputEl) {
    qtyInputEl.addEventListener('input', function() {
      if (typeof updateAmountHelperFromQty === 'function') updateAmountHelperFromQty();
      if (typeof updateBuyPreview === 'function') updateBuyPreview();
      if (typeof updateSellPreview === 'function') updateSellPreview();
    });
  }
  document.getElementById('tradePrice').addEventListener('input', function() {
    updateQtyFromAmountHelper();
    refreshTradePreview();
  });
  document.getElementById('btnAddTrade').addEventListener('click', submitTrade);

  document.getElementById('btnAddCustomStock').addEventListener('click', addCustomStock);
  document.getElementById('newTickerCode').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addCustomStock(); } });

  function syncNewTickerCashMode() {
    var codeInp = document.getElementById('newTickerCode');
    var nameInp = document.getElementById('newTickerName');
    var curGroup = document.getElementById('newTickerCurrencyGroup');
    var curSel = document.getElementById('newTickerCurrency');
    var qtyLabel = document.getElementById('newTickerQtyLabel');
    var qtyInp = document.getElementById('newTickerQty');
    var avgGroup = document.getElementById('newTickerAvgCostGroup');
    var avgLabel = document.getElementById('newTickerAvgCostLabel');
    var avgInp = document.getElementById('newTickerAvgCost');
    var divGrid = document.getElementById('newTickerDivGrid');
    var guideBanner = document.getElementById('cashInputGuideBanner');
    var submitBtn = document.getElementById('btnAddCustomStock');
    if (!codeInp) return;

    var rawTrim = String(codeInp.value || '').trim();
    var raw = rawTrim.toUpperCase();
    var isUsdCash = /^(달러현금|USD현금|CASH_USD|USD)$/.test(raw);
    var isKrwCash = /^(현금|원화현금|예수금|CASH_KRW|CASH|KRW)$/.test(raw);
    var isCashMode = isUsdCash || isKrwCash;

    if (guideBanner) guideBanner.style.display = isCashMode ? 'block' : 'none';
    if (curGroup) curGroup.style.display = isCashMode ? 'none' : 'block';
    if (avgGroup) avgGroup.style.display = isCashMode ? 'none' : 'block';
    if (divGrid) divGrid.style.display = isCashMode ? 'none' : 'grid';

    if (qtyLabel) {
      qtyLabel.textContent = isUsdCash
        ? '보유 달러 금액 ($)'
        : (isKrwCash ? '보유 현금 금액 (원)' : '보유 수량 (주 / g)');
    }
    if (qtyInp) {
      qtyInp.placeholder = isUsdCash ? '예: 3000 ($)' : (isKrwCash ? '예: 15000000 (원)' : '0');
    }
    if (!isCashMode && avgLabel) {
      var curChoice = curSel ? String(curSel.value || 'AUTO').toUpperCase() : 'AUTO';
      var hintCur = '';
      if (curChoice === 'KRW' || curChoice === 'USD') {
        hintCur = curChoice;
      } else if (rawTrim) {
        var resPreview = typeof resolveTickerInput === 'function' ? resolveTickerInput(rawTrim) : { symbol: raw, name: rawTrim };
        var pSym = String(resPreview.symbol || raw).toUpperCase();
        var pNm = String((nameInp && nameInp.value) || resPreview.name || '');
        if ((typeof isDomesticKrwAssetLike === 'function' && isDomesticKrwAssetLike(pSym, pNm)) || /[가-힣]/.test(pSym)) {
          hintCur = 'KRW';
        } else if (/^[A-Z][A-Z0-9.\-]{0,9}$/.test(pSym)) {
          hintCur = 'USD';
        }
      }
      avgLabel.textContent = hintCur === 'KRW'
        ? '매수 평단가 (원 · KRW)'
        : (hintCur === 'USD' ? '매수 평단가 ($ · USD)' : '매수 평단가 (원 / $)');
      if (avgInp) {
        avgInp.placeholder = hintCur === 'KRW'
          ? '원화 단가 (비우면 현재가)'
          : (hintCur === 'USD' ? '달러 단가 (비우면 현재가)' : '비우면 현재가');
      }
    }
    if (submitBtn) submitBtn.textContent = isCashMode ? '현금 등록' : '종목 등록';
  }
  window.syncNewTickerCashMode = syncNewTickerCashMode;

  var quickCashBar = document.getElementById('quickCashPresetBar');
  if (quickCashBar) {
    quickCashBar.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-cashpreset]');
      if (!btn) return;
      var kind = btn.getAttribute('data-cashpreset');
      var codeInp = document.getElementById('newTickerCode');
      var qtyInp = document.getElementById('newTickerQty');
      if (codeInp) codeInp.value = kind === 'USD' ? '달러현금' : '현금';
      var buckets = Array.isArray(state.buckets) ? state.buckets : [];
      var cashBucket = buckets.find(function(b) { return b && /현금|예수금|대기|cash/i.test(String(b.key || '')); });
      var bucketSel = document.getElementById('newTickerBucket');
      if (cashBucket && bucketSel) bucketSel.value = cashBucket.key;
      syncNewTickerCashMode();
      if (qtyInp) qtyInp.focus();
    });
  }

  var newCodeInp = document.getElementById('newTickerCode');
  if (newCodeInp) newCodeInp.addEventListener('input', syncNewTickerCashMode);
  var newNameInp = document.getElementById('newTickerName');
  if (newNameInp) newNameInp.addEventListener('input', syncNewTickerCashMode);
  var newCurSel = document.getElementById('newTickerCurrency');
  if (newCurSel) newCurSel.addEventListener('change', syncNewTickerCashMode);

  var btnResetAllEl = document.getElementById('btnResetAll');
  if (btnResetAllEl) btnResetAllEl.addEventListener('click', resetAllData);
  document.getElementById('btnCopyReport').addEventListener('click', copyReport);
  var btnCopyAi = document.getElementById('btnCopyAiPrompt');
  if (btnCopyAi) btnCopyAi.addEventListener('click', copyAiReviewPrompt);
  document.getElementById('btnExportJson').addEventListener('click', exportBackupJson);
  document.getElementById('btnImportJson').addEventListener('click', importBackupJson);
  var btnDlJson = document.getElementById('btnDownloadJsonFile');
  if (btnDlJson) btnDlJson.addEventListener('click', downloadBackupJsonFile);
  var btnUpJson = document.getElementById('btnUploadJsonFile');
  var fileInpJson = document.getElementById('backupJsonFileInput');
  if (btnUpJson && fileInpJson) {
    btnUpJson.addEventListener('click', function() { fileInpJson.value = ''; fileInpJson.click(); });
    fileInpJson.addEventListener('change', function(e) {
      var f = e.target && e.target.files && e.target.files[0];
      if (f) handleBackupJsonFileSelected(f);
    });
  }

  document.getElementById('btnAddCustomChart').addEventListener('click', function() { if (typeof addCustomChartTicker === 'function') addCustomChartTicker(document.getElementById('customChartInput').value); });
  document.getElementById('customChartInput').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); if (typeof addCustomChartTicker === 'function') addCustomChartTicker(e.target.value); } });
  document.getElementById('holdingsChartQuickBar').addEventListener('click', function(e) {
    var btn = e.target.closest('.quick-pick-btn');
    if (btn && btn.getAttribute('data-quickchart') && typeof addCustomChartTicker === 'function') addCustomChartTicker(btn.getAttribute('data-quickchart'));
  });

  var chartsEl = document.getElementById('chartsContainer');
  if (chartsEl) {
    chartsEl.addEventListener('click', function(e) {
      var spanBtn = e.target.closest('[data-sparkspan]');
      if (spanBtn) { e.stopPropagation(); if (typeof activeSparkSpan !== 'undefined') activeSparkSpan = spanBtn.getAttribute('data-sparkspan') || '1W'; if (typeof renderCharts === 'function') renderCharts(); return; }
      var delBtn = e.target.closest('[data-delchart]');
      if (delBtn) { if (typeof removeCustomChartTicker === 'function') removeCustomChartTicker(delBtn.getAttribute('data-delchart')); return; }
      var sumRow = e.target.closest('[data-togglechart]');
      if (sumRow) { var k = sumRow.getAttribute('data-togglechart'); if (typeof expandedChartKeys !== 'undefined') expandedChartKeys[k] = !expandedChartKeys[k]; if (typeof renderCharts === 'function') renderCharts(); }
    });
    chartsEl.addEventListener('mousemove', function(e) { var st = e.target.closest('[data-stagekey]'); if (st && typeof updateChartCrosshair === 'function') updateChartCrosshair(st.getAttribute('data-stagekey'), e.clientX); });
    chartsEl.addEventListener('mouseleave', function(e) { var st = e.target.closest('[data-stagekey]'); if (st && typeof clearChartCrosshair === 'function') clearChartCrosshair(st.getAttribute('data-stagekey')); }, true);
    chartsEl.addEventListener('touchstart', function(e) { var st = e.target.closest('[data-stagekey]'); if (st && e.touches && e.touches[0] && typeof updateChartCrosshair === 'function') updateChartCrosshair(st.getAttribute('data-stagekey'), e.touches[0].clientX); }, { passive: true });
    chartsEl.addEventListener('touchmove', function(e) { var st = e.target.closest('[data-stagekey]'); if (st && e.touches && e.touches[0] && typeof updateChartCrosshair === 'function') updateChartCrosshair(st.getAttribute('data-stagekey'), e.touches[0].clientX); }, { passive: true });
    chartsEl.addEventListener('touchend', function(e) { var st = e.target.closest('[data-stagekey]'); if (st && typeof clearChartCrosshair === 'function') clearChartCrosshair(st.getAttribute('data-stagekey')); }, { passive: true });
  }

  document.getElementById('accountFilterStrip').addEventListener('click', function(e) {
    var chip = e.target.closest('.filter-chip');
    if (!chip) return;
    activeAccountFilter = chip.getAttribute('data-acct') || 'ALL';
    document.querySelectorAll('#accountFilterStrip .filter-chip').forEach(function(c) { c.classList.toggle('active', c === chip); });
    renderAll();
  });

  var bucketFilterStripEl = document.getElementById('bucketFilterStrip');
  if (bucketFilterStripEl) {
    bucketFilterStripEl.addEventListener('click', function(e) {
      var chip = e.target.closest('.filter-chip');
      if (!chip) return;
      var rawB = chip.getAttribute('data-hbucket') || 'ALL';
      activeHoldingBucketFilter = rawB === 'ALL' ? 'ALL' : decodeURIComponent(rawB);
      renderAll();
    });
  }

  var sortStripEl = document.getElementById('holdingSortStrip');
  if (sortStripEl) {
    sortStripEl.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-hsort]');
      if (!btn) return;
      activeHoldingSort = btn.getAttribute('data-hsort') || 'DEFAULT';
      sortStripEl.querySelectorAll('[data-hsort]').forEach(function(b) {
        var isSel = b === btn;
        b.classList.toggle('active', isSel);
        b.style.background = isSel ? '#eff6ff' : '';
        b.style.color = isSel ? '#1d4ed8' : '';
        b.style.borderColor = isSel ? '#93c5fd' : '';
      });
      renderAll();
    });
  }

  document.getElementById('chartGroupStrip').addEventListener('click', function(e) {
    var chip = e.target.closest('.filter-chip');
    if (!chip) return;
    if (typeof activeChartGroup !== 'undefined') activeChartGroup = chip.getAttribute('data-cgroup') || 'ALL';
    document.querySelectorAll('#chartGroupStrip .filter-chip').forEach(function(c) { c.classList.toggle('active', c === chip); });
    if (typeof renderCharts === 'function') renderCharts();
  });
  document.getElementById('bucketBars').addEventListener('change', function(e) {
    var inp = e.target.closest('.target-pct-input');
    if (inp) updateBucketTargetPct(inp.getAttribute('data-bucket'), inp.value);
  });
  var donutBoxEl = document.getElementById('bucketDonutBox');
  if (donutBoxEl) {
    donutBoxEl.addEventListener('click', function(e) {
      var backEl = e.target.closest('[data-donutback]');
      if (backEl) {
        activeDonutBucketKey = null;
        var snapResBack = getBucketTotals(false);
        renderBucketDonut(snapResBack.totals, snapResBack.grandTotal);
        return;
      }
      var bucketEl = e.target.closest('[data-donutbucket]');
      if (bucketEl) {
        var bKey = decodeURIComponent(bucketEl.getAttribute('data-donutbucket') || '');
        if (bKey) {
          activeDonutBucketKey = bKey;
          var snapResDrill = getBucketTotals(false);
          renderBucketDonut(snapResDrill.totals, snapResDrill.grandTotal);
        }
      }
    });
  }
  document.getElementById('bucketBars').addEventListener('click', function(e) {
    var renBtn = e.target.closest('[data-renamebucket]');
    if (renBtn) { renameBucket(decodeURIComponent(renBtn.getAttribute('data-renamebucket'))); return; }
    var delBtn = e.target.closest('[data-delbucket]');
    if (delBtn) removeBucket(decodeURIComponent(delBtn.getAttribute('data-delbucket')));
  });

  function attachHoldingCardListeners(containerEl) {
    if (!containerEl) return;
    if (!window._pendingCustomAcctMap) window._pendingCustomAcctMap = {};
    containerEl.addEventListener('input', function(e) {
      var caInp = e.target.closest('.hold-input[data-field="customAccount"]');
      if (caInp) {
        window._pendingCustomAcctMap[caInp.getAttribute('data-id')] = caInp.value;
      }
    });
    containerEl.addEventListener('change', function(e) {
      var el = e.target.closest('.hold-input');
      if (!el) return;
      var fName = el.getAttribute('data-field');
      var hIdChg = el.getAttribute('data-id');
      if (fName === 'customAccount') {
        var vChg = (window._pendingCustomAcctMap && window._pendingCustomAcctMap.hasOwnProperty(hIdChg))
          ? window._pendingCustomAcctMap[hIdChg]
          : el.value;
        updateHoldingDirect(hIdChg, 'customAccount', vChg);
        return;
      }
      updateHoldingDirect(hIdChg, fName, el.value);
    });
    containerEl.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        var el = e.target.closest('.hold-input[data-field="customAccount"]');
        if (el) {
          e.preventDefault();
          var hIdEnt = el.getAttribute('data-id');
          var vEnt = (window._pendingCustomAcctMap && window._pendingCustomAcctMap.hasOwnProperty(hIdEnt))
            ? window._pendingCustomAcctMap[hIdEnt]
            : el.value;
          updateHoldingDirect(hIdEnt, 'customAccount', vEnt);
        }
      }
    });
    containerEl.addEventListener('click', function(e) {
      var applyAcctBtn = e.target.closest('[data-applyacct]');
      if (applyAcctBtn) {
        var hIdApply = applyAcctBtn.getAttribute('data-applyacct');
        var boxEl = document.getElementById('holdEdit_' + hIdApply);
        var targetH = (state.holdings || []).find(function(x) { return x && x.id === hIdApply; });
        if (boxEl && targetH) {
          var bSel = boxEl.querySelector('.hold-input[data-field="bucket"]');
          var aSel = boxEl.querySelector('.hold-input[data-field="account"]');
          var caInp = boxEl.querySelector('.hold-input[data-field="customAccount"]');
          var qInp = boxEl.querySelector('.hold-input[data-field="qty"]');
          var curSelApply = boxEl.querySelector('.hold-input[data-field="currency"]');
          var avgInp = boxEl.querySelector('.hold-input[data-field="avgBuyPrice"]');
          var dyInp = boxEl.querySelector('.hold-input[data-field="divYield"]');
          var slInp = boxEl.querySelector('.hold-input[data-field="stopLossPct"]');
          var dfSel = boxEl.querySelector('.hold-input[data-field="divFreq"]');

          if (bSel && bSel.value) targetH.bucket = bSel.value;
          var nextCatApply = aSel ? resolveAccountCategory(aSel.value) : getHoldingAccountCategory(targetH);
          targetH.accountCategory = nextCatApply;

          var rawCaApply = (window._pendingCustomAcctMap && window._pendingCustomAcctMap.hasOwnProperty(hIdApply))
            ? window._pendingCustomAcctMap[hIdApply]
            : (caInp ? caInp.value : '');
          if (window._pendingCustomAcctMap && window._pendingCustomAcctMap.hasOwnProperty(hIdApply)) {
            delete window._pendingCustomAcctMap[hIdApply];
          }
          var cleanCaApply = String(rawCaApply == null ? '' : rawCaApply).trim();
          targetH.account = cleanCaApply ? (cleanCaApply + ' · ' + nextCatApply) : nextCatApply;

          var symApply = String(targetH.symbol || targetH.id || '').toUpperCase().trim();
          if (curSelApply && !isCashSymbol(symApply) && !isPhysicalGoldSymbol(symApply)) {
            var nextCurApply = String(curSelApply.value || '').toUpperCase() === 'USD' ? 'USD' : 'KRW';
            if (targetH.currency !== nextCurApply) {
              targetH.currency = nextCurApply;
              targetH.currencyManual = true;
            }
          }
          var fxApply = Number(state.fxRate) || 1327.73;
          var multApply = targetH.currency === 'USD' ? fxApply : 1;

          if (avgInp && !isCashSymbol(symApply)) {
            var avgNumApply = parseFloat(avgInp.value);
            if (!isNaN(avgNumApply) && avgNumApply >= 0) {
              targetH.avgBuyPrice = Number(avgNumApply.toFixed(4));
            }
          }

          if (qInp) {
            var qNumApply = parseFloat(qInp.value);
            if (!isNaN(qNumApply) && qNumApply >= 0) {
              var prevQApply = Number(targetH.qty) || 0;
              var dQApply = qNumApply - prevQApply;
              targetH.qty = qNumApply;
              if (isCashSymbol(symApply)) {
                var cPApply = getCashUnitPrice(symApply);
                targetH.price = cPApply;
                targetH.avgBuyPrice = cPApply;
                if (targetH.currency === 'USD' && prevQApply > 0 && qNumApply > 0 && dQApply < 0) {
                  var prevCashP = getHoldingPrincipalKRW(targetH, fxApply);
                  targetH.principalKRW = Math.max(0, Math.round(prevCashP * (qNumApply / prevQApply)));
                } else if (targetH.currency === 'USD' && prevQApply > 0 && dQApply > 0) {
                  var prevCashPAdd = getHoldingPrincipalKRW(targetH, fxApply);
                  targetH.principalKRW = Math.round(prevCashPAdd + dQApply * cPApply * multApply);
                } else {
                  targetH.principalKRW = Math.round(qNumApply * cPApply * multApply);
                }
                if (qNumApply <= 0) clearCashChangeMarks(targetH);
                else if (Math.abs(dQApply) > 1e-9) markCashHoldingChanged(targetH, dQApply, targetH.currency === 'USD', dQApply > 0 ? '현금 직접 추가' : '현금 직접 차감', '');
              } else {
                var avgApply = Number(targetH.avgBuyPrice) > 0 ? Number(targetH.avgBuyPrice) : Number(targetH.price);
                targetH.principalKRW = Math.round(qNumApply * avgApply * multApply);
                if (qNumApply <= 0) clearHoldingTradeMarks(targetH);
                else if (Math.abs(dQApply) > 1e-9) markHoldingTradeChanged(targetH, dQApply, '수량 직접 수정');
              }
            }
          } else if (avgInp && !isCashSymbol(symApply)) {
            targetH.principalKRW = Math.round((Number(targetH.qty) || 0) * (Number(targetH.avgBuyPrice) || 0) * multApply);
          }

          if (dyInp && !isCashSymbol(symApply)) {
            var dyNumApply = parseFloat(dyInp.value);
            if (!isNaN(dyNumApply) && dyNumApply >= 0) {
              targetH.divYield = dyNumApply;
              targetH.divManual = true;
            }
          }

          if (slInp) {
            var slTrimApply = String(slInp.value == null ? '' : slInp.value).trim();
            if (!slTrimApply) {
              delete targetH.stopLossPct;
            } else {
              var slNumApply = parseFloat(slTrimApply);
              if (!isNaN(slNumApply) && slNumApply > 0) {
                targetH.stopLossPct = Math.min(90, Math.max(1, Number(slNumApply.toFixed(1))));
              }
            }
          }

          if (dfSel && !isCashSymbol(symApply)) {
            targetH.divFreq = dfSel.value;
            targetH.divManual = true;
            if (dfSel.value === 'none') targetH.divYield = 0;
          }

          expandedHoldingEditIds[hIdApply] = true;
          saveState();
          populateTradeSelect();
          renderAll();
          showToast(targetH.name + ' (' + targetH.account + ') 수정 내용이 적용되었습니다');
        }
        return;
      }
      var editBtn = e.target.closest('[data-toggleholdedit]');

      if (editBtn) {
        var hId = editBtn.getAttribute('data-toggleholdedit');
        if (!hId) return;
        expandedHoldingEditIds[hId] = !expandedHoldingEditIds[hId];
        editBtn.textContent = expandedHoldingEditIds[hId] ? '닫기' : '편집';
        var editBox = document.getElementById('holdEdit_' + hId);
        if (editBox) {
          editBox.classList.toggle('is-open', !!expandedHoldingEditIds[hId]);
          editBox.classList.toggle('is-collapsed', !expandedHoldingEditIds[hId]);
        }
        return;
      }
      var mBtn = e.target.closest('[data-mergesym]');
      if (mBtn) { mergeSameSymbolHoldings(decodeURIComponent(mBtn.getAttribute('data-mergesym'))); return; }
      var sBtn = e.target.closest('[data-splitid]');
      if (sBtn) { splitMergedHolding(sBtn.getAttribute('data-splitid')); return; }
      var pBtn = e.target.closest('[data-editprincipal]');
      if (pBtn) { promptAdjustPrincipal(pBtn.getAttribute('data-editprincipal')); return; }
      var btn = e.target.closest('.btn-del-sm');
      if (btn && btn.getAttribute('data-removeid')) removeHolding(btn.getAttribute('data-removeid'));
    });
  }

  attachHoldingCardListeners(document.getElementById('cashHoldingsList'));
  attachHoldingCardListeners(document.getElementById('holdingsList'));

  document.getElementById('tradeLogList').addEventListener('click', function(e) {
    var btn = e.target.closest('.btn-del-sm');
    if (btn && btn.getAttribute('data-logid')) deleteLog(Number(btn.getAttribute('data-logid')));
  });

  function applyPortfolioSubTabFilter(targetSec) {
    var isPcNow = document.body.classList.contains('pc-mode');
    var secKey = targetSec || (isPcNow ? 'ALL' : 'HOLDINGS');
    var subBar = document.getElementById('portfolioSubTabBar');
    if (subBar) {
      subBar.querySelectorAll('.subtab-chip').forEach(function(c) {
        c.classList.toggle('active', c.getAttribute('data-psec-filter') === secKey);
      });
    }
    var pcGrid = document.getElementById('portfolioPcGrid');
    if (pcGrid) {
      pcGrid.classList.toggle('is-all-view', secKey === 'ALL' || secKey === 'MANAGE');
    }
    var panelPort = document.getElementById('panel-portfolio');
    if (panelPort) {
      panelPort.querySelectorAll('.panel-card[data-psec]').forEach(function(card) {
        var cSec = card.getAttribute('data-psec');
        card.style.display = (secKey === 'ALL' || cSec === secKey) ? 'block' : 'none';
      });
    }
  }

  var LAYOUT_MODE_KEY = 'portfolio_layout_mode_v1';
  function applyLayoutMode(mode, shouldSave, shouldNotify) {
    var isPc = mode === 'pc';
    document.body.classList.toggle('pc-mode', isPc);
    var toggleBtn = document.getElementById('btnToggleLayoutMode');
    if (toggleBtn) {
      toggleBtn.textContent = isPc ? '모바일 보기' : 'PC 보기';
      toggleBtn.classList.toggle('is-pc-active', isPc);
    }
    if (shouldSave) {
      try { localStorage.setItem(LAYOUT_MODE_KEY, isPc ? 'pc' : 'mobile'); } catch (e) {}
    }
    applyPortfolioSubTabFilter(isPc ? 'ALL' : 'HOLDINGS');
    if (shouldSave && typeof renderAll === 'function') {
      renderAll();
    }
    if (shouldNotify) {
      showToast(isPc ? 'PC 와이드 화면으로 전환되었습니다' : '모바일 화면으로 전환되었습니다');
    }
  }

  var btnToggleLayout = document.getElementById('btnToggleLayoutMode');
  if (btnToggleLayout) {
    btnToggleLayout.addEventListener('click', function() {
      var nextMode = document.body.classList.contains('pc-mode') ? 'mobile' : 'pc';
      applyLayoutMode(nextMode, true, true);
    });
  }

  var pSubTabBar = document.getElementById('portfolioSubTabBar');
  if (pSubTabBar) {
    pSubTabBar.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-psec-filter]');
      if (!btn) return;
      applyPortfolioSubTabFilter(btn.getAttribute('data-psec-filter') || 'HOLDINGS');
    });
  }

  var savedLayoutMode = null;
  try { savedLayoutMode = localStorage.getItem(LAYOUT_MODE_KEY); } catch (e) {}
  var isMobileViewport = window.innerWidth < 768;
  var initialLayoutMode = isMobileViewport
    ? 'mobile'
    : ((savedLayoutMode === 'pc' || savedLayoutMode === 'mobile')
        ? savedLayoutMode
        : (window.innerWidth >= 820 ? 'pc' : 'mobile'));
  applyLayoutMode(initialLayoutMode, false, false);

  populateBucketSelect();
  populateTradeSelect();
  renderAll();
  if (typeof setTradeSide === 'function') setTradeSide('BUY');
  syncMarketData(false);
});
/* === v42 Screenshot OCR Auto-Input === */
function compressImageToBase64(file, maxDim, quality) {
  return new Promise(function(resolve, reject) {
    var reader = new FileReader();
    reader.onerror = function() { reject(new Error('이미지를 읽을 수 없습니다')); };
    reader.onload = function(evt) {
      var img = new Image();
      img.onerror = function() { reject(new Error('올바른 이미지 파일이 아닙니다')); };
      img.onload = function() {
        var w = img.width || 1000;
        var h = img.height || 1000;
        var limit = maxDim || 1400;
        if (w > limit || h > limit) {
          if (w >= h) {
            h = Math.round((h * limit) / w);
            w = limit;
          } else {
            w = Math.round((w * limit) / h);
            h = limit;
          }
        }
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        var dataUrl = canvas.toDataURL('image/jpeg', quality || 0.82);
        resolve({ dataUrl: dataUrl, mimeType: 'image/jpeg' });
      };
      img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function guessBucketForOcrItem(nameStr, symStr) {
  var buckets = Array.isArray(state.buckets) ? state.buckets : [];
  if (!buckets.length) return '';
  var comb = (String(nameStr || '') + ' ' + String(symStr || '')).toUpperCase();
  var rules = [
    { re: /(CASH_KRW|CASH_USD|현금|예수금)/i, bRe: /(현금|예수금|대기|CASH)/i },
    { re: /(GOLD|KRX_GOLD|411060|금현물|GLD|IAU)/i, bRe: /(금|GOLD|헤지|안전)/i },
    { re: /(GPIQ|GPIX|JEPI|JEPQ|QYLD|441680|커버드콜|인컴)/i, bRe: /(커버드콜|인컴|월배당)/i },
    { re: /(SCHD|452360|배당다우|배당성장|VIG)/i, bRe: /(배당성장|배당)/i },
    { re: /(QLD|QQQ|QQQM|TQQQ|NVDA|MSFT|AAPL|나스닥|반도체)/i, bRe: /(나스닥|성장|기술|반도체)/i }
  ];
  for (var i = 0; i < rules.length; i++) {
    if (rules[i].re.test(comb)) {
      var found = buckets.find(function(b) { return b && rules[i].bRe.test(String(b.key || '')); });
      if (found) return found.key;
    }
  }
  return buckets[0].key;
}

function renderOcrReviewRows(items) {
  var box = document.getElementById('ocrReviewBox');
  var listEl = document.getElementById('ocrReviewList');
  var titleEl = document.getElementById('ocrReviewTitle');
  if (!box || !listEl) return;

  if (!Array.isArray(items) || !items.length) {
    box.style.display = 'none';
    return;
  }

  if (titleEl) titleEl.textContent = 'AI 인식 완료 (' + items.length + '개 종목) · 틀린 숫자만 터치해 수정하세요';
  var buckets = Array.isArray(state.buckets) ? state.buckets : [];

  listEl.innerHTML = items.map(function(it, idx) {
    var guessedBucket = guessBucketForOcrItem(it.name, it.symbol);
    var bOpts = buckets.map(function(b) {
      return '<option value="' + b.key + '"' + (b.key === guessedBucket ? ' selected' : '') + '>' + b.key + '</option>';
    }).join('');
    var safeName = String(it.name || '').replace(/"/g, '&quot;');
    var safeSym = String(it.symbol || '').replace(/"/g, '&quot;');
    var isUsd = it.currency === 'USD';

    return (
      '<div class="ocr-review-row" data-ocrrow="' + idx + '">' +
        '<div class="ocr-review-head">' +
          '<input type="checkbox" class="ocr-row-chk" checked />' +
          '<input type="text" class="inline-inp ocr-row-name" value="' + safeName + '" placeholder="종목명" style="flex:1.2; font-weight:800; background:#ffffff;" />' +
          '<input type="text" class="inline-inp ocr-row-sym" value="' + safeSym + '" placeholder="티커(선택)" style="width:82px; background:#ffffff;" />' +
        '</div>' +
        '<div class="ocr-review-grid">' +
          '<div><label>버킷</label><select class="inline-inp ocr-row-bucket">' + bOpts + '</select></div>' +
          '<div><label>수량</label><input type="number" class="inline-inp ocr-row-qty" value="' + (Number(it.qty) || 0) + '" step="any" min="0" /></div>' +
          '<div><label>평단가</label><input type="number" class="inline-inp ocr-row-avg" value="' + (Number(it.avgBuyPrice) || 0) + '" step="any" min="0" /></div>' +
          '<div><label>통화</label><select class="inline-inp ocr-row-cur">' +
            '<option value="KRW"' + (!isUsd ? ' selected' : '') + '>KRW</option>' +
            '<option value="USD"' + (isUsd ? ' selected' : '') + '>USD</option>' +
          '</select></div>' +
        '</div>' +
      '</div>'
    );
  }).join('');

  box.style.display = 'block';
}

async function handleOcrImageUpload(file) {
  if (!file) return;
  var statusEl = document.getElementById('ocrStatusText');
  var previewWrap = document.getElementById('ocrPreviewWrap');
  var previewImg = document.getElementById('ocrPreviewImg');
  var reviewBox = document.getElementById('ocrReviewBox');
  var pickBtn = document.getElementById('btnPickOcrImage');

  if (reviewBox) reviewBox.style.display = 'none';
  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.color = '#1d4ed8';
    statusEl.textContent = '이미지 압축 및 AI 분석 중... (약 3~5초 소요)';
  }
  if (pickBtn) { pickBtn.disabled = true; pickBtn.textContent = 'AI 분석 중...'; }

  try {
    var compressed = await compressImageToBase64(file, 1400, 0.82);
    if (previewImg && previewWrap) {
      previewImg.src = compressed.dataUrl;
      previewWrap.style.display = 'block';
    }

    var res = await fetch('/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        imageBase64: compressed.dataUrl,
        mimeType: compressed.mimeType
      })
    });
    var data = await res.json();
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || ('HTTP ' + res.status));
    }

    if (!data.items || !data.items.length) {
      if (statusEl) {
        statusEl.style.color = '#b45309';
        statusEl.textContent = '인식된 보유 종목이 없습니다. 잔고 화면이 잘 보이게 다시 캡처해 주세요.';
      }
      return;
    }

    if (statusEl) {
      statusEl.style.color = '#047857';
      statusEl.textContent = '✓ ' + data.items.length + '개 종목을 인식했습니다. 아래 내용을 확인하고 일괄 등록을 눌러주세요.';
    }
    renderOcrReviewRows(data.items);
  } catch (err) {
    if (statusEl) {
      statusEl.style.color = '#b91c1c';
      statusEl.textContent = '인식 실패: ' + (err && err.message ? err.message : '오류가 발생했습니다');
    }
    showToast('스크린샷 인식 실패: ' + (err && err.message ? err.message : '오류'));
  } finally {
    if (pickBtn) { pickBtn.disabled = false; pickBtn.textContent = '📷 계좌 캡처 이미지 선택'; }
  }
}

async function applyOcrReviewedItems() {
  var listEl = document.getElementById('ocrReviewList');
  var applyBtn = document.getElementById('btnApplyOcrItems');
  if (!listEl) return;

  var rows = Array.prototype.slice.call(listEl.querySelectorAll('.ocr-review-row'));
  var selected = rows.filter(function(r) {
    var chk = r.querySelector('.ocr-row-chk');
    return chk && chk.checked;
  });
  if (!selected.length) {
    showToast('등록할 종목을 1개 이상 선택해 주세요');
    return;
  }

  var acctTypeEl = document.getElementById('ocrDefaultAccount');
  var customAcctEl = document.getElementById('ocrCustomAccount');
  var accountType = resolveAccountCategory((acctTypeEl && acctTypeEl.value) || '일반계좌');
  var customAccount = String((customAcctEl && customAcctEl.value) || '').trim();
  var finalAccount = customAccount ? (customAccount + ' · ' + accountType) : accountType;
  var fx = Number(state.fxRate) || 1327.73;

  if (applyBtn) { applyBtn.disabled = true; applyBtn.textContent = '종목 코드 확인 및 등록 중...'; }

  var addedCount = 0;
  try {
    for (var i = 0; i < selected.length; i++) {
      var row = selected[i];
      var nameVal = String((row.querySelector('.ocr-row-name') && row.querySelector('.ocr-row-name').value) || '').trim();
      var symVal = String((row.querySelector('.ocr-row-sym') && row.querySelector('.ocr-row-sym').value) || '').trim().toUpperCase();
      var bucketVal = (row.querySelector('.ocr-row-bucket') && row.querySelector('.ocr-row-bucket').value) || (state.buckets[0] && state.buckets[0].key) || '나스닥 성장';
      var qtyVal = parseFloat((row.querySelector('.ocr-row-qty') && row.querySelector('.ocr-row-qty').value) || '0');
      var avgVal = parseFloat((row.querySelector('.ocr-row-avg') && row.querySelector('.ocr-row-avg').value) || '0');
      var curVal = (row.querySelector('.ocr-row-cur') && row.querySelector('.ocr-row-cur').value) === 'USD' ? 'USD' : 'KRW';

      if ((!nameVal && !symVal) || isNaN(qtyVal) || qtyVal <= 0) continue;

      var queryKey = symVal || nameVal;
      var resolved = resolveTickerInput(queryKey);
      if (!resolved.matchedKnown && queryKey) {
        var searched = await lookupTickerFromSearch(queryKey);
        if (searched) resolved = searched;
      }
      var finalSym = resolved.symbol || symVal || nameVal.toUpperCase();
      var isCashItem = isCashSymbol(finalSym);
      var isGold1g = isPhysicalGoldSymbol(finalSym);
      var isKrFinal = typeof isKoreanCodePattern === 'function' ? isKoreanCodePattern(finalSym) : /^\d[0-9A-Z]{5}$/.test(finalSym);
      var isUsd = isCashItem ? (finalSym === 'CASH_USD' || curVal === 'USD') : (!isGold1g && !isKrFinal && curVal === 'USD');
      var finalCurrency = isUsd ? 'USD' : 'KRW';
      var unitPrice = isCashItem ? getCashUnitPrice(finalSym) : (avgVal > 0 ? avgVal : 1);
      var addPrincipalKRW = Math.round(qtyVal * unitPrice * (isUsd ? fx : 1));
      var guessedDiv = guessDividendInfo(finalSym, nameVal || resolved.name, bucketVal);
      var displayName = nameVal || resolved.name || finalSym;

      var existing = state.holdings.find(function(h) {
        if (!h) return false;
        var hSym = String(h.symbol || h.id || '').toUpperCase().trim();
        return hSym === finalSym && getHoldingAccountCategory(h) === accountType;
      });

      if (existing) {
        var prevCost = (Number(existing.qty) || 0) * (Number(existing.avgBuyPrice) || Number(existing.price) || 0);
        var nextQty = Number(((Number(existing.qty) || 0) + qtyVal).toFixed(6));
        existing.qty = nextQty;
        if (!isCashItem && nextQty > 0) {
          existing.avgBuyPrice = Number(((prevCost + qtyVal * unitPrice) / nextQty).toFixed(4));
        }
        existing.principalKRW = getHoldingPrincipalKRW(existing, fx) + addPrincipalKRW;
        existing.bucket = bucketVal;
        existing.account = finalAccount;
        existing.accountCategory = accountType;
        if (isCashItem) markCashHoldingChanged(existing, qtyVal, isUsd, '캡처 자동 추가', '');
        else markHoldingTradeChanged(existing, qtyVal, '캡처 자동 추가');
      } else {
        var newObj = {
          id: (isCashItem ? 'CASH_' : 'OCR_') + finalSym + '_' + Date.now() + '_' + i,
          symbol: finalSym,
          name: displayName,
          bucket: bucketVal,
          account: finalAccount,
          accountCategory: accountType,
          currency: finalCurrency,
          qty: qtyVal,
          price: unitPrice,
          avgBuyPrice: unitPrice,
          principalKRW: addPrincipalKRW,
          divYield: isCashItem ? 0 : guessedDiv.divYield,
          divFreq: isCashItem ? 'none' : guessedDiv.divFreq,
          builtIn: false
        };
        if (isCashItem) markCashHoldingChanged(newObj, qtyVal, isUsd, '캡처 자동 등록', '');
        else markHoldingTradeChanged(newObj, qtyVal, '캡처 자동 등록');
        state.holdings.push(newObj);
      }

      if (!isCashItem && isIsaAccountName(accountType) && addPrincipalKRW > 0) {
        adjustAnnualIsaDeposit(addPrincipalKRW);
      }
      addedCount++;
    }

    if (addedCount > 0) {
      saveState();
      populateTradeSelect();
      renderAll();
      var reviewBox = document.getElementById('ocrReviewBox');
      var previewWrap = document.getElementById('ocrPreviewWrap');
      var statusEl = document.getElementById('ocrStatusText');
      if (reviewBox) reviewBox.style.display = 'none';
      if (previewWrap) previewWrap.style.display = 'none';
      if (statusEl) statusEl.style.display = 'none';
      syncMarketData(false);
      showToast(addedCount + '개 종목이 내 자산에 일괄 등록되었습니다');
    } else {
      showToast('등록할 유효한 종목이 없습니다');
    }
  } finally {
    if (applyBtn) { applyBtn.disabled = false; applyBtn.textContent = '선택 종목 내 자산에 일괄 등록'; }
  }
}

document.addEventListener('DOMContentLoaded', function() {
  var pickBtn = document.getElementById('btnPickOcrImage');
  var fileInp = document.getElementById('ocrScreenshotInput');
  var clearBtn = document.getElementById('btnClearOcrReview');
  var applyBtn = document.getElementById('btnApplyOcrItems');

  if (pickBtn && fileInp) {
    pickBtn.addEventListener('click', function() {
      fileInp.value = '';
      fileInp.click();
    });
    fileInp.addEventListener('change', function(e) {
      var f = e.target && e.target.files && e.target.files[0];
      if (f) handleOcrImageUpload(f);
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener('click', function() {
      var reviewBox = document.getElementById('ocrReviewBox');
      var previewWrap = document.getElementById('ocrPreviewWrap');
      var statusEl = document.getElementById('ocrStatusText');
      if (reviewBox) reviewBox.style.display = 'none';
      if (previewWrap) previewWrap.style.display = 'none';
      if (statusEl) statusEl.style.display = 'none';
    });
  }
  if (applyBtn) {
    applyBtn.addEventListener('click', applyOcrReviewedItems);
  }
});


/* === v45 Batch Buy Modal & Alert Diagnostics Toggle === */
function recalcBatchBuyModalTotal() {
  var listEl = document.getElementById('batchBuyItemsList');
  var sumEl = document.getElementById('batchBuyTotalSummary');
  if (!listEl || !sumEl) return;
  var fx = Number(state.fxRate) || 1327.73;
  var rows = Array.prototype.slice.call(listEl.querySelectorAll('.batch-buy-row[data-bbholdingid]'));
  var selectedCount = 0;
  var totalKRW = 0;

  rows.forEach(function(row) {
    var chk = row.querySelector('.bb-row-chk');
    var isChecked = !chk || !!chk.checked;
    row.style.opacity = isChecked ? '1' : '0.52';
    var qty = parseFloat((row.querySelector('.bb-qty-inp') && row.querySelector('.bb-qty-inp').value) || '0');
    var price = parseFloat((row.querySelector('.bb-price-inp') && row.querySelector('.bb-price-inp').value) || '0');
    var isUsd = row.getAttribute('data-bbcur') === 'USD';
    var rowKrw = (isFinite(qty) && qty > 0 && isFinite(price) && price > 0)
      ? Math.round(qty * price * (isUsd ? fx : 1))
      : 0;
    var subEl = row.querySelector('.bb-row-est');
    if (subEl) subEl.textContent = '실체결 약 ' + formatKRW(rowKrw);
    if (isChecked && rowKrw > 0) {
      selectedCount++;
      totalKRW += rowKrw;
    }
  });

  sumEl.textContent = '선택 ' + selectedCount + '건 · 총 ' + formatKRW(totalKRW);
}

function openBatchBuyModal() {
  var modal = document.getElementById('batchBuyModal');
  var listEl = document.getElementById('batchBuyItemsList');
  var useCashChk = document.getElementById('batchBuyUseCashChk');
  if (!modal || !listEl) return;

  if (useCashChk) {
    useCashChk.checked = (state.budgetSourceMode !== 'NEW');
  }

  var priorities = Array.isArray(window._latestPrioritiesCache) ? window._latestPrioritiesCache : [];
  var allocBuckets = priorities.filter(function(p) { return p && !p.isPureCashBucket && p.eligible && Number(p.allocKRW) >= 1000; });
  if (!allocBuckets.length) {
    showToast('배분된 매수 추천 버킷이 없습니다');
    return;
  }

  var fx = Number(state.fxRate) || 1327.73;
  var rowsHtml = [];
  var validRowCount = 0;
  var esc = typeof escapeHtml === 'function' ? escapeHtml : function(v) { return String(v || ''); };

  allocBuckets.forEach(function(p, idx) {
    var topBuy = p.buyCandidates && p.buyCandidates[0];
    var targetH = null;
    if (topBuy) {
      targetH = (state.holdings || []).find(function(x) {
        if (!x || isCashHoldingItem(x)) return false;
        var xSym = String(x.symbol || x.id || '').toUpperCase().trim();
        return x.bucket === p.key && xSym === String(topBuy.ticker || '').toUpperCase().trim() &&
          String(x.account || '일반계좌') === String(topBuy.account || '일반계좌');
      }) || (state.holdings || []).find(function(x) {
        if (!x || isCashHoldingItem(x)) return false;
        var xSym = String(x.symbol || x.id || '').toUpperCase().trim();
        return x.bucket === p.key && xSym === String(topBuy.ticker || '').toUpperCase().trim();
      });
    }
    if (!targetH) {
      targetH = (state.holdings || []).find(function(x) { return x && !isCashHoldingItem(x) && x.bucket === p.key; });
    }

    var allocKRW = Number(p.allocKRW) || 0;
    if (!targetH) {
      rowsHtml.push(
        '<div class="batch-buy-row" style="background:#fffbeb; border-color:#fde68a;">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">' +
            '<span style="font-size:0.76rem; font-weight:800; color:#92400e;">' + (idx + 1) + '. [' + esc(p.key) + '] 종목 미등록</span>' +
            '<span style="font-size:0.73rem; font-weight:800; color:#b45309;">배정 ' + formatKRW(allocKRW) + '</span>' +
          '</div>' +
          '<div style="font-size:0.69rem; color:#92400e; margin-top:4px;">내 자산 탭에서 이 버킷에 매수할 종목을 먼저 1개 이상 등록하면 일괄 체결에 자동 포함됩니다.</div>' +
        '</div>'
      );
      return;
    }

    validRowCount++;
    var isUsd = targetH.currency === 'USD';
    var unitPrice = Number(targetH.price) || Number(targetH.avgBuyPrice) || 1;
    var nativeBudget = isUsd ? (allocKRW / fx) : allocKRW;
    var estQty = unitPrice > 0 ? Number((nativeBudget / unitPrice).toFixed(4)) : 0;
    var estKrw = Math.round(estQty * unitPrice * (isUsd ? fx : 1));
    var unitLbl = getHoldingUnitLabel(targetH);

    rowsHtml.push(
      '<div class="batch-buy-row" data-bbholdingid="' + esc(targetH.id) + '" data-bbcur="' + (isUsd ? 'USD' : 'KRW') + '">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">' +
          '<label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-size:0.78rem; font-weight:800; color:#0f172a;">' +
            '<input type="checkbox" class="bb-row-chk" checked style="width:15px; height:15px; accent-color:#1d4ed8;" />' +
            '<span>' + (idx + 1) + '. ' + esc(targetH.name) + ' <span class="acct-tag">' + esc(getCleanAccountBadgeText(targetH)) + '</span></span>' +
          '</label>' +
          '<span style="font-size:0.72rem; font-weight:800; color:#047857;">배정 ' + formatKRW(allocKRW) + ' · <span class="bb-row-est">실체결 약 ' + formatKRW(estKrw) + '</span></span>' +
        '</div>' +
        '<div class="batch-buy-grid">' +
          '<div><label>매수 수량 (' + unitLbl + ')</label><input type="number" class="inline-inp bb-qty-inp" value="' + estQty + '" step="any" min="0" style="width:100%; background:#ffffff; padding:5px 7px;" /></div>' +
          '<div><label>체결 단가 (' + (isUsd ? '$' : '원') + ')</label><input type="number" class="inline-inp bb-price-inp" value="' + unitPrice + '" step="any" min="0" style="width:100%; background:#ffffff; padding:5px 7px;" /></div>' +
        '</div>' +
      '</div>'
    );
  });

  if (!validRowCount) {
    showToast('배분 버킷에 등록된 매수 가능 종목이 없습니다');
    return;
  }

  listEl.innerHTML = rowsHtml.join('');
  if (!listEl._bbBoundLiveRecalc) {
    listEl._bbBoundLiveRecalc = true;
    listEl.addEventListener('input', recalcBatchBuyModalTotal);
    listEl.addEventListener('change', recalcBatchBuyModalTotal);
  }
  recalcBatchBuyModalTotal();
  modal.classList.add('is-open');
}

function submitBatchBuyOrders() {
  var listEl = document.getElementById('batchBuyItemsList');
  var modal = document.getElementById('batchBuyModal');
  var useCashChk = document.getElementById('batchBuyUseCashChk');
  if (!listEl) return;

  var rows = Array.prototype.slice.call(listEl.querySelectorAll('.batch-buy-row[data-bbholdingid]'));
  var useCash = !useCashChk || !!useCashChk.checked;
  var fx = Number(state.fxRate) || 1327.73;
  var now = new Date();
  var logYear = now.getFullYear();
  var dateStr = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

  var executedCount = 0;
  rows.forEach(function(row, idx) {
    var chk = row.querySelector('.bb-row-chk');
    if (chk && !chk.checked) return;
    var hId = row.getAttribute('data-bbholdingid');
    var h = (state.holdings || []).find(function(x) { return x && x.id === hId; });
    if (!h) return;

    var qty = parseFloat((row.querySelector('.bb-qty-inp') && row.querySelector('.bb-qty-inp').value) || '0');
    var price = parseFloat((row.querySelector('.bb-price-inp') && row.querySelector('.bb-price-inp').value) || '0');
    if (!isFinite(qty) || qty <= 0 || !isFinite(price) || price <= 0) return;

    var mult = h.currency === 'USD' ? fx : 1;
    var acctCat = getHoldingAccountCategory(h);
    var prevAvg = Number(h.avgBuyPrice) || Number(h.price) || price;
    var prevQty = Number(h.qty) || 0;
    var prevPrincipalBuy = getHoldingPrincipalKRW(h, fx);
    var addedPrincipalKRW = Math.round(qty * price * mult);
    var nextQty = Number((prevQty + qty).toFixed(6));
    var buyUnitAmt = qty * price;

    var cashDeduct = useCash
      ? deductCashForBuyHolding(h.account || acctCat, h.currency || 'KRW', buyUnitAmt, fx, h.name, acctCat)
      : null;

    h.qty = nextQty;
    h.avgBuyPrice = Number((nextQty > 0 ? ((prevQty * prevAvg + qty * price) / nextQty) : price).toFixed(4));
    h.principalKRW = prevPrincipalBuy + addedPrincipalKRW;
    h.price = price;
    var buyPriceDisp = h.currency === 'USD' ? ('$' + Number(price).toFixed(2)) : (Math.round(price).toLocaleString('ko-KR') + '원');
    markHoldingTradeChanged(h, qty, '일괄 매수 · ' + buyPriceDisp);

    var isIsaTrade = isIsaAccountName(acctCat);
    var prevIsaBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
    if (isIsaTrade) adjustAnnualIsaDeposit(addedPrincipalKRW);
    var nextIsaBal = Math.max(0, Math.round(Number(state.isaInitialBalanceKRW) || 0));
    var isaBalDelta = isIsaTrade ? Math.max(0, nextIsaBal - prevIsaBal) : 0;

    state.logs.unshift({
      logId: Date.now() + idx * 11 + Math.floor(Math.random() * 100),
      side: 'BUY',
      year: logYear,
      date: dateStr + ' (일괄배분)',
      tickerId: h.id,
      name: h.name,
      account: h.account || acctCat,
      accountCategory: acctCat,
      currency: h.currency,
      qty: qty,
      price: price,
      prevAvgBuyPrice: prevAvg,
      deltaPrincipalKRW: addedPrincipalKRW,
      isaAnnualAddedKRW: isIsaTrade ? addedPrincipalKRW : 0,
      isaInitialBalanceAddedKRW: isaBalDelta,
      cashDeductedId: cashDeduct ? cashDeduct.cashId : null,
      cashDeductedQty: cashDeduct ? cashDeduct.deductedQty : 0,
      cashDeductedPrincipalKRW: cashDeduct ? cashDeduct.deductedPrincipalKRW : 0,
      cashDeductSummary: cashDeduct ? cashDeduct.summaryText : '',
      cashDeductions: cashDeduct ? cashDeduct.deductions : []
    });
    executedCount++;
  });

  if (executedCount > 0) {
    saveState();
    populateTradeSelect();
    renderAll();
    if (modal) modal.classList.remove('is-open');
    showToast('오늘 배분안 ' + executedCount + '건이 일괄 체결 반영되었습니다');
  } else {
    showToast('반영할 유효한 매수 수량/단가를 확인해 주세요');
  }
}

document.addEventListener('click', function(e) {
  if (!e.target) return;
  if (e.target.closest('[data-togglealertdiag]')) {
    if (typeof isAlertDiagExpanded !== 'undefined') isAlertDiagExpanded = !isAlertDiagExpanded;
    var extraBox = document.getElementById('alertDiagExtraBox');
    var btn = e.target.closest('[data-togglealertdiag]');
    if (extraBox && btn) {
      var cnt = extraBox.children.length;
      extraBox.style.display = isAlertDiagExpanded ? 'block' : 'none';
      btn.textContent = isAlertDiagExpanded ? '진단 상세 접기 ▲' : ('실탄·현금비율·스위칭 진단 상세 (' + cnt + '건) ▼');
    }
    return;
  }
  if (e.target.closest('#btnOpenBatchBuyModal')) {
    openBatchBuyModal();
    return;
  }
  if (e.target.closest('#btnCloseBatchBuyModal') || e.target.id === 'batchBuyModal') {
    var bm = document.getElementById('batchBuyModal');
    if (bm) bm.classList.remove('is-open');
    return;
  }
  if (e.target.closest('#btnSubmitBatchBuy')) {
    submitBatchBuyOrders();
    return;
  }
});


/* === v47 Error Popup, Sync Conflict Modal & Trade Log Filter Listeners === */
document.addEventListener('click', function(e) {
  if (!e.target) return;
  if (e.target.closest('#btnCloseErrorAlertModal') || e.target.id === 'errorAlertModal') {
    var em = document.getElementById('errorAlertModal');
    if (em) em.classList.remove('is-open');
    return;
  }
  if (e.target.closest('#btnKeepLocalOverCloud')) {
    var cm1 = document.getElementById('syncConflictModal');
    if (cm1) cm1.classList.remove('is-open');
    window._pendingRemoteSyncData = null;
    pushPortfolioToRemoteSync({ silent: false, forceOverwrite: true });
    return;
  }
  if (e.target.closest('#btnApplyCloudOverLocal')) {
    var cm2 = document.getElementById('syncConflictModal');
    if (cm2) cm2.classList.remove('is-open');
    var pending = window._pendingRemoteSyncData;
    window._pendingRemoteSyncData = null;
    if (pending && pending.remote && typeof pending.remote === 'object') {
      var mergedDirect = Object.assign({}, state, pending.remote, {
        charts: state.charts || {},
        techMeta: state.techMeta || {},
        biotechNews: Array.isArray(state.biotechNews) ? state.biotechNews : []
      });
      var normDirect = typeof normalizeLoadedSnapshot === 'function' ? normalizeLoadedSnapshot(mergedDirect) : mergedDirect;
      if (normDirect && Array.isArray(normDirect.holdings)) {
        state = normDirect;
        if (pending.updatedAt || pending.remote.updatedAt) {
          state.localEditedAt = String(pending.updatedAt || pending.remote.updatedAt);
        }
        ensureBucketsAndIndicators(state);
        window._suppressLocalEditStamp = true;
        try { saveState(); } finally { window._suppressLocalEditStamp = false; }
        var nowC = new Date();
        var stampC = (nowC.getMonth() + 1) + '/' + nowC.getDate() + ' ' + String(nowC.getHours()).padStart(2, '0') + ':' + String(nowC.getMinutes()).padStart(2, '0');
        var infoC = '충돌 해결(클라우드 반영): ' + stampC;
        try {
          localStorage.setItem(REMOTE_SYNC_LAST_STORAGE, infoC);
          if (pending.remoteSig) localStorage.setItem(REMOTE_LAST_PUSHED_SIG_STORAGE, pending.remoteSig);
          if (pending.updatedAt) localStorage.setItem(REMOTE_LAST_APPLIED_AT_STORAGE, String(pending.updatedAt));
        } catch (errC) {}
        populateBucketSelect();
        populateTradeSelect();
        renderRemoteSyncStatusUi(isRemoteAutoSyncEnabled() ? '자동 동기화 활성' : '동기화 완료', infoC, true);
        renderAll();
        syncMarketData(false);
        showToast('클라우드 최신 데이터가 즉시 반영되었습니다');
        return;
      }
    }
    pullPortfolioFromRemoteSync({ silent: false, forceOverwrite: true });
    return;
  }
  var logSideChip = e.target.closest('#tradeLogSideStrip [data-logside]');
  if (logSideChip) {
    activeTradeLogSide = logSideChip.getAttribute('data-logside') || 'ALL';
    document.querySelectorAll('#tradeLogSideStrip .filter-chip').forEach(function(c) {
      c.classList.toggle('active', c === logSideChip);
    });
    renderAll();
    return;
  }
});

document.addEventListener('DOMContentLoaded', function() {
  var logSearchInp = document.getElementById('tradeLogSearchInput');
  if (logSearchInp) {
    logSearchInp.addEventListener('input', function() {
      activeTradeLogSearch = this.value || '';
      renderAll();
    });
  }
});


/* === v48 Compact Market & Portfolio Calendar === */
var isMarketCalendarOpen = false;

function getNthWeekdayOfMonth(year, month1to12, weekday0to6, nth) {
  var first = new Date(year, month1to12 - 1, 1);
  var offset = (weekday0to6 - first.getDay() + 7) % 7;
  var day = 1 + offset + (nth - 1) * 7;
  return new Date(year, month1to12 - 1, day);
}

function getLastWeekdayOfMonth(year, month1to12, weekday0to6) {
  var last = new Date(year, month1to12, 0);
  var offset = (last.getDay() - weekday0to6 + 7) % 7;
  return new Date(year, month1to12 - 1, last.getDate() - offset);
}

function buildUpcomingPortfolioEvents() {
  var now = new Date();
  var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var y = todayStart.getFullYear();
  var events = [];

  function pushEvent(dt, tag, title, shortTitle, note, kind) {
    if (!dt || isNaN(dt.getTime())) return;
    var target = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
    var diffDays = Math.round((target - todayStart) / 86400000);
    if (diffDays < 0 || diffDays > 65) return;
    var dStr = (target.getMonth() + 1) + '/' + target.getDate();
    var ddayLabel = diffDays === 0 ? 'D-Day' : ('D-' + diffDays);
    events.push({
      ts: target.getTime(),
      diffDays: diffDays,
      ddayLabel: ddayLabel,
      dateLabel: dStr,
      tag: tag,
      title: title,
      shortTitle: shortTitle || title,
      note: note || '',
      kind: kind || 'macro'
    });
  }

  // 1) FOMC key policy dates (2026-2027 schedule)
  var fomcDates = [
    [2026, 1, 28], [2026, 3, 18], [2026, 4, 29], [2026, 6, 17],
    [2026, 7, 29], [2026, 9, 16], [2026, 10, 28], [2026, 12, 16],
    [2027, 1, 27], [2027, 3, 17], [2027, 4, 28], [2027, 6, 16]
  ];
  fomcDates.forEach(function(arr) {
    pushEvent(new Date(arr[0], arr[1] - 1, arr[2]), '거시', 'FOMC 금리 결정·점도표', 'FOMC 금리결정', '나스닥·환율·금 변동성 확대 유의', 'macro');
  });

  // 2) Monthly US Jobs (1st Friday) & US CPI (~12th) & Quadruple Witching
  [0, 1, 2].forEach(function(mOffset) {
    var base = new Date(y, todayStart.getMonth() + mOffset, 1);
    var yr = base.getFullYear();
    var mo = base.getMonth() + 1;

    var nfp = getNthWeekdayOfMonth(yr, mo, 5, 1);
    pushEvent(nfp, '거시', '미국 비농업 고용보고서', '미 고용보고서', '금리·달러 방향성 핵심 지표', 'macro');

    var cpiDay = new Date(yr, mo - 1, 12);
    if (cpiDay.getDay() === 0) cpiDay.setDate(14);
    else if (cpiDay.getDay() === 6) cpiDay.setDate(13);
    pushEvent(cpiDay, '거시', '미국 CPI 소비자물가지수', '미 CPI 물가', '발표 전후 분할 매수 간격 점검', 'macro');

    if (mo === 3 || mo === 6 || mo === 9 || mo === 12) {
      var witch = getNthWeekdayOfMonth(yr, mo, 5, 3);
      pushEvent(witch, '수급', '미국 네 마녀의 날 (선물·옵션 만기)', '미 네마녀 만기', '장 마감 수급 변동성 주의', 'macro');
    }
  });

  // 3) Holding-specific & routine events
  var holdings = Array.isArray(state.holdings) ? state.holdings : [];
  var hasSchd = holdings.some(function(h) { return h && /SCHD|452360|배당다우/i.test(String((h.symbol || '') + ' ' + (h.name || ''))); });
  var hasMonthlyDiv = holdings.some(function(h) { return h && h.divFreq === 'monthly' && Number(h.qty) > 0; });
  var hasCgtTaxable = holdings.some(function(h) { return h && typeof isOverseasCgtSubject === 'function' && isOverseasCgtSubject(h) && Number(h.qty) > 0; });

  if (hasSchd) {
    [y, y + 1].forEach(function(yr) {
      var recon = getNthWeekdayOfMonth(yr, 3, 5, 3);
      pushEvent(recon, '종목', 'SCHD 연례 종목 리밸런싱 주간', 'SCHD 리밸런싱', '구성종목 교체 및 배당수익률 재산정', 'div');
    });
    [3, 6, 9, 12].forEach(function(mo) {
      [y, y + 1].forEach(function(yr) {
        var exD = getNthWeekdayOfMonth(yr, mo, 3, 4);
        pushEvent(exD, '배당', 'SCHD 분기 배당락 예상 주간', 'SCHD 배당락', '배당락 전일 매수 시 분기 배당 수령', 'div');
      });
    });
  }

  if (hasMonthlyDiv) {
    [0, 1].forEach(function(mOffset) {
      var baseM = new Date(y, todayStart.getMonth() + mOffset, 1);
      var mEnd = getLastWeekdayOfMonth(baseM.getFullYear(), baseM.getMonth() + 1, 5);
      pushEvent(mEnd, '배당', '월배당 ETF 분배금 정산·입금 주간', '월배당 정산', '배당 탭에서 실제 수령액 기록 권장', 'div');
    });
  }

  if (hasCgtTaxable) {
    var cgtDeadline = new Date(y, 11, 28);
    pushEvent(cgtDeadline, '절세', '해외주식 양도세 250만 공제 마감', '양도세 공제마감', '결제일(T+1) 기준 연내 익절·손실상계 마감', 'macro');
  }

  // Deduplicate by title+date and sort ascending
  var seen = {};
  return events.filter(function(ev) {
    var k = ev.dateLabel + '_' + ev.title;
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  }).sort(function(a, b) {
    return a.ts - b.ts;
  }).slice(0, 6);
}

function renderMarketCalendarStrip() {
  var headEl = document.getElementById('marketCalendarHeadline');
  var bodyEl = document.getElementById('marketCalendarBody');
  var chevEl = document.getElementById('marketCalendarChev');
  if (!headEl || !bodyEl) return;

  var events = buildUpcomingPortfolioEvents();
  if (!events.length) {
    headEl.textContent = '향후 2개월 내 주요 일정이 없습니다';
    bodyEl.innerHTML = '<div style="font-size:0.71rem; color:#64748b;">표시할 일정이 없습니다.</div>';
    return;
  }

  var topTwo = events.slice(0, 2).map(function(ev) {
    return ev.dateLabel + ' ' + (ev.shortTitle || ev.title) + ' (' + ev.ddayLabel + ')';
  }).join(' · ');
  headEl.textContent = topTwo;

  bodyEl.style.display = isMarketCalendarOpen ? 'flex' : 'none';
  if (chevEl) {
    chevEl.innerHTML = (isMarketCalendarOpen ? '접기' : '펼치기') + '<span class="p-chev-icon" style="' + (isMarketCalendarOpen ? 'transform:rotate(180deg);' : '') + '">▼</span>';
  }

  bodyEl.innerHTML = events.map(function(ev) {
    var badgeCls = ev.diffDays <= 5 ? 'is-soon' : (ev.kind === 'div' ? 'is-div' : 'is-normal');
    return (
      '<div class="mcal-row">' +
        '<div style="min-width:0; flex:1;">' +
          '<div style="font-weight:800; color:#0f172a;">' + ev.dateLabel + ' · ' + ev.title + '</div>' +
          (ev.note ? '<div style="font-size:0.66rem; color:#64748b; margin-top:1px;">' + ev.note + '</div>' : '') +
        '</div>' +
        '<span class="mcal-dday ' + badgeCls + '">' + ev.ddayLabel + '</span>' +
      '</div>'
    );
  }).join('');
}

document.addEventListener('click', function(e) {
  if (!e.target) return;
  if (e.target.closest('#marketCalendarToggle')) {
    isMarketCalendarOpen = !isMarketCalendarOpen;
    renderMarketCalendarStrip();
  }
});
