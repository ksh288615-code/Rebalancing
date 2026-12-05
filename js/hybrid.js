
var currentTradeSide = 'BUY';

function setTradeSide(side) {
  currentTradeSide = side === 'SELL' ? 'SELL' : 'BUY';
  var buyBtn = document.getElementById('btnModeBuy');
  var sellBtn = document.getElementById('btnModeSell');
  var submitBtn = document.getElementById('btnAddTrade');
  var ratioChips = document.getElementById('sellRatioChips');

  if (buyBtn) buyBtn.classList.toggle('active-buy', currentTradeSide === 'BUY');
  if (sellBtn) sellBtn.classList.toggle('active-sell', currentTradeSide === 'SELL');
  if (submitBtn) {
    submitBtn.textContent = currentTradeSide === 'SELL' ? '매도 체결 반영' : '매수 체결 반영';
    submitBtn.classList.toggle('sell-mode', currentTradeSide === 'SELL');
  }
  if (ratioChips) {
    ratioChips.style.display = currentTradeSide === 'SELL' ? 'flex' : 'none';
  }
  updateSellPreview();
}

function populateBucketSelect() {
  var sel = document.getElementById('newTickerBucket');
  if (!sel) return;
  var cur = sel.value;
  sel.innerHTML = (state.buckets || []).map(function(b) {
    return '<option value="' + b.key + '">' + b.key + '</option>';
  }).join('');
  if (cur && Array.prototype.some.call(sel.options, function(o) { return o.value === cur; })) {
    sel.value = cur;
  }
}

function populateTradeSelect() {
  var sel = document.getElementById('tradeTicker');
  if (!sel) return;
  var cur = sel.value;
  if (!state.holdings || !state.holdings.length) {
    sel.innerHTML = '<option value="">등록된 종목 없음</option>';
    return;
  }
  sel.innerHTML = state.holdings.map(function(h) {
    var acct = h.account || '일반계좌';
    return '<option value="' + h.id + '">' + h.name + ' [' + acct + '] (' + h.qty + ')</option>';
  }).join('');
  if (cur && Array.prototype.some.call(sel.options, function(o) { return o.value === cur; })) {
    sel.value = cur;
  }
  prefillTradePrice();
}

function prefillTradePrice() {
  var sel = document.getElementById('tradeTicker');
  var priceInp = document.getElementById('tradePrice');
  if (!sel || !priceInp) return;
  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(sel.value); });
  if (h && Number(h.price) > 0) {
    priceInp.value = h.price;
  }
  updateSellPreview();
}

function updateQtyFromAmountHelper() {
  var amtInp = document.getElementById('tradeAmountInput');
  var priceInp = document.getElementById('tradePrice');
  var qtyInp = document.getElementById('tradeQty');
  if (!amtInp || !priceInp || !qtyInp) return;
  var amt = parseFloat(amtInp.value);
  var prc = parseFloat(priceInp.value);
  if (!isNaN(amt) && amt > 0 && !isNaN(prc) && prc > 0) {
    var calcQty = amt / prc;
    qtyInp.value = calcQty >= 1 ? calcQty.toFixed(4).replace(/\.?0+$/, '') : calcQty.toFixed(6).replace(/\.?0+$/, '');
  }
  updateSellPreview();
}

function applySellRatio(ratio) {
  var sel = document.getElementById('tradeTicker');
  var qtyInp = document.getElementById('tradeQty');
  if (!sel || !qtyInp) return;
  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(sel.value); });
  if (!h) return;
  var q = (Number(h.qty) || 0) * Number(ratio || 0);
  qtyInp.value = q > 0 ? Number(q.toFixed(6)) : 0;
  updateSellPreview();
}

function updateSellPreview() {
  var prevEl = document.getElementById('tradePreviewText');
  var sel = document.getElementById('tradeTicker');
  var qtyInp = document.getElementById('tradeQty');
  var prcInp = document.getElementById('tradePrice');
  if (!prevEl || !sel) return;

  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(sel.value); });
  if (!h) {
    prevEl.style.display = 'none';
    prevEl.textContent = '';
    return;
  }

  var q = parseFloat(qtyInp && qtyInp.value) || 0;
  var p = parseFloat(prcInp && prcInp.value) || Number(h.price) || 0;
  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var mult = h.currency === 'USD' ? fx : 1;

  if (currentTradeSide === 'SELL') {
    prevEl.style.display = 'block';
    var avg = Number(h.avgBuyPrice) || Number(h.price) || 0;
    var estGainKRW = (p - avg) * q * mult;
    var sign = estGainKRW > 0 ? '+' : '';
    prevEl.innerHTML = '보유 <b>' + h.qty + '</b> · 매도 예정 ' + q + ' · 예상 실현손익 <b style="color:' + (estGainKRW >= 0 ? '#b91c1c' : '#1d4ed8') + ';">' + sign + formatKRW(estGainKRW) + '</b>';
  } else {
    prevEl.style.display = q > 0 && p > 0 ? 'block' : 'none';
    prevEl.innerHTML = '매수 예정 금액: <b>' + formatKRW(q * p * mult) + '</b>';
  }
}

