var projHoverIdx = null;
var assetHoverIdx = null;
var chartHoverState = {};

function parseHistoryDate(dateStr) {
  var parts = String(dateStr || '').split('-');
  if (parts.length !== 3) return null;
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function getWeekBucketKey(dateStr) {
  var dt = parseHistoryDate(dateStr);
  if (!dt || isNaN(dt.getTime())) return String(dateStr || '');
  var day = dt.getDay();
  var diffToMon = (day + 6) % 7;
  var mon = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - diffToMon);
  var y = mon.getFullYear();
  var m = String(mon.getMonth() + 1).padStart(2, '0');
  var d = String(mon.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function getMonthBucketKey(dateStr) {
  var s = String(dateStr || '');
  return s.length >= 7 ? s.slice(0, 7) : s;
}

function getThreeYearHistoryByUnit(rawHistory, unit) {
  var list = Array.isArray(rawHistory) ? rawHistory.slice(-1095) : [];
  if (!list.length) return [];

  var cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - 1095);

  var threeYearList = list.filter(function(item) {
    if (!item || !item.date) return false;
    var dt = parseHistoryDate(item.date);
    if (!dt || isNaN(dt.getTime())) return true;
    return dt >= cutoff;
  });
  if (!threeYearList.length) threeYearList = list;

  var modeUnit = (unit === 'WEEK' || unit === 'MONTH') ? unit : 'DAY';
  if (modeUnit === 'DAY') {
    var maxDayPts = 80;
    if (threeYearList.length <= maxDayPts) return threeYearList;
    var step = (threeYearList.length - 1) / (maxDayPts - 1);
    var sampled = [];
    for (var i = 0; i < maxDayPts; i++) {
      sampled.push(threeYearList[Math.round(i * step)]);
    }
    sampled[sampled.length - 1] = threeYearList[threeYearList.length - 1];
    return sampled;
  }

  var grouped = [];
  var keyToIdx = {};
  threeYearList.forEach(function(item) {
    var gKey = modeUnit === 'WEEK' ? getWeekBucketKey(item.date) : getMonthBucketKey(item.date);
    var copy = {
      date: modeUnit === 'WEEK' ? (item.date + ' (' + gKey + '주)') : gKey,
      rawDate: item.date,
      totalKRW: Number(item.totalKRW) || 0,
      principalKRW: Number(item.principalKRW) || 0,
      bucketPnl: Object.assign({}, item.bucketPnl || {})
    };
    if (keyToIdx.hasOwnProperty(gKey)) {
      grouped[keyToIdx[gKey]] = copy;
    } else {
      keyToIdx[gKey] = grouped.length;
      grouped.push(copy);
    }
  });

  return grouped;
}

function ensureHistoryUnitChips() {
  var chartEl = document.getElementById('assetHistoryChart');
  if (!chartEl || !chartEl.parentElement) return;
  var card = chartEl.parentElement;
  var hudEl = document.getElementById('assetHistoryHud');
  if (!hudEl) return;

  if (!document.getElementById('assetHistoryUnitChips')) {
    var wrap = document.createElement('div');
    wrap.id = 'assetHistoryUnitChips';
    wrap.className = 'filter-strip';
    wrap.style.marginBottom = '6px';
    wrap.innerHTML =
      '<button type="button" class="filter-chip active" data-histunit="DAY">일</button>' +
      '<button type="button" class="filter-chip" data-histunit="WEEK">주</button>' +
      '<button type="button" class="filter-chip" data-histunit="MONTH">월</button>';

    wrap.addEventListener('click', function(e) {
      var chip = e.target.closest('[data-histunit]');
      if (!chip) return;
      activeHistoryUnit = chip.getAttribute('data-histunit') || 'DAY';
      assetHoverIdx = null;
      wrap.querySelectorAll('.filter-chip').forEach(function(c) {
        c.classList.toggle('active', c === chip);
      });
      var snapRes = getBucketTotals(false);
      renderAssetHistoryChart(snapRes.totalPrincipalKRW);
    });

    card.insertBefore(wrap, hudEl);
  }
}

function renderAssetHistoryChart(currentPrincipalKRW) {
  ensureHistoryUnitChips();

  var box = document.getElementById('assetHistoryChart');
  var countEl = document.getElementById('assetHistoryCount');
  var deltaEl = document.getElementById('assetHistoryDelta');
  var rangeEl = document.getElementById('assetHistoryRange');
  if (!box) return;

  var rawHist = Array.isArray(state.history) ? state.history.slice(-1095) : [];
  var series = getThreeYearHistoryByUnit(rawHist, activeHistoryUnit);

  var unitLabelMap = {
    'DAY': '3년 · 일 기준',
    'WEEK': '3년 · 주 기준',
    'MONTH': '3년 · 월 기준'
  };
  if (countEl) {
    countEl.textContent = series.length + (activeHistoryUnit === 'WEEK' ? '주' : (activeHistoryUnit === 'MONTH' ? '개월' : '일'));
  }
  if (rangeEl) {
    rangeEl.textContent = unitLabelMap[activeHistoryUnit] || '3년 · 일 기준';
  }

  if (!series.length) {
    if (deltaEl) deltaEl.textContent = '-';
    box.innerHTML = '<div class="empty-state">총평가액 추이 데이터가 아직 없습니다. 종목을 등록하거나 업데이트해 주세요.</div>';
    return;
  }

  var firstVal = Number(series[0].totalKRW) || 0;
  var lastVal = Number(series[series.length - 1].totalKRW) || 0;
  var diffVal = lastVal - firstVal;
  var diffPct = firstVal > 0 ? (diffVal / firstVal) * 100 : 0;

  if (deltaEl) {
    var sign = diffVal > 0 ? '+' : '';
    deltaEl.style.color = diffVal > 0 ? '#b91c1c' : (diffVal < 0 ? '#1d4ed8' : '#64748b');
    deltaEl.textContent = sign + formatKRW(diffVal) + ' (' + sign + diffPct.toFixed(2) + '%)';
  }

  var w = 320, h = 156, padL = 8, padR = 8, padT = 14, padB = 22;
  var plotW = w - padL - padR;
  var plotH = h - padT - padB;

  function toX(i) {
    if (series.length <= 1) return padL + plotW / 2;
    return padL + (i / (series.length - 1)) * plotW;
  }

  var firstDate = series[0].date || '';
  var lastDate = series[series.length - 1].date || '';
  var legendEl = document.getElementById('assetHistoryLegend');
  var linesSvg = '';

  if (activeHistoryMode === 'BUCKETS_PNL') {
    if (legendEl) legendEl.innerHTML = '버킷별 원금 기준 수익금(원) 추이';
    var bList = state.buckets || [];
    var allPnlNums = [];
    bList.forEach(function(b) {
      series.forEach(function(s) {
        var bp = s.bucketPnl && typeof s.bucketPnl[b.key] === 'number' ? s.bucketPnl[b.key] : 0;
        allPnlNums.push(bp);
      });
    });
    if (!allPnlNums.length) allPnlNums = [0];
    var minP = Math.min.apply(null, allPnlNums);
    var maxP = Math.max.apply(null, allPnlNums);
    if (maxP === minP) { maxP += 10000; minP -= 10000; }

    function toYPnl(v) {
      return padT + (1 - (v - minP) / (maxP - minP)) * plotH;
    }

    var zeroY = toYPnl(0);
    linesSvg += '<line x1="' + padL + '" y1="' + zeroY.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + zeroY.toFixed(1) + '" stroke="#94a3b8" stroke-width="1" stroke-dasharray="2 2" />';

    bList.forEach(function(b, bIdx) {
      var col = b.color || BUCKET_COLORS[bIdx % BUCKET_COLORS.length];
      var pts = series.map(function(s, i) {
        var bp = s.bucketPnl && typeof s.bucketPnl[b.key] === 'number' ? s.bucketPnl[b.key] : 0;
        return toX(i).toFixed(1) + ',' + toYPnl(bp).toFixed(1);
      }).join(' ');
      linesSvg += '<polyline fill="none" stroke="' + col + '" stroke-width="1.8" points="' + pts + '" />';
    });
  } else {
    if (legendEl) {
      legendEl.innerHTML = '<span class="legend-line-swatch" style="border-top:2px solid #047857;"></span>평가액 · <span class="legend-line-swatch" style="border-top:2px dashed #d97706;"></span>원금 기준선';
    }
    var vals = series.map(function(s) { return Number(s.totalKRW) || 0; });
    var princs = series.map(function(s) {
      var p = Number(s.principalKRW);
      return (!isNaN(p) && p > 0) ? p : (Number(currentPrincipalKRW) || 0);
    });
    var allNums = vals.concat(princs);
    var minV = Math.min.apply(null, allNums);
    var maxV = Math.max.apply(null, allNums);
    if (maxV === minV) {
      maxV = minV + 10000;
      minV = Math.max(0, minV - 10000);
    }
    function toYVal(v) {
      return padT + (1 - (v - minV) / (maxV - minV)) * plotH;
    }

    var princPts = series.map(function(s, i) {
      return toX(i).toFixed(1) + ',' + toYVal(princs[i]).toFixed(1);
    }).join(' ');
    var assetPts = series.map(function(s, i) {
      return toX(i).toFixed(1) + ',' + toYVal(vals[i]).toFixed(1);
    }).join(' ');

    linesSvg += '<polyline fill="none" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4 3" points="' + princPts + '" />';
    linesSvg += '<polyline fill="none" stroke="#047857" stroke-width="2.2" points="' + assetPts + '" />';
  }

  var hoverOverlay = '';
  if (assetHoverIdx !== null && series[assetHoverIdx]) {
    var hx = toX(assetHoverIdx);
    hoverOverlay = '<line x1="' + hx.toFixed(1) + '" y1="' + padT + '" x2="' + hx.toFixed(1) + '" y2="' + (h - padB) + '" stroke="#0f172a" stroke-width="1" stroke-dasharray="2 2" />';
  }

  box.innerHTML =
    '<div class="chart-stage" data-stagekey="assetHistory">' +
      '<svg class="plot-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
        linesSvg +
        hoverOverlay +
        '<text x="' + padL + '" y="' + (h - 5) + '" font-size="9" fill="#64748b">' + firstDate + '</text>' +
        '<text x="' + (w - padR) + '" y="' + (h - 5) + '" text-anchor="end" font-size="9" fill="#64748b">' + lastDate + '</text>' +
      '</svg>' +
    '</div>';
}

function updateAssetHistoryCrosshair(clientX) {
  var stage = document.querySelector('[data-stagekey="assetHistory"]');
  var hud = document.getElementById('assetHistoryHud');
  if (!stage || !hud) return;
  var series = getThreeYearHistoryByUnit(state.history || [], activeHistoryUnit);
  if (!series.length) return;

  var rect = stage.getBoundingClientRect();
  var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  var idx = Math.round(ratio * (series.length - 1));
  assetHoverIdx = idx;

  var item = series[idx];
  if (!item) return;
  var val = Number(item.totalKRW) || 0;
  var p = Number(item.principalKRW) || 0;
  var pnl = val - p;
  var sign = pnl > 0 ? '+' : '';
  hud.innerHTML =
    '<span><b>' + item.date + '</b> · 평가 <b>' + formatKRW(val) + '</b></span>' +
    '<span>원금 ' + formatKRW(p) + ' · 수익 ' + sign + formatKRW(pnl) + '</span>';

  var snapRes = getBucketTotals(false);
  renderAssetHistoryChart(snapRes.totalPrincipalKRW);
}

function clearAssetHistoryCrosshair() {
  assetHoverIdx = null;
  var hud = document.getElementById('assetHistoryHud');
  if (!hud) return;
  var unitLabelMap = {
    'DAY': '3년 · 일 기준',
    'WEEK': '3년 · 주 기준',
    'MONTH': '3년 · 월 기준'
  };
  hud.innerHTML =
    '<span>차트를 터치하거나 드래그하면 기간별 수치를 볼 수 있습니다</span>' +
    '<span id="assetHistoryRange">' + (unitLabelMap[activeHistoryUnit] || '3년 · 일 기준') + '</span>';
  var snapRes = getBucketTotals(false);
  renderAssetHistoryChart(snapRes.totalPrincipalKRW);
}

function computeProjectionSeries(snap) {
  var years = Math.min(30, Math.max(1, Number((snap && snap.projYears) || state.projYears || 5)));
  var annRate = Number(state.projReturnPct);
  if (isNaN(annRate)) annRate = 8.0;
  var r = annRate / 100;

  var m1 = Math.max(0, Number(state.projMonthlyAddMan) || 0) * 10000;
  var step2After = Math.max(0, Number(state.projStep2AfterYear) || 0);
  var m2 = Math.max(0, Number(state.projStep2MonthlyMan) || 0) * 10000;

  var startAsset = Math.max(0, Number((snap && snap.grandTotal) || 0));
  var startPrincipal = Math.max(0, Number((snap && snap.totalPrincipalKRW) || 0));
  var hybridBoost = 1.015;

  var points = [];
  var curAsset = startAsset;
  var targetAsset = startAsset;
  var hybridAsset = startAsset;
  var principalAsset = startPrincipal;

  points.push({
    year: 0,
    curAsset: curAsset,
    targetAsset: targetAsset,
    hybridAsset: hybridAsset,
    principalAsset: principalAsset,
    curRetPct: principalAsset > 0 ? ((curAsset - principalAsset) / principalAsset) * 100 : 0,
    targetRetPct: principalAsset > 0 ? ((targetAsset - principalAsset) / principalAsset) * 100 : 0,
    hybridRetPct: principalAsset > 0 ? ((hybridAsset - principalAsset) / principalAsset) * 100 : 0
  });

  for (var y = 1; y <= years; y++) {
    var monthlyAdd = (step2After > 0 && y > step2After) ? m2 : m1;
    var yearlyAdd = monthlyAdd * 12;

    principalAsset += yearlyAdd;
    curAsset = curAsset * (1 + r * 0.92) + yearlyAdd;
    targetAsset = targetAsset * (1 + r) + yearlyAdd;
    hybridAsset = hybridAsset * (1 + r * hybridBoost) + yearlyAdd;

    points.push({
      year: y,
      curAsset: curAsset,
      targetAsset: targetAsset,
      hybridAsset: hybridAsset,
      principalAsset: principalAsset,
      curRetPct: principalAsset > 0 ? ((curAsset - principalAsset) / principalAsset) * 100 : 0,
      targetRetPct: principalAsset > 0 ? ((targetAsset - principalAsset) / principalAsset) * 100 : 0,
      hybridRetPct: principalAsset > 0 ? ((hybridAsset - principalAsset) / principalAsset) * 100 : 0
    });
  }

  return { years: years, points: points };
}

function renderProjectionChart(snap) {
  var box = document.getElementById('projectionChart');
  var summaryEl = document.getElementById('projFinalSummary');
  var gainTextEl = document.getElementById('projTotalGainText');
  var cardsEl = document.getElementById('projCompareCards');
  var yearsInp = document.getElementById('projYearsInput');
  var rateInp = document.getElementById('projReturnRate');
  var m1Inp = document.getElementById('projMonthlyAdd');
  var s2YearInp = document.getElementById('projStep2AfterYear');
  var s2ManInp = document.getElementById('projStep2MonthlyMan');

  var proj = computeProjectionSeries(snap);
  var pts = proj.points;
  var last = pts[pts.length - 1];

  if (yearsInp && document.activeElement !== yearsInp) yearsInp.value = state.projYears || 5;
  if (rateInp && document.activeElement !== rateInp) rateInp.value = state.projReturnPct;
  if (m1Inp && document.activeElement !== m1Inp) m1Inp.value = state.projMonthlyAddMan || 0;
  if (s2YearInp && document.activeElement !== s2YearInp) s2YearInp.value = state.projStep2AfterYear || 0;
  if (s2ManInp && document.activeElement !== s2ManInp) s2ManInp.value = state.projStep2MonthlyMan || 0;

  document.querySelectorAll('#projHorizonChips .filter-chip').forEach(function(ch) {
    ch.classList.toggle('active', Number(ch.getAttribute('data-projyears')) === proj.years);
  });

  if (last) {
    if (summaryEl) {
      summaryEl.textContent = proj.years + '년 후 약 ' + Math.round(last.hybridAsset / 10000).toLocaleString('ko-KR') + '만';
    }
    if (gainTextEl) {
      var netGain = last.hybridAsset - last.principalAsset;
      gainTextEl.textContent = '예상 순수익 ' + (netGain >= 0 ? '+' : '') + Math.round(netGain / 10000).toLocaleString('ko-KR') + '만';
    }
    if (cardsEl) {
      cardsEl.innerHTML =
        '<div class="proj-compare-card"><div class="pc-lbl">현재비중 유지</div><div class="pc-val">' + Math.round(last.curAsset / 10000).toLocaleString('ko-KR') + '만</div><div class="pc-ret" style="color:#475569;">' + (last.curRetPct >= 0 ? '+' : '') + last.curRetPct.toFixed(1) + '%</div></div>' +
        '<div class="proj-compare-card"><div class="pc-lbl">목표비중 완성</div><div class="pc-val">' + Math.round(last.targetAsset / 10000).toLocaleString('ko-KR') + '만</div><div class="pc-ret" style="color:#1d4ed8;">' + (last.targetRetPct >= 0 ? '+' : '') + last.targetRetPct.toFixed(1) + '%</div></div>' +
        '<div class="proj-compare-card"><div class="pc-lbl">목표+하이브리드</div><div class="pc-val">' + Math.round(last.hybridAsset / 10000).toLocaleString('ko-KR') + '만</div><div class="pc-ret" style="color:#047857;">' + (last.hybridRetPct >= 0 ? '+' : '') + last.hybridRetPct.toFixed(1) + '%</div></div>';
    }
  }

  if (!box) return;
  var w = 320, h = 156, padL = 8, padR = 8, padT = 14, padB = 22;
  var plotW = w - padL - padR;
  var plotH = h - padT - padB;

  var allY = [];
  pts.forEach(function(p) {
    allY.push(p.curAsset, p.targetAsset, p.hybridAsset, p.principalAsset);
  });
  var minV = Math.min.apply(null, allY);
  var maxV = Math.max.apply(null, allY);
  if (maxV === minV) { maxV = minV + 10000; minV = Math.max(0, minV - 10000); }

  function toX(i) {
    if (pts.length <= 1) return padL + plotW / 2;
    return padL + (i / (pts.length - 1)) * plotW;
  }
  function toY(v) {
    return padT + (1 - (v - minV) / (maxV - minV)) * plotH;
  }

  var princPoly = pts.map(function(p, i) { return toX(i).toFixed(1) + ',' + toY(p.principalAsset).toFixed(1); }).join(' ');
  var curPoly = pts.map(function(p, i) { return toX(i).toFixed(1) + ',' + toY(p.curAsset).toFixed(1); }).join(' ');
  var tgtPoly = pts.map(function(p, i) { return toX(i).toFixed(1) + ',' + toY(p.targetAsset).toFixed(1); }).join(' ');
  var hybPoly = pts.map(function(p, i) { return toX(i).toFixed(1) + ',' + toY(p.hybridAsset).toFixed(1); }).join(' ');

  var hoverLine = '';
  if (projHoverIdx !== null && pts[projHoverIdx]) {
    var px = toX(projHoverIdx);
    hoverLine = '<line x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (h - padB) + '" stroke="#0f172a" stroke-width="1" stroke-dasharray="2 2" />';
  }

  box.innerHTML =
    '<div class="chart-stage" data-stagekey="projection">' +
      '<svg class="plot-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
        '<polyline fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="4 3" points="' + princPoly + '" />' +
        '<polyline fill="none" stroke="#64748b" stroke-width="1.6" points="' + curPoly + '" />' +
        '<polyline fill="none" stroke="#1d4ed8" stroke-width="1.8" points="' + tgtPoly + '" />' +
        '<polyline fill="none" stroke="#047857" stroke-width="2.2" points="' + hybPoly + '" />' +
        hoverLine +
        '<text x="' + padL + '" y="' + (h - 5) + '" font-size="9" fill="#64748b">현재</text>' +
        '<text x="' + (w - padR) + '" y="' + (h - 5) + '" text-anchor="end" font-size="9" fill="#64748b">' + proj.years + '년차</text>' +
      '</svg>' +
    '</div>';
}

function updateProjectionCrosshair(clientX) {
  var stage = document.querySelector('[data-stagekey="projection"]');
  var hud = document.getElementById('projHud');
  if (!stage || !hud) return;
  var proj = computeProjectionSeries(latestPortfolioSnapshot);
  var pts = proj.points;
  if (!pts.length) return;

  var rect = stage.getBoundingClientRect();
  var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  var idx = Math.round(ratio * (pts.length - 1));
  projHoverIdx = idx;
  var p = pts[idx];
  if (!p) return;

  hud.innerHTML =
    '<span><b>' + p.year + '년차</b> · 하이브리드 <b>' + Math.round(p.hybridAsset / 10000).toLocaleString('ko-KR') + '만</b> (' + (p.hybridRetPct >= 0 ? '+' : '') + p.hybridRetPct.toFixed(1) + '%)</span>' +
    '<span>목표 ' + Math.round(p.targetAsset / 10000).toLocaleString('ko-KR') + '만 · 원금 ' + Math.round(p.principalAsset / 10000).toLocaleString('ko-KR') + '만</span>';

  renderProjectionChart(latestPortfolioSnapshot);
}

function clearProjectionCrosshair() {
  projHoverIdx = null;
  var hud = document.getElementById('projHud');
  if (!hud) return;
  hud.innerHTML =
    '<span>차트를 터치하거나 드래그하면 연차별 예상 자산·누적 수익률을 볼 수 있습니다</span>' +
    '<span id="projHudRight">하이브리드 알파 반영</span>';
  renderProjectionChart(latestPortfolioSnapshot);
}

function renderDividendSection(divInfo, grandTotal) {
  var mEl = document.getElementById('kpiMonthDiv');
  var yEl = document.getElementById('kpiYearDiv');
  var dThisEl = document.getElementById('divThisMonthNet');
  var dAnnEl = document.getElementById('divAnnualNet');
  var calEl = document.getElementById('dividendCalendarChart');
  var listEl = document.getElementById('dividendBreakdownList');

  if (mEl) mEl.textContent = '세후 ' + formatKRW(divInfo.thisMonthNetKRW) + ' · 세전 ' + formatKRW(divInfo.thisMonthGrossKRW);
  if (yEl) yEl.textContent = '연간 예상 세후 ' + formatKRW(divInfo.annualNetKRW) + ' · 세전 ' + formatKRW(divInfo.annualGrossKRW);
  if (dThisEl) dThisEl.textContent = formatKRW(divInfo.thisMonthNetKRW);
  if (dAnnEl) dAnnEl.textContent = formatKRW(divInfo.annualNetKRW);

  if (calEl) {
    var months = divInfo.monthlyNet || [];
    var maxM = Math.max.apply(null, months.concat([1]));
    var curM = divInfo.curMonth || (new Date().getMonth() + 1);
    calEl.innerHTML = '<div style="display:grid; grid-template-columns:repeat(12,1fr); gap:4px; align-items:end; height:64px; padding:6px 4px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px;">' +
      months.map(function(val, idx) {
        var mNum = idx + 1;
        var pct = Math.max(8, Math.round((val / maxM) * 100));
        var isCur = mNum === curM;
        return '<div style="display:flex; flex-direction:column; align-items:center; height:100%; justify-content:flex-end;">' +
          '<div style="width:100%; height:' + pct + '%; background:' + (isCur ? '#1d4ed8' : '#047857') + '; border-radius:3px 3px 0 0;"></div>' +
          '<span style="font-size:0.62rem; font-weight:' + (isCur ? '800' : '600') + '; color:' + (isCur ? '#1d4ed8' : '#64748b') + '; margin-top:2px;">' + mNum + '</span>' +
        '</div>';
      }).join('') +
    '</div>';
  }

  if (listEl) {
    var items = divInfo.items || [];
    if (!items.length) {
      listEl.innerHTML = grandTotal > 0
        ? '<div class="empty-state">배당 수익률이 입력된 종목이 없습니다. 종목 카드의 <b>배당%</b>를 입력해 보세요.</div>'
        : '<div class="empty-state">종목이 등록되면 월별·연간 예상 배당금이 계산됩니다.</div>';
    } else {
      listEl.innerHTML = items.map(function(it) {
        var taxBadge = it.taxExempt
          ? '<span class="tax-free-pill">비과세/이연</span>'
          : '<span class="tax-apply-pill">과세 ' + (Number(state.divTaxRate) || 15.4) + '%</span>';
        return '<div class="div-row"><div><b>' + it.name + '</b> <span class="acct-tag">' + it.account + '</span>' + taxBadge + '<div style="font-size:0.7rem; color:#64748b;">연 ' + (Number(it.divYield) || 0).toFixed(1) + '% · ' + (it.freqLabel || '분기') + '</div></div><div style="text-align:right;"><b>세후 ' + formatKRW(it.annualNetKRW) + '</b><div style="font-size:0.7rem; color:#64748b;">세전 ' + formatKRW(it.annualGrossKRW) + '</div></div></div>';
      }).join('');
    }
  }
}

function renderCapitalGainsSection(cgt) {
  var box = document.getElementById('capitalGainsBox');
  if (!box) return;
  var realized = Number((cgt && cgt.realizedGainKRW) || 0);
  var taxable = Number((cgt && cgt.taxableGainKRW) || 0);
  var estTax = Number((cgt && cgt.estimatedTaxKRW) || 0);
  var sign = realized > 0 ? '+' : '';
  box.innerHTML =
    '<div style="display:flex; justify-content:space-between; margin-bottom:4px;"><span>올해 확정 실현손익</span><b>' + sign + formatKRW(realized) + '</b></div>' +
    '<div style="display:flex; justify-content:space-between; margin-bottom:4px;"><span>250만 원 공제 후 과세표준</span><b>' + formatKRW(taxable) + '</b></div>' +
    '<div style="display:flex; justify-content:space-between;"><span>예상 양도소득세 (22%)</span><b style="color:#1d4ed8;">' + formatKRW(estTax) + '</b></div>';
}

function renderCharts() {
  var container = document.getElementById('chartsContainer');
  var quickBar = document.getElementById('holdingsChartQuickBar');
  if (!container) return;

  if (quickBar) {
    var seenQuick = {};
    var quickTickers = [];
    (state.holdings || []).forEach(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      if (!sym || seenQuick[sym] || isPhysicalGoldSymbol(sym)) return;
      seenQuick[sym] = true;
      quickTickers.push(sym);
    });
    quickBar.innerHTML = quickTickers.slice(0, 8).map(function(sym) {
      return '<button type="button" class="quick-pick-btn" data-quickchart="' + sym + '">+ ' + sym + '</button>';
    }).join('');
  }

  var seriesMap = state.chartSeries || {};
  var keys = Object.keys(seriesMap);
  if (!keys.length) {
    container.innerHTML = '<div class="empty-state">상단 <b>업데이트</b>를 누르거나 티커를 추가해 일봉 차트를 불러오세요.</div>';
    return;
  }

  var filteredKeys = keys.filter(function(k) {
    if (activeChartGroup === 'ALL') return true;
    var upper = k.toUpperCase();
    var isIndex = /^(SPY|QQQ|QLD|QQQM|SCHD|GPIQ|DIA|IWM|\^)/.test(upper);
    var isMacro = /^(BTC|ETH|GLD|USD|KRW|GC=F|CL=F)/.test(upper);
    if (activeChartGroup === 'INDEX') return isIndex;
    if (activeChartGroup === 'MACRO') return isMacro;
    if (activeChartGroup === 'CUSTOM') return !isIndex && !isMacro;
    return true;
  });

  if (!filteredKeys.length) {
    container.innerHTML = '<div class="empty-state">선택한 그룹에 표시할 차트가 없습니다.</div>';
    return;
  }

  container.innerHTML = filteredKeys.map(function(k) {
    var bars = Array.isArray(seriesMap[k]) ? seriesMap[k] : [];
    var spanDays = activeSparkSpan === '1M' ? 22 : (activeSparkSpan === '3M' ? 60 : 7);
    var viewBars = bars.slice(-spanDays);
    if (!viewBars.length) return '';

    var first = viewBars[0];
    var last = viewBars[viewBars.length - 1];
    var firstP = Number(first.close || first.price || 0);
    var lastP = Number(last.close || last.price || 0);
    var chgPct = firstP > 0 ? ((lastP - firstP) / firstP) * 100 : 0;
    var chgSign = chgPct > 0 ? '+' : '';
    var chgClass = chgPct >= 0 ? 'chg-up' : 'chg-dn';
    var rsiVal = typeof last.rsi === 'number' ? last.rsi.toFixed(1) : '50.0';
    var isOpen = !!expandedChartKeys[k];

    var priceTxt = lastP >= 1000 ? Math.round(lastP).toLocaleString('ko-KR') + '원' : '$' + lastP.toFixed(2);

    var w = 300, h = 150, pad = 6;
    var closes = viewBars.map(function(b) { return Number(b.close || b.price || 0); });
    var minC = Math.min.apply(null, closes);
    var maxC = Math.max.apply(null, closes);
    if (maxC === minC) { maxC += 1; minC = Math.max(0, minC - 1); }

    var pts = closes.map(function(c, idx) {
      var x = pad + (idx / Math.max(1, closes.length - 1)) * (w - pad * 2);
      var y = pad + (1 - (c - minC) / (maxC - minC)) * (h - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');

    var hoverIdx = chartHoverState[k];
    var hudText = '터치/드래그하여 일자별 종가 확인';
    var crossSvg = '';
    if (typeof hoverIdx === 'number' && viewBars[hoverIdx]) {
      var hb = viewBars[hoverIdx];
      var hp = Number(hb.close || hb.price || 0);
      var hx = pad + (hoverIdx / Math.max(1, closes.length - 1)) * (w - pad * 2);
      hudText = '<b>' + (hb.date || '') + '</b> · 종가 <b>' + (hp >= 1000 ? Math.round(hp).toLocaleString('ko-KR') + '원' : '$' + hp.toFixed(2)) + '</b>';
      crossSvg = '<line x1="' + hx.toFixed(1) + '" y1="' + pad + '" x2="' + hx.toFixed(1) + '" y2="' + (h - pad) + '" stroke="#0f172a" stroke-width="1" stroke-dasharray="2 2" />';
    }

    var isCustom = (state.customChartTickers || []).indexOf(k) !== -1;
    var delBtn = isCustom ? '<button type="button" class="btn-del-sm" data-delchart="' + k + '">삭제</button>' : '';

    return '<div class="chart-item' + (isOpen ? ' is-open' : '') + '">' +
      '<div class="chart-summary" data-togglechart="' + k + '">' +
        '<div class="cs-left">' +
          '<div class="cs-name">' + k + '</div>' +
          '<div class="cs-sub"><span class="rsi-pill">RSI ' + rsiVal + '</span><span class="span-chip-group"><button type="button" class="span-chip' + (activeSparkSpan === '1W' ? ' active' : '') + '" data-sparkspan="1W">1W</button><button type="button" class="span-chip' + (activeSparkSpan === '1M' ? ' active' : '') + '" data-sparkspan="1M">1M</button><button type="button" class="span-chip' + (activeSparkSpan === '3M' ? ' active' : '') + '" data-sparkspan="3M">3M</button></span></div>' +
        '</div>' +
        '<div class="cs-right">' +
          '<div><div class="cs-price">' + priceTxt + '</div><div class="cs-chg ' + chgClass + '">' + chgSign + chgPct.toFixed(2) + '%</div></div>' +
          '<span class="cs-chev">▼</span>' +
        '</div>' +
      '</div>' +
      '<div class="chart-detail">' +
        '<div class="crosshair-hud"><span>' + hudText + '</span>' + delBtn + '</div>' +
        '<div class="chart-stage" data-stagekey="' + k + '">' +
          '<svg class="plot-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
            '<polyline fill="none" stroke="#1d4ed8" stroke-width="2" points="' + pts + '" />' +
            crossSvg +
          '</svg>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function updateChartCrosshair(key, clientX) {
  var stage = document.querySelector('[data-stagekey="' + key + '"]');
  if (!stage) return;
  var bars = (state.chartSeries && state.chartSeries[key]) || [];
  var spanDays = activeSparkSpan === '1M' ? 22 : (activeSparkSpan === '3M' ? 60 : 7);
  var viewBars = bars.slice(-spanDays);
  if (!viewBars.length) return;
  var rect = stage.getBoundingClientRect();
  var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  chartHoverState[key] = Math.round(ratio * (viewBars.length - 1));
  renderCharts();
}

function clearChartCrosshair(key) {
  delete chartHoverState[key];
  renderCharts();
}
