import { useState, useEffect, useCallback, useRef } from 'react';
import {
  CloudSyncConfig,
  CloudSyncStatus,
  CloudStateSnapshot,
  WorkerHealthResult,
  normalizeWorkerUrl,
  getCloudSyncConfig,
  saveCloudSyncConfig,
  clearCloudSyncConfig,
  readLocalSnapshot,
  computeSnapshotFingerprint,
  hasLocalSyncedData,
  applyRemoteSnapshot,
  getLastKnownFingerprint,
  setLastKnownFingerprint,
  checkWorkerHealth,
  pullCloudState,
  pushCloudState,
  installLocalStorageSyncBridge,
} from '../utils/cloudSync';

interface UseCloudSyncOptions {
  onRemoteApplied?: () => void;
}

export interface UseCloudSyncResult {
  config: CloudSyncConfig;
  status: CloudSyncStatus;
  lastSyncedAt: number | null;
  error: string | null;
  health: WorkerHealthResult | null;
  conflictSnapshot: CloudStateSnapshot | null;
  connectAndSync: (workerUrl: string, syncToken: string) => Promise<boolean>;
  syncNow: () => Promise<void>;
  pullFromCloud: () => Promise<boolean>;
  pushToCloud: (force?: boolean) => Promise<boolean>;
  setAutoSync: (enabled: boolean) => void;
  testConnection: (workerUrl: string) => Promise<WorkerHealthResult | null>;
  disconnect: () => void;
}

