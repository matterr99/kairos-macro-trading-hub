/**
 * Kairos Global Research — Unified Cloudflare Worker
 *
 * Provides:
 *  - GET  /health                    -> Worker, KV, Sync Token & FRED API readiness
 *  - GET  /api/rates                 -> Keyless BIS official G10 policy rates + optional FRED overlay
 *  - GET  /api/fx-rates              -> Live USD FX conversion rates (Frankfurter)
 *  - GET  /api/intermarket           -> Live 6-series FRED yields, VIX, WTI & Broad USD
 *  - GET  /api/fred?series_id=...    -> Allowlisted FRED series proxy (descending, 60m cache)
 *  - GET  /api/weekly-calendar       -> ForexFactory weekly calendar feed normalized for Kairos
 *  - GET  /api/state                 -> Pull synced Kairos workspace snapshot from KV (auth required)
 *  - PUT  /api/state                 -> Push Kairos workspace snapshot to KV with conflict check (auth required)
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'https://matterr99.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const ALLOWED_FRED_SERIES = new Set([
  'DFEDTARU',
  'DFF',
  'FEDFUNDS',
  'ECBDFR',
  'IRSTCB01EZM156N',
  'IRSTCB01GBM156N',
  'IUDSOIA',
  'IRSTCB01AUM156N',
  'IRSTCB01CAM156N',
  'IRSTCB01NZM156N',
  'IRSTCB01JPM156N',
  'INTDSRJPM193N',
  'IRSTCB01CHM156N',
  // Intermarket & Bond Yields
  'DGS2',
  'DGS10',
  'T10Y2Y',
  'VIXCLS',
  'DCOILWTICO',
  'DTWEXBGS',
]);

const INTERMARKET_SERIES_IDS = ['DGS2', 'DGS10', 'T10Y2Y', 'VIXCLS', 'DCOILWTICO', 'DTWEXBGS'];

const BIS_TO_BANK = {
  US: 'FED',
  XM: 'ECB',
  GB: 'BOE',
  AU: 'RBA',
  CA: 'BOC',
  NZ: 'RBNZ',
  JP: 'BOJ',
  CH: 'SNB',
};

const FRED_PRIMARY_BY_BANK = {
  FED: 'DFEDTARU',
  ECB: 'ECBDFR',
};

const ALLOWED_SYNC_KEYS = new Set([
  'kairos_macro_engine_state_v16',
  'forex_dashboard_data_v3',
  'forex_dashboard_prev_totals_v1',
  'forex_dashboard_last_updated_v1',
  'forex_dashboard_recent_changes_v1',
  'kairos_sentiment_definer_data',
  'kairos_pair_checklist_v1',
  'central_bank_terminal_v2',
  'kairos_cb_implied_overrides_v1',
  'kairos_risk_calc_prefs_v1',
  'kairos_consensus_evals_v1',
  'kairos_cme_consensus_v1',
]);

const KV_STATE_KEY = 'kairos_workspace_state_v1';
const KV_BIS_RATES_LKG_KEY = 'kairos_bis_rates_lkg_v1';
const MAX_OBSERVATION_AGE_DAYS = 90;
const MAX_STATE_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const CACHE_TTL_RATES_MS = 15 * 60 * 1000; // 15 minutes
const CACHE_TTL_DEGRADED_MS = 2 * 60 * 1000; // 2 minutes when BIS is degraded
const CACHE_TTL_INTERMARKET_MS = 5 * 60 * 1000; // 5 minutes
const CACHE_TTL_CALENDAR_MS = 15 * 60 * 1000; // 15 minutes

function isFreshObservationDate(dateStr, maxAgeDays = MAX_OBSERVATION_AGE_DAYS) {
  const clean = String(dateStr || '').trim();
  let obsMs = 0;
  const full = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (full) {
    obsMs = Date.UTC(Number(full[1]), Number(full[2]) - 1, Number(full[3]));
  } else {
    const month = clean.match(/^(\d{4})-(\d{2})/);
    if (month) {
      obsMs = Date.UTC(Number(month[1]), Number(month[2]), 0);
    }
  }
  if (!obsMs || !Number.isFinite(obsMs)) return false;
  const now = Date.now();
  return now - obsMs <= maxAgeDays * 86400000 && obsMs <= now + 7 * 86400000;
}

const YAHOO_INTERMARKET_MAP = {
  DGS10: '^TNX',
  VIXCLS: '^VIX',
  DCOILWTICO: 'CL=F',
  DTWEXBGS: 'DX-Y.NYB',
};

// Per-isolate memory cache + safe Cache API fallback
const memCache = new Map();
const refreshCooldowns = new Map();
const REFRESH_COOLDOWN_MS = 30 * 1000; // 30s cooldown for unauthenticated ?refresh=1
let lastBisLkgHash = '';
let lastBisLkgSavedMs = 0;

function allowRefreshBypass(endpointKey) {
  const now = Date.now();
  const last = refreshCooldowns.get(endpointKey) || 0;
  if (now - last < REFRESH_COOLDOWN_MS) {
    return false;
  }
  refreshCooldowns.set(endpointKey, now);
  return true;
}

function getMemCache(key) {
  const hit = memCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memCache.delete(key);
    return null;
  }
  return hit.value;
}

function setMemCache(key, value, ttlMs) {
  memCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function getHybridCache(cacheKeyUrl) {
  const mem = getMemCache(cacheKeyUrl);
  if (mem) return mem;

  try {
    if (typeof caches !== 'undefined' && caches.default) {
      const match = await caches.default.match(new Request(cacheKeyUrl));
      if (match) {
        const data = await match.json();
        return data;
      }
    }
  } catch {
    // Cache API unavailable in non-custom-domain or test contexts
  }
  return null;
}

async function setHybridCache(cacheKeyUrl, data, ttlMs, ctx) {
  setMemCache(cacheKeyUrl, data, ttlMs);
  try {
    if (typeof caches !== 'undefined' && caches.default) {
      const ttlSec = Math.max(1, Math.floor(ttlMs / 1000));
      const cacheRes = new Response(JSON.stringify(data), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttlSec}`,
        },
      });
      const putPromise = caches.default.put(new Request(cacheKeyUrl), cacheRes);
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    }
  } catch {
    // Safe no-op if caches.default is unavailable
  }
}

function getAllowedOrigins(env) {
  const extra = String((env && env.ALLOWED_ORIGINS) || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function buildCorsHeaders(origin, allowedOrigins) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Kairos-Sync-Token',
  };
  if (origin && allowedOrigins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  return headers;
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function constantTimeEqual(a, b) {
  const encoder = new TextEncoder();
  const bytesA = encoder.encode(String(a || ''));
  const bytesB = encoder.encode(String(b || ''));
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < bytesA.length ? bytesA[i] : 0;
    const byteB = i < bytesB.length ? bytesB[i] : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

function checkSyncAuth(request, env) {
  const expected = env && env.SYNC_TOKEN ? String(env.SYNC_TOKEN) : '';
  if (!expected) {
    return {
      ok: false,
      status: 503,
      error: 'SYNC_TOKEN secret is not configured on Cloudflare Worker.',
    };
  }
  const provided = request.headers.get('X-Kairos-Sync-Token') || '';
  if (!provided || !constantTimeEqual(provided, expected)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or missing X-Kairos-Sync-Token.',
    };
  }
  return { ok: true };
}

async function fetchFredSeries(seriesId, env, ctx) {
  const apiKey = env && env.FRED_API_KEY ? String(env.FRED_API_KEY) : '';
  if (!apiKey) {
    const err = new Error('FRED_API_KEY secret is not configured on Cloudflare Worker.');
    err.status = 503;
    throw err;
  }

  const cacheKey = `https://kairos-cache.internal/fred/${encodeURIComponent(seriesId)}`;
  const cached = await getHybridCache(cacheKey);
  if (cached) return cached;

  const url =
    `https://api.stlouisfed.org/fred/series/observations` +
    `?series_id=${encodeURIComponent(seriesId)}` +
    `&api_key=${encodeURIComponent(apiKey)}` +
    `&file_type=json&sort_order=desc&limit=10`;

  const resp = await fetch(url, { headers: { Accept: 'application/json' } });
  const data = await resp.json();
  if (!resp.ok || data.error_message) {
    const err = new Error(data.error_message || `FRED HTTP ${resp.status}`);
    err.status = 502;
    throw err;
  }

  await setHybridCache(cacheKey, data, CACHE_TTL_RATES_MS, ctx);
  return data;
}

async function parseBisSdmxRates(url) {
  const resp = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!resp.ok) {
    throw new Error(`BIS API HTTP ${resp.status}`);
  }
  const json = await resp.json();
  const payload = json.data || json;
  const dataSet = payload.dataSets && payload.dataSets[0];
  const structure = payload.structure || (json.meta && json.meta.structure);
  if (!dataSet || !dataSet.series || !structure) {
    throw new Error('Unexpected BIS SDMX-JSON structure');
  }

  const seriesDims = (structure.dimensions && structure.dimensions.series) || [];
  const obsDims = (structure.dimensions && structure.dimensions.observation) || [];
  const refAreaDimIdx = seriesDims.findIndex((d) => d.id === 'REF_AREA');
  const timeValues = (obsDims[0] && obsDims[0].values) || [];

  const rates = {};
  for (const [seriesKey, seriesObj] of Object.entries(dataSet.series)) {
    const keyParts = seriesKey.split(':').map((n) => parseInt(n, 10));
    const areaValIdx = refAreaDimIdx >= 0 ? keyParts[refAreaDimIdx] : -1;
    const areaCode =
      areaValIdx >= 0 &&
      seriesDims[refAreaDimIdx] &&
      seriesDims[refAreaDimIdx].values &&
      seriesDims[refAreaDimIdx].values[areaValIdx] &&
      seriesDims[refAreaDimIdx].values[areaValIdx].id;
    const bankCode = areaCode ? BIS_TO_BANK[areaCode] : null;
    if (!bankCode || !seriesObj.observations) continue;

    const entries = Object.entries(seriesObj.observations)
      .map(([obsIdxStr, obsArr]) => {
        const obsIdx = parseInt(obsIdxStr, 10);
        const dateLabel = (timeValues[obsIdx] && (timeValues[obsIdx].id || timeValues[obsIdx].name)) || '';
        const val = Array.isArray(obsArr) ? Number(obsArr[0]) : Number(obsArr);
        return { date: dateLabel, value: val };
      })
      .filter((item) => item.date && Number.isFinite(item.value))
      .sort((a, b) => b.date.localeCompare(a.date));

    if (entries.length > 0) {
      rates[bankCode] = {
        rate: Number(entries[0].value.toFixed(4)),
        previousRate: entries[1] ? Number(entries[1].value.toFixed(4)) : null,
        date: entries[0].date,
        previousDate: entries[1] ? entries[1].date : null,
        source: 'BIS_WS_CBPOL',
        history: [...entries].reverse().map((e) => ({
          date: e.date,
          rate: Number(e.value.toFixed(4)),
        })),
      };
    }
  }
  return rates;
}

async function fetchBisPolicyRates(ctx, bypassCache = false) {
  const cacheKey = 'https://kairos-cache.internal/bis/ws_cbpol_24m_daily';
  if (!bypassCache) {
    const cached = await getHybridCache(cacheKey);
    if (cached) return cached;
  }

  const monthlyUrl =
    'https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/M.US+XM+GB+AU+CA+NZ+JP+CH?lastNObservations=24&format=sdmx-json';
  const dailyUrl =
    'https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/D.US+XM+GB+AU+CA+NZ+JP+CH?lastNObservations=10&format=sdmx-json';

  const [monthlyResult, dailyResult] = await Promise.allSettled([
    parseBisSdmxRates(monthlyUrl),
    parseBisSdmxRates(dailyUrl),
  ]);

  const rates = monthlyResult.status === 'fulfilled' ? monthlyResult.value : {};
  const dailyRates = dailyResult.status === 'fulfilled' ? dailyResult.value : {};

  if (Object.keys(rates).length === 0 && Object.keys(dailyRates).length === 0) {
    throw new Error('Unable to fetch BIS monthly or daily policy rates');
  }

  // Overlay newer daily BIS observations onto monthly 24M history
  for (const [bankCode, daily] of Object.entries(dailyRates)) {
    const existing = rates[bankCode];
    if (!existing || daily.date >= existing.date) {
      let nextHistory = existing && Array.isArray(existing.history) ? [...existing.history] : [...daily.history];
      if (existing && nextHistory.length > 0) {
        const monthKey = daily.date.slice(0, 7);
        const lastIdx = nextHistory.length - 1;
        if (nextHistory[lastIdx] && String(nextHistory[lastIdx].date).slice(0, 7) === monthKey) {
          nextHistory[lastIdx] = { date: daily.date, rate: daily.rate };
        } else {
          nextHistory.push({ date: daily.date, rate: daily.rate });
          if (nextHistory.length > 24) {
            nextHistory = nextHistory.slice(nextHistory.length - 24);
          }
        }
      }
      rates[bankCode] = {
        rate: daily.rate,
        previousRate:
          daily.previousRate !== null && daily.previousRate !== daily.rate
            ? daily.previousRate
            : existing && existing.previousRate !== undefined
            ? existing.previousRate
            : daily.previousRate,
        date: daily.date,
        previousDate:
          daily.previousRate !== null && daily.previousRate !== daily.rate
            ? daily.previousDate
            : existing && existing.previousDate !== undefined
            ? existing.previousDate
            : daily.previousDate,
        source: 'BIS_WS_CBPOL_D',
        history: nextHistory,
      };
    }
  }

  await setHybridCache(cacheKey, rates, CACHE_TTL_RATES_MS, ctx);
  return rates;
}

async function handleRates(env, ctx, bypassCache = false) {
  const cacheKey = 'https://kairos-cache.internal/rates/combined_24m';
  if (!bypassCache) {
    const cached = await getHybridCache(cacheKey);
    if (cached) return { status: 200, body: cached };
  }

  const rates = {};
  let bisStatus = 'live';
  let bisLkgSavedAt = null;

  try {
    const bisRates = await fetchBisPolicyRates(ctx, bypassCache);
    if (bisRates && Object.keys(bisRates).length > 0) {
      Object.assign(rates, bisRates);
      if (env && env.KAIROS_STATE) {
        try {
          const ratesHash = JSON.stringify(bisRates);
          const nowMs = Date.now();
          if (ratesHash !== lastBisLkgHash || nowMs - lastBisLkgSavedMs > 6 * 60 * 60 * 1000) {
            lastBisLkgHash = ratesHash;
            lastBisLkgSavedMs = nowMs;
            const lkgPayload = JSON.stringify({
              rates: bisRates,
              savedAt: new Date().toISOString(),
            });
            const putPromise = env.KAIROS_STATE.put(KV_BIS_RATES_LKG_KEY, lkgPayload);
            if (ctx && typeof ctx.waitUntil === 'function') {
              ctx.waitUntil(putPromise);
            } else {
              await putPromise;
            }
          }
        } catch (kvErr) {
          console.warn('KV BIS LKG save failed:', kvErr && kvErr.message ? kvErr.message : kvErr);
        }
      }
    } else {
      throw new Error('BIS returned empty rates');
    }
  } catch (err) {
    console.warn('BIS fetch failed:', err && err.message ? err.message : err);
    let restored = false;
    if (env && env.KAIROS_STATE) {
      try {
        const rawLkg = await env.KAIROS_STATE.get(KV_BIS_RATES_LKG_KEY);
        if (rawLkg) {
          const lkg = JSON.parse(rawLkg);
          if (lkg && lkg.rates && Object.keys(lkg.rates).length > 0) {
            Object.assign(rates, lkg.rates);
            bisStatus = 'kv-fallback';
            bisLkgSavedAt = lkg.savedAt || null;
            restored = true;
          }
        }
      } catch (kvErr) {
        console.warn('KV BIS LKG read failed:', kvErr && kvErr.message ? kvErr.message : kvErr);
      }
    }
    if (!restored) {
      bisStatus = 'unavailable';
    }
  }

  if (env && env.FRED_API_KEY) {
    await Promise.all(
      Object.entries(FRED_PRIMARY_BY_BANK).map(async ([bankCode, seriesId]) => {
        try {
          const fred = await fetchFredSeries(seriesId, env, ctx);
          const valid = (fred.observations || [])
            .filter((o) => o.value && o.value !== '.' && Number.isFinite(Number(o.value)))
            .sort((a, b) => b.date.localeCompare(a.date));
          if (valid.length > 0) {
            const fredDate = valid[0].date;
            if (!isFreshObservationDate(fredDate)) {
              return;
            }
            const fredRate = Number(parseFloat(valid[0].value).toFixed(4));
            const existing = rates[bankCode];
            const existingDate = (existing && existing.date) || '';
            const existingHistory =
              existing && Array.isArray(existing.history) ? [...existing.history] : [];

            if (!existing || fredDate >= existingDate) {
              let nextHistory;
              if (existingHistory.length > 0) {
                nextHistory = [...existingHistory];
                const monthKey = fredDate.slice(0, 7);
                const lastIdx = nextHistory.length - 1;
                if (nextHistory[lastIdx] && String(nextHistory[lastIdx].date).slice(0, 7) === monthKey) {
                  nextHistory[lastIdx] = { date: fredDate, rate: fredRate };
                } else {
                  nextHistory.push({ date: fredDate, rate: fredRate });
                  if (nextHistory.length > 24) {
                    nextHistory = nextHistory.slice(nextHistory.length - 24);
                  }
                }
              } else {
                nextHistory = [...valid].reverse().map((o) => ({
                  date: o.date,
                  rate: Number(parseFloat(o.value).toFixed(4)),
                }));
              }

              let prevRate = null;
              let prevDate = null;
              if (existing) {
                if (fredRate !== existing.rate) {
                  prevRate = existing.rate;
                  prevDate = existing.date || null;
                } else {
                  prevRate = existing.previousRate !== undefined ? existing.previousRate : null;
                  prevDate = existing.previousDate !== undefined ? existing.previousDate : null;
                }
              } else {
                const prevDistinct = valid.find(
                  (o) => Number(parseFloat(o.value).toFixed(4)) !== fredRate
                );
                const prevObs = prevDistinct || valid[1];
                if (prevObs !== undefined) {
                  prevRate = Number(parseFloat(prevObs.value).toFixed(4));
                  prevDate = prevObs.date;
                }
              }

              rates[bankCode] = {
                rate: fredRate,
                previousRate: prevRate,
                date: fredDate,
                previousDate: prevDate,
                source: `FRED:${seriesId}`,
                history: nextHistory,
              };
            }
          }
        } catch (err) {
          console.warn(`FRED overlay skipped for ${bankCode}:`, err && err.message ? err.message : err);
        }
      })
    );
  }

  if (Object.keys(rates).length === 0) {
    return { status: 502, body: { error: 'Unable to retrieve G10 rates from BIS or FRED.' } };
  }

  const payload = {
    rates,
    updatedAt: new Date().toISOString(),
    meta: {
      bisStatus,
      bisLkgSavedAt,
    },
  };
  const ttlMs = bisStatus === 'live' ? CACHE_TTL_RATES_MS : CACHE_TTL_DEGRADED_MS;
  await setHybridCache(cacheKey, payload, ttlMs, ctx);
  return { status: 200, body: payload };
}

async function handleFxRates(ctx) {
  const cacheKey = 'https://kairos-cache.internal/fx-rates/usd';
  const cached = await getHybridCache(cacheKey);
  if (cached) return { status: 200, body: cached };

  const resp = await fetch('https://api.frankfurter.dev/v1/latest?from=USD', {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    return { status: 502, body: { error: `Frankfurter FX API HTTP ${resp.status}` } };
  }
  const data = await resp.json();
  if (!data || !data.rates || typeof data.rates !== 'object') {
    return { status: 502, body: { error: 'Unexpected FX rates response' } };
  }

  const payload = {
    base: 'USD',
    date: data.date || new Date().toISOString().split('T')[0],
    rates: data.rates,
    updatedAt: new Date().toISOString(),
  };
  await setHybridCache(cacheKey, payload, CACHE_TTL_RATES_MS, ctx);
  return { status: 200, body: payload };
}

async function fetchYahooQuote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      Accept: 'application/json',
    },
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const result = data && data.chart && data.chart.result && data.chart.result[0];
  const meta = result && result.meta;
  if (!meta || typeof meta.regularMarketPrice !== 'number' || !Number.isFinite(meta.regularMarketPrice)) {
    return null;
  }

  const closes =
    (result.indicators &&
      result.indicators.quote &&
      result.indicators.quote[0] &&
      result.indicators.quote[0].close) ||
    [];
  const validCloses = closes.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const value = Number(meta.regularMarketPrice.toFixed(4));
  let prev = null;
  if (validCloses.length >= 2) {
    prev = Number(validCloses[validCloses.length - 2].toFixed(4));
  } else if (typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)) {
    prev = Number(meta.chartPreviousClose.toFixed(4));
  }
  const delta = prev !== null ? Number((value - prev).toFixed(4)) : null;
  const date = meta.regularMarketTime
    ? new Date(meta.regularMarketTime * 1000).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  return { value, prev, delta, date };
}

async function fetchCnbcUs2yQuote() {
  const url = 'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=US2Y&output=json';
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      Accept: 'application/json',
    },
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const q =
    data &&
    data.FormattedQuoteResult &&
    Array.isArray(data.FormattedQuoteResult.FormattedQuote) &&
    data.FormattedQuoteResult.FormattedQuote[0];
  if (!q || !q.last) return null;

  const parsePct = (raw) => {
    const n = parseFloat(String(raw || '').replace(/[^0-9.\-+]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const value = parsePct(q.last);
  if (value === null) return null;
  const prev = parsePct(q.previous_day_closing);
  const delta = prev !== null ? Number((value - prev).toFixed(4)) : parsePct(q.change);
  const date =
    typeof q.last_time === 'string' && q.last_time.length >= 10
      ? q.last_time.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  return {
    value: Number(value.toFixed(4)),
    prev: prev !== null ? Number(prev.toFixed(4)) : null,
    delta: delta !== null ? Number(delta.toFixed(4)) : null,
    date,
  };
}

async function handleIntermarket(env, ctx, bypassCache = false) {
  const cacheKey = 'https://kairos-cache.internal/intermarket/v2';
  if (!bypassCache) {
    const cached = await getHybridCache(cacheKey);
    if (cached) return { status: 200, body: cached };
  }

  const series = {};

  // 1. Fetch FRED series (if key is configured)
  if (env && env.FRED_API_KEY) {
    await Promise.all(
      INTERMARKET_SERIES_IDS.map(async (seriesId) => {
        try {
          const fred = await fetchFredSeries(seriesId, env, ctx);
          const valid = (fred.observations || [])
            .filter((o) => o.value && o.value !== '.' && Number.isFinite(Number(o.value)))
            .sort((a, b) => b.date.localeCompare(a.date));

          if (valid.length > 0) {
            const value = Number(parseFloat(valid[0].value).toFixed(4));
            const prev = valid.length > 1 ? Number(parseFloat(valid[1].value).toFixed(4)) : null;
            const delta = prev !== null ? Number((value - prev).toFixed(4)) : null;
            series[seriesId] = {
              value,
              prev,
              delta,
              date: valid[0].date,
            };
          }
        } catch (err) {
          console.warn(`Intermarket fetch skipped for ${seriesId}:`, err && err.message ? err.message : err);
        }
      })
    );
  }

  // 2. Overlay live intraday Yahoo Finance quotes + CNBC US2Y when fresher than FRED
  await Promise.all([
    ...Object.entries(YAHOO_INTERMARKET_MAP).map(async ([seriesId, yahooSymbol]) => {
      try {
        const quote = await fetchYahooQuote(yahooSymbol);
        if (!quote) return;
        const existing = series[seriesId];
        if (!existing || quote.date >= existing.date) {
          series[seriesId] = quote;
        }
      } catch (err) {
        console.warn(`Yahoo overlay skipped for ${seriesId}:`, err && err.message ? err.message : err);
      }
    }),
    (async () => {
      try {
        const us2y = await fetchCnbcUs2yQuote();
        if (!us2y) return;
        const existing = series.DGS2;
        if (!existing || us2y.date >= existing.date) {
          series.DGS2 = us2y;
        }
      } catch (err) {
        console.warn('CNBC US2Y overlay skipped:', err && err.message ? err.message : err);
      }
    })(),
  ]);

  // 3. Recompute live 10Y-2Y spread whenever DGS10 and DGS2 are fresher than FRED T10Y2Y
  if (series.DGS10 && series.DGS2) {
    const spreadDate = series.DGS10.date >= series.DGS2.date ? series.DGS10.date : series.DGS2.date;
    const existingSpread = series.T10Y2Y;
    if (!existingSpread || spreadDate >= existingSpread.date) {
      const value = Number((series.DGS10.value - series.DGS2.value).toFixed(4));
      const prev =
        series.DGS10.prev !== null && series.DGS2.prev !== null
          ? Number((series.DGS10.prev - series.DGS2.prev).toFixed(4))
          : existingSpread && existingSpread.prev !== undefined
          ? existingSpread.prev
          : null;
      const delta = prev !== null ? Number((value - prev).toFixed(4)) : null;
      series.T10Y2Y = {
        value,
        prev,
        delta,
        date: spreadDate,
      };
    }
  }

  if (Object.keys(series).length === 0) {
    return { status: 502, body: { error: 'Unable to retrieve intermarket data from FRED or Yahoo Finance.' } };
  }

  const payload = {
    series,
    updatedAt: new Date().toISOString(),
  };
  await setHybridCache(cacheKey, payload, CACHE_TTL_INTERMARKET_MS, ctx);
  return { status: 200, body: payload };
}

async function handleWeeklyCalendar(weekParam, ctx) {
  const week = weekParam === 'next' ? 'next' : 'this';
  const cacheKey = `https://kairos-cache.internal/weekly-calendar/${week}`;
  const cached = await getHybridCache(cacheKey);
  if (cached) return { status: 200, body: cached };

  const feedUrl =
    week === 'next'
      ? 'https://nfs.faireconomy.media/ff_calendar_nextweek.json'
      : 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

  const upstream = await fetch(feedUrl, {
    headers: {
      'User-Agent': 'KairosMacroHub/3.0',
      Accept: 'application/json',
    },
  });

  if (!upstream.ok) {
    return {
      status: upstream.status >= 400 ? upstream.status : 502,
      body: { error: `Upstream calendar feed returned HTTP ${upstream.status}` },
    };
  }

  const rawItems = await upstream.json();
  const headers = ['Date', 'Time', 'Cur.', 'Event', 'Imp.', 'Actual', 'Forecast', 'Previous'];
  const rows = [headers];

  for (const item of rawItems || []) {
    const iso = String((item && item.date) || '');
    let dateStr = '';
    let timeStr = '';
    if (iso.includes('T')) {
      const parts = iso.split('T');
      dateStr = parts[0];
      timeStr = (parts[1] || '').slice(0, 5);
    } else {
      dateStr = iso.slice(0, 10);
      timeStr = '00:00';
    }

    const rawCcy = String((item && item.country) || '').toUpperCase().trim();
    const ccy = rawCcy === 'CNY' ? 'CNH' : rawCcy;
    const impact = String((item && item.impact) || '');
    const eventTitle = String((item && item.title) || '').trim();
    const actual = String((item && item.actual) ?? '').trim();
    const forecast = String((item && item.forecast) ?? '').trim();
    const previous = String((item && item.previous) ?? '').trim();

    if (!eventTitle || !ccy) continue;
    rows.push([dateStr, timeStr, ccy, eventTitle, impact, actual, forecast, previous]);
  }

  const esc = (v) => {
    const str = String(v || '');
    const safe = /^[=@\t\r]/.test(str) || /^[+-](?![\d.])/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n');
  const payload = {
    week,
    count: rows.length - 1,
    fetchedAt: new Date().toISOString(),
    rows,
    csv,
  };

  await setHybridCache(cacheKey, payload, CACHE_TTL_CALENDAR_MS, ctx);
  return { status: 200, body: payload };
}

async function handleGetState(env) {
  if (!env || !env.KAIROS_STATE) {
    return { status: 503, body: { error: 'KAIROS_STATE KV namespace is not bound.' } };
  }
  const raw = await env.KAIROS_STATE.get(KV_STATE_KEY);
  if (!raw) {
    return { status: 200, body: { exists: false, snapshot: null } };
  }
  try {
    const snapshot = JSON.parse(raw);
    return { status: 200, body: { exists: true, snapshot } };
  } catch {
    return { status: 200, body: { exists: false, snapshot: null } };
  }
}

async function handlePutState(request, env) {
  if (!env || !env.KAIROS_STATE) {
    return { status: 503, body: { error: 'KAIROS_STATE KV namespace is not bound.' } };
  }

  const rawText = await request.text();
  const byteLen = new TextEncoder().encode(rawText).length;
  if (byteLen > MAX_STATE_BODY_BYTES) {
    return { status: 413, body: { error: 'Payload exceeds 2 MB limit.' } };
  }

  let body;
  try {
    body = rawText ? JSON.parse(rawText) : null;
  } catch {
    return { status: 400, body: { error: 'Invalid JSON payload.' } };
  }

  if (!body || typeof body !== 'object' || !body.keys || typeof body.keys !== 'object' || Array.isArray(body.keys)) {
    return { status: 400, body: { error: 'Payload must contain a valid "keys" object.' } };
  }

  const sanitizedKeys = {};
  for (const [k, v] of Object.entries(body.keys)) {
    if (!ALLOWED_SYNC_KEYS.has(k)) continue;
    if (v === null) {
      sanitizedKeys[k] = null;
    } else if (typeof v === 'string') {
      sanitizedKeys[k] = v;
    } else {
      return { status: 400, body: { error: `Invalid value type for key "${k}". Expected string or null.` } };
    }
  }

  let existingSnapshot = null;
  const existingRaw = await env.KAIROS_STATE.get(KV_STATE_KEY);
  if (existingRaw) {
    try {
      existingSnapshot = JSON.parse(existingRaw);
    } catch {
      existingSnapshot = null;
    }
  }

  const force = Boolean(body.force);
  const baseUpdatedAt = typeof body.baseUpdatedAt === 'number' ? body.baseUpdatedAt : 0;

  if (
    !force &&
    existingSnapshot &&
    typeof existingSnapshot.updatedAt === 'number' &&
    existingSnapshot.updatedAt > baseUpdatedAt
  ) {
    return {
      status: 409,
      body: {
        error: 'Cloud has newer data than this device.',
        conflict: true,
        snapshot: existingSnapshot,
      },
    };
  }

  const nextSnapshot = {
    updatedAt: Date.now(),
    deviceId: typeof body.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim().slice(0, 64) : 'unknown',
    keys: sanitizedKeys,
  };

  await env.KAIROS_STATE.put(KV_STATE_KEY, JSON.stringify(nextSnapshot));
  return { status: 200, body: { ok: true, snapshot: nextSnapshot } };
}

export default {
  async fetch(request, env, ctx) {
    const allowedOrigins = getAllowedOrigins(env);
    const origin = request.headers.get('Origin');
    const corsHeaders = buildCorsHeaders(origin, allowedOrigins);

    if (origin && !allowedOrigins.has(origin)) {
      return jsonResponse({ error: 'Origin not allowed by CORS policy.' }, 403);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'GET' && path === '/health') {
      return jsonResponse(
        {
          ok: true,
          hasFredKey: Boolean(env && env.FRED_API_KEY),
          hasSyncToken: Boolean(env && env.SYNC_TOKEN),
          hasKv: Boolean(env && env.KAIROS_STATE),
          timestamp: new Date().toISOString(),
        },
        200,
        { ...corsHeaders, 'Cache-Control': 'no-store' }
      );
    }

    if (request.method === 'GET' && path === '/api/fred') {
      const seriesId = String(url.searchParams.get('series_id') || '').trim();
      if (!ALLOWED_FRED_SERIES.has(seriesId)) {
        return jsonResponse(
          { error: `Series "${seriesId}" is not in the G10 allowlist.` },
          403,
          corsHeaders
        );
      }
      try {
        const data = await fetchFredSeries(seriesId, env, ctx);
        return jsonResponse(data, 200, corsHeaders);
      } catch (err) {
        const status = err && err.status ? err.status : 502;
        return jsonResponse({ error: (err && err.message) || 'FRED proxy error' }, status, corsHeaders);
      }
    }

    if (request.method === 'GET' && path === '/api/rates') {
      try {
        const bypassCache = url.searchParams.get('refresh') === '1' && allowRefreshBypass('rates');
        const res = await handleRates(env, ctx, bypassCache);
        return jsonResponse(res.body, res.status, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: (err && err.message) || 'Rates proxy error' }, 502, corsHeaders);
      }
    }

    if (request.method === 'GET' && path === '/api/fx-rates') {
      try {
        const res = await handleFxRates(ctx);
        return jsonResponse(res.body, res.status, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: (err && err.message) || 'FX rates proxy error' }, 502, corsHeaders);
      }
    }

    if (request.method === 'GET' && path === '/api/intermarket') {
      try {
        const bypassCache = url.searchParams.get('refresh') === '1' && allowRefreshBypass('intermarket');
        const res = await handleIntermarket(env, ctx, bypassCache);
        return jsonResponse(res.body, res.status, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: (err && err.message) || 'Intermarket proxy error' }, 502, corsHeaders);
      }
    }

    if (request.method === 'GET' && path === '/api/weekly-calendar') {
      try {
        const res = await handleWeeklyCalendar(url.searchParams.get('week'), ctx);
        return jsonResponse(res.body, res.status, corsHeaders);
      } catch (err) {
        return jsonResponse(
          { error: (err && err.message) || 'Failed to fetch weekly calendar feed' },
          502,
          corsHeaders
        );
      }
    }

    if (path === '/api/state') {
      const auth = checkSyncAuth(request, env);
      if (!auth.ok) {
        return jsonResponse({ error: auth.error }, auth.status, {
          ...corsHeaders,
          'Cache-Control': 'no-store',
        });
      }

      if (request.method === 'GET') {
        const res = await handleGetState(env);
        return jsonResponse(res.body, res.status, {
          ...corsHeaders,
          'Cache-Control': 'no-store',
        });
      }

      if (request.method === 'PUT') {
        const res = await handlePutState(request, env);
        return jsonResponse(res.body, res.status, {
          ...corsHeaders,
          'Cache-Control': 'no-store',
        });
      }

      return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
    }

    return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
  },
};
