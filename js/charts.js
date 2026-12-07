var activeChartGroup = 'ALL';
var activeSparkSpan = '1W';
var expandedChartKeys = {};
var activeHistoryMode = 'TOTAL';
var latestPortfolioSnapshot = {
  grandTotal: 0,
  totalPrincipalKRW: 0,
  annualNetDivKRW: 0,
  currentWeightGapScore: 0
};

var INDEX_CHART_ITEMS = [
  { key: 'SP500', label: 'S&P 500', subtitle: '미국 대형주 지수', group: 'INDEX', isUsd: true, showBollinger: true, showRsi: true },
  { key: 'NQ', label: '나스닥 100 선물', subtitle: '기술주 지수 선물', group: 'INDEX', isUsd: true, showBollinger: true, showRsi: true },
  { key: 'ES', label: 'E-mini S&P 선물', subtitle: '미국 지수 선물', group: 'INDEX', isUsd: true, showBollinger: true, showRsi: true },
  { key: 'YM', label: 'E-mini 다우 선물', subtitle: '다우 지수 선물', group: 'INDEX', isUsd: true, showBollinger: false, showRsi: false },
  { key: 'RTY', label: 'E-mini 러셀2000', subtitle: '중소형주 지수 선물', group: 'INDEX', isUsd: true, showBollinger: false, showRsi: false },
  { key: 'SOX', label: '필라델피아 반도체', subtitle: '반도체 섹터 지수', group: 'INDEX', isUsd: true, showBollinger: true, showRsi: true },
  { key: 'KOSPI', label: '코스피', subtitle: '한국 대표 지수', group: 'INDEX', isUsd: false, showBollinger: true, showRsi: true },
  { key: 'KOSPI_NIGHT', label: '코스피 야간선물', subtitle: '야간 지수 선물', group: 'INDEX', isUsd: false, showBollinger: false, showRsi: false },
  { key: 'BTC', label: '비트코인 (BTC)', subtitle: '대표 암호화폐', group: 'MACRO', isUsd: true, showBollinger: true, showRsi: true },
  { key: 'ETH', label: '이더리움 (ETH)', subtitle: '스마트컨트랙트 코인', group: 'MACRO', isUsd: true, showBollinger: true, showRsi: true },
  { key: 'GOLD', label: '금 (GOLD)', subtitle: '국제 금 시세', group: 'MACRO', isUsd: true, showBollinger: true, showRsi: true },
  { key: 'USDKRW', label: '달러/원 환율', subtitle: 'USD/KRW', group: 'MACRO', isUsd: false, showBollinger: false, showRsi: false },
  { key: 'JPY100', label: '100엔/원 환율', subtitle: '100 JPY/KRW', group: 'MACRO', isUsd: false, showBollinger: false, showRsi: false }
];

function renderDividendCalendarChart(divInfo) {
  var box = document.getElementById('dividendCalendarChart');
  if (!box) return;
  try {
    var series = (divInfo && Array.isArray(divInfo.monthlyNetSeries) && divInfo.monthlyNetSeries.length === 12)
      ? divInfo.monthlyNetSeries
      : new Array(12).fill(0);
    var curM = Number(divInfo && divInfo.curMonth) || (new Date().getMonth() + 1);
    var maxVal = Math.max.apply(null, series.concat([1]));

    var barsHtml = series.map(function(val, idx) {
      var monthNum = idx + 1;
      var safeVal = Math.max(0, Number(val) || 0);
      var pct = Math.min(100, Math.max(4, (safeVal / maxVal) * 100));
      var isCur = monthNum === curM;
      var color = isCur ? '#047857' : (safeVal > 0 ? '#94a3b8' : '#e2e8f0');
      var topLbl = safeVal >= 10000 ? (Math.round(safeVal / 10000) + '만') : (safeVal > 0 ? Math.round(safeVal / 1000) + '천' : '');
      return (
        '<div style="flex:1; display:flex; flex-direction:column; align-items:center; gap:3px; min-width:0;">' +
          '<div style="font-size:0.58rem; font-weight:700; color:' + (isCur ? '#047857' : '#64748b') + '; white-space:nowrap;">' + topLbl + '</div>' +
          '<div style="width:100%; height:44px; display:flex; align-items:flex-end; justify-content:center;">' +
            '<div style="width:72%; height:' + pct.toFixed(0) + '%; background:' + color + '; border-radius:4px 4px 0 0;"></div>' +
          '</div>' +
          '<div style="font-size:0.62rem; font-weight:' + (isCur ? '800' : '600') + '; color:' + (isCur ? '#047857' : '#64748b') + ';">' + monthNum + '월</div>' +
        '</div>'
      );
    }).join('');

    box.innerHTML = '<div style="display:flex; align-items:flex-end; gap:3px; padding:6px 4px 2px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px;">' + barsHtml + '</div>';
  } catch (e) {
    box.innerHTML = '';
  }
}