export function useCloudSync({ onRemoteApplied }: UseCloudSyncOptions = {}): UseCloudSyncResult {
  const [config, setConfig] = useState<CloudSyncConfig>(() => getCloudSyncConfig());
  const [status, setStatus] = useState<CloudSyncStatus>(() =>
    config.workerUrl && config.syncToken ? 'idle' : 'unconfigured'
  );
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<WorkerHealthResult | null>(null);
  const [conflictSnapshot, setConflictSnapshot] = useState<CloudStateSnapshot | null>(null);

  const configRef = useRef(config);
  configRef.current = config;

  const onRemoteAppliedRef = useRef(onRemoteApplied);
  onRemoteAppliedRef.current = onRemoteApplied;

  const hasInitialSyncedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressAutoPushUntilRef = useRef<number>(0);
  const lastVisibilityPullRef = useRef<number>(0);

  const clearPendingPush = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const performPush = useCallback(
    async (cfg: CloudSyncConfig, force = false): Promise<{ ok: boolean; errorMsg?: string }> => {
      setStatus('syncing');
      setError(null);
      try {
        const res = await pushCloudState(cfg, {
          force,
          baseUpdatedAt: cfg.lastSyncedAt ?? 0,
        });
        if (res.conflict) {
          const msg = 'Cloud has newer data from another device. Choose Pull or Overwrite.';
          setConflictSnapshot(res.snapshot);
          setStatus('conflict');
          setError(msg);
          return { ok: false, errorMsg: msg };
        }
        const nextCfg = saveCloudSyncConfig({ lastSyncedAt: res.snapshot.updatedAt });
        setConfig(nextCfg);
        configRef.current = nextCfg;
        setConflictSnapshot(null);
        setStatus('synced');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud push failed.';
        setStatus('error');
        setError(msg);
        return { ok: false, errorMsg: msg };
      }
    },
    []
  );

  const smartSync = useCallback(
    async (
      cfg: CloudSyncConfig,
      isInitialMount = false,
      isFirstPairing = false
    ): Promise<{ ok: boolean; errorMsg?: string }> => {
      if (!cfg.workerUrl || !cfg.syncToken) {
        setStatus('unconfigured');
        return { ok: false, errorMsg: 'Worker URL and Sync Key are required.' };
      }

      setStatus('syncing');
      setError(null);

      try {
        const pulled = await pullCloudState(cfg);
        const localSnap = readLocalSnapshot();
        const localFp = computeSnapshotFingerprint(localSnap);
        const prevKnownFp = getLastKnownFingerprint();
        const localChangedSinceSync =
          !isInitialMount && cfg.lastSyncedAt !== null && localFp !== prevKnownFp;

        if (pulled.exists && pulled.snapshot) {
          const cloudNewer = pulled.snapshot.updatedAt > (cfg.lastSyncedAt ?? 0);
          const cloudFp = computeSnapshotFingerprint(pulled.snapshot.keys);

          if (isFirstPairing && hasLocalSyncedData(localSnap) && localFp !== cloudFp) {
            const msg =
              'Both this device and Cloud already have data. Choose Pull Cloud Data or Force Push Local.';
            setConflictSnapshot(pulled.snapshot);
            setStatus('conflict');
            setError(msg);
            return { ok: false, errorMsg: msg };
          }

          if (cloudNewer && localChangedSinceSync && localFp !== cloudFp) {
            const msg = 'Both this device and Cloud have unsynced changes.';
            setConflictSnapshot(pulled.snapshot);
            setStatus('conflict');
            setError(msg);
            return { ok: false, errorMsg: msg };
          }

          if (cloudNewer || !hasLocalSyncedData(localSnap)) {
            clearPendingPush();
            const didChange = applyRemoteSnapshot(pulled.snapshot.keys);
            const nextCfg = saveCloudSyncConfig({ lastSyncedAt: pulled.snapshot.updatedAt });
            setConfig(nextCfg);
            configRef.current = nextCfg;
            setConflictSnapshot(null);
            setStatus('synced');
            if (didChange) {
              suppressAutoPushUntilRef.current = Date.now() + 1000;
              onRemoteAppliedRef.current?.();
            }
            return { ok: true };
          }

          if (
            localFp !== cloudFp &&
            !(
              !localChangedSinceSync &&
              prevKnownFp === localFp &&
              pulled.snapshot.deviceId === cfg.deviceId &&
              pulled.snapshot.updatedAt === cfg.lastSyncedAt
            )
          ) {
            return await performPush(
              { ...cfg, lastSyncedAt: pulled.snapshot.updatedAt },
              false
            );
          }

          setLastKnownFingerprint(localFp);
          const nextCfg = saveCloudSyncConfig({ lastSyncedAt: pulled.snapshot.updatedAt });
          setConfig(nextCfg);
          configRef.current = nextCfg;
          setConflictSnapshot(null);
          setStatus('synced');
          return { ok: true };
        }

        // Cloud is empty
        if (hasLocalSyncedData(localSnap)) {
          return await performPush(cfg, true);
        }

        setLastKnownFingerprint(localFp);
        setStatus('synced');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
        setStatus('error');
        setError(msg);
        return { ok: false, errorMsg: msg };
      }
    },
    [clearPendingPush, performPush]
  );

  // Initial pull gate on mount when configured
  useEffect(() => {
    let cancelled = false;
    const cfg = getCloudSyncConfig();
    if (!cfg.workerUrl || !cfg.syncToken) {
      hasInitialSyncedRef.current = true;
      return;
    }

    (async () => {
      const res = await smartSync(cfg, true);
      if (!cancelled) {
        hasInitialSyncedRef.current = res.ok;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [smartSync]);

  // Install localStorage bridge for debounced auto-push
  useEffect(() => {
    const uninstall = installLocalStorageSyncBridge(() => {
      if (Date.now() < suppressAutoPushUntilRef.current) {
        return;
      }
      const cfg = configRef.current;
      if (!cfg.workerUrl || !cfg.syncToken || !cfg.autoSync || !hasInitialSyncedRef.current) {
        return;
      }
      clearPendingPush();
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const latestCfg = configRef.current;
        if (latestCfg.workerUrl && latestCfg.syncToken && latestCfg.autoSync) {
          performPush(latestCfg, false);
        }
      }, 2000);
    });

    return () => {
      uninstall();
      clearPendingPush();
    };
  }, [clearPendingPush, performPush]);

  // Auto-pull when returning to a tab/app after >30s idle
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const cfg = configRef.current;
      if (
        !cfg.workerUrl ||
        !cfg.syncToken ||
        !cfg.autoSync ||
        !hasInitialSyncedRef.current ||
        debounceTimerRef.current !== null
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastVisibilityPullRef.current < 30000) {
        return;
      }
      lastVisibilityPullRef.current = now;
      smartSync(cfg, false);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [smartSync]);

  const connectAndSync = useCallback(
    async (workerUrl: string, syncToken: string): Promise<boolean> => {
      const normUrl = normalizeWorkerUrl(workerUrl);
      const trimmedToken = syncToken.trim();
      if (!normUrl || !trimmedToken) {
        setStatus('error');
        setError('Enter a valid https:// Worker URL and Sync Key.');
        return false;
      }

      const prevCfg = configRef.current;
      const saved = saveCloudSyncConfig({
        workerUrl: normUrl,
        syncToken: trimmedToken,
        lastSyncedAt: null,
      });
      setConfig(saved);
      configRef.current = saved;

      hasInitialSyncedRef.current = false;
      const res = await smartSync(saved, true, true);
      if (res.ok) {
        hasInitialSyncedRef.current = true;
        return true;
      }

      hasInitialSyncedRef.current = false;
      const errLower = String(res.errorMsg || '').toLowerCase();
      if (
        errLower.includes('401') ||
        errLower.includes('x-kairos-sync-token') ||
        errLower.includes('invalid') ||
        errLower.includes('unauthorized')
      ) {
        const reverted = saveCloudSyncConfig({
          workerUrl: prevCfg.workerUrl || normUrl,
          syncToken: prevCfg.syncToken || '',
          lastSyncedAt: prevCfg.lastSyncedAt,
        });
        setConfig(reverted);
        configRef.current = reverted;
      }
      return false;
    },
    [smartSync]
  );

  const syncNow = useCallback(async () => {
    const res = await smartSync(configRef.current, false);
    if (res.ok) {
      hasInitialSyncedRef.current = true;
    }
  }, [smartSync]);

  const pullFromCloud = useCallback(async (): Promise<boolean> => {
    const cfg = configRef.current;
    if (!cfg.workerUrl || !cfg.syncToken) {
      setStatus('unconfigured');
      return false;
    }
    clearPendingPush();
    setStatus('syncing');
    setError(null);
    try {
      const pulled = await pullCloudState(cfg);
      if (!pulled.exists || !pulled.snapshot) {
        setStatus('synced');
        setConflictSnapshot(null);
        hasInitialSyncedRef.current = true;
        return true;
      }
      const didChange = applyRemoteSnapshot(pulled.snapshot.keys);
      const nextCfg = saveCloudSyncConfig({ lastSyncedAt: pulled.snapshot.updatedAt });
      setConfig(nextCfg);
      configRef.current = nextCfg;
      setConflictSnapshot(null);
      setStatus('synced');
      hasInitialSyncedRef.current = true;
      if (didChange) {
        suppressAutoPushUntilRef.current = Date.now() + 1000;
        onRemoteAppliedRef.current?.();
      }
      return true;
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Cloud pull failed.');
      return false;
    }
  }, [clearPendingPush]);

  const pushToCloud = useCallback(
    async (force = true): Promise<boolean> => {
      const cfg = configRef.current;
      if (!cfg.workerUrl || !cfg.syncToken) {
        setStatus('unconfigured');
        return false;
      }
      const res = await performPush(cfg, force);
      if (res.ok) {
        hasInitialSyncedRef.current = true;
      }
      return res.ok;
    },
    [performPush]
  );

  const setAutoSync = useCallback((enabled: boolean) => {
    const saved = saveCloudSyncConfig({ autoSync: enabled });
    setConfig(saved);
    configRef.current = saved;
  }, []);

  const testConnection = useCallback(async (workerUrl: string): Promise<WorkerHealthResult | null> => {
    setError(null);
    try {
      const res = await checkWorkerHealth(workerUrl);
      setHealth(res);
      return res;
    } catch (err) {
      setHealth(null);
      setError(err instanceof Error ? err.message : 'Worker health check failed.');
      return null;
    }
  }, []);

  const disconnect = useCallback(() => {
    clearPendingPush();
    const cleared = clearCloudSyncConfig();
    setConfig(cleared);
    configRef.current = cleared;
    setHealth(null);
    setConflictSnapshot(null);
    setError(null);
    setStatus('unconfigured');
    hasInitialSyncedRef.current = false;
  }, [clearPendingPush]);

  return {
    config,
    status,
    lastSyncedAt: config.lastSyncedAt,
    error,
    health,
    conflictSnapshot,
    connectAndSync,
    syncNow,
    pullFromCloud,
    pushToCloud,
    setAutoSync,
    testConnection,
    disconnect,
  };
}
