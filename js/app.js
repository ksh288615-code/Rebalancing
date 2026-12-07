var activeBioCategory = 'ALL';
var isBioNewsExpanded = false;
var expandedPriorityKeys = {};
var expandedHoldingEditIds = {};
var activeHoldingSort = 'DEFAULT';
var activeHoldingBucketFilter = 'ALL';
var activeTradeLogFilter = 'ALL';

var HOLDING_SORT_LABELS = {
  DEFAULT: '등록순',
  RET_DESC: '수익률 높은순',
  RET_ASC: '수익률 낮은순',
  VAL_DESC: '평가액 큰순',
  DIV_DESC: '배당률 높은순'
};

function safeGetEl(id) {
  return typeof document !== 'undefined' ? document.getElementById(id) : null;
}

function safeSetText(id, text) {
  var el = safeGetEl(id);
  if (el) el.textContent = text;
}

function isCashHoldingItem(h) {
  if (!h) return false;
  var sym = String(h.symbol || h.id || '').toUpperCase().trim();
  if (typeof isCashSymbol === 'function') return isCashSymbol(sym);
  return sym === 'CASH_KRW' || sym === 'CASH_USD' || sym === 'CASH';
}

function getEffectiveCashPrice(sym) {
  if (typeof getCashUnitPrice === 'function') return getCashUnitPrice(sym);
  return 1;
}

