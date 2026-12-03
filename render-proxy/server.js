const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const FRED_API_KEY = process.env.FRED_API_KEY || '';
const CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes

const DEFAULT_ALLOWED_ORIGINS = [
  'https://matterr99.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const ALLOWED_ORIGINS = new Set([...DEFAULT_ALLOWED_ORIGINS, ...EXTRA_ORIGINS]);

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
]);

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
  BOE: 'IRSTCB01GBM156N',
  RBA: 'IRSTCB01AUM156N',
  BOC: 'IRSTCB01CAM156N',
  RBNZ: 'IRSTCB01NZM156N',
  BOJ: 'IRSTCB01JPM156N',
  SNB: 'IRSTCB01CHM156N',
};

// In-memory TTL cache
const cache = new Map();
function getCache(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}
function setCache(key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Basic per-IP rate limiter (60 req/min)
const rateLimits = new Map();
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 60;

app.set('trust proxy', 1);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    if (ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  const ip = req.ip || 'unknown';
  const now = Date.now();
  const entry = rateLimits.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimits.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    entry.count += 1;
    if (entry.count > RATE_MAX) {
      return res.status(429).json({ error: 'Rate limit exceeded. Try again in 60 seconds.' });
    }
  }
  return next();
});

async function fetchFredSeries(seriesId) {
  if (!FRED_API_KEY) {
    throw new Error('FRED_API_KEY environment variable is missing on Render.');
  }
  const cacheKey = `fred:${seriesId}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const url =
    `https://api.stlouisfed.org/fred/series/observations` +
    `?series_id=${encodeURIComponent(seriesId)}` +
    `&api_key=${encodeURIComponent(FRED_API_KEY)}` +
    `&file_type=json&sort_order=desc&limit=10`;

  const resp = await fetch(url, { headers: { Accept: 'application/json' } });
  const data = await resp.json();
  if (!resp.ok || data.error_message) {
    throw new Error(data.error_message || `FRED HTTP ${resp.status}`);
  }

  setCache(cacheKey, data);
  return data;
}

async function fetchBisPolicyRates() {
  const cacheKey = 'bis:ws_cbpol';
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const url =
    'https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/M.US+XM+GB+AU+CA+NZ+JP+CH?lastNObservations=2&format=sdmx-json';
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

  const seriesDims = structure.dimensions?.series || [];
  const obsDims = structure.dimensions?.observation || [];
  const refAreaDimIdx = seriesDims.findIndex((d) => d.id === 'REF_AREA');
  const timeValues = (obsDims[0] && obsDims[0].values) || [];

  const rates = {};
  for (const [seriesKey, seriesObj] of Object.entries(dataSet.series)) {
    const keyParts = seriesKey.split(':').map((n) => parseInt(n, 10));
    const areaValIdx = refAreaDimIdx >= 0 ? keyParts[refAreaDimIdx] : -1;
    const areaCode =
      areaValIdx >= 0 && seriesDims[refAreaDimIdx]?.values?.[areaValIdx]?.id;
    const bankCode = areaCode ? BIS_TO_BANK[areaCode] : null;
    if (!bankCode || !seriesObj.observations) continue;

    const entries = Object.entries(seriesObj.observations)
      .map(([obsIdxStr, obsArr]) => {
        const obsIdx = parseInt(obsIdxStr, 10);
        const dateLabel = timeValues[obsIdx]?.id || timeValues[obsIdx]?.name || '';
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
      };
    }
  }

  setCache(cacheKey, rates);
  return rates;
}

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    hasFredKey: Boolean(FRED_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/fred', async (req, res) => {
  const seriesId = String(req.query.series_id || '').trim();
  if (!ALLOWED_FRED_SERIES.has(seriesId)) {
    return res.status(403).json({ error: `Series "${seriesId}" is not in the G10 allowlist.` });
  }
  try {
    const data = await fetchFredSeries(seriesId);
    return res.json(data);
  } catch (err) {
    const status = String(err.message || '').includes('missing') ? 503 : 502;
    return res.status(status).json({ error: err.message || 'FRED proxy error' });
  }
});

app.get('/api/rates', async (_req, res) => {
  const cached = getCache('rates:combined');
  if (cached) return res.json(cached);

  const rates = {};

  // 1. Keyless official G10 policy rates from BIS
  try {
    const bisRates = await fetchBisPolicyRates();
    Object.assign(rates, bisRates);
  } catch (err) {
    console.warn('BIS fetch failed:', err.message);
  }

  // 2. Overlay daily/fresher FRED series when FRED_API_KEY is configured
  if (FRED_API_KEY) {
    await Promise.all(
      Object.entries(FRED_PRIMARY_BY_BANK).map(async ([bankCode, seriesId]) => {
        try {
          const fred = await fetchFredSeries(seriesId);
          const valid = (fred.observations || [])
            .filter((o) => o.value && o.value !== '.' && Number.isFinite(Number(o.value)))
            .sort((a, b) => b.date.localeCompare(a.date));
          if (valid.length > 0) {
            const fredDate = valid[0].date;
            const existingDate = rates[bankCode]?.date || '';
            if (!rates[bankCode] || fredDate >= existingDate) {
              rates[bankCode] = {
                rate: Number(parseFloat(valid[0].value).toFixed(4)),
                previousRate: valid[1] ? Number(parseFloat(valid[1].value).toFixed(4)) : null,
                date: fredDate,
                previousDate: valid[1] ? valid[1].date : null,
                source: `FRED:${seriesId}`,
              };
            }
          }
        } catch (err) {
          console.warn(`FRED overlay skipped for ${bankCode}:`, err.message);
        }
      })
    );
  }

  if (Object.keys(rates).length === 0) {
    return res.status(502).json({ error: 'Unable to retrieve G10 rates from BIS or FRED.' });
  }

  const responsePayload = {
    rates,
    updatedAt: new Date().toISOString(),
  };
  setCache('rates:combined', responsePayload);
  return res.json(responsePayload);
});

app.listen(PORT, () => {
  console.log(`Kairos G10 Proxy listening on port ${PORT}`);
});