function renderAssetHistoryChart(totalPrincipalKRW) {
  var box = document.getElementById('assetHistoryChart');
  var rangeEl = document.getElementById('assetHistoryRange');
  var countEl = document.getElementById('assetHistoryCount');
  var deltaEl = document.getElementById('assetHistoryDelta');
  if (!box) return;

  try {
    var hist = Array.isArray(state.dailyHistory) ? state.dailyHistory : [];
    if (!hist.length) {
      box.innerHTML = '<div class="empty-state" style="padding:14px;">기록된 일자별 추이가 없습니다.</div>';
      if (countEl) countEl.textContent = '0일';
      if (rangeEl) rangeEl.textContent = '-';
      return;
    }

    var first = hist[0];
    var last = hist[hist.length - 1];
    if (countEl) countEl.textContent = hist.length + '일';
    if (rangeEl) rangeEl.textContent = first.date + ' ~ ' + last.date;

    var diff = (Number(last.total) || 0) - (Number(totalPrincipalKRW) || Number(last.principal) || 0);
    if (deltaEl) {
      deltaEl.textContent = (diff >= 0 ? '+' : '') + formatKRW(diff);
      deltaEl.style.color = diff >= 0 ? '#047857' : '#b91c1c';
    }

    var w = 320, h = 110, padL = 6, padR = 6, padT = 10, padB = 16;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var vals = [];
    hist.forEach(function(d) {
      vals.push(Number(d.total) || 0);
      vals.push(Number(d.principal) || Number(totalPrincipalKRW) || 0);
    });
    var minV = Math.min.apply(null, vals);
    var maxV = Math.max.apply(null, vals);
    if (maxV === minV) { maxV += 1; minV = Math.max(0, minV - 1); }

    function toX(i) {
      if (hist.length <= 1) return padL + plotW / 2;
      return padL + (i / (hist.length - 1)) * plotW;
    }
    function toY(v) {
      return padT + plotH - ((v - minV) / (maxV - minV)) * plotH;
    }

    var totalPts = hist.map(function(d, i) { return toX(i).toFixed(1) + ',' + toY(Number(d.total) || 0).toFixed(1); }).join(' ');
    var prinPts = hist.map(function(d, i) { return toX(i).toFixed(1) + ',' + toY(Number(d.principal) || Number(totalPrincipalKRW) || 0).toFixed(1); }).join(' ');

    box.innerHTML =
      '<svg width="100%" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" style="display:block;">' +
        '<polyline fill="none" stroke="#d97706" stroke-width="1.6" stroke-dasharray="3,3" points="' + prinPts + '" />' +
        '<polyline fill="none" stroke="#047857" stroke-width="2.2" points="' + totalPts + '" />' +
      '</svg>';
  } catch (e) {
    box.innerHTML = '';
  }
}

function computeProjectionSeries(snap) {
  var s = snap || latestPortfolioSnapshot || {};
  var startVal = Math.max(0, Number(s.grandTotal) || 0);
  var startPrin = Math.max(0, Number(s.totalPrincipalKRW) || startVal);
  var years = Math.min(30, Math.max(1, parseInt(state.projYears, 10) || 5));
  var annRate = (Number(state.projReturnPct) || 8.0) / 100;
  var mRate = Math.pow(1 + annRate, 1 / 12) - 1;
  var step1Man = Math.max(0, Number(state.projMonthlyAddMan) || 0);
  var step2After = Math.max(0, Number(state.projStep2AfterYear) || 0);
  var step2Man = Math.max(0, Number(state.projStep2MonthlyMan) || 0);

  var curAsset = startVal, targetAsset = startVal, hybridAsset = startVal, prinAsset = startPrin;
  var points = [{ year: 0, curAsset: curAsset, targetAsset: targetAsset, hybridAsset: hybridAsset, principal: prinAsset, curRetPct: 0, targetRetPct: 0, hybridRetPct: 0 }];

  for (var y = 1; y <= years; y++) {
    for (var m = 1; m <= 12; m++) {
      var elapsedYr = (y - 1) + (m / 12);
      var addWon = ((step2After > 0 && elapsedYr >= step2After) ? step2Man : step1Man) * 10000;
      prinAsset += addWon;
      curAsset = curAsset * (1 + mRate) + addWon;
      targetAsset = targetAsset * (1 + mRate * 1.04) + addWon;
      hybridAsset = hybridAsset * (1 + mRate * 1.07) + addWon;
    }
    points.push({
      year: y,
      curAsset: Math.round(curAsset),
      targetAsset: Math.round(targetAsset),
      hybridAsset: Math.round(hybridAsset),
      principal: Math.round(prinAsset),
      curRetPct: prinAsset > 0 ? ((curAsset - prinAsset) / prinAsset) * 100 : 0,
      targetRetPct: prinAsset > 0 ? ((targetAsset - prinAsset) / prinAsset) * 100 : 0,
      hybridRetPct: prinAsset > 0 ? ((hybridAsset - prinAsset) / prinAsset) * 100 : 0
    });
  }
  return { years: years, points: points };
}