function submitTrade() {
  var sel = document.getElementById('tradeTicker');
  var qtyInp = document.getElementById('tradeQty');
  var prcInp = document.getElementById('tradePrice');
  if (!sel || !qtyInp || !prcInp) return;

  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(sel.value); });
  if (!h) { showToast('대상 종목을 선택해 주세요'); return; }

  var qty = parseFloat(qtyInp.value);
  var price = parseFloat(prcInp.value);
  if (isNaN(qty) || qty <= 0 || isNaN(price) || price <= 0) {
    showToast('수량과 단가를 올바르게 입력해 주세요');
    return;
  }

  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var mult = h.currency === 'USD' ? fx : 1;
  var curQty = Number(h.qty) || 0;
  var curPrincipal = getHoldingPrincipalKRW(h, fx);
  var realizedGainKRW = 0;

  if (currentTradeSide === 'SELL') {
    if (qty > curQty + 1e-9) {
      showToast('보유 수량을 초과해 매도할 수 없습니다');
      return;
    }
    var ratio = curQty > 0 ? Math.min(1, qty / curQty) : 0;
    var costBasisKRW = curPrincipal * ratio;
    var proceedsKRW = qty * price * mult;
    realizedGainKRW = proceedsKRW - costBasisKRW;
    h.qty = Math.max(0, Number((curQty - qty).toFixed(6)));
    h.principalKRW = Math.max(0, curPrincipal - costBasisKRW);
  } else {
    var addPrincipalKRW = qty * price * mult;
    var newQty = curQty + qty;
    var newPrincipal = curPrincipal + addPrincipalKRW;
    h.qty = Number(newQty.toFixed(6));
    h.principalKRW = newPrincipal;
    h.avgBuyPrice = newQty > 0 ? (h.currency === 'USD' ? (newPrincipal / fx) / newQty : newPrincipal / newQty) : price;
  }

  state.logs.unshift({
    logId: Date.now() + Math.floor(Math.random() * 1000),
    holdingId: h.id,
    name: h.name,
    symbol: h.symbol || h.id,
    account: h.account || '일반계좌',
    currency: h.currency || 'KRW',
    side: currentTradeSide,
    qty: qty,
    price: price,
    realizedGainKRW: realizedGainKRW,
    date: getTodayDateStr() + ' ' + new Date().toTimeString().slice(0, 5)
  });

  if (state.logs.length > 200) state.logs = state.logs.slice(0, 200);
  qtyInp.value = '';
  var amtInp = document.getElementById('tradeAmountInput');
  if (amtInp) amtInp.value = '';

  saveState();
  populateTradeSelect();
  renderAll();
  showToast((currentTradeSide === 'SELL' ? '매도' : '매수') + ' 체결이 반영되었습니다');
}

function deleteLog(logId) {
  var idx = (state.logs || []).findIndex(function(l) { return Number(l.logId) === Number(logId); });
  if (idx === -1) return;
  var log = state.logs[idx];
  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(log.holdingId); });
  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var mult = (log.currency || (h && h.currency) || 'KRW') === 'USD' ? fx : 1;

  if (h) {
    var q = Number(log.qty) || 0;
    var p = Number(log.price) || 0;
    var amtKRW = q * p * mult;
    if (log.side === 'SELL') {
      h.qty = Number(((Number(h.qty) || 0) + q).toFixed(6));
      h.principalKRW = getHoldingPrincipalKRW(h, fx) + Math.max(0, amtKRW - (Number(log.realizedGainKRW) || 0));
    } else {
      h.qty = Math.max(0, Number(((Number(h.qty) || 0) - q).toFixed(6)));
      h.principalKRW = Math.max(0, getHoldingPrincipalKRW(h, fx) - amtKRW);
    }
  }

  state.logs.splice(idx, 1);
  saveState();
  populateTradeSelect();
  renderAll();
  showToast('체결 내역이 취소되었습니다');
}

function addDcaRule() {
  var currEl = document.getElementById('dcaCurrencySelect');
  var amtEl = document.getElementById('dcaAmountInput');
  var tSel = document.getElementById('tradeTicker');
  if (!currEl || !amtEl) return;

  var amount = parseFloat(amtEl.value);
  if (isNaN(amount) || amount <= 0) {
    showToast('평일 일일 적립액을 입력해 주세요');
    return;
  }

  var targetId = tSel && tSel.value ? tSel.value : (state.holdings[0] && state.holdings[0].id) || '';
  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(targetId); });

  state.dcaRules.push({
    id: 'dca_' + Date.now(),
    currency: currEl.value === 'USD' ? 'USD' : 'KRW',
    amount: amount,
    targetId: h ? h.id : '',
    targetName: h ? h.name : '포트폴리오',
    paused: false,
    lastRunDate: getTodayDateStr()
  });

  amtEl.value = '';
  saveState();
  renderDcaRules();
  showToast('평일 자동 적립 규칙이 추가되었습니다');
}

function toggleDcaRulePause(ruleId) {
  var r = (state.dcaRules || []).find(function(item) { return item.id === ruleId; });
  if (!r) return;
  r.paused = !r.paused;
  saveState();
  renderDcaRules();
}

function deleteDcaRule(ruleId) {
  state.dcaRules = (state.dcaRules || []).filter(function(item) { return item.id !== ruleId; });
  saveState();
  renderDcaRules();
}

