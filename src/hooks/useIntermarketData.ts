import { useState, useEffect, useCallback } from 'react';
import { getApiBaseUrl } from '../utils/cloudSync';
import { FredObservationsResponse } from '../types/centralBank';

export const INTERMARKET_CACHE_KEY = 'kairos_intermarket_cache_v1';
const INTERMARKET_IDS = ['DGS2', 'DGS10', 'T10Y2Y', 'VIXCLS', 'DCOILWTICO', 'DTWEXBGS'] as const;
const TIMEOUT_MS = 15000;

export interface IntermarketSeriesPoint {
  value: number;
  prev: number | null;
  delta: number | null;
  date: string;
}

export interface IntermarketSnapshot {
  series: Record<string, IntermarketSeriesPoint>;
  updatedAt: string;
}

function loadCachedSnapshot(): IntermarketSnapshot | null {
  try {
    const raw = sessionStorage.getItem(INTERMARKET_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.series) {
      return parsed as IntermarketSnapshot;
    }
  } catch {
    // ignore
  }
  return null;
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onAbort, { once: true });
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
    return { status: res.status, data: parsed };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export function useIntermarketData() {
  const [snapshot, setSnapshot] = useState<IntermarketSnapshot | null>(() => loadCachedSnapshot());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const sync = useCallback(async (signal?: AbortSignal, forceRefresh: boolean = false) => {
    setIsLoading(true);
    setError(null);
    const apiBase = getApiBaseUrl();

    try {
      // 1. Prefer unified /api/intermarket (use Worker cache on mount, bypass on manual sync)
      const res = await fetchJson(
        `${apiBase}/api/intermarket${forceRefresh ? '?refresh=1' : ''}`,
        signal
      );
      const body = res.data as {
        series?: Record<string, IntermarketSeriesPoint>;
        updatedAt?: string;
        error?: string;
      } | null;

      if (res.status >= 200 && res.status < 300 && body?.series && Object.keys(body.series).length > 0) {
        const next: IntermarketSnapshot = {
          series: body.series,
          updatedAt: body.updatedAt || new Date().toISOString(),
        };
        setSnapshot(next);
        try {
          sessionStorage.setItem(INTERMARKET_CACHE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        setIsLoading(false);
        return;
      }

      // 2. Fallback: individual /api/fred?series_id=...
      const fallbackSeries: Record<string, IntermarketSeriesPoint> = {};
      let firstErr: string | null = body?.error || null;

      await Promise.all(
        INTERMARKET_IDS.map(async (id) => {
          try {
            const fredRes = await fetchJson(
              `${apiBase}/api/fred?series_id=${encodeURIComponent(id)}`,
              signal
            );
            const fredData = fredRes.data as (FredObservationsResponse & { error?: string }) | null;
            if (fredRes.status >= 200 && fredRes.status < 300 && fredData?.observations) {
              const valid = fredData.observations
                .filter((o) => o.value && o.value !== '.' && Number.isFinite(Number(o.value)))
                .sort((a, b) => b.date.localeCompare(a.date));
              if (valid.length > 0) {
                const value = Number(parseFloat(valid[0].value).toFixed(4));
                const prev = valid.length > 1 ? Number(parseFloat(valid[1].value).toFixed(4)) : null;
                fallbackSeries[id] = {
                  value,
                  prev,
                  delta: prev !== null ? Number((value - prev).toFixed(4)) : null,
                  date: valid[0].date,
                };
              }
            } else if (!firstErr && fredData?.error) {
              firstErr = fredData.error;
            }
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') throw err;
          }
        })
      );

      if (Object.keys(fallbackSeries).length > 0) {
        const next: IntermarketSnapshot = {
          series: fallbackSeries,
          updatedAt: new Date().toISOString(),
        };
        setSnapshot(next);
        try {
          sessionStorage.setItem(INTERMARKET_CACHE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      } else {
        setError(
          firstErr ||
            'Intermarket endpoint not yet deployed on Worker. Re-deploy cloudflare-worker/worker.js to enable live FRED yields, VIX, and WTI.'
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to fetch intermarket data.');
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    sync(controller.signal);
    return () => controller.abort();
  }, [sync]);

  const refetch = useCallback(async () => {
    await sync(undefined, true);
  }, [sync]);

  return {
    snapshot,
    isLoading,
    error,
    refetch,
  };
}
