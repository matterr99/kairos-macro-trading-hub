import { useState, useEffect, useCallback, useMemo } from 'react';
import { CentralBankRateData, FredObservationsResponse } from '../types/centralBank';
import {
  G10_CENTRAL_BANK_CONFIGS,
  calculatePolicyTone,
  calculateRateMetrics,
  calculateTrajectoryCurve,
  getNextMeetingDate,
} from '../utils/centralBankUtils';
import { getApiBaseUrl } from '../utils/cloudSync';

export const RENDER_PROXY_BASE = 'https://central-bank-tool.onrender.com';
export const CB_LIVE_RATES_CACHE_KEY = 'kairos_cb_live_rates_cache_v1';
const OVERRIDES_STORAGE_KEY = 'kairos_cb_implied_overrides_v1';
const REQUEST_TIMEOUT_MS = 25000;

interface RemoteBankRatePayload {
  rate: number;
  previousRate?: number | null;
  date?: string;
  previousDate?: string | null;
  source?: string;
  impliedRate?: number;
}

interface RenderRatesApiResponse {
  rates?: Record<string, RemoteBankRatePayload>;
  updatedAt?: string;
  error?: string;
}

interface RawLiveBankState {
  latestRate: number;
  previousRate: number | null;
  latestDate: string;
  previousDate: string | null;
  apiImpliedRate?: number;
  isLive: boolean;
  dataSource: 'render-api' | 'fred-proxy' | 'fallback';
  error?: string;
}

interface UseCentralBankRatesResult {
  data: Record<string, CentralBankRateData>;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  isLiveConnected: boolean;
  liveCount: number;
  lastUpdated: Date | null;
  setImpliedOverride: (code: string, rate: number | null) => void;
  resetImpliedOverrides: () => void;
  hasCustomImplied: boolean;
}