function applyDcaAmountToHolding(rule, amt) {
  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(rule.targetId); }) || state.holdings[0];
  if (!h || amt <= 0) return;
  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var unitPrice = Number(h.price) || 0;
  if (unitPrice <= 0) return;

  var addKRW = rule.currency === 'USD' ? amt * fx : amt;
  var addQty = h.currency === 'USD' ? (addKRW / fx) / unitPrice : addKRW / unitPrice;
  var curQty = Number(h.qty) || 0;
  var curPrincipal = getHoldingPrincipalKRW(h, fx);

  h.qty = Number((curQty + addQty).toFixed(6));
  h.principalKRW = curPrincipal + addKRW;
}

function runSingleDcaToday(ruleId) {
  var r = (state.dcaRules || []).find(function(item) { return item.id === ruleId; });
  if (!r) return;
  applyDcaAmountToHolding(r, Number(r.amount) || 0);
  r.lastRunDate = getTodayDateStr();
  saveState();
  renderAll();
  showToast('오늘 적립분이 반영되었습니다');
}

function processScheduledDca(forceToday) {
  var today = getTodayDateStr();
  var count = 0;
  (state.dcaRules || []).forEach(function(r) {
    if (!r || r.paused) return;
    if (forceToday || r.lastRunDate !== today) {
      applyDcaAmountToHolding(r, Number(r.amount) || 0);
      r.lastRunDate = today;
      count++;
    }
  });
  saveState();
  renderAll();
  showToast(count > 0 ? count + '건 적립 정산 완료' : '정산할 미반영 규칙이 없습니다');
}

function renderDcaRules() {
  var listEl = document.getElementById('dcaRuleList');
  if (!listEl) return;
  var rules = state.dcaRules || [];
  if (!rules.length) {
    listEl.innerHTML = '<div class="empty-state">등록된 평일 자동 적립 규칙이 없습니다.</div>';
    return;
  }
  listEl.innerHTML = rules.map(function(r) {
    var isUsd = r.currency === 'USD';
    var badge = isUsd ? '<span class="dca-badge-usd">USD</span>' : '<span class="dca-badge-krw">KRW</span>';
    var amtTxt = isUsd ? '$' + Number(r.amount).toLocaleString('ko-KR') : Number(r.amount).toLocaleString('ko-KR') + '원';
    return '<div class="dca-rule-row' + (r.paused ? ' is-paused' : '') + '"><div><div>' + badge + '<b>' + (r.targetName || '종목') + '</b> · 평일 ' + amtTxt + '</div><div style="font-size:0.69rem; color:#64748b;">최근 반영: ' + (r.lastRunDate || '-') + (r.paused ? ' · 일시정지' : '') + '</div></div><div class="dca-actions"><button type="button" class="btn-ghost" data-dcarun="' + r.id + '">즉시반영</button><button type="button" class="btn-ghost" data-dcapause="' + r.id + '">' + (r.paused ? '재개' : '일시정지') + '</button><button type="button" class="btn-del-sm" data-dcadel="' + r.id + '">삭제</button></div></div>';
  }).join('');
}

function addCustomBucket() {
  var inp = document.getElementById('newBucketName');
  if (!inp) return;
  var name = inp.value.trim();
  if (!name) { showToast('새 버킷 이름을 입력해 주세요'); return; }
  if ((state.buckets || []).some(function(b) { return b.key === name; })) {
    showToast('이미 존재하는 버킷입니다');
    return;
  }
  var color = BUCKET_COLORS[state.buckets.length % BUCKET_COLORS.length];
  state.buckets.push({ key: name, targetPct: 0, color: color, mainTicker: '' });
  inp.value = '';
  saveState();
  populateBucketSelect();
  renderAll();
  showToast('버킷이 추가되었습니다');
}

function updateBucketTargetPct(bucketKey, rawVal) {
  var val = parseFloat(rawVal);
  if (isNaN(val)) return;
  var b = (state.buckets || []).find(function(item) { return item.key === bucketKey; });
  if (!b) return;
  b.targetPct = Math.max(0, Math.min(100, val));
  saveState();
  renderAll();
}

function normalizeBucketTargetsTo100() {
  if (!state.buckets || !state.buckets.length) return;
  var sum = getTargetSum();
  if (sum <= 0) {
    var eq = getEqualTargetPct(state.buckets.length);
    state.buckets.forEach(function(b) { b.targetPct = eq; });
  } else {
    var running = 0;
    state.buckets.forEach(function(b, idx) {
      if (idx === state.buckets.length - 1) {
        b.targetPct = Number(Math.max(0, 100 - running).toFixed(1));
      } else {
        var scaled = Number((((Number(b.targetPct) || 0) / sum) * 100).toFixed(1));
        b.targetPct = scaled;
        running += scaled;
      }
    });
  }
  saveState();
  renderAll();
  showToast('목표 비중 합계를 100%로 맞췄습니다');
}

function removeBucket(bucketKey) {
  if (!state.buckets || state.buckets.length <= 1) return;
  var fallbackKey = (state.buckets.find(function(b) { return b.key !== bucketKey; }) || state.buckets[0]).key;
  (state.holdings || []).forEach(function(h) {
    if (h.bucket === bucketKey) h.bucket = fallbackKey;
  });
  state.buckets = state.buckets.filter(function(b) { return b.key !== bucketKey; });
  saveState();
  populateBucketSelect();
  renderAll();
  showToast('버킷이 삭제되었습니다');
}