function renderProjectionChart(snap) {
  var box = document.getElementById('projectionChart');
  var cardsEl = document.getElementById('projCompareCards');
  var sumEl = document.getElementById('projFinalSummary');
  var gainEl = document.getElementById('projTotalGainText');
  if (!box) return;

  try {
    var proj = computeProjectionSeries(snap);
    var pts = proj.points || [];
    var last = pts[pts.length - 1] || { curAsset: 0, targetAsset: 0, hybridAsset: 0, principal: 0, hybridRetPct: 0 };

    if (sumEl) sumEl.textContent = proj.years + '년 후 약 ' + Math.round(last.hybridAsset / 10000).toLocaleString('ko-KR') + '만';
    if (gainEl) {
      var gain = (last.hybridAsset || 0) - (last.principal || 0);
      gainEl.textContent = '예상 차익 ' + (gain >= 0 ? '+' : '') + formatKRW(gain);
    }

    if (cardsEl) {
      cardsEl.innerHTML =
        '<div class="proj-cmp-card"><div class="pc-lbl">현재 유지</div><div class="pc-val">' + Math.round((last.curAsset || 0) / 10000).toLocaleString('ko-KR') + '만</div><div class="pc-sub">' + ((last.curRetPct || 0) >= 0 ? '+' : '') + (last.curRetPct || 0).toFixed(1) + '%</div></div>' +
        '<div class="proj-cmp-card"><div class="pc-lbl">목표 완성</div><div class="pc-val" style="color:#1d4ed8;">' + Math.round((last.targetAsset || 0) / 10000).toLocaleString('ko-KR') + '만</div><div class="pc-sub">' + ((last.targetRetPct || 0) >= 0 ? '+' : '') + (last.targetRetPct || 0).toFixed(1) + '%</div></div>' +
        '<div class="proj-cmp-card is-best"><div class="pc-lbl">리밸런싱</div><div class="pc-val" style="color:#047857;">' + Math.round((last.hybridAsset || 0) / 10000).toLocaleString('ko-KR') + '만</div><div class="pc-sub">' + ((last.hybridRetPct || 0) >= 0 ? '+' : '') + (last.hybridRetPct || 0).toFixed(1) + '%</div></div>';
    }

    var w = 320, h = 115, padL = 6, padR = 6, padT = 10, padB = 16;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var allV = [];
    pts.forEach(function(p) { allV.push(p.curAsset, p.targetAsset, p.hybridAsset, p.principal); });
    var minV = Math.min.apply(null, allV.concat([0]));
    var maxV = Math.max.apply(null, allV.concat([1]));

    function xAt(i) { return pts.length <= 1 ? padL + plotW / 2 : padL + (i / (pts.length - 1)) * plotW; }
    function yAt(v) { return padT + plotH - ((v - minV) / (maxV - minV)) * plotH; }

    var lineH = pts.map(function(p, i) { return xAt(i).toFixed(1) + ',' + yAt(p.hybridAsset).toFixed(1); }).join(' ');
    var lineT = pts.map(function(p, i) { return xAt(i).toFixed(1) + ',' + yAt(p.targetAsset).toFixed(1); }).join(' ');
    var lineC = pts.map(function(p, i) { return xAt(i).toFixed(1) + ',' + yAt(p.curAsset).toFixed(1); }).join(' ');
    var lineP = pts.map(function(p, i) { return xAt(i).toFixed(1) + ',' + yAt(p.principal).toFixed(1); }).join(' ');

    box.innerHTML =
      '<svg width="100%" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" style="display:block;">' +
        '<polyline fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="3,3" points="' + lineP + '" />' +
        '<polyline fill="none" stroke="#64748b" stroke-width="1.5" points="' + lineC + '" />' +
        '<polyline fill="none" stroke="#1d4ed8" stroke-width="1.8" points="' + lineT + '" />' +
        '<polyline fill="none" stroke="#047857" stroke-width="2.2" points="' + lineH + '" />' +
      '</svg>';
  } catch (e) {
    box.innerHTML = '';
  }
}

