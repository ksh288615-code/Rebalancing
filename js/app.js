var activeBioCategory = 'ALL';
var isBioNewsExpanded = false;
var expandedPriorityKeys = {};
var expandedHoldingEditIds = {};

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
  var sellInp = document.getElementById('sellReturnThreshold');
  var cryptoEl = document.getElementById('cryptoFngText');

  if (scoreEl) {
    scoreEl.textContent = fng + '점';
    scoreEl.style.color = getFearGreedColor(fng);
  }
  if (pillEl) {
    pillEl.textContent = getFearGreedStateLabel(fng);
  }
  if (markerEl) markerEl.style.left = fng + '%';
  if (cryptoEl) {
    cryptoEl.textContent = getFearGreedLabel(cfng);
    cryptoEl.style.color = getFearGreedColor(cfng);
  }
  if (guideEl) {
    guideEl.textContent = fng <= 45 ? '공포 · 저점 분할매수 우위' : (fng >= 65 ? '탐욕 · 과열 경계' : '중립 · 지표 기준');
  }
  if (sellInp && document.activeElement !== sellInp) sellInp.value = state.sellReturnThreshold || 25;
  if (typeof syncIsaInputsFromState === 'function') syncIsaInputsFromState();
}

function renderAll() {
  ensureBucketsAndIndicators(state);
  renderFearGreedVisual();

  var fx = Number(state.fxRate) || 1327.73;
  var fxEl = document.getElementById('fxRateDisplay');
  if (fxEl) fxEl.textContent = fx.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '원';

  var res = getBucketTotals(false);
  var totals = res.totals, principalTotals = res.principalTotals, pnlTotals = res.pnlTotals, returnPctTotals = res.returnPctTotals;
  var grandTotal = res.grandTotal, totalPrincipalKRW = res.totalPrincipalKRW, totalPnlKRW = res.totalPnlKRW, totalReturnPct = res.totalReturnPct;

  var prevHist = null;
  if (Array.isArray(state.dailyHistory) && state.dailyHistory.length > 0) {
    var todayStr = getTodayDateStr();
    var olderList = state.dailyHistory.filter(function(item) { return item && item.date !== todayStr; });
    if (olderList.length > 0) {
      prevHist = olderList[olderList.length - 1];
    } else if (state.dailyHistory.length > 1) {
      prevHist = state.dailyHistory[state.dailyHistory.length - 2];
    }
  }
  var prevBucketPctMap = (prevHist && prevHist.bucketPct) || {};
  var prevBucketValMap = (prevHist && prevHist.bucketVal) || {};

  recordDailySnapshot(grandTotal, totalPrincipalKRW, pnlTotals, totals);

  var kpiTotalEl = document.getElementById('kpiTotal');
  if (kpiTotalEl) kpiTotalEl.textContent = formatKRW(grandTotal);

  var deltaEl = document.getElementById('kpiDelta');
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

  var bucketBarsEl = document.getElementById('bucketBars');
  if (bucketBarsEl) {
    var canDeleteBucket = state.buckets.length > 1;
    bucketBarsEl.innerHTML = state.buckets.map(function(b) {
      var tPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(state.buckets.length);
      var val = totals[b.key] || 0, principal = principalTotals[b.key] || 0, pnl = pnlTotals[b.key] || 0, retPct = returnPctTotals[b.key] || 0;
      var pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0, gapVal = Math.max(0, grandTotal * (tPct / 100) - val);
      var overBadge = (grandTotal > 0 && pct > 30) ? '<span style="margin-left:5px; font-size:0.64rem; background:#fef2f2; color:#b91c1c; padding:1px 5px; border-radius:4px;">30% 초과</span>' : '';
      var pnlSign = pnl > 0 ? '+' : '', pnlColor = pnl > 0 ? '#b91c1c' : (pnl < 0 ? '#1d4ed8' : '#64748b');
      var delBtnHtml = canDeleteBucket ? '<button type="button" class="btn-del-sm" data-delbucket="' + encodeURIComponent(b.key) + '">삭제</button>' : '';

      var hasPrevSnap = !!prevHist;
      var rawPrevPct = prevBucketPctMap.hasOwnProperty(b.key) ? Number(prevBucketPctMap[b.key]) : null;
      var prevBucketVal = prevBucketValMap.hasOwnProperty(b.key) ? Number(prevBucketValMap[b.key]) : null;

      if (prevHist && prevHist.total > 0) {
        if ((prevBucketVal === null || isNaN(prevBucketVal)) && rawPrevPct !== null && !isNaN(rawPrevPct)) {
          prevBucketVal = (prevHist.total * rawPrevPct) / 100;
        }
      }

      var pctDiff = (hasPrevSnap && typeof rawPrevPct === 'number' && !isNaN(rawPrevPct) && grandTotal > 0) ? (pct - rawPrevPct) : 0;
      var pctDiffHtml = (hasPrevSnap && grandTotal > 0)
        ? ' <span style="color:' + (pctDiff > 0.04 ? '#b91c1c' : (pctDiff < -0.04 ? '#1d4ed8' : '#64748b')) + '; font-size:0.72rem; font-weight:800;">(' + (pctDiff > 0.04 ? '+' : '') + pctDiff.toFixed(1) + '%p)</span>'
        : '';

      var valDiff = (hasPrevSnap && typeof prevBucketVal === 'number' && !isNaN(prevBucketVal)) ? Math.round(val - prevBucketVal) : 0;
      var valDiffHtml = (hasPrevSnap && Math.abs(valDiff) >= 1)
        ? ' <span style="color:' + (valDiff > 0 ? '#b91c1c' : '#1d4ed8') + '; font-size:0.71rem; font-weight:800;">(' + (valDiff > 0 ? '+' : '') + formatKRW(valDiff) + ')</span>'
        : '';

      return '<div class="bucket-row-card"><div class="b-top"><span>' + b.key + overBadge + '</span><div class="b-right"><span class="target-box">목표 <input type="number" class="target-pct-input" data-bucket="' + b.key + '" value="' + tPct + '" min="0" max="100" step="0.5" />%</span>' + delBtnHtml + '</div></div><div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, pct) + '%; background:' + b.color + ';"></div><div class="progress-pin" style="left:' + Math.min(98, Math.max(2, tPct)).toFixed(1) + '%;"></div></div><div class="b-meta"><span><b>' + pct.toFixed(1) + '%</b>' + pctDiffHtml + ' · ' + formatKRW(val) + valDiffHtml + '</span><span style="color:' + pnlColor + '; font-weight:700;">' + pnlSign + formatKRW(pnl) + ' (' + pnlSign + retPct.toFixed(1) + '%)</span></div><div class="b-meta" style="margin-top:2px;"><span>원금 ' + formatKRW(principal) + '</span><span>부족 ' + formatKRW(gapVal) + '</span></div></div>';
    }).join('');
  }

  var filtered = state.holdings.filter(function(h) {
    if (activeAccountFilter === 'ALL') return true;
    var acct = h.account || '일반계좌';
    var cat = getHoldingAccountCategory(h);
    return cat === activeAccountFilter || acct === activeAccountFilter;
  });

  var holdingsEl = document.getElementById('holdingsList');
  if (holdingsEl) {
    if (!filtered.length) {
      holdingsEl.innerHTML = '<div class="empty-state">등록된 종목이 없습니다.</div>';
    } else {
      holdingsEl.innerHTML = filtered.map(function(h) {
        var sym = String(h.symbol || h.id || '').toUpperCase().trim();
        var isCashItem = isCashSymbol(sym);
        var effPrice = isCashItem ? getCashUnitPrice(sym) : (Number(h.price) || 0);
        var mult = h.currency === 'USD' ? fx : 1;
        var valKRW = h.qty * effPrice * mult;
        var pKRW = getHoldingPrincipalKRW(h, fx);
        var hasActiveCash = isCashItem && valKRW > 0 && Number(h.qty) > 0;
        var cashDeltaQty = hasActiveCash ? (Number(h.lastCashDeltaQty) || 0) : 0;
        var cashDeltaKRW = isCashItem ? (cashDeltaQty * mult) : 0;
        var displayPnlKRW = isCashItem ? cashDeltaKRW : (valKRW - pKRW);
        var displayRetPct = isCashItem ? 0 : (pKRW > 0 ? ((valKRW - pKRW) / pKRW) * 100 : 0);
        var pnlClass = displayPnlKRW > 0 ? 'pnl-up' : (displayPnlKRW < 0 ? 'pnl-dn' : 'pnl-flat');
        var pnlSign = displayPnlKRW > 0 ? '+' : '';
        var acct = h.account || '일반계좌';
        var unitLabel = getHoldingUnitLabel(h);

        return (
          '<div class="holding-card">' +
            '<div class="h-top">' +
              '<div>' +
                '<div class="h-title">' + h.name + '<span class="acct-tag">' + acct + '</span></div>' +
                '<div class="h-sub">' + h.bucket + ' · ' + h.qty + unitLabel + '</div>' +
              '</div>' +
              '<div class="h-amount">' +
                '<div>' + formatKRW(valKRW) + '</div>' +
                '<div class="h-pnl ' + pnlClass + '">' + pnlSign + formatKRW(displayPnlKRW) + ' (' + pnlSign + displayRetPct.toFixed(1) + '%)</div>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }
  }

  var logEl = document.getElementById('tradeLogList');
  if (logEl) {
    if (!state.logs.length) {
      logEl.innerHTML = '<div class="empty-state">매수·매도 내역이 없습니다.</div>';
    } else {
      logEl.innerHTML = state.logs.map(function(l) {
        var isSell = l.side === 'SELL';
        return '<div class="trade-row"><div>' + (isSell ? '<span class="side-tag-sell">매도</span>' : '<span class="side-tag-buy">매수</span>') + '<b>' + l.name + '</b> · ' + (l.account || '일반') + ' ' + (isSell ? '-' : '+') + l.qty + '<div style="font-size:0.67rem; color:#64748b; margin-top:1px;">' + l.date + '</div></div><button type="button" class="btn-del-sm" data-logid="' + l.logId + '">취소</button></div>';
      }).join('');
    }
  }
}

document.addEventListener('DOMContentLoaded', function() {
  var btnResetAll = document.getElementById('btnResetAll');
  if (btnResetAll) btnResetAll.addEventListener('click', resetAllData);

  var accountStrip = document.getElementById('accountFilterStrip');
  if (accountStrip) {
    accountStrip.addEventListener('click', function(e) {
      var chip = e.target.closest('.filter-chip');
      if (!chip) return;
      activeAccountFilter = chip.getAttribute('data-acct') || 'ALL';
      accountStrip.querySelectorAll('.filter-chip').forEach(function(c) { c.classList.toggle('active', c === chip); });
      renderAll();
    });
  }

  var logList = document.getElementById('tradeLogList');
  if (logList) {
    logList.addEventListener('click', function(e) {
      var btn = e.target.closest('.btn-del-sm');
      if (btn && btn.getAttribute('data-logid')) deleteLog(Number(btn.getAttribute('data-logid')));
    });
  }

  renderAll();
});