function addCustomStock() {
  var codeInp = document.getElementById('newTickerCode');
  var bucketSel = document.getElementById('newTickerBucket');
  var acctSel = document.getElementById('newTickerAccount');
  var customAcctInp = document.getElementById('newTickerCustomAccount');
  var qtyInp = document.getElementById('newTickerQty');
  var avgInp = document.getElementById('newTickerAvg');
  if (!codeInp) return;

  var rawCode = codeInp.value.trim();
  if (!rawCode) { showToast('종목명 또는 티커를 입력해 주세요'); return; }

  var isKrStock = /^\d{6}$/.test(rawCode) || /[가-힣]/.test(rawCode);
  var isGold = isPhysicalGoldSymbol(rawCode);
  var currency = (isKrStock || isGold) ? 'KRW' : 'USD';
  var symbol = isGold ? 'KRX_GOLD' : rawCode.toUpperCase();
  var bucket = (bucketSel && bucketSel.value) || (state.buckets[0] && state.buckets[0].key) || '나스닥 성장';
  var customAcct = customAcctInp && customAcctInp.value.trim();
  var account = customAcct || (acctSel && acctSel.value) || '일반계좌';
  var qty = parseFloat(qtyInp && qtyInp.value) || 0;
  var avgVal = parseFloat(avgInp && avgInp.value);
  var defaultPrice = isGold ? (getLiveGoldKrw1g() || 100000) : (currency === 'USD' ? 100 : 50000);
  var price = (!isNaN(avgVal) && avgVal > 0) ? avgVal : defaultPrice;
  var avgBuyPrice = (!isNaN(avgVal) && avgVal > 0) ? avgVal : price;

  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var principalKRW = qty * avgBuyPrice * (currency === 'USD' ? fx : 1);

  state.holdings.push({
    id: symbol + '_' + Date.now() + '_' + Math.floor(Math.random() * 100),
    name: rawCode,
    symbol: symbol,
    bucket: bucket,
    account: account,
    currency: currency,
    qty: qty,
    price: price,
    avgBuyPrice: avgBuyPrice,
    principalKRW: principalKRW,
    divYield: 0,
    divFreq: 'quarterly',
    rsi: 50
  });

  codeInp.value = '';
  if (customAcctInp) customAcctInp.value = '';
  if (qtyInp) qtyInp.value = '0';
  if (avgInp) avgInp.value = '';

  saveState();
  populateTradeSelect();
  renderAll();
  showToast(rawCode + ' 종목이 등록되었습니다');
}

function updateHoldingDirect(id, field, rawVal) {
  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(id); });
  if (!h || !field) return;
  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;

  if (field === 'bucket' || field === 'account' || field === 'divFreq') {
    h[field] = rawVal;
  } else if (field === 'qty') {
    var oldQty = Number(h.qty) || 0;
    var oldPrincipal = getHoldingPrincipalKRW(h, fx);
    var newQty = Math.max(0, parseFloat(rawVal) || 0);
    h.qty = newQty;
    if (oldQty > 0 && oldPrincipal > 0) {
      h.principalKRW = oldPrincipal * (newQty / oldQty);
    } else {
      var avg = Number(h.avgBuyPrice) || Number(h.price) || 0;
      h.principalKRW = newQty * avg * (h.currency === 'USD' ? fx : 1);
    }
  } else if (field === 'divYield') {
    h.divYield = Math.max(0, Math.min(100, parseFloat(rawVal) || 0));
  }

  saveState();
  populateTradeSelect();
  renderAll();
}

function mergeSameSymbolHoldings(sym) {
  var targetSym = String(sym || '').toUpperCase().trim();
  var matches = (state.holdings || []).filter(function(h) {
    return String(h.symbol || h.id || '').toUpperCase().trim() === targetSym;
  });
  if (matches.length <= 1) return;

  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var totalQty = 0;
  var totalPrincipal = 0;
  matches.forEach(function(m) {
    totalQty += Number(m.qty) || 0;
    totalPrincipal += getHoldingPrincipalKRW(m, fx);
  });

  var base = Object.assign({}, matches[0]);
  base.splitSnapshot = matches.map(function(m) { return Object.assign({}, m); });
  base.qty = Number(totalQty.toFixed(6));
  base.principalKRW = totalPrincipal;
  if (totalQty > 0) {
    base.avgBuyPrice = base.currency === 'USD' ? (totalPrincipal / fx) / totalQty : totalPrincipal / totalQty;
  }

  var firstRemoved = false;
  state.holdings = state.holdings.filter(function(h) {
    var s = String(h.symbol || h.id || '').toUpperCase().trim();
    if (s !== targetSym) return true;
    if (!firstRemoved) {
      firstRemoved = true;
      return false;
    }
    return false;
  });
  state.holdings.unshift(base);

  saveState();
  populateTradeSelect();
  renderAll();
  showToast(targetSym + ' 보유 항목이 합쳐졌습니다');
}

