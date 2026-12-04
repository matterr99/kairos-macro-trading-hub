import { useState, useEffect, useMemo, useRef } from 'react';
import {
  BookOpen,
  Plus,
  Download,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  RotateCw,
  Award,
} from 'lucide-react';
import { Language } from '../types';
import { PAIRS_LIST } from '../data/macroData';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';

export const TRADE_JOURNAL_STORAGE_KEY = 'kairos_trade_journal_v1';
export const JOURNAL_DRAFT_SESSION_KEY = 'kairos_journal_draft_v1';

export type AccountMode = 'step1' | 'step2';
export type TradeModel = 'standard' | 'secondary' | 'news';
export type TradeGrade = 'A+' | 'A' | 'B';
export type TradeOutcome = 'OPEN' | 'WIN' | 'LOSS' | 'BE';

export interface PropAccount {
  id: number;
  name: string;
  startingBalance: number;
}

export interface JournalTrade {
  id: string;
  date: string;
  accountId: number;
  pair: string;
  direction: 'BUY' | 'SELL';
  model: TradeModel;
  grade: TradeGrade;
  riskPct: number;
  outcome: TradeOutcome;
  rMultiple: number;
  notes: string;
}

export interface TradeJournalState {
  mode: AccountMode;
  accounts: PropAccount[];
  trades: JournalTrade[];
}

export interface TradeJournalProps {
  language?: Language;
  onReturnToHub?: () => void;
}

const DEFAULT_ACCOUNTS: PropAccount[] = [
  { id: 1, name: 'Account #1', startingBalance: 100000 },
  { id: 2, name: 'Account #2', startingBalance: 100000 },
  { id: 3, name: 'Account #3', startingBalance: 100000 },
  { id: 4, name: 'Account #4', startingBalance: 100000 },
];