function getHoldingSortMetrics(h, fx) {
  var sym = String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
  var isCashItem = isCashHoldingItem(h);
  var effPrice = isCashItem ? getEffectiveCashPrice(sym) : (Number(h.price) || 0);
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
  var stripEl = safeGetEl('bucketFilterStrip');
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
  var listEl = safeGetEl('cashHoldingsList');
  var sumEl = safeGetEl('cashSectionSummary');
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
    var subDisplay = isUsd
      ? (h.bucket + ' · 원화 환산 약 ' + formatKRW(valKRW) + ' · 비중 ' + (grandTotal > 0 ? ((valKRW / grandTotal) * 100).toFixed(1) : '0.0') + '%')
      : (h.bucket + ' · 비중 ' + (grandTotal > 0 ? ((valKRW / grandTotal) * 100).toFixed(1) : '0.0') + '%');

    var cashChangeHtml = '';
    var txCnt = Math.max(0, Math.round(Number(h.cashTxCount) || 0));
    var spentQ = Math.max(0, Number(h.cashSpentTotal) || 0);
    var addedQ = Math.max(0, Number(h.cashAddedTotal) || 0);
    var statParts = [];
    if (txCnt > 0) statParts.push('반영 ' + txCnt + '회');
    if (spentQ > 0) statParts.push('누적 차감 -' + formatCashShortAmt(spentQ, isUsd));
    if (addedQ > 0) statParts.push('누적 합산 +' + formatCashShortAmt(addedQ, isUsd));
    if (q > 0 && h.lastCashChangeReason) {
      statParts.push(h.lastCashChangeReason + (h.lastCashUpdatedAt ? ' (' + h.lastCashUpdatedAt + ')' : ''));
    }
    if (statParts.length) {
      var isPos = q > 0 && String(h.lastCashChangeText || '').indexOf('+') === 0;
      var pillBg = isPos ? '#fef2f2' : '#eff6ff';
      var pillColor = isPos ? '#b91c1c' : '#1d4ed8';
      var pillBorder = isPos ? '#fecaca' : '#bfdbfe';
      cashChangeHtml =
        '<div style="margin-top:4px; font-size:0.68rem; color:' + pillColor + '; font-weight:700;">' +
          (q > 0 && h.lastCashChangeText ? ('<span style="display:inline-block; margin-right:5px; padding:1px 6px; border-radius:4px; background:' + pillBg + '; border:1px solid ' + pillBorder + ';">' + h.lastCashChangeText + '</span>') : '') +
          '<span>' + statParts.join(' · ') + '</span>' +
        '</div>';
    }

    var isEditOpen = !!expandedHoldingEditIds[h.id];
    var bucketOpts = (state.buckets || []).map(function(b) {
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
  if (typeof updateBuyPreview === 'function') updateBuyPreview();
  if (typeof updateSellPreview === 'function') updateSellPreview();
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
  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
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
  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
  var isFearMarket = fng <= 40;
  var isGreedMarket = fng >= 70;
  var budgetInp = safeGetEl('todayBudget');
  var budgetMan = budgetInp ? parseFloat(budgetInp.value) : Number(state.todayBudgetMan || 0);
  var budgetKRW = (!isNaN(budgetMan) && budgetMan > 0) ? budgetMan * 10000 : 0;
  var grandTotal = Number((latestPortfolioSnapshot && latestPortfolioSnapshot.grandTotal) || 0);
  var effectiveTotalForStage = Math.max(0, grandTotal) + budgetKRW;
  var isEarlyStage = effectiveTotalForStage > 0 && effectiveTotalForStage < 10000000;
  var bucketRetPct = Number(p.retPct) || 0;

  if (!hasMixedCash && (p.sellRecommend || p.suppressSellForDilution)) {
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
      if (symStr.length >= 2 && !/^\d{6}$/.test(symStr)) {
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
  var listEl = safeGetEl('biotechNewsList');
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

  var visibleItems = isBioNewsExpanded ? filtered : filtered.slice(0, 3);
  var cardsHtml = visibleItems.map(function(it) {
    var titleHtml = it.link
      ? '<a href="' + it.link + '" target="_blank" rel="noopener noreferrer">' + it.title + '</a>'
      : it.title;
    var hasMatch = it.matchedKeywords && it.matchedKeywords.length > 0;
    var matchBadge = hasMatch ? '<span class="bio-match-pill">내 바이오</span>' : '';
    var matchSub = hasMatch
      ? '<div class="bio-match-sub">종목: ' + it.matchedKeywords.join(', ') + '</div>'
      : '';

    var sigText = it.signal || '중립';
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
      detailLines.push('<div style="font-size:0.69rem; color:#047857; margin-top:3px;"><b>호재:</b> ' + it.positivePoint + '</div>');
    }
    if (it.warningPoint) {
      detailLines.push('<div style="font-size:0.69rem; color:#b91c1c; margin-top:2px;"><b>주의:</b> ' + it.warningPoint + '</div>');
    }
    if (!detailLines.length && it.reason) {
      detailLines.push('<div class="bio-item-reason line-clamp-1">' + it.reason + '</div>');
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
  var scoreEl = safeGetEl('fngBigScore');
  var pillEl = safeGetEl('fngStatePill');
  var markerEl = safeGetEl('fngMarker');
  var guideEl = safeGetEl('fngGuideText');
  var sellInp = safeGetEl('sellReturnThreshold');
  var cryptoEl = safeGetEl('cryptoFngText');

  if (scoreEl) {
    scoreEl.textContent = fng + '점';
    scoreEl.style.color = getFearGreedColor(fng);
  }
  if (pillEl) {
    pillEl.className = 'fng-state-pill' + (fng <= 45 ? ' is-fear' : (fng >= 65 ? ' is-greed' : ''));
    pillEl.textContent = typeof getFearGreedStateLabel === 'function' ? getFearGreedStateLabel(fng) : (fng + '점');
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
    cryptoEl.textContent = typeof getFearGreedLabel === 'function' ? getFearGreedLabel(cfng) : (cfng + '점');
    cryptoEl.style.color = getFearGreedColor(cfng);
  }
  if (guideEl) {
    guideEl.textContent = fng <= 45 ? '공포 · 저점 분할매수 우위' : (fng >= 65 ? '탐욕 · 과열 경계' : '중립 · 지표 기준');
  }
  if (sellInp && document.activeElement !== sellInp) sellInp.value = state.sellReturnThreshold || 25;

  if (typeof syncIsaInputsFromState === 'function') syncIsaInputsFromState();
  var ddInp = safeGetEl('nasdaqDrawdownInput');
  if (ddInp && document.activeElement !== ddInp) ddInp.value = Number(state.nasdaqDrawdownPct) || 0;
}

function renderParamLiveFeedback(res, grandTotal, fx) {
  var fbEl = safeGetEl('paramLiveFeedback');
  var portHintEl = safeGetEl('portfolioIsaStatusHint');
  var budgetInp = safeGetEl('todayBudget');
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
            : '낙폭 ' + swInfo.drawdownPct.toFixed(1) + '% · 금 ' + swInfo.goldPct.toFixed(1) + '%/목표' + swInfo.goldTargetPct.toFixed(0) + '%'))
    : '스위칭 대기';

  fbEl.innerHTML = '<b>' + isaTxt + '</b> · ' + swTxt;
}

function renderBucketDonut(totals, grandTotal) {
  var box = safeGetEl('bucketDonutBox');
  if (!box) return;
  if (grandTotal <= 0) { box.innerHTML = ''; return; }
  var r = 36, cx = 46, cy = 46, strokeW = 13, circumference = 2 * Math.PI * r, offset = 0;
  var slicesSvg = (state.buckets || []).map(function(b) {
    var dashLen = ((totals[b.key] || 0) / grandTotal) * circumference;
    var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + (b.color || '#1d4ed8') + '" stroke-width="' + strokeW + '" stroke-dasharray="' + dashLen.toFixed(2) + ' ' + circumference.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />';
    offset += dashLen;
    return seg;
  }).join('');
  var legendHtml = (state.buckets || []).map(function(b) {
    var pct = ((totals[b.key] || 0) / grandTotal * 100).toFixed(1);
    return '<div class="dl-item"><span><span class="dl-dot" style="background:' + (b.color || '#1d4ed8') + ';"></span><b>' + b.key + '</b></span><span><b>' + pct + '%</b> <span style="color:#64748b;">/ ' + (b.targetPct || 0).toFixed(0) + '%</span></span></div>';
  }).join('');
  box.innerHTML = '<div class="donut-wrap"><svg width="92" height="92" viewBox="0 0 92 92" style="flex-shrink:0;"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#e2e8f0" stroke-width="' + strokeW + '" />' + slicesSvg + '<text x="' + cx + '" y="' + (cy + 3) + '" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="800">배분</text></svg><div class="donut-legend">' + legendHtml + '</div></div>';
}

function renderTradeLogList(fx) {
  var logEl = safeGetEl('tradeLogList');
  if (!logEl) return;
  var allLogs = Array.isArray(state.logs) ? state.logs : [];
  var filteredLogs = allLogs.filter(function(l) {
    if (!l) return false;
    if (activeTradeLogFilter === 'ALL') return true;
    if (activeTradeLogFilter === 'BUY' || activeTradeLogFilter === 'SELL') return l.side === activeTradeLogFilter;
    var cat = typeof getHoldingAccountCategory === 'function' ? getHoldingAccountCategory(l) : (l.account || '일반계좌');
    return cat === activeTradeLogFilter || String(l.account || '').indexOf(activeTradeLogFilter) !== -1;
  });

  if (!filteredLogs.length) {
    logEl.innerHTML = '<div class="empty-state">' + (allLogs.length ? '선택한 필터에 맞는 체결 내역이 없습니다.' : '매수·매도 내역이 없습니다.') + '</div>';
    return;
  }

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
    var deductHtml = (!isSell && deductQty > 0)
      ? ' · <span style="color:#047857; font-weight:700;">현금 -' + formatCashShortAmt(deductQty, l.currency === 'USD') + '</span>'
      : '';
    return '<div class="trade-row"><div>' + (isSell ? '<span class="side-tag-sell">매도</span>' : '<span class="side-tag-buy">매수</span>') + '<b>' + l.name + '</b> · ' + logBadge + ' ' + (isSell ? '-' : '+') + l.qty + ' (' + priceTxt + ')' + gainHtml + creditHtml + deductHtml + '<div style="font-size:0.67rem; color:#64748b; margin-top:1px;">' + l.date + '</div></div><button type="button" class="btn-del-sm" data-logid="' + l.logId + '">취소</button></div>';
  }).join('');
}

function renderAll() {
  try {
    if (typeof ensureBucketsAndIndicators === 'function') ensureBucketsAndIndicators(state);
  } catch (e) {}

  try { renderFearGreedVisual(); } catch (e) {}
  try { if (typeof renderDcaRules === 'function') renderDcaRules(); } catch (e) {}
  try { renderBiotechNews(); } catch (e) {}

  var fx = Number(state.fxRate) || 1327.73;
  safeSetText('fxRateDisplay', fx.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '원');
  var taxInp = safeGetEl('divTaxRate');
  if (taxInp && document.activeElement !== taxInp) taxInp.value = state.divTaxRate;
  safeSetText('goldRateLabel', state.goldSource || 'KRX 금(1g)');
  var displayGold = typeof getLiveGoldKrw1g === 'function' ? getLiveGoldKrw1g() : (Number(state.goldKrw1g) || 0);
  safeSetText('goldRateDisplay', displayGold ? Math.round(displayGold).toLocaleString('ko-KR') + '원' : '수동입력');

  var res = (typeof getBucketTotals === 'function')
    ? getBucketTotals(false)
    : { totals: {}, principalTotals: {}, pnlTotals: {}, returnPctTotals: {}, grandTotal: 0, totalPrincipalKRW: 0, totalPnlKRW: 0, totalReturnPct: 0, weightDeviationPct: 0, fx: fx };

  var totals = res.totals || {};
  var principalTotals = res.principalTotals || {};
  var pnlTotals = res.pnlTotals || {};
  var returnPctTotals = res.returnPctTotals || {};
  var grandTotal = Number(res.grandTotal) || 0;
  var totalPrincipalKRW = Number(res.totalPrincipalKRW) || 0;
  var totalPnlKRW = Number(res.totalPnlKRW) || 0;
  var totalReturnPct = Number(res.totalReturnPct) || 0;
  fx = Number(res.fx) || fx;

  try { renderParamLiveFeedback(res, grandTotal, fx); } catch (e) {}

  var starterBox = safeGetEl('starterGuideBox');
  if (starterBox) {
    starterBox.style.display = ((state.holdings || []).length === 0 && (state.logs || []).length === 0) ? 'block' : 'none';
  }

  var divInfo = (typeof computeDividends === 'function')
    ? computeDividends(grandTotal, fx)
    : { curMonth: new Date().getMonth() + 1, annualNetKRW: 0, items: [] };
  try { if (typeof renderDividendSection === 'function') renderDividendSection(divInfo, grandTotal); } catch (e) {}
  try { if (typeof renderCapitalGainsSection === 'function' && typeof computeCapitalGainsTax === 'function') renderCapitalGainsSection(computeCapitalGainsTax()); } catch (e) {}

  var priorities = (typeof computeUnifiedPriorities === 'function')
    ? computeUnifiedPriorities(res, grandTotal, fx)
    : [];
  try { renderRebalanceAlert(priorities, grandTotal); } catch (e) {}

  var recCashForCard = (typeof computeRecommendedCashAllocation === 'function')
    ? computeRecommendedCashAllocation(res, grandTotal, fx)
    : null;

  var btnApplyRecCashLabel = safeGetEl('btnApplyRecCash');
  if (btnApplyRecCashLabel && recCashForCard) {
    btnApplyRecCashLabel.textContent = '추천 현금 ' + recCashForCard.recPct.toFixed(1) + '% 적용';
  }

  var targetSum = (state.buckets || []).reduce(function(sum, b) { return sum + (Number(b.targetPct) || 0); }, 0);
  var targetSummaryEl = safeGetEl('bucketTargetSummary');
  if (targetSummaryEl) {
    targetSummaryEl.style.color = Math.abs(targetSum - 100) < 0.15 ? '#047857' : '#b45309';
    targetSummaryEl.textContent = '합계 ' + targetSum.toFixed(1) + '%';
  }

  try { if (typeof recordDailySnapshot === 'function') recordDailySnapshot(grandTotal, totalPrincipalKRW, pnlTotals); } catch (e) {}
  latestPortfolioSnapshot = {
    grandTotal: grandTotal,
    totalPrincipalKRW: totalPrincipalKRW,
    annualNetDivKRW: divInfo.annualNetKRW || 0,
    currentWeightGapScore: res.weightDeviationPct || 0
  };

  safeSetText('kpiTotal', formatKRW(grandTotal));
  var deltaEl = safeGetEl('kpiDelta');
  if (deltaEl) {
    if (grandTotal <= 0 && totalPrincipalKRW <= 0) {
      deltaEl.style.color = '#64748b';
      deltaEl.textContent = '종목 입력 대기';
    } else {
      var pnlSign = totalPnlKRW > 0 ? '+' : '';
      deltaEl.style.color = totalPnlKRW > 0 ? '#b91c1c' : (totalPnlKRW < 0 ? '#1d4ed8' : '#64748b');
      deltaEl.textContent = '원금 ' + Math.round(totalPrincipalKRW / 10000).toLocaleString('ko-KR') + '만 · ' + pnlSign + formatKRW(totalPnlKRW) + ' (' + pnlSign + totalReturnPct.toFixed(1) + '%)';
    }
  }

  var top = priorities.find(function(p) { return !p.isPureCashBucket; }) || priorities[0];
  if (top) {
    var hasPortfolioData = grandTotal > 0 || (state.holdings || []).length > 0;
    var topSig = evaluateBuyActionSignal(top);
    safeSetText('kpiTopPick', hasPortfolioData ? top.key : '준비 중');
    safeSetText('kpiTopGap', hasPortfolioData
      ? '[' + topSig.badge + '] ' + top.score + '점 · ' + top.pct.toFixed(1) + '%/' + top.targetPct.toFixed(0) + '%'
      : '종목 추가 필요');
  }

  var prioListEl = safeGetEl('priorityList');
  if (prioListEl) {
    prioListEl.innerHTML = priorities.map(function(p, idx) {
      var rankNum = idx + 1;
      var isPureCash = !!p.isPureCashBucket || !!p.isCashBucket || /현금|예수금|대기|cash/i.test(String(p.key || ''));
      var hasMixedCash = !!p.hasCashInBucket;
      var cashMeta = isPureCash && p.cashMeta ? p.cashMeta : null;
      var sig = evaluateBuyActionSignal(p);
      var isOpen = !!expandedPriorityKeys[p.key];
      var isTrimActive = !isPureCash && !hasMixedCash && p.sellRecommend && sig.level === 'SELL';
      var itemClass = (isTrimActive ? 'trim-alert ' : (!p.eligible ? 'hold-pick ' : (rankNum === 1 ? 'top-pick ' : ''))) +
        (isOpen ? 'is-expanded' : 'is-compact');
      var tagClass = isTrimActive ? 'tag-trim' : (rankNum === 1 && p.eligible ? 'tag-top' : '');
      var tagText = isPureCash
        ? (cashMeta ? cashMeta.badge : sig.badge)
        : (isTrimActive ? '매도·현금확보' : (!p.eligible ? sig.badge : rankNum + '위 · ' + sig.badge));
      var bSign = p.retPct > 0 ? '+' : '';

      var rightBadgeHtml = isPureCash
        ? '<span class="p-hold-pill">' + ((cashMeta && cashMeta.shortTag) || sig.shortTag || '실탄 유지') + '</span>'
        : (isTrimActive
            ? '<span class="p-hold-pill">현금확보 ' + formatKRW(p.trimAmountKRW) + '</span>'
            : (p.eligible && p.allocKRW > 0
                ? '<span class="p-alloc-pill">' + formatKRW(p.allocKRW) + '</span>'
                : '<span class="p-hold-pill">' + (p.bioAdverse ? '주의 보류' : (hasMixedCash ? (sig.shortTag || '현금 포함') : ((p.sellRecommend || p.suppressSellForDilution) ? '적립 희석' : '관망/보류'))) + '</span>'));

      var topBuy = p.buyCandidates && p.buyCandidates[0];
      var buyPickHtml = (!isPureCash && !isTrimActive && p.eligible && topBuy)
        ? '<div class="p-pick-line">추천: ' + topBuy.name + ' [' + getHoldingAccountCategory(topBuy) + '] · RSI ' + topBuy.rsi + '</div>'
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
          return sc.name + ' [' + getCleanAccountBadgeText(sc) + '] (' + rSign + sc.retPct + '%)';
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

      var statLineHtml = isPureCash
        ? ('<span><b>' + p.pct.toFixed(1) + '%</b> / ' + p.targetPct.toFixed(0) + '% · 보유 <b>' + formatKRW(p.val) + '</b></span>')
        : ('<span><b>' + p.pct.toFixed(1) + '%</b> / ' + p.targetPct.toFixed(0) + '% · RSI ' + p.rsi + ' · <b>' + bSign + p.retPct.toFixed(1) + '%</b></span>');

      return (
        '<div class="priority-item ' + itemClass + '" data-priokey="' + encodeURIComponent(p.key) + '">' +
          '<div class="p-head">' +
            '<div><span class="p-tag ' + tagClass + '">' + tagText + '</span><span class="p-name">' + p.key + '</span></div>' +
            '<span class="p-score">' + (isPureCash ? '대기 실탄' : (p.score + '점 · ' + p.volLabel)) + '</span>' +
          '</div>' +
          '<div class="p-compact-row">' +
            statLineHtml +
            rightBadgeHtml +
          '</div>' +
          compactBioTag +
          '<div class="p-detail-collapse">' +
            '<div class="p-rec">' +
              (sig.reason ? '<div class="p-qty-hint">' + sig.reason + '</div>' : '') +
              cashDetailHtml +
              buyPickHtml +
              isaHintHtml +
              qtyHintHtml +
              bioCautionHtml +
              sellDetailHtml +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  try { renderBucketDonut(totals, grandTotal); } catch (e) {}

  var bucketBarsEl = safeGetEl('bucketBars');
  if (bucketBarsEl) {
    var canDeleteBucket = (state.buckets || []).length > 1;
    bucketBarsEl.innerHTML = (state.buckets || []).map(function(b) {
      var tPct = typeof b.targetPct === 'number' ? b.targetPct : (typeof getEqualTargetPct === 'function' ? getEqualTargetPct(state.buckets.length) : 25);
      var val = totals[b.key] || 0, principal = principalTotals[b.key] || 0, pnl = pnlTotals[b.key] || 0, retPct = returnPctTotals[b.key] || 0;
      var pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0, gapVal = Math.max(0, grandTotal * (tPct / 100) - val);
      var overBadge = (grandTotal > 0 && pct > OVERWEIGHT_TRIM_PCT) ? '<span style="margin-left:5px; font-size:0.64rem; background:#fef2f2; color:#b91c1c; padding:1px 5px; border-radius:4px;">30% 초과</span>' : '';
      var pnlSign = pnl > 0 ? '+' : '', pnlColor = pnl > 0 ? '#b91c1c' : (pnl < 0 ? '#1d4ed8' : '#64748b');
      var delBtnHtml = canDeleteBucket ? '<button type="button" class="btn-del-sm" data-delbucket="' + encodeURIComponent(b.key) + '">삭제</button>' : '';
      return '<div class="bucket-row-card"><div class="b-top"><span>' + b.key + overBadge + '</span><div class="b-right"><span class="target-box">목표 <input type="number" class="target-pct-input" data-bucket="' + b.key + '" value="' + tPct + '" min="0" max="100" step="0.5" />%</span>' + delBtnHtml + '</div></div><div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, pct) + '%; background:' + b.color + ';"></div><div class="progress-pin" style="left:' + Math.min(98, Math.max(2, tPct)).toFixed(1) + '%;"></div></div><div class="b-meta"><span><b>' + pct.toFixed(1) + '%</b> · ' + formatKRW(val) + '</span><span style="color:' + pnlColor + '; font-weight:700;">' + pnlSign + formatKRW(pnl) + ' (' + pnlSign + retPct.toFixed(1) + '%)</span></div><div class="b-meta" style="margin-top:2px;"><span>원금 ' + formatKRW(principal) + '</span><span>부족 ' + formatKRW(gapVal) + '</span></div></div>';
    }).join('');
  }

  try { renderCashHoldingsSection(fx, grandTotal); } catch (e) {}

  var allHoldings = Array.isArray(state.holdings) ? state.holdings : [];
  var nonCashHoldings = allHoldings.filter(function(item) {
    return item && !isCashHoldingItem(item);
  });
  try { renderBucketFilterStrip(nonCashHoldings); } catch (e) {}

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
  safeSetText('accountFilterSummary', acctLabel + ' · ' + bucketLabel + ' · ' + sortLabel + ' · ' + filtered.length + '종목 · ' + formatKRW(filteredSum));

  var holdingsEl = safeGetEl('holdingsList');
  if (holdingsEl) {
    if (!filtered.length) {
      holdingsEl.innerHTML = nonCashHoldings.length ? '<div class="empty-state">선택한 계좌·버킷 조건에 맞는 투자 종목이 없습니다.</div>' : '<div class="empty-state">등록된 투자 종목이 없습니다.</div>';
    } else {
      holdingsEl.innerHTML = filtered.map(function(h) {
        var sym = String(h.symbol || h.id || '').toUpperCase().trim();
        var effPrice = Number(h.price) || 0;
        var mult = h.currency === 'USD' ? fx : 1, valKRW = h.qty * effPrice * mult, pKRW = typeof getHoldingPrincipalKRW === 'function' ? getHoldingPrincipalKRW(h, fx) : valKRW;
        var itemPnlKRW = valKRW - pKRW;
        var itemRetPct = pKRW > 0 ? (itemPnlKRW / pKRW) * 100 : 0;
        var pnlClass = itemPnlKRW > 0 ? 'pnl-up' : (itemPnlKRW < 0 ? 'pnl-dn' : 'pnl-flat'), pnlSign = itemPnlKRW > 0 ? '+' : '';
        var isGold1g = typeof isPhysicalGoldSymbol === 'function' ? isPhysicalGoldSymbol(sym) : false;
        var unitLabel = typeof getHoldingUnitLabel === 'function' ? getHoldingUnitLabel(h) : '주';
        var extActive = typeof isExtendedConnectedForHolding === 'function' ? isExtendedConnectedForHolding(h) : false;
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
        var bucketOpts = (state.buckets || []).map(function(b) { return '<option value="' + b.key + '"' + (h.bucket === b.key ? ' selected' : '') + '>' + b.key + '</option>'; }).join('');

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

        return (
          '<div class="holding-card">' +
            '<div class="h-top">' +
              '<div>' +
                '<div class="h-title">' + h.name + '<span class="acct-tag">' + acctBadgeText + '</span>' + sessionTag + '</div>' +
                '<div class="h-sub">' + subMetaStr + '</div>' +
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
              '<div class="h-controls">' +
                '<span class="locked-tag is-unlockable" data-editprincipal="' + h.id + '">원금수정</span>' +
                '<select class="hold-input inline-inp" data-id="' + h.id + '" data-field="bucket">' + bucketOpts + '</select>' +
                '<select class="hold-input inline-inp" data-id="' + h.id + '" data-field="account">' + acctOpts + '</select>' +
                '<span>' + unitLabel + ' <input type="number" class="hold-input inline-inp" data-id="' + h.id + '" data-field="qty" value="' + h.qty + '" step="any" style="width:68px;" /></span>' +
                '<span>배당% <input type="number" class="hold-input inline-inp" data-id="' + h.id + '" data-field="divYield" value="' + (h.divYield || 0) + '" step="0.1" min="0" max="100" style="width:42px;" /></span>' +
                '<select class="hold-input inline-inp" data-id="' + h.id + '" data-field="divFreq">' +
                  '<option value="monthly"' + (freq === 'monthly' ? ' selected' : '') + '>월배당</option>' +
                  '<option value="quarterly"' + (freq === 'quarterly' ? ' selected' : '') + '>분기</option>' +
                  '<option value="semiannual"' + (freq === 'semiannual' ? ' selected' : '') + '>반기</option>' +
                  '<option value="annual"' + (freq === 'annual' ? ' selected' : '') + '>연배당</option>' +
                  '<option value="none"' + (freq === 'none' ? ' selected' : '') + '>무배당</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }
  }

  try { renderTradeLogList(fx); } catch (e) {}
  try { refreshTradePreview(); } catch (e) {}
  try { if (typeof renderAssetHistoryChart === 'function') renderAssetHistoryChart(totalPrincipalKRW); } catch (e) {}
  try { if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); } catch (e) {}
  try { if (typeof renderCharts === 'function') renderCharts(); } catch (e) {}
}

function setTradeSide(side) {
  activeTradeSide = side === 'SELL' ? 'SELL' : 'BUY';
  var btnBuy = safeGetEl('btnModeBuy'), btnSell = safeGetEl('btnModeSell');
  var qtyLbl = safeGetEl('tradeQtyLabel'), ratioRow = safeGetEl('sellRatioChips'), submitBtn = safeGetEl('btnAddTrade');
  var amtHelper = safeGetEl('buyAmountHelperBox');
  var qtyInp = safeGetEl('tradeQty');
  var amtInp = safeGetEl('tradeAmountInput');
  var box = safeGetEl('sellPreviewBox');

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
  if (activeTradeSide === 'SELL') {
    if (qtyLbl) qtyLbl.textContent = '매도 수량';
    if (submitBtn) { submitBtn.textContent = '매도 반영 및 현금 합산'; submitBtn.classList.add('btn-sell-mode'); }
    if (typeof updateSellPreview === 'function') updateSellPreview();
  } else {
    if (qtyLbl) qtyLbl.textContent = '매수 수량';
    if (submitBtn) { submitBtn.textContent = '매수 반영 및 비중 재계산'; submitBtn.classList.remove('btn-sell-mode'); }
    if (typeof updateBuyPreview === 'function') updateBuyPreview();
  }
}

function updateSellPreview() {
  var box = safeGetEl('sellPreviewBox');
  if (!box) return;
  if (activeTradeSide !== 'SELL') { box.style.display = 'none'; return; }
  var sel = safeGetEl('tradeTicker');
  var h = sel ? (state.holdings || []).find(function(x) { return x.id === sel.value; }) : null;
  if (!h) { box.style.display = 'none'; return; }
  var qty = parseFloat(safeGetEl('tradeQty').value) || 0;
  var symU = String(h.symbol || h.id || '').toUpperCase().trim();
  var sellPrice = isCashHoldingItem(h) ? getEffectiveCashPrice(symU) : (parseFloat(safeGetEl('tradePrice').value) || 0);
  var avgCost = Number(h.avgBuyPrice) || Number(h.price) || 0;
  var fx = Number(state.fxRate) || 1327.73;
  var gainKRW = h.currency === 'USD' ? (sellPrice - avgCost) * qty * fx : (sellPrice - avgCost) * qty;
  var proceedsUnit = qty * sellPrice;
  var proceedsTxt = proceedsUnit > 0
    ? (h.currency === 'USD'
        ? '$' + proceedsUnit.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' (약 ' + formatKRW(proceedsUnit * fx) + ')'
        : formatKRW(proceedsUnit))
    : '-';

  var maxQty = Number(h.qty) || 0;
  var isOverQty = qty > maxQty + 1e-9;
  var overWarnHtml = isOverQty
    ? '<div style="color:#b91c1c; font-weight:800; margin-top:2px;">⚠️ 보유 수량(' + maxQty + ')을 초과했습니다. 최대 ' + maxQty + '까지만 매도할 수 있습니다.</div>'
    : '';

  box.style.display = 'block';
  var unitTxt = h.currency === 'USD' ? '평단 $' + avgCost.toFixed(2) + ' → 매도 $' + sellPrice.toFixed(2) : '평단 ' + Math.round(avgCost).toLocaleString('ko-KR') + '원 → 매도 ' + Math.round(sellPrice).toLocaleString('ko-KR') + '원';
  box.innerHTML =
    '<div>계좌: <b>' + getCleanAccountBadgeText(h) + '</b> · 보유 <b>' + maxQty + '</b> · ' + unitTxt + '</div>' +
    overWarnHtml +
    (!isCashHoldingItem(h) ? ('<div>매도 현금 합산 예정: <b style="color:#047857;">' + proceedsTxt + '</b></div>') : '') +
    '<div>예상 실현손익: <b style="color:' + (gainKRW >= 0 ? '#b91c1c' : '#1d4ed8') + ';">' + (gainKRW > 0 ? '+' : '') + formatKRW(gainKRW) + '</b></div>';
}

async function syncMarketData(manualNotify) {
  var btn = safeGetEl('btnSyncMarket');
  var statusEl = safeGetEl('syncStatus');
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = '시세·환율·장외가 동기화 중...';

  try {
    var holdingTickers = (state.holdings || []).map(function(h) {
      return String(h.symbol || h.id || '').trim().toUpperCase();
    }).filter(function(sym) {
      return sym && !(typeof isCashSymbol === 'function' ? isCashSymbol(sym) : isCashHoldingItem({ symbol: sym }));
    });
    var customTickers = Array.isArray(state.customChartSymbols) ? state.customChartSymbols : [];
    var tickersQuery = Array.from(new Set(holdingTickers.concat(customTickers))).join(',');
    var bioQuery = getUserBioSearchQueryParam();
    var url = '/api/market?tickers=' + encodeURIComponent(tickersQuery) + '&extra=SP500,NQ,ES,YM,RTY,SOX,KOSPI,KOSPI_NIGHT,BTC,ETH,GOLD&extended=1' + bioQuery + '&t=' + Date.now();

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
    if (data.regularPrices) state.regularPrices = Object.assign({}, state.regularPrices || {}, data.regularPrices);
    if (data.prePostPrices) state.extPrices = Object.assign({}, state.extPrices || {}, data.prePostPrices);
    if (data.priceSources) state.priceSources = Object.assign({}, state.priceSources || {}, data.priceSources);
    if (data.charts) state.charts = Object.assign({}, state.charts || {}, data.charts);
    if (Array.isArray(data.biotechNews)) state.biotechNews = data.biotechNews;

    var derivedGold = typeof getLiveGoldKrw1g === 'function' ? getLiveGoldKrw1g() : null;
    if (derivedGold && (!state.goldKrw1g || state.goldKrw1g <= 0)) {
      state.goldKrw1g = derivedGold;
    }

    var priceMap = data.prices || {};
    var extMap = data.prePostPrices || {};
    var divMap = data.dividends || {};
    var fxNow = Number(state.fxRate) || 1327.73;

    (state.holdings || []).forEach(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var baseSym = sym.replace(/\.(KS|KQ)$/i, '');
      if (isCashHoldingItem(h)) {
        var cPrice = getEffectiveCashPrice(sym);
        h.price = cPrice;
        h.avgBuyPrice = cPrice;
        h.divYield = 0;
        h.divFreq = 'none';
        h.principalKRW = Math.round((Number(h.qty) || 0) * cPrice * (h.currency === 'USD' ? fxNow : 1));
        return;
      }
      if (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(sym)) {
        var gP = typeof getLiveGoldKrw1g === 'function' ? getLiveGoldKrw1g() : 0;
        if (gP > 0) h.price = gP;
      } else {
        var extP = extMap[sym] || extMap[baseSym] || (state.extPrices && (state.extPrices[sym] || state.extPrices[baseSym]));
        var nextP = (typeof extP === 'number' && !isNaN(extP) && extP > 0)
          ? extP
          : (priceMap[sym] || priceMap[baseSym]);
        if (typeof nextP === 'number' && !isNaN(nextP) && nextP > 0) {
          h.price = nextP;
        }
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
    if (typeof hydrateMissingIndexCharts === 'function') await hydrateMissingIndexCharts();

    var now = new Date();
    var label = (now.getMonth() + 1) + '/' + now.getDate() + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    state.lastSync = label;
    if (statusEl) statusEl.textContent = '최근 동기화: ' + label;
    if (typeof saveState === 'function') saveState();
    if (typeof populateTradeSelect === 'function') populateTradeSelect();
    renderAll();
    if (manualNotify && typeof showToast === 'function') showToast('시세·환율·장외가 정보가 업데이트되었습니다');
  } catch (err) {
    if (typeof hydrateMissingIndexCharts === 'function') {
      try { await hydrateMissingIndexCharts(); } catch (e) {}
    }
    renderAll();
    if (statusEl) statusEl.textContent = state.lastSync ? '오프라인 모드 · 마지막 갱신 ' + state.lastSync : '동기화 실패 · 기존 데이터 표시 중';
    if (manualNotify && typeof showToast === 'function') showToast('동기화 중 오류가 발생했습니다');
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
  lines.push('[미국증시 공포·탐욕] ' + getFearGreedLabel(state.fearGreed) + ' · [코인 공탐] ' + getFearGreedLabel(state.cryptoFearGreed));
  if (priorities[0]) {
    var topS = evaluateBuyActionSignal(priorities[0]);
    lines.push('[1순위 시그널] ' + priorities[0].key + ' · ' + topS.badge + (topS.reason ? ' (' + topS.reason + ')' : ''));
  }
  lines.push('[' + divInfo.curMonth + '월 예상 배당금] 세후 ' + formatKRW(divInfo.thisMonthNetKRW) + ' · 세전 ' + formatKRW(divInfo.thisMonthGrossKRW));
  lines.push('[' + cgtInfo.year + '년 예상 양도세(일반계좌 해외)] ' + formatKRW(cgtInfo.estimatedTaxKRW));
  lines.push('');

  (state.buckets || []).forEach(function(b) {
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

  var text = lines.join('\n'), box = safeGetEl('copyBox');
  if (box) { box.style.display = 'block'; box.value = text; box.focus(); box.select(); }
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
  var budgetInp = safeGetEl('todayBudget');
  if (budgetInp && !isNaN(parseFloat(budgetInp.value))) budgetMan = parseFloat(budgetInp.value);
  var availableCashKRW = (!isNaN(budgetMan) && budgetMan > 0) ? Math.round(budgetMan * 10000) : 0;

  var isaSt = typeof getIsaLimitStatus === 'function' ? getIsaLimitStatus(res.fx, availableCashKRW) : null;
  var concSt = typeof analyzeUnderlyingConcentration === 'function' ? analyzeUnderlyingConcentration(res.fx) : null;
  var swSt = typeof evaluateGoldNasdaqSwitching === 'function' ? evaluateGoldNasdaqSwitching(res, res.grandTotal, res.fx) : null;

  var accountTotals = {}, accountCounts = {};
  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var symU = String(h.symbol || h.id || '').toUpperCase().trim();
    var p = isCashHoldingItem(h) ? getEffectiveCashPrice(symU) : (Number(h.price) || 0);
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
    if (isCashHoldingItem(h)) return h.currency === 'USD' ? '$1.00' : '1원';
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
    '- 총평가액: ' + formatKRW(res.grandTotal) + ' / 총원금: ' + formatKRW(res.totalPrincipalKRW) + ' / 손익: ' + pnlSign + formatKRW(res.totalPnlKRW) + ' (' + pnlSign + res.totalReturnPct.toFixed(2) + '%)',
    '- 계좌별 현황: ' + accountSummaryParts.join(' · '),
    '- 환율 기준: USD/KRW ' + Number(state.fxRate || 1327.73).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '원',
    '- 시장 심리: 미국 공포·탐욕 ' + getFearGreedLabel(state.fearGreed) + ' · 코인 공탐 ' + getFearGreedLabel(state.cryptoFearGreed),
    '- 배당 전망: ' + divInfo.curMonth + '월 세후 ' + formatKRW(divInfo.thisMonthNetKRW) + ' (세전 ' + formatKRW(divInfo.thisMonthGrossKRW) + ') / 연간 세후 ' + formatKRW(divInfo.annualNetKRW) + ' (연배당률 ' + computedYieldPct.toFixed(2) + '%)',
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
        var p = isCashHoldingItem(h) ? getEffectiveCashPrice(sym) : (Number(h.price) || 0);
        var mult = h.currency === 'USD' ? res.fx : 1;
        var hVal = (Number(h.qty) || 0) * p * mult;
        var hPrin = typeof getHoldingPrincipalKRW === 'function' ? getHoldingPrincipalKRW(h, res.fx) : hVal;
        var hRet = hPrin > 0 ? ((hVal - hPrin) / hPrin) * 100 : 0;
        lines.push('   └ ' + (h.name || sym) + ' [' + getCleanAccountBadgeText(h) + '] · ' + (Number(h.qty) || 0) + (typeof getHoldingUnitLabel === 'function' ? getHoldingUnitLabel(h) : '주') + ' · 단가 ' + fmtUnitPrice(h) + ' · 평가 ' + formatKRW(hVal) + ' · 수익 ' + (hRet > 0 ? '+' : '') + hRet.toFixed(1) + '%');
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

  var text = lines.join('\n'), box = safeGetEl('copyBox');
  if (box) { box.style.display = 'block'; box.value = text; box.focus(); box.select(); }
  try { document.execCommand('copy'); } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function() {});
  showToast('AI 평가 질문 프롬프트가 복사되었습니다');
}

function exportBackupJson() {
  var box = safeGetEl('backupJsonBox');
  if (!box) return;
  var raw = JSON.stringify(state);
  box.value = raw; box.focus(); box.select();
  try { document.execCommand('copy'); } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(raw).catch(function() {});
  showToast('백업 코드가 복사되었습니다');
}

function importBackupJson() {
  var box = safeGetEl('backupJsonBox');
  if (!box || !box.value.trim()) { showToast('복원할 백업 코드를 붙여넣어 주세요'); return; }
  try {
    var parsed = JSON.parse(box.value.trim());
    if (!parsed || !Array.isArray(parsed.holdings)) { showToast('올바른 백업 코드가 아닙니다'); return; }
    state = parsed;
    if (typeof ensureBucketsAndIndicators === 'function') ensureBucketsAndIndicators(state);
    saveState();
    if (typeof populateBucketSelect === 'function') populateBucketSelect();
    if (typeof populateTradeSelect === 'function') populateTradeSelect();
    renderAll();
    showToast('데이터 복원이 완료되었습니다');
  } catch (e) { showToast('백업 코드 형식을 확인해 주세요'); }
}

document.addEventListener('DOMContentLoaded', function() {
  if (safeGetEl('btnSyncMarket')) safeGetEl('btnSyncMarket').addEventListener('click', function() { syncMarketData(true); });
  if (safeGetEl('divTaxRate')) safeGetEl('divTaxRate').addEventListener('change', function() { saveState(); renderAll(); });
  if (safeGetEl('todayBudget')) safeGetEl('todayBudget').addEventListener('input', renderAll);

  function handleAnnualIsaInput(rawVal) {
    var v = parseFloat(rawVal);
    var cleanWon = (!isNaN(v) && v >= 0) ? Math.round(v) : 0;
    if (typeof setAnnualIsaDepositWon === 'function') setAnnualIsaDepositWon(cleanWon);
    saveState();
    renderAll();
  }

  var isaInp = safeGetEl('isaAnnualUsedMan');
  if (isaInp) isaInp.addEventListener('input', function() { handleAnnualIsaInput(this.value); });
  var portIsaAnnualInp = safeGetEl('portfolioIsaAnnualMan');
  if (portIsaAnnualInp) portIsaAnnualInp.addEventListener('input', function() { handleAnnualIsaInput(this.value); });
  var portIsaBalInp = safeGetEl('portfolioIsaBalanceMan');
  if (portIsaBalInp) {
    portIsaBalInp.addEventListener('input', function() {
      var v = parseFloat(this.value);
      state.isaInitialBalanceKRW = (!isNaN(v) && v >= 0) ? Math.round(v) : 0;
      saveState();
      renderAll();
    });
  }

  var ddInp = safeGetEl('nasdaqDrawdownInput');
  if (ddInp) {
    ddInp.addEventListener('input', function() {
      var v = parseFloat(this.value);
      state.nasdaqDrawdownPct = !isNaN(v) ? v : 0;
      saveState();
      renderAll();
    });
  }

  var btnApplyRecCashEl = safeGetEl('btnApplyRecCash');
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

  if (safeGetEl('btnNormalizeTargets')) safeGetEl('btnNormalizeTargets').addEventListener('click', normalizeBucketTargetsTo100);
  if (safeGetEl('btnAddBucket')) safeGetEl('btnAddBucket').addEventListener('click', addCustomBucket);
  if (safeGetEl('newBucketName')) safeGetEl('newBucketName').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addCustomBucket(); } });
  if (safeGetEl('sellReturnThreshold')) {
    safeGetEl('sellReturnThreshold').addEventListener('input', function() {
      var v = parseFloat(this.value);
      if (!isNaN(v) && v > 0) { state.sellReturnThreshold = v; saveState(); renderAll(); }
    });
  }

  var manualModal = safeGetEl('manualModal');
  var btnOpenManual = safeGetEl('btnOpenManual');
  var btnCloseManual = safeGetEl('btnCloseManual');
  var btnManualPage1 = safeGetEl('btnManualPage1');
  var btnManualPage2 = safeGetEl('btnManualPage2');
  var manualPage1 = safeGetEl('manualPage1');
  var manualPage2 = safeGetEl('manualPage2');
  var manualPageIndicator = safeGetEl('manualPageIndicator');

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

  var prioListEl = safeGetEl('priorityList');
  if (prioListEl) {
    prioListEl.addEventListener('click', function(e) {
      if (e.target.closest('a, button, input, select')) return;
      var card = e.target.closest('[data-priokey]');
      if (!card) return;
      var pKey = decodeURIComponent(card.getAttribute('data-priokey') || '');
      if (!pKey) return;
      expandedPriorityKeys[pKey] = !expandedPriorityKeys[pKey];
      card.classList.toggle('is-expanded', !!expandedPriorityKeys[pKey]);
      card.classList.toggle('is-compact', !expandedPriorityKeys[pKey]);
    });
  }

  var bioChips = safeGetEl('bioCategoryChips');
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

  var bioListEl = safeGetEl('biotechNewsList');
  if (bioListEl) {
    bioListEl.addEventListener('click', function(e) {
      var toggleBtn = e.target.closest('#btnToggleBioNews');
      if (!toggleBtn) return;
      isBioNewsExpanded = !isBioNewsExpanded;
      renderBiotechNews();
    });
  }

  var dcaFreqSel = safeGetEl('dcaFrequencySelect');
  var dcaWeeklyGroup = safeGetEl('dcaWeeklyDayGroup');
  var dcaMonthlyGroup = safeGetEl('dcaMonthlyDayGroup');
  var dcaCurSel = safeGetEl('dcaCurrencySelect');

  function syncDcaScheduleUi() {
    var freq = dcaFreqSel ? dcaFreqSel.value : 'daily';
    if (dcaWeeklyGroup) dcaWeeklyGroup.style.display = freq === 'weekly' ? 'block' : 'none';
    if (dcaMonthlyGroup) dcaMonthlyGroup.style.display = freq === 'monthly' ? 'block' : 'none';
    var isUsd = dcaCurSel && dcaCurSel.value === 'USD';
    var amtLbl = safeGetEl('dcaAmountLabel');
    var amtInp = safeGetEl('dcaAmountInput');
    var prefix = freq === 'weekly' ? '매주 ' : (freq === 'monthly' ? '매월 ' : '평일 일일 ');
    if (amtLbl) amtLbl.textContent = isUsd ? (prefix + '적립액 ($)') : (prefix + '적립액 (원)');
    if (amtInp) amtInp.placeholder = isUsd ? '예: 10' : '예: 10000';
  }

  if (dcaFreqSel) dcaFreqSel.addEventListener('change', syncDcaScheduleUi);
  if (dcaCurSel) dcaCurSel.addEventListener('change', syncDcaScheduleUi);
  syncDcaScheduleUi();

  if (safeGetEl('btnAddDcaRule')) safeGetEl('btnAddDcaRule').addEventListener('click', addDcaRule);
  if (safeGetEl('btnRunDcaNow')) safeGetEl('btnRunDcaNow').addEventListener('click', function() { processScheduledDca(true); });
  if (safeGetEl('dcaRuleList')) {
    safeGetEl('dcaRuleList').addEventListener('click', function(e) {
      var runBtn = e.target.closest('[data-dcarun]');
      if (runBtn) { runSingleDcaToday(runBtn.getAttribute('data-dcarun')); return; }
      var pauseBtn = e.target.closest('[data-dcapause]');
      if (pauseBtn) { toggleDcaRulePause(pauseBtn.getAttribute('data-dcapause')); return; }
      var delBtn = e.target.closest('[data-dcadel]');
      if (delBtn) { deleteDcaRule(delBtn.getAttribute('data-dcadel')); return; }
    });
  }

  if (safeGetEl('tradeAmountInput')) {
    safeGetEl('tradeAmountInput').addEventListener('input', function() {
      updateQtyFromAmountHelper();
      refreshTradePreview();
    });
  }

  if (safeGetEl('projHorizonChips')) {
    safeGetEl('projHorizonChips').addEventListener('click', function(e) {
      var chip = e.target.closest('[data-projyears]');
      if (!chip) return;
      state.projYears = Number(chip.getAttribute('data-projyears')) || 5;
      saveState();
      if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot);
    });
  }
  if (safeGetEl('projYearsInput')) {
    safeGetEl('projYearsInput').addEventListener('input', function() {
      var v = parseInt(this.value, 10);
      if (!isNaN(v) && v >= 1 && v <= 30) { state.projYears = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
    });
  }
  if (safeGetEl('projReturnRate')) {
    safeGetEl('projReturnRate').addEventListener('input', function() {
      var v = parseFloat(this.value);
      if (!isNaN(v)) { state.projReturnPct = v; state.projRateManual = true; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
    });
  }
  if (safeGetEl('projMonthlyAdd')) {
    safeGetEl('projMonthlyAdd').addEventListener('input', function() {
      var v = parseFloat(this.value);
      if (!isNaN(v) && v >= 0) { state.projMonthlyAddMan = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
    });
  }
  if (safeGetEl('projStep2AfterYear')) {
    safeGetEl('projStep2AfterYear').addEventListener('input', function() {
      var v = parseInt(this.value, 10);
      if (!isNaN(v) && v >= 0 && v <= 30) { state.projStep2AfterYear = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
    });
  }
  if (safeGetEl('projStep2MonthlyMan')) {
    safeGetEl('projStep2MonthlyMan').addEventListener('input', function() {
      var v = parseFloat(this.value);
      if (!isNaN(v) && v >= 0) { state.projStep2MonthlyMan = v; saveState(); if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot); }
    });
  }

  var historyCard = safeGetEl('assetHistoryChart') ? safeGetEl('assetHistoryChart').parentElement : null;
  if (historyCard) {
    var headerEl = historyCard.querySelector('.panel-header');
    if (headerEl && !safeGetEl('historyModeToggleBtn')) {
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
    if (legendRow && !safeGetEl('assetHistoryLegend')) {
      var spanEl = legendRow.querySelector('span');
      if (spanEl) spanEl.id = 'assetHistoryLegend';
    }
  }

  var projChartEl = safeGetEl('projectionChart');
  if (projChartEl) {
    projChartEl.addEventListener('mousemove', function(e) { if (typeof updateProjectionCrosshair === 'function') updateProjectionCrosshair(e.clientX); });
    projChartEl.addEventListener('mouseleave', function() { if (typeof clearProjectionCrosshair === 'function') clearProjectionCrosshair(); });
    projChartEl.addEventListener('touchstart', function(e) { if (e.touches && e.touches[0] && typeof updateProjectionCrosshair === 'function') updateProjectionCrosshair(e.touches[0].clientX); }, { passive: true });
    projChartEl.addEventListener('touchmove', function(e) { if (e.touches && e.touches[0] && typeof updateProjectionCrosshair === 'function') updateProjectionCrosshair(e.touches[0].clientX); }, { passive: true });
    projChartEl.addEventListener('touchend', function() { if (typeof clearProjectionCrosshair === 'function') clearProjectionCrosshair(); }, { passive: true });
  }

  var assetChartEl = safeGetEl('assetHistoryChart');
  if (assetChartEl) {
    assetChartEl.addEventListener('mousemove', function(e) { if (typeof updateAssetHistoryCrosshair === 'function') updateAssetHistoryCrosshair(e.clientX); });
    assetChartEl.addEventListener('mouseleave', function() { if (typeof clearAssetHistoryCrosshair === 'function') clearAssetHistoryCrosshair(); });
    assetChartEl.addEventListener('touchstart', function(e) { if (e.touches && e.touches[0] && typeof updateAssetHistoryCrosshair === 'function') updateAssetHistoryCrosshair(e.touches[0].clientX); }, { passive: true });
    assetChartEl.addEventListener('touchmove', function(e) { if (e.touches && e.touches[0] && typeof updateAssetHistoryCrosshair === 'function') updateAssetHistoryCrosshair(e.touches[0].clientX); }, { passive: true });
    assetChartEl.addEventListener('touchend', function() { if (typeof clearAssetHistoryCrosshair === 'function') clearAssetHistoryCrosshair(); }, { passive: true });
  }

  if (safeGetEl('btnGoPortfolioTab')) {
    safeGetEl('btnGoPortfolioTab').addEventListener('click', function() {
      var r = safeGetEl('radio-portfolio');
      if (r) r.checked = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  if (safeGetEl('budgetQuickChips')) {
    safeGetEl('budgetQuickChips').addEventListener('click', function(e) {
      var chip = e.target.closest('[data-budget]');
      if (chip) { safeGetEl('todayBudget').value = chip.getAttribute('data-budget'); renderAll(); }
    });
  }
  if (safeGetEl('sellRatioChips')) {
    safeGetEl('sellRatioChips').addEventListener('click', function(e) {
      var chip = e.target.closest('[data-sellratio]');
      if (chip) applySellRatio(parseFloat(chip.getAttribute('data-sellratio')));
    });
  }

  if (safeGetEl('btnModeBuy')) safeGetEl('btnModeBuy').addEventListener('click', function() { setTradeSide('BUY'); });
  if (safeGetEl('btnModeSell')) safeGetEl('btnModeSell').addEventListener('click', function() { setTradeSide('SELL'); });
  if (safeGetEl('tradeTicker')) safeGetEl('tradeTicker').addEventListener('change', prefillTradePrice);
  var qtyInputEl = safeGetEl('tradeQty');
  if (qtyInputEl) {
    qtyInputEl.addEventListener('input', function() {
      if (typeof updateBuyPreview === 'function') updateBuyPreview();
      if (typeof updateSellPreview === 'function') updateSellPreview();
    });
  }
  if (safeGetEl('tradePrice')) {
    safeGetEl('tradePrice').addEventListener('input', function() {
      updateQtyFromAmountHelper();
      refreshTradePreview();
    });
  }
  if (safeGetEl('btnAddTrade')) safeGetEl('btnAddTrade').addEventListener('click', submitTrade);

  var tradeLogFilterEl = safeGetEl('tradeLogFilterStrip');
  if (tradeLogFilterEl) {
    tradeLogFilterEl.addEventListener('click', function(e) {
      var chip = e.target.closest('[data-tfilter]');
      if (!chip) return;
      activeTradeLogFilter = chip.getAttribute('data-tfilter') || 'ALL';
      tradeLogFilterEl.querySelectorAll('.filter-chip').forEach(function(c) { c.classList.toggle('active', c === chip); });
      renderTradeLogList(Number(state.fxRate) || 1327.73);
    });
  }

  if (safeGetEl('btnAddCustomStock')) safeGetEl('btnAddCustomStock').addEventListener('click', addCustomStock);
  if (safeGetEl('newTickerCode')) {
    safeGetEl('newTickerCode').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addCustomStock(); } });
  }

  function syncNewTickerCashMode() {
    var codeInp = safeGetEl('newTickerCode');
    var qtyLabel = safeGetEl('newTickerQtyLabel');
    var qtyInp = safeGetEl('newTickerQty');
    var avgGroup = safeGetEl('newTickerAvgCostGroup');
    var divGrid = safeGetEl('newTickerDivGrid');
    var guideBanner = safeGetEl('cashInputGuideBanner');
    var submitBtn = safeGetEl('btnAddCustomStock');
    if (!codeInp) return;

    var raw = String(codeInp.value || '').trim().toUpperCase();
    var isUsdCash = /^(달러현금|USD현금|CASH_USD|USD)$/.test(raw);
    var isKrwCash = /^(현금|원화현금|예수금|CASH_KRW|CASH|KRW)$/.test(raw);
    var isCashMode = isUsdCash || isKrwCash;

    if (guideBanner) guideBanner.style.display = isCashMode ? 'block' : 'none';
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
    if (submitBtn) submitBtn.textContent = isCashMode ? '현금 등록' : '종목 등록';
  }

  var quickCashBar = safeGetEl('quickCashPresetBar');
  if (quickCashBar) {
    quickCashBar.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-cashpreset]');
      if (!btn) return;
      var kind = btn.getAttribute('data-cashpreset');
      var codeInp = safeGetEl('newTickerCode');
      var qtyInp = safeGetEl('newTickerQty');
      if (codeInp) codeInp.value = kind === 'USD' ? '달러현금' : '현금';
      var buckets = Array.isArray(state.buckets) ? state.buckets : [];
      var cashBucket = buckets.find(function(b) { return b && /현금|예수금|대기|cash/i.test(String(b.key || '')); });
      var bucketSel = safeGetEl('newTickerBucket');
      if (cashBucket && bucketSel) bucketSel.value = cashBucket.key;
      syncNewTickerCashMode();
      if (qtyInp) qtyInp.focus();
    });
  }

  var newCodeInp = safeGetEl('newTickerCode');
  if (newCodeInp) newCodeInp.addEventListener('input', syncNewTickerCashMode);

  var btnResetAllEl = safeGetEl('btnResetAll');
  if (btnResetAllEl) btnResetAllEl.addEventListener('click', resetAllData);
  if (safeGetEl('btnCopyReport')) safeGetEl('btnCopyReport').addEventListener('click', copyReport);
  var btnCopyAi = safeGetEl('btnCopyAiPrompt');
  if (btnCopyAi) btnCopyAi.addEventListener('click', copyAiReviewPrompt);
  if (safeGetEl('btnExportJson')) safeGetEl('btnExportJson').addEventListener('click', exportBackupJson);
  if (safeGetEl('btnImportJson')) safeGetEl('btnImportJson').addEventListener('click', importBackupJson);

  if (safeGetEl('btnAddCustomChart')) {
    safeGetEl('btnAddCustomChart').addEventListener('click', function() { if (typeof addCustomChartTicker === 'function') addCustomChartTicker(safeGetEl('customChartInput').value); });
  }
  if (safeGetEl('customChartInput')) {
    safeGetEl('customChartInput').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); if (typeof addCustomChartTicker === 'function') addCustomChartTicker(e.target.value); } });
  }
  if (safeGetEl('holdingsChartQuickBar')) {
    safeGetEl('holdingsChartQuickBar').addEventListener('click', function(e) {
      var btn = e.target.closest('.quick-pick-btn');
      if (btn && btn.getAttribute('data-quickchart') && typeof addCustomChartTicker === 'function') addCustomChartTicker(btn.getAttribute('data-quickchart'));
    });
  }

  var chartsEl = safeGetEl('chartsContainer');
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

  if (safeGetEl('accountFilterStrip')) {
    safeGetEl('accountFilterStrip').addEventListener('click', function(e) {
      var chip = e.target.closest('.filter-chip');
      if (!chip) return;
      activeAccountFilter = chip.getAttribute('data-acct') || 'ALL';
      document.querySelectorAll('#accountFilterStrip .filter-chip').forEach(function(c) { c.classList.toggle('active', c === chip); });
      renderAll();
    });
  }

  var bucketFilterStripEl = safeGetEl('bucketFilterStrip');
  if (bucketFilterStripEl) {
    bucketFilterStripEl.addEventListener('click', function(e) {
      var chip = e.target.closest('.filter-chip');
      if (!chip) return;
      var rawB = chip.getAttribute('data-hbucket') || 'ALL';
      activeHoldingBucketFilter = rawB === 'ALL' ? 'ALL' : decodeURIComponent(rawB);
      renderAll();
    });
  }

  var sortStripEl = safeGetEl('holdingSortStrip');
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

  if (safeGetEl('chartGroupStrip')) {
    safeGetEl('chartGroupStrip').addEventListener('click', function(e) {
      var chip = e.target.closest('.filter-chip');
      if (!chip) return;
      if (typeof activeChartGroup !== 'undefined') activeChartGroup = chip.getAttribute('data-cgroup') || 'ALL';
      document.querySelectorAll('#chartGroupStrip .filter-chip').forEach(function(c) { c.classList.toggle('active', c === chip); });
      if (typeof renderCharts === 'function') renderCharts();
    });
  }
  if (safeGetEl('bucketBars')) {
    safeGetEl('bucketBars').addEventListener('change', function(e) {
      var inp = e.target.closest('.target-pct-input');
      if (inp) updateBucketTargetPct(inp.getAttribute('data-bucket'), inp.value);
    });
    safeGetEl('bucketBars').addEventListener('click', function(e) {
      var delBtn = e.target.closest('[data-delbucket]');
      if (delBtn) removeBucket(decodeURIComponent(delBtn.getAttribute('data-delbucket')));
    });
  }

  function attachHoldingCardListeners(containerEl) {
    if (!containerEl) return;
    containerEl.addEventListener('change', function(e) {
      var el = e.target.closest('.hold-input');
      if (el) updateHoldingDirect(el.getAttribute('data-id'), el.getAttribute('data-field'), el.value);
    });
    containerEl.addEventListener('click', function(e) {
      var editBtn = e.target.closest('[data-toggleholdedit]');
      if (editBtn) {
        var hId = editBtn.getAttribute('data-toggleholdedit');
        if (!hId) return;
        expandedHoldingEditIds[hId] = !expandedHoldingEditIds[hId];
        editBtn.textContent = expandedHoldingEditIds[hId] ? '닫기' : '편집';
        var editBox = safeGetEl('holdEdit_' + hId);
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

  attachHoldingCardListeners(safeGetEl('cashHoldingsList'));
  attachHoldingCardListeners(safeGetEl('holdingsList'));

  if (safeGetEl('tradeLogList')) {
    safeGetEl('tradeLogList').addEventListener('click', function(e) {
      var btn = e.target.closest('.btn-del-sm');
      if (btn && btn.getAttribute('data-logid')) deleteLog(Number(btn.getAttribute('data-logid')));
    });
  }

  if (typeof populateBucketSelect === 'function') populateBucketSelect();
  if (typeof populateTradeSelect === 'function') populateTradeSelect();
  renderAll();
  if (typeof setTradeSide === 'function') setTradeSide('BUY');
  syncMarketData(false);
});
