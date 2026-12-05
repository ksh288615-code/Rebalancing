function getFilteredHistorySeries(rawHistory, rangeKey) {
  var list = Array.isArray(rawHistory) ? rawHistory.slice() : [];
  if (!list.length) return [];

  var daysMap = { '1M': 30, '3M': 90, '1Y': 365, 'ALL': 99999 };
  var limitDays = daysMap[rangeKey] || 90;

  var sliced = list;
  if (rangeKey !== 'ALL') {
    var cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - limitDays);
    var filtered = list.filter(function(item) {
      if (!item || !item.date) return false;
      var parts = String(item.date).split('-');
      if (parts.length !== 3) return true;
      var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return dt >= cutoff;
    });
    if (filtered.length > 0) sliced = filtered;
  }

  var maxPoints = (rangeKey === '1M') ? 35 : ((rangeKey === '3M') ? 65 : 70);
  if (sliced.length <= maxPoints) return sliced;

  var step = (sliced.length - 1) / (maxPoints - 1);
  var sampled = [];
  for (var i = 0; i < maxPoints; i++) {
    var idx = Math.round(i * step);
    if (idx >= sliced.length) idx = sliced.length - 1;
    sampled.push(sliced[idx]);
  }

  var lastRaw = sliced[sliced.length - 1];
  if (sampled[sampled.length - 1] !== lastRaw) {
    sampled[sampled.length - 1] = lastRaw;
  }
  return sampled;
}

function ensureHistoryRangeChips() {
  var chartEl = document.getElementById('assetHistoryChart');
  if (!chartEl || !chartEl.parentElement) return;
  var card = chartEl.parentElement;
  var hudEl = document.getElementById('assetHistoryHud');
  if (!hudEl) return;

  if (!document.getElementById('assetHistoryRangeChips')) {
    var wrap = document.createElement('div');
    wrap.id = 'assetHistoryRangeChips';
    wrap.className = 'filter-strip';
    wrap.style.marginBottom = '6px';
    wrap.innerHTML =
      '<button type="button" class="filter-chip" data-histrange="1M">1개월</button>' +
      '<button type="button" class="filter-chip active" data-histrange="3M">3개월</button>' +
      '<button type="button" class="filter-chip" data-histrange="1Y">1년</button>' +
      '<button type="button" class="filter-chip" data-histrange="ALL">전체(최대3년)</button>';

    wrap.addEventListener('click', function(e) {
      var chip = e.target.closest('[data-histrange]');
      if (!chip) return;
      activeHistoryRange = chip.getAttribute('data-histrange') || '3M';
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
  ensureHistoryRangeChips();

  var box = document.getElementById('assetHistoryChart');
  var countEl = document.getElementById('assetHistoryCount');
  var deltaEl = document.getElementById('assetHistoryDelta');
  var rangeEl = document.getElementById('assetHistoryRange');
  if (!box) return;

  var allHist = Array.isArray(state.history) ? state.history : [];
  if (countEl) countEl.textContent = '누적 ' + allHist.length + '일';

  var rangeLabels = {
    '1M': '최근 1개월 (일별)',
    '3M': '최근 3개월 (자동 간추림)',
    '1Y': '최근 1년 (주간/균등 간추림)',
    'ALL': '전체 기간 (최대 1,095일)'
  };
  if (rangeEl) rangeEl.textContent = rangeLabels[activeHistoryRange] || '일별 마감 기록';

  var series = getFilteredHistorySeries(allHist, activeHistoryRange);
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

  function toX(i) {
    if (series.length <= 1) return padL + plotW / 2;
    return padL + (i / (series.length - 1)) * plotW;
  }
  function toY(v) {
    return padT + (1 - (v - minV) / (maxV - minV)) * plotH;
  }

  var assetPts = series.map(function(s, i) {
    return toX(i).toFixed(1) + ',' + toY(vals[i]).toFixed(1);
  }).join(' ');

  var princPts = series.map(function(s, i) {
    return toX(i).toFixed(1) + ',' + toY(princs[i]).toFixed(1);
  }).join(' ');

  var firstDate = series[0].date || '';
  var lastDate = series[series.length - 1].date || '';

  box.innerHTML =
    '<div class="chart-stage" data-stagekey="assetHistory">' +
      '<svg class="plot-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
        '<polyline fill="none" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4 3" points="' + princPts + '" />' +
        '<polyline fill="none" stroke="#047857" stroke-width="2.2" points="' + assetPts + '" />' +
        '<text x="' + padL + '" y="' + (h - 5) + '" font-size="9" fill="#64748b">' + firstDate + '</text>' +
        '<text x="' + (w - padR) + '" y="' + (h - 5) + '" text-anchor="end" font-size="9" fill="#64748b">' + lastDate + '</text>' +
      '</svg>' +
    '</div>';
}

function updateAssetHistoryCrosshair(clientX) {
  var stage = document.querySelector('[data-stagekey="assetHistory"]');
  var hud = document.getElementById('assetHistoryHud');
  if (!stage || !hud) return;
  var series = getFilteredHistorySeries(state.history || [], activeHistoryRange);
  if (!series.length) return;

  var rect = stage.getBoundingClientRect();
  var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  var idx = Math.round(ratio * (series.length - 1));
  var item = series[idx];
  if (!item) return;

  var val = Number(item.totalKRW) || 0;
  var p = Number(item.principalKRW) || 0;
  var pnl = val - p;
  var sign = pnl > 0 ? '+' : '';
  hud.innerHTML =
    '<span><b>' + item.date + '</b> · 평가 <b>' + formatKRW(val) + '</b></span>' +
    '<span>원금 ' + formatKRW(p) + ' · 수익 ' + sign + formatKRW(pnl) + '</span>';
}

function clearAssetHistoryCrosshair() {
  var hud = document.getElementById('assetHistoryHud');
  if (!hud) return;
  hud.innerHTML =
    '<span>차트를 터치하거나 드래그하면 일자별 수치를 볼 수 있습니다</span>' +
    '<span id="assetHistoryRange">' + (activeHistoryRange || '3M') + '</span>';
}
