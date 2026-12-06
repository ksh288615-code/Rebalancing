var activeBioCategory = 'ALL';
var isBioNewsExpanded = false;
var expandedPriorityKeys = {};
var expandedHoldingEditIds = {};

function evaluateBuyActionSignal(p) {
  if (!p) {
    return { level: 'WAIT', badge: '대기', reason: '' };
  }
  if (p.sellRecommend) {
    return { level: 'SELL', badge: '매도·조절', reason: '비중 초과 또는 목표 수익률 도달' };
  }
  if (p.bioAdverse) {
    return { level: 'HOLD', badge: '이슈·보류', reason: '바이오 임상·허가·자금 변수 감지' };
  }
  if (!p.eligible) {
    return { level: 'HOLD', badge: '매수 보류', reason: '목표 비중 초과' };
  }

  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
  var isFearMarket = fng <= 30;
  var isGreedMarket = fng >= 70;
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
    var btnLabel = isBioNewsExpanded
      ? '접기'
      : '더보기 (+' + remainCount + '건)';
    toggleBtnHtml = '<button type="button" id="btnToggleBioNews" class="btn-ghost" style="width:100%; padding:8px; margin-top:2px;">' + btnLabel + '</button>';
  }

  listEl.innerHTML = cardsHtml + toggleBtnHtml;
}

function renderFearGreedVisual() {
  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));
  var cfng = Math.min(100, Math.max(0, Math.round(Number(state.cryptoFearGreed) || 50)));
  var scoreEl = document.getElementById('fngBigScore'), pillEl = document.getElementById('fngStatePill'), markerEl = document.getElementById('fngMarker'), guideEl = document.getElementById('fngGuideText'), sellInp = document.getElementById('sellReturnThreshold'), cryptoEl = document.getElementById('cryptoFngText');
  if (scoreEl) { scoreEl.textContent = fng + '점'; scoreEl.style.color = fng <= 35 ? '#047857' : (fng >= 65 ? '#b91c1c' : '#0f172a'); }
  if (pillEl) { pillEl.className = 'fng-state-pill' + (fng <= 35 ? ' is-fear' : (fng >= 65 ? ' is-greed' : '')); pillEl.textContent = getFearGreedStateLabel(fng); }
  if (markerEl) markerEl.style.left = fng + '%';
  if (cryptoEl) {
    cryptoEl.textContent = getFearGreedLabel(cfng);
    cryptoEl.style.color = cfng <= 35 ? '#047857' : (cfng >= 65 ? '#b91c1c' : '#0f172a');
  }
  if (guideEl) guideEl.textContent = fng <= 30 ? '공포 · 역발상 가산' : (fng >= 70 ? '탐욕 · 과열 경계' : '중립 · 지표 기준');
  if (sellInp && document.activeElement !== sellInp) sellInp.value = state.sellReturnThreshold || 25;
}

function renderBucketDonut(totals, grandTotal) {
  var box = document.getElementById('bucketDonutBox');
  if (!box) return;
  if (grandTotal <= 0) { box.innerHTML = ''; return; }
  var r = 36, cx = 46, cy = 46, strokeW = 13, circumference = 2 * Math.PI * r, offset = 0;
  var slicesSvg = state.buckets.map(function(b) {
    var dashLen = ((totals[b.key] || 0) / grandTotal) * circumference;
    var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + (b.color || '#1d4ed8') + '" stroke-width="' + strokeW + '" stroke-dasharray="' + dashLen.toFixed(2) + ' ' + circumference.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />';
    offset += dashLen;
    return seg;
  }).join('');
  var legendHtml = state.buckets.map(function(b) {
    var pct = ((totals[b.key] || 0) / grandTotal * 100).toFixed(1);
    return '<div class="dl-item"><span><span class="dl-dot" style="background:' + (b.color || '#1d4ed8') + ';"></span><b>' + b.key + '</b></span><span><b>' + pct + '%</b> <span style="color:#64748b;">/ ' + (b.targetPct || 0).toFixed(0) + '%</span></span></div>';
  }).join('');
  box.innerHTML = '<div class="donut-wrap"><svg width="92" height="92" viewBox="0 0 92 92" style="flex-shrink:0;"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#e2e8f0" stroke-width="' + strokeW + '" />' + slicesSvg + '<text x="' + cx + '" y="' + (cy + 3) + '" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="800">배분</text></svg><div class="donut-legend">' + legendHtml + '</div></div>';
}