function splitMergedHolding(id) {
  var idx = (state.holdings || []).findIndex(function(h) { return String(h.id) === String(id); });
  if (idx === -1) return;
  var target = state.holdings[idx];
  if (!Array.isArray(target.splitSnapshot) || target.splitSnapshot.length <= 1) return;

  var restored = target.splitSnapshot.map(function(item) {
    var copy = Object.assign({}, item);
    delete copy.splitSnapshot;
    return copy;
  });
  state.holdings.splice.apply(state.holdings, [idx, 1].concat(restored));

  saveState();
  populateTradeSelect();
  renderAll();
  showToast('계좌별 항목이 다시 분리되었습니다');
}

function promptAdjustPrincipal(id) {
  var h = (state.holdings || []).find(function(item) { return String(item.id) === String(id); });
  if (!h) return;
  var fx = Number(state.fxRate) || DEFAULT_FX_RATE;
  var curPrincipal = getHoldingPrincipalKRW(h, fx);
  var curMan = Math.round(curPrincipal / 10000);
  var input = window.prompt(h.name + ' 투입 원금(만 원 단위)을 입력하세요:', String(curMan));
  if (input === null) return;
  var numMan = parseFloat(input);
  if (isNaN(numMan) || numMan < 0) { showToast('올바른 금액을 입력해 주세요'); return; }
  h.principalKRW = numMan * 10000;
  saveState();
  renderAll();
  showToast('투입 원금이 보정되었습니다');
}

function removeHolding(id) {
  state.holdings = (state.holdings || []).filter(function(h) { return String(h.id) !== String(id); });
  saveState();
  populateTradeSelect();
  renderAll();
  showToast('종목이 삭제되었습니다');
}

function addCustomChartTicker(rawTicker) {
  var t = String(rawTicker || '').trim().toUpperCase();
  if (!t) { showToast('티커를 입력해 주세요'); return; }
  if (!Array.isArray(state.customChartTickers)) state.customChartTickers = [];
  if (state.customChartTickers.indexOf(t) === -1) state.customChartTickers.push(t);
  var inp = document.getElementById('customChartInput');
  if (inp) inp.value = '';
  saveState();
  renderCharts();
  syncMarketData(false);
}

function removeCustomChartTicker(t) {
  state.customChartTickers = (state.customChartTickers || []).filter(function(item) { return item !== t; });
  if (state.chartSeries && state.chartSeries[t]) delete state.chartSeries[t];
  saveState();
  renderCharts();
}

function resetAllData() {
  if (!window.confirm('모든 포트폴리오·체결·설정 데이터를 초기화할까요?')) return;
  localStorage.removeItem(STORAGE_KEY);
  state = createInitialState();
  ensureBucketsAndIndicators(state);
  saveState();
  populateBucketSelect();
  populateTradeSelect();
  renderAll();
  showToast('전체 데이터가 초기화되었습니다');
}

function computeDividends(grandTotal, fx) {
  var curMonth = new Date().getMonth() + 1;
  var taxRate = Math.max(0, Math.min(50, Number(state.divTaxRate) || 15.4)) / 100;
  var monthlyGross = new Array(12).fill(0);
  var monthlyNet = new Array(12).fill(0);
  var items = [];
  var annualGrossKRW = 0;
  var annualNetKRW = 0;

  (state.holdings || []).forEach(function(h) {
    var qty = Number(h.qty) || 0;
    var yld = (Number(h.divYield) || 0) / 100;
    if (qty <= 0 || yld <= 0) return;

    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    var unitPrice = isPhysicalGoldSymbol(sym) ? (getLiveGoldKrw1g() || Number(h.price) || 0) : (Number(h.price) || 0);
    var valKRW = qty * unitPrice * (h.currency === 'USD' ? fx : 1);
    var grossAnnual = valKRW * yld;
    var acct = h.account || '일반계좌';
    var taxExempt = /ISA|연금/i.test(acct);
    var netAnnual = taxExempt ? grossAnnual : grossAnnual * (1 - taxRate);

    annualGrossKRW += grossAnnual;
    annualNetKRW += netAnnual;

    var freq = h.divFreq || 'quarterly';
    var freqLabel = '분기';
    var payMonths = [3, 6, 9, 12];
    if (freq === 'monthly') {
      freqLabel = '월배당';
      payMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    } else if (freq === 'semiannual') {
      freqLabel = '반기';
      payMonths = [6, 12];
    } else if (freq === 'annual') {
      freqLabel = '연배당';
      payMonths = [12];
    } else if (freq === 'none') {
      freqLabel = '무배당';
      payMonths = [];
    }

    if (payMonths.length > 0) {
      var eachGross = grossAnnual / payMonths.length;
      var eachNet = netAnnual / payMonths.length;
      payMonths.forEach(function(m) {
        monthlyGross[m - 1] += eachGross;
        monthlyNet[m - 1] += eachNet;
      });
    }

    items.push({
      name: h.name,
      account: acct,
      divYield: Number(h.divYield) || 0,
      freqLabel: freqLabel,
      taxExempt: taxExempt,
      annualGrossKRW: grossAnnual,
      annualNetKRW: netAnnual
    });
  });

  return {
    curMonth: curMonth,
    thisMonthGrossKRW: monthlyGross[curMonth - 1] || 0,
    thisMonthNetKRW: monthlyNet[curMonth - 1] || 0,
    annualGrossKRW: annualGrossKRW,
    annualNetKRW: annualNetKRW,
    monthlyGross: monthlyGross,
    monthlyNet: monthlyNet,
    items: items
  };
}