function loadSavedOverrides(): Record<string, number> {
  try {
    const raw = localStorage.getItem(OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const cleaned: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          cleaned[k] = v;
        }
      }
      return cleaned;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

async function fetchJsonWithTimeout<T>(url: string, parentSignal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errMsg =
        parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : `HTTP ${res.status}`;
      throw new Error(errMsg);
    }

    if (parsed === null) {
      throw new Error('Invalid JSON response from proxy');
    }
    return parsed as T;
  } finally {
    clearTimeout(timer);
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

async function fetchFredSeries(
  seriesId: string,
  apiBase: string,
  signal?: AbortSignal
): Promise<{
  latestRate: number;
  previousRate: number | null;
  latestDate: string;
  previousDate: string | null;
} | null> {
  const payload = await fetchJsonWithTimeout<FredObservationsResponse & { error?: string }>(
    `${apiBase}/api/fred?series_id=${encodeURIComponent(seriesId)}`,
    signal
  );

  if (payload.error || payload.error_message) {
    throw new Error(payload.error || payload.error_message);
  }

  const valid = (payload.observations || [])
    .filter((o) => o.value !== undefined && o.value !== null && o.value !== '.' && !Number.isNaN(Number(o.value)))
    .sort((a, b) => b.date.localeCompare(a.date));

  if (valid.length === 0) return null;

  const latestRate = Number(parseFloat(valid[0].value).toFixed(4));
  const previousRate = valid.length > 1 ? Number(parseFloat(valid[1].value).toFixed(4)) : null;

  return {
    latestRate,
    previousRate,
    latestDate: valid[0].date,
    previousDate: valid.length > 1 ? valid[1].date : null,
  };
}

export function useCentralBankRates(): UseCentralBankRatesResult {
  const [rawMap, setRawMap] = useState<Record<string, RawLiveBankState>>({});
  const [impliedOverrides, setImpliedOverrides] = useState<Record<string, number>>(() => loadSavedOverrides());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isError, setIsError] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const setImpliedOverride = useCallback((code: string, rate: number | null) => {
    setImpliedOverrides((prev) => {
      const next = { ...prev };
      if (rate === null || !Number.isFinite(rate)) {
        delete next[code];
      } else {
        next[code] = Number(rate.toFixed(4));
      }
      try {
        if (Object.keys(next).length === 0) {
          localStorage.removeItem(OVERRIDES_STORAGE_KEY);
        } else {
          localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const resetImpliedOverrides = useCallback(() => {
    setImpliedOverrides({});
    try {
      localStorage.removeItem(OVERRIDES_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const syncFromProxy = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setIsError(false);
    setError(null);

    const apiBase = getApiBaseUrl();

    try {
      // 1. Prefer unified /api/rates (BIS + optional FRED overlay)
      try {
        const ratesPayload = await fetchJsonWithTimeout<RenderRatesApiResponse>(
          `${apiBase}/api/rates`,
          signal
        );

        if (ratesPayload && ratesPayload.rates && Object.keys(ratesPayload.rates).length > 0) {
          const nextRaw: Record<string, RawLiveBankState> = {};
          let liveHits = 0;

          for (const config of G10_CENTRAL_BANK_CONFIGS) {
            const remote = ratesPayload.rates[config.code];
            if (remote && typeof remote.rate === 'number' && Number.isFinite(remote.rate)) {
              liveHits++;
              nextRaw[config.code] = {
                latestRate: remote.rate,
                previousRate:
                  typeof remote.previousRate === 'number' && Number.isFinite(remote.previousRate)
                    ? remote.previousRate
                    : config.fallbackPreviousRate,
                latestDate: remote.date || new Date().toISOString().split('T')[0],
                previousDate: remote.previousDate || null,
                apiImpliedRate:
                  typeof remote.impliedRate === 'number' && Number.isFinite(remote.impliedRate)
                    ? remote.impliedRate
                    : undefined,
                isLive: true,
                dataSource: 'render-api',
              };
            }
          }

          if (liveHits > 0) {
            setRawMap(nextRaw);
            setLastUpdated(ratesPayload.updatedAt ? new Date(ratesPayload.updatedAt) : new Date());
            try {
              const rateCache: Record<string, number> = {};
              for (const [k, v] of Object.entries(nextRaw)) {
                rateCache[k] = v.latestRate;
              }
              sessionStorage.setItem(CB_LIVE_RATES_CACHE_KEY, JSON.stringify(rateCache));
            } catch {
              // ignore sessionStorage errors
            }
            setIsLoading(false);
            return;
          }
        }
      } catch (ratesErr) {
        if (ratesErr instanceof DOMException && ratesErr.name === 'AbortError') {
          throw ratesErr;
        }
        // /api/rates unavailable (404 or not yet deployed); fall back to /api/fred per bank
      }

      // 2. Fallback: query /api/fred?series_id=... for each G10 bank
      const nextRaw: Record<string, RawLiveBankState> = {};
      let firstError: string | null = null;

      await Promise.all(
        G10_CENTRAL_BANK_CONFIGS.map(async (config) => {
          try {
            let obs = await fetchFredSeries(config.seriesId, apiBase, signal);
            if (!obs && config.secondarySeriesId) {
              obs = await fetchFredSeries(config.secondarySeriesId, apiBase, signal);
            }
            if (obs) {
              nextRaw[config.code] = {
                latestRate: obs.latestRate,
                previousRate: obs.previousRate,
                latestDate: obs.latestDate,
                previousDate: obs.previousDate,
                isLive: true,
                dataSource: 'fred-proxy',
              };
            }
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
              throw err;
            }
            const msg = err instanceof Error ? err.message : 'FRED proxy request failed';
            if (!firstError) firstError = msg;
          }
        })
      );

      if (Object.keys(nextRaw).length > 0) {
        setRawMap(nextRaw);
        setLastUpdated(new Date());
        try {
          const rateCache: Record<string, number> = {};
          for (const [k, v] of Object.entries(nextRaw)) {
            rateCache[k] = v.latestRate;
          }
          sessionStorage.setItem(CB_LIVE_RATES_CACHE_KEY, JSON.stringify(rateCache));
        } catch {
          // ignore sessionStorage errors
        }
        if (firstError) {
          setError(firstError);
        }
      } else {
        setRawMap({});
        setIsError(true);
        setError(firstError || 'Unable to connect to G10 rate proxy.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setRawMap({});
      setIsError(true);
      setError(err instanceof Error ? err.message : 'Network error connecting to G10 rate proxy.');
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    syncFromProxy(controller.signal);
    return () => controller.abort();
  }, [syncFromProxy]);

  const refetch = useCallback(async () => {
    await syncFromProxy();
  }, [syncFromProxy]);

  const data = useMemo(() => {
    const result: Record<string, CentralBankRateData> = {};

    for (const config of G10_CENTRAL_BANK_CONFIGS) {
      const live = rawMap[config.code];
      const latestRate = live ? live.latestRate : config.fallbackRate;
      const previousRate = live ? live.previousRate : config.fallbackPreviousRate;
      const latestDate = live ? live.latestDate : '2026-10-01';
      const previousDate = live ? live.previousDate : '2026-09-01';

      const customImplied = impliedOverrides[config.code];
      const isCustomImplied = typeof customImplied === 'number' && Number.isFinite(customImplied);
      const baseImplied =
        live?.apiImpliedRate !== undefined
          ? live.apiImpliedRate
          : Number((latestRate + config.impliedOffset).toFixed(2));
      const impliedRate = isCustomImplied ? Number(customImplied.toFixed(2)) : baseImplied;

      const step = config.step;
      const metrics = calculateRateMetrics(latestRate, impliedRate, step);
      const tone = calculatePolicyTone(latestRate, previousRate, impliedRate, metrics.outcome);
      const trajectory = calculateTrajectoryCurve(latestRate, impliedRate, step);
      const nextMeeting = getNextMeetingDate(config.meetings, config.nextMeeting);
      const momDeltaBps =
        previousRate !== null ? Number(((latestRate - previousRate) * 100).toFixed(1)) : 0;

      result[config.code] = {
        code: config.code,
        name: config.name,
        currency: config.currency,
        seriesId: config.seriesId,
        latestRate,
        previousRate,
        latestDate,
        previousDate,
        momDeltaBps,
        forwardDeltaBps: metrics.deltaBps,
        nextMeeting,
        step,
        impliedRate,
        prob: metrics.displayProb,
        moveProb: metrics.moveProb,
        holdProb: metrics.holdProb,
        displayProb: metrics.displayProb,
        outcome: metrics.outcome,
        moveDirection: metrics.moveDirection,
        policyTone: tone,
        trajectory,
        isLive: Boolean(live?.isLive),
        dataSource: live ? live.dataSource : 'fallback',
        isCustomImplied,
        error: live?.error,
      };
    }

    return result;
  }, [rawMap, impliedOverrides]);

  const liveCount = useMemo(
    () => Object.values(data).filter((b) => b.isLive).length,
    [data]
  );

  return {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isLiveConnected: liveCount > 0,
    liveCount,
    lastUpdated,
    setImpliedOverride,
    resetImpliedOverrides,
    hasCustomImplied: Object.keys(impliedOverrides).length > 0,
  };
}