function loadInitialJournal(): TradeJournalState {
  try {
    const raw = localStorage.getItem(TRADE_JOURNAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          mode: parsed.mode === 'step2' ? 'step2' : 'step1',
          accounts:
            Array.isArray(parsed.accounts) && parsed.accounts.length === 4
              ? parsed.accounts
              : DEFAULT_ACCOUNTS,
          trades: Array.isArray(parsed.trades) ? parsed.trades : [],
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    mode: 'step1',
    accounts: DEFAULT_ACCOUNTS,
    trades: [],
  };
}

export function TradeJournal({ language = 'en', onReturnToHub }: TradeJournalProps) {
  const isEs = language === 'es';
  const [state, setState] = useState<TradeJournalState>(() => loadInitialJournal());
  const [filterAccount, setFilterAccount] = useState<number | 'ALL'>('ALL');
  const [filterOutcome, setFilterOutcome] = useState<TradeOutcome | 'ALL'>('ALL');

  // Determine next account in cyclical rotation (fewest trades, tie-break by lowest id)
  const nextRotationAccountId = useMemo(() => {
    const counts = new Map<number, number>();
    for (const acc of state.accounts) counts.set(acc.id, 0);
    for (const tr of state.trades) {
      counts.set(tr.accountId, (counts.get(tr.accountId) || 0) + 1);
    }
    let bestId = state.accounts[0]?.id ?? 1;
    let minCount = Infinity;
    for (const acc of state.accounts) {
      const c = counts.get(acc.id) ?? 0;
      if (c < minCount) {
        minCount = c;
        bestId = acc.id;
      }
    }
    return bestId;
  }, [state.accounts, state.trades]);

  // New trade form state
  const [pair, setPair] = useState<string>('EURUSD');
  const [direction, setDirection] = useState<'BUY' | 'SELL'>('BUY');
  const [accountId, setAccountId] = useState<number>(nextRotationAccountId);
  const [model, setModel] = useState<TradeModel>('standard');
  const [grade, setGrade] = useState<TradeGrade>('A+');
  const [riskPctInput, setRiskPctInput] = useState<string>(state.mode === 'step1' ? '2.0' : '0.5');
  const [outcome, setOutcome] = useState<TradeOutcome>('OPEN');
  const [rMultipleInput, setRMultipleInput] = useState<string>('0');
  const [date, setDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState<string>('');
  const [draftNotice, setDraftNotice] = useState<boolean>(false);
  const [editingR, setEditingR] = useState<{ id: string; raw: string } | null>(null);
  const [editingBalance, setEditingBalance] = useState<{ id: number; raw: string } | null>(null);
  const didMountRef = useRef<boolean>(false);

  // Sync journal state to localStorage only after mount (prevents empty writes on fresh devices)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    try {
      localStorage.setItem(TRADE_JOURNAL_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  // Check for one-time Quant Desk handoff draft
  useEffect(() => {
    try {
      const rawDraft = sessionStorage.getItem(JOURNAL_DRAFT_SESSION_KEY);
      if (!rawDraft) return;
      sessionStorage.removeItem(JOURNAL_DRAFT_SESSION_KEY);
      const draft = JSON.parse(rawDraft);
      if (draft && typeof draft === 'object') {
        if (typeof draft.pair === 'string' && PAIRS_LIST.includes(draft.pair)) {
          setPair(draft.pair);
        }
        if (draft.direction === 'BUY' || draft.direction === 'SELL') {
          setDirection(draft.direction);
        }
        if (draft.model === 'standard' || draft.model === 'secondary' || draft.model === 'news') {
          setModel(draft.model);
        }
        if (draft.grade === 'A+' || draft.grade === 'A' || draft.grade === 'B') {
          setGrade(draft.grade);
        }
        if (draft.accountMode === 'step1' || draft.accountMode === 'step2') {
          setState((prev) => ({ ...prev, mode: draft.accountMode }));
          setRiskPctInput(draft.accountMode === 'step1' ? '2.0' : '0.5');
        }
        if (typeof draft.notes === 'string') {
          setNotes(draft.notes);
        }
        setAccountId(nextRotationAccountId);
        setDraftNotice(true);
      }
    } catch {
      // ignore
    }
  }, [nextRotationAccountId]);

  const accountStats = useMemo(() => {
    return state.accounts.map((acc) => {
      const accTrades = state.trades.filter((t) => t.accountId === acc.id);
      const openCount = accTrades.filter((t) => t.outcome === 'OPEN').length;
      const closed = accTrades.filter((t) => t.outcome !== 'OPEN');
      let pnlPct = 0;
      for (const t of closed) {
        const effectiveR =
          t.outcome === 'WIN'
            ? Math.abs(t.rMultiple)
            : t.outcome === 'LOSS'
            ? -Math.abs(t.rMultiple || 1)
            : 0;
        pnlPct += t.riskPct * effectiveR;
      }
      const pnlUsd = (acc.startingBalance * pnlPct) / 100;
      return {
        ...acc,
        totalTrades: accTrades.length,
        openCount,
        pnlPct: Number(pnlPct.toFixed(2)),
        pnlUsd: Number(pnlUsd.toFixed(2)),
        isNextRotation: acc.id === nextRotationAccountId,
        withdrawalReady: state.mode === 'step2' && pnlPct >= 2.0,
      };
    });
  }, [state.accounts, state.trades, state.mode, nextRotationAccountId]);

  const analytics = useMemo(() => {
    const closed = state.trades.filter((t) => t.outcome !== 'OPEN');
    const wins = closed.filter((t) => t.outcome === 'WIN');
    const losses = closed.filter((t) => t.outcome === 'LOSS');
    let grossWinR = 0;
    let grossLossR = 0;
    let netR = 0;

    for (const t of closed) {
      const r =
        t.outcome === 'WIN'
          ? Math.abs(t.rMultiple)
          : t.outcome === 'LOSS'
          ? -Math.abs(t.rMultiple || 1)
          : 0;
      netR += r;
      if (r > 0) grossWinR += r;
      if (r < 0) grossLossR += Math.abs(r);
    }

    const winRate = closed.length > 0 ? Math.round((wins.length / closed.length) * 100) : 0;
    const profitFactor =
      grossLossR > 0 ? (grossWinR / grossLossR).toFixed(2) : grossWinR > 0 ? '∞' : '0.00';
    const expectancyR = closed.length > 0 ? (netR / closed.length).toFixed(2) : '0.00';

    return {
      closedCount: closed.length,
      winCount: wins.length,
      lossCount: losses.length,
      winRate,
      netR: Number(netR.toFixed(2)),
      profitFactor,
      expectancyR,
    };
  }, [state.trades]);

  const hasOpenInStep1 =
    state.mode === 'step1' && state.trades.some((t) => t.outcome === 'OPEN');

  const filteredTrades = useMemo(() => {
    return state.trades
      .filter((t) => {
        if (filterAccount !== 'ALL' && t.accountId !== filterAccount) return false;
        if (filterOutcome !== 'ALL' && t.outcome !== filterOutcome) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.trades, filterAccount, filterOutcome]);

  const handleAddTrade = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRisk = parseFloat(riskPctInput);
    const defaultRisk = state.mode === 'step1' ? 2.0 : 0.5;
    const safeRisk = Number.isFinite(parsedRisk)
      ? Math.min(10, Math.max(0.1, parsedRisk))
      : defaultRisk;

    const parsedR = parseFloat(rMultipleInput);
    const rawR = Number.isFinite(parsedR) ? parsedR : 0;
    const normalizedR =
      outcome === 'WIN'
        ? Number((rawR > 0 ? rawR : Math.abs(rawR) || 2).toFixed(2))
        : outcome === 'LOSS'
        ? Number((rawR < 0 ? rawR : -(Math.abs(rawR) || 1)).toFixed(2))
        : 0;

    const newTrade: JournalTrade = {
      id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date,
      accountId,
      pair,
      direction,
      model,
      grade,
      riskPct: Number(safeRisk.toFixed(2)),
      outcome,
      rMultiple: normalizedR,
      notes: notes.trim(),
    };
    setState((prev) => ({
      ...prev,
      trades: [newTrade, ...prev.trades],
    }));
    setNotes('');
    setDraftNotice(false);
    // Advance default account selection to next rotation account
    const nextCounts = new Map<number, number>();
    state.accounts.forEach((a) => nextCounts.set(a.id, 0));
    [newTrade, ...state.trades].forEach((tr) =>
      nextCounts.set(tr.accountId, (nextCounts.get(tr.accountId) || 0) + 1)
    );
    let bestId = 1;
    let bestMin = Infinity;
    for (const acc of state.accounts) {
      const c = nextCounts.get(acc.id) ?? 0;
      if (c < bestMin) {
        bestMin = c;
        bestId = acc.id;
      }
    }
    setAccountId(bestId);
  };

  const handleUpdateTradeOutcome = (tradeId: string, nextOutcome: TradeOutcome) => {
    setState((prev) => ({
      ...prev,
      trades: prev.trades.map((t) => {
        if (t.id !== tradeId) return t;
        let nextR = t.rMultiple;
        if (nextOutcome === 'WIN' && nextR <= 0) nextR = 2;
        if (nextOutcome === 'LOSS' && nextR >= 0) nextR = -1;
        if (nextOutcome === 'BE' || nextOutcome === 'OPEN') nextR = 0;
        return { ...t, outcome: nextOutcome, rMultiple: nextR };
      }),
    }));
  };

  const handleUpdateTradeR = (tradeId: string, val: number) => {
    if (!Number.isFinite(val)) return;
    setState((prev) => ({
      ...prev,
      trades: prev.trades.map((t) => {
        if (t.id !== tradeId) return t;
        const normalized =
          t.outcome === 'WIN'
            ? Math.abs(val)
            : t.outcome === 'LOSS'
            ? -Math.abs(val)
            : val;
        return { ...t, rMultiple: normalized };
      }),
    }));
  };

  const handleDeleteTrade = (tradeId: string) => {
    setState((prev) => ({
      ...prev,
      trades: prev.trades.filter((t) => t.id !== tradeId),
    }));
  };

  const handleUpdateAccountBalance = (id: number, balance: number) => {
    if (!Number.isFinite(balance) || balance <= 0) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === id ? { ...a, startingBalance: balance } : a)),
    }));
  };

  const handleExportCSV = () => {
    const header = ['Date', 'Account', 'Pair', 'Direction', 'Model', 'Grade', 'Risk%', 'Outcome', 'R', 'Notes'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      header.map(esc).join(','),
      ...state.trades.map((t) =>
        [t.date, `Account #${t.accountId}`, t.pair, t.direction, t.model, t.grade, t.riskPct, t.outcome, t.rMultiple, t.notes]
          .map(esc)
          .join(',')
      ),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kairos-trade-journal-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kairos-trade-journal-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full bg-[var(--bg)] text-[var(--ink)] font-sans antialiased min-h-screen pb-16 transition-colors">
      <ToolHeader
        onReturnToHub={onReturnToHub}
        language={language}
        eyebrow="EXECUTION & RISK LEDGER"
        tags={[
          state.mode === 'step1' ? 'CHALLENGE STEP 1 · 4 ACCOUNTS' : 'FUNDED STEP 2 · A+ ONLY',
          'CLOUD SYNCED',
        ]}
        title={isEs ? 'Diario de Trading y Rotación de 4 Cuentas' : 'Trade Journal & 4-Account Rotation'}
        subtitle={
          isEs
            ? 'Control cíclico de 4 cuentas de fondeo, cumplimiento de reglas del curso (2% Paso 1 / 0.5–1% Paso 2) y métricas de expectativa.'
            : 'Cyclical 4-account prop rotation tracker, course risk guardrails (2% Step 1 / 0.5–1% Funded), and R-multiple performance analytics.'
        }
        actions={
          <>
            <div className="inline-flex rounded-[2px] border border-[var(--line-strong)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setState((p) => ({ ...p, mode: 'step1' }));
                  setRiskPctInput('2.0');
                }}
                className={`h-9 px-3 text-[11px] font-semibold uppercase tracking-wider cursor-pointer ${
                  state.mode === 'step1'
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {isEs ? 'Paso 1 (2%)' : 'Step 1 (2%)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setState((p) => ({ ...p, mode: 'step2' }));
                  setRiskPctInput('0.5');
                }}
                className={`h-9 px-3 text-[11px] font-semibold uppercase tracking-wider cursor-pointer border-l border-[var(--line)] ${
                  state.mode === 'step2'
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {isEs ? 'Fondeada (0.5–1%)' : 'Funded (0.5–1%)'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCSV}
              className="h-9 px-3 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--line)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)] cursor-pointer flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportJSON}
              className="h-9 px-3 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--line)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)] cursor-pointer flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
          </>
        }
      />

      <ToolGuide
        language={language}
        title={isEs ? 'Diario y Rotación Cíclica' : 'Journal & 4-Account Rotation'}
        whatItDoes={
          isEs
            ? 'Lleva el registro de tus operaciones sincronizado entre dispositivos y calcula automáticamente cuál de tus 4 cuentas toca usar en la rotación cíclica.'
            : 'Logs your fundamental trades across all devices and automatically highlights which of your 4 prop accounts is next in cyclical rotation.'
        }
        steps={
          isEs
            ? [
                'Elige Paso 1 (4 cuentas al 2%) o Fondeada Paso 2 (0.5–1% solo setups A+).',
                'Registra el setup manualmente o envíalo en 1 clic desde Quant Desk.',
                'Actualiza el resultado (WIN/LOSS/BE) y R-múltiple al cerrar la operación.',
              ]
            : [
                'Select Challenge Step 1 (4 accounts at 2%) or Funded Step 2 (0.5–1% A+ setups only).',
                'Log a trade manually or send it in 1 click directly from Quant Desk.',
                'Update Outcome (WIN/LOSS/BE) and R-multiple once the position closes.',
              ]
        }
        keyRule={
          isEs
            ? 'Paso 1: rota entre las 4 cuentas y cierra todo antes del fin de semana. Paso 2: retira al alcanzar +2%.'
            : 'Step 1: rotate across 4 accounts with zero weekend holds. Step 2: mandatory 2% withdrawal discipline.'
        }
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 font-mono">
        {hasOpenInStep1 && (
          <div className="bg-[var(--surface)] border border-[#F59E0B]/40 rounded-[2px] px-4 py-3 flex items-center gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span className="font-sans text-[var(--ink-secondary)]">
              <strong className="font-mono uppercase text-[#F59E0B] mr-1.5">
                {isEs ? 'Regla Fin de Semana (Paso 1):' : 'Weekend Guardrail (Step 1):'}
              </strong>
              {isEs
                ? 'Tienes operaciones abiertas en modo Challenge Paso 1. Recuerda cerrar posiciones antes del cierre del viernes.'
                : 'You have OPEN trade(s) in Challenge Step 1. Remember the course rule: no weekend holds on Step 1 challenges.'}
            </span>
          </div>
        )}

        {draftNotice && (
          <div className="bg-[#3B82F6]/10 border border-[#3B82F6]/40 rounded-[2px] px-4 py-2.5 flex items-center gap-2 text-xs text-[var(--accent)]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-sans">
              {isEs
                ? 'Setup importado desde Quant Desk. Revisa la cuenta sugerida en rotación y guarda la operación.'
                : 'Setup pre-filled from Quant Desk. Verify the suggested rotation account below and log the trade.'}
            </span>
          </div>
        )}

        {/* 4 Account Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {accountStats.map((acc) => (
            <div
              key={acc.id}
              className={`macro-panel p-4 space-y-3 border-l-2 ${
                acc.isNextRotation ? 'border-l-[#3B82F6]' : 'border-l-[var(--line-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--ink)]">{acc.name}</span>
                {acc.isNextRotation && (
                  <span className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-semibold bg-[#3B82F6]/15 text-[var(--accent)] border border-[#3B82F6]/40 inline-flex items-center gap-1">
                    <RotateCw className="w-2.5 h-2.5" />
                    {isEs ? 'SIGUIENTE' : 'NEXT UP'}
                  </span>
                )}
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`text-xl font-bold tabular-nums ${
                    acc.pnlPct > 0
                      ? 'text-[#10B981]'
                      : acc.pnlPct < 0
                      ? 'text-[#EF4444]'
                      : 'text-[var(--ink)]'
                  }`}
                >
                  {acc.pnlPct > 0 ? `+${acc.pnlPct}%` : `${acc.pnlPct}%`}
                </span>
                <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                  {acc.pnlUsd >= 0 ? `+$${acc.pnlUsd.toLocaleString()}` : `-$${Math.abs(acc.pnlUsd).toLocaleString()}`}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-[10px] text-[var(--ink-muted)]">
                <span>
                  {acc.totalTrades} {isEs ? 'ops' : 'trades'} · {acc.openCount}{' '}
                  {isEs ? 'abiertas' : 'open'}
                </span>
                <div className="flex items-center gap-1">
                  <span>$</span>
                  <input
                    type="number"
                    min="100"
                    step="500"
                    value={editingBalance?.id === acc.id ? editingBalance.raw : String(acc.startingBalance)}
                    onFocus={() => setEditingBalance({ id: acc.id, raw: String(acc.startingBalance) })}
                    onChange={(e) => setEditingBalance({ id: acc.id, raw: e.target.value })}
                    onBlur={() => {
                      if (editingBalance?.id === acc.id) {
                        const val = parseFloat(editingBalance.raw);
                        if (Number.isFinite(val) && val > 0) {
                          handleUpdateAccountBalance(acc.id, val);
                        }
                        setEditingBalance(null);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                      if (e.key === 'Escape') setEditingBalance(null);
                    }}
                    className="w-20 bg-[var(--bg-subtle)] border border-[var(--line)] px-1.5 py-0.5 rounded-[2px] text-[10px] text-[var(--ink)] text-right tabular-nums outline-none focus:border-[var(--accent)]"
                    aria-label={`${acc.name} balance`}
                  />
                </div>
              </div>

              {acc.withdrawalReady && (
                <div className="px-2 py-1 rounded-[2px] bg-[#10B981]/10 border border-[#10B981]/30 text-[10px] text-[#10B981] flex items-center gap-1.5">
                  <Award className="w-3 h-3" />
                  <span>{isEs ? 'Meta +2% de retiro alcanzada' : '+2% Withdrawal Target Reached'}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Analytics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="macro-panel p-3.5 space-y-1">
            <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider">
              {isEs ? 'Win Rate (Cerradas)' : 'Win Rate (Closed)'}
            </span>
            <div className="text-lg font-bold text-[var(--ink)] tabular-nums">
              {analytics.winRate}%{' '}
              <span className="text-[11px] font-normal text-[var(--ink-muted)]">
                ({analytics.winCount}W / {analytics.lossCount}L)
              </span>
            </div>
          </div>

          <div className="macro-panel p-3.5 space-y-1">
            <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider">
              {isEs ? 'Retorno Neto (R)' : 'Net R-Multiple'}
            </span>
            <div
              className={`text-lg font-bold tabular-nums ${
                analytics.netR > 0
                  ? 'text-[#10B981]'
                  : analytics.netR < 0
                  ? 'text-[#EF4444]'
                  : 'text-[var(--ink)]'
              }`}
            >
              {analytics.netR > 0 ? `+${analytics.netR}R` : `${analytics.netR}R`}
            </div>
          </div>

          <div className="macro-panel p-3.5 space-y-1">
            <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider">
              Profit Factor
            </span>
            <div className="text-lg font-bold text-[var(--ink)] tabular-nums">
              {analytics.profitFactor}
            </div>
          </div>

          <div className="macro-panel p-3.5 space-y-1">
            <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider">
              {isEs ? 'Expectativa / Op' : 'Expectancy / Trade'}
            </span>
            <div className="text-lg font-bold text-[var(--accent)] tabular-nums">
              {analytics.expectancyR}R
            </div>
          </div>
        </div>

        {/* Log New Trade Form */}
        <form onSubmit={handleAddTrade} className="macro-panel p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink)] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[var(--accent)]" />
              <span>{isEs ? 'Registrar Nueva Operación' : 'Log New Trade'}</span>
            </h2>
            <span className="text-[10px] text-[var(--ink-muted)]">
              {isEs ? `Rotación sugiere: Cuenta #${nextRotationAccountId}` : `Rotation suggests: Account #${nextRotationAccountId}`}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Fecha' : 'Date'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)]"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Cuenta' : 'Account'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)]"
              >
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Par' : 'Pair'}
              </label>
              <select
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)]"
              >
                {PAIRS_LIST.map((p) => (
                  <option key={p} value={p}>
                    {p.slice(0, 3)}/{p.slice(3, 6)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Dirección' : 'Side'}
              </label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'BUY' | 'SELL')}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)]"
              >
                <option value="BUY">BUY</option>
                <option value="SELL">SELL</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Modelo' : 'Model'}
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as TradeModel)}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)]"
              >
                <option value="standard">Estándar 4H/1D</option>
                <option value="secondary">Secundario 1H</option>
                <option value="news">News L.E.</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Calidad' : 'Grade'}
              </label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value as TradeGrade)}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)]"
              >
                <option value="A+">A+</option>
                <option value="A">A</option>
                <option value="B">B</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Riesgo %' : 'Risk %'}
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="5"
                value={riskPctInput}
                onChange={(e) => setRiskPctInput(e.target.value)}
                onBlur={() => {
                  const v = parseFloat(riskPctInput);
                  if (!Number.isFinite(v) || v <= 0) {
                    setRiskPctInput(state.mode === 'step1' ? '2.0' : '0.5');
                  } else {
                    setRiskPctInput(String(Math.min(10, Math.max(0.1, v))));
                  }
                }}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)] tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[var(--ink-muted)] uppercase">
                {isEs ? 'Estado' : 'Outcome'}
              </label>
              <select
                value={outcome}
                onChange={(e) => {
                  const next = e.target.value as TradeOutcome;
                  setOutcome(next);
                  const curR = parseFloat(rMultipleInput) || 0;
                  if (next === 'WIN' && curR <= 0) setRMultipleInput('2');
                  if (next === 'LOSS' && curR >= 0) setRMultipleInput('-1');
                  if (next === 'OPEN' || next === 'BE') setRMultipleInput('0');
                }}
                className="w-full h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-[var(--ink)]"
              >
                <option value="OPEN">OPEN</option>
                <option value="WIN">WIN</option>
                <option value="LOSS">LOSS</option>
                <option value="BE">BE</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isEs
                  ? 'Tesis fundamental (3+ razones o catalizador CB, zona 4H/1D, confirmación 15m/30m)...'
                  : 'Fundamental thesis (3+ drivers or CB catalyst, 4H/1D control zone, 15m/30m trigger)...'
              }
              className="flex-grow h-9 px-3 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-xs font-sans text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            />
            {outcome !== 'OPEN' && outcome !== 'BE' && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] text-[var(--ink-muted)]">R:</span>
                <input
                  type="number"
                  step="0.1"
                  value={rMultipleInput}
                  onChange={(e) => setRMultipleInput(e.target.value)}
                  className="w-20 h-9 px-2 bg-[var(--bg-subtle)] border border-[var(--line-strong)] rounded-[2px] text-xs text-[var(--ink)] tabular-nums"
                />
              </div>
            )}
            <button
              type="submit"
              className="h-9 px-4 rounded-[2px] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 text-xs font-semibold uppercase tracking-wider cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEs ? 'Guardar Operación' : 'Log Trade'}</span>
            </button>
          </div>
        </form>

        {/* Trade Ledger Table */}
        <div className="macro-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink)]">
              {isEs ? 'Historial de Operaciones' : 'Execution Ledger'} ({filteredTrades.length})
            </span>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <select
                value={filterAccount}
                onChange={(e) =>
                  setFilterAccount(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                className="h-8 px-2 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] text-[var(--ink)]"
              >
                <option value="ALL">{isEs ? 'Todas las Cuentas' : 'All Accounts'}</option>
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>

              <select
                value={filterOutcome}
                onChange={(e) => setFilterOutcome(e.target.value as TradeOutcome | 'ALL')}
                className="h-8 px-2 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] text-[var(--ink)]"
              >
                <option value="ALL">{isEs ? 'Todos los Estados' : 'All Outcomes'}</option>
                <option value="OPEN">OPEN</option>
                <option value="WIN">WIN</option>
                <option value="LOSS">LOSS</option>
                <option value="BE">BE</option>
              </select>
            </div>
          </div>

          {filteredTrades.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--ink-muted)] font-sans">
              {isEs
                ? 'Aún no hay operaciones registradas con este filtro.'
                : 'No trades logged matching the current filter.'}
            </div>
          ) : (
            <div className="overflow-x-auto touch-scroll">
              <table className="w-full text-left text-xs min-w-[820px] border-collapse">
                <thead>
                  <tr className="text-[var(--ink-muted)] text-[10px] border-b border-[var(--line)] uppercase tracking-wider bg-[var(--surface-2)]">
                    <th className="p-2.5 pl-3">Date</th>
                    <th className="p-2.5">Acct</th>
                    <th className="p-2.5">Pair</th>
                    <th className="p-2.5">Side</th>
                    <th className="p-2.5">Model / Grade</th>
                    <th className="p-2.5 text-center">Risk %</th>
                    <th className="p-2.5 text-center">Outcome</th>
                    <th className="p-2.5 text-center">R</th>
                    <th className="p-2.5">Thesis</th>
                    <th className="p-2.5 pr-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredTrades.map((tr) => (
                    <tr key={tr.id} className="hover:bg-[var(--surface-hover)]">
                      <td className="p-2.5 pl-3 text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
                        {tr.date}
                      </td>
                      <td className="p-2.5 font-semibold text-[var(--ink)]">#{tr.accountId}</td>
                      <td className="p-2.5 font-bold text-[var(--ink)]">
                        {tr.pair.slice(0, 3)}/{tr.pair.slice(3, 6)}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold border ${
                            tr.direction === 'BUY'
                              ? 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30'
                              : 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30'
                          }`}
                        >
                          {tr.direction}
                        </span>
                      </td>
                      <td className="p-2.5 text-[var(--ink-secondary)]">
                        {tr.model} · <strong className="text-[var(--accent)]">{tr.grade}</strong>
                      </td>
                      <td className="p-2.5 text-center tabular-nums">{tr.riskPct.toFixed(1)}%</td>
                      <td className="p-2.5 text-center">
                        <select
                          value={tr.outcome}
                          onChange={(e) =>
                            handleUpdateTradeOutcome(tr.id, e.target.value as TradeOutcome)
                          }
                          className="h-7 px-1.5 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] text-[10px] font-semibold"
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="WIN">WIN</option>
                          <option value="LOSS">LOSS</option>
                          <option value="BE">BE</option>
                        </select>
                      </td>
                      <td className="p-2.5 text-center tabular-nums">
                        <input
                          type="number"
                          step="0.1"
                          value={editingR?.id === tr.id ? editingR.raw : String(tr.rMultiple)}
                          onFocus={() => setEditingR({ id: tr.id, raw: String(tr.rMultiple) })}
                          onChange={(e) => setEditingR({ id: tr.id, raw: e.target.value })}
                          onBlur={() => {
                            if (editingR?.id === tr.id) {
                              const parsed = parseFloat(editingR.raw);
                              if (Number.isFinite(parsed)) {
                                handleUpdateTradeR(tr.id, Number(parsed.toFixed(2)));
                              }
                              setEditingR(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                            if (e.key === 'Escape') setEditingR(null);
                          }}
                          className={`w-16 h-7 px-1 text-center bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] font-semibold ${
                            tr.rMultiple > 0
                              ? 'text-[#10B981]'
                              : tr.rMultiple < 0
                              ? 'text-[#EF4444]'
                              : 'text-[var(--ink-muted)]'
                          }`}
                        />
                      </td>
                      <td className="p-2.5 font-sans text-[11px] text-[var(--ink-muted)] max-w-[240px] truncate" title={tr.notes}>
                        {tr.notes || '—'}
                      </td>
                      <td className="p-2.5 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteTrade(tr.id)}
                          className="text-[var(--ink-faint)] hover:text-[#EF4444] cursor-pointer p-1"
                          aria-label="Delete trade"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
