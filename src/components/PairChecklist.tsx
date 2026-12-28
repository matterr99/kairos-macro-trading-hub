import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Star,
  RefreshCw,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  ShieldAlert,
  AlertTriangle,
  Search,
  RotateCcw,
  ExternalLink,
  X,
} from 'lucide-react';
import { Language } from '../types';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';
import { useCentralBankRates } from '../hooks/useCentralBankRates';
import { useIntermarketData } from '../hooks/useIntermarketData';
import { readStoredValuationTotals } from '../utils/valuationScoring';
import {
  CalendarWeekScope,
  CurrencyCalendarSummary,
  formatWeightedScore,
  readCurrencyCalendarEvents,
} from '../utils/calendarToQuantDesk';
import { getActiveTradingSession, TradingSessionStatus } from '../utils/tradingSession';
import {
  CANONICAL_G8_PAIRS,
  DEFAULT_MANUAL_ENTRY,
  EvaluatedPairContext,
  FX_HIERARCHY,
  MAJOR_PAIR_SYMBOLS,
  OilOverride,
  OilRegime,
  PairChecklistStorageState,
  PairManualEntry,
  PairVerdict,
  PillarDirection,
  RiskOverride,
  RiskRegime,
  buildQuantDeskPayloadFromPair,
  deriveAutoRiskRegime,
  evaluatePairContext,
  indexCbRatesByCurrency,
  loadPairChecklistState,
  readPreviousValuationTotals,
  savePairChecklistState,
} from '../utils/pairChecklistEngine';

export interface PairChecklistProps {
  onReturnToHub: () => void;
  onOpenQuantDesk: () => void;
  language?: Language;
}

type FilterMode =
  | 'all'
  | 'favorites'
  | 'approved'
  | 'a_plus'
  | 'needs_ssi'
  | 'hide_vetoed'
  | 'unreviewed';

type SortMode = 'confluence' | 'rate_diff' | 'val_diff' | 'cal_net' | 'alpha';

