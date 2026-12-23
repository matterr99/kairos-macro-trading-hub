import { useState, useEffect, useCallback, useMemo } from 'react';
import { CentralBankRateData, FredObservationsResponse } from '../types/centralBank';
import {
  G10_CENTRAL_BANK_CONFIGS,
  calculateCyclePolicyStance,
  computeHistoryDeltas,
  getNextMeetingDate,
  getUpcomingMeetings,
  isFreshRateDate,
  normalizeBankHistory,
} from '../utils/centralBankUtils';
import { getApiBaseUrl } from '../utils/cloudSync';

export const RENDER_PROXY_BASE = 'https://central-bank-tool.onrender.com';
export const CB_LIVE_RATES_CACHE_KEY = 'kairos_cb_live_rates_cache_v1';
export const CB_RATE_OVERRIDES_KEY = 'kairos_cb_implied_overrides_v1';
const REQUEST_TIMEOUT_MS = 25000;

export interface ManualRateOverride {
  rate: number;
  setAt: string; // YYYY-MM-DD
}

function loadManualOverrides(): Record<string, ManualRateOverride> {
  try {
    const raw = localStorage.getItem(CB_RATE_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const allowedCodes = new Set(G10_CENTRAL_BANK_CONFIGS.map((c) => c.code));
    const clean: Record<string, ManualRateOverride> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!allowedCodes.has(k)) continue;
      if (
        v &&
        typeof v === 'object' &&
        typeof (v as ManualRateOverride).rate === 'number' &&
        Number.isFinite((v as ManualRateOverride).rate) &&
        typeof (v as ManualRateOverride).setAt === 'string' &&
        (v as ManualRateOverride).setAt.length >= 10
      ) {
        clean[k] = {
          rate: Number((v as ManualRateOverride).rate.toFixed(4)),
          setAt: (v as ManualRateOverride).setAt.slice(0, 10),
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveManualOverrides(next: Record<string, ManualRateOverride>): void {
  try {
    if (Object.keys(next).length === 0) {
      localStorage.removeItem(CB_RATE_OVERRIDES_KEY);
    } else {
      localStorage.setItem(CB_RATE_OVERRIDES_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
}

interface RemoteBankHistoryItem {
  date: string;
  rate: number;
}

interface RemoteBankRatePayload {
  rate: number;
  previousRate?: number | null;
  date?: string;
  previousDate?: string | null;
  source?: string;
  history?: RemoteBankHistoryItem[];
}

interface RenderRatesApiResponse {
  rates?: Record<string, RemoteBankRatePayload>;
  updatedAt?: string;
  meta?: {
    bisStatus?: 'live' | 'kv-fallback' | 'unavailable';
    bisLkgSavedAt?: string | null;
  };
  error?: string;
}

interface RawLiveBankState {
  latestRate: number;
  previousRate: number | null;
  latestDate: string;
  previousDate: string | null;
  history?: RemoteBankHistoryItem[];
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
  hasLiveHistory: boolean;
  lastUpdated: Date | null;
  activeOverrides: Record<string, ManualRateOverride>;
  setManualRateOverride: (bankCode: string, rate: number) => void;
  clearManualRateOverride: (bankCode: string) => void;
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
        parsed &&
        typeof parsed === 'object' &&
        'error' in parsed &&
        typeof (parsed as { error?: unknown }).error === 'string'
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
  history: RemoteBankHistoryItem[];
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
    history: [...valid].reverse().map((o) => ({
      date: o.date,
      rate: Number(parseFloat(o.value).toFixed(4)),
    })),
  };
}

export function useCentralBankRates(): UseCentralBankRatesResult {
  const [rawMap, setRawMap] = useState<Record<string, RawLiveBankState>>({});
  const [overrides, setOverrides] = useState<Record<string, ManualRateOverride>>(() =>
    loadManualOverrides()
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isError, setIsError] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const setManualRateOverride = useCallback((bankCode: string, rate: number) => {
    if (!Number.isFinite(rate)) return;
    const today = new Date().toISOString().slice(0, 10);
    setOverrides((prev) => {
      const next = {
        ...prev,
        [bankCode]: { rate: Number(rate.toFixed(4)), setAt: today },
      };
      saveManualOverrides(next);
      return next;
    });
  }, []);

  const clearManualRateOverride = useCallback((bankCode: string) => {
    setOverrides((prev) => {
      if (!prev[bankCode]) return prev;
      const next = { ...prev };
      delete next[bankCode];
      saveManualOverrides(next);
      return next;
    });
  }, []);

  const syncFromProxy = useCallback(async (signal?: AbortSignal, forceRefresh: boolean = false) => {
    setIsLoading(true);
    setIsError(false);
    setError(null);

    const apiBase = getApiBaseUrl();

    try {
      // 1. Prefer unified /api/rates (24M BIS + optional FRED overlay)
      try {
        const ratesPayload = await fetchJsonWithTimeout<RenderRatesApiResponse>(
          `${apiBase}/api/rates${forceRefresh ? '?refresh=1' : ''}`,
          signal
        );

        if (ratesPayload && ratesPayload.rates && Object.keys(ratesPayload.rates).length > 0) {
          const nextRaw: Record<string, RawLiveBankState> = {};
          let liveHits = 0;
          let staleCount = 0;

          for (const config of G10_CENTRAL_BANK_CONFIGS) {
            const remote = ratesPayload.rates[config.code];
            if (remote && typeof remote.rate === 'number' && Number.isFinite(remote.rate)) {
              if (!remote.date || !isFreshRateDate(remote.date)) {
                staleCount++;
                continue;
              }
              liveHits++;
              nextRaw[config.code] = {
                latestRate: remote.rate,
                previousRate:
                  typeof remote.previousRate === 'number' && Number.isFinite(remote.previousRate)
                    ? remote.previousRate
                    : config.fallbackPreviousRate,
                latestDate: remote.date,
                previousDate: remote.previousDate || null,
                history: Array.isArray(remote.history) ? remote.history : undefined,
                isLive: true,
                dataSource: 'render-api',
              };
            }
          }

          if (liveHits > 0) {
            setRawMap(nextRaw);
            setLastUpdated(ratesPayload.updatedAt ? new Date(ratesPayload.updatedAt) : new Date());
            if (
              liveHits < G10_CENTRAL_BANK_CONFIGS.length ||
              ratesPayload.meta?.bisStatus === 'unavailable' ||
              staleCount > 0
            ) {
              setError(
                `BIS feed temporarily unavailable (${liveHits}/${G10_CENTRAL_BANK_CONFIGS.length} banks live; showing baseline for remaining banks).`
              );
            }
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
        // Fall back to /api/fred per bank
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
            if (obs && isFreshRateDate(obs.latestDate)) {
              nextRaw[config.code] = {
                latestRate: obs.latestRate,
                previousRate: obs.previousRate,
                latestDate: obs.latestDate,
                previousDate: obs.previousDate,
                history: obs.history,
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
    await syncFromProxy(undefined, true);
  }, [syncFromProxy]);

  const activeOverrides = useMemo(() => {
    const active: Record<string, ManualRateOverride> = {};
    for (const [bankCode, ov] of Object.entries(overrides)) {
      const live = rawMap[bankCode];
      if (!live || live.latestDate <= ov.setAt) {
        active[bankCode] = ov;
      }
    }
    return active;
  }, [overrides, rawMap]);

  const data = useMemo(() => {
    const result: Record<string, CentralBankRateData> = {};
    const referenceMs = Date.now();

    for (const config of G10_CENTRAL_BANK_CONFIGS) {
      const live = rawMap[config.code];
      const activeOv = activeOverrides[config.code];
      const latestRate = activeOv
        ? activeOv.rate
        : live
        ? live.latestRate
        : config.fallbackRate;
      const previousRate = activeOv
        ? live
          ? live.latestRate
          : config.fallbackRate
        : live
        ? live.previousRate
        : config.fallbackPreviousRate;
      const latestDate = activeOv ? activeOv.setAt : live ? live.latestDate : '2026-11';
      const previousDate = activeOv
        ? live
          ? live.latestDate
          : '2026-11'
        : live
        ? live.previousDate
        : '2026-10';

      const { history, hasLiveHistory } = normalizeBankHistory({
        remoteHistory: live?.history,
        fallbackHistory: config.fallbackHistory,
        latestRate,
        latestDate,
      });

      const momDeltaBps =
        previousRate !== null ? Number(((latestRate - previousRate) * 100).toFixed(1)) : 0;
      const { delta3mBps, delta12mBps, delta24mBps } = computeHistoryDeltas(history);
      const policyStance = calculateCyclePolicyStance(
        latestRate,
        momDeltaBps,
        delta3mBps,
        delta12mBps
      );

      const upcomingMeetings = getUpcomingMeetings(config.meetings, 9, referenceMs);
      const nextMeeting = getNextMeetingDate(config.meetings, config.nextMeeting);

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
        delta3mBps,
        delta12mBps,
        delta24mBps,
        nextMeeting,
        meetings: upcomingMeetings,
        step: config.step,
        history,
        hasLiveHistory,
        policyStance,
        isLive: Boolean(live?.isLive),
        dataSource: live ? live.dataSource : 'fallback',
        error: live?.error,
      };
    }

    return result;
  }, [rawMap, activeOverrides]);

  const liveCount = useMemo(
    () => Object.values(data).filter((b) => b.isLive).length,
    [data]
  );

  const hasLiveHistory = useMemo(
    () => Object.values(data).filter((b) => b.hasLiveHistory).length >= 4,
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
    hasLiveHistory,
    lastUpdated,
    activeOverrides,
    setManualRateOverride,
    clearManualRateOverride,
  };
}
