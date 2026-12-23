export const SYNCED_STORAGE_KEYS = [
  'kairos_macro_engine_state_v16',
  'forex_dashboard_data_v3',
  'forex_dashboard_prev_totals_v1',
  'forex_dashboard_last_updated_v1',
  'forex_dashboard_recent_changes_v1',
  'kairos_sentiment_definer_data',
  'kairos_pair_checklist_v1',
  'central_bank_terminal_v2',
  'kairos_risk_calc_prefs_v1',
  'kairos_consensus_evals_v1',
  'kairos_cme_consensus_v1',
  'kairos_cb_implied_overrides_v1',
] as const;

export type SyncedStorageKey = (typeof SYNCED_STORAGE_KEYS)[number];
const SYNCED_KEY_SET = new Set<string>(SYNCED_STORAGE_KEYS);

const CONFIG_KEYS = {
  workerUrl: 'kairos_cloud_worker_url',
  syncToken: 'kairos_cloud_sync_token',
  lastSyncedAt: 'kairos_cloud_last_synced_at',
  deviceId: 'kairos_cloud_device_id',
  autoSync: 'kairos_cloud_auto_sync',
} as const;

export const DEFAULT_WORKER_URL = 'https://kairos-macro-sync.gabotennis98.workers.dev';
const DEFAULT_FALLBACK_API_BASE = DEFAULT_WORKER_URL;
const SYNC_TIMEOUT_MS = 15000;

export type CloudSyncStatus =
  | 'unconfigured'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'conflict'
  | 'error';

export interface CloudSyncConfig {
  workerUrl: string;
  syncToken: string;
  lastSyncedAt: number | null;
  deviceId: string;
  autoSync: boolean;
}

export interface CloudStateSnapshot {
  updatedAt: number;
  deviceId: string;
  keys: Record<string, string | null>;
}

export interface WorkerHealthResult {
  ok: boolean;
  hasFredKey: boolean;
  hasSyncToken: boolean;
  hasKv: boolean;
  timestamp?: string;
}

export interface PullStateResult {
  exists: boolean;
  snapshot: CloudStateSnapshot | null;
}

export interface PushStateResult {
  ok: boolean;
  conflict?: boolean;
  snapshot: CloudStateSnapshot;
}

export interface SyncedToolStatusItem {
  id: 'calendar' | 'valuation' | 'centralBanks' | 'pairChecklist' | 'quantDesk' | 'consensus' | 'riskCalculator';
  hasData: boolean;
  detail: string;
}

// Capture unpatched native Storage methods once at module load
const nativeGetItem =
  typeof Storage !== 'undefined' ? Storage.prototype.getItem : null;
const nativeSetItem =
  typeof Storage !== 'undefined' ? Storage.prototype.setItem : null;
const nativeRemoveItem =
  typeof Storage !== 'undefined' ? Storage.prototype.removeItem : null;

let isApplyingRemote = false;
let lastKnownFingerprint = '';

function safeNativeGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !nativeGetItem) return null;
    return nativeGetItem.call(window.localStorage, key);
  } catch {
    return null;
  }
}

function safeNativeSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !nativeSetItem) return;
    nativeSetItem.call(window.localStorage, key, value);
  } catch {
    // ignore storage quota errors
  }
}

function safeNativeRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !nativeRemoveItem) return;
    nativeRemoveItem.call(window.localStorage, key);
  } catch {
    // ignore
  }
}