function PillarBadge({
  dir,
  isEs,
  compact = false,
}: {
  dir: PillarDirection;
  isEs: boolean;
  compact?: boolean;
}) {
  if (dir === 'buy') {
    return (
      <span
        className={`inline-flex items-center justify-center font-mono font-semibold uppercase tracking-wider border rounded ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        } text-emerald-400 bg-emerald-500/10 border-emerald-500/30`}
      >
        {isEs ? 'COMPRA' : 'BUY'}
      </span>
    );
  }
  if (dir === 'sell') {
    return (
      <span
        className={`inline-flex items-center justify-center font-mono font-semibold uppercase tracking-wider border rounded ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        } text-rose-400 bg-rose-500/10 border-rose-500/30`}
      >
        {isEs ? 'VENTA' : 'SELL'}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center justify-center font-mono font-semibold uppercase tracking-wider border rounded ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } text-[var(--ink-muted)] bg-[var(--surface-2)] border-[var(--line)]`}
    >
      {isEs ? 'NEUTRO' : 'NEUTRAL'}
    </span>
  );
}

function VerdictBadge({
  verdict,
  isEs,
  isWeakPrevBasis = false,
}: {
  verdict: PairVerdict;
  isEs: boolean;
  isWeakPrevBasis?: boolean;
}) {
  const styles: Record<PairVerdict, { cls: string; label: string }> = {
    a_plus: {
      cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40',
      label: isEs ? 'A+ SETUP' : 'A+ SETUP',
    },
    standard: {
      cls: 'text-sky-300 bg-sky-500/15 border-sky-500/40',
      label: isEs ? 'ESTÁNDAR' : 'STANDARD',
    },
    watch: {
      cls: 'text-amber-300 bg-amber-500/15 border-amber-500/40',
      label: isWeakPrevBasis
        ? isEs
          ? 'OBSERVAR · PREV DÉBIL'
          : 'WATCH · WEAK PREV'
        : isEs
        ? 'OBSERVAR · SIN P1'
        : 'WATCH · NEEDS P1',
    },
    vetoed: {
      cls: 'text-rose-300 bg-rose-500/15 border-rose-500/40',
      label: isEs ? 'VETADO' : 'VETOED',
    },
    skip: {
      cls: 'text-[var(--ink-muted)] bg-[var(--surface-2)] border-[var(--line)]',
      label: isEs ? 'DESCARTAR' : 'SKIP',
    },
  };
  const cfg = styles[verdict];
  return (
    <span
      className={`inline-flex items-center font-mono text-[10px] font-bold uppercase tracking-[0.08em] px-2 py-0.5 rounded border whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

function InlineSsiInput({
  value,
  onCommit,
  placeholder,
}: {
  value: number | null;
  onCommit: (next: number | null) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState<string>(value === null ? '' : String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value === null ? '' : String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      onCommit(null);
      return;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      const clamped = Math.max(0, Math.min(100, Math.round(num)));
      setDraft(String(clamped));
      onCommit(clamped);
    } else {
      setDraft(value === null ? '' : String(value));
    }
  };

  return (
    <div
      className="inline-flex items-center gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        type="number"
        min={0}
        max={100}
        value={draft}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className="w-16 px-2 py-1 text-xs font-mono text-right bg-[var(--bg)] border border-[var(--line)] rounded text-[var(--ink)] focus:outline-none focus:border-[var(--ink)]"
      />
      <span className="text-[10px] font-mono text-[var(--ink-muted)]">%L</span>
    </div>
  );
}

export function PairChecklist({
  onReturnToHub,
  onOpenQuantDesk,
  language = 'en',
}: PairChecklistProps) {
  const isEs = language === 'es';

  const {
    data: cbRatesData,
    isLoading: cbLoading,
    isLiveConnected: cbLive,
    refetch: refetchCb,
  } = useCentralBankRates();

  const {
    snapshot: intermarketSnapshot,
    isLoading: imLoading,
    refetch: refetchIm,
  } = useIntermarketData();

  const [state, setState] = useState<PairChecklistStorageState>(() =>
    loadPairChecklistState()
  );
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('confluence');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null);
  const [focusSsiDraft, setFocusSsiDraft] = useState<string>('');
  const [focusSsiEditing, setFocusSsiEditing] = useState<boolean>(false);
  const [sessionStatus, setSessionStatus] = useState<TradingSessionStatus>(() =>
    getActiveTradingSession()
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setSessionStatus(getActiveTradingSession());
      setRefreshNonce((n) => n + 1);
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    savePairChecklistState(state);
  }, [state]);

  // Read saved Valuation & Calendar data
  const valuationTotals = useMemo(() => {
    void refreshNonce;
    return readStoredValuationTotals();
  }, [refreshNonce]);

  const prevValuationTotals = useMemo(() => {
    void refreshNonce;
    return readPreviousValuationTotals();
  }, [refreshNonce]);

  const calendarByCurrency = useMemo(() => {
    void refreshNonce;
    const map: Record<string, CurrencyCalendarSummary> = {};
    FX_HIERARCHY.forEach((ccy) => {
      map[ccy] = readCurrencyCalendarEvents(ccy, state.calendarScope, language);
    });
    return map;
  }, [refreshNonce, state.calendarScope, language]);

  const totalCalendarEvents = useMemo(
    () =>
      Object.values(calendarByCurrency).reduce(
        (sum, item) => sum + item.events.length,
        0
      ),
    [calendarByCurrency]
  );

  const cbRatesByCurrency = useMemo(
    () => indexCbRatesByCurrency(cbRatesData),
    [cbRatesData]
  );

  const autoIm = useMemo(
    () => deriveAutoRiskRegime(intermarketSnapshot),
    [intermarketSnapshot]
  );

  const effectiveRiskRegime: RiskRegime =
    state.riskOverride === 'auto' ? autoIm.autoRiskRegime : state.riskOverride;
  const effectiveOilRegime: OilRegime =
    state.oilOverride === 'auto' ? autoIm.autoOilRegime : state.oilOverride;
  const effectiveOilCrashing =
    state.oilOverride === 'auto'
      ? autoIm.autoOilCrashing
      : state.oilOverride === 'bearish';

  const formatRiskLabel = (regime: RiskRegime) =>
    regime === 'risk_on'
      ? 'Risk-On'
      : regime === 'risk_off'
      ? 'Risk-Off'
      : isEs
      ? 'Neutro'
      : 'Neutral';

  const formatOilShortLabel = (regime: OilRegime, crashing = false) =>
    crashing
      ? isEs
        ? 'Caída ↓'
        : 'Crash ↓'
      : regime === 'bullish'
      ? isEs
        ? 'Alcista ↑'
        : 'Bullish ↑'
      : regime === 'bearish'
      ? isEs
        ? 'Bajista ↓'
        : 'Bearish ↓'
      : isEs
      ? 'Neutro'
      : 'Neutral';

  // Evaluate all 28 canonical G8 pairs
  const evaluatedPairs: EvaluatedPairContext[] = useMemo(() => {
    return CANONICAL_G8_PAIRS.map((pair) => {
      const manual: PairManualEntry = {
        ...DEFAULT_MANUAL_ENTRY,
        ...(state.entries[pair.symbol] || {}),
      };
      return evaluatePairContext({
        pair,
        manual,
        cbRatesByCurrency,
        valuationTotals,
        prevValuationTotals,
        calendarByCurrency,
        effectiveRiskRegime,
        effectiveOilRegime,
        effectiveOilCrashing,
        audRiskOnSurge: state.audRiskOnSurge,
        language,
      });
    });
  }, [
    state.entries,
    state.audRiskOnSurge,
    cbRatesByCurrency,
    valuationTotals,
    prevValuationTotals,
    calendarByCurrency,
    effectiveRiskRegime,
    effectiveOilRegime,
    effectiveOilCrashing,
    language,
  ]);

  const favoritesSet = useMemo(() => new Set(state.favorites), [state.favorites]);

  // Sort & Filter
  const sortedPairs = useMemo(() => {
    const copy = [...evaluatedPairs];
    copy.sort((a, b) => {
      if (sortMode === 'confluence') {
        if (b.confluenceScore !== a.confluenceScore) {
          return b.confluenceScore - a.confluenceScore;
        }
        return Math.abs(b.rateDiff) - Math.abs(a.rateDiff);
      }
      if (sortMode === 'rate_diff') {
        return Math.abs(b.rateDiff) - Math.abs(a.rateDiff);
      }
      if (sortMode === 'val_diff') {
        return Math.abs(b.valDiff) - Math.abs(a.valDiff);
      }
      if (sortMode === 'cal_net') {
        return Math.abs(b.netCalWeight) - Math.abs(a.netCalWeight);
      }
      return a.pair.symbol.localeCompare(b.pair.symbol);
    });
    return copy;
  }, [evaluatedPairs, sortMode]);

  const counts = useMemo(() => {
    let favorites = 0;
    let approved = 0;
    let aPlus = 0;
    let needsSsi = 0;
    let nonVetoed = 0;
    let unreviewed = 0;
    evaluatedPairs.forEach((p) => {
      if (favoritesSet.has(p.pair.symbol)) favorites++;
      if (p.verdict === 'a_plus' || p.verdict === 'standard') approved++;
      if (p.verdict === 'a_plus') aPlus++;
      if (p.ssiLongPct === null) needsSsi++;
      if (p.verdict !== 'vetoed') nonVetoed++;
      if (!p.manual.reviewed) unreviewed++;
    });
    return {
      all: evaluatedPairs.length,
      favorites,
      approved,
      aPlus,
      needsSsi,
      nonVetoed,
      unreviewed,
    };
  }, [evaluatedPairs, favoritesSet]);

  const filteredPairs = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return sortedPairs.filter((p) => {
      if (q && !p.pair.symbol.includes(q)) return false;
      switch (filterMode) {
        case 'favorites':
          return favoritesSet.has(p.pair.symbol);
        case 'approved':
          return p.verdict === 'a_plus' || p.verdict === 'standard';
        case 'a_plus':
          return p.verdict === 'a_plus';
        case 'needs_ssi':
          return p.ssiLongPct === null;
        case 'hide_vetoed':
          return p.verdict !== 'vetoed';
        case 'unreviewed':
          return !p.manual.reviewed;
        default:
          return true;
      }
    });
  }, [sortedPairs, filterMode, searchQuery, favoritesSet]);

  // Keep selectedSymbol valid inside filteredPairs
  const activePair: EvaluatedPairContext | null = useMemo(() => {
    if (filteredPairs.length === 0) return null;
    if (selectedSymbol) {
      const found = filteredPairs.find((p) => p.pair.symbol === selectedSymbol);
      if (found) return found;
    }
    const firstUnreviewed = filteredPairs.find((p) => !p.manual.reviewed);
    return firstUnreviewed || filteredPairs[0];
  }, [filteredPairs, selectedSymbol]);

  const activeIndex = activePair
    ? filteredPairs.findIndex((p) => p.pair.symbol === activePair.pair.symbol)
    : -1;

  useEffect(() => {
    if (!focusSsiEditing) {
      setFocusSsiDraft(
        activePair && activePair.ssiLongPct !== null
          ? String(activePair.ssiLongPct)
          : ''
      );
    }
  }, [activePair?.pair.symbol, activePair?.ssiLongPct, focusSsiEditing]);

  const commitFocusSsi = (raw: string) => {
    if (!activePair) return;
    const trimmed = raw.trim();
    if (!trimmed) {
      updateEntry(activePair.pair.symbol, { ssiLongPct: null });
      setFocusSsiDraft('');
      return;
    }
    const n = Number(trimmed);
    if (Number.isFinite(n)) {
      const clamped = Math.max(0, Math.min(100, Math.round(n)));
      updateEntry(activePair.pair.symbol, { ssiLongPct: clamped });
      setFocusSsiDraft(String(clamped));
    } else {
      setFocusSsiDraft(
        activePair.ssiLongPct !== null ? String(activePair.ssiLongPct) : ''
      );
    }
  };

  // Mutators
  const updateEntry = useCallback(
    (symbol: string, patch: Partial<PairManualEntry>) => {
      setState((prev) => ({
        ...prev,
        entries: {
          ...prev.entries,
          [symbol]: {
            ...DEFAULT_MANUAL_ENTRY,
            ...(prev.entries[symbol] || {}),
            ...patch,
          },
        },
      }));
    },
    []
  );

  const toggleFavorite = useCallback((symbol: string) => {
    setState((prev) => {
      const exists = prev.favorites.includes(symbol);
      return {
        ...prev,
        favorites: exists
          ? prev.favorites.filter((s) => s !== symbol)
          : [...prev.favorites, symbol],
      };
    });
  }, []);

  const handleStarMajors = () => {
    setState((prev) => {
      const next = new Set(prev.favorites);
      MAJOR_PAIR_SYMBOLS.forEach((s) => next.add(s));
      return { ...prev, favorites: Array.from(next) };
    });
  };

  const handleResetReviewed = () => {
    setState((prev) => {
      const nextEntries: Record<string, PairManualEntry> = {};
      Object.entries(prev.entries).forEach(([sym, entry]) => {
        nextEntries[sym] = { ...entry, reviewed: false };
      });
      return { ...prev, entries: nextEntries };
    });
  };

  const handleRefreshAll = async () => {
    setRefreshNonce((n) => n + 1);
    await Promise.allSettled([refetchCb(), refetchIm()]);
  };

  const handleStep = (delta: number) => {
    if (filteredPairs.length === 0 || activeIndex < 0) return;
    const nextIdx =
      (activeIndex + delta + filteredPairs.length) % filteredPairs.length;
    setSelectedSymbol(filteredPairs[nextIdx].pair.symbol);
  };

  const handleMarkReviewedAndNext = () => {
    if (!activePair) return;
    updateEntry(activePair.pair.symbol, { reviewed: true });
    // Jump to next unreviewed pair in queue
    const nextUnreviewed =
      filteredPairs
        .slice(activeIndex + 1)
        .find((p) => !p.manual.reviewed && p.pair.symbol !== activePair.pair.symbol) ||
      filteredPairs.find(
        (p) => !p.manual.reviewed && p.pair.symbol !== activePair.pair.symbol
      );
    if (nextUnreviewed) {
      setSelectedSymbol(nextUnreviewed.pair.symbol);
    } else if (filteredPairs.length > 1) {
      handleStep(1);
    }
  };

  const handleSendToQuantDesk = (ctx: EvaluatedPairContext) => {
    const payload = buildQuantDeskPayloadFromPair(
      ctx,
      state.calendarScope,
      intermarketSnapshot,
      language
    );
    try {
      localStorage.setItem(
        'kairos_sentiment_definer_data',
        JSON.stringify(payload)
      );
      setHandoffNotice(
        isEs
          ? `Enviado ${ctx.pair.symbol} a Mesa Cuantitativa...`
          : `Sent ${ctx.pair.symbol} to Quant Desk...`
      );
      onOpenQuantDesk();
    } catch {
      // ignore
    }
  };

  const hasValData = Object.keys(valuationTotals).length > 0;

  return (
    <div className="w-full bg-[var(--bg)] text-[var(--ink)] font-sans antialiased min-h-screen pb-16 transition-colors">
      <ToolHeader
        onReturnToHub={onReturnToHub}
        language={language}
        eyebrow={
          isEs ? 'CHECKLIST Y ESCÁNER DE PARES (28 G8)' : 'PAIR CHECKLIST & SCREENER (28 G8)'
        }
        title={isEs ? 'Checklist de Pares' : 'Pair Checklist'}
        tags={[
          cbLive ? (isEs ? 'TASAS EN VIVO' : 'CB LIVE') : isEs ? 'TASAS CACHE' : 'CB FALLBACK',
          autoIm.vix !== null ? `VIX ${autoIm.vix.toFixed(1)}` : 'VIX —',
          autoIm.oil !== null ? `WTI $${autoIm.oil.toFixed(1)}` : 'WTI —',
          hasValData ? (isEs ? 'VALORACIÓN OK' : 'VALUATION OK') : isEs ? 'SIN VAL.' : 'NO VAL',
          `${totalCalendarEvents} ${isEs ? 'EVENTOS' : 'EVENTS'}`,
        ]}
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        <ToolGuide
          language={language}
          title={
            isEs
              ? 'Cómo analizar tus pares en orden (Flujo de 3 pasos)'
              : 'How to analyze your pairs in order (3-Step Workflow)'
          }
          whatItDoes={
            isEs
              ? 'Ordena automáticamente los 28 pares G8 usando Tasas (P5), Valoración (P3), Riesgo Intermercado (P4) y Calendario (P1), para que añadas el Sentimiento Retail (P2) en orden hasta hallar un contexto limpio.'
              : 'Automatically ranks all 28 G8 pairs using Central Bank Rates (P5), Valuation (P3), Intermarket Risk (P4), and Calendar Divergence (P1) so you can add Retail Sentiment (P2) in order until you find a clean setup.'
          }
          keyRule={
            isEs
              ? 'Si un par activa un Veto (SSI 85–99% a favor, VIX Risk-Off contra JPY/CHF/AUD/GBP, Crudo cayendo en compras de CAD o P5 en contra sin catalizador), descártalo y pasa al siguiente.'
              : 'If a pair triggers a Red-Light Veto (85–99% retail with you, VIX Risk-Off vs JPY/CHF/AUD/GBP, crashing oil on CAD buys, or P5 opposing without a catalyst), skip it and move to the next pair.'
          }
          steps={
            isEs
              ? [
                  'Los 28 pares G8 se ordenan automáticamente usando Tasas de Bancos Centrales (P5), Valoración (P3), Intermercado VIX/WTI (P4) y Calendario (P1).',
                  'Empieza por el #1 en la Tarjeta de Enfoque, introduce el % Long de Sentimiento Retail (SSI) y revisa si cumple A+ o Estándar sin Vetos.',
                  'Si no convence, pulsa "Revisado y Siguiente →" para avanzar en orden. Cuando encuentres un contexto limpio, pulsa "Abrir en Quant Desk".',
                ]
              : [
                  'All 28 G8 pairs auto-rank from live Central Bank Rates (P5), Valuation (P3), Intermarket VIX/WTI (P4), and Calendar Divergence (P1).',
                  'Start at #1 in the Sequential Focus Card, enter the manual Retail Sentiment (SSI % Long), and check for A+ / Standard approval with zero Red-Light Vetoes.',
                  'Click "Mark Reviewed & Next →" to step through the queue in order. Once you find a clean setup, click "Open in Quant Desk" to pre-fill and log it.',
                ]
          }
        />

        {/* GLOBAL INTERMARKET & SCOPE BAR */}
        <div className="macro-card p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
            {/* Risk Regime Override */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto min-w-0">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] shrink-0">
                {isEs ? 'Riesgo (P4):' : 'Risk (P4):'}
              </span>
              <div className="grid grid-cols-2 sm:inline-flex rounded border border-[var(--line)] overflow-hidden w-full sm:w-auto">
                {(
                  [
                    { id: 'auto', label: `Auto (${formatRiskLabel(autoIm.autoRiskRegime)})` },
                    { id: 'risk_on', label: 'Risk-On' },
                    { id: 'neutral', label: isEs ? 'Neutro' : 'Neutral' },
                    { id: 'risk_off', label: 'Risk-Off' },
                  ] as { id: RiskOverride; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setState((prev) => ({ ...prev, riskOverride: opt.id }))
                    }
                    className={`px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                      state.riskOverride === opt.id
                        ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                        : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Oil (WTI) 3-State Override */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto min-w-0">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] shrink-0">
                {isEs ? 'Crudo (WTI):' : 'Oil (WTI):'}
              </span>
              <div className="grid grid-cols-2 sm:inline-flex rounded border border-[var(--line)] overflow-hidden w-full sm:w-auto">
                {(
                  [
                    {
                      id: 'auto',
                      label: `Auto (${formatOilShortLabel(autoIm.autoOilRegime, autoIm.autoOilCrashing)})`,
                    },
                    { id: 'bullish', label: isEs ? 'Alcista ↑' : 'Bullish ↑' },
                    { id: 'neutral', label: isEs ? 'Neutro' : 'Neutral' },
                    { id: 'bearish', label: isEs ? 'Bajista ↓' : 'Bearish ↓' },
                  ] as { id: OilOverride; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setState((prev) => ({ ...prev, oilOverride: opt.id }))
                    }
                    className={`px-2 py-1 text-[10px] sm:text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                      state.oilOverride === opt.id
                        ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                        : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* AUD Risk-On Surge Toggle */}
            <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--ink-muted)] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={state.audRiskOnSurge}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    audRiskOnSurge: e.target.checked,
                  }))
                }
                className="accent-[var(--ink)]"
              />
              {isEs ? 'Veto AUD (S&P/Mat. Primas ↑)' : 'AUD Surge Veto'}
            </label>

            {/* Calendar Scope */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto min-w-0">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] shrink-0">
                {isEs ? 'Calendario:' : 'Calendar:'}
              </span>
              <div className="grid grid-cols-3 sm:inline-flex rounded border border-[var(--line)] overflow-hidden w-full sm:w-auto">
                {(
                  [
                    { id: 'both', label: isEs ? 'Ambas' : 'Both' },
                    { id: 'current', label: isEs ? 'Actual' : 'Curr' },
                    { id: 'previous', label: isEs ? 'Ant.' : 'Prev' },
                  ] as { id: CalendarWeekScope; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setState((prev) => ({ ...prev, calendarScope: opt.id }))
                    }
                    className={`px-2 py-1 text-[10px] sm:text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                      state.calendarScope === opt.id
                        ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                        : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            <span
              title={isEs ? sessionStatus.detailEs : sessionStatus.detailEn}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded border ${
                sessionStatus.tone === 'optimal'
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                  : sessionStatus.tone === 'caution'
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                  : 'border-rose-500/50 bg-rose-500/10 text-rose-300'
              }`}
            >
              <span>{isEs ? sessionStatus.labelEs : sessionStatus.labelEn}</span>
              <span className="opacity-75">· {sessionStatus.nyTime}</span>
            </span>
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={cbLoading || imLoading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-mono uppercase tracking-wider border border-[var(--line)] rounded bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${cbLoading || imLoading ? 'animate-spin' : ''}`}
              />
              {isEs ? 'Sincronizar Datos' : 'Sync Live Data'}
            </button>
          </div>
        </div>

        {handoffNotice && (
          <div className="px-4 py-2 text-xs font-mono border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 rounded">
            {handoffNotice}
          </div>
        )}

        {/* SEQUENTIAL FOCUS CARD ("ANALYZE IN ORDER") */}
        {activePair ? (
          <div className="macro-card p-5 sm:p-6 border-l-4 border-l-[var(--ink)] space-y-5">
            {/* Focus Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--line)]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-muted)]">
                  #{activeIndex + 1} / {filteredPairs.length}
                </span>
                <button
                  type="button"
                  onClick={() => toggleFavorite(activePair.pair.symbol)}
                  className="p-1 text-[var(--ink-muted)] hover:text-amber-400 transition-colors cursor-pointer"
                  title={isEs ? 'Favorito' : 'Favorite'}
                >
                  <Star
                    className={`w-5 h-5 ${
                      favoritesSet.has(activePair.pair.symbol)
                        ? 'fill-amber-400 text-amber-400'
                        : ''
                    }`}
                  />
                </button>
                <h2 className="text-2xl font-bold font-mono tracking-tight">
                  {activePair.pair.symbol}
                </h2>
                <VerdictBadge
                  verdict={activePair.verdict}
                  isEs={isEs}
                  isWeakPrevBasis={activePair.isWeakPrevBasis}
                />
                {activePair.direction !== 'none' && (
                  <div className="flex items-center gap-1.5">
                    <PillarBadge dir={activePair.direction} isEs={isEs} />
                    <span className="text-[10px] font-mono uppercase text-[var(--ink-muted)]">
                      (
                      {activePair.directionSource === 'calendar'
                        ? isEs
                          ? 'Por P1'
                          : 'via P1'
                        : isEs
                        ? 'Sesgo Macro'
                        : 'Macro Bias'}
                      )
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-[var(--ink-muted)]">
                  {isEs ? 'Alineados:' : 'Aligned:'}{' '}
                  <strong className="text-emerald-400">{activePair.matchCount}/4</strong>
                  {' · '}
                  {isEs ? 'En contra:' : 'Oppose:'}{' '}
                  <strong
                    className={
                      activePair.opposeCount > 0 ? 'text-rose-400' : 'text-[var(--ink)]'
                    }
                  >
                    {activePair.opposeCount}
                  </strong>
                </span>
              </div>
            </div>

            {/* 5 Pillars Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              {/* P1: Calendar */}
              <div className="p-3.5 rounded bg-[var(--surface-2)]/60 border border-[var(--line)] space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] leading-tight">
                    P1 · {isEs ? 'Calendario' : 'Calendar'}
                  </span>
                  <PillarBadge
                    dir={
                      activePair.p1Direction === 'none'
                        ? 'neutral'
                        : activePair.p1Direction
                    }
                    isEs={isEs}
                    compact
                  />
                </div>
                <div className="font-mono text-sm font-semibold">
                  {activePair.pair.base} {formatWeightedScore(activePair.baseCalScore)} vs {activePair.pair.quote}{' '}
                  {formatWeightedScore(activePair.quoteCalScore)}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] font-mono flex flex-wrap items-center gap-1.5">
                  <span>
                    {isEs ? 'Neto:' : 'Net:'}{' '}
                    {formatWeightedScore(activePair.netCalWeight)} · {activePair.activeEventsCount}{' '}
                    {isEs ? 'ev.' : 'ev.'}
                  </span>
                  {activePair.hasPendingTier1 && (
                    <span
                      title={activePair.pendingTier1Events
                        .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
                        .join(' | ')}
                      className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded border border-amber-400/60 bg-amber-500/20 text-amber-200"
                    >
                      {isEs ? 'APARCAR · TIER-1' : 'PARK · TIER-1'}
                    </span>
                  )}
                  {activePair.hasImminentSoft && (() => {
                    const first = activePair.imminentSoftEvents[0];
                    return (
                      <span
                        title={activePair.imminentSoftEvents
                          .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
                          .join(' | ')}
                        className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded border border-sky-400/60 bg-sky-500/15 text-sky-300 animate-pulse"
                      >
                        {isEs
                          ? `BLANDO PRONTO · ${first?.time || 'EN VIVO'}`
                          : `SOFT SOON · ${first?.time || 'LIVE'}`}
                      </span>
                    );
                  })()}
                  {activePair.p1Freshness === 'prior_only' && (
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-bold uppercase rounded border ${
                        activePair.isWeakPrevBasis
                          ? 'border-rose-400/50 bg-rose-500/10 text-rose-300'
                          : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {activePair.isWeakPrevBasis
                        ? isEs
                          ? 'PREV DÉBIL'
                          : 'WEAK PREV'
                        : isEs
                        ? 'SOLO PREVIO'
                        : 'PRIOR ONLY'}
                    </span>
                  )}
                  {activePair.p1Freshness === 'fresh_confirmed' && (
                    <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded border border-emerald-500/50 bg-emerald-500/15 text-emerald-300">
                      {isEs ? 'CONFIRMADO' : 'CONFIRMED'}
                    </span>
                  )}
                  {activePair.p1Freshness === 'fresh_conflict' && (
                    <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded border border-rose-500/50 bg-rose-500/15 text-rose-300">
                      {isEs ? 'GIRO' : 'FLIP'}
                    </span>
                  )}
                  {activePair.p1Freshness === 'fresh_only' && (
                    <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded border border-sky-500/50 bg-sky-500/15 text-sky-300">
                      {isEs ? 'NUEVO' : 'FRESH'}
                    </span>
                  )}
                </div>
                {(activePair.netPrevWeight !== 0 || activePair.netCurrWeight !== 0) && (
                  <div className="text-[10px] font-mono text-[var(--ink-faint)]">
                    {isEs ? 'Ant:' : 'Prev:'} {formatWeightedScore(activePair.netPrevWeight)} · {isEs ? 'Act:' : 'Curr:'}{' '}
                    {formatWeightedScore(activePair.netCurrWeight)}
                  </div>
                )}
              </div>

              {/* P2: Retail SSI (Manual) */}
              <div className="p-3.5 rounded bg-[var(--surface-2)] border border-[var(--ink)]/40 space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink)] font-semibold leading-tight">
                    P2 · SSI ({isEs ? 'Manual' : 'Manual'})
                  </span>
                  <PillarBadge dir={activePair.p2} isEs={isEs} compact />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder={isEs ? '% Long' : '% Long'}
                    value={focusSsiDraft}
                    onFocus={() => setFocusSsiEditing(true)}
                    onChange={(e) => setFocusSsiDraft(e.target.value)}
                    onBlur={() => {
                      setFocusSsiEditing(false);
                      commitFocusSsi(focusSsiDraft);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                    className="w-20 px-2 py-1 text-sm font-mono font-bold bg-[var(--bg)] border border-[var(--line)] rounded text-[var(--ink)] focus:outline-none focus:border-[var(--ink)]"
                  />
                  <span className="text-xs font-mono text-[var(--ink-muted)]">%L</span>
                  {activePair.ssiLongPct !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setFocusSsiDraft('');
                        updateEntry(activePair.pair.symbol, { ssiLongPct: null });
                      }}
                      className="ml-auto p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                      title={isEs ? 'Limpiar SSI' : 'Clear SSI'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={activePair.ssiLongPct ?? 50}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    setFocusSsiDraft(String(nextVal));
                    updateEntry(activePair.pair.symbol, {
                      ssiLongPct: nextVal,
                    });
                  }}
                  className="w-full accent-[var(--ink)] cursor-pointer"
                />
                <div className="text-[10px] font-mono text-[var(--ink-muted)]">
                  {activePair.ssiLongPct === null
                    ? isEs
                      ? 'Ingresa % Long (70%+ = Vender, ≤30% = Comprar)'
                      : 'Enter % Long (≥70% = Sell, ≤30% = Buy)'
                    : `${activePair.ssiLongPct}% Long / ${activePair.ssiShortPct}% Short`}
                </div>
              </div>

              {/* P3: Valuation */}
              <div className="p-3.5 rounded bg-[var(--surface-2)]/60 border border-[var(--line)] space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] leading-tight">
                    P3 · {isEs ? 'Valoración' : 'Valuation'}
                  </span>
                  <PillarBadge dir={activePair.p3} isEs={isEs} compact />
                </div>
                <div className="font-mono text-sm font-semibold">
                  {activePair.pair.base} {activePair.baseVal.toFixed(1)} vs{' '}
                  {activePair.pair.quote} {activePair.quoteVal.toFixed(1)}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] font-mono">
                  Δ {activePair.valDiff >= 0 ? '+' : ''}
                  {activePair.valDiff.toFixed(1)}
                  {activePair.baseValWoW !== null && activePair.quoteValWoW !== null
                    ? ` · WoW ${activePair.baseValWoW >= 0 ? '+' : ''}${activePair.baseValWoW}/${activePair.quoteValWoW >= 0 ? '+' : ''}${activePair.quoteValWoW}`
                    : ''}
                </div>
              </div>

              {/* P4: Risk / Intermarket */}
              <div className="p-3.5 rounded bg-[var(--surface-2)]/60 border border-[var(--line)] space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] leading-tight">
                    P4 · {isEs ? 'Intermercado' : 'Intermarket'}
                  </span>
                  <PillarBadge dir={activePair.p4} isEs={isEs} compact />
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold uppercase">
                  <span
                    className={
                      activePair.effectiveRiskRegime === 'risk_on'
                        ? 'text-emerald-400'
                        : activePair.effectiveRiskRegime === 'risk_off'
                        ? 'text-rose-400'
                        : 'text-[var(--ink)]'
                    }
                  >
                    {formatRiskLabel(activePair.effectiveRiskRegime)}
                  </span>
                  <span className="text-[var(--line-strong)]">·</span>
                  <span
                    className={
                      activePair.effectiveOilRegime === 'bullish'
                        ? 'text-emerald-400'
                        : activePair.effectiveOilRegime === 'bearish' || activePair.effectiveOilCrashing
                        ? 'text-rose-400'
                        : 'text-[var(--ink-muted)]'
                    }
                  >
                    {isEs ? 'Crudo:' : 'Oil:'}{' '}
                    {formatOilShortLabel(activePair.effectiveOilRegime, activePair.effectiveOilCrashing)}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] font-mono">
                  VIX {autoIm.vix !== null ? autoIm.vix.toFixed(2) : '—'}
                  {autoIm.vixDelta !== null
                    ? ` (${autoIm.vixDelta >= 0 ? '+' : ''}${autoIm.vixDelta.toFixed(2)})`
                    : ''}{' '}
                  · WTI {autoIm.oil !== null ? `$${autoIm.oil.toFixed(1)}` : '—'}
                  {autoIm.oilDelta !== null
                    ? ` (${autoIm.oilDelta >= 0 ? '+' : ''}${autoIm.oilDelta.toFixed(2)})`
                    : ''}
                </div>
              </div>

              {/* P5: Central Banks */}
              <div className="p-3.5 rounded bg-[var(--surface-2)]/60 border border-[var(--line)] space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] leading-tight">
                    P5 · {isEs ? 'Bancos Centrales (Rey)' : 'Central Banks (King)'}
                  </span>
                  <PillarBadge dir={activePair.p5} isEs={isEs} compact />
                </div>
                <div className="font-mono text-sm font-semibold">
                  {activePair.baseRate.toFixed(2)}% vs {activePair.quoteRate.toFixed(2)}%
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                    {activePair.rateDiff >= 0 ? '+' : ''}
                    {Math.round(activePair.rateDiff * 100)} bps
                  </span>
                  <select
                    value={activePair.manual.p5Override}
                    onChange={(e) =>
                      updateEntry(activePair.pair.symbol, {
                        p5Override: e.target.value as 'auto' | PillarDirection,
                      })
                    }
                    className="text-[10px] font-mono bg-[var(--bg)] border border-[var(--line)] rounded px-1.5 py-0.5 text-[var(--ink)]"
                    title={isEs ? 'Anular sesgo P5' : 'Override P5 bias'}
                  >
                    <option value="auto">Auto</option>
                    <option value="buy">{isEs ? 'Compra' : 'Buy'}</option>
                    <option value="neutral">{isEs ? 'Neutro' : 'Neutral'}</option>
                    <option value="sell">{isEs ? 'Venta' : 'Sell'}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Vetoes & Guardrails */}
            {(activePair.vetoes.length > 0 || activePair.guardrails.length > 0) && (
              <div className="space-y-2">
                {activePair.vetoes.map((v, i) => (
                  <div
                    key={`veto-${i}`}
                    className="flex items-start gap-2 px-3 py-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{v}</span>
                  </div>
                ))}
                {activePair.guardrails.map((g, i) => (
                  <div
                    key={`guard-${i}`}
                    className="flex items-start gap-2 px-3 py-2 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{g}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Note + Sequential Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
              <input
                type="text"
                value={activePair.manual.note}
                onChange={(e) =>
                  updateEntry(activePair.pair.symbol, { note: e.target.value })
                }
                placeholder={
                  isEs
                    ? 'Nota rápida del par (ej: esperar CPI, zona 4H limpia...)'
                    : 'Quick pair note (e.g. wait for CPI, clean 4H zone...)'
                }
                className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-[var(--bg)] border border-[var(--line)] rounded text-[var(--ink)] focus:outline-none focus:border-[var(--ink)]"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStep(-1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-mono border border-[var(--line)] rounded bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  {isEs ? 'Ant.' : 'Prev'}
                </button>
                <button
                  type="button"
                  onClick={handleMarkReviewedAndNext}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-mono font-semibold border border-[var(--line)] rounded bg-[var(--surface-2)] hover:bg-[var(--ink)] hover:text-[var(--bg)] text-[var(--ink)] transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isEs ? 'Revisado y Siguiente' : 'Mark Reviewed & Next'}
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSendToQuantDesk(activePair)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-mono font-semibold rounded bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {isEs ? 'Abrir en Mesa Cuantitativa' : 'Open in Quant Desk'}
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="macro-card p-8 text-center text-sm text-[var(--ink-muted)] font-mono">
            {isEs
              ? 'Ningún par coincide con el filtro actual.'
              : 'No pairs match the current filter.'}
          </div>
        )}

        {/* FILTER, SORT & WATCHLIST BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: isEs ? 'Todos' : 'All', count: counts.all },
                { id: 'favorites', label: '★', count: counts.favorites },
                {
                  id: 'approved',
                  label: isEs ? 'Aprobados' : 'Approved',
                  count: counts.approved,
                },
                { id: 'a_plus', label: 'A+', count: counts.aPlus },
                {
                  id: 'needs_ssi',
                  label: isEs ? 'Sin SSI' : 'Needs SSI',
                  count: counts.needsSsi,
                },
                {
                  id: 'hide_vetoed',
                  label: isEs ? 'Sin Vetos' : 'Hide Vetoed',
                  count: counts.nonVetoed,
                },
                {
                  id: 'unreviewed',
                  label: isEs ? 'Pendientes' : 'Unreviewed',
                  count: counts.unreviewed,
                },
              ] as { id: FilterMode; label: string; count: number }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                  filterMode === f.id
                    ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)] font-semibold'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--line)] hover:text-[var(--ink)]'
                }`}
              >
                {f.label} <span className="opacity-70">({f.count})</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEs ? 'Buscar par...' : 'Filter pair...'}
                className="pl-8 pr-2.5 py-1 text-xs font-mono bg-[var(--surface)] border border-[var(--line)] rounded text-[var(--ink)] w-full sm:w-36 focus:outline-none focus:border-[var(--ink)]"
              />
            </div>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full sm:w-auto max-w-full min-w-0 px-2.5 py-1 text-xs font-mono bg-[var(--surface)] border border-[var(--line)] rounded text-[var(--ink)]"
            >
              <option value="confluence">
                {isEs ? 'Orden: Mejor Contexto' : 'Sort: Best Context'}
              </option>
              <option value="rate_diff">
                {isEs ? 'Orden: Spread Tasas (P5)' : 'Sort: Rate Spread (P5)'}
              </option>
              <option value="val_diff">
                {isEs ? 'Orden: Valoración (P3)' : 'Sort: Valuation (P3)'}
              </option>
              <option value="cal_net">
                {isEs ? 'Orden: Calendario (P1)' : 'Sort: Calendar (P1)'}
              </option>
              <option value="alpha">{isEs ? 'Orden: A–Z' : 'Sort: A–Z'}</option>
            </select>

            <button
              type="button"
              onClick={handleStarMajors}
              className="px-2.5 py-1 text-[11px] font-mono border border-[var(--line)] rounded bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              title={isEs ? 'Añadir los 7 Majors a Favoritos' : 'Add 7 Majors to Favorites'}
            >
              ★ {isEs ? 'Majors' : 'Majors'}
            </button>

            <button
              type="button"
              onClick={handleResetReviewed}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono border border-[var(--line)] rounded bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              title={isEs ? 'Reiniciar checks de revisión' : 'Reset reviewed checkmarks'}
            >
              <RotateCcw className="w-3 h-3" />
              {isEs ? 'Reiniciar' : 'Reset'}
            </button>
          </div>
        </div>

        {/* RANKED 28-PAIR CHECKLIST TABLE */}
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] max-2xl:overflow-auto max-2xl:max-h-[calc(100vh-116px)]">
          <table className="w-full text-left border-separate border-spacing-0">
            <thead>
              <tr className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 w-10 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">#</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2 w-8 text-center bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">★</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">{isEs ? 'Par' : 'Pair'}</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">{isEs ? 'Veredicto' : 'Verdict'}</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">{isEs ? 'Sesgo' : 'Bias'}</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">P5 {isEs ? 'Bancos Centrales' : 'Central Banks'}</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">P3 {isEs ? 'Valoración' : 'Valuation'}</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">P4 {isEs ? 'Intermercado' : 'Intermarket'}</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">P1 {isEs ? 'Calendario' : 'Calendar'}</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">P2 SSI</th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2 text-center bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">
                  {isEs ? 'Revisado' : 'Reviewed'}
                </th>
                <th className="sticky max-2xl:top-0 2xl:top-[92px] z-20 py-2.5 px-2.5 text-right bg-[var(--surface-2)] border-b border-[var(--line)] whitespace-nowrap">
                  {isEs ? 'Mesa Quant' : 'Quant Desk'}
                </th>
              </tr>
            </thead>
              <tbody className="divide-y divide-[var(--line)] text-xs">
                {filteredPairs.map((ctx, idx) => {
                  const isSelected = activePair?.pair.symbol === ctx.pair.symbol;
                  const isFav = favoritesSet.has(ctx.pair.symbol);
                  return (
                    <tr
                      key={ctx.pair.symbol}
                      onClick={() => setSelectedSymbol(ctx.pair.symbol)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--surface-2)] border-l-2 border-l-[var(--ink)]'
                          : 'hover:bg-[var(--surface-2)]/40'
                      } ${ctx.manual.reviewed ? 'opacity-65' : ''}`}
                    >
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--ink-muted)]">
                        {idx + 1}
                      </td>
                      <td
                        className="py-2.5 px-2 text-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(ctx.pair.symbol);
                        }}
                      >
                        <Star
                          className={`w-3.5 h-3.5 mx-auto ${
                            isFav
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-[var(--ink-muted)] hover:text-amber-400'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--ink)] whitespace-nowrap">
                        {ctx.pair.symbol}
                        {ctx.vetoes.length > 0 && (
                          <ShieldAlert className="w-3.5 h-3.5 inline ml-1.5 text-rose-400" />
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <VerdictBadge
                          verdict={ctx.verdict}
                          isEs={isEs}
                          isWeakPrevBasis={ctx.isWeakPrevBasis}
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <PillarBadge
                          dir={ctx.direction === 'none' ? 'neutral' : ctx.direction}
                          isEs={isEs}
                          compact
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <PillarBadge dir={ctx.p5} isEs={isEs} compact />
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {ctx.rateDiff >= 0 ? '+' : ''}
                            {ctx.rateDiff.toFixed(2)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <PillarBadge dir={ctx.p3} isEs={isEs} compact />
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {ctx.valDiff >= 0 ? '+' : ''}
                            {ctx.valDiff.toFixed(1)}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <PillarBadge dir={ctx.p4} isEs={isEs} compact />
                          <div className="flex flex-col leading-tight text-[10px]">
                            <span
                              className={
                                ctx.effectiveRiskRegime === 'risk_on'
                                  ? 'text-emerald-400 font-semibold'
                                  : ctx.effectiveRiskRegime === 'risk_off'
                                  ? 'text-rose-400 font-semibold'
                                  : 'text-[var(--ink-muted)]'
                              }
                            >
                              {formatRiskLabel(ctx.effectiveRiskRegime)}
                            </span>
                            <span
                              className={
                                ctx.effectiveOilRegime === 'bullish'
                                  ? ctx.isCadPair
                                    ? 'text-emerald-400 font-semibold'
                                    : 'text-emerald-400/80'
                                  : ctx.effectiveOilRegime === 'bearish' || ctx.effectiveOilCrashing
                                  ? ctx.isCadPair
                                    ? 'text-rose-400 font-semibold'
                                    : 'text-rose-400/80'
                                  : 'text-[var(--ink-faint)]'
                              }
                            >
                              {isEs ? 'Crudo: ' : 'Oil: '}
                              {formatOilShortLabel(ctx.effectiveOilRegime, ctx.effectiveOilCrashing)}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <PillarBadge
                            dir={ctx.p1Direction === 'none' ? 'neutral' : ctx.p1Direction}
                            isEs={isEs}
                            compact
                          />
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {formatWeightedScore(ctx.netCalWeight)}
                          </span>
                          {ctx.hasPendingTier1 && (
                            <span
                              title={ctx.pendingTier1Events
                                .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
                                .join(' | ')}
                              className="px-1 py-0.5 text-[8px] font-bold uppercase rounded border border-amber-400/60 bg-amber-500/20 text-amber-200"
                            >
                              {isEs ? 'APARCAR' : 'PARK'}
                            </span>
                          )}
                          {ctx.hasImminentSoft && (() => {
                            const first = ctx.imminentSoftEvents[0];
                            return (
                              <span
                                title={ctx.imminentSoftEvents
                                  .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
                                  .join(' | ')}
                                className="px-1 py-0.5 text-[8px] font-bold uppercase rounded border border-sky-400/60 bg-sky-500/15 text-sky-300 animate-pulse"
                              >
                                {isEs
                                  ? `BLANDO ${first?.time || 'PRONTO'}`
                                  : `SOFT ${first?.time || 'SOON'}`}
                              </span>
                            );
                          })()}
                          {ctx.p1Freshness === 'prior_only' && (
                            <span
                              title={
                                ctx.isWeakPrevBasis
                                  ? isEs
                                    ? 'Base previa débil: solo datos blandos menores sin BC/Dato Duro'
                                    : 'Weak prior basis: minor soft prior-week data only (no CB/Hard print)'
                                  : isEs
                                  ? 'Solo eventos de semana previa'
                                  : 'Prior-week events only'
                              }
                              className={`px-1 py-0.5 text-[8px] font-bold uppercase rounded border ${
                                ctx.isWeakPrevBasis
                                  ? 'border-rose-400/50 bg-rose-500/10 text-rose-300'
                                  : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {ctx.isWeakPrevBasis
                                ? isEs
                                  ? 'PREV DÉB.'
                                  : 'WEAK PREV'
                                : 'PREV'}
                            </span>
                          )}
                          {ctx.p1Freshness === 'fresh_conflict' && (
                            <span
                              title={isEs ? 'Semana actual contradice sesgo previo' : 'Current week opposes prior bias'}
                              className="px-1 py-0.5 text-[8px] font-bold uppercase rounded border border-rose-500/50 bg-rose-500/15 text-rose-300"
                            >
                              {isEs ? 'GIRO' : 'FLIP'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <InlineSsiInput
                          value={ctx.ssiLongPct}
                          placeholder="—"
                          onCommit={(next) =>
                            updateEntry(ctx.pair.symbol, { ssiLongPct: next })
                          }
                        />
                      </td>
                      <td
                        className="py-2.5 px-2 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={ctx.manual.reviewed}
                          onChange={() =>
                            updateEntry(ctx.pair.symbol, {
                              reviewed: !ctx.manual.reviewed,
                            })
                          }
                          className="accent-[var(--ink)] cursor-pointer"
                        />
                      </td>
                      <td
                        className="py-2.5 px-3 text-right"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSendToQuantDesk(ctx);
                        }}
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono uppercase border border-[var(--line)] rounded bg-[var(--surface)] hover:bg-[var(--ink)] hover:text-[var(--bg)] text-[var(--ink)] transition-colors cursor-pointer"
                          title={isEs ? 'Abrir en Mesa Cuantitativa' : 'Open in Quant Desk'}
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
        </div>
      </div>
    </div>
  );
}
