import { useState, useEffect } from 'react';
import {
  X,
  Cloud,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Download,
  Upload,
  Unplug,
  Activity,
} from 'lucide-react';
import { Language } from '../types';
import { UseCloudSyncResult } from '../hooks/useCloudSync';
import { DEFAULT_WORKER_URL, getSyncedAppSummary } from '../utils/cloudSync';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  cloudSync: UseCloudSyncResult;
}

export function CloudSyncModal({
  isOpen,
  onClose,
  language,
  cloudSync,
}: CloudSyncModalProps) {
  const isEs = language === 'es';
  const [workerUrlInput, setWorkerUrlInput] = useState(
    cloudSync.config.workerUrl || DEFAULT_WORKER_URL
  );
  const [syncTokenInput, setSyncTokenInput] = useState(cloudSync.config.syncToken);
  const [showToken, setShowToken] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setWorkerUrlInput(cloudSync.config.workerUrl || DEFAULT_WORKER_URL);
      setSyncTokenInput(cloudSync.config.syncToken);
    }
  }, [isOpen, cloudSync.config.workerUrl, cloudSync.config.syncToken]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toolSummary = getSyncedAppSummary();
  const isConfigured = Boolean(cloudSync.config.workerUrl && cloudSync.config.syncToken);
  const isSyncing = cloudSync.status === 'syncing';

  const toolLabels: Record<
    'calendar' | 'valuation' | 'centralBanks' | 'pairChecklist' | 'quantDesk' | 'consensus' | 'riskCalculator',
    string
  > = {
    calendar: isEs ? 'Filtro de Calendario' : 'Calendar Filter',
    valuation: isEs ? 'Valoración + Bloqueo Semanal' : 'Valuation + Prior Week Lock',
    centralBanks: isEs ? 'Bancos Centrales' : 'Central Banks',
    pairChecklist: isEs ? 'Checklist de Pares (28)' : 'Pair Checklist (28)',
    quantDesk: isEs ? 'Quant Desk (5 Pilares)' : 'Quant Desk (5 Pillars)',
    consensus: isEs ? 'Consenso' : 'Consensus',
    riskCalculator: isEs ? 'Calculadora (Default)' : 'Risk Calculator Default',
  };

  const handleTest = async () => {
    setIsTesting(true);
    await cloudSync.testConnection(workerUrlInput);
    setIsTesting(false);
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    await cloudSync.connectAndSync(workerUrlInput, syncTokenInput);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 overflow-y-auto overscroll-contain print:hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEs ? 'Sincronización en la Nube' : 'Cloud Sync'}
    >
      <div
        className="w-full max-w-xl bg-[var(--surface)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)] font-sans overflow-hidden [contain:layout_style_paint]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between bg-[var(--surface-2)]">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-4 h-4 text-[var(--accent)]" />
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent)] block">
                // CLOUDFLARE KV SYNC
              </span>
              <h2 className="text-sm font-semibold text-[var(--ink)] tracking-tight">
                {isEs ? 'Sincronizar entre Dispositivos' : 'Sync Across Devices'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-[2px] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
            aria-label={isEs ? 'Cerrar' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto overscroll-contain">
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            {isEs
              ? 'Sincroniza tus herramientas entre laptop, teléfono o tablet con tu Cloudflare Worker privado. Tu clave nunca se guarda en GitHub.'
              : 'Keep your tools synced across laptop, phone, and tablet with your private Cloudflare Worker. Your sync key never touches GitHub.'}
          </p>

          {/* Conflict Alert */}
          {cloudSync.status === 'conflict' && (
            <div className="p-3.5 bg-[#F59E0B]/10 border border-[#F59E0B]/40 rounded-[2px] space-y-3">
              <div className="flex items-start gap-2 text-xs text-[#F59E0B]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-mono font-semibold uppercase tracking-wider text-[11px]">
                    {isEs ? 'Conflicto de Sincronización' : 'Sync Conflict'}
                  </div>
                  <p className="text-[var(--ink-secondary)] mt-0.5 text-[11px]">
                    {isEs
                      ? 'Hay datos más nuevos en la nube desde otro dispositivo. Elige qué copia conservar:'
                      : 'The cloud has newer changes from another device. Pick which copy to keep:'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => cloudSync.pullFromCloud()}
                  disabled={isSyncing}
                  className="h-8 px-3 rounded-[2px] bg-[var(--ink)] text-[var(--bg)] text-[11px] font-mono font-semibold uppercase tracking-wider cursor-pointer flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isEs ? 'Usar Nube' : 'Pull Cloud Data'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => cloudSync.pushToCloud(true)}
                  disabled={isSyncing}
                  className="h-8 px-3 rounded-[2px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--line-strong)] text-[var(--ink)] text-[11px] font-mono font-semibold uppercase tracking-wider cursor-pointer flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isEs ? 'Sobrescribir con Local' : 'Force Push Local'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Synced Status Strip */}
          {cloudSync.status === 'synced' && !cloudSync.error && (
            <div className="p-2.5 bg-[#10B981]/10 border border-[#10B981]/30 rounded-[2px] text-xs text-[#10B981] flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono text-[11px]">
                {isEs
                  ? `Sync activo — ${toolSummary.length} herramientas conectadas`
                  : `Cloud sync active — all ${toolSummary.length} tools synced`}
              </span>
            </div>
          )}

          {/* Error Banner */}
          {cloudSync.error && cloudSync.status !== 'conflict' && (
            <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-[2px] text-xs text-[#EF4444] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-mono text-[11px]">{cloudSync.error}</span>
            </div>
          )}

          {/* Credentials Form */}
          <form onSubmit={handleConnect} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                Cloudflare Worker URL
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  placeholder="https://kairos-macro-sync.yourname.workers.dev"
                  value={workerUrlInput}
                  onChange={(e) => setWorkerUrlInput(e.target.value)}
                  className="w-full min-w-0 flex-1 h-9 px-3 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-xs font-mono text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  required
                />
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={isTesting || !workerUrlInput.trim()}
                  className="h-9 px-3 rounded-[2px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--line-strong)] text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ink)] cursor-pointer shrink-0 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Activity className={`w-3.5 h-3.5 text-[var(--accent)] ${isTesting ? 'animate-pulse' : ''}`} />
                  <span>{isTesting ? '...' : isEs ? 'Probar' : 'Test Worker'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                {isEs ? 'Clave Privada de Sincronización (SYNC_TOKEN)' : 'Private Sync Key (SYNC_TOKEN)'}
              </label>
              <div className="relative">
                <input
                  type={showToken ? 'text' : 'password'}
                  placeholder="Enter your Worker SYNC_TOKEN secret"
                  value={syncTokenInput}
                  onChange={(e) => setSyncTokenInput(e.target.value)}
                  className="w-full h-9 pl-3 pr-9 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-xs font-mono text-[var(--ink)] outline-none focus:border-[var(--accent)]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                >
                  {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Health Pills */}
            {cloudSync.health && (
              <div className="flex flex-wrap gap-2 pt-1 font-mono text-[10px]">
                {[
                  { label: 'Worker', ok: cloudSync.health.ok },
                  { label: 'KV Store', ok: cloudSync.health.hasKv },
                  { label: 'Worker Secret', ok: cloudSync.health.hasSyncToken },
                  { label: 'FRED API', ok: cloudSync.health.hasFredKey },
                ].map((pill) => (
                  <span
                    key={pill.label}
                    className={`px-2 py-0.5 rounded-[2px] border flex items-center gap-1 ${
                      pill.ok
                        ? 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30'
                        : 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {pill.label}: {pill.ok ? 'READY' : 'MISSING'}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cloudSync.config.autoSync}
                  onChange={(e) => cloudSync.setAutoSync(e.target.checked)}
                  className="accent-[#3B82F6] cursor-pointer"
                />
                <span>{isEs ? 'Auto-sincronizar cambios' : 'Auto-sync changes'}</span>
              </label>

              <button
                type="submit"
                disabled={isSyncing}
                className="h-9 px-4 rounded-[2px] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 text-xs font-mono font-semibold uppercase tracking-[0.08em] cursor-pointer flex items-center gap-2 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>
                  {isSyncing
                    ? isEs
                      ? 'Sincronizando...'
                      : 'Syncing...'
                    : isConfigured
                    ? isEs
                      ? 'Guardar y Sincronizar'
                      : 'Save & Sync'
                    : isEs
                    ? 'Conectar y Sincronizar'
                    : 'Connect & Sync'}
                </span>
              </button>
            </div>
          </form>

          {/* Synced Tools Summary */}
          <div className="border-t border-[var(--line)] pt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
              <span>
                {isEs
                  ? `Herramientas Sincronizadas (${toolSummary.length})`
                  : `Synced Tools (${toolSummary.length})`}
              </span>
              {cloudSync.lastSyncedAt && (
                <span>
                  {isEs ? 'Último Sync:' : 'Last Synced:'}{' '}
                  {new Date(cloudSync.lastSyncedAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {toolSummary.map((item) => (
                <div
                  key={item.id}
                  className="px-3 py-2 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] flex items-center justify-between text-xs"
                >
                  <span className="text-[var(--ink-secondary)] truncate">{toolLabels[item.id]}</span>
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] border shrink-0 ml-2 ${
                      item.hasData
                        ? 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30'
                        : 'text-[var(--ink-muted)] bg-[var(--surface-2)] border-[var(--line)]'
                    }`}
                  >
                    {item.detail}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Manual Sync Controls */}
          {isConfigured && (
            <div className="border-t border-[var(--line)] pt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => cloudSync.syncNow()}
                  disabled={isSyncing}
                  className="h-8 px-3 rounded-[2px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--line-strong)] text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ink)] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 text-[var(--accent)] ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isEs ? 'Sincronizar Ahora' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => cloudSync.pullFromCloud()}
                  disabled={isSyncing}
                  className="h-8 px-3 rounded-[2px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--line)] text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ink-secondary)] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  <span>{isEs ? 'Nube → Local' : 'Pull Cloud'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => cloudSync.pushToCloud(true)}
                  disabled={isSyncing}
                  className="h-8 px-3 rounded-[2px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--line)] text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ink-secondary)] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" />
                  <span>{isEs ? 'Local → Nube' : 'Push Local'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => cloudSync.disconnect()}
                className="h-8 px-3 rounded-[2px] bg-transparent hover:bg-[#EF4444]/10 border border-[var(--line)] hover:border-[#EF4444]/40 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#EF4444] cursor-pointer flex items-center gap-1.5"
              >
                <Unplug className="w-3 h-3" />
                <span>{isEs ? 'Desconectar' : 'Disconnect'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