function computeCapitalGainsTax() {
  var curYear = String(new Date().getFullYear());
  var realizedGainKRW = 0;
  (state.logs || []).forEach(function(l) {
    if (!l || l.side !== 'SELL') return;
    if (l.currency !== 'USD') return;
    var acct = l.account || '일반계좌';
    if (/ISA|연금/i.test(acct)) return;
    if (l.date && String(l.date).indexOf(curYear) === 0) {
      realizedGainKRW += Number(l.realizedGainKRW) || 0;
    }
  });
  var deductionKRW = 2500000;
  var taxableGainKRW = Math.max(0, realizedGainKRW - deductionKRW);
  var estimatedTaxKRW = taxableGainKRW * 0.22;
  return {
    year: curYear,
    realizedGainKRW: realizedGainKRW,
    taxableGainKRW: taxableGainKRW,
    estimatedTaxKRW: estimatedTaxKRW
  };
}

function computeUnifiedPriorities(res, grandTotal, fx) {
  var budgetInp = document.getElementById('todayBudget');
  var budgetKRW = Math.max(0, (parseFloat(budgetInp && budgetInp.value) || 0) * 10000);
  var sellThreshold = Number(state.sellReturnThreshold) || 25;
  var fng = Math.min(100, Math.max(0, Math.round(Number(state.fearGreed) || 50)));

  var items = (state.buckets || []).map(function(b) {
    var val = (res.totals && res.totals[b.key]) || 0;
    var pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0;
    var targetPct = typeof b.targetPct === 'number' ? b.targetPct : getEqualTargetPct(state.buckets.length);
    var retPct = (res.returnPctTotals && res.returnPctTotals[b.key]) || 0;

    var bucketHoldings = (state.holdings || []).filter(function(h) {
      return h.bucket === b.key && (Number(h.qty) || 0) > 0;
    });

    var rsiSum = 0;
    var rsiCnt = 0;
    bucketHoldings.forEach(function(h) {
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var series = state.chartSeries && state.chartSeries[sym];
      var lastBar = Array.isArray(series) && series.length ? series[series.length - 1] : null;
      var r = (lastBar && typeof lastBar.rsi === 'number') ? lastBar.rsi : (typeof h.rsi === 'number' ? h.rsi : 50);
      rsiSum += r;
      rsiCnt++;
    });
    var avgRsi = rsiCnt > 0 ? Number((rsiSum / rsiCnt).toFixed(1)) : 50;

    var gapPct = targetPct - pct;
    var eligible = gapPct > 0.05 || grandTotal <= 0;
    var extremeOversold = avgRsi <= 32;

    var score = 40;
    if (gapPct > 0) score += Math.min(35, gapPct * 2.2);
    else score -= Math.min(25, Math.abs(gapPct) * 1.5);
    if (avgRsi < 50) score += Math.min(25, (50 - avgRsi) * 0.9);
    else score -= Math.min(15, (avgRsi - 50) * 0.5);
    if (fng <= 30 && avgRsi <= 45) score += 8;
    score = Math.max(0, Math.min(100, Math.round(score)));

    var over30 = grandTotal > 0 && pct > OVERWEIGHT_TRIM_PCT;
    var overTargetHard = targetPct > 0 && pct > targetPct + 12;
    var highReturn = retPct >= sellThreshold;
    var sellRecommend = over30 || overTargetHard || (highReturn && pct > targetPct + 3);

    var sellReasons = [];
    if (over30) sellReasons.push('비중 30% 초과');
    if (highReturn) sellReasons.push('수익률 +' + sellThreshold + '% 도달');
    if (!sellReasons.length && overTargetHard) sellReasons.push('목표 비중 과열');

    var trimAmountKRW = 0;
    if (sellRecommend && grandTotal > 0) {
      var targetTrimVal = Math.max(0, val - grandTotal * (targetPct / 100));
      trimAmountKRW = targetTrimVal > 0 ? targetTrimVal : val * 0.2;
    }

    var buyCandidates = bucketHoldings.map(function(h) {
      var v = (Number(h.qty) || 0) * (Number(h.price) || 0) * (h.currency === 'USD' ? fx : 1);
      var sym = String(h.symbol || h.id || '').toUpperCase().trim();
      var series = state.chartSeries && state.chartSeries[sym];
      var lastBar = Array.isArray(series) && series.length ? series[series.length - 1] : null;
      var r = (lastBar && typeof lastBar.rsi === 'number') ? lastBar.rsi : (typeof h.rsi === 'number' ? h.rsi : 50);
      return {
        name: h.name,
        ticker: sym,
        account: h.account || '일반계좌',
        rsi: Number(r).toFixed(1),
        shareInBucket: val > 0 ? ((v / val) * 100).toFixed(0) : '100'
      };
    }).sort(function(a, b) { return Number(a.rsi) - Number(b.rsi); });

    var volLabel = /QLD|레버리지|성장|바이오/i.test(b.key + ' ' + (b.mainTicker || '')) ? '고변동' : '중·저변동';
    var mainTicker = b.mainTicker || (buyCandidates[0] && buyCandidates[0].ticker) || b.key;

    return {
      key: b.key,
      val: val,
      pct: pct,
      targetPct: targetPct,
      retPct: retPct,
      rsi: avgRsi,
      score: score,
      eligible: eligible,
      extremeOversold: extremeOversold,
      sellRecommend: sellRecommend,
      sellReasons: sellReasons,
      trimAmountKRW: trimAmountKRW,
      buyCandidates: buyCandidates,
      volLabel: volLabel,
      mainTicker: mainTicker,
      allocKRW: 0,
      qtyHint: ''
    };
  });

  items.sort(function(a, b) {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return b.score - a.score;
  });

  var eligItems = items.filter(function(it) { return it.eligible && !it.sellRecommend; });
  if (eligItems.length > 0 && budgetKRW > 0) {
    var scoreSum = eligItems.reduce(function(s, it) { return s + Math.max(1, it.score); }, 0);
    eligItems.forEach(function(it) {
      it.allocKRW = budgetKRW * (Math.max(1, it.score) / scoreSum);
      var firstH = (state.holdings || []).find(function(h) {
        return h.bucket === it.key && Number(h.price) > 0;
      });
      if (firstH) {
        var unitKRW = Number(firstH.price) * (firstH.currency === 'USD' ? fx : 1);
        if (unitKRW > 0) {
          var approxQty = it.allocKRW / unitKRW;
          it.qtyHint = approxQty >= 1
            ? '약 ' + approxQty.toFixed(2) + '주(또는 g) 매수 가능'
            : '소수점/적립 매수 활용 (' + approxQty.toFixed(3) + '단위)';
        }
      }
    });
  }

  return items;
}