export function normalizeWorkerUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return '';
    return `${parsed.origin}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function getOrCreateDeviceId(): string {
  const existing = safeNativeGet(CONFIG_KEYS.deviceId);
  if (existing && existing.trim()) return existing.trim();
  const generated = `dev_${Math.random().toString(36).slice(2, 10)}`;
  safeNativeSet(CONFIG_KEYS.deviceId, generated);
  return generated;
}

export function getCloudSyncConfig(): CloudSyncConfig {
  const workerUrl = normalizeWorkerUrl(safeNativeGet(CONFIG_KEYS.workerUrl) || '');
  const syncToken = (safeNativeGet(CONFIG_KEYS.syncToken) || '').trim();
  const lastRaw = safeNativeGet(CONFIG_KEYS.lastSyncedAt);
  const lastParsed = lastRaw ? Number(lastRaw) : NaN;
  const lastSyncedAt = Number.isFinite(lastParsed) && lastParsed > 0 ? lastParsed : null;
  const autoRaw = safeNativeGet(CONFIG_KEYS.autoSync);
  const autoSync = autoRaw === null ? true : autoRaw !== 'false';
  const deviceId = getOrCreateDeviceId();

  return {
    workerUrl,
    syncToken,
    lastSyncedAt,
    deviceId,
    autoSync,
  };
}

export function saveCloudSyncConfig(
  patch: Partial<Pick<CloudSyncConfig, 'workerUrl' | 'syncToken' | 'lastSyncedAt' | 'autoSync'>>
): CloudSyncConfig {
  if (patch.workerUrl !== undefined) {
    const norm = normalizeWorkerUrl(patch.workerUrl);
    if (norm) safeNativeSet(CONFIG_KEYS.workerUrl, norm);
    else safeNativeRemove(CONFIG_KEYS.workerUrl);
  }
  if (patch.syncToken !== undefined) {
    const tok = patch.syncToken.trim();
    if (tok) safeNativeSet(CONFIG_KEYS.syncToken, tok);
    else safeNativeRemove(CONFIG_KEYS.syncToken);
  }
  if (patch.lastSyncedAt !== undefined) {
    if (patch.lastSyncedAt === null) safeNativeRemove(CONFIG_KEYS.lastSyncedAt);
    else safeNativeSet(CONFIG_KEYS.lastSyncedAt, String(patch.lastSyncedAt));
  }
  if (patch.autoSync !== undefined) {
    safeNativeSet(CONFIG_KEYS.autoSync, patch.autoSync ? 'true' : 'false');
  }
  return getCloudSyncConfig();
}

export function clearCloudSyncConfig(): CloudSyncConfig {
  safeNativeRemove(CONFIG_KEYS.workerUrl);
  safeNativeRemove(CONFIG_KEYS.syncToken);
  safeNativeRemove(CONFIG_KEYS.lastSyncedAt);
  safeNativeRemove(CONFIG_KEYS.autoSync);
  return getCloudSyncConfig();
}

export function getApiBaseUrl(): string {
  const cfg = getCloudSyncConfig();
  if (cfg.workerUrl) return cfg.workerUrl;
  const envBase =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_KAIROS_API_BASE;
  return normalizeWorkerUrl(envBase || '') || DEFAULT_FALLBACK_API_BASE;
}

export function readLocalSnapshot(): Record<string, string | null> {
  const keys: Record<string, string | null> = {};
  for (const key of SYNCED_STORAGE_KEYS) {
    keys[key] = safeNativeGet(key);
  }
  return keys;
}

export function computeSnapshotFingerprint(keys: Record<string, string | null>): string {
  const ordered: Record<string, string | null> = {};
  for (const k of SYNCED_STORAGE_KEYS) {
    ordered[k] = keys[k] ?? null;
  }
  return JSON.stringify(ordered);
}

function hasMeaningfulValue(key: SyncedStorageKey, raw: string | null): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;

  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object') return false;

    switch (key) {
      case 'kairos_macro_engine_state_v16': {
        const hasDays = parsed.daysData && typeof parsed.daysData === 'object' && Object.keys(parsed.daysData).length > 0;
        const hasTotals =
          parsed.matrixTotals &&
          typeof parsed.matrixTotals === 'object' &&
          Object.values(parsed.matrixTotals).some((v) => Number(v) !== 0);
        const hasPrev =
          parsed.matrixPrev &&
          typeof parsed.matrixPrev === 'object' &&
          Object.values(parsed.matrixPrev).some((v) => Number(v) !== 0);
        const hasCategoryScores =
          parsed.categoryScores &&
          typeof parsed.categoryScores === 'object' &&
          Object.values(parsed.categoryScores).some(
            (entry) => Boolean(entry && typeof entry === 'object' && Number((entry as { score?: unknown }).score) !== 0)
          );
        const hasNotes =
          parsed.dailyNotes && typeof parsed.dailyNotes === 'object' && Object.keys(parsed.dailyNotes).length > 0;
        return Boolean(hasDays || hasTotals || hasPrev || hasCategoryScores || hasNotes);
      }
      case 'forex_dashboard_data_v3':
        return Object.values(parsed).some((arr) => Array.isArray(arr) && arr.length > 0);
      case 'forex_dashboard_prev_totals_v1':
        return Object.keys(parsed).length > 0;
      case 'forex_dashboard_last_updated_v1':
        return typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim().length > 0;
      case 'kairos_pair_checklist_v1': {
        const hasFavs = Array.isArray(parsed.favorites) && parsed.favorites.length > 0;
        const hasRiskOverride = Boolean(parsed.riskOverride && parsed.riskOverride !== 'auto');
        const hasOilOverride = Boolean(
          (parsed.oilOverride && parsed.oilOverride !== 'auto') ||
            (parsed.oilCrashOverride && parsed.oilCrashOverride !== 'auto')
        );
        const hasAudSurge = Boolean(parsed.audRiskOnSurge);
        const entries = parsed.entries && typeof parsed.entries === 'object' ? Object.values(parsed.entries) : [];
        const hasEntry = entries.some((entry) => {
          if (!entry || typeof entry !== 'object') return false;
          const e = entry as { ssiLongPct?: unknown; p5Override?: unknown; note?: unknown; reviewed?: unknown };
          return (
            typeof e.ssiLongPct === 'number' ||
            (typeof e.p5Override === 'string' && e.p5Override !== 'auto') ||
            Boolean(String(e.note || '').trim()) ||
            Boolean(e.reviewed)
          );
        });
        return Boolean(hasFavs || hasRiskOverride || hasOilOverride || hasAudSurge || hasEntry);
      }
      case 'kairos_sentiment_definer_data': {
        const hasEventBias = (arr: unknown) =>
          Array.isArray(arr) &&
          arr.some(
            (e) =>
              e &&
              typeof e === 'object' &&
              (((e as { bias?: string }).bias && (e as { bias?: string }).bias !== 'none') ||
                ((e as { type?: string }).type && (e as { type?: string }).type !== 'none') ||
                Boolean(String((e as { note?: string }).note || '').trim()))
          );
        const st = parsed.state || {};
        const hasPillar = ['p2', 'p3', 'p4', 'p5'].some((k) => st[k] && st[k] !== 'neutral');
        const hasText = ['noteCB', 'noteGeo', 'p4Vix', 'p4Oil', 'p4Gold', 'p4Notes', 'p5Notes'].some((k) =>
          Boolean(String(parsed[k] || '').trim())
        );
        const checks = parsed.preTradeChecks || {};
        const hasChecks = Object.values(checks).some(Boolean);
        const nonDefaultPair =
          (parsed.baseCurrency && parsed.baseCurrency !== 'EUR') ||
          (parsed.quoteCurrency && parsed.quoteCurrency !== 'AUD');
        return Boolean(
          hasEventBias(parsed.baseEvents) ||
            hasEventBias(parsed.quoteEvents) ||
            hasPillar ||
            hasText ||
            hasChecks ||
            nonDefaultPair
        );
      }
      case 'forex_dashboard_recent_changes_v1':
        return Object.keys(parsed).length > 0;
      case 'central_bank_terminal_v2':
        return false;
      case 'kairos_cb_implied_overrides_v1':
        return Object.keys(parsed).length > 0;
      case 'kairos_cme_consensus_v1':
        return Array.isArray(parsed) && parsed.length > 0;
      case 'kairos_consensus_evals_v1':
        return Object.values(parsed).some((v) => v === 'green' || v === 'red');
      case 'kairos_risk_calc_prefs_v1':
        return typeof parsed.balance === 'number' && Number.isFinite(parsed.balance) && parsed.balance > 0;
      default:
        return true;
    }
  } catch {
    return false;
  }
}

export function hasLocalSyncedData(keys: Record<string, string | null> = readLocalSnapshot()): boolean {
  return SYNCED_STORAGE_KEYS.some((k) => hasMeaningfulValue(k, keys[k] ?? null));
}

export function applyRemoteSnapshot(remoteKeys: Record<string, string | null>): boolean {
  const beforeFp = computeSnapshotFingerprint(readLocalSnapshot());
  isApplyingRemote = true;
  try {
    for (const key of SYNCED_STORAGE_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(remoteKeys, key)) continue;
      const nextVal = remoteKeys[key];
      if (nextVal === null) {
        safeNativeRemove(key);
      } else if (typeof nextVal === 'string') {
        safeNativeSet(key, nextVal);
      }
    }
    const afterFp = computeSnapshotFingerprint(readLocalSnapshot());
    lastKnownFingerprint = afterFp;
    return beforeFp !== afterFp;
  } finally {
    isApplyingRemote = false;
  }
}

export function getLastKnownFingerprint(): string {
  if (!lastKnownFingerprint) {
    lastKnownFingerprint = computeSnapshotFingerprint(readLocalSnapshot());
  }
  return lastKnownFingerprint;
}

export function setLastKnownFingerprint(fp: string): void {
  lastKnownFingerprint = fp;
}

async function fetchSyncJson<T>(url: string, init: RequestInit = {}): Promise<{ status: number; data: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok && res.status !== 409) {
      const msg =
        parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : `HTTP ${res.status}`;
      throw new Error(msg);
    }
    if (parsed === null) {
      throw new Error('Invalid JSON response from sync server');
    }
    return { status: res.status, data: parsed as T };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkWorkerHealth(workerUrl: string): Promise<WorkerHealthResult> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) {
    throw new Error('Enter a valid https:// Cloudflare Worker URL.');
  }
  const { data } = await fetchSyncJson<WorkerHealthResult>(`${base}/health`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return data;
}

export async function pullCloudState(
  config: Pick<CloudSyncConfig, 'workerUrl' | 'syncToken'>
): Promise<PullStateResult> {
  const base = normalizeWorkerUrl(config.workerUrl);
  if (!base || !config.syncToken) {
    throw new Error('Worker URL and Sync Key are required.');
  }
  const { data } = await fetchSyncJson<PullStateResult>(`${base}/api/state`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'X-Kairos-Sync-Token': config.syncToken,
    },
  });
  return data;
}

export async function pushCloudState(
  config: Pick<CloudSyncConfig, 'workerUrl' | 'syncToken' | 'deviceId' | 'lastSyncedAt'>,
  opts: { force?: boolean; baseUpdatedAt?: number } = {}
): Promise<PushStateResult> {
  const base = normalizeWorkerUrl(config.workerUrl);
  if (!base || !config.syncToken) {
    throw new Error('Worker URL and Sync Key are required.');
  }
  const keys = readLocalSnapshot();
  const payload = {
    deviceId: config.deviceId,
    baseUpdatedAt: opts.baseUpdatedAt ?? config.lastSyncedAt ?? 0,
    force: Boolean(opts.force),
    keys,
  };

  const { status, data } = await fetchSyncJson<PushStateResult>(`${base}/api/state`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Kairos-Sync-Token': config.syncToken,
    },
    body: JSON.stringify(payload),
  });

  if (status === 409 || data.conflict) {
    return {
      ok: false,
      conflict: true,
      snapshot: data.snapshot,
    };
  }

  lastKnownFingerprint = computeSnapshotFingerprint(keys);
  return data;
}

/**
 * Intercepts localStorage writes on the synced Kairos keys without double-wrapping.
 * Only notifies when not applying a remote snapshot and the serialized value actually changed.
 */
export function installLocalStorageSyncBridge(onLocalMutation: () => void): () => void {
  if (
    typeof window === 'undefined' ||
    typeof Storage === 'undefined' ||
    !nativeSetItem ||
    !nativeRemoveItem ||
    !nativeGetItem
  ) {
    return () => {};
  }

  let active = true;

  Storage.prototype.setItem = function patchedSetItem(key: string, value: string) {
    const isLocal = this === window.localStorage;
    const prev = isLocal && SYNCED_KEY_SET.has(key) ? nativeGetItem.call(this, key) : null;
    nativeSetItem.call(this, key, value);
    if (active && isLocal && !isApplyingRemote && SYNCED_KEY_SET.has(key)) {
      const next = String(value);
      if (prev !== next) {
        onLocalMutation();
      }
    }
  };

  Storage.prototype.removeItem = function patchedRemoveItem(key: string) {
    const isLocal = this === window.localStorage;
    const prev = isLocal && SYNCED_KEY_SET.has(key) ? nativeGetItem.call(this, key) : null;
    nativeRemoveItem.call(this, key);
    if (active && isLocal && !isApplyingRemote && SYNCED_KEY_SET.has(key)) {
      if (prev !== null) {
        onLocalMutation();
      }
    }
  };

  return () => {
    active = false;
    Storage.prototype.setItem = nativeSetItem;
    Storage.prototype.removeItem = nativeRemoveItem;
  };
}

export function getSyncedAppSummary(): SyncedToolStatusItem[] {
  const calRaw = safeNativeGet('kairos_macro_engine_state_v16');
  let calHasData = false;
  let calDays = 0;
  if (calRaw) {
    try {
      const cal = JSON.parse(calRaw);
      calDays = cal?.daysData ? Object.keys(cal.daysData).length : 0;
      const hasTotals =
        cal?.matrixTotals && Object.values(cal.matrixTotals).some((v) => Number(v) !== 0);
      const hasNotes = cal?.dailyNotes && Object.keys(cal.dailyNotes).length > 0;
      calHasData = calDays > 0 || Boolean(hasTotals) || Boolean(hasNotes);
    } catch {
      calHasData = false;
    }
  }

  const valRaw = safeNativeGet('forex_dashboard_data_v3');
  const lockRaw = safeNativeGet('forex_dashboard_prev_totals_v1');
  let valHasData = Boolean(valRaw || lockRaw);
  let hasLock = Boolean(lockRaw);
  if (valRaw) {
    try {
      const val = JSON.parse(valRaw);
      valHasData = val && typeof val === 'object' && Object.keys(val).length > 0;
    } catch {
      valHasData = false;
    }
  }

  const pcRaw = safeNativeGet('kairos_pair_checklist_v1');
  let pcHasData = false;
  let pcDetail = 'empty';
  if (pcRaw) {
    try {
      const pc = JSON.parse(pcRaw);
      const favCount = Array.isArray(pc?.favorites) ? pc.favorites.length : 0;
      const entriesObj = pc?.entries && typeof pc.entries === 'object' ? Object.values(pc.entries) : [];
      const activeEntries = entriesObj.filter((entry) => {
        if (!entry || typeof entry !== 'object') return false;
        const e = entry as { ssiLongPct?: unknown; p5Override?: unknown; note?: unknown; reviewed?: unknown };
        return (
          typeof e.ssiLongPct === 'number' ||
          (typeof e.p5Override === 'string' && e.p5Override !== 'auto') ||
          Boolean(String(e.note || '').trim()) ||
          Boolean(e.reviewed)
        );
      }).length;
      const hasOverride =
        Boolean(pc?.riskOverride && pc.riskOverride !== 'auto') ||
        Boolean(pc?.oilOverride && pc.oilOverride !== 'auto') ||
        Boolean(pc?.oilCrashOverride && pc.oilCrashOverride !== 'auto') ||
        Boolean(pc?.audRiskOnSurge);
      pcHasData = favCount > 0 || activeEntries > 0 || hasOverride;
      if (activeEntries > 0) pcDetail = `${activeEntries} pairs`;
      else if (favCount > 0) pcDetail = `${favCount} fav`;
      else if (hasOverride) pcDetail = 'override';
    } catch {
      pcHasData = false;
    }
  }

  const qdRaw = safeNativeGet('kairos_sentiment_definer_data');
  let qdHasData = false;
  let qdPair = '';
  if (qdRaw) {
    try {
      const qd = JSON.parse(qdRaw);
      qdHasData = Boolean(qd && typeof qd === 'object');
      if (qd?.baseCurrency && qd?.quoteCurrency) {
        qdPair = `${qd.baseCurrency}/${qd.quoteCurrency}`;
      }
    } catch {
      qdHasData = false;
    }
  }

  const cbOvRaw = safeNativeGet('kairos_cb_implied_overrides_v1');
  let cbCount = 0;
  if (cbOvRaw) {
    try {
      const cb = JSON.parse(cbOvRaw);
      cbCount = cb && typeof cb === 'object' ? Object.keys(cb).length : 0;
    } catch {
      cbCount = 0;
    }
  }

  const consRaw = safeNativeGet('kairos_consensus_evals_v1');
  let consCount = 0;
  if (consRaw) {
    try {
      const cons = JSON.parse(consRaw);
      consCount =
        cons && typeof cons === 'object'
          ? Object.values(cons).filter((v) => v === 'green' || v === 'red').length
          : 0;
    } catch {
      consCount = 0;
    }
  }
  const cmeRaw = safeNativeGet('kairos_cme_consensus_v1');
  let cmeCount = 0;
  if (cmeRaw) {
    try {
      const cme = JSON.parse(cmeRaw);
      cmeCount = Array.isArray(cme) ? cme.length : 0;
    } catch {
      cmeCount = 0;
    }
  }

  const calcRaw = safeNativeGet('kairos_risk_calc_prefs_v1');
  let calcSavedBalance = 0;
  let calcSavedCurr = 'USD';
  if (calcRaw) {
    try {
      const c = JSON.parse(calcRaw);
      if (typeof c?.balance === 'number' && Number.isFinite(c.balance) && c.balance > 0) {
        calcSavedBalance = c.balance;
        if (typeof c?.acctCurr === 'string' && c.acctCurr) calcSavedCurr = c.acctCurr;
      }
    } catch {
      calcSavedBalance = 0;
    }
  }

  return [
    {
      id: 'calendar',
      hasData: calHasData,
      detail: calHasData ? `${calDays}d` : 'empty',
    },
    {
      id: 'valuation',
      hasData: valHasData,
      detail: hasLock ? 'locked' : valHasData ? 'active' : 'empty',
    },
    {
      id: 'centralBanks',
      hasData: cbCount > 0,
      detail: cbCount > 0 ? `${cbCount} override${cbCount > 1 ? 's' : ''}` : 'live',
    },
    {
      id: 'pairChecklist',
      hasData: pcHasData,
      detail: pcDetail,
    },
    {
      id: 'quantDesk',
      hasData: qdHasData,
      detail: qdPair || (qdHasData ? 'active' : 'empty'),
    },
    {
      id: 'consensus',
      hasData: consCount > 0 || cmeCount > 0,
      detail:
        consCount > 0 && cmeCount > 0
          ? `${consCount} eval · ${cmeCount} CME`
          : consCount > 0
          ? `${consCount} eval`
          : cmeCount > 0
          ? `${cmeCount} CME`
          : 'empty',
    },
    {
      id: 'riskCalculator',
      hasData: calcSavedBalance > 0,
      detail: calcSavedBalance > 0 ? `${calcSavedCurr} ${calcSavedBalance.toLocaleString()}` : 'default',
    },
  ];
}