function addCustomChartTicker(rawInput) {
  var q = String(rawInput || '').trim();
  if (!q) { if (typeof showToast === 'function') showToast('종목명 또는 티커를 입력하세요'); return; }
  var resolved = typeof resolveTickerInput === 'function' ? resolveTickerInput(q) : { symbol: q.toUpperCase(), name: q };
  var sym = (resolved.symbol || q).toUpperCase().trim();
  if (!Array.isArray(state.customChartSymbols)) state.customChartSymbols = [];
  if (state.customChartSymbols.indexOf(sym) === -1) state.customChartSymbols.push(sym);
  if (!state.customChartNames) state.customChartNames = {};
  state.customChartNames[sym] = resolved.name || q;
  var inp = document.getElementById('customChartInput');
  if (inp) inp.value = '';
  if (typeof saveState === 'function') saveState();
  renderCharts();
  if (typeof syncMarketData === 'function') syncMarketData(false);
}

function removeCustomChartTicker(sym) {
  var u = String(sym || '').toUpperCase().trim();
  state.customChartSymbols = (state.customChartSymbols || []).filter(function(x) { return String(x).toUpperCase() !== u; });
  if (state.customChartNames && state.customChartNames[u]) delete state.customChartNames[u];
  if (typeof saveState === 'function') saveState();
  renderCharts();
}

async function hydrateMissingIndexCharts() {
  return;
}

function renderCharts() {
  var container = document.getElementById('chartsContainer');
  var quickBar = document.getElementById('holdingsChartQuickBar');
  if (!container) return;

  try {
    var holdingSyms = (state.holdings || []).map(function(h) {
      return { sym: String(h.symbol || h.id || '').toUpperCase().trim(), name: h.name || h.symbol };
    }).filter(function(x) { return x.sym && !isCashSymbol(x.sym); });

    if (quickBar) {
      quickBar.innerHTML = holdingSyms.slice(0, 8).map(function(item) {
        return '<button type="button" class="quick-pick-btn" data-quickchart="' + item.sym + '">' + item.name + '</button>';
      }).join('');
    }

    var customList = (state.customChartSymbols || []).map(function(sym) {
      var u = String(sym).toUpperCase().trim();
      return { key: u, label: (state.customChartNames && state.customChartNames[u]) || u, subtitle: u, group: 'CUSTOM', isUsd: !/^\d{6}$/.test(u), showBollinger: true, showRsi: true, isCustom: true };
    });

    var allItems = INDEX_CHART_ITEMS.concat(customList).filter(function(it) {
      return activeChartGroup === 'ALL' || it.group === activeChartGroup;
    });

    var chartsMap = state.charts || {};
    container.innerHTML = allItems.map(function(it) {
      var bars = chartsMap[it.key] || chartsMap['CUSTOM_' + it.key] || [];
      var lastBar = Array.isArray(bars) && bars.length ? bars[bars.length - 1] : null;
      var priceNum = lastBar ? Number(lastBar.c || lastBar.close || 0) : 0;
      var priceStr = priceNum > 0
        ? (it.isUsd ? ('$' + priceNum.toLocaleString('en-US', { maximumFractionDigits: 2 })) : (Math.round(priceNum).toLocaleString('ko-KR') + '원'))
        : '대기 중';
      var delHtml = it.isCustom ? '<button type="button" class="btn-del-sm" data-delchart="' + it.key + '" style="margin-left:6px;">삭제</button>' : '';
      return (
        '<div class="panel-card" style="padding:10px 12px; margin-bottom:8px;">' +
          '<div style="display:flex; justify-content:space-between; align-items:center;">' +
            '<div><b style="font-size:0.82rem; color:#0f172a;">' + it.label + '</b> <span style="font-size:0.68rem; color:#64748b;">' + it.subtitle + '</span></div>' +
            '<div style="display:flex; align-items:center;"><b style="font-size:0.82rem; color:#047857;">' + priceStr + '</b>' + delHtml + '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  } catch (e) {
    container.innerHTML = '';
  }
}