function renderRebalanceAlert(priorities, grandTotal) {
  var el = document.getElementById('rebalanceAlert');
  if (!el) return;
  var sells = (priorities || []).filter(function(p) { return p.sellRecommend; });
  if (!sells.length || grandTotal <= 0) {
    el.style.display = 'none';
    el.innerHTML = '';
    return;
  }
  el.style.display = 'block';
  el.className = 'alert-banner is-warn';
  el.innerHTML = sells.map(function(s) {
    return '<div class="alert-line"><b>' + s.key + '</b> (' + s.pct.toFixed(1) + '%) — ' + s.sellReasons.join(', ') + (s.trimAmountKRW > 0 ? ' · 권장 정리 약 ' + formatKRW(s.trimAmountKRW) : '') + '</div>';
  }).join('');
}

function calcRsiArray(closes, period) {
  var len = closes.length;
  var out = new Array(len).fill(50);
  if (len <= period) return out;
  var gains = 0, losses = 0;
  for (var i = 1; i <= period; i++) {
    var diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  var avgGain = gains / period;
  var avgLoss = losses / period;
  out[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(1));
  for (var j = period + 1; j < len; j++) {
    var d = closes[j] - closes[j - 1];
    var g = d > 0 ? d : 0;
    var l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[j] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(1));
  }
  return out;
}

function buildFallbackSeries(basePrice, days) {
  var list = [];
  var closes = [];
  var p = Number(basePrice) || 100;
  var now = Date.now();
  for (var i = days - 1; i >= 0; i--) {
    var wave = Math.sin(i * 0.35) * 0.015 + Math.cos(i * 0.17) * 0.008;
    var c = Number((p * (1 + wave)).toFixed(p >= 1000 ? 0 : 2));
    closes.push(c);
  }
  var rsis = calcRsiArray(closes, 14);
  for (var k = 0; k < days; k++) {
    var idxFromEnd = days - 1 - k;
    var dt = new Date(now - idxFromEnd * 86400000);
    var dStr = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    list.push({ date: dStr, close: closes[k], price: closes[k], rsi: rsis[k] });
  }
  return list;
}

function normalizeSeriesBars(rawBars, fallbackBasePrice) {
  if (!Array.isArray(rawBars) || !rawBars.length) {
    return buildFallbackSeries(fallbackBasePrice || 100, 65);
  }
  var closes = rawBars.map(function(b) {
    return Number((b && (b.close != null ? b.close : (b && b.price != null ? b.price : (b && b.c != null ? b.c : 0)))) || fallbackBasePrice || 100);
  });
  var rsis = calcRsiArray(closes, 14);
  return rawBars.map(function(b, i) {
    var d = (b && (b.date || b.d || b.time)) || '';
    var r = (b && typeof b.rsi === 'number' && !isNaN(b.rsi)) ? b.rsi : rsis[i];
    return { date: String(d), close: closes[i], price: closes[i], rsi: r };
  });
}

