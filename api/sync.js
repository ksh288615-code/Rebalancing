import crypto from 'crypto';

const MEMORY_STORE = globalThis.__QUANT_SYNC_STORE__ || (globalThis.__QUANT_SYNC_STORE__ = new Map());

function hashSyncKey(rawKey) {
  return crypto.createHash('sha256').update(String(rawKey || '').trim()).digest('hex');
}

function isValidKey(rawKey) {
  const k = String(rawKey || '').trim();
  return k.length >= 8 && k.length <= 200;
}

function getPayloadSignature(obj) {
  if (!obj || typeof obj !== 'object') return '';
  const clone = Object.assign({}, obj);
  delete clone.updatedAt;
  delete clone.syncedAt;
  try {
    return JSON.stringify(clone);
  } catch (e) {
    return '';
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readFromSupabase(keyHash) {
  const baseUrl = process.env.SUPABASE_URL;
  const apiKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!baseUrl || !apiKey) return null;

  const endpoint = baseUrl.replace(/\/+$/, '') + '/rest/v1/portfolio_syncs?key_hash=eq.' + encodeURIComponent(keyHash) + '&select=payload,updated_at&limit=1';
  const res = await fetchWithTimeout(endpoint, {
    headers: {
      apikey: apiKey,
      Authorization: 'Bearer ' + apiKey,
      Accept: 'application/json'
    }
  });
  if (!res.ok) throw new Error('Supabase GET ' + res.status);
  const rows = await res.json();
  if (!Array.isArray(rows) || !rows.length) return null;
  const row = rows[0];
  const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
  return {
    payload,
    updatedAt: row.updated_at || (payload && payload.syncedAt) || null
  };
}

async function writeToSupabase(keyHash, payload, updatedAt) {
  const baseUrl = process.env.SUPABASE_URL;
  const apiKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!baseUrl || !apiKey) return false;

  const endpoint = baseUrl.replace(/\/+$/, '') + '/rest/v1/portfolio_syncs?on_conflict=key_hash';
  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      apikey: apiKey,
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation'
    },
    body: JSON.stringify([
      {
        key_hash: keyHash,
        payload,
        updated_at: updatedAt
      }
    ])
  });
  if (!res.ok) throw new Error('Supabase POST ' + res.status);
  return true;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    if (req.method === 'GET') {
      const urlObj = new URL(req.url, 'http://localhost');
      const rawKey = (urlObj.searchParams.get('key') || '').trim();
      if (!isValidKey(rawKey)) {
        return res.status(400).json({ ok: false, error: '전용 키(8자 이상)를 입력해 주세요.' });
      }
      const keyHash = hashSyncKey(rawKey);
      const sbData = await readFromSupabase(keyHash);
      if (sbData && sbData.payload) {
        return res.status(200).json({
          ok: true,
          storage: 'supabase',
          updatedAt: sbData.updatedAt,
          payload: sbData.payload
        });
      }

      const memItem = MEMORY_STORE.get(keyHash);
      if (!memItem) {
        return res.status(404).json({ ok: false, error: '해당 전용 키로 저장된 데이터가 없습니다.' });
      }
      return res.status(200).json({
        ok: true,
        storage: 'memory',
        updatedAt: memItem.updatedAt,
        payload: memItem.payload
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const rawKey = String(body.key || '').trim();
      if (!isValidKey(rawKey)) {
        return res.status(400).json({ ok: false, error: '전용 키(8자 이상)를 입력해 주세요.' });
      }
      if (!body.payload || typeof body.payload !== 'object') {
        return res.status(400).json({ ok: false, error: '동기화할 포트폴리오 데이터가 없습니다.' });
      }

      const keyHash = hashSyncKey(rawKey);
      const forceOverwrite = !!body.forceOverwrite;
      const baseUpdatedAt = String(body.baseUpdatedAt || '').trim();

      if (!forceOverwrite) {
        const sbExisting = await readFromSupabase(keyHash);
        const existing = (sbExisting && sbExisting.payload)
          ? { payload: sbExisting.payload, updatedAt: sbExisting.updatedAt, storage: 'supabase' }
          : (MEMORY_STORE.get(keyHash) ? Object.assign({ storage: 'memory' }, MEMORY_STORE.get(keyHash)) : null);

        if (existing && existing.payload) {
          const existingMs = Date.parse(String(existing.updatedAt || '')) || 0;
          const baseMs = Date.parse(baseUpdatedAt) || 0;
          const isDifferent = getPayloadSignature(existing.payload) !== getPayloadSignature(body.payload);
          if (isDifferent && existingMs > 0 && (baseMs === 0 || existingMs > baseMs + 1000)) {
            return res.status(409).json({
              ok: false,
              conflict: true,
              storage: existing.storage,
              updatedAt: existing.updatedAt,
              payload: existing.payload,
              error: '다른 기기에서 먼저 저장한 최신 클라우드 데이터가 존재합니다.'
            });
          }
        }
      }

      const updatedAt = body.updatedAt || new Date().toISOString();
      const cleanPayload = Object.assign({}, body.payload, { syncedAt: updatedAt });

      const wroteSb = await writeToSupabase(keyHash, cleanPayload, updatedAt);
      MEMORY_STORE.set(keyHash, { payload: cleanPayload, updatedAt });

      return res.status(200).json({
        ok: true,
        storage: wroteSb ? 'supabase' : 'memory',
        updatedAt
      });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err && err.message ? err.message : '동기화 서버 오류' });
  }
}
