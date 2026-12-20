/* === Public App v56.1: Priority Tab [오늘 내가 할 일] & [실시간 매도·부분익절 레이더] === */
(function initPublicDailyTodoAndSellRadarV561() {
  var SELL_CFG_KEY = 'quant_rebalancer_sell_radar_cfg_v560';
  var SELL_METRICS_CACHE_KEY = 'quant_rebalancer_sell_rsi_cache_v560';
  var DAILY_CHK_KEY = 'quant_rebalancer_daily_todo_chk_v561';
  var _lastRsiFetchTs = 0;
  var _isFetchingRsi = false;

  var DEFAULT_SELL_CFG = {
    enableRsiOverheat: true,
    rsiCut: 75,
    levEarlyBonus: true, // 2X/3X 레버리지는 기준보다 -3p(RSI 72) 조기 과열 경고
    enableProfitTarget: true,
    profitTargetPct: 40,
    enableBucket130: true,
    trimRatioPct: 20
  };

  function loadSellRadarCfg() {
    try {
      var s = JSON.parse(localStorage.getItem(SELL_CFG_KEY) || '{}') || {};
      return {
        enableRsiOverheat: s.enableRsiOverheat !== false,
        rsiCut: Math.max(65, Math.min(88, Number(s.rsiCut) || 75)),
        levEarlyBonus: s.levEarlyBonus !== false,
        enableProfitTarget: s.enableProfitTarget !== false,
        profitTargetPct: Math.max(15, Math.min(200, Number(s.profitTargetPct) || 40)),
        enableBucket130: s.enableBucket130 !== false,
        trimRatioPct: Math.max(10, Math.min(50, Number(s.trimRatioPct) || 20))
      };
    } catch (_e) {
      return Object.assign({}, DEFAULT_SELL_CFG);
    }
  }

  function saveSellRadarCfg(patch) {
    var next = Object.assign(loadSellRadarCfg(), patch || {});
    try { localStorage.setItem(SELL_CFG_KEY, JSON.stringify(next)); } catch (_e) {}
    return next;
  }

  function loadCachedMetricsMap() {
    try {
      var c = JSON.parse(localStorage.getItem(SELL_METRICS_CACHE_KEY) || '{}');
      return (c && c.metrics && typeof c.metrics === 'object') ? c : { savedAt: '', metrics: {} };
    } catch (_e) {
      return { savedAt: '', metrics: {} };
    }
  }

  function loadTodayCheckedMap() {
    var today = new Date().toISOString().slice(0, 10);
    try {
      var obj = JSON.parse(localStorage.getItem(DAILY_CHK_KEY) || '{}') || {};
      return (obj.date === today && obj.map && typeof obj.map === 'object') ? obj.map : {};
    } catch (_e) { return {}; }
  }

  function toggleTodayChecked(taskId, checked) {
    var today = new Date().toISOString().slice(0, 10);
    var map = loadTodayCheckedMap();
    map[taskId] = !!checked;
    try { localStorage.setItem(DAILY_CHK_KEY, JSON.stringify({ date: today, map: map })); } catch (_e) {}
  }

  function getFxSafe() {
    return (typeof state !== 'undefined' && state && Number(state.fxRate) > 0) ? Number(state.fxRate) : 1380;
  }

  function fmtWon(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  }

  function isCashOrParkingHolding(h) {
    if (!h) return true;
    var sym = String(h.symbol || h.id || '').toUpperCase().trim();
    var nm = String(h.name || '').toUpperCase();
    if (!sym || /^CASH/.test(sym)) return true;
    if (typeof isCashSymbol === 'function' && isCashSymbol(sym)) return true;
    if (/(SGOV|BIL|SHV|357870|459580|CD금리|KOFR|머니마켓|파킹)/.test(sym + ' ' + nm)) return true;
    return false;
  }

  function isLeveragedHolding(h) {
    var comb = (String((h && h.symbol) || '') + ' ' + String((h && h.name) || '')).toUpperCase();
    return /(QLD|TQQQ|SOXL|SSO|UPRO|TECL|FNGU|BULZ|2X|3X|레버리지)/.test(comb);
  }

  function isPhysicalGoldHolding(h) {
    var sym = String((h && (h.symbol || h.id)) || '').toUpperCase();
    var comb = sym + ' ' + String((h && h.name) || '').toUpperCase();
    if (typeof isPhysicalGoldSymbol === 'function' && isPhysicalGoldSymbol(sym)) return true;
    return /(KRX.*금|금\s*현물|^GOLD$)/.test(comb) && !/411060|ACE|TIGER|KODEX/.test(comb);
  }

  function toYahooTickerForHolding(h) {
    var sym = String((h && (h.symbol || h.id)) || '').toUpperCase().trim();
    if (!sym) return '';
    if (isPhysicalGoldHolding(h)) return 'GC=F';
    if (/^\d{6}$/.test(sym)) return sym + '.KS';
    return sym;
  }

  function readExistingRsiForHolding(h, cachedMap) {
    var sym = String((h && (h.symbol || h.id)) || '').toUpperCase().replace(/\.(KS|KQ)$/i, '').trim();
    if (!sym) return null;
    if (cachedMap && cachedMap[sym] && typeof cachedMap[sym].rsi14 === 'number') {
      return cachedMap[sym];
    }
    try {
      if (typeof findLatestRsiForSymbol === 'function') {
        var r = findLatestRsiForSymbol(sym);
        if (typeof r === 'number' && !isNaN(r)) {
          var disp = (typeof findLatestMa20DisparityForSymbol === 'function') ? findLatestMa20DisparityForSymbol(sym) : null;
          return { rsi14: Number(r), ma20DispPct: disp, price: Number(h.price) || 0 };
        }
      }
    } catch (_e) {}
    return null;
  }

  async function refreshHeldRsiMetrics(forceNow) {
    if (_isFetchingRsi) return loadCachedMetricsMap().metrics;
    if (!forceNow && (Date.now() - _lastRsiFetchTs < 180 * 1000)) {
      return loadCachedMetricsMap().metrics;
    }
    if (typeof state === 'undefined' || !state || !Array.isArray(state.holdings)) return {};

    var targets = [];
    var seen = {};
    state.holdings.forEach(function(h) {
      if (!h || Number(h.qty) <= 0 || isCashOrParkingHolding(h)) return;
      var cleanSym = String(h.symbol || h.id || '').toUpperCase().replace(/\.(KS|KQ)$/i, '').trim();
      if (!cleanSym || seen[cleanSym]) return;
      seen[cleanSym] = true;
      targets.push({ symbol: cleanSym, yahoo: toYahooTickerForHolding(h) });
    });

    if (!targets.length) return {};
    _isFetchingRsi = true;
    try {
      var qStr = targets.map(function(t) { return t.symbol + ':' + t.yahoo; }).join(',');
      var res = await fetch('/api/market?sell_rsi=1&pairs=' + encodeURIComponent(qStr) + '&t=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        var data = await res.json();
        if (data && data.ok && data.metrics && Object.keys(data.metrics).length > 0) {
          _lastRsiFetchTs = Date.now();
          var prev = loadCachedMetricsMap().metrics || {};
          var merged = Object.assign({}, prev, data.metrics);
          var payload = {
            savedAt: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
            metrics: merged
          };
          try { localStorage.setItem(SELL_METRICS_CACHE_KEY, JSON.stringify(payload)); } catch (_se) {}
          return merged;
        }
      }
    } catch (_fe) {
    } finally {
      _isFetchingRsi = false;
    }
    return loadCachedMetricsMap().metrics;
  }

  /* --- 공개앱 호환 주문탭 자동 점프 & 수량·단가 채우기 --- */
  function jumpToTradeTabOrder(side, holdingId, qty, price) {
    var rTrade = document.getElementById('radio-trade');
    if (rTrade) {
      rTrade.checked = true;
      rTrade.dispatchEvent(new Event('change', { bubbles: true }));
    }
    setTimeout(function() {
      var isSell = String(side || 'BUY').toUpperCase() === 'SELL';
      if (typeof setTradeSide === 'function') {
        setTradeSide(isSell ? 'SELL' : 'BUY');
      } else {
        var modeBtn = document.getElementById(isSell ? 'btnModeSell' : 'btnModeBuy') ||
                      document.getElementById(isSell ? 'btnSideSell' : 'btnSideBuy');
        if (modeBtn) modeBtn.click();
      }

      var sel = document.getElementById('tradeTicker');
      if (sel && holdingId) {
        sel.value = holdingId;
        if (typeof prefillTradePrice === 'function') prefillTradePrice();
        else sel.dispatchEvent(new Event('change', { bubbles: true }));
      }

      var qInp = document.getElementById('tradeQty');
      if (qInp && qty > 0) {
        qInp.value = qty;
        qInp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (price && Number(price) > 0) {
        var pInp = document.getElementById('tradePrice');
        if (pInp) {
          pInp.value = price;
          pInp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      if (typeof refreshTradePreview === 'function') refreshTradePreview();

      var formTitleEl = document.getElementById('tradeFormTitle');
      if (formTitleEl && typeof formTitleEl.scrollIntoView === 'function') {
        formTitleEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (typeof showToast === 'function') {
        showToast((isSell ? '매도' : '매수') + ' 탭에 권장 주문 수량이 자동 입력되었습니다', true);
      }
    }, 60);
  }

  /* --- 3대 매도·부분익절 시그널 평가 --- */
  window.evaluateSellTimingSignalsPublicV561 = function() {
    var cfg = loadSellRadarCfg();
    var cacheObj = loadCachedMetricsMap();
    var mMap = cacheObj.metrics || {};
    var fx = getFxSafe();
    var signals = [];

    if (typeof state === 'undefined' || !state) {
      return { signals: [], savedAt: cacheObj.savedAt || '', cfg: cfg };
    }

    var remCgtDedKRW = 2500000;
    try {
      if (typeof computeCapitalGainsTax === 'function') {
        var cgt = computeCapitalGainsTax();
        if (cgt && cgt.remainingDeductionKRW != null) remCgtDedKRW = Math.max(0, Number(cgt.remainingDeductionKRW) || 0);
      }
    } catch (_ce) {}

    // 1) 개별 보유종목 단기 급등 과열(RSI) & 목표 수익률 돌파
    (state.holdings || []).forEach(function(h) {
      if (!h || Number(h.qty) <= 0 || isCashOrParkingHolding(h)) return;
      var qty = Number(h.qty) || 0;
      var curPrice = Number(h.price) || 0;
      if (curPrice <= 0) return;

      var isUsd = h.currency === 'USD';
      var evalKrw = qty * curPrice * (isUsd ? fx : 1);
      if (evalKrw < 50000) return;

      var prinKrw = (typeof getHoldingPrincipalKRW === 'function')
        ? Number(getHoldingPrincipalKRW(h, fx))
        : (Number(h.principalKRW) > 0 ? Number(h.principalKRW) : (qty * (Number(h.avgBuyPrice) || curPrice) * (isUsd ? fx : 1)));
      var pnlKrw = evalKrw - prinKrw;
      var retPct = prinKrw > 0 ? ((pnlKrw / prinKrw) * 100) : 0;

      var m = readExistingRsiForHolding(h, mMap);
      var rsi = (m && typeof m.rsi14 === 'number') ? Number(m.rsi14) : null;
      var ma20Disp = (m && typeof m.ma20DispPct === 'number') ? Number(m.ma20DispPct) : null;

      var isLev = isLeveragedHolding(h);
      var effRsiCut = (isLev && cfg.levEarlyBonus) ? Math.max(65, cfg.rsiCut - 3) : cfg.rsiCut;

      var hitRsi = cfg.enableRsiOverheat && (rsi !== null && rsi >= effRsiCut);
      var hitProfit = cfg.enableProfitTarget && (retPct >= cfg.profitTargetPct) && (rsi === null || rsi >= 63);
      if (!hitRsi && !hitProfit) return;

      var ratio = (isLev ? Math.min(50, cfg.trimRatioPct + 5) : cfg.trimRatioPct) / 100;
      var isGoldGram = isPhysicalGoldHolding(h);
      var rawTrimQty = qty * ratio;
      var recQty = isGoldGram ? Math.max(0.1, Math.round(rawTrimQty * 10) / 10) : Math.max(1, Math.round(rawTrimQty));
      if (recQty > qty) recQty = qty;

      var estProceedsKrw = Math.round(recQty * curPrice * (isUsd ? fx : 1));
      var perUnitPnlKrw = qty > 0 ? (pnlKrw / qty) : 0;
      var estRealizedGainKrw = Math.round(recQty * perUnitPnlKrw);

      var acctCat = (typeof getHoldingAccountCategory === 'function') ? getHoldingAccountCategory(h) : String(h.account || '일반계좌');
      var taxHint = '';
      if (isUsd && acctCat === '일반계좌' && estRealizedGainKrw > 0) {
        if (remCgtDedKRW >= estRealizedGainKrw) taxHint = '해외주식 250만 비과세 한도 내 세금 0원 익절 가능';
        else if (remCgtDedKRW > 0) taxHint = '비과세 잔여한도 ' + fmtWon(remCgtDedKRW) + ' (초과분 22% 과세 참고)';
        else taxHint = '올해 비과세 한도 소진 (익절차익 약 22% 양도세 감안)';
      } else if (acctCat === '중개형 ISA' || acctCat === '연금저축' || isGoldGram) {
        taxHint = acctCat + ' 절세·비과세 계좌 (세금 부담 없이 리밸런싱 가능)';
      }

      var badgeParts = [];
      if (hitRsi) badgeParts.push('🔥 단기과열 RSI ' + rsi.toFixed(1) + (isLev ? ' (레버리지 조기경보)' : ''));
      if (hitProfit) badgeParts.push('🎯 수익률 +' + retPct.toFixed(1) + '% 달성');
      var unitLbl = (typeof getHoldingUnitLabel === 'function') ? getHoldingUnitLabel(h) : (isGoldGram ? 'g' : '주');

      signals.push({
        type: hitRsi ? 'RSI_OVERHEAT' : 'PROFIT_TARGET',
        holdingId: h.id,
        symbol: String(h.symbol || h.id || '').toUpperCase().replace(/\.(KS|KQ)$/i, ''),
        name: h.name || h.symbol,
        bucket: h.bucket || '',
        account: acctCat,
        unitPrice: curPrice,
        qty: qty,
        recSellQty: recQty,
        unitLbl: unitLbl,
        estProceedsKrw: estProceedsKrw,
        ma20DispPct: ma20Disp,
        headline: badgeParts.join(' · '),
        taxHint: taxHint
      });
    });

    // 2) 버킷 130% AND +3.0%p 초과 리밸런싱 매도 체크
    if (cfg.enableBucket130 && typeof getBucketTotals === 'function') {
      try {
        var bStats = getBucketTotals(false);
        var gt = Number(bStats.grandTotal) || 0;
        if (gt > 0 && Array.isArray(state.buckets)) {
          state.buckets.forEach(function(b) {
            if (!b || /현금|예수금|대기|cash/i.test(b.key)) return;
            var tPct = Number(b.targetPct) || 0;
            if (tPct <= 0) return;
            var bVal = Number((bStats.totals && bStats.totals[b.key]) || 0);
            var cashInBkt = 0;
            (state.holdings || []).forEach(function(h) {
              if (h && h.bucket === b.key && /^CASH/.test(String(h.symbol || h.id || '').toUpperCase())) {
                cashInBkt += (Number(h.qty) || 0) * (h.currency === 'USD' ? fx : 1);
              }
            });
            var riskVal = Math.max(0, bVal - cashInBkt);
            var curPct = (riskVal / gt) * 100;
            var cutPct = Math.max(tPct * 1.3, tPct + 3.0);
            if (curPct > cutPct) {
              var trimKrw = Math.max(0, Math.round(riskVal - (gt * (tPct / 100))));
              var topH = null, topScore = -999;
              (state.holdings || []).forEach(function(h) {
                if (!h || h.bucket !== b.key || Number(h.qty) <= 0 || isCashOrParkingHolding(h)) return;
                var m = readExistingRsiForHolding(h, mMap);
                var rVal = (m && typeof m.rsi14 === 'number') ? m.rsi14 : 50;
                if (rVal > topScore) { topScore = rVal; topH = h; }
              });
              var recQ = 0, uLbl = '주', uPrice = 0, hId = '';
              if (topH && Number(topH.price) > 0) {
                hId = topH.id;
                uPrice = Number(topH.price);
                var uKrw = uPrice * (topH.currency === 'USD' ? fx : 1);
                var isG = isPhysicalGoldHolding(topH);
                uLbl = (typeof getHoldingUnitLabel === 'function') ? getHoldingUnitLabel(topH) : (isG ? 'g' : '주');
                recQ = isG ? Math.min(Number(topH.qty), Math.max(0.1, Math.round((trimKrw / uKrw) * 10) / 10))
                           : Math.min(Number(topH.qty), Math.max(1, Math.floor(trimKrw / uKrw)));
              }
              signals.push({
                type: 'BUCKET_OVER_130',
                holdingId: hId,
                symbol: topH ? String(topH.symbol || topH.id || '') : b.key,
                name: '[' + b.key + ' 버킷] 비중 초과 리밸런싱',
                subTargetName: topH ? topH.name : '',
                account: topH ? ((typeof getHoldingAccountCategory === 'function') ? getHoldingAccountCategory(topH) : (topH.account || '')) : '',
                unitPrice: uPrice,
                recSellQty: recQ,
                unitLbl: uLbl,
                estProceedsKrw: trimKrw,
                headline: '⚖️ 현재 ' + curPct.toFixed(1) + '% > 경고선 ' + cutPct.toFixed(1) + '% (목표 ' + tPct.toFixed(1) + '%)',
                taxHint: '목표 비중 복귀를 위한 초과분 약 ' + fmtWon(trimKrw) + ' 차익실현 권장'
              });
            }
          });
        }
      } catch (_be) {}
    }

    return { signals: signals, savedAt: cacheObj.savedAt || '', cfg: cfg };
  };

  /* --- 우선순위 탭 최상단 [📋 오늘 내가 할 일] 정량 종합 계산 --- */
  function computeDailyTodoSummary() {
    var fx = getFxSafe();
    var fg = (typeof state !== 'undefined' && state && Number(state.fearGreed) > 0) ? Number(state.fearGreed) : 50;
    var sellEv = window.evaluateSellTimingSignalsPublicV561();
    var sellSigs = sellEv.signals || [];

    var budgetMan = 0;
    var budgetInp = document.getElementById('todayBudget') || document.getElementById('budgetInput');
    if (budgetInp && !isNaN(parseFloat(budgetInp.value))) budgetMan = Math.max(0, parseFloat(budgetInp.value));
    else if (typeof state !== 'undefined' && state && Number(state.todayBudgetMan) > 0) budgetMan = Number(state.todayBudgetMan);
    var budgetKrw = Math.round(budgetMan * 10000);

    var cashKrw = 0;
    try {
      if (typeof getCashHoldingsSummaryKRW === 'function') {
        var cs = getCashHoldingsSummaryKRW(fx);
        cashKrw = Math.round(Number(cs && cs.totalCashKRW) || 0);
      }
    } catch (_ce) {}

    var isaRemKrw = 20000000;
    try {
      if (typeof getIsaLimitStatus === 'function') {
        var ist = getIsaLimitStatus(fx, budgetKrw);
        if (ist && ist.effectiveRemainingKRW != null) isaRemKrw = Math.max(0, Math.round(Number(ist.effectiveRemainingKRW) || 0));
      }
    } catch (_ie) {}

    var tasks = [];

    // 1) 과열·비중초과 매도 할 일
    sellSigs.slice(0, 3).forEach(function(sg, idx) {
      tasks.push({
        id: 'sell_' + (sg.symbol || idx),
        badge: sg.type === 'BUCKET_OVER_130' ? '⚖️ 비중초과 매도' : '🔥 과열 부분익절',
        badgeBg: '#7f1d1d',
        badgeCol: '#fecaca',
        text: '<b>' + sg.name + '</b> — ' + sg.headline +
              (sg.recSellQty > 0 ? ' → <b>' + sg.recSellQty + sg.unitLbl + ' 매도</b> (약 ' + fmtWon(sg.estProceedsKrw) + ')' : ''),
        sub: sg.taxHint || '',
        side: 'SELL',
        holdingId: sg.holdingId || '',
        qty: sg.recSellQty || 0,
        price: sg.unitPrice || 0
      });
    });

    // 2) 12월 하순 해외주식 250만 원 비과세 마감 자동 체크
    var now = new Date();
    if (now.getMonth() === 11 && now.getDate() >= 15 && now.getDate() <= 30) {
      try {
        var cgt = (typeof computeCapitalGainsTax === 'function') ? computeCapitalGainsTax() : null;
        var remDed = cgt && cgt.remainingDeductionKRW != null ? Number(cgt.remainingDeductionKRW) : 2500000;
        var taxBase = cgt && cgt.taxBaseKRW != null ? Number(cgt.taxBaseKRW) : 0;
        var usdList = ((typeof state !== 'undefined' && state && state.holdings) || []).filter(function(h) {
          return h && h.currency === 'USD' && Number(h.qty) > 0 && ((typeof isOverseasCgtSubject === 'function') ? isOverseasCgtSubject(h) : true);
        });
        var bestGainH = null, bestGainVal = 0, bestLossH = null, bestLossVal = 0;
        usdList.forEach(function(h) {
          var q = Number(h.qty) || 0, p = Number(h.price) || 0;
          var prin = (typeof getHoldingPrincipalKRW === 'function') ? Number(getHoldingPrincipalKRW(h, fx)) : (q * (Number(h.avgBuyPrice) || p) * fx);
          var pnl = (q * p * fx) - prin;
          if (pnl > bestGainVal) { bestGainVal = pnl; bestGainH = { h: h, pnl: pnl, perShare: q > 0 ? pnl / q : 0 }; }
          if (pnl < bestLossVal) { bestLossVal = pnl; bestLossH = { h: h, pnl: pnl, perShare: q > 0 ? pnl / q : 0 }; }
        });
        var dLeft = Math.max(0, 29 - now.getDate());
        if (taxBase > 50000 && bestLossH && bestLossH.perShare < -100) {
          var lossQty = Math.min(Number(bestLossH.h.qty), Number((taxBase / Math.abs(bestLossH.perShare)).toFixed(2)));
          tasks.push({
            id: 'tax_loss_harvest',
            badge: '🧾 양도세 절세 D-' + (dLeft === 0 ? 'DAY' : dLeft),
            badgeBg: '#78350f',
            badgeCol: '#fde68a',
            text: '과세표준 발생 중 — <b>' + bestLossH.h.name + ' ' + lossQty + '주 손익통산 매도</b> 시 양도세 약 ' + fmtWon(Math.min(taxBase, Math.abs(lossQty * bestLossH.perShare)) * 0.22) + ' 절감',
            sub: '미국 주식 연내 결제 마감(통상 현지 12/29 체결분 · 증권사별 일정 확인) 전 점검',
            side: 'SELL',
            holdingId: bestLossH.h.id,
            qty: lossQty,
            price: Number(bestLossH.h.price) || 0
          });
        } else if (remDed > 150000 && bestGainH && bestGainH.pnl > 150000 && bestGainH.perShare > 100) {
          var gainQty = Math.min(Number(bestGainH.h.qty), Math.max(1, Math.floor(remDed / bestGainH.perShare)));
          tasks.push({
            id: 'tax_free_stepup',
            badge: '🧾 비과세 평단업 D-' + (dLeft === 0 ? 'DAY' : dLeft),
            badgeBg: '#064e3b',
            badgeCol: '#a7f3d0',
            text: '남은 비과세 한도(' + fmtWon(remDed) + ') 활용 — <b>' + bestGainH.h.name + ' 약 ' + gainQty + '주 익절 후 재매수</b> 시 세금 0원 평단 업그레이드 가능',
            sub: '연말 결제 마감일(증권사별 일정 확인) 전 집행 시 올해 비과세 한도 활용',
            side: 'SELL',
            holdingId: bestGainH.h.id,
            qty: gainQty,
            price: Number(bestGainH.h.price) || 0
          });
        }
      } catch (_te) {}
    }

    // 3) 오늘 투자금 기반 1~2순위 매수 할 일 (바이오 악재·고환율·ISA 한도 자동 반영)
    var fxDisp = (typeof state !== 'undefined' && state && Number(state.fxDisparity20Pct)) || 0;
    var fxHighWarning = fx >= 1430 || fxDisp >= 1.5;
    try {
      var prios = Array.isArray(window._latestPrioritiesCache) ? window._latestPrioritiesCache : null;
      if (!prios && typeof getBucketTotals === 'function' && typeof computeUnifiedPriorities === 'function') {
        var bStats = getBucketTotals(false);
        prios = computeUnifiedPriorities(bStats, bStats.grandTotal, fx) || [];
      }
      if (budgetKrw > 0 && Array.isArray(prios)) {
        var elig = prios.filter(function(p) { return p && !p.isPureCashBucket && p.eligible && Number(p.allocKRW) > 0; }).slice(0, 2);
        if (!elig.length) {
          elig = prios.filter(function(p) { return p && !p.isPureCashBucket && p.eligible; }).slice(0, 2);
        }
        var remIsaLocal = isaRemKrw;

        elig.forEach(function(b, bIdx) {
          var share = Number(b.allocKRW) > 0 ? Number(b.allocKRW) : (budgetKrw / Math.max(1, elig.length));
          var cands = (b.buyCandidates || []).filter(function(c) { return !c.isCash && !c.isaBlockedByLimit && !c.bioAssetCaution; });
          var pick = cands[0];
          var matchedH = null;
          if (pick) {
            matchedH = (state.holdings || []).find(function(h) {
              return h && String(h.symbol || h.id).toUpperCase() === String(pick.ticker || '').toUpperCase() && String(h.bucket) === String(b.key);
            });
          }
          if (!matchedH) {
            matchedH = (state.holdings || []).find(function(h) {
              return h && h.bucket === b.key && !isCashOrParkingHolding(h) && Number(h.price) > 0;
            });
          }
          if (!matchedH || Number(matchedH.price) <= 0) return;

          var acctCat = (typeof getHoldingAccountCategory === 'function') ? getHoldingAccountCategory(matchedH) : String(matchedH.account || '일반계좌');
          var alloc = (acctCat === '중개형 ISA' && share > remIsaLocal) ? remIsaLocal : share;
          var isUsd = matchedH.currency === 'USD';
          var unitKrw = Number(matchedH.price) * (isUsd ? fx : 1);
          if (unitKrw <= 0) return;

          var qBuy = isPhysicalGoldHolding(matchedH)
            ? Math.max(0.1, Math.floor((alloc / unitKrw) * 10) / 10)
            : Math.floor(alloc / unitKrw);
          if (qBuy <= 0 && bIdx === 0 && budgetKrw >= unitKrw && (acctCat !== '중개형 ISA' || remIsaLocal >= unitKrw)) {
            qBuy = 1;
          }
          if (qBuy <= 0) return;

          var estCost = Math.round(qBuy * unitKrw);
          if (acctCat === '중개형 ISA') remIsaLocal = Math.max(0, remIsaLocal - estCost);
          var uLbl = (typeof getHoldingUnitLabel === 'function') ? getHoldingUnitLabel(matchedH) : '주';

          var fxNote = (isUsd && fxHighWarning)
            ? '고환율(' + Math.round(fx) + '원) 구간 — 신규 환전은 분할하거나 기존 달러 예수금 우선 활용 권장'
            : ('배정액 약 ' + fmtWon(estCost) + (isUsd ? ' ($' + (qBuy * Number(matchedH.price)).toFixed(2) + ')' : '') + ' · 우선점수 ' + b.score + '점');

          tasks.push({
            id: 'buy_' + (matchedH.symbol || bIdx),
            badge: '🛒 매수 ' + (bIdx + 1) + '순위 [' + acctCat + ']',
            badgeBg: '#1e3a8a',
            badgeCol: '#bfdbfe',
            text: '<b>' + matchedH.name + ' ' + qBuy + uLbl + ' 매수</b> (' + b.key + ' 버킷)',
            sub: fxNote,
            side: 'BUY',
            holdingId: matchedH.id,
            qty: qBuy,
            price: Number(matchedH.price) || 0
          });
        });
      }
    } catch (_be) {}

    var hasHoldings = typeof state !== 'undefined' && state && Array.isArray(state.holdings) && state.holdings.some(function(h) { return h && Number(h.qty) > 0; });
    var stance = { icon: '🟢', label: '관망 · 보유 유지', bg: 'rgba(16,185,129,0.18)', border: '#34d399', col: '#6ee7b7', headline: hasHoldings ? '오늘은 긴급 매도·과열 신호가 없습니다. 생업에 집중하셔도 좋은 날입니다.' : '먼저 [내 자산] 탭에서 보유 종목과 목표 비중을 등록해 보세요.' };
    if (sellSigs.length > 0) {
      stance = { icon: '🔴', label: '부분익절 · 리밸런싱 점검', bg: 'rgba(249,115,22,0.22)', border: '#fb923c', col: '#fed7aa', headline: '단기 과열 또는 비중 130% 초과 항목(' + sellSigs.length + '건)이 포착되었습니다. 아래 권장 수량을 점검하세요.' };
    } else if (hasHoldings && fg <= 32) {
      stance = { icon: '🟣', label: '공포 구간 · 저점 분할매수 적기', bg: 'rgba(139,92,246,0.24)', border: '#a78bfa', col: '#ddd6fe', headline: '시장 공포·탐욕 ' + fg + '점(공포) 구간입니다. 예산 내에서 1~2순위 저점 버킷 분할매수가 유리합니다.' };
    } else if (hasHoldings && tasks.length > 0) {
      stance = { icon: '🟡', label: '정기 분할매수 · 절세 체크', bg: 'rgba(59,130,246,0.2)', border: '#60a5fa', col: '#bfdbfe', headline: '오늘 투자금(' + (budgetMan > 0 ? budgetMan.toLocaleString() + '만원' : '0원') + ')과 세무·환율 현황을 종합한 실행 체크리스트입니다.' };
    }

    return { fx: fx, fg: fg, cashKrw: cashKrw, stance: stance, tasks: tasks };
  }

  /* --- 1) 우선순위 탭 최상단 [📋 오늘 내가 할 일] 카드 렌더링 --- */
  window.renderPublicDailyActionCardV561 = function() {
    var prioPanel = document.getElementById('panel-priority');
    if (!prioPanel) return;

    var card = document.getElementById('v561PublicDailyTodoCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'v561PublicDailyTodoCard';
      prioPanel.insertBefore(card, prioPanel.firstChild);
    } else if (prioPanel.firstElementChild !== card) {
      prioPanel.insertBefore(card, prioPanel.firstChild);
    }

    var sum = computeDailyTodoSummary();
    var st = sum.stance;
    var chkMap = loadTodayCheckedMap();

    var tasksHtml = sum.tasks.length === 0
      ? '<div style="padding:10px 11px;border-radius:10px;background:rgba(2,6,23,0.48);border:1px solid rgba(148,163,184,0.18);font-size:12px;color:#cbd5e1;">✅ <b>오늘은 당장 실행할 매매가 없습니다.</b> (과열 매도 0건 · 정기 매수 시 아래 오늘 투자금을 입력하면 주문 주수가 자동 계산됩니다)</div>'
      : sum.tasks.map(function(tk) {
          var isDone = !!chkMap[tk.id];
          var jumpBtn = (tk.holdingId && tk.qty > 0)
            ? '<button type="button" class="v561-pub-todo-jump" data-side="' + tk.side + '" data-hid="' + tk.holdingId + '" data-qty="' + tk.qty + '" data-price="' + tk.price + '" style="background:' + (tk.side === 'SELL' ? '#ea580c' : '#10b981') + ';color:' + (tk.side === 'SELL' ? '#fff' : '#052e16') + ';border:none;border-radius:7px;padding:6px 9px;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap;">' + (tk.side === 'SELL' ? '매도탭 ↗' : '매수탭 ↗') + '</button>'
            : '';
          return '<div style="padding:9px 10px;border-radius:10px;background:rgba(2,6,23,0.52);border:1px solid rgba(148,163,184,0.22);margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:8px;opacity:' + (isDone ? '0.55' : '1') + ';">' +
            '<label style="display:flex;align-items:flex-start;gap:8px;flex:1 1 auto;cursor:pointer;margin:0;">' +
              '<input type="checkbox" class="v561-pub-todo-chk" data-tid="' + tk.id + '" ' + (isDone ? 'checked' : '') + ' style="width:16px;height:16px;margin-top:2px;accent-color:#38bdf8;flex-shrink:0;"/>' +
              '<div style="flex:1;min-width:0;">' +
                '<span style="display:inline-block;font-size:10px;padding:1px 6px;border-radius:5px;background:' + tk.badgeBg + ';color:' + tk.badgeCol + ';font-weight:800;margin-bottom:3px;">' + tk.badge + '</span>' +
                '<div style="font-size:12.2px;color:#f8fafc;line-height:1.45;' + (isDone ? 'text-decoration:line-through;' : '') + '">' + tk.text + '</div>' +
                (tk.sub ? '<div style="font-size:10.8px;color:#94a3b8;margin-top:2px;line-height:1.38;">' + tk.sub + '</div>' : '') +
              '</div>' +
            '</label>' +
            jumpBtn +
          '</div>';
        }).join('');

    card.style.cssText = 'margin:0 0 12px;padding:14px 12px;border-radius:14px;background:linear-gradient(145deg,#0f172a,#172554);border:1.5px solid rgba(96,165,250,0.45);color:#f8fafc;box-shadow:0 6px 16px rgba(15,23,42,0.14);';
    card.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">' +
        '<div style="font-size:14.2px;font-weight:900;color:#e0f2fe;display:flex;align-items:center;gap:6px;">' +
          '<span>📋 오늘 내가 할 일</span>' +
          '<span style="font-size:10.5px;padding:2px 8px;border-radius:999px;background:' + st.bg + ';border:1px solid ' + st.border + ';color:' + st.col + ';font-weight:800;">' + st.icon + ' ' + st.label + '</span>' +
        '</div>' +
        '<div style="font-size:10.8px;color:#93c5fd;font-weight:700;">환율 ' + Math.round(sum.fx).toLocaleString() + '원 · 공탐 ' + sum.fg + '점</div>' +
      '</div>' +
      '<div style="font-size:11.5px;color:#cbd5e1;margin-bottom:9px;line-height:1.45;padding:7px 9px;border-radius:8px;background:rgba(15,23,42,0.65);border-left:3px solid ' + st.border + ';">' +
        st.headline +
        (sum.cashKrw > 0 ? ' <span style="color:#7dd3fc;">(대기현금 약 ' + Math.round(sum.cashKrw / 10000).toLocaleString() + '만원)</span>' : '') +
      '</div>' +
      '<div>' + tasksHtml + '</div>';

    Array.prototype.forEach.call(card.querySelectorAll('.v561-pub-todo-chk'), function(chk) {
      chk.addEventListener('change', function() {
        toggleTodayChecked(chk.getAttribute('data-tid'), chk.checked);
        window.renderPublicDailyActionCardV561();
      });
    });

    Array.prototype.forEach.call(card.querySelectorAll('.v561-pub-todo-jump'), function(btn) {
      btn.addEventListener('click', function() {
        jumpToTradeTabOrder(btn.getAttribute('data-side'), btn.getAttribute('data-hid'), Number(btn.getAttribute('data-qty')), Number(btn.getAttribute('data-price')));
      });
    });
  };

  /* --- 2) 우선순위 리스트 바로 위 [🚨 매도·부분익절 타이밍 레이더] 렌더링 --- */
  window.renderPublicSellRadarV561 = function() {
    var prioList = document.getElementById('priorityList');
    if (!prioList || !prioList.parentElement) return;
    var hostCol = prioList.parentElement;

    var box = document.getElementById('v561PublicSellRadarBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'v561PublicSellRadarBox';
      hostCol.insertBefore(box, prioList);
    }

    var wasCfgOpen = false;
    var oldDetails = document.getElementById('v561PubSellCfgDetails');
    if (oldDetails && oldDetails.open) wasCfgOpen = true;

    var ev = window.evaluateSellTimingSignalsPublicV561();
    var sigs = ev.signals || [];
    var cfg = ev.cfg;
    var hasSig = sigs.length > 0;

    var cfgDrawerHtml =
      '<details id="v561PubSellCfgDetails"' + (wasCfgOpen ? ' open' : '') + ' style="margin-top:7px;">' +
        '<summary style="cursor:pointer;font-size:11px;font-weight:700;color:' + (hasSig ? '#9a3412' : '#475569') + ';user-select:none;list-style:none;display:inline-flex;align-items:center;gap:4px;">⚙️ 매도·부분익절 감지 기준 설정 ▾</summary>' +
        '<div style="margin-top:7px;padding:9px 10px;border-radius:9px;background:#ffffff;border:1px solid #cbd5e1;font-size:11.5px;color:#1e293b;display:flex;flex-direction:column;gap:7px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
            '<label style="display:flex;align-items:center;gap:5px;font-weight:700;cursor:pointer;">' +
              '<input type="checkbox" id="v561PubChkRsi" ' + (cfg.enableRsiOverheat ? 'checked' : '') + ' style="accent-color:#ea580c;"/>' +
              '<span>🔥 단기 급등 과열 (일봉 RSI ≥)</span>' +
            '</label>' +
            '<div style="display:flex;align-items:center;gap:4px;">' +
              '<input type="number" id="v561PubInpRsiCut" min="65" max="88" value="' + cfg.rsiCut + '" style="width:48px;padding:3px 5px;border-radius:6px;border:1px solid #94a3b8;font-weight:800;text-align:right;"/>' +
              '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;cursor:pointer;"><input type="checkbox" id="v561PubChkLev" ' + (cfg.levEarlyBonus ? 'checked' : '') + '/>2X·3X -3p 조기경보</label>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
            '<label style="display:flex;align-items:center;gap:5px;font-weight:700;cursor:pointer;">' +
              '<input type="checkbox" id="v561PubChkProfit" ' + (cfg.enableProfitTarget ? 'checked' : '') + ' style="accent-color:#ea580c;"/>' +
              '<span>🎯 목표 수익률 돌파 (강세 동반 ≥)</span>' +
            '</label>' +
            '<div style="display:flex;align-items:center;gap:4px;">' +
              '<span>+</span><input type="number" id="v561PubInpProfitPct" min="15" max="200" step="5" value="' + cfg.profitTargetPct + '" style="width:52px;padding:3px 5px;border-radius:6px;border:1px solid #94a3b8;font-weight:800;text-align:right;"/><span>%</span>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
            '<label style="display:flex;align-items:center;gap:5px;font-weight:700;cursor:pointer;">' +
              '<input type="checkbox" id="v561PubChkBkt130" ' + (cfg.enableBucket130 ? 'checked' : '') + ' style="accent-color:#ea580c;"/>' +
              '<span>⚖️ 버킷 130% (+3%p) 초과 리밸런싱</span>' +
            '</label>' +
            '<div style="display:flex;align-items:center;gap:4px;font-size:11px;color:#475569;">' +
              '<span>권장 분할익절</span>' +
              '<input type="number" id="v561PubInpTrimRatio" min="10" max="50" step="5" value="' + cfg.trimRatioPct + '" style="width:46px;padding:3px 5px;border-radius:6px;border:1px solid #94a3b8;font-weight:800;text-align:right;"/><span>%</span>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;justify-content:flex-end;gap:6px;padding-top:3px;">' +
            '<button type="button" id="v561PubBtnScanRsi" style="padding:5px 10px;border-radius:7px;border:1px solid #94a3b8;background:#f8fafc;color:#334155;font-size:11px;font-weight:700;cursor:pointer;">📡 보유종목 RSI 재스캔</button>' +
            '<button type="button" id="v561PubBtnSaveCfg" style="padding:5px 12px;border-radius:7px;border:none;background:#ea580c;color:#fff;font-size:11px;font-weight:800;cursor:pointer;">저장·적용</button>' +
          '</div>' +
        '</div>' +
      '</details>';

    if (!hasSig) {
      box.style.cssText = 'margin:0 0 10px;padding:9px 11px;border-radius:11px;background:linear-gradient(135deg,#f0fdf4,#f8fafc);border:1px solid #bbf7d0;color:#166534;';
      box.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
          '<div style="font-size:12px;font-weight:800;">🟢 매도·익절 레이더: 과열·초과 종목 없음 <span style="font-size:10.5px;font-weight:600;color:#15803d;">(보유·분할매수 유지)</span></div>' +
          (ev.savedAt ? '<span style="font-size:10px;color:#64748b;">RSI 스캔 ' + ev.savedAt + '</span>' : '') +
        '</div>' + cfgDrawerHtml;
    } else {
      box.style.cssText = 'margin:0 0 12px;padding:11px;border-radius:12px;background:linear-gradient(145deg,#fff7ed,#fef2f2);border:1.5px solid #fb923c;color:#7c2d12;';
      var cardsHtml = sigs.map(function(sg) {
        var subLine = sg.type === 'BUCKET_OVER_130'
          ? (sg.subTargetName ? '우선 축소 후보: <b>' + sg.subTargetName + '</b> ' + (sg.recSellQty > 0 ? '(' + sg.recSellQty + sg.unitLbl + ')' : '') : '')
          : ('보유 ' + sg.qty + sg.unitLbl + ' 중 <b>' + sg.recSellQty + sg.unitLbl + ' 부분익절 권장</b> (약 ' + fmtWon(sg.estProceedsKrw) + ')' +
             (sg.ma20DispPct !== null ? ' · 20일선 이격 ' + (sg.ma20DispPct >= 0 ? '+' : '') + sg.ma20DispPct.toFixed(1) + '%' : ''));

        return '<div style="margin-top:7px;padding:9px 10px;border-radius:10px;background:#ffffff;border:1px solid #fed7aa;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<div style="flex:1 1 185px;">' +
            '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
              '<span style="font-size:12.6px;font-weight:900;color:#0f172a;">' + String(sg.name).replace(/</g, '&lt;') + '</span>' +
              (sg.account ? '<span style="font-size:10px;padding:1px 6px;border-radius:5px;background:#ffedd5;color:#9a3412;font-weight:800;">' + sg.account + '</span>' : '') +
            '</div>' +
            '<div style="font-size:11.5px;font-weight:800;color:#dc2626;margin-top:2px;">' + sg.headline + '</div>' +
            '<div style="font-size:11px;color:#334155;margin-top:2px;">' + subLine + '</div>' +
            (sg.taxHint ? '<div style="font-size:10.5px;color:#0369a1;margin-top:2px;font-weight:600;">💡 ' + sg.taxHint + '</div>' : '') +
          '</div>' +
          (sg.holdingId && sg.recSellQty > 0
            ? '<button type="button" class="v561-pub-jump-sell" data-hid="' + sg.holdingId + '" data-qty="' + sg.recSellQty + '" data-price="' + sg.unitPrice + '" style="background:linear-gradient(135deg,#ea580c,#dc2626);color:#fff;border:none;border-radius:8px;padding:7px 10px;font-size:11.5px;font-weight:800;cursor:pointer;white-space:nowrap;">매도탭 채우기 ↗</button>'
            : '') +
        '</div>';
      }).join('');

      box.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
          '<div style="font-size:13px;font-weight:900;color:#c2410c;">🚨 매도·부분익절 타이밍 포착 (' + sigs.length + '건)</div>' +
          (ev.savedAt ? '<span style="font-size:10.5px;color:#9a3412;font-weight:700;">📡 기준 ' + ev.savedAt + '</span>' : '') +
        '</div>' + cardsHtml + cfgDrawerHtml;
    }

    Array.prototype.forEach.call(box.querySelectorAll('.v561-pub-jump-sell'), function(btn) {
      btn.addEventListener('click', function() {
        jumpToTradeTabOrder('SELL', btn.getAttribute('data-hid'), Number(btn.getAttribute('data-qty')), Number(btn.getAttribute('data-price')));
      });
    });

    var saveBtn = document.getElementById('v561PubBtnSaveCfg');
    if (saveBtn) {
      saveBtn.addEventListener('click', function() {
        saveSellRadarCfg({
          enableRsiOverheat: document.getElementById('v561PubChkRsi').checked,
          rsiCut: Number(document.getElementById('v561PubInpRsiCut').value) || 75,
          levEarlyBonus: document.getElementById('v561PubChkLev').checked,
          enableProfitTarget: document.getElementById('v561PubChkProfit').checked,
          profitTargetPct: Number(document.getElementById('v561PubInpProfitPct').value) || 40,
          enableBucket130: document.getElementById('v561PubChkBkt130').checked,
          trimRatioPct: Number(document.getElementById('v561PubInpTrimRatio').value) || 20
        });
        window.renderPublicSellRadarV561();
        window.renderPublicDailyActionCardV561();
        if (typeof showToast === 'function') showToast('매도·익절 레이더 기준이 저장되었습니다', true);
      });
    }

    var refBtn = document.getElementById('v561PubBtnScanRsi');
    if (refBtn) {
      refBtn.addEventListener('click', async function() {
        refBtn.disabled = true;
        refBtn.textContent = '⏳ 스캔 중...';
        await refreshHeldRsiMetrics(true);
        window.renderPublicSellRadarV561();
        window.renderPublicDailyActionCardV561();
      });
    }
  };

  function bootPublicRadar() {
    window.renderPublicSellRadarV561();
    window.renderPublicDailyActionCardV561();

    var bInp = document.getElementById('todayBudget') || document.getElementById('budgetInput');
    if (bInp && !bInp._v561PubBound) {
      bInp._v561PubBound = true;
      bInp.addEventListener('input', function() {
        window.renderPublicDailyActionCardV561();
      });
    }

    if (typeof window.renderAll === 'function' && !window.renderAll._v561PubWrapped) {
      var _origRender = window.renderAll;
      window.renderAll = function() {
        var r = _origRender.apply(this, arguments);
        try {
          window.renderPublicSellRadarV561();
          window.renderPublicDailyActionCardV561();
        } catch (_e) {}
        return r;
      };
      window.renderAll._v561PubWrapped = true;
    }

    if (typeof window.syncMarketData === 'function' && !window.syncMarketData._v561PubWrapped) {
      var _origSync = window.syncMarketData;
      window.syncMarketData = async function() {
        var r = await _origSync.apply(this, arguments);
        try {
          await refreshHeldRsiMetrics(true);
          window.renderPublicSellRadarV561();
          window.renderPublicDailyActionCardV561();
        } catch (_e) {}
        return r;
      };
      window.syncMarketData._v561PubWrapped = true;
    }

    setTimeout(async function() {
      await refreshHeldRsiMetrics(false);
      window.renderPublicSellRadarV561();
      window.renderPublicDailyActionCardV561();
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() { setTimeout(bootPublicRadar, 50); });
  } else {
    setTimeout(bootPublicRadar, 50);
  }
})();