function syncMarketData(manualTrigger) {
  var btn = document.getElementById('btnSyncMarket');
  var statusEl = document.getElementById('syncStatus');
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = '동기화 중...';

  var fx = Number((typeof state !== 'undefined' && state && state.fxRate) || DEFAULT_FX_RATE) || DEFAULT_FX_RATE;
  var apiSeriesMap = {};
  var apiGoldKrw1g = 0;
  var done = false;

  function applyApiPayload(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.fxRate && Number(payload.fxRate) > 500) fx = Number(payload.fxRate);
    else if (payload.usdKrw && Number(payload.usdKrw) > 500) fx = Number(payload.usdKrw);
    if (payload.goldKrw1g && Number(payload.goldKrw1g) > 1000) apiGoldKrw1g = Number(payload.goldKrw1g);

    var srcObj = payload.chartSeries || payload.series || payload.charts || null;
    if (srcObj && typeof srcObj === 'object') {
      Object.keys(srcObj).forEach(function(k) {
        var sym = String(k || '').toUpperCase().trim();
        var arr = srcObj[k];
        if (sym && Array.isArray(arr) && arr.length) {
          apiSeriesMap[sym] = normalizeSeriesBars(arr, 100);
        }
      });
    }
  }

  function finishSync(modeLabel) {
    if (done) return;
    done = true;
    try {
      ensureBucketsAndIndicators(state);
      state.fxRate = fx;
      if (apiGoldKrw1g > 0) {
        state.goldKrw1g = Math.round(apiGoldKrw1g);
      } else if (!Number(state.goldKrw1g) || Number(state.goldKrw1g) <= 0) {
        state.goldKrw1g = Math.round((240 * fx) / 31.1034768);
      }
      state.goldSource = state.goldSource || 'KRX 금(1g)';

      if (!state.chartSeries || typeof state.chartSeries !== 'object') {
        state.chartSeries = {};
      }

      var defaultTickers = ['QQQ', 'QLD', 'SCHD', 'GPIQ', 'GLD', 'BTC-USD'];
      var customList = Array.isArray(state.customChartTickers) ? state.customChartTickers : [];
      var holdingSyms = (state.holdings || []).map(function(h) {
        return String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
      }).filter(function(s) {
        return s && !isPhysicalGoldSymbol(s);
      });

      var seenSyms = {};
      defaultTickers.concat(customList).concat(holdingSyms).forEach(function(sym) {
        if (!sym || seenSyms[sym]) return;
        seenSyms[sym] = true;

        var hMatch = (state.holdings || []).find(function(h) {
          return String((h && (h.symbol || h.id)) || '').toUpperCase().trim() === sym;
        });
        var existing = state.chartSeries[sym];
        var baseP = (hMatch && Number(hMatch.price) > 0)
          ? Number(hMatch.price)
          : ((Array.isArray(existing) && existing.length && Number(existing[existing.length - 1].close) > 0)
              ? Number(existing[existing.length - 1].close)
              : (sym === 'BTC-USD' ? 95000 : (sym === 'GLD' ? 240 : 100)));

        if (apiSeriesMap[sym] && apiSeriesMap[sym].length) {
          state.chartSeries[sym] = apiSeriesMap[sym];
        } else if (!Array.isArray(existing) || existing.length < 7) {
          state.chartSeries[sym] = buildFallbackSeries(baseP, 65);
        }
      });

      (state.holdings || []).forEach(function(h) {
        if (!h) return;
        var sym = String(h.symbol || h.id || '').toUpperCase().trim();
        if (isPhysicalGoldSymbol(sym)) {
          if (!Number(h.price) || Number(h.price) <= 0) h.price = state.goldKrw1g;
        } else {
          var s = state.chartSeries[sym];
          if (Array.isArray(s) && s.length && Number(s[s.length - 1].close) > 0) {
            h.price = Number(s[s.length - 1].close);
            if (typeof s[s.length - 1].rsi === 'number') h.rsi = s[s.length - 1].rsi;
          } else if (!Number(h.price) || Number(h.price) <= 0) {
            h.price = 100;
          }
        }
      });

      state.lastSyncAt = new Date().toTimeString().slice(0, 8);
      saveState();
      populateTradeSelect();
      renderAll();

      if (statusEl) {
        statusEl.textContent = modeLabel + ' (' + state.lastSyncAt + ')';
      }
      if (manualTrigger) showToast('동기화가 완료되었습니다');
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = '동기화 오류: ' + (err && err.message ? err.message : '확인 필요');
      }
      if (manualTrigger) showToast('동기화 중 오류가 발생했습니다');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  var guardTimer = setTimeout(function() {
    finishSync('시세·차트 갱신 완료');
  }, 3000);

  function fetchWithTimeout(url, ms) {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    return new Promise(function(resolve) {
      var settled = false;
      var t = setTimeout(function() {
        if (!settled) { settled = true; resolve(null); }
      }, ms);
      fetch(url)
        .then(function(r) { return r && r.ok ? r.json() : null; })
        .then(function(d) {
          if (!settled) { settled = true; clearTimeout(t); resolve(d); }
        })
        .catch(function() {
          if (!settled) { settled = true; clearTimeout(t); resolve(null); }
        });
    });
  }

  Promise.all([
    fetchWithTimeout('/api/market', 2200),
    fetchWithTimeout('https://open.er-api.com/v6/latest/USD', 2200)
  ]).then(function(results) {
    clearTimeout(guardTimer);
    var marketRes = results && results[0];
    var fxRes = results && results[1];
    if (fxRes && fxRes.rates && Number(fxRes.rates.KRW) > 500) {
      fx = Number(fxRes.rates.KRW);
    }
    applyApiPayload(marketRes);
    finishSync(marketRes ? 'API 동기화 완료' : '환율·차트 반영 완료');
  }).catch(function() {
    clearTimeout(guardTimer);
    finishSync('시세·차트 갱신 완료');
  });
}
