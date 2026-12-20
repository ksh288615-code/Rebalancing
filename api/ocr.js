export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      ok: false,
      error: 'Vercel 환경변수에 GEMINI_API_KEY가 설정되어 있지 않습니다. Google AI Studio에서 키를 발급받아 등록해 주세요.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const rawBase64 = String(body.imageBase64 || '').trim();
    const mimeType = String(body.mimeType || 'image/jpeg').trim() || 'image/jpeg';
    if (!rawBase64) {
      return res.status(400).json({ ok: false, error: '분석할 이미지가 없습니다.' });
    }

    const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    if (cleanBase64.length > 8 * 1024 * 1024) {
      return res.status(413).json({
        ok: false,
        error: '이미지 용량이 너무 큽니다(최대 6MB). 잔고 영역만 캡처해 다시 시도해 주세요.'
      });
    }

    const promptText = [
      '이 이미지는 한국 또는 미국 주식 증권사(NH투자증권, 나무, 토스증권, 키움, 미래에셋, 삼성증권, 한국투자증권, KB증권 등)의 계좌 잔고/보유종목 스크린샷입니다.',
      '화면에 보이는 보유 종목(주식, ETF, KRX 금현물 등)과 예수금/현금(있을 경우)을 추출해서 반드시 아래 JSON 형식으로만 응답하세요.',
      '규칙:',
      '1. 총평가액, 총매입금액, 총손익 같은 합계 행은 제외하고 개별 보유 종목만 추출하세요.',
      '2. name: 화면에 표시된 종목명 (예: "삼성전자", "SCHD", "QLD", "ACE KRX금현물", "원화 현금").',
      '3. symbol: 알고 있는 티커 또는 6자리 한국 종목코드가 확실하면 기입하고, 확실하지 않으면 빈 문자열 ""로 두세요. 원화 예수금은 "CASH_KRW", 달러 예수금은 "CASH_USD", KRX 금현물은 "GOLD".',
      '4. qty: 보유 수량(숫자만, 쉼표 제거, 소수점 허용). 현금이면 금액 자체를 qty에 넣으세요.',
      '5. avgBuyPrice: 매수 평단가(평균단가/매입단가, 숫자만, 쉼표 제거). 화면에 평단가가 없고 현재가만 있으면 현재가를 넣고, 현금이면 1을 넣으세요.',
      '6. currency: 원화 종목이면 "KRW", 달러($) 종목이면 "USD".',
      '응답 JSON 스키마: {"items":[{"name":"string","symbol":"string","qty":0,"avgBuyPrice":0,"currency":"KRW"}]}'
    ].join('\n');

    const payload = {
      contents: [
        {
          parts: [
            { text: promptText },
            { inline_data: { mime_type: mimeType, data: cleanBase64 } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    };

    const models = ['gemini-3-flash-preview', 'gemini-flash-latest', 'gemini-2.5-flash'];
    let lastErr = 'AI 분석 요청 실패';
    let parsedJson = null;

    for (let i = 0; i < models.length; i++) {
      const endpoint =
        'https://generativelanguage.googleapis.com/v1beta/models/' +
        models[i] +
        ':generateContent?key=' +
        encodeURIComponent(apiKey);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let apiRes;
      try {
        apiRes = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
      } catch (fetchErr) {
        lastErr = fetchErr && fetchErr.name === 'AbortError'
          ? 'AI 이미지 분석 응답 시간이 초과되었습니다.'
          : 'AI 서버 네트워크 요청 실패';
        continue;
      } finally {
        clearTimeout(timer);
      }

      if (!apiRes.ok) {
        const errText = await apiRes.text().catch(() => '');
        lastErr = 'Gemini API 오류 (' + apiRes.status + '): ' + errText.slice(0, 140);
        continue;
      }

      const data = await apiRes.json().catch(() => null);
      const textOut =
        data &&
        data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        data.candidates[0].content.parts &&
        data.candidates[0].content.parts[0] &&
        data.candidates[0].content.parts[0].text;

      if (!textOut) {
        lastErr = 'AI 응답에서 텍스트를 찾지 못했습니다.';
        continue;
      }

      const cleanedText = String(textOut)
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      try {
        const candidateJson = JSON.parse(cleanedText);
        if (candidateJson && Array.isArray(candidateJson.items)) {
          parsedJson = candidateJson;
          break;
        }
        lastErr = 'AI 응답 JSON에 items 배열이 없습니다.';
      } catch (parseErr) {
        lastErr = 'AI 응답 JSON 파싱 오류';
      }
    }

    if (!parsedJson || !Array.isArray(parsedJson.items)) {
      return res.status(500).json({ ok: false, error: lastErr });
    }

    const items = parsedJson.items
      .map((it) => {
        if (!it || typeof it !== 'object') return null;
        const name = String(it.name || '').trim();
        const symbol = String(it.symbol || '').trim().toUpperCase();
        const qty = Number(String(it.qty != null ? it.qty : 0).replace(/[^0-9.-]/g, ''));
        const avgBuyPrice = Number(String(it.avgBuyPrice != null ? it.avgBuyPrice : 0).replace(/[^0-9.-]/g, ''));
        const currency = String(it.currency || 'KRW').toUpperCase() === 'USD' ? 'USD' : 'KRW';
        if (!name && !symbol) return null;
        if (!isFinite(qty) || qty <= 0) return null;
        return {
          name: name || symbol,
          symbol,
          qty: Number(qty.toFixed(6)),
          avgBuyPrice: isFinite(avgBuyPrice) && avgBuyPrice > 0 ? Number(avgBuyPrice.toFixed(4)) : 0,
          currency
        };
      })
      .filter(Boolean);

    return res.status(200).json({ ok: true, items });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : '이미지 분석 중 오류가 발생했습니다.'
    });
  }
}
