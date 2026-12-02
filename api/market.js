export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  const symbols = {
    GOLD_PROXY: 'GLD',
    SCHD_PROXY: 'SCHD',
    GPIQ: 'GPIQ',
    QLD: 'QLD',
    QQQM: 'QQQM',
    SOL_SCHD: '452360.KS',
    TIGER_CC: '441680.KS',
    KRX_GOLD: '411060.KS',
    USDKRW: 'KRW=X',
    NQ_FUT: 'NQ=F',
    YM_FUT: 'YM=F',
    GC_FUT: 'GC=F'
  };

  async function fetchYahoo(symbol) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d&includePrePost=true`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    const result = data?.chart?.result?.[0];
    if (!result) throw new Error('No result');
    const closesRaw = result.indicators?.quote?.[0]?.close || [];
    const closes = closesRaw.filter((v) => typeof v === 'number' && !isNaN(v));
    const meta = result.meta || {};
    const regPrice = meta.regularMarketPrice;
    const prePrice = meta.preMarketPrice;
    const postPrice = meta.postMarketPrice;
    const prevClose = meta.chartPreviousClose || meta.previousClose || (closes.length >= 2 ? closes[closes.length - 2] : closes[closes.length - 1]);
    const lastPrice = typeof regPrice === 'number' && regPrice > 0
      ? regPrice
      : (closes.length ? closes[closes.length - 1] : prevClose);

    return {
      closes,
      lastPrice,
      prePrice: typeof prePrice === 'number' && prePrice > 0 ? prePrice : null,
      postPrice: typeof postPrice === 'number' && postPrice > 0 ? postPrice : null,
      prevClose,
      marketState: meta.marketState || ''
    };
  }

  async function fetchNaverPrice(code) {
    const url = `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) throw new Error(`Naver HTTP ${r.status}`);
    const data = await r.json();
    const row = data?.datas?.[0];
    const raw = row?.closePrice || row?.nv;
    if (!

        