function renderAll() {
  ensureBucketsAndIndicators(state);
  renderFearGreedVisual();
  renderDcaRules();
  renderBiotechNews();

  document.getElementById('fxRateDisplay').textContent = Number(state.fxRate || 1327.73).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '원';
  document.getElementById('divTaxRate').value = state.divTaxRate;
  document.getElementById('goldRateLabel').textContent = state.goldSource || 'KRX 금(1g)';
  var displayGold = getLiveGoldKrw1g();
  document.getElementById('goldRateDisplay').textContent = displayGold ? Math.round(displayGold).toLocaleString('ko-KR') + '원' : '수동입력';

  var res = getBucketTotals(false);
  var totals = res.totals, principalTotals = res.principalTotals, pnlTotals = res.pnlTotals, returnPctTotals = res.returnPctTotals;
  var grandTotal = res.grandTotal, totalPrincipalKRW = res.totalPrincipalKRW, totalPnlKRW = res.totalPnlKRW, totalReturnPct = res.totalReturnPct, fx = res.fx;

  document.getElementById('starterGuideBox').style.display = (state.holdings.length === 0 && state.logs.length === 0) ? 'block' : 'none';
  var divInfo = computeDividends(grandTotal, fx);
  renderDividendSection(divInfo, grandTotal);
  renderCapitalGainsSection(computeCapitalGainsTax());
  var priorities = computeUnifiedPriorities(res, grandTotal, fx);
  renderRebalanceAlert(priorities, grandTotal);

  var targetSum = getTargetSum(), targetSummaryEl = document.getElementById('bucketTargetSummary');
  targetSummaryEl.style.color = Math.abs(targetSum - 100) < 0.15 ? '#047857' : '#b45309';
  targetSummaryEl.textContent = '합계 ' + targetSum.toFixed(1) + '%';

  recordDailySnapshot(grandTotal, totalPrincipalKRW, pnlTotals);
  latestPortfolioSnapshot = {
    grandTotal: grandTotal,
    totalPrincipalKRW: totalPrincipalKRW,
    annualNetDivKRW: divInfo.annualNetKRW || 0,
    currentWeightGapScore: res.weightDeviationPct || 0
  };

  document.getElementById('kpiTotal').textContent = formatKRW(grandTotal);
  var deltaEl = document.getElementById('kpiDelta');
  if (grandTotal <= 0 && totalPrincipalKRW <= 0) {
    deltaEl.style.color = '#64748b';
    deltaEl.textContent = '종목 입력 대기';
  } else {
    var pnlSign = totalPnlKRW > 0 ? '+' : '';
    deltaEl.style.color = totalPnlKRW > 0 ? '#b91c1c' : (totalPnlKRW < 0 ? '#1d4ed8' : '#64748b');
    deltaEl.textContent = '원금 ' + Math.round(totalPrincipalKRW / 10000).toLocaleString('ko-KR') + '만 · ' + pnlSign + formatKRW(totalPnlKRW) + ' (' + pnlSign + totalReturnPct.toFixed(1) + '%)';
  }

  var top = priorities[0];
  if (top) {
    var hasPortfolioData = grandTotal > 0 || state.holdings.length > 0;
    var topSig = evaluateBuyActionSignal(top);
    document.getElementById('kpiTopPick').textContent = hasPortfolioData ? top.key : '준비 중';
    document.getElementById('kpiTopGap').textContent = hasPortfolioData
      ? '[' + topSig.badge + '] ' + top.score + '점 · ' + top.pct.toFixed(1) + '%/' + top.targetPct.toFixed(0) + '%'
      : '종목 추가 필요';
  }

  document.getElementById('priorityList').innerHTML = priorities.map(function(p, idx) {
    var rankNum = idx + 1;
    var sig = evaluateBuyActionSignal(p);
    var isOpen = !!expandedPriorityKeys[p.key];
    var itemClass = (p.sellRecommend ? 'trim-alert ' : (!p.eligible ? 'hold-pick ' : (rankNum === 1 ? 'top-pick ' : ''))) +
      (isOpen ? 'is-expanded' : 'is-compact');
    var tagClass = p.sellRecommend ? 'tag-trim' : (rankNum === 1 && p.eligible ? 'tag-top' : '');
    var tagText = p.sellRecommend ? '매도' : (!p.eligible ? sig.badge : rankNum + '위 · ' + sig.badge);
    var bSign = p.retPct > 0 ? '+' : '';

    var rightBadgeHtml = p.sellRecommend
      ? '<span class="p-hold-pill">정리 ' + formatKRW(p.trimAmountKRW) + '</span>'
      : (p.eligible && p.allocKRW > 0
          ? '<span class="p-alloc-pill">' + formatKRW(p.allocKRW) + '</span>'
          : '<span class="p-hold-pill">' + (p.bioAdverse ? '주의 보류' : '관망/보류') + '</span>');

    var topBuy = p.buyCandidates && p.buyCandidates[0];
    var buyPickHtml = (!p.sellRecommend && p.eligible && topBuy)
      ? '<div class="p-pick-line">추천: ' + topBuy.name + ' [' + (topBuy.account || '일반') + '] · RSI ' + topBuy.rsi + '</div>'
      : '';

    var qtyHintHtml = (!p.sellRecommend && p.eligible && p.qtyHint)
      ? '<div class="p-qty-hint">' + p.qtyHint + '</div>'
      : '';

    var stockAlerts = Array.isArray(p.bioStockAlerts) ? p.bioStockAlerts : [];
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
      bioCautionHtml = '<div class="bio-positive-line">' + p.key + ' 내 바이오 [' + firstPosAlert.assetName + '] 호재: ' + firstWarnAlert.note + '</div>';
    } else if (firstAnyBioAlert) {
      bioCautionHtml = '<div class="bio-caution-line">' + p.key + ' 내 바이오 [' + firstAnyBioAlert.assetName + '] 주의·점검: ' + (firstAnyBioAlert.note || '수주 기대 및 단기 변동성 점검') + '</div>';
    }

    var sellDetailHtml = '';
    if (p.sellRecommend) {
      var sellListStr = (p.sellCandidates || []).slice(0, 2).map(function(sc) {
        var rSign = sc.retPct > 0 ? '+' : '';
        return sc.name + ' [' + sc.account + '] (' + rSign + sc.retPct + '%)';
      }).join(', ');
      sellDetailHtml =
        '<div class="sell-detail-box">' +
          '<span class="sell-reason-pill">' + p.sellReasons.join(' · ') + '</span>' +
          '<span class="sell-amount-strong">' + formatKRW(p.trimAmountKRW) + '</span>' +
          (sellListStr ? '<div class="sell-target-line">' + sellListStr + '</div>' : '') +
        '</div>';
    }

    return (
      '<div class="priority-item ' + itemClass + '" data-priokey="' + encodeURIComponent(p.key) + '">' +
        '<div class="p-head">' +
          '<div><span class="p-tag ' + tagClass + '">' + tagText + '</span><span class="p-name">' + p.key + '</span></div>' +
          '<span class="p-score">' + p.score + '점 · ' + p.volLabel + '</span>' +
        '</div>' +
        '<div class="p-compact-row">' +
          '<span><b>' + p.pct.toFixed(1) + '%</b> / ' + p.targetPct.toFixed(0) + '% · RSI ' + p.rsi + ' · <b>' + bSign + p.retPct.toFixed(1) + '%</b></span>' +
          rightBadgeHtml +
        '</div>' +
        compactBioTag +
        '<div class="p-detail-collapse">' +
          '<div class="p-rec">' +
            (sig.reason ? '<div class="p-qty-hint">' + sig.reason + '</div>' : '') +
            buyPickHtml +
            qtyHintHtml +
            bioCautionHtml +
            sellDetailHtml +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }).join('');

  renderBucketDonut(totals, grandTotal);

  var canDeleteBucket = state.buckets.length > 1;
  document.getElementById('bucketBars').innerHTML = state.buckets.map(function(b) {
    var tPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(state.buckets.length);
    var val = totals[b.key] || 0, principal = principalTotals[b.key] || 0, pnl = pnlTotals[b.key] || 0, retPct = returnPctTotals[b.key] || 0;
    var pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0, gapVal = Math.max(0, grandTotal * (tPct / 100) - val);
    var overBadge = (grandTotal > 0 && pct > OVERWEIGHT_TRIM_PCT) ? '<span style="margin-left:5px; font-size:0.64rem; background:#fef2f2; color:#b91c1c; padding:1px 5px; border-radius:4px;">30% 초과</span>' : '';
    var pnlSign = pnl > 0 ? '+' : '', pnlColor = pnl > 0 ? '#b91c1c' : (pnl < 0 ? '#1d4ed8' : '#64748b');
    var delBtnHtml = canDeleteBucket ? '<button type="button" class="btn-del-sm" data-delbucket="' + encodeURIComponent(b.key) + '">삭제</button>' : '';
    return '<div class="bucket-row-card"><div class="b-top"><span>' + b.key + overBadge + '</span><div class="b-right"><span class="target-box">목표 <input type="number" class="target-pct-input" data-bucket="' + b.key + '" value="' + tPct + '" min="0" max="100" step="0.5" />%</span>' + delBtnHtml + '</div></div><div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, pct) + '%; background:' + b.color + ';"></div><div class="progress-pin" style="left:' + Math.min(98, Math.max(2, tPct)).toFixed(1) + '%;"></div></div><div class="b-meta"><span><b>' + pct.toFixed(1) + '%</b> · ' + formatKRW(val) + '</span><span style="color:' + pnlColor + '; font-weight:700;">' + pnlSign + formatKRW(pnl) + ' (' + pnlSign + retPct.toFixed(1) + '%)</span></div><div class="b-meta" style="margin-top:2px;"><span>원금 ' + formatKRW(principal) + '</span><span>부족 ' + formatKRW(gapVal) + '</span></div></div>';
  }).join('');

  var symbolCountMap = {};
  state.holdings.forEach(function(item) {
    var sKey = String(item.symbol || item.id || '').toUpperCase().trim();
    symbolCountMap[sKey] = (symbolCountMap[sKey] || 0) + 1;
  });
  var mergedShownSet = {};

  var filtered = state.holdings.filter(function(h) {
    if (activeAccountFilter === 'ALL') return true;
    var acct = h.account || '일반계좌';
    return acct === activeAccountFilter || acct.indexOf(activeAccountFilter) !== -1;
  });
  var filteredSum = filtered.reduce(function(acc, h) { return acc + (h.currency === 'USD' ? h.qty * h.price * fx : h.qty * h.price); }, 0);
  document.getElementById('accountFilterSummary').textContent = (activeAccountFilter === 'ALL' ? '전체' : activeAccountFilter) + ' · ' + filtered.length + '종목 · ' + formatKRW(filteredSum);

  var holdingsEl = document.getElementById('holdingsList');
  if (!filtered.length) {
    holdingsEl.innerHTML = state.holdings.length ? '<div class="empty-state">' + activeAccountFilter + ' 계좌 종목 없음</div>' : '<div class="empty-state">등록된 종목이 없습니다.</div>';
  } else {
    holdingsEl.innerHTML = filtered.map(function(h) {
      var mult = h.currency === 'USD' ? fx : 1, valKRW = h.qty * h.price * mult, pKRW = getHoldingPrincipalKRW(h, fx);
      var itemPnlKRW = valKRW - pKRW, itemRetPct = pKRW > 0 ? (itemPnlKRW / pKRW) * 100 : 0;
      var pnlClass = itemPnlKRW > 0 ? 'pnl-up' : (itemPnlKRW < 0 ? 'pnl-dn' : 'pnl-flat'), pnlSign = itemPnlKRW > 0 ? '+' : '';
      var sym = String(h.symbol || h.id || '').toUpperCase().trim(), isGold1g = isPhysicalGoldSymbol(sym), unitLabel = isGold1g ? 'g' : '주';
      var extActive = isExtendedConnectedForHolding(h);
      var sessionTag = isGold1g ? '' : (extActive ? '<span class="ext-tag">장외</span>' : '<span class="src-tag">본장</span>');
      var srcBadge = '';
      var freq = h.divFreq || 'quarterly', acct = h.account || '일반계좌';
      var avgTxt = h.currency === 'USD'
        ? '$' + (Number(h.avgBuyPrice) || Number(h.price) || 0).toFixed(2)
        : Math.round(Number(h.avgBuyPrice) || Number(h.price) || 0).toLocaleString('ko-KR') + '원';
      var priceTxt = h.currency === 'USD' ? '$' + Number(h.price).toFixed(2) : Math.round(h.price).toLocaleString('ko-KR') + '원';
      var bucketOpts = state.buckets.map(function(b) { return '<option value="' + b.key + '"' + (h.bucket === b.key ? ' selected' : '') + '>' + b.key + '</option>'; }).join('');

      var acctOptionsList = ['중개형 ISA', '연금저축', '일반계좌', '기타'];
      if (acct && acctOptionsList.indexOf(acct) === -1) {
        acctOptionsList.unshift(acct);
      }
      var acctOpts = acctOptionsList.map(function(opt) {
        return '<option value="' + opt + '"' + (acct === opt ? ' selected' : '') + '>' + opt + '</option>';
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
              '<div class="h-title">' + h.name + '<span class="acct-tag">' + acct + '</span>' + sessionTag + srcBadge + '</div>' +
              '<div class="h-sub">' + h.bucket + ' · ' + h.qty + unitLabel + ' · 평단 ' + avgTxt + ' · ' + (grandTotal > 0 ? (valKRW / grandTotal) * 100 : 0).toFixed(1) + '%</div>' +
            '</div>' +
            '<div class="h-amount">' +
              '<div>' + formatKRW(valKRW) + '</div>' +
              '<div class="h-pnl ' + pnlClass + '">' + pnlSign + formatKRW(itemPnlKRW) + ' (' + pnlSign + itemRetPct.toFixed(1) + '%)</div>' +
            '</div>' +
          '</div>' +
          '<div class="h-footer-mini">' +
            '<span>현재가 ' + priceTxt + ' · 원금 ' + Math.round(pKRW / 10000).toLocaleString('ko-KR') + '만</span>' +
            '<div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">' + actionBtns.join('') + '</div>' +
          '</div>' +
          '<div class="h-bottom ' + (isEditOpen ? 'is-open' : 'is-collapsed') + '" id="holdEdit_' + h.id + '">' +
            '<div class="h-controls">' +
              '<span class="locked-tag is-unlockable" data-editprincipal="' + h.id + '">원금수정</span>' +
              '<select class="hold-input inline-inp" data-id="' + h.id + '" data-field="bucket">' + bucketOpts + '</select>' +
              '<select class="hold-input inline-inp" data-id="' + h.id + '" data-field="account">' + acctOpts + '</select>' +
              '<span>' + unitLabel + ' <input type="number" class="hold-input inline-inp" data-id="' + h.id + '" data-field="qty" value="' + h.qty + '" step="any" style="width:52px;" /></span>' +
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

  var logEl = document.getElementById('tradeLogList');
  if (!state.logs.length) {
    logEl.innerHTML = '<div class="empty-state">매수·매도 내역이 없습니다.</div>';
  } else {
    logEl.innerHTML = state.logs.map(function(l) {
      var isSell = l.side === 'SELL', priceTxt = l.currency === 'USD' ? '$' + l.price : Number(l.price).toLocaleString('ko-KR') + '원';
      var gainHtml = isSell ? ' · <b style="color:' + ((Number(l.realizedGainKRW) || 0) >= 0 ? '#b91c1c' : '#1d4ed8') + ';">' + ((Number(l.realizedGainKRW) || 0) > 0 ? '+' : '') + formatKRW(Number(l.realizedGainKRW) || 0) + '</b>' : '';
      return '<div class="trade-row"><div>' + (isSell ? '<span class="side-tag-sell">매도</span>' : '<span class="side-tag-buy">매수</span>') + '<b>' + l.name + '</b> · ' + (l.account || '일반') + ' ' + (isSell ? '-' : '+') + l.qty + ' (' + priceTxt + ')' + gainHtml + '<div style="font-size:0.67rem; color:#64748b; margin-top:1px;">' + l.date + '</div></div><button type="button" class="btn-del-sm" data-logid="' + l.logId + '">취소</button></div>';
    }).join('');
  }

  updateSellPreview();
  if (typeof renderAssetHistoryChart === 'function') renderAssetHistoryChart(totalPrincipalKRW);
  if (typeof renderProjectionChart === 'function') renderProjectionChart(latestPortfolioSnapshot);
  if (typeof renderCharts === 'function') renderCharts();
}

async function syncMarketData(manualNotify) {
  var btn = document.getElementById('btnSyncMarket');
  var statusEl = document.getElementById('syncStatus');
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = '시세·환율·장외가 동기화 중...';

  try {
    var holdingTickers = (state.holdings || []).map(function(h) {
      return String(h.symbol || h.id || '').trim().toUpperCase();
    }).filter(Boolean);
    var customTickers = Array.isArray(state.customChartSymbols) ? state.customChartSymbols : [];
    var tickersQuery = Array.from(new Set(holdingTickers.concat(customTickers))).join(',');
    var bioQuery = getUserBioSearchQueryParam();
    var url = '/api/market?tickers=' + encodeURIComponent(tickersQuery) + '&extended=1' + bioQuery + '&t=' + Date.now();

    var res = await fetch(url, { cache: 'no-store' });
    if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'error'));
    var data = await res.json();

    if (data && typeof data.fxRate === 'number' && data.fxRate > 0) {
      state.fxRate = data.fxRate;
    }
    if (data && typeof data.jpy100Krw === 'number' && data.jpy100Krw > 0) {
      if (typeof latestJpy100Krw !== 'undefined') latestJpy100Krw = data.jpy100Krw;
      if (typeof renderTopJpy100Display === 'function') renderTopJpy100Display(data.jpy100Krw);
    }
    if (data && typeof data.goldKrw1g === 'number' && data.goldKrw1g > 0) {
      state.goldKrw1g = data.goldKrw1g;
      state.goldSource = (data.priceSources && data.priceSources.GOLD) || 'KRX 금(1g)';
    }
    if (data && typeof data.fearGreed === 'number') state.fearGreed = data.fearGreed;
    if (data && typeof data.cryptoFearGreed === 'number') state.cryptoFearGreed = data.cryptoFearGreed;
    if (data && data.regularPrices) state.regularPrices = Object.assign({}, state.regularPrices || {}, data.regularPrices);
    if (data && data.prePostPrices) state.extPrices = Object.assign({}, state.extPrices || {}, data.prePostPrices);
    if (data && data.priceSources) state.priceSources = Object.assign({}, state.priceSources || {}, data.priceSources);
    if (data && data.charts) state.charts = Object.assign({}, state.charts || {}, data.charts);
    if (data && Array.isArray(data.biotechNews)) state.biotechNews = data.biotechNews;

    var priceMap = (data && data.prices) || {};
    var extMap = (data && data.prePostPrices) || {};
    var divMap = (data && data.dividends) || {};

    (state.holdings || []).forEach(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var baseSym = sym.replace(/\.(KS|KQ)$/i, '');
      if (isPhysicalGoldSymbol(sym)) {
        var gP = getLiveGoldKrw1g();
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
          if (typeof dInfo.divYield === 'number' && !isNaN(dInfo.divYield) && dInfo.divYield >= 0) {
            h.divYield = dInfo.divYield;
          }
          if (dInfo.divFreq) {
            h.divFreq = dInfo.divFreq;
          }
        }
      }
    });

    state.lastSync = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    if (statusEl) statusEl.textContent = '최근 동기화: ' + state.lastSync;
    saveState();
    populateTradeSelect();
    renderAll();
    if (manualNotify) showToast('시세·환율·장외가 정보가 업데이트되었습니다');
  } catch (err) {
    if (statusEl) statusEl.textContent = '동기화 실패 · 기존 데이터 표시 중';
    renderAll();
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
  lines.push('[미국증시 공포·탐욕] ' + getFearGreedLabel(state.fearGreed) + ' · [코인 공탐] ' + getFearGreedLabel(state.cryptoFearGreed));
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
      var targetTxt = topSell ? (' · 대상: ' + topSell.name + ' [' + topSell.account + ']') : '';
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
    : { years: state.projYears || 5, points: [] };
  var lastP = proj.points && proj.points[proj.points.length - 1];

  var computedYieldPct = (typeof divInfo.yieldPct === 'number' && !isNaN(divInfo.yieldPct) && divInfo.yieldPct > 0)
    ? divInfo.yieldPct
    : (res.grandTotal > 0 ? (((Number(divInfo.annualGrossKRW) || Number(divInfo.annualNetKRW) || 0) / res.grandTotal) * 100) : 0);

  var accountTotals = {};
  var accountCounts = {};
  (state.holdings || []).forEach(function(h) {
    if (!h) return;
    var acct = String(h.account || '일반계좌').trim() || '일반계좌';
    var mult = h.currency === 'USD' ? res.fx : 1;
    var val = (Number(h.qty) || 0) * (Number(h.price) || 0) * mult;
    accountTotals[acct] = (accountTotals[acct] || 0) + val;
    accountCounts[acct] = (accountCounts[acct] || 0) + 1;
  });

  var accountSummaryParts = Object.keys(accountTotals).map(function(acct) {
    var v = accountTotals[acct] || 0;
    var share = res.grandTotal > 0 ? ((v / res.grandTotal) * 100).toFixed(1) : '0.0';
    return acct + ' ' + formatKRW(v) + ' (' + share + '%, ' + (accountCounts[acct] || 0) + '종목)';
  });

  function fmtUnitPrice(h) {
    if (!h) return '-';
    var p = Number(h.price) || 0;
    return h.currency === 'USD'
      ? '$' + p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : Math.round(p).toLocaleString('ko-KR') + '원';
  }

  function fmtUnitLabel(h) {
    var sym = String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
    return (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(sym)) ? 'g' : '주';
  }

  var lines = [
    '아래 내 현재 포트폴리오 현황과 버킷별 종목 구성을 보고 다음 5가지를 냉정하게 평가해 줘.',
    '[운용 원칙: 목표 비중 대비 초과비중 리밸런싱(30% 초과 경고) + RSI·공포탐욕 기반 저점 우선 분할매수 + 방어 자산(금 현물 등) 목표 비중 우선 확보 후 시장 하락(나스닥 고점 대비 -15~-20% 등) 시 스위칭 여력 점검 + 계좌별 절세 배분]',
    '[산식 안내: 버킷 RSI·점수·매수/매도 시그널은 앱의 통합 우선순위 산식(비중 괴리·RSI·변동성·수익률·심리 반영) 기준이며, 연배당률은 연간 예상 배당/총평가액 기준임]',
    '1) 버킷별 목표 비중 대비 괴리율 및 비중 30% 초과 리밸런싱·매도 시급성',
    '2) 버킷 내 종목 구성의 중복·편중 여부 및 RSI·공포탐욕 기준 오늘 추가 매수 우선순위 검증',
    '3) 방어 자산(금 현물 등) 현재 비중·목표 달성도 및 나스닥 등 주요 지수 하락 시 스위칭 실행 조건·여력 점검',
    '4) 계좌별(중개형 ISA·연금저축·일반계좌) 비중·배당과세·해외주식 250만 원 양도세 공제 기준 절세 효율성',
    '5) 향후 적립 및 리밸런싱 관점의 구체적 액션 플랜',
    '',
    '=== [1. 계좌·자산 총괄] ===',
    '- 총평가액: ' + formatKRW(res.grandTotal) + ' / 총원금: ' + formatKRW(res.totalPrincipalKRW) + ' / 손익: ' + pnlSign + formatKRW(res.totalPnlKRW) + ' (' + pnlSign + res.totalReturnPct.toFixed(2) + '%)',
    '- 계좌별 현황: ' + (accountSummaryParts.length ? accountSummaryParts.join(' · ') : '보유 종목 없음'),
    '- 환율 기준: USD/KRW ' + Number(state.fxRate || 1327.73).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '원',
    '- 시장 심리: 미국 공포·탐욕 ' + getFearGreedLabel(state.fearGreed) + ' · 코인 공탐 ' + getFearGreedLabel(state.cryptoFearGreed),
    '- 배당 전망: ' + divInfo.curMonth + '월 세후 ' + formatKRW(divInfo.thisMonthNetKRW) + ' (세전 ' + formatKRW(divInfo.thisMonthGrossKRW) + ') / 연간 세후 ' + formatKRW(divInfo.annualNetKRW) + ' (연배당률 ' + computedYieldPct.toFixed(2) + '%)',
    '- 세금 전망: ' + cgtInfo.year + '년 예상 양도세(일반계좌 해외주식) ' + formatKRW(cgtInfo.estimatedTaxKRW) + ' (매도기준 +' + (state.sellReturnThreshold || 25) + '%)',
    '',
    '=== [2. 버킷별 현황 및 보유 종목] ==='
  ];

  (state.buckets || []).forEach(function(b) {
    var bVal = (res.totals && res.totals[b.key]) || 0;
    var bPrin = (res.principalTotals && res.principalTotals[b.key]) || 0;
    var bRet = (res.returnPctTotals && res.returnPctTotals[b.key]) || 0;
    var bPct = res.grandTotal > 0 ? (bVal / res.grandTotal) * 100 : 0;
    var tPct = typeof b.targetPct === 'number' ? b.targetPct : 0;
    var gapPct = bPct - tPct;
    var gapSign = gapPct > 0 ? '+' : '';
    var bRetSign = bRet > 0 ? '+' : '';
    var over30Txt = (res.grandTotal > 0 && bPct > 30) ? ' [30%초과]' : '';

    var prioMatch = priorities.find(function(p) { return p.key === b.key; });
    var extraMeta = prioMatch ? (' · 산식RSI ' + prioMatch.rsi + ' · 산식점수 ' + prioMatch.score + '점') : '';

    lines.push(
      '■ 버킷: ' + b.key + over30Txt +
      ' | 현재 ' + bPct.toFixed(1) + '% (목표 ' + tPct.toFixed(1) + '%, 괴리 ' + gapSign + gapPct.toFixed(1) + '%p)' +
      ' | 평가 ' + formatKRW(bVal) + ' (원금 ' + formatKRW(bPrin) + ', ' + bRetSign + bRet.toFixed(1) + '%)' +
      extraMeta
    );

    var bucketHoldings = (state.holdings || []).filter(function(h) {
      return h && h.bucket === b.key;
    });

    if (!bucketHoldings.length) {
      lines.push('   └ (보유 종목 없음)');
    } else {
      bucketHoldings.forEach(function(h) {
        var mult = h.currency === 'USD' ? res.fx : 1;
        var hVal = (Number(h.qty) || 0) * (Number(h.price) || 0) * mult;
        var hPrin = typeof getHoldingPrincipalKRW === 'function' ? getHoldingPrincipalKRW(h, res.fx) : hVal;
        var hPnl = hVal - hPrin;
        var hRet = hPrin > 0 ? (hPnl / hPrin) * 100 : 0;
        var hRetSign = hRet > 0 ? '+' : '';
        var hShareInTotal = res.grandTotal > 0 ? ((hVal / res.grandTotal) * 100).toFixed(1) : '0.0';
        var sym = String(h.symbol || h.id || '').toUpperCase().trim();
        var unit = fmtUnitLabel(h);

        lines.push(
          '   └ ' + (h.name || sym) + (sym && sym !== (h.name || '').toUpperCase() ? ' (' + sym + ')' : '') +
          ' [' + (h.account || '일반계좌') + ']' +
          ' · ' + (Number(h.qty) || 0) + unit +
          ' · 현재가 ' + fmtUnitPrice(h) +
          ' · 평가 ' + formatKRW(hVal) + ' (전체 ' + hShareInTotal + '%)' +
          ' · 수익 ' + hRetSign + hRet.toFixed(1) + '%' +
          ' · 배당 ' + (Number(h.divYield) || 0).toFixed(1) + '% (' + (h.divFreq || 'none') + ')'
        );
      });
    }
  });

  lines.push('', '=== [3. 매수 우선순위 및 매도 신호] ===');
  priorities.forEach(function(p, idx) {
    var sig = typeof evaluateBuyActionSignal === 'function'
      ? evaluateBuyActionSignal(p)
      : { badge: p.eligible ? '매수 후보' : '보류', reason: '' };
    var allocTxt = (!p.sellRecommend && p.eligible && p.allocKRW > 0)
      ? ' · 배분 ' + formatKRW(p.allocKRW)
      : '';
    var sellTxt = p.sellRecommend
      ? ' · 매도신호(' + (p.sellReasons || []).join(', ') + ', 정리 ' + formatKRW(p.trimAmountKRW || 0) + ')'
      : '';
    lines.push(
      (idx + 1) + '순위 ' + p.key +
      ' [' + sig.badge + ']' +
      ' · ' + p.score + '점 · RSI ' + p.rsi +
      ' · ' + p.pct.toFixed(1) + '%/' + p.targetPct.toFixed(0) + '%' +
      allocTxt +
      sellTxt
    );
  });

  if (lastP) {
    lines.push(
      '',
      '=== [4. 장기 적립 예측 (' + proj.years + '년 · 1단계 월 ' + state.projMonthlyAddMan + '만 → ' + state.projStep2AfterYear + '년 후 월 ' + state.projStep2MonthlyMan + '만)] ===',
      '- 현재비중 유지: ' + (lastP.curRetPct >= 0 ? '+' : '') + lastP.curRetPct.toFixed(1) + '% (' + Math.round(lastP.curAsset / 10000).toLocaleString('ko-KR') + '만)',
      '- 목표비중 완성: ' + (lastP.targetRetPct >= 0 ? '+' : '') + lastP.targetRetPct.toFixed(1) + '% (' + Math.round(lastP.targetAsset / 10000).toLocaleString('ko-KR') + '만)',
      '- 목표+초과비중 리밸런싱: ' + (lastP.hybridRetPct >= 0 ? '+' : '') + lastP.hybridRetPct.toFixed(1) + '% (' + Math.round(lastP.hybridAsset / 10000).toLocaleString('ko-KR') + '만)'
    );
  }

  var text = lines.join('\n');
  var box = document.getElementById('copyBox');
  if (box) {
    box.style.display = 'block';
    box.value = text;
    box.focus();
    box.select();
  }
  try { document.execCommand('copy'); } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(function() {});
  }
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

document.addEventListener('DOMContentLoaded', function() {
  document.getElementById('btnSyncMarket').addEventListener('click', function() { syncMarketData(true); });
  document.getElementById('divTaxRate').addEventListener('change', function() { saveState(); renderAll(); });
  document.getElementById('todayBudget').addEventListener('input', renderAll);
  document.getElementById('btnNormalizeTargets').addEventListener('click', normalizeBucketTargetsTo100);
  document.getElementById('btnAddBucket').addEventListener('click', addCustomBucket);
  document.getElementById('newBucketName').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addCustomBucket(); } });
  document.getElementById('sellReturnThreshold').addEventListener('input', function() {
    var v = parseFloat(this.value);
    if (!isNaN(v) && v > 0) { state.sellReturnThreshold = v; saveState(); renderAll(); }
  });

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
    btnOpenManual.addEventListener('click', function() {
      setManualPage(1);
      manualModal.classList.add('is-open');
    });
  }
  if (btnCloseManual && manualModal) {
    btnCloseManual.addEventListener('click', function() {
      manualModal.classList.remove('is-open');
    });
  }
  if (btnManualPage1) {
    btnManualPage1.addEventListener('click', function() { setManualPage(1); });
  }
  if (btnManualPage2) {
    btnManualPage2.addEventListener('click', function() { setManualPage(2); });
  }
  if (manualModal) {
    manualModal.addEventListener('click', function(e) {
      if (e.target === manualModal) {
        manualModal.classList.remove('is-open');
      }
    });
  }

  var prioListEl = document.getElementById('priorityList');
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

  var bioChips = document.getElementById('bioCategoryChips');
  if (bioChips) {
    bioChips.addEventListener('click', function(e) {
      var chip = e.target.closest('[data-biocat]');
      if (!chip) return;
      activeBioCategory = chip.getAttribute('data-biocat') || 'ALL';
      isBioNewsExpanded = false;
      bioChips.querySelectorAll('.filter-chip').forEach(function(c) {
        c.classList.toggle('active', c === chip);
      });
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
    if (amtLbl) {
      amtLbl.textContent = isUsd ? (prefix + '적립액 ($)') : (prefix + '적립액 (원)');
    }
    if (amtInp) {
      amtInp.placeholder = isUsd ? '예: 10' : '예: 10000';
    }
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

  document.getElementById('tradeAmountInput').addEventListener('input', updateQtyFromAmountHelper);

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

  document.getElementById('btnGoPortfolioTab').addEventListener('click', function() {
    document.getElementById('radio-portfolio').checked = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.getElementById('budgetQuickChips').addEventListener('click', function(e) {
    var chip = e.target.closest('[data-budget]');
    if (chip) { document.getElementById('todayBudget').value = chip.getAttribute('data-budget'); renderAll(); }
  });
  document.getElementById('sellRatioChips').addEventListener('click', function(e) {
    var chip = e.target.closest('[data-sellratio]');
    if (chip) applySellRatio(parseFloat(chip.getAttribute('data-sellratio')));
  });

  document.getElementById('btnModeBuy').addEventListener('click', function() { setTradeSide('BUY'); });
  document.getElementById('btnModeSell').addEventListener('click', function() { setTradeSide('SELL'); });
  document.getElementById('tradeTicker').addEventListener('change', prefillTradePrice);
  document.getElementById('tradeQty').addEventListener('input', updateSellPreview);
  document.getElementById('tradePrice').addEventListener('input', function() {
    updateQtyFromAmountHelper();
    updateSellPreview();
  });
  document.getElementById('btnAddTrade').addEventListener('click', submitTrade);

  document.getElementById('btnAddCustomStock').addEventListener('click', addCustomStock);
  document.getElementById('newTickerCode').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addCustomStock(); } });
  document.getElementById('btnResetAll').addEventListener('click', resetAllData);
  document.getElementById('btnCopyReport').addEventListener('click', copyReport);
  var btnCopyAi = document.getElementById('btnCopyAiPrompt');
  if (btnCopyAi) btnCopyAi.addEventListener('click', copyAiReviewPrompt);
  document.getElementById('btnExportJson').addEventListener('click', exportBackupJson);
  document.getElementById('btnImportJson').addEventListener('click', importBackupJson);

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
  document.getElementById('bucketBars').addEventListener('click', function(e) {
    var delBtn = e.target.closest('[data-delbucket]');
    if (delBtn) removeBucket(decodeURIComponent(delBtn.getAttribute('data-delbucket')));
  });
  document.getElementById('holdingsList').addEventListener('change', function(e) {
    var el = e.target.closest('.hold-input');
    if (el) updateHoldingDirect(el.getAttribute('data-id'), el.getAttribute('data-field'), el.value);
  });
  document.getElementById('holdingsList').addEventListener('click', function(e) {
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
  document.getElementById('tradeLogList').addEventListener('click', function(e) {
    var btn = e.target.closest('.btn-del-sm');
    if (btn && btn.getAttribute('data-logid')) deleteLog(Number(btn.getAttribute('data-logid')));
  });

  populateBucketSelect();
  populateTradeSelect();
  renderAll();
  syncMarketData(false);
});
