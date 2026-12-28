import React, { useState, useEffect, useRef } from 'react';
import { FileText, Download, Upload, RotateCcw, Sparkles, RefreshCw } from 'lucide-react';
import { Language } from '../types';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';
import { G10_CENTRAL_BANK_CONFIGS } from '../utils/centralBankUtils';
import { readStoredValuationTotals } from '../utils/valuationScoring';
import { CB_LIVE_RATES_CACHE_KEY, CB_RATE_OVERRIDES_KEY } from '../hooks/useCentralBankRates';
import { INTERMARKET_CACHE_KEY } from '../hooks/useIntermarketData';
import {
  CalendarWeekScope,
  computeWeightedEventScore,
  formatWeightedScore,
  localizeCalendarNote,
  readCurrencyCalendarEvents,
  readPendingDirectionalSoftEvents,
  readPendingTier1Events,
} from '../utils/calendarToQuantDesk';
import { CefDataTier, classifyCefDataTier } from '../utils/cefEventEngine';
import {
  computeIntermarketP4Direction,
  deriveAutoRiskRegime,
  loadPairChecklistState,
} from '../utils/pairChecklistEngine';
import {
  evaluateSessionForTrade,
  getActiveTradingSession,
  getFridayRiskContext,
  TradingSessionStatus,
} from '../utils/tradingSession';

interface QuantDeskProps {
  onReturnToHub: () => void;
  language?: Language;
}

interface EventRow {
  id: string;
  type: string;
  bias: 'very_bullish' | 'bullish' | 'bearish' | 'very_bearish' | 'none';
  note: string;
  week?: 'current' | 'previous';
  tier?: CefDataTier;
}

function resolveEventWeek(evt: Pick<EventRow, 'week' | 'note'>): 'current' | 'previous' {
  if (evt.week === 'previous' || evt.week === 'current') return evt.week;
  return /^\[(Prev|Ant)\]/i.test((evt.note || '').trim()) ? 'previous' : 'current';
}

function resolveEventTier(evt: Pick<EventRow, 'tier' | 'type' | 'note'>): CefDataTier {
  if (evt.tier === 'cb_king' || evt.tier === 'hard' || evt.tier === 'soft') return evt.tier;
  if (['CB Press', 'Central Bank', 'Monetary Policy Report', 'CB Speech'].includes(evt.type)) {
    return 'cb_king';
  }
  if (['Inflation', 'Employment', 'GDP', 'Average Earnings'].includes(evt.type)) {
    return 'hard';
  }
  return classifyCefDataTier(`${evt.type || ''} ${evt.note || ''}`);
}

function getTierBadgeStyle(tier: CefDataTier, isEs: boolean): { label: string; className: string; pdfClassName: string } {
  if (tier === 'cb_king') {
    return {
      label: isEs ? 'BC' : 'CB',
      className: 'bg-purple-950/50 text-purple-300 border-purple-500/50',
      pdfClassName: 'bg-purple-50 text-purple-800 border-purple-300',
    };
  }
  if (tier === 'hard') {
    return {
      label: isEs ? 'DURO' : 'HARD',
      className: 'bg-sky-950/50 text-sky-300 border-sky-500/50',
      pdfClassName: 'bg-sky-50 text-sky-800 border-sky-300',
    };
  }
  return {
    label: isEs ? 'BLANDO' : 'SOFT',
    className: 'bg-slate-800/70 text-slate-300 border-slate-600/60',
    pdfClassName: 'bg-slate-100 text-slate-600 border-slate-300',
  };
}

interface PillarsState {
  p2: 'buy' | 'sell' | 'neutral';
  p3: 'buy' | 'sell' | 'neutral';
  p4: 'buy' | 'sell' | 'neutral';
  p5: 'buy' | 'sell' | 'neutral';
}

const G10_CURRENCIES = ['EUR', 'USD', 'GBP', 'AUD', 'NZD', 'CAD', 'CHF', 'JPY'];

const DEFAULT_PRE_TRADE_CHECKS = {
  noPendingNews: false,
  activeSession: false,
  extramacroChecked: false,
  cleanZone: false,
  validPattern: false,
  noOverexposure: false,
  controlZone: false
};

export function QuantDesk({ onReturnToHub, language = 'en' }: QuantDeskProps) {
  const isEs = language === 'es';
  const [autoFillNotice, setAutoFillNotice] = useState<string | null>(null);
  const [calendarScope, setCalendarScope] = useState<CalendarWeekScope>('both');
  const [calendarSyncNotice, setCalendarSyncNotice] = useState<string | null>(null);
  const autoFillTimerRef = useRef<number | null>(null);
  const calendarNoticeTimerRef = useRef<number | null>(null);

  const [baseCurrency, setBaseCurrency] = useState<string>('EUR');
  const [quoteCurrency, setQuoteCurrency] = useState<string>('AUD');

  const [baseEvents, setBaseEvents] = useState<EventRow[]>([
    { id: 'b_1', type: 'none', bias: 'none', note: '' }
  ]);
  const [quoteEvents, setQuoteEvents] = useState<EventRow[]>([
    { id: 'q_1', type: 'none', bias: 'none', note: '' }
  ]);

  const [pillars, setPillars] = useState<PillarsState>({
    p2: 'neutral',
    p3: 'neutral',
    p4: 'neutral',
    p5: 'neutral'
  });

  const [p4Vix, setP4Vix] = useState<string>('');
  const [p4Oil, setP4Oil] = useState<string>('');
  const [p4Gold, setP4Gold] = useState<string>('');
  const [p4Notes, setP4Notes] = useState<string>('');
  const [p5Notes, setP5Notes] = useState<string>('');
  const [noteCB, setNoteCB] = useState<string>('');
  const [noteGeo, setNoteGeo] = useState<string>('');
  const [executionModel, setExecutionModel] = useState<'standard_principal' | 'standard_secondary' | 'news_le'>('standard_principal');
  const [accountMode, setAccountMode] = useState<'challenge' | 'funded'>('challenge');
  const [weekRegime, setWeekRegime] = useState<'scarcity' | 'abundance'>('scarcity');
  const [sessionStatus, setSessionStatus] = useState<TradingSessionStatus>(() => getActiveTradingSession());
  const [preTradeChecks, setPreTradeChecks] = useState<{
    noPendingNews: boolean;
    activeSession: boolean;
    extramacroChecked: boolean;
    cleanZone: boolean;
    validPattern: boolean;
    noOverexposure: boolean;
    controlZone: boolean;
  }>({
    noPendingNews: false,
    activeSession: false,
    extramacroChecked: false,
    cleanZone: false,
    validPattern: false,
    noOverexposure: false,
    controlZone: false
  });
  const [hasHydrated, setHasHydrated] = useState<boolean>(false);
  const hasPersistedDataRef = useRef<boolean>(false);

  const showAutoFillNotice = (msg: string) => {
    if (autoFillTimerRef.current !== null) window.clearTimeout(autoFillTimerRef.current);
    setAutoFillNotice(msg);
    autoFillTimerRef.current = window.setTimeout(() => {
      setAutoFillNotice(null);
      autoFillTimerRef.current = null;
    }, 4000);
  };

  const showCalendarSyncNotice = (msg: string) => {
    if (calendarNoticeTimerRef.current !== null) window.clearTimeout(calendarNoticeTimerRef.current);
    setCalendarSyncNotice(msg);
    calendarNoticeTimerRef.current = window.setTimeout(() => {
      setCalendarSyncNotice(null);
      calendarNoticeTimerRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      setSessionStatus(getActiveTradingSession());
    }, 60_000);
    return () => {
      window.clearInterval(id);
      if (autoFillTimerRef.current !== null) window.clearTimeout(autoFillTimerRef.current);
      if (calendarNoticeTimerRef.current !== null) window.clearTimeout(calendarNoticeTimerRef.current);
    };
  }, []);

  const buildEventRowsFromCalendar = (ccy: string, scope: CalendarWeekScope, prefix: 'b' | 'q') => {
    const summary = readCurrencyCalendarEvents(ccy, scope, language);
    const ts = Date.now();
    const rows: EventRow[] =
      summary.events.length > 0
        ? summary.events.map((ev, idx) => ({
            id: `${prefix}_cal_${idx}_${ts}_${Math.random().toString(36).slice(2, 6)}`,
            type: ev.type,
            bias: ev.bias,
            note: ev.note,
            week: ev.week,
            tier: ev.tier
          }))
        : [{ id: `${prefix}_${ts}_${Math.random().toString(36).slice(2, 6)}`, type: 'none', bias: 'none', note: '', week: 'current' }];
    return { rows, summary };
  };

  // Load from localStorage on mount
  useEffect(() => {
    let resolvedBase = 'EUR';
    let resolvedQuote = 'AUD';
    let resolvedScope: CalendarWeekScope = 'both';
    let hasSavedBaseEvents = false;
    let hasSavedQuoteEvents = false;

    try {
      const saved = localStorage.getItem('kairos_sentiment_definer_data');
      if (saved) {
        hasPersistedDataRef.current = true;
        const data = JSON.parse(saved);
        if (data.baseCurrency) {
          resolvedBase = data.baseCurrency;
          setBaseCurrency(data.baseCurrency);
        }
        if (data.quoteCurrency) {
          resolvedQuote = data.quoteCurrency;
          setQuoteCurrency(data.quoteCurrency);
        }
        if (data.calendarScope === 'current' || data.calendarScope === 'previous' || data.calendarScope === 'both') {
          resolvedScope = data.calendarScope;
          setCalendarScope(data.calendarScope);
        }
        if (data.noteCB !== undefined) setNoteCB(data.noteCB);
        if (data.noteGeo !== undefined) setNoteGeo(data.noteGeo);
        if (data.p4Vix !== undefined) setP4Vix(data.p4Vix);
        if (data.p4Oil !== undefined) setP4Oil(data.p4Oil);
        if (data.p4Gold !== undefined) setP4Gold(data.p4Gold);
        if (data.p4Notes !== undefined) setP4Notes(data.p4Notes);
        if (data.p5Notes !== undefined) setP5Notes(data.p5Notes);
        if (data.executionModel) setExecutionModel(data.executionModel);
        if (data.accountMode) setAccountMode(data.accountMode);
        if (data.weekRegime === 'scarcity' || data.weekRegime === 'abundance') setWeekRegime(data.weekRegime);
        if (data.preTradeChecks && typeof data.preTradeChecks === 'object') {
          setPreTradeChecks(prev => ({ ...prev, ...data.preTradeChecks }));
        }
        if (data.state) {
          setPillars({
            p2: data.state.p2 || 'neutral',
            p3: data.state.p3 || 'neutral',
            p4: data.state.p4 || 'neutral',
            p5: data.state.p5 || 'neutral'
          });
        }
        if (Array.isArray(data.baseEvents) && data.baseEvents.length > 0) {
          const mappedBase: EventRow[] = data.baseEvents.map((e: any, idx: number) => {
            const note = localizeCalendarNote(e.note || '', language);
            return {
              id: `b_${idx}_${Date.now()}`,
              type: e.type || 'none',
              bias: e.bias || 'none',
              note,
              week: resolveEventWeek({ week: e.week, note }),
              tier: e.tier
            };
          });
          hasSavedBaseEvents = mappedBase.some((e) => e.type !== 'none' || e.bias !== 'none' || Boolean(e.note));
          setBaseEvents(mappedBase);
        }
        if (Array.isArray(data.quoteEvents) && data.quoteEvents.length > 0) {
          const mappedQuote: EventRow[] = data.quoteEvents.map((e: any, idx: number) => {
            const note = localizeCalendarNote(e.note || '', language);
            return {
              id: `q_${idx}_${Date.now()}`,
              type: e.type || 'none',
              bias: e.bias || 'none',
              note,
              week: resolveEventWeek({ week: e.week, note }),
              tier: e.tier
            };
          });
          hasSavedQuoteEvents = mappedQuote.some((e) => e.type !== 'none' || e.bias !== 'none' || Boolean(e.note));
          setQuoteEvents(mappedQuote);
        }
      }
    } catch (e) {
      console.error('Failed to parse saved Quant Desk state', e);
    } finally {
      if (!hasSavedBaseEvents) {
        const { rows, summary } = buildEventRowsFromCalendar(resolvedBase, resolvedScope, 'b');
        if (summary.events.length > 0) setBaseEvents(rows);
      }
      if (!hasSavedQuoteEvents) {
        const { rows, summary } = buildEventRowsFromCalendar(resolvedQuote, resolvedScope, 'q');
        if (summary.events.length > 0) setQuoteEvents(rows);
      }
      setHasHydrated(true);
    }
  }, []);

  // Re-localize Calendar-synced event notes when language toggles (EN <-> ES)
  useEffect(() => {
    if (!hasHydrated) return;
    setBaseEvents((prev) => {
      let changed = false;
      const next = prev.map((e) => {
        const localized = localizeCalendarNote(e.note, language);
        if (localized !== e.note) changed = true;
        return localized !== e.note ? { ...e, note: localized } : e;
      });
      return changed ? next : prev;
    });
    setQuoteEvents((prev) => {
      let changed = false;
      const next = prev.map((e) => {
        const localized = localizeCalendarNote(e.note, language);
        if (localized !== e.note) changed = true;
        return localized !== e.note ? { ...e, note: localized } : e;
      });
      return changed ? next : prev;
    });
  }, [language, hasHydrated]);

  // Save to localStorage whenever state changes (only after initial hydration and non-default edits)
  useEffect(() => {
    if (!hasHydrated) return;
    const isDefaultState =
      baseCurrency === 'EUR' &&
      quoteCurrency === 'AUD' &&
      calendarScope === 'both' &&
      !noteCB &&
      !noteGeo &&
      !p4Vix &&
      !p4Oil &&
      !p4Gold &&
      !p4Notes &&
      !p5Notes &&
      executionModel === 'standard_principal' &&
      accountMode === 'challenge' &&
      weekRegime === 'scarcity' &&
      Object.values(preTradeChecks).every((v) => !v) &&
      pillars.p2 === 'neutral' &&
      pillars.p3 === 'neutral' &&
      pillars.p4 === 'neutral' &&
      pillars.p5 === 'neutral' &&
      baseEvents.every((e) => e.type === 'none' && e.bias === 'none' && !e.note) &&
      quoteEvents.every((e) => e.type === 'none' && e.bias === 'none' && !e.note);

    if (!hasPersistedDataRef.current && isDefaultState) {
      return;
    }
    hasPersistedDataRef.current = true;

    const data = {
      baseCurrency,
      quoteCurrency,
      calendarScope,
      noteCB,
      noteGeo,
      p4Vix,
      p4Oil,
      p4Gold,
      p4Notes,
      p5Notes,
      executionModel,
      accountMode,
      weekRegime,
      preTradeChecks,
      state: pillars,
      baseEvents: baseEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note, week: resolveEventWeek(e), tier: resolveEventTier(e) })),
      quoteEvents: quoteEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note, week: resolveEventWeek(e), tier: resolveEventTier(e) }))
    };
    try {
      localStorage.setItem('kairos_sentiment_definer_data', JSON.stringify(data));
    } catch {
      // ignore
    }
  }, [hasHydrated, baseCurrency, quoteCurrency, calendarScope, noteCB, noteGeo, p4Vix, p4Oil, p4Gold, p4Notes, p5Notes, executionModel, accountMode, weekRegime, preTradeChecks, pillars, baseEvents, quoteEvents]);

  // Mathematical Score Calculation (Aligned with Finanstrading Course Rules: 3-or-1, CB King, Contradiction Veto)
  let baseScore = 0;
  let quoteScore = 0;
  let activeEventsCount = 0;
  let hasGeopolitics = false;
  let hasMajorCatalyst = false;

  const isMajorType = (t: string) => ['CB Press', 'Central Bank', 'Monetary Policy Report', 'Geopolitics', 'Fiscal / Bond Yields', 'Inflation', 'Employment'].includes(t);

  const renderEventOptions = () => (
    <>
      <option value="none">-- {isEs ? 'SELECCIONAR EVENTO' : 'SELECT EVENT'} --</option>
      <optgroup label={isEs ? "Bancos Centrales" : "Central Banks"} className="bg-[var(--bg)]">
        <option value="CB Press">{isEs ? 'Decisión / Conferencia B.C.' : 'C.B. Decisions / Press Conf'}</option>
        <option value="Central Bank">{isEs ? 'Minutas de Banco Central' : 'Central Bank Minutes'}</option>
        <option value="Monetary Policy Report">{isEs ? 'Informe Política Monetaria / Proyecciones' : 'Monetary Policy / Projections / Dot Plot'}</option>
        <option value="CB Speech">{isEs ? 'Discurso Banco Central / VIP' : 'Central Bank / VIP Speech'}</option>
      </optgroup>
      <optgroup label={isEs ? "Actividad Económica" : "Economic Activity & Growth"} className="bg-[var(--bg)]">
        <option value="GDP">{isEs ? 'PIB (Crecimiento)' : 'GDP (Growth Rate)'}</option>
        <option value="PMIs">{isEs ? 'PMIs (Mfg/Servicios)' : 'PMIs (Mfg/Services)'}</option>
        <option value="Retail Sales">{isEs ? 'Ventas Minoristas' : 'Retail Sales'}</option>
        <option value="Household Spending">{isEs ? 'Gasto Personal / Hogares / Tarjetas' : 'Household / Personal Spending & Card Sales'}</option>
        <option value="Consumer Sentiment">{isEs ? 'Confianza Consumidor' : 'Consumer Sentiment'}</option>
        <option value="Business Confidence">{isEs ? 'Confianza Empresarial (IFO/ZEW/Tankan/NAB/ANZ/CFIB/KOF)' : 'Business Confidence (IFO/ZEW/Tankan/NAB/ANZ/CFIB/KOF)'}</option>
        <option value="Industrial Production">{isEs ? 'Producción Industrial' : 'Industrial Prod.'}</option>
        <option value="Durable Goods">{isEs ? 'Bienes Duraderos / Pedidos' : 'Durable Goods / Factory Orders'}</option>
        <option value="Housing">{isEs ? 'Vivienda / Ventas de Casas' : 'Housing / Home Sales'}</option>
        <option value="Building Permits">{isEs ? 'Permisos de Construcción' : 'Building Permits'}</option>
        <option value="Trade Balance">{isEs ? 'Balanza Comercial' : 'Trade Balance'}</option>
        <option value="GDT Dairy">{isEs ? 'Índice Lácteo GDT (NZD)' : 'GDT Dairy Price Index (NZD)'}</option>
        <option value="Crude Oil Inventories">{isEs ? 'Inventarios de Crudo EIA' : 'EIA Crude Oil Inventories'}</option>
        <option value="China Credit / Loans">{isEs ? 'Crédito China / Préstamos / TSF' : 'China Credit / New Loans / TSF'}</option>
      </optgroup>
      <optgroup label={isEs ? "Inflación y Precios" : "Inflation & Prices"} className="bg-[var(--bg)]">
        <option value="Inflation">{isEs ? 'Inflación (IPC/PCE)' : 'Inflation (CPI/PCE)'}</option>
        <option value="PPI">{isEs ? 'IPP (Inflación Mayorista)' : 'PPI (Producer Inflation)'}</option>
        <option value="Food Prices">{isEs ? 'Índice de Precios de Alimentos (FPI)' : 'Food Price Index (FPI)'}</option>
        <option value="Inflation Expectations">{isEs ? 'Expectativas de Inflación' : 'Inflation Expectations'}</option>
      </optgroup>
      <optgroup label={isEs ? "Empleo y Salarios" : "Labor Market & Earnings"} className="bg-[var(--bg)]">
        <option value="Employment">{isEs ? 'NFP / Desempleo' : 'Employment (NFP/UR)'}</option>
        <option value="ADP Employment">{isEs ? 'Empleo Privado ADP' : 'ADP Nonfarm Employment'}</option>
        <option value="JOLTS">{isEs ? 'JOLTS (Ofertas de Empleo)' : 'JOLTS Job Openings'}</option>
        <option value="Jobless Claims">{isEs ? 'Peticiones Desempleo (4-sem)' : 'Jobless Claims (4-wk)'}</option>
        <option value="Claimant Count">{isEs ? 'Solicitudes Desempleo (GBP)' : 'Claimant Count Change (GBP)'}</option>
        <option value="Average Earnings">{isEs ? 'Salarios / Ingresos' : 'Average Earnings / Wages'}</option>
        <option value="Labor Productivity">{isEs ? 'Productividad Laboral / ECI' : 'Labor Productivity / ECI'}</option>
      </optgroup>
      <optgroup label={isEs ? "Geopolítica y Deuda" : "Risk, Geopolitics & Debt"} className="bg-[var(--bg)]">
        <option value="Geopolitics">{isEs ? 'Geopolítica / Guerra / Aranceles' : 'Geopolitics / War Risk'}</option>
        <option value="Fiscal / Bond Yields">{isEs ? 'Deuda Soberana / Bonos / Fiscal' : 'Sovereign Debt / Bond Yields / Fiscal'}</option>
      </optgroup>
    </>
  );

  let basePrevScore = 0;
  let baseCurrScore = 0;
  let quotePrevScore = 0;
  let quoteCurrScore = 0;
  let hasPrevEvents = false;
  let hasCurrEvents = false;
  let hasPriorHardOrCb = false;

  baseEvents.forEach(evt => {
    if (evt.type === 'Geopolitics' && evt.bias !== 'none') hasGeopolitics = true;
    if ((evt.bias === 'very_bullish' || evt.bias === 'very_bearish') && isMajorType(evt.type)) hasMajorCatalyst = true;
    let rawDelta = 0;
    if (evt.bias === 'very_bullish') rawDelta = 2;
    else if (evt.bias === 'bullish') rawDelta = 1;
    else if (evt.bias === 'bearish') rawDelta = -1;
    else if (evt.bias === 'very_bearish') rawDelta = -2;
    if (rawDelta !== 0) {
      const wk = resolveEventWeek(evt);
      const tier = resolveEventTier(evt);
      const delta = computeWeightedEventScore(rawDelta, tier, wk, weekRegime);
      baseScore += delta;
      activeEventsCount++;
      if (wk === 'previous') {
        basePrevScore += delta;
        hasPrevEvents = true;
        if (tier === 'cb_king' || tier === 'hard') hasPriorHardOrCb = true;
      } else {
        baseCurrScore += delta;
        hasCurrEvents = true;
      }
    }
  });

  quoteEvents.forEach(evt => {
    if (evt.type === 'Geopolitics' && evt.bias !== 'none') hasGeopolitics = true;
    if ((evt.bias === 'very_bullish' || evt.bias === 'very_bearish') && isMajorType(evt.type)) hasMajorCatalyst = true;
    let rawDelta = 0;
    if (evt.bias === 'very_bullish') rawDelta = 2;
    else if (evt.bias === 'bullish') rawDelta = 1;
    else if (evt.bias === 'bearish') rawDelta = -1;
    else if (evt.bias === 'very_bearish') rawDelta = -2;
    if (rawDelta !== 0) {
      const wk = resolveEventWeek(evt);
      const tier = resolveEventTier(evt);
      const delta = computeWeightedEventScore(rawDelta, tier, wk, weekRegime);
      quoteScore += delta;
      activeEventsCount++;
      if (wk === 'previous') {
        quotePrevScore += delta;
        hasPrevEvents = true;
        if (tier === 'cb_king' || tier === 'hard') hasPriorHardOrCb = true;
      } else {
        quoteCurrScore += delta;
        hasCurrEvents = true;
      }
    }
  });

  baseScore = parseFloat(baseScore.toFixed(1));
  quoteScore = parseFloat(quoteScore.toFixed(1));
  basePrevScore = parseFloat(basePrevScore.toFixed(1));
  baseCurrScore = parseFloat(baseCurrScore.toFixed(1));
  quotePrevScore = parseFloat(quotePrevScore.toFixed(1));
  quoteCurrScore = parseFloat(quoteCurrScore.toFixed(1));

  const netWeight = parseFloat((baseScore - quoteScore).toFixed(1));
  const netPrevWeight = parseFloat((basePrevScore - quotePrevScore).toFixed(1));
  const netCurrWeight = parseFloat((baseCurrScore - quoteCurrScore).toFixed(1));
  const p1Freshness: 'prior_only' | 'fresh_confirmed' | 'fresh_conflict' | 'fresh_only' | 'none' =
    activeEventsCount === 0
      ? 'none'
      : !hasCurrEvents && hasPrevEvents
      ? 'prior_only'
      : !hasPrevEvents && hasCurrEvents
      ? 'fresh_only'
      : netPrevWeight !== 0 && netCurrWeight !== 0 && Math.sign(netPrevWeight) !== Math.sign(netCurrWeight)
      ? 'fresh_conflict'
      : netCurrWeight === 0 && netPrevWeight !== 0
      ? 'prior_only'
      : 'fresh_confirmed';
  const sessionEval = evaluateSessionForTrade(sessionStatus, baseCurrency, quoteCurrency, executionModel);
  const pendingTier1Events = [
    ...readPendingTier1Events(baseCurrency),
    ...readPendingTier1Events(quoteCurrency),
  ];
  const hasPendingTier1 = pendingTier1Events.length > 0;

  const pendingSoftEvents = [
    ...readPendingDirectionalSoftEvents(baseCurrency),
    ...readPendingDirectionalSoftEvents(quoteCurrency),
  ].sort((a, b) => (a.minutesUntil ?? 9999) - (b.minutesUntil ?? 9999));
  const imminentSoftEvents = pendingSoftEvents.filter((ev) => ev.isImminent);
  const hasImminentSoft = imminentSoftEvents.length > 0;

  const step1Direction = netWeight >= 0.5 ? 'buy' : netWeight <= -0.5 ? 'sell' : 'none';
  const oppositeDirection = step1Direction === 'buy' ? 'sell' : step1Direction === 'sell' ? 'buy' : 'none';
  const isWeakPrevBasis =
    p1Freshness === 'prior_only' &&
    step1Direction !== 'none' &&
    !hasPriorHardOrCb &&
    Math.abs(netPrevWeight) < 1.5;

  let matchCount = 0;
  let opposeCount = 0;
  if (step1Direction !== 'none') {
    (['p2', 'p3', 'p4', 'p5'] as const).forEach(pKey => {
      if (pillars[pKey] === step1Direction) matchCount++;
      else if (pillars[pKey] === oppositeDirection) opposeCount++;
    });
  }

  // Course Rules: P5 (Central Banks = "El Rey", Class 39), P2 (SSI 85-99% red flag, Class 31), P4 (VIX Risk, Class 49)
  const cbOpposes = oppositeDirection !== 'none' && pillars.p5 === oppositeDirection;
  const ssiOpposes = oppositeDirection !== 'none' && pillars.p2 === oppositeDirection;
  const riskOpposes = oppositeDirection !== 'none' && pillars.p4 === oppositeDirection;

  // Contradiction Veto (Class 43): opposing pillars >= matching pillars, OR Central Bank opposes without a major unpriced catalyst
  const isContradiction =
    activeEventsCount > 0 &&
    step1Direction !== 'none' &&
    (opposeCount >= matchCount || (cbOpposes && !hasMajorCatalyst));

  // 3-or-1 Fundamental Threshold (Classes 39, 42, 45)
  const meets3Or1 = Math.abs(netWeight) >= 1.5 || hasMajorCatalyst || matchCount >= 3;
  const isApproved =
    activeEventsCount > 0 &&
    step1Direction !== 'none' &&
    matchCount >= 2 &&
    !isContradiction &&
    meets3Or1 &&
    (!isWeakPrevBasis || executionModel === 'news_le');
  const isAPlus = isApproved && opposeCount === 0 && matchCount >= 3 && pillars.p5 === step1Direction && (!hasPendingTier1 || executionModel === 'news_le');
  const isNoTrade = activeEventsCount > 0 && step1Direction !== 'none' && !isApproved;

  // Pair-Specific Course Guardrails (Classes 21, 31, 34, 37, 44, 49)
  const pairAlerts: string[] = [];
  const sellingCcy = step1Direction === 'buy' ? quoteCurrency : step1Direction === 'sell' ? baseCurrency : '';
  const buyingCcy = step1Direction === 'buy' ? baseCurrency : step1Direction === 'sell' ? quoteCurrency : '';
  if (hasPendingTier1) {
    const preview = pendingTier1Events
      .slice(0, 3)
      .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
      .join(' · ');
    const more = pendingTier1Events.length > 3 ? ` +${pendingTier1Events.length - 3}` : '';
    if (executionModel === 'news_le') {
      pairAlerts.push(
        isEs
          ? `ℹ️ Modo Noticias (L.E.) — Evento(s) Tier-1 Pendiente(s): ${preview}${more}. Espera la publicación exacta y la ruptura limpia L.E. (10–40 pips) antes de entrar.`
          : `ℹ️ News (L.E.) Mode — Pending Tier-1 Event(s): ${preview}${more}. Wait for the exact print and a clean L.E. break (10–40 pips) before entering.`
      );
    } else {
      pairAlerts.push(
        isEs
          ? `⚠️ APARCAR DIVISA — Evento(s) Tier-1 / BC Pendiente(s): ${preview}${more}. No entres antes de noticias de alto impacto (A+ bloqueado hasta la publicación).`
          : `⚠️ PARK CURRENCY — Pending Tier-1 / CB Event(s): ${preview}${more}. Do NOT enter ahead of High-Impact news (A+ capped until print).`
      );
    }
  }
  const nowDate = new Date();
  const isHolidayLiquidity =
    (nowDate.getMonth() === 11 && nowDate.getDate() >= 23) ||
    (nowDate.getMonth() === 0 && nowDate.getDate() <= 2);
  if (isHolidayLiquidity) {
    pairAlerts.push(
      isEs
        ? '⚠️ Liquidez Festiva (Navidad / Año Nuevo): Volumen institucional reducido y riesgo elevado de barridos de stop — evita mantener Challenges abiertos.'
        : '⚠️ Holiday Thin Liquidity (Christmas / New Year): Reduced institutional volume and elevated stop-hunt risk — avoid holding Challenge trades.'
    );
  }
  if (baseCurrency === 'CHF' || quoteCurrency === 'CHF') {
    pairAlerts.push(
      isEs
        ? '⚠️ Regla CHF (Clase 37): Trazar zonas SOLO en 4H (NUNCA 1H). BNS muy intervencionista.'
        : '⚠️ CHF Rule (Class 37): Draw zones in 4H ONLY (NEVER 1H). SNB is highly interventionist.'
    );
  }
  if (
    (baseCurrency === 'AUD' && quoteCurrency === 'NZD') ||
    (baseCurrency === 'NZD' && quoteCurrency === 'AUD') ||
    (baseCurrency === 'EUR' && quoteCurrency === 'GBP') ||
    (baseCurrency === 'GBP' && quoteCurrency === 'EUR')
  ) {
    pairAlerts.push(
      isEs
        ? '⚠️ Par Bandera Correlacionado (~90%, Clases 06/39): Ambas economías se mueven juntas en riesgo global — operar SOLO con divergencia doméstica clara de BC o IPC/Empleo.'
        : '⚠️ Correlated Flag Pair (~90%, Classes 06/39): Both economies move together on global risk — trade ONLY on clear domestic CB or CPI/Jobs divergence.'
    );
  }
  if (sellingCcy === 'CHF') {
    pairAlerts.push(
      isEs
        ? '⚠️ Corto en CHF: Riesgo de Short Squeeze en pánico + superávit comercial constante.'
        : '⚠️ Shorting CHF: Risk-Off Short Squeeze risk plus persistent current-account surplus.'
    );
  }
  if (ssiOpposes) {
    pairAlerts.push(
      isEs
        ? '⚠️ Alerta SSI (Clase 31): Si el posicionamiento retail está 85–99% en tu misma dirección, ESPERA o cambia de par.'
        : '⚠️ Retail SSI Red Flag (Class 31): If crowd is 85–99% in your same direction, WAIT or switch pairs.'
    );
  }
  if (riskOpposes && (['JPY', 'CHF'].includes(sellingCcy) || ['AUD', 'GBP', 'NZD', 'CAD'].includes(buyingCcy))) {
    pairAlerts.push(
      isEs
        ? '⚠️ Veto VIX / Riesgo (Clase 49): Sentimiento de riesgo (P4) en contra — NO vender refugios (JPY/CHF) ni comprar riesgo (AUD/GBP) en picos del VIX.'
        : '⚠️ Risk / VIX Veto (Class 49): Risk Sentiment (P4) opposes — do NOT short havens (JPY/CHF) or buy risk (AUD/GBP) into VIX spikes.'
    );
  }
  if (riskOpposes && ['AUD', 'NZD'].includes(sellingCcy)) {
    pairAlerts.push(
      isEs
        ? `⚠️ Veto Risk-On ${sellingCcy} (Clase 52): P4 (VIX/Materias Primas) en contra — evitar cortos swing en ${sellingCcy} si S&P 500 y materias primas suben con fuerza.`
        : `⚠️ ${sellingCcy} Risk-On Veto (Class 52): P4 (VIX/Commodities) opposes — avoid swing-shorting ${sellingCcy} while equities & broad commodities surge.`
    );
  }
  if (sessionEval.tone === 'avoid') {
    pairAlerts.push(
      isEs
        ? `⚠️ Sesión NO Óptima (${sessionStatus.labelEs} · ${sessionStatus.nyTime}): ${sessionEval.messageEs}`
        : `⚠️ Non-Optimal Session (${sessionStatus.labelEn} · ${sessionStatus.nyTime}): ${sessionEval.messageEn}`
    );
  }
  if (hasImminentSoft) {
    const preview = imminentSoftEvents
      .slice(0, 2)
      .map((ev) => {
        const timing =
          ev.minutesUntil !== null && ev.minutesUntil > 0
            ? isEs
              ? `en ${ev.minutesUntil}m`
              : `in ${ev.minutesUntil}m`
            : isEs
            ? 'en vivo/pendiente'
            : 'live/pending';
        return `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time}, ${timing})` : ` (${timing})`}`;
      })
      .join(' · ');
    pairAlerts.push(
      isEs
        ? `⚠️ DATO BLANDO INMINENTE — ${preview}: Espera la publicación antes de entrar; si rompe L.E. en tu contra, descarta el par.`
        : `⚠️ SOFT RELEASE SOON — ${preview}: Wait for the print before clicking entry; if it breaks L.E. against your bias, skip the pair.`
    );
  } else if (pendingSoftEvents.length > 0) {
    const preview = pendingSoftEvents
      .slice(0, 2)
      .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
      .join(' · ');
    const more = pendingSoftEvents.length > 2 ? ` +${pendingSoftEvents.length - 2}` : '';
    pairAlerts.push(
      isEs
        ? `ℹ️ Dato(s) Blando(s) Hoy: ${preview}${more}. Operable ahora en Semana de Escasez; solo evita entrar 15–30 min antes de la publicación.`
        : `ℹ️ Today’s Soft Release(s): ${preview}${more}. Actionable now in a Scarcity Week, just avoid entering 15–30m ahead of the print.`
    );
  }
  if (p1Freshness === 'prior_only') {
    pairAlerts.push(
      isWeakPrevBasis
        ? isEs
          ? '⚠️ Base Previa Débil (P1): El arrastre proviene solo de datos blandos menores de la semana pasada (sin BC/Dato Duro y |Ant| < 1.5) — aprobación retenida hasta confirmación nueva.'
          : '⚠️ Weak Prior Basis (P1): Carryover comes only from minor soft prior-week data (no CB/Hard print & |Prev| < 1.5) — approval held until fresh confirmation arrives.'
        : weekRegime === 'abundance'
        ? (isEs
            ? '⚠️ Solo Sesgo Previo en Semana Abundante (Clase 55): Sin datos nuevos aún — espera a los datos duros de esta semana antes de operar.'
            : '⚠️ Prior Bias Only in Abundance Week (Class 55): No fresh prints yet — wait for this week’s hard data before entering.')
        : (isEs
            ? '⚠️ Solo Sesgo Previo (P1): 100% eventos de la semana pasada — válido en Semanas Escasas; verifica squawks en vivo (Financial Juice) y aparca antes de noticias de alto impacto.'
            : '⚠️ Prior Bias Only (P1): 100% prior-week events — valid in Scarcity Weeks; check live squawks (Financial Juice) and park before upcoming high-impact releases.')
    );
  } else if (p1Freshness === 'fresh_conflict') {
    pairAlerts.push(
      isEs
        ? '⚠️ Conflicto Sesgo Previo vs. Esta Semana (Clase 55): Los datos nuevos contradicen el sesgo previo — en Semanas Abundantes el dato duro actual prevalece.'
        : '⚠️ Prior Bias vs. This Week Conflict (Class 55): Fresh catalysts oppose prior-week bias — in Abundance Weeks, new hard data overrides prior bias.'
    );
  }
  if (activeEventsCount > 0 && !noteGeo.trim()) {
    pairAlerts.push(
      isEs
        ? 'ℹ️ Extramacro / Geopolítica vacía: Verifica un squawk en vivo (ej. Financial Juice) por shocks de petróleo, geopolítica o aranceles antes de entrar.'
        : 'ℹ️ Extramacro / Geopolitics blank: Verify a live squawk (e.g., Financial Juice) for oil, geopolitical, or tariff shocks before entering.'
    );
  }
  const fridayRisk = getFridayRiskContext();
  if (fridayRisk.isLastFridayOfMonth) {
    pairAlerts.push(
      fridayRisk.isQuarterEndRebalance
        ? isEs
          ? '⚠️ Último Viernes de Trimestre / Reequilibrio de Carteras (Clases 46, 51): Flujos institucionales de fin de trimestre distorsionan fundamentales — NO abrir operaciones nuevas.'
          : '⚠️ Quarter-End Last Friday / Portfolio Rebalancing (Classes 46, 51): Institutional quarter-end fixing flows distort fundamentals — do NOT open new trades.'
        : isEs
        ? '⚠️ Último Viernes de Mes / Reequilibrio de Carteras (Clases 46, 51): Flujos de cierre mensual distorsionan fundamentales — evitar entradas nuevas.'
        : '⚠️ Last Friday of Month / Portfolio Rebalancing (Classes 46, 51): Month-end institutional rebalancing distorts fundamentals — avoid new entries.'
    );
  } else if (fridayRisk.isFriday) {
    pairAlerts.push(
      isEs
        ? '⚠️ Regla de Viernes (Clases 46, 53): Evitar operaciones nuevas los viernes (cierre semanal / flujos de fin de mes).'
        : '⚠️ Friday Caution (Classes 46, 53): Avoid major new trades on Fridays (weekly close / month-end flows).'
    );
  }
  if (cbOpposes) {
    pairAlerts.push(
      isEs
        ? '⚠️ Banco Central en Contra (Clase 39): Tipos de interés (P5) son "El Rey" — operar contra política monetaria reduce la probabilidad.'
        : '⚠️ Central Bank Conflict (Class 39): Interest Rates (P5) are King — fighting CB trajectory weakens the setup.'
    );
  }
  if (accountMode === 'funded' && isApproved && !isAPlus) {
    pairAlerts.push(
      isEs
        ? '⚠️ Cuenta Fondeada Paso 2 (Clase 36): Requiere setups A+ únicamente (0 pilares en contra + Banco Central alineado). Considera esperar.'
        : '⚠️ Funded Step 2 Filter (Class 36): Trade A+ setups ONLY (0 opposing pillars + CB aligned). Consider standing aside.'
    );
  }

  const totalChecks = 7;
  const checkedCount = Object.values(preTradeChecks).filter(Boolean).length;
  if (isApproved && checkedCount === 0) {
    pairAlerts.push(
      isEs
        ? '⚠️ Checklist Pre-Entrada Sin Completar (0/7): Completa las 7 verificaciones antes de colocar la orden.'
        : '⚠️ Pre-Entry Checklist Unchecked (0/7): Complete all 7 execution checks before placing the order.'
    );
  }
  const isExecutionReady = isApproved && checkedCount === totalChecks && (accountMode !== 'funded' || isAPlus);

  // Add / remove event rows
  const addBaseEvent = () => {
    setBaseEvents(prev => [...prev, { id: `b_${Date.now()}_${Math.random()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const removeBaseEvent = (id: string) => {
    setBaseEvents(prev => prev.length > 1 ? prev.filter(e => e.id !== id) : [{ id: `b_${Date.now()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const updateBaseEvent = (id: string, updates: Partial<EventRow>) => {
    setBaseEvents(prev => prev.map(e => {
      if (e.id !== id) return e;
      const next = { ...e, ...updates };
      if (updates.type !== undefined && updates.tier === undefined) {
        next.tier = undefined;
      }
      return next;
    }));
  };

  const addQuoteEvent = () => {
    setQuoteEvents(prev => [...prev, { id: `q_${Date.now()}_${Math.random()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const removeQuoteEvent = (id: string) => {
    setQuoteEvents(prev => prev.length > 1 ? prev.filter(e => e.id !== id) : [{ id: `q_${Date.now()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const updateQuoteEvent = (id: string, updates: Partial<EventRow>) => {
    setQuoteEvents(prev => prev.map(e => {
      if (e.id !== id) return e;
      const next = { ...e, ...updates };
      if (updates.type !== undefined && updates.tier === undefined) {
        next.tier = undefined;
      }
      return next;
    }));
  };

  const togglePillar = (pKey: keyof PillarsState, val: 'buy' | 'sell' | 'neutral') => {
    setPillars(prev => ({ ...prev, [pKey]: val }));
  };

  const formatSignedScore = formatWeightedScore;

  const handleSelectBaseCurrency = (next: string) => {
    if (next === quoteCurrency) {
      handleSwapCurrencies();
      return;
    }
    setBaseCurrency(next);
    const { rows, summary } = buildEventRowsFromCalendar(next, calendarScope, 'b');
    setBaseEvents(rows);
    const msg =
      summary.events.length > 0
        ? isEs
          ? `${next}: ${summary.events.length} evento(s) del Calendario (${formatSignedScore(summary.totalScore)})`
          : `${next}: ${summary.events.length} event(s) from Calendar (${formatSignedScore(summary.totalScore)})`
        : isEs
        ? `${next}: sin eventos puntuados en el Calendario`
        : `${next}: no scored Calendar events`;
    showCalendarSyncNotice(msg);
  };

  const handleSelectQuoteCurrency = (next: string) => {
    if (next === baseCurrency) {
      handleSwapCurrencies();
      return;
    }
    setQuoteCurrency(next);
    const { rows, summary } = buildEventRowsFromCalendar(next, calendarScope, 'q');
    setQuoteEvents(rows);
    const msg =
      summary.events.length > 0
        ? isEs
          ? `${next}: ${summary.events.length} evento(s) del Calendario (${formatSignedScore(summary.totalScore)})`
          : `${next}: ${summary.events.length} event(s) from Calendar (${formatSignedScore(summary.totalScore)})`
        : isEs
        ? `${next}: sin eventos puntuados en el Calendario`
        : `${next}: no scored Calendar events`;
    showCalendarSyncNotice(msg);
  };

  const syncBothLegsFromCalendar = (scope: CalendarWeekScope, baseCcy = baseCurrency, quoteCcy = quoteCurrency) => {
    const baseRes = buildEventRowsFromCalendar(baseCcy, scope, 'b');
    const quoteRes = buildEventRowsFromCalendar(quoteCcy, scope, 'q');
    setBaseEvents(baseRes.rows);
    setQuoteEvents(quoteRes.rows);
    return { baseSummary: baseRes.summary, quoteSummary: quoteRes.summary };
  };

  const handleCalendarScopeChange = (nextScope: CalendarWeekScope) => {
    setCalendarScope(nextScope);
    const { baseSummary, quoteSummary } = syncBothLegsFromCalendar(nextScope);
    const totalCount = baseSummary.events.length + quoteSummary.events.length;
    const msg =
      totalCount > 0
        ? isEs
          ? `Calendario: ${baseCurrency} (${formatSignedScore(baseSummary.totalScore)}) · ${quoteCurrency} (${formatSignedScore(quoteSummary.totalScore)})`
          : `Calendar: ${baseCurrency} (${formatSignedScore(baseSummary.totalScore)}) · ${quoteCurrency} (${formatSignedScore(quoteSummary.totalScore)})`
        : isEs
        ? 'Sin eventos puntuados para este par en el filtro seleccionado.'
        : 'No scored Calendar events for this pair in selected scope.';
    showCalendarSyncNotice(msg);
  };

  const handleSyncCalendarEvents = () => {
    const { baseSummary, quoteSummary } = syncBothLegsFromCalendar(calendarScope);
    const totalCount = baseSummary.events.length + quoteSummary.events.length;
    const msg =
      totalCount > 0
        ? isEs
          ? `Sincronizado: ${baseCurrency} (${formatSignedScore(baseSummary.totalScore)}) · ${quoteCurrency} (${formatSignedScore(quoteSummary.totalScore)})`
          : `Synced: ${baseCurrency} (${formatSignedScore(baseSummary.totalScore)}) · ${quoteCurrency} (${formatSignedScore(quoteSummary.totalScore)})`
        : isEs
        ? 'No se encontraron eventos puntuados en el Calendario.'
        : 'No scored Calendar events found.';
    showCalendarSyncNotice(msg);
  };

  const handleAutoFillFromHub = () => {
    const filled: string[] = [];

    // 0. Calendar Filter (Point 1) — only overwrite legs that actually have scored Calendar events
    const baseCalRes = buildEventRowsFromCalendar(baseCurrency, calendarScope, 'b');
    const quoteCalRes = buildEventRowsFromCalendar(quoteCurrency, calendarScope, 'q');
    if (baseCalRes.summary.events.length > 0) setBaseEvents(baseCalRes.rows);
    if (quoteCalRes.summary.events.length > 0) setQuoteEvents(quoteCalRes.rows);
    if (baseCalRes.summary.events.length > 0 || quoteCalRes.summary.events.length > 0) {
      filled.push(
        `P1 Cal (${baseCurrency} ${formatSignedScore(baseCalRes.summary.totalScore)} vs ${quoteCurrency} ${formatSignedScore(quoteCalRes.summary.totalScore)})`
      );
    }

    // 1. Valuation Tool (Pillar 3) — computed dynamically from saved indicators
    const totals = readStoredValuationTotals();
    if (Object.keys(totals).length > 0) {
      const baseValScore = totals[baseCurrency] ?? 0;
      const quoteValScore = totals[quoteCurrency] ?? 0;
      const diff = baseValScore - quoteValScore;
      const p3Next: 'buy' | 'sell' | 'neutral' =
        diff >= 2 ? 'buy' : diff <= -2 ? 'sell' : 'neutral';
      setPillars((prev) => ({ ...prev, p3: p3Next }));
      filled.push(
        `P3 Val (${baseCurrency} ${baseValScore.toFixed(1)} vs ${quoteCurrency} ${quoteValScore.toFixed(1)})`
      );
    }

    // 2. Central Bank Live Rates + Manual Overrides (Pillar 5)
    try {
      const liveRaw = sessionStorage.getItem(CB_LIVE_RATES_CACHE_KEY);
      const liveRates = liveRaw ? JSON.parse(liveRaw) : {};
      const ovRaw = localStorage.getItem(CB_RATE_OVERRIDES_KEY);
      const manualOverrides = ovRaw ? JSON.parse(ovRaw) : {};
      const baseCfg = G10_CENTRAL_BANK_CONFIGS.find((c) => c.currency === baseCurrency);
      const quoteCfg = G10_CENTRAL_BANK_CONFIGS.find((c) => c.currency === quoteCurrency);
      if (baseCfg && quoteCfg) {
        const baseOv = manualOverrides?.[baseCfg.code]?.rate;
        const quoteOv = manualOverrides?.[quoteCfg.code]?.rate;
        const baseEff =
          typeof baseOv === 'number' && Number.isFinite(baseOv)
            ? baseOv
            : typeof liveRates?.[baseCfg.code] === 'number'
            ? liveRates[baseCfg.code]
            : baseCfg.fallbackRate;
        const quoteEff =
          typeof quoteOv === 'number' && Number.isFinite(quoteOv)
            ? quoteOv
            : typeof liveRates?.[quoteCfg.code] === 'number'
            ? liveRates[quoteCfg.code]
            : quoteCfg.fallbackRate;
        const p5Next: 'buy' | 'sell' | 'neutral' =
          baseEff > quoteEff + 0.1 ? 'buy' : quoteEff > baseEff + 0.1 ? 'sell' : 'neutral';
        setPillars((prev) => ({ ...prev, p5: p5Next }));
        setNoteCB(
          `${baseCfg.code} ${baseEff.toFixed(2)}% vs ${quoteCfg.code} ${quoteEff.toFixed(2)}%`
        );
        filled.push('P5 CB');
      }
    } catch {
      // ignore
    }

    // 3. Intermarket Cache + Pair Checklist Overrides (Pillar 4 VIX, WTI, Risk/Oil Regime & Auto P4 Bias)
    try {
      const imRaw = sessionStorage.getItem(INTERMARKET_CACHE_KEY);
      const im = imRaw ? JSON.parse(imRaw) : null;
      const autoIm = deriveAutoRiskRegime(im);
      const checklistState = loadPairChecklistState();

      if (typeof autoIm.vix === 'number') setP4Vix(autoIm.vix.toFixed(2));
      if (typeof autoIm.oil === 'number') setP4Oil(autoIm.oil.toFixed(2));

      const hasManualOverride =
        checklistState.riskOverride !== 'auto' || checklistState.oilOverride !== 'auto';

      if (typeof autoIm.vix === 'number' || typeof autoIm.oil === 'number' || hasManualOverride) {
        const effRisk =
          checklistState.riskOverride === 'auto'
            ? autoIm.autoRiskRegime
            : checklistState.riskOverride;
        const effOil =
          checklistState.oilOverride === 'auto'
            ? autoIm.autoOilRegime
            : checklistState.oilOverride;
        const effOilCrashing =
          checklistState.oilOverride === 'auto'
            ? autoIm.autoOilCrashing
            : checklistState.oilOverride === 'bearish';

        const p4Next = computeIntermarketP4Direction(
          baseCurrency,
          quoteCurrency,
          effRisk,
          effOil
        );
        setPillars((prev) => ({ ...prev, p4: p4Next }));
        const riskLbl =
          effRisk === 'risk_on'
            ? 'Risk-On'
            : effRisk === 'risk_off'
            ? 'Risk-Off'
            : isEs
            ? 'Neutro'
            : 'Neutral';
        const oilLbl = effOilCrashing
          ? isEs
            ? 'Crudo: Caída ↓'
            : 'Oil: Crash ↓'
          : effOil === 'bullish'
          ? isEs
            ? 'Crudo: Alcista ↑'
            : 'Oil: Bullish ↑'
          : effOil === 'bearish'
          ? isEs
            ? 'Crudo: Bajista ↓'
            : 'Oil: Bearish ↓'
          : isEs
          ? 'Crudo: Neutro'
          : 'Oil: Neutral';
        setP4Notes(`${riskLbl} · ${oilLbl}`);
        filled.push(`P4 ${riskLbl}`);
      }
    } catch {
      // ignore
    }

    const msg =
      filled.length > 0
        ? isEs
          ? `Importado: ${filled.join(' · ')}`
          : `Auto-filled: ${filled.join(' · ')}`
        : isEs
        ? 'No se encontraron datos guardados en Calendario/Valoración/CB todavía.'
        : 'No saved Calendar/Valuation/CB data found yet.';
    showAutoFillNotice(msg);
  };

  const handleSwapCurrencies = () => {
    const invertDir = (val: 'buy' | 'sell' | 'neutral'): 'buy' | 'sell' | 'neutral' =>
      val === 'buy' ? 'sell' : val === 'sell' ? 'buy' : 'neutral';

    setBaseCurrency(quoteCurrency);
    setQuoteCurrency(baseCurrency);
    setBaseEvents(quoteEvents);
    setQuoteEvents(baseEvents);
    setPillars(prev => ({
      p2: invertDir(prev.p2),
      p3: invertDir(prev.p3),
      p4: invertDir(prev.p4),
      p5: invertDir(prev.p5)
    }));
  };

  // Reset
  const handleReset = () => {
    if (window.confirm(isEs ? '¿Reiniciar todos los datos del Quant Desk?' : 'Reset all Quant Desk data?')) {
      hasPersistedDataRef.current = false;
      localStorage.removeItem('kairos_sentiment_definer_data');
      setBaseCurrency('EUR');
      setQuoteCurrency('AUD');
      setCalendarScope('both');
      setBaseEvents([{ id: `b_${Date.now()}`, type: 'none', bias: 'none', note: '', week: 'current' }]);
      setQuoteEvents([{ id: `q_${Date.now()}`, type: 'none', bias: 'none', note: '', week: 'current' }]);
      setPillars({ p2: 'neutral', p3: 'neutral', p4: 'neutral', p5: 'neutral' });
      setP4Vix('');
      setP4Oil('');
      setP4Gold('');
      setP4Notes('');
      setP5Notes('');
      setNoteCB('');
      setNoteGeo('');
      setExecutionModel('standard_principal');
      setAccountMode('challenge');
      setWeekRegime('scarcity');
      setPreTradeChecks({ ...DEFAULT_PRE_TRADE_CHECKS });
    }
  };

  const getLocalDateStamp = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  // Export Backup
  const handleExportBackup = () => {
    const data = {
      baseCurrency,
      quoteCurrency,
      calendarScope,
      noteCB,
      noteGeo,
      p4Vix,
      p4Oil,
      p4Gold,
      p4Notes,
      p5Notes,
      executionModel,
      accountMode,
      weekRegime,
      preTradeChecks,
      state: pillars,
      baseEvents: baseEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note, week: resolveEventWeek(e), tier: resolveEventTier(e) })),
      quoteEvents: quoteEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note, week: resolveEventWeek(e), tier: resolveEventTier(e) }))
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kairos_sentiment_${baseCurrency}_${quoteCurrency}_${getLocalDateStamp()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Import Backup
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (data.baseCurrency) setBaseCurrency(data.baseCurrency);
        if (data.quoteCurrency) setQuoteCurrency(data.quoteCurrency);
        if (data.calendarScope === 'current' || data.calendarScope === 'previous' || data.calendarScope === 'both') {
          setCalendarScope(data.calendarScope);
        }
        if (data.noteCB !== undefined) setNoteCB(data.noteCB);
        if (data.noteGeo !== undefined) setNoteGeo(data.noteGeo);
        if (data.p4Vix !== undefined) setP4Vix(data.p4Vix);
        if (data.p4Oil !== undefined) setP4Oil(data.p4Oil);
        if (data.p4Gold !== undefined) setP4Gold(data.p4Gold);
        if (data.p4Notes !== undefined) setP4Notes(data.p4Notes);
        if (data.p5Notes !== undefined) setP5Notes(data.p5Notes);
        if (data.executionModel) setExecutionModel(data.executionModel);
        if (data.accountMode) setAccountMode(data.accountMode);
        if (data.weekRegime === 'scarcity' || data.weekRegime === 'abundance') setWeekRegime(data.weekRegime);
        if (data.preTradeChecks && typeof data.preTradeChecks === 'object') {
          setPreTradeChecks({ ...DEFAULT_PRE_TRADE_CHECKS, ...data.preTradeChecks });
        }
        if (data.state) {
          setPillars({
            p2: data.state.p2 || 'neutral',
            p3: data.state.p3 || 'neutral',
            p4: data.state.p4 || 'neutral',
            p5: data.state.p5 || 'neutral'
          });
        }
        if (Array.isArray(data.baseEvents) && data.baseEvents.length > 0) {
          setBaseEvents(data.baseEvents.map((item: any, idx: number) => {
            const note = localizeCalendarNote(item.note || '', language);
            return {
              id: `b_${idx}_${Date.now()}`,
              type: item.type || 'none',
              bias: item.bias || 'none',
              note,
              week: resolveEventWeek({ week: item.week, note }),
              tier: item.tier
            };
          }));
        }
        if (Array.isArray(data.quoteEvents) && data.quoteEvents.length > 0) {
          setQuoteEvents(data.quoteEvents.map((item: any, idx: number) => {
            const note = localizeCalendarNote(item.note || '', language);
            return {
              id: `q_${idx}_${Date.now()}`,
              type: item.type || 'none',
              bias: item.bias || 'none',
              note,
              week: resolveEventWeek({ week: item.week, note }),
              tier: item.tier
            };
          }));
        }
      } catch {
        alert(isEs ? 'Archivo de respaldo no válido' : 'Invalid backup JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const getTradeDirectionLabel = () => {
    if (isApproved) {
      return step1Direction === 'buy' ? (isEs ? 'COMPRA' : 'BUY') : (isEs ? 'VENTA' : 'SELL');
    }
    if (isNoTrade) {
      return isEs ? 'SIN OPERACIÓN' : 'NO TRADE';
    }
    return isEs ? 'NEUTRAL' : 'NEUTRAL';
  };

  // Print PDF with dynamic trade idea document title
  const handlePrint = () => {
    const direction = getTradeDirectionLabel();
    const tradeTitle = `Trade Idea - ${baseCurrency}/${quoteCurrency} - ${direction} - ${getLocalDateStamp()}`;
    const previousTitle = document.title;

    document.title = tradeTitle;
    let fallbackTimer: number | null = null;

    const restoreTitle = () => {
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };

    window.addEventListener('afterprint', restoreTitle);

    try {
      window.print();
    } finally {
      fallbackTimer = window.setTimeout(restoreTitle, 60000);
    }
  };

  const formatBiasLabel = (bias: string) => {
    if (bias === 'buy') return isEs ? '▲ COMPRA (LONG)' : '▲ BUY (LONG)';
    if (bias === 'sell') return isEs ? '▼ VENTA (SHORT)' : '▼ SELL (SHORT)';
    if (bias === 'very_bullish') return isEs ? '🟢 Muy Alcista (+2)' : '🟢 Very Bullish (+2)';
    if (bias === 'bullish') return isEs ? '🟡 Alcista (+1)' : '🟡 Bullish (+1)';
    if (bias === 'bearish') return isEs ? '🟠 Bajista (-1)' : '🟠 Bearish (-1)';
    if (bias === 'very_bearish') return isEs ? '🔴 Muy Bajista (-2)' : '🔴 Very Bearish (-2)';
    return isEs ? '— Neutral' : '— Neutral';
  };

  const formatPillarBiasShort = (dir: 'buy' | 'sell' | 'neutral' | 'none') => {
    if (dir === 'buy') return isEs ? 'COMPRA' : 'BUY';
    if (dir === 'sell') return isEs ? 'VENTA' : 'SELL';
    return isEs ? 'NEUTRO' : 'NEUTRAL';
  };

  const getPillarBiasTextColor = (dir: 'buy' | 'sell' | 'neutral' | 'none') => {
    if (dir === 'buy') return 'text-emerald-700';
    if (dir === 'sell') return 'text-rose-700';
    return 'text-slate-600';
  };

  const getEventTypeLabel = (type: string) => {
    const map: Record<string, { en: string; es: string }> = {
      'CB Press': { en: 'C.B. Decisions / Press Conf', es: 'Decisión / Conferencia B.C.' },
      'Central Bank': { en: 'Central Bank Minutes', es: 'Minutas de Banco Central' },
      'Monetary Policy Report': { en: 'Monetary Policy / Projections', es: 'Informe Política Monetaria / Proyecciones' },
      'CB Speech': { en: 'Central Bank / VIP Speech', es: 'Discurso Banco Central / VIP' },
      'GDP': { en: 'GDP (Growth Rate)', es: 'PIB (Crecimiento)' },
      'PMIs': { en: 'PMIs (Mfg/Services)', es: 'PMIs (Mfg/Servicios)' },
      'Retail Sales': { en: 'Retail Sales', es: 'Ventas Minoristas' },
      'Household Spending': { en: 'Household / Personal Spending', es: 'Gasto Personal / Hogares' },
      'Consumer Sentiment': { en: 'Consumer Sentiment', es: 'Confianza Consumidor' },
      'Business Confidence': { en: 'Business Confidence', es: 'Confianza Empresarial' },
      'Industrial Production': { en: 'Industrial Production', es: 'Producción Industrial' },
      'Durable Goods': { en: 'Durable Goods / Orders', es: 'Bienes Duraderos / Pedidos' },
      'Housing': { en: 'Housing / Home Sales', es: 'Vivienda / Ventas de Casas' },
      'Building Permits': { en: 'Building Permits', es: 'Permisos de Construcción' },
      'Trade Balance': { en: 'Trade Balance', es: 'Balanza Comercial' },
      'GDT Dairy': { en: 'GDT Dairy Price Index (NZD)', es: 'Índice Lácteo GDT (NZD)' },
      'Crude Oil Inventories': { en: 'EIA Crude Oil Inventories', es: 'Inventarios de Crudo EIA' },
      'China Credit / Loans': { en: 'China Credit / New Loans / TSF', es: 'Crédito China / Préstamos / TSF' },
      'Inflation': { en: 'Inflation (CPI/PCE)', es: 'Inflación (IPC/PCE)' },
      'PPI': { en: 'PPI (Producer Inflation)', es: 'IPP (Inflación Mayorista)' },
      'Food Prices': { en: 'Food Price Index (FPI)', es: 'Índice de Precios de Alimentos (FPI)' },
      'Inflation Expectations': { en: 'Inflation Expectations', es: 'Expectativas de Inflación' },
      'Employment': { en: 'Employment (NFP/UR)', es: 'NFP / Desempleo' },
      'ADP Employment': { en: 'ADP Nonfarm Employment', es: 'Empleo Privado ADP' },
      'JOLTS': { en: 'JOLTS Job Openings', es: 'JOLTS (Ofertas de Empleo)' },
      'Jobless Claims': { en: 'Jobless Claims (4-wk)', es: 'Peticiones Desempleo (4-sem)' },
      'Claimant Count': { en: 'Claimant Count Change (GBP)', es: 'Solicitudes Desempleo (GBP)' },
      'Average Earnings': { en: 'Average Earnings / Wages', es: 'Salarios / Ingresos' },
      'Labor Productivity': { en: 'Labor Productivity / ECI', es: 'Productividad Laboral / ECI' },
      'Geopolitics': { en: 'Geopolitics / War Risk', es: 'Geopolítica / Guerra / Aranceles' },
      'Fiscal / Bond Yields': { en: 'Sovereign Debt / Bond Yields / Fiscal', es: 'Deuda Soberana / Bonos / Fiscal' },
    };
    if (type === 'none') return isEs ? 'Evento general' : 'General Event';
    const entry = map[type];
    return entry ? (isEs ? entry.es : entry.en) : type;
  };

  const getExecutionModelLabel = (model: 'standard_principal' | 'standard_secondary' | 'news_le') => {
    if (model === 'standard_principal') return isEs ? 'Modelo Estándar Principal' : 'Standard Principal Model';
    if (model === 'standard_secondary') return isEs ? 'Modelo Estándar Secundario' : 'Standard Secondary Model';
    return isEs ? 'Trading de Noticias (L.E.)' : 'News Trading (L.E.)';
  };

  const getAccountModeLabel = (mode: 'challenge' | 'funded') => {
    if (mode === 'funded') {
      return isEs
        ? 'Fondeada (0.5–1% · Solo A+ · Retiro 2%)'
        : 'Funded (0.5–1% · A+ Only · 2% Withdrawal)';
    }
    return isEs
      ? 'Challenge Paso 1 (2% · Rotación 4 Cuentas)'
      : 'Challenge Step 1 (2% · 4-Acct Rotation)';
  };

  return (
    <div className="w-full">
      {/* ========================================== */}
      {/* 💻 SCREEN VIEW */}
      {/* ========================================== */}
      <div className="space-y-0 print:hidden">
        
        {/* 1. UNIFIED TOOL HEADER */}
        <ToolHeader
          onReturnToHub={onReturnToHub}
          language={language}
          eyebrow={isEs ? 'VALIDACIÓN FINAL · 5 PILARES' : 'FINAL EXECUTION GATE · 5 PILLARS'}
          tags={[
            isEs ? 'MODELO 5 PILARES' : '5-PILLAR MODEL',
            isEs ? 'SENTIMIENTO G10' : 'G10 SENTIMENT',
          ]}
          title="Quant Desk"
          subtitle={
            isEs
              ? 'Evalúa noticias Tier-1, posicionamiento retail (SSI), valoración macro, sentimiento de riesgo y bancos centrales para decidir si el par es operable.'
              : 'Score Tier-1 news, retail positioning (SSI), macro valuation, risk sentiment, and central banks to decide if a pair is tradable.'
          }
          actions={
            <>
              <button
                type="button"
                onClick={handlePrint}
                className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 transition cursor-pointer inline-flex items-center justify-center gap-1.5 font-semibold"
              >
                <FileText size={13} />
                <span>{isEs ? 'Generar PDF' : 'Generate PDF'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportBackup}
                className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--line-strong)] transition cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Download size={13} />
                <span>{isEs ? 'Exportar Backup' : 'Export Backup'}</span>
              </button>
              <label className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--line-strong)] transition cursor-pointer inline-flex items-center justify-center gap-1.5">
                <Upload size={13} />
                <span>{isEs ? 'Cargar Backup' : 'Import Backup'}</span>
                <input type="file" accept=".json,application/json" className="hidden" onChange={handleImportBackup} />
              </label>
              <button
                type="button"
                onClick={handleReset}
                className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-rose-500/10 text-[#EF4444] border border-[var(--line)] hover:border-[#EF4444]/40 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw size={13} />
                <span>{isEs ? 'Reiniciar' : 'Reset'}</span>
              </button>
            </>
          }
        />

        <ToolGuide
          language={language}
          title={isEs ? 'Quant Desk (5 Pilares)' : 'Quant Desk (5 Pillars)'}
          whatItDoes={
            isEs
              ? 'Evalúa cualquier par G10 con 5 pilares (Noticias, SSI, Valoración, Riesgo/VIX y Bancos Centrales) y filtra contradicciones y setups A+.'
              : 'Scores any G10 pair across 5 pillars (News, SSI, Valuation, Risk/VIX, and Central Banks) and applies contradiction and A+ filters.'
          }
          steps={
            isEs
              ? [
                  'Elige el par Base/Cotizada o pulsa "Auto-Fill desde Valoración y BC".',
                  'Añade los eventos recientes (P1) y marca los otros pilares (P2–P5).',
                  'Completa el checklist de 7 puntos antes de entrar.',
                ]
              : [
                  'Pick your Base/Quote pair or click "Auto-Fill from Valuation & CB".',
                  'Log recent Tier-1 events (P1) and set SSI, Valuation, Risk, and CB (P2–P5).',
                  'Complete the 7-point Pre-Trade Checklist before taking the trade.',
                ]
          }
          keyRule={
            isEs
              ? 'Regla 3-o-1: exige ≥3 razones claras o 1 catalizador mayor; datos contradictorios o BC en contra = NO OPERAR.'
              : '3-or-1 Rule: need ≥3 clear reasons or 1 major unpriced catalyst; conflicting pillars or opposing CB = NO TRADE.'
          }
        />

        {/* 2. MAIN WORKSPACE VIEW */}
        <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
          
          {/* TOP CONTROL PANEL: ASSET PAIR SELECTOR + VERDICT + NET WEIGHT */}
          <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
              
              {/* Left: Asset Selection */}
              <div className="space-y-2 font-mono">
                <div className="flex items-center gap-2">
                  <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase">
                    // {isEs ? 'PAR ACTIVO' : 'ACTIVE PAIR'}
                  </span>
                  <span className="text-[var(--ink-muted)]">|</span>
                  <span className="text-[10px] text-[var(--ink-muted)] uppercase">
                    {isEs ? 'CRUCE G10' : 'G10 CROSS'}
                  </span>
                </div>
                
                <div className="flex items-center gap-3 bg-[var(--bg)] border border-[var(--line)] rounded-sm px-4 py-2 w-fit">
                  {/* Base Selector */}
                  <div className="flex flex-col">
                    <span className="text-[8px] text-[var(--ink-muted)] font-bold uppercase tracking-wider">
                      {isEs ? 'DIVISA BASE' : 'BASE LEG'}
                    </span>
                    <select 
                      value={baseCurrency} 
                      onChange={(e) => handleSelectBaseCurrency(e.target.value)} 
                      className="bg-transparent text-xl font-black text-[var(--ink)] hover:text-[var(--accent)] transition font-mono focus:outline-none cursor-pointer"
                    >
                      {G10_CURRENCIES.map(c => <option key={c} value={c} className="bg-[var(--surface)]">{c}</option>)}
                    </select>
                  </div>

                  {/* Swap Button */}
                  <button
                    onClick={handleSwapCurrencies}
                    title={isEs ? 'Invertir Par' : 'Invert Currency Pair'}
                    className="w-10 h-10 min-w-[40px] min-h-[40px] bg-[var(--surface-2)] hover:bg-[var(--accent)]/15 text-[var(--ink-muted)] hover:text-[var(--accent)] border border-[var(--line)] rounded-sm text-sm transition cursor-pointer flex items-center justify-center self-center mt-2 shadow-sm"
                  >
                    ⇄
                  </button>

                  {/* Quote Selector */}
                  <div className="flex flex-col">
                    <span className="text-[8px] text-[var(--ink-muted)] font-bold uppercase tracking-wider">
                      {isEs ? 'DIVISA COTIZADA' : 'QUOTE LEG'}
                    </span>
                    <select 
                      value={quoteCurrency} 
                      onChange={(e) => handleSelectQuoteCurrency(e.target.value)} 
                      className="bg-transparent text-xl font-black text-[var(--ink)] hover:text-[var(--accent)] transition font-mono focus:outline-none cursor-pointer"
                    >
                      {G10_CURRENCIES.map(c => <option key={c} value={c} className="bg-[var(--surface)]">{c}</option>)}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleAutoFillFromHub}
                    className="px-3 py-1.5 rounded-[2px] bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 border border-[#3B82F6]/40 text-[var(--accent)] text-[10px] font-semibold uppercase tracking-wider cursor-pointer inline-flex items-center gap-1.5 transition"
                  >
                    <Sparkles size={12} />
                    <span>
                      {isEs ? 'Auto-Fill desde Valoración y BC' : 'Auto-Fill from Valuation & CB'}
                    </span>
                  </button>
                  {autoFillNotice && (
                    <span className="text-[10px] text-[#10B981] font-sans">{autoFillNotice}</span>
                  )}
                </div>
              </div>

              {/* Middle: Score Balance & Regime Badge */}
              <div className="flex flex-wrap items-center gap-4 font-mono">
                <div className="bg-[var(--bg)] border border-[var(--line)] rounded-sm p-3 min-w-[150px]">
                  <span className="text-[9px] text-[var(--ink-muted)] uppercase tracking-widest block font-bold">
                    {isEs ? 'PESO NETO CALENDARIO' : 'CALENDAR NET WEIGHT'}
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-2xl font-black ${netWeight > 0 ? 'text-[var(--accent)]' : netWeight < 0 ? 'text-rose-400' : 'text-[var(--ink)]'}`}>
                      {formatWeightedScore(netWeight)}
                    </span>
                    <span className="text-[10px] text-[var(--ink-muted)] font-sans">
                      {isEs ? 'balance pts' : 'pts balance'}
                    </span>
                  </div>
                </div>

                <div className="bg-[var(--bg)] border border-[var(--line)] rounded-sm p-3 min-w-[180px]">
                  <span className="text-[9px] text-[var(--ink-muted)] uppercase tracking-widest block font-bold">
                    {isEs ? 'VOLATILIDAD / RIESGO' : 'RISK / VOLATILITY'}
                  </span>
                  <div className="mt-1">
                    {hasGeopolitics ? (
                      <span className="text-[10px] font-mono bg-rose-950/30 border border-rose-900/70 text-rose-400 px-2 py-0.5 rounded-sm inline-block font-bold">
                        ⚠️ {isEs ? 'Riesgo Geopolítico Alto' : 'High Geopolitical Risk'}
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-muted)] px-2 py-0.5 rounded-sm inline-block">
                        {isEs ? 'Volatilidad Normal' : 'Normal Volatility'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Glowing Tactical Decision Panel */}
              <div className={`p-4 rounded-sm border flex flex-col items-center justify-center w-full lg:w-72 transition font-mono text-center ${
                isApproved 
                  ? 'bg-[var(--accent)]/10 border-[var(--accent)]/50' 
                  : isNoTrade 
                  ? 'bg-rose-950/20 border-rose-500/60' 
                  : 'bg-[var(--bg)] border-[var(--line)]'
              }`}>
                <span className="text-[10px] font-bold text-[var(--ink-muted)] uppercase tracking-widest">
                  // {isEs ? 'VEREDICTO DEL PAR' : 'TRADE VERDICT'}
                </span>
                
                {isApproved && (
                  <>
                    <span className="text-base font-black mt-1 text-[var(--accent)] tracking-wider">
                      {isAPlus
                        ? (isEs ? `A+ APROBADO (${step1Direction === 'buy' ? 'COMPRA' : 'VENTA'})` : `A+ APPROVED (${step1Direction.toUpperCase()})`)
                        : (isEs ? `APROBADO (${step1Direction === 'buy' ? 'COMPRA' : 'VENTA'})` : `APPROVED (${step1Direction.toUpperCase()})`)}
                    </span>
                    <span className="text-[10px] text-[var(--ink-muted)] mt-1 font-sans">
                      {isEs
                        ? `Pilares: ${matchCount}/4 a favor · ${opposeCount} en contra (${baseCurrency}/${quoteCurrency}).`
                        : `Pillars: ${matchCount}/4 aligned · ${opposeCount} opposing (${baseCurrency}/${quoteCurrency}).`}
                    </span>
                    {hasPendingTier1 && executionModel !== 'news_le' && (
                      <span className="mt-1.5 px-2 py-0.5 text-[9px] font-bold uppercase rounded-sm border border-amber-400/60 bg-amber-500/20 text-amber-200">
                        ⚠️ {isEs ? 'APARCAR · TIER-1 PENDIENTE' : 'PARK · TIER-1 PENDING'}
                      </span>
                    )}
                    {checkedCount < totalChecks && (
                      <span className="mt-1 px-2 py-0.5 text-[9px] font-bold uppercase rounded-sm border border-amber-500/50 bg-amber-950/40 text-amber-300">
                        {isEs ? `CHECKLIST INCOMPLETO (${checkedCount}/${totalChecks})` : `CHECKLIST INCOMPLETE (${checkedCount}/${totalChecks})`}
                      </span>
                    )}
                  </>
                )}

                {isNoTrade && (
                  <>
                    <span className="text-base font-black mt-1 text-rose-400 tracking-wider">
                      {isContradiction
                        ? (isEs ? 'NO OPERAR (CONTRADICCIÓN)' : 'NO TRADE (CONTRADICTION)')
                        : (isEs ? 'SIN OPERACIÓN' : 'NO TRADE')}
                    </span>
                    <span className="text-[10px] text-[var(--ink-muted)] mt-1 font-sans">
                      {isContradiction
                        ? (cbOpposes && !hasMajorCatalyst
                            ? (isEs ? 'Banco Central (P5) en contra sin catalizador mayor.' : 'Central Bank (P5) opposes without major catalyst.')
                            : (isEs ? `Contradicción: ${opposeCount} en contra vs ${matchCount} a favor.` : `Contradiction: ${opposeCount} opposing vs ${matchCount} aligned.`))
                        : !meets3Or1
                        ? (isEs ? 'No cumple regla 3-o-1 (requiere |peso| ≥ 2 o catalizador mayor).' : 'Fails 3-or-1 rule (needs |weight| ≥ 2 or major catalyst).')
                        : (isEs
                            ? `Faltan pilares a favor (${matchCount}/4).`
                            : `Not enough pillars aligned (${matchCount}/4).`)}
                    </span>
                  </>
                )}

                {!isApproved && !isNoTrade && (
                  <>
                    <span className="text-base font-black mt-1 text-[var(--ink-muted)] tracking-wider">
                      {isEs ? 'SIN SESGO' : 'NO BIAS'}
                    </span>
                    <span className="text-[10px] text-[var(--ink-muted)] mt-1 font-sans">
                      {isEs ? 'Añade un evento económico abajo para definir el sesgo.' : 'Add an economic event below to get a bias.'}
                    </span>
                  </>
                )}
              </div>

            </div>

            {/* COURSE GUARDRAILS & PAIR-SPECIFIC RISK ALERTS */}
            {pairAlerts.length > 0 && (
              <div className="mt-4 pt-4 border-t border-[var(--line)] grid grid-cols-1 md:grid-cols-2 gap-2">
                {pairAlerts.map((alert, idx) => (
                  <div
                    key={idx}
                    className="text-[11px] font-sans bg-amber-950/25 border border-amber-600/40 text-amber-200 px-3 py-2 rounded-sm leading-snug"
                  >
                    {alert}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* TWO-COLUMN WORKSPACE: POINT 1 CATALYSTS + 4 SUPPORTING PILLARS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* LEFT 7 COLS: POINT 1 ECONOMIC NEWS CATALYST GRID */}
            <div className="lg:col-span-7 min-w-0 space-y-6">
              
              <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl space-y-5">
                
                <div className="flex flex-wrap justify-between items-center gap-3 border-b border-[var(--line)] pb-3 font-mono">
                  <div>
                    <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase block">
                      // {isEs ? 'PUNTO 1: NOTICIAS Y CATALIZADORES' : 'POINT 1: NEWS & CATALYSTS'}
                    </span>
                    <h3 className="text-sm font-bold text-[var(--ink)] uppercase tracking-wider mt-0.5">
                      {isEs ? 'Calendario Económico y Noticias' : 'Economic Calendar & News'}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center bg-[var(--bg)] border border-[var(--line)] rounded-sm p-0.5">
                      {(
                        [
                          { id: 'scarcity', en: 'Scarcity Wk', es: 'Sem. Escasa' },
                          { id: 'abundance', en: 'Abundance Wk', es: 'Sem. Abundante' }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setWeekRegime(opt.id)}
                          title={
                            opt.id === 'scarcity'
                              ? (isEs ? 'Pocos datos duros: el Sesgo Previo pesa más (Clase 55)' : 'Few hard releases: Prior Bias carries higher weight (Class 55)')
                              : (isEs ? 'CPI/NFP/BC esta semana: el dato duro nuevo prevalece (Clase 55)' : 'CPI/NFP/CB this week: fresh hard data overrides prior bias (Class 55)')
                          }
                          className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-[2px] transition cursor-pointer ${
                            weekRegime === opt.id
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent'
                          }`}
                        >
                          {isEs ? opt.es : opt.en}
                        </button>
                      ))}
                    </div>
                    <div className="inline-flex items-center bg-[var(--bg)] border border-[var(--line)] rounded-sm p-0.5">
                      {(
                        [
                          { id: 'previous', en: 'Previous', es: 'Anterior' },
                          { id: 'current', en: 'Current', es: 'Actual' },
                          { id: 'both', en: 'Both', es: 'Ambas' }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleCalendarScopeChange(opt.id)}
                          className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-[2px] transition cursor-pointer ${
                            calendarScope === opt.id
                              ? 'bg-[var(--accent)]/20 text-[var(--accent)] border border-[var(--accent)]/40'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent'
                          }`}
                        >
                          {isEs ? opt.es : opt.en}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleSyncCalendarEvents}
                      title={isEs ? 'Sincronizar eventos desde el Calendario' : 'Sync events from Calendar'}
                      className="px-2 py-1.5 rounded-sm bg-[var(--bg)] hover:bg-[var(--accent)]/15 border border-[var(--line)] hover:border-[var(--accent)]/40 text-[var(--ink-muted)] hover:text-[var(--accent)] text-[10px] font-bold uppercase tracking-wider transition cursor-pointer inline-flex items-center gap-1"
                    >
                      <RefreshCw size={11} />
                      <span>{isEs ? 'Sync' : 'Sync'}</span>
                    </button>
                  </div>
                </div>
                {calendarSyncNotice && (
                  <div className="text-[11px] font-mono text-[#10B981] bg-emerald-950/20 border border-emerald-800/40 px-3 py-1.5 rounded-sm">
                    {calendarSyncNotice}
                  </div>
                )}

                {activeEventsCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm bg-[var(--bg)] border border-[var(--line)] font-mono text-[10px]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-amber-300 font-bold">
                        {isEs ? 'SESGO PREVIO:' : 'PRIOR BIAS:'} {formatSignedScore(netPrevWeight)}
                      </span>
                      <span className="text-[var(--ink-muted)]">·</span>
                      <span className="text-emerald-300 font-bold">
                        {isEs ? 'ESTA SEMANA:' : 'THIS WEEK:'} {formatSignedScore(netCurrWeight)}
                      </span>
                    </div>
                    {p1Freshness === 'prior_only' && (
                      <span
                        className={`px-2 py-0.5 rounded-[2px] border font-bold uppercase ${
                          isWeakPrevBasis
                            ? 'border-rose-500/50 bg-rose-950/60 text-rose-300'
                            : 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                        }`}
                      >
                        {isWeakPrevBasis
                          ? isEs
                            ? 'BASE PREVIA DÉBIL'
                            : 'WEAK PRIOR BASIS'
                          : isEs
                          ? 'SOLO SESGO PREVIO'
                          : 'PRIOR BIAS ONLY'}
                      </span>
                    )}
                    {p1Freshness === 'fresh_confirmed' && (
                      <span className="px-2 py-0.5 rounded-[2px] border border-emerald-500/50 bg-emerald-950/60 text-emerald-300 font-bold uppercase">
                        {isEs ? 'CONFIRMADO ESTA SEM.' : 'CONFIRMED THIS WEEK'}
                      </span>
                    )}
                    {p1Freshness === 'fresh_conflict' && (
                      <span className="px-2 py-0.5 rounded-[2px] border border-rose-500/50 bg-rose-950/60 text-rose-300 font-bold uppercase">
                        {isEs ? 'CONFLICTO / GIRO' : 'CONFLICTING SHIFT'}
                      </span>
                    )}
                    {p1Freshness === 'fresh_only' && (
                      <span className="px-2 py-0.5 rounded-[2px] border border-sky-500/50 bg-sky-950/60 text-sky-300 font-bold uppercase">
                        {isEs ? 'CATALIZADORES NUEVOS' : 'FRESH CATALYSTS'}
                      </span>
                    )}
                  </div>
                )}

                {p1Freshness === 'prior_only' && (
                  <div
                    className={`text-[11px] font-sans px-3 py-2 rounded-sm leading-snug border ${
                      isWeakPrevBasis
                        ? 'text-rose-200 bg-rose-950/30 border-rose-500/40'
                        : 'text-amber-200 bg-amber-950/30 border-amber-500/40'
                    }`}
                  >
                    {isWeakPrevBasis
                      ? isEs
                        ? '⚠️ Base Previa Débil (P1): El arrastre proviene solo de datos blandos menores de la semana pasada (sin BC/Dato Duro y |Ant| < 1.5). Espera un catalizador fresco antes de entrar.'
                        : '⚠️ Weak Prior Basis (P1): Carryover comes only from minor soft prior-week data (no CB/Hard print & |Prev| < 1.5). Wait for a fresh catalyst before entering.'
                      : isEs
                      ? '⚠️ Pilar 1 depende 100% del Sesgo Previo (sin datos nuevos de esta semana). Válido en Semanas Escasas — revisa squawks en vivo (Financial Juice) y aparca antes de noticias de alto impacto.'
                      : '⚠️ Pillar 1 relies 100% on Prior-Week Bias (no fresh catalysts this week yet). Valid in Scarcity Weeks — verify live squawks (Financial Juice) and park before upcoming high-impact releases.'}
                  </div>
                )}

                {p1Freshness === 'fresh_conflict' && (
                  <div className="text-[11px] font-sans text-rose-200 bg-rose-950/30 border border-rose-500/40 px-3 py-2 rounded-sm leading-snug">
                    {isEs
                      ? '⚡ Los eventos de esta semana contradicen el Sesgo Previo. En Semanas Abundantes, los datos duros actuales invalidan o reemplazan el sesgo de la semana pasada.'
                      : '⚡ This week’s catalysts oppose Prior-Week Bias. In Abundance Weeks, fresh hard data overrides last week’s bias.'}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-5">
                  
                  {/* BASE CURRENCY EVENTS PANEL */}
                  <div className="bg-[var(--bg)] p-4 rounded-sm border border-[var(--line)] space-y-3 font-mono min-w-0">
                    <div className="flex justify-between items-center border-b border-[var(--line)] pb-2 gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-[var(--accent)] uppercase truncate">
                          {isEs ? `Eventos ${baseCurrency} (Base)` : `${baseCurrency} Events (Base)`}
                        </span>
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded-[2px] border shrink-0 ${
                            baseScore > 0
                              ? 'bg-emerald-950/30 border-emerald-700/50 text-emerald-400'
                              : baseScore < 0
                              ? 'bg-rose-950/30 border-rose-700/50 text-rose-400'
                              : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)]'
                          }`}
                        >
                          {formatSignedScore(baseScore)}
                        </span>
                      </div>
                      <button 
                        type="button" 
                        onClick={addBaseEvent} 
                        className="bg-[var(--surface-2)] hover:bg-[var(--accent)]/15 text-[var(--ink)] hover:text-[var(--accent)] border border-[var(--line)] hover:border-[var(--accent)]/50 text-[10px] font-bold px-2.5 py-1 rounded-sm transition cursor-pointer flex items-center gap-1"
                      >
                        <span>+</span> {isEs ? 'AÑADIR' : 'ADD'}
                      </button>
                    </div>
                    
                    <div className="space-y-3">
                      {baseEvents.map((evt) => (
                        <div key={evt.id} className="bg-[var(--surface)] border border-[var(--line)] rounded-sm p-3 space-y-2 relative min-w-0">
                          <div className="flex flex-col gap-2 min-w-0">
                            <select 
                              value={evt.type} 
                              onChange={(e) => updateBaseEvent(evt.id, { type: e.target.value })}
                              className="w-full min-w-0 bg-[var(--bg)] border border-[var(--line)] text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 cursor-pointer font-mono min-h-[38px] sm:min-h-[34px]"
                            >
                              {renderEventOptions()}
                            </select>

                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full min-w-0">
                              <select 
                                value={evt.bias} 
                                onChange={(e) => updateBaseEvent(evt.id, { bias: e.target.value as any })}
                                className="flex-1 min-w-0 bg-[var(--bg)] border border-[var(--line)] text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-bold cursor-pointer font-mono min-h-[38px] sm:min-h-[34px]"
                              >
                                <option value="none">-- {isEs ? 'SESGO' : 'BIAS'} --</option>
                                <option value="very_bullish" className="text-emerald-400">🟢 {isEs ? 'MUY ALCISTA (+2)' : 'VERY BULLISH (+2)'}</option>
                                <option value="bullish" className="text-yellow-400">🟡 {isEs ? 'ALCISTA (+1)' : 'BULLISH (+1)'}</option>
                                <option value="bearish" className="text-orange-400">🟠 {isEs ? 'BAJISTA (-1)' : 'BEARISH (-1)'}</option>
                                <option value="very_bearish" className="text-rose-400">🔴 {isEs ? 'MUY BAJISTA (-2)' : 'VERY BEARISH (-2)'}</option>
                              </select>

                              <button
                                type="button"
                                onClick={() =>
                                  updateBaseEvent(evt.id, {
                                    week: resolveEventWeek(evt) === 'previous' ? 'current' : 'previous'
                                  })
                                }
                                title={isEs ? 'Alternar entre Esta Semana y Sesgo Previo' : 'Toggle between This Week and Prior Bias'}
                                className={`px-2 py-1 text-[9px] font-bold uppercase tracking-wider rounded-sm border shrink-0 transition cursor-pointer ${
                                  resolveEventWeek(evt) === 'previous'
                                    ? 'bg-amber-950/50 text-amber-300 border-amber-500/50'
                                    : 'bg-emerald-950/40 text-emerald-300 border-emerald-500/40'
                                }`}
                              >
                                {resolveEventWeek(evt) === 'previous'
                                  ? (isEs ? 'PREVIO' : 'PRIOR')
                                  : (isEs ? 'ESTA SEM.' : 'THIS WK')}
                              </button>
                              {(() => {
                                const tb = getTierBadgeStyle(resolveEventTier(evt), isEs);
                                return (
                                  <span className={`px-1.5 py-1 rounded-sm border text-[9px] font-bold uppercase tracking-wider shrink-0 ${tb.className}`}>
                                    {tb.label}
                                  </span>
                                );
                              })()}

                              <button 
                                type="button" 
                                onClick={() => removeBaseEvent(evt.id)} 
                                className="text-[var(--ink-muted)] hover:text-rose-400 text-sm w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center font-bold shrink-0 transition cursor-pointer border border-[var(--line)] hover:border-rose-900/50"
                                title="Delete"
                              >
                                ✕
                              </button>
                            </div>
                          </div>

                          <input 
                            type="text" 
                            value={evt.note} 
                            onChange={(e) => updateBaseEvent(evt.id, { note: e.target.value })}
                            placeholder={isEs ? "Dato real vs consenso, sorpresa, nota..." : "Actual vs consensus, beat/miss, notes..."}
                            className={`w-full text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm font-mono focus:outline-none min-h-[36px] sm:min-h-[32px] ${
                              evt.type === 'Geopolitics' 
                                ? 'bg-rose-950/20 border border-rose-900/60 text-rose-300 placeholder-rose-700/60 focus:border-rose-400' 
                                : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus:border-[var(--accent)]/50'
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* QUOTE CURRENCY EVENTS PANEL */}
                  <div className="bg-[var(--bg)] p-4 rounded-sm border border-[var(--line)] space-y-3 font-mono min-w-0">
                    <div className="flex justify-between items-center border-b border-[var(--line)] pb-2 gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-[var(--accent)] uppercase truncate">
                          {isEs ? `Eventos ${quoteCurrency} (Cotizada)` : `${quoteCurrency} Events (Quote)`}
                        </span>
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded-[2px] border shrink-0 ${
                            quoteScore > 0
                              ? 'bg-emerald-950/30 border-emerald-700/50 text-emerald-400'
                              : quoteScore < 0
                              ? 'bg-rose-950/30 border-rose-700/50 text-rose-400'
                              : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)]'
                          }`}
                        >
                          {formatSignedScore(quoteScore)}
                        </span>
                      </div>
                      <button 
                        type="button" 
                        onClick={addQuoteEvent} 
                        className="bg-[var(--surface-2)] hover:bg-[var(--accent)]/15 text-[var(--ink)] hover:text-[var(--accent)] border border-[var(--line)] hover:border-[var(--accent)]/50 text-[10px] font-bold px-2.5 py-1 rounded-sm transition cursor-pointer flex items-center gap-1"
                      >
                        <span>+</span> {isEs ? 'AÑADIR' : 'ADD'}
                      </button>
                    </div>
                    
                    <div className="space-y-3">
                      {quoteEvents.map((evt) => (
                        <div key={evt.id} className="bg-[var(--surface)] border border-[var(--line)] rounded-sm p-3 space-y-2 relative min-w-0">
                          <div className="flex flex-col gap-2 min-w-0">
                            <select 
                              value={evt.type} 
                              onChange={(e) => updateQuoteEvent(evt.id, { type: e.target.value })}
                              className="w-full min-w-0 bg-[var(--bg)] border border-[var(--line)] text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 cursor-pointer font-mono min-h-[38px] sm:min-h-[34px]"
                            >
                              {renderEventOptions()}
                            </select>

                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full min-w-0">
                              <select 
                                value={evt.bias} 
                                onChange={(e) => updateQuoteEvent(evt.id, { bias: e.target.value as any })}
                                className="flex-1 min-w-0 bg-[var(--bg)] border border-[var(--line)] text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-bold cursor-pointer font-mono min-h-[38px] sm:min-h-[34px]"
                              >
                                <option value="none">-- {isEs ? 'SESGO' : 'BIAS'} --</option>
                                <option value="very_bullish" className="text-emerald-400">🟢 {isEs ? 'MUY ALCISTA (+2)' : 'VERY BULLISH (+2)'}</option>
                                <option value="bullish" className="text-yellow-400">🟡 {isEs ? 'ALCISTA (+1)' : 'BULLISH (+1)'}</option>
                                <option value="bearish" className="text-orange-400">🟠 {isEs ? 'BAJISTA (-1)' : 'BEARISH (-1)'}</option>
                                <option value="very_bearish" className="text-rose-400">🔴 {isEs ? 'MUY BAJISTA (-2)' : 'VERY BEARISH (-2)'}</option>
                              </select>

                              <button
                                type="button"
                                onClick={() =>
                                  updateQuoteEvent(evt.id, {
                                    week: resolveEventWeek(evt) === 'previous' ? 'current' : 'previous'
                                  })
                                }
                                title={isEs ? 'Alternar entre Esta Semana y Sesgo Previo' : 'Toggle between This Week and Prior Bias'}
                                className={`px-2 py-1 text-[9px] font-bold uppercase tracking-wider rounded-sm border shrink-0 transition cursor-pointer ${
                                  resolveEventWeek(evt) === 'previous'
                                    ? 'bg-amber-950/50 text-amber-300 border-amber-500/50'
                                    : 'bg-emerald-950/40 text-emerald-300 border-emerald-500/40'
                                }`}
                              >
                                {resolveEventWeek(evt) === 'previous'
                                  ? (isEs ? 'PREVIO' : 'PRIOR')
                                  : (isEs ? 'ESTA SEM.' : 'THIS WK')}
                              </button>
                              {(() => {
                                const tb = getTierBadgeStyle(resolveEventTier(evt), isEs);
                                return (
                                  <span className={`px-1.5 py-1 rounded-sm border text-[9px] font-bold uppercase tracking-wider shrink-0 ${tb.className}`}>
                                    {tb.label}
                                  </span>
                                );
                              })()}

                              <button 
                                type="button" 
                                onClick={() => removeQuoteEvent(evt.id)} 
                                className="text-[var(--ink-muted)] hover:text-rose-400 text-sm w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center font-bold shrink-0 transition cursor-pointer border border-[var(--line)] hover:border-rose-900/50"
                                title="Delete"
                              >
                                ✕
                              </button>
                            </div>
                          </div>

                          <input 
                            type="text" 
                            value={evt.note} 
                            onChange={(e) => updateQuoteEvent(evt.id, { note: e.target.value })}
                            placeholder={isEs ? "Dato real vs consenso, sorpresa, nota..." : "Actual vs consensus, beat/miss, notes..."}
                            className={`w-full text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm font-mono focus:outline-none min-h-[36px] sm:min-h-[32px] ${
                              evt.type === 'Geopolitics' 
                                ? 'bg-rose-950/20 border border-rose-900/60 text-rose-300 placeholder-rose-700/60 focus:border-rose-400' 
                                : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus:border-[var(--accent)]/50'
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                </div>

                <p className="text-[11px] text-[var(--ink-muted)] font-sans italic border-t border-[var(--line)] pt-3">
                  {isEs 
                    ? '* Nota: Datos alcistas en la divisa Base suman (+), y en la Cotizada restan (-). Seleccionar Geopolítica activa la alerta de riesgo alto.'
                    : '* Note: Bullish events on the Base currency add (+); bullish events on the Quote currency subtract (-). Selecting Geopolitics flags high volatility risk.'}
                </p>
              </div>

              {/* MACRO & RISK NOTES */}
              <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl space-y-4 font-mono">
                <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                  <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase">
                    // {isEs ? 'NOTAS MACRO Y RIESGO' : 'MACRO & RISK NOTES'}
                  </span>
                  <span className="text-[10px] text-[var(--ink-muted)]">
                    {isEs ? 'AUTO-GUARDADO' : 'AUTO-SAVED'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--ink-muted)] uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                      <span className="text-[var(--accent)]">🏛️</span> {isEs ? 'Bancos Centrales y Tasas' : 'Central Banks & Rates'}
                    </label>
                    <textarea 
                      value={noteCB} 
                      onChange={(e) => setNoteCB(e.target.value)} 
                      rows={4}
                      className="w-full bg-[var(--bg)] border border-[var(--line)] rounded-sm p-3 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-mono leading-relaxed transition resize-none" 
                      placeholder={isEs ? "Expectativas de tasas, forward guidance, conferencias y votos..." : "Rate expectations, forward guidance, pressers, and vote splits..."}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--ink-muted)] uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                      <span className="text-rose-400">🛡️</span> {isEs ? 'Geopolítica y Riesgos de Cola' : 'Geopolitics & Tail Risks'}
                    </label>
                    <textarea 
                      value={noteGeo} 
                      onChange={(e) => setNoteGeo(e.target.value)} 
                      rows={4}
                      className="w-full bg-[var(--bg)] border border-[var(--line)] rounded-sm p-3 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-mono leading-relaxed transition resize-none" 
                      placeholder={isEs ? "Conflictos comerciales, aranceles, flujos a refugios, shocks de oferta..." : "Trade conflicts, tariffs, safe-haven flows, supply shocks..."}
                    />
                  </div>
                </div>
              </div>

            </div>

            {/* RIGHT 5 COLS: POINTS 2-5 SUPPORTING MARKET FACTORS */}
            <div className="lg:col-span-5 min-w-0 space-y-6">
              
              <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl space-y-4 font-mono">
                
                <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[var(--line)] pb-3">
                  <div>
                    <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase block">
                      // {isEs ? 'PUNTOS 2–5: PILARES DE APOYO' : 'POINTS 2–5: SUPPORTING PILLARS'}
                    </span>
                    <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider mt-0.5">
                      {isEs ? 'Confirmación de Pilares' : 'Pillar Confirmation'}
                    </h4>
                  </div>
                  <span className="text-[9px] bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/40 px-2 py-0.5 rounded-sm font-bold uppercase">
                    {isEs ? 'MÍNIMO ≥ 2 A FAVOR' : 'NEED ≥ 2 ALIGNED'}
                  </span>
                </div>

                {/* PILLAR 2: RETAIL SENTIMENT (SSI) */}
                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-3">
                  <div className="flex flex-col sm:flex-row lg:flex-col 2xl:flex-row justify-between items-start sm:items-center lg:items-start 2xl:items-center gap-3">
                    <div className="min-w-0">
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 2' : 'PILLAR 2'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Sentimiento Minorista (SSI)' : 'Retail Sentiment (SSI)'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs
                          ? 'Tu sesgo contrario (elige VENTA si el retail está muy comprado, COMPRA si está vendido).'
                          : 'Your contrarian trade bias (select SELL if retail is heavily long, BUY if heavily short).'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto lg:w-full 2xl:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p2', 'buy')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p2 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p2', 'sell')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p2 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p2', 'neutral')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p2 === 'neutral' 
                            ? 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line-strong)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        NEUT
                      </button>
                    </div>
                  </div>
                </div>

                {/* PILLAR 3: CURRENCY WEIGHTING */}
                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-3">
                  <div className="flex flex-col sm:flex-row lg:flex-col 2xl:flex-row justify-between items-start sm:items-center lg:items-start 2xl:items-center gap-3">
                    <div className="min-w-0">
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 3' : 'PILLAR 3'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Ponderación de Divisas' : 'Currency Weighting'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs ? 'Puntuación macro: inflación, empleo y PIB.' : 'Macro score based on inflation, jobs & GDP.'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto lg:w-full 2xl:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p3', 'buy')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p3 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p3', 'sell')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p3 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p3', 'neutral')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p3 === 'neutral' 
                            ? 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line-strong)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        NEUT
                      </button>
                    </div>
                  </div>
                </div>

                {/* PILLAR 4: RISK SENTIMENT */}
                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-3">
                  <div className="flex flex-col sm:flex-row lg:flex-col 2xl:flex-row justify-between items-start sm:items-center lg:items-start 2xl:items-center gap-3">
                    <div className="min-w-0">
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 4' : 'PILLAR 4'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Sentimiento de Riesgo (Intermercados)' : 'Risk Sentiment (Cross-Asset)'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs ? 'Bolsas, oro y materias primas.' : 'Equities, gold & commodities.'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto lg:w-full 2xl:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p4', 'buy')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p4 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p4', 'sell')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p4 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p4', 'neutral')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p4 === 'neutral' 
                            ? 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line-strong)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        NEUT
                      </button>
                    </div>
                  </div>

                  {/* Commodity & Risk Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 2xl:grid-cols-3 gap-2 pt-2 border-t border-[var(--line)]">
                    <div>
                      <label className="block text-[8px] font-bold text-[var(--accent)] uppercase mb-1">
                        {isEs ? 'VIX (Sentimiento Global)' : 'VIX (Global Risk)'}
                      </label>
                      <input
                        type="text"
                        value={p4Vix}
                        onChange={(e) => setP4Vix(e.target.value)}
                        placeholder={isEs ? "<15 On | 15-21 Neut | >21 Off" : "<15 On | 15-21 Neut | >21 Off"}
                        className="w-full bg-[var(--surface)] border border-[var(--line)] rounded-sm p-2 sm:p-1.5 text-xs focus:outline-none focus:border-[var(--accent)]/50 text-[var(--ink)] font-mono min-h-[36px] sm:min-h-[32px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[8px] font-bold text-[var(--ink-muted)] uppercase mb-1">
                        {isEs ? 'Petróleo Crudo (WTI)' : 'Crude Oil (WTI)'}
                      </label>
                      <input
                        type="text"
                        value={p4Oil}
                        onChange={(e) => setP4Oil(e.target.value)}
                        placeholder={isEs ? "ej. Rally $82/barril" : "e.g. Rallying $82/bbl"}
                        className="w-full bg-[var(--surface)] border border-[var(--line)] rounded-sm p-2 sm:p-1.5 text-xs focus:outline-none focus:border-[var(--accent)]/50 text-[var(--ink)] font-mono min-h-[36px] sm:min-h-[32px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[8px] font-bold text-[var(--ink-muted)] uppercase mb-1">
                        {isEs ? 'Oro (XAU/USD)' : 'Gold (XAU/USD)'}
                      </label>
                      <input
                        type="text"
                        value={p4Gold}
                        onChange={(e) => setP4Gold(e.target.value)}
                        placeholder={isEs ? "ej. Flujo refugio $2,680" : "e.g. Safe-haven bid $2,680"}
                        className="w-full bg-[var(--surface)] border border-[var(--line)] rounded-sm p-2 sm:p-1.5 text-xs focus:outline-none focus:border-[var(--accent)]/50 text-[var(--ink)] font-mono min-h-[36px] sm:min-h-[32px]"
                      />
                    </div>
                    <div className="sm:col-span-3 lg:col-span-1 2xl:col-span-3">
                      <label className="block text-[8px] font-bold text-[var(--ink-muted)] uppercase mb-1">
                        {isEs ? 'Notas de Riesgo' : 'Risk Sentiment Notes'}
                      </label>
                      <input 
                        type="text" 
                        value={p4Notes} 
                        onChange={(e) => setP4Notes(e.target.value)} 
                        placeholder={isEs ? "ej. Bolsas subiendo = Risk-On, apoya divisas de riesgo..." : "e.g. Stocks rallying = Risk-On, supports high-beta FX..."}
                        className="w-full bg-[var(--surface)] border border-[var(--line)] rounded-sm p-2 sm:p-1.5 text-xs focus:outline-none focus:border-[var(--accent)]/50 text-[var(--ink)] font-mono min-h-[36px] sm:min-h-[32px]"
                      />
                    </div>
                  </div>
                </div>

                {/* PILLAR 5: CENTRAL BANKS & INTEREST RATES */}
                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-3">
                  <div className="flex flex-col sm:flex-row lg:flex-col 2xl:flex-row justify-between items-start sm:items-center lg:items-start 2xl:items-center gap-3">
                    <div className="min-w-0">
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 5' : 'PILLAR 5'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Tasas de Interés y Bancos Centrales' : 'Interest Rates & Policy'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs ? 'Divergencia Hawkish vs Dovish y diferenciales.' : 'Hawkish vs Dovish divergence & yield spreads.'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto lg:w-full 2xl:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p5', 'buy')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p5 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p5', 'sell')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p5 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p5', 'neutral')} 
                        className={`flex-1 sm:flex-initial lg:flex-1 2xl:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p5 === 'neutral' 
                            ? 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line-strong)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        NEUT
                      </button>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[var(--line)]">
                    <label className="block text-[8px] font-bold text-[var(--ink-muted)] uppercase mb-1">
                      {isEs ? 'Notas de Política Monetaria' : 'Central Bank Divergence Note'}
                    </label>
                    <input 
                      type="text" 
                      value={p5Notes} 
                      onChange={(e) => setP5Notes(e.target.value)} 
                      placeholder={isEs ? "ej. Pausa del BoE vs recorte de 25pb descontado por el BCE..." : "e.g. BoE pause vs ECB 25bp rate cut pricing..."}
                      className="w-full bg-[var(--surface)] border border-[var(--line)] rounded-sm p-1.5 text-xs focus:outline-none focus:border-[var(--accent)]/50 text-[var(--ink)] font-mono"
                    />
                  </div>
                </div>

              </div>

            </div>

          </div>

          {/* EXECUTION MODEL & PRE-TRADE RISK GATE (COURSE METHODOLOGY) */}
          <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl space-y-5 font-mono">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-[var(--line)] pb-3">
              <div>
                <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase block">
                  // {isEs ? 'EJECUCIÓN Y GESTIÓN DE RIESGO' : 'EXECUTION & RISK CHECKLIST'}
                </span>
                <h3 className="text-sm font-bold text-[var(--ink)] uppercase tracking-wider mt-0.5">
                  {isEs ? 'Modelo de Entrada, Riesgo y Checklist' : 'Entry Model, Account Mode & Pre-Trade Checklist'}
                </h3>
              </div>
              <span
                className={`text-[10px] font-bold px-2.5 py-1 rounded-sm border uppercase tracking-wider ${
                  isExecutionReady
                    ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/60'
                    : 'bg-[var(--bg)] text-[var(--ink-muted)] border-[var(--line-strong)]'
                }`}
              >
                {isExecutionReady
                  ? (isEs ? `✓ LISTO PARA EJECUTAR (${totalChecks}/${totalChecks})` : `✓ EXECUTION READY (${totalChecks}/${totalChecks})`)
                  : (isEs ? `CHECKLIST (${checkedCount}/${totalChecks})` : `CHECKLIST (${checkedCount}/${totalChecks})`)}
              </span>
            </div>

            {/* LIVE SESSION & ROLLOVER GUARDRAIL BAR */}
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-sm border text-[11px] ${
                sessionEval.tone === 'optimal'
                  ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                  : sessionEval.tone === 'caution'
                  ? 'bg-amber-950/25 border-amber-500/40 text-amber-200'
                  : 'bg-rose-950/25 border-rose-500/50 text-rose-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 font-mono">
                <span className="font-bold uppercase tracking-wider">
                  {isEs ? sessionStatus.labelEs : sessionStatus.labelEn}
                </span>
                <span className="opacity-75">
                  · {sessionStatus.nyTime} ({sessionStatus.utcTime})
                </span>
              </div>
              <span className="font-sans text-[11px] opacity-90">
                {isEs ? sessionEval.messageEs : sessionEval.messageEn}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left 5 cols: Model & Account Mode Selectors */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-2.5">
                  <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">
                    {isEs ? '1. Modelo de Ejecución (Clases 27, 32, 33)' : '1. Execution Model (Classes 27, 32, 33)'}
                  </span>
                  <div className="space-y-1.5">
                    {[
                      {
                        id: 'standard_principal' as const,
                        title: isEs ? 'Modelo Estándar Principal' : 'Standard Principal Model',
                        desc: isEs ? 'Zonas 4H/1D (1H en tendencia fuerte no-CHF) + 15m/30m (≥3 toques) · Rangos direccionales solo a favor · RR ≥ 1:2' : '4H/1D Zones (1H on strong non-CHF trends) + 15m/30m (≥3 touches) · Directional ranges in bias only · RR ≥ 1:2'
                      },
                      {
                        id: 'standard_secondary' as const,
                        title: isEs ? 'Modelo Estándar Secundario' : 'Standard Secondary Model',
                        desc: isEs ? 'Zonas 1H + 15m · SOLO en Miedo / Euforia extrema' : '1H Zones + 15m · STRICTLY extreme Fear / Euphoria'
                      },
                      {
                        id: 'news_le' as const,
                        title: isEs ? 'Trading de Noticias (L.E.)' : 'News Trading (L.E.)',
                        desc: isEs ? '1H/30m · Ventana 10–40 pips · SL 10–60 pips · RR máx 1:2' : '1H/30m · 10–40 pip window · SL 10–60 pips · Max 1:2 RR'
                      }
                    ].map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if ((executionModel === 'news_le') !== (m.id === 'news_le')) {
                            setPreTradeChecks({ ...DEFAULT_PRE_TRADE_CHECKS });
                          }
                          setExecutionModel(m.id);
                        }}
                        className={`w-full text-left p-2.5 rounded-sm border transition cursor-pointer ${
                          executionModel === m.id
                            ? 'bg-[var(--accent)]/10 border-[var(--accent)] text-[var(--ink)]'
                            : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--line-strong)]'
                        }`}
                      >
                        <div className="text-[11px] font-bold uppercase">{m.title}</div>
                        <div className="text-[10px] font-sans opacity-80 mt-0.5">{m.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-2.5">
                  <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">
                    {isEs ? '2. Modo de Cuenta y Riesgo (Clases 35–36)' : '2. Account Risk Mode (Classes 35–36)'}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAccountMode('challenge')}
                      className={`p-2.5 rounded-sm border text-left transition cursor-pointer ${
                        accountMode === 'challenge'
                          ? 'bg-[var(--accent)]/10 border-[var(--accent)] text-[var(--ink)]'
                          : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-muted)]'
                      }`}
                    >
                      <div className="text-[10px] font-bold uppercase">{isEs ? 'Challenge (Paso 1)' : 'Challenge (Step 1)'}</div>
                      <div className="text-[10px] font-sans opacity-80 mt-0.5">{isEs ? '2% riesgo · Rotar 4 cuentas · Sin fin de semana' : '2% risk · 4-acct rotation · No weekends'}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountMode('funded')}
                      className={`p-2.5 rounded-sm border text-left transition cursor-pointer ${
                        accountMode === 'funded'
                          ? 'bg-emerald-950/40 border-emerald-500 text-emerald-200'
                          : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-muted)]'
                      }`}
                    >
                      <div className="text-[10px] font-bold uppercase">{isEs ? 'Fondeada (Paso 2)' : 'Funded / Real (Step 2)'}</div>
                      <div className="text-[10px] font-sans opacity-80 mt-0.5">{isEs ? '0.5–1% · SOLO A+ · Retirar al 2%' : '0.5–1% · A+ ONLY · Withdraw at 2%'}</div>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right 7 cols: 7 Mandatory Pre-Trade Checkboxes (Dynamic for Standard vs L.E. News) */}
              <div className="lg:col-span-7 bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-2.5">
                <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">
                  {executionModel === 'news_le'
                    ? (isEs ? '3. Checklist Pre-Entrada — Trading de Noticias L.E. (Clases 25–27)' : '3. Pre-Entry Checklist — News Trading L.E. (Classes 25–27)')
                    : (isEs ? '3. Checklist Pre-Entrada (Clases 32, 34, 38, 46, 50)' : '3. Pre-Entry Checklist (Classes 32, 34, 38, 46, 50)')}
                </span>
                <div className="space-y-2 font-sans text-xs">
                  {(executionModel === 'news_le'
                    ? [
                        {
                          key: 'noPendingNews' as const,
                          label: isEs
                            ? `Sin otro dato duro mayor (CPI/PCE/NFP/BC) en ${baseCurrency} o ${quoteCurrency} en las próximas 24h que frene el flujo institucional.`
                            : `No bigger tier-1 hard data (CPI/PCE/NFP/CB) on ${baseCurrency} or ${quoteCurrency} within 24h freezing institutional flow.`
                        },
                        {
                          key: 'activeSession' as const,
                          label: isEs
                            ? 'Ruptura limpia fuera de Límites de Expectación (L.E. Extremo) — sin sub-datos mixtos ni contradictorios.'
                            : 'Clean L.E. Extreme break outside Límites de Expectación — no mixed or conflicting sub-prints.'
                        },
                        {
                          key: 'extramacroChecked' as const,
                          label: isEs
                            ? 'Extramacro y geopolítica verificados en squawk en vivo (ej. Financial Juice) sin titulares opuestos.'
                            : 'Live extramacro & geopolitics checked via real-time squawk (e.g., Financial Juice) with no opposing headlines.'
                        },
                        {
                          key: 'cleanZone' as const,
                          label: isEs
                            ? 'Ventana de impulso 10–40 pips tras el dato (descartar si < 10 pips / reacción muerta, o 60+ pips / movimiento escapado).'
                            : '10–40 pip impulse window on release (skip if < 10 pips / muted reaction, or 60+ pips / escaped move).'
                        },
                        {
                          key: 'validPattern' as const,
                          label: isEs
                            ? 'Estructura limpia en 1H/30m, SL 10–60 pips, RR 1:1 a 1:2 máx. y salida intradía (NO mantener hacia otro dato mayor).'
                            : 'Clean 1H/30m structure, SL 10–60 pips, RR 1:1–1:2 max, intraday exit (do NOT hold into major upcoming data).'
                        },
                        {
                          key: 'noOverexposure' as const,
                          label: isEs
                            ? 'Contraparte fuerte o neutra (Principio Básico — evitar débil vs. débil) y ≤ 3 ideas activas.'
                            : 'Strong or neutral counterparty (Principio Básico — avoid weak vs. weak) and ≤ 3 active ideas.'
                        },
                        {
                          key: 'controlZone' as const,
                          label: isEs
                            ? 'Cuenta dedicada de Noticias (4ª cuenta en Challenge Paso 1) y dentro de la Zona de Control (sin FOMO).'
                            : 'Dedicated 4th News Account (if Challenge Step 1) and inside Control Zone (no FOMO).'
                        }
                      ]
                    : [
                        {
                          key: 'noPendingNews' as const,
                          label: isEs
                            ? `Sin noticia de alto impacto pendiente en ${baseCurrency} o ${quoteCurrency} (aparcar divisa antes de tipos/NFP/CPI).`
                            : `No pending high-impact release on ${baseCurrency} or ${quoteCurrency} (park currency before rates/NFP/CPI).`
                        },
                        {
                          key: 'activeSession' as const,
                          label: isEs
                            ? 'En sesión institucional activa (Londres / Solape Londres–NY) — o noticia planificada L.E. en Asia (AUD/NZD/JPY); NO en rollover.'
                            : 'In active institutional session (London / London–NY Overlap) — or planned tier-1 Asian News (L.E.) on AUD/NZD/JPY; NOT NY close/rollover.'
                        },
                        {
                          key: 'extramacroChecked' as const,
                          label: isEs
                            ? 'Extramacro y geopolítica verificados en squawk en vivo (ej. Financial Juice: petróleo, conflictos, aranceles, bancos centrales).'
                            : 'Live extramacro & geopolitics checked via real-time squawk (e.g., Financial Juice: oil, shipping/geopolitics, tariffs, CB comments).'
                        },
                        {
                          key: 'cleanZone' as const,
                          label: isEs
                            ? 'Precio saliendo de zona de reacción limpia (4H/1D) — NO entrar directamente contra una zona opuesta.'
                            : 'Price reacting from a clean 4H/1D reaction zone — NOT entering directly into an opposing zone.'
                        },
                        {
                          key: 'validPattern' as const,
                          label: isEs
                            ? 'Confirmación válida en 15m/30m (≥3 toques, bandera/cuña/tendencia, cierre de vela, sin 5m ni comprimir mechas).'
                            : 'Valid 15m/30m confirmation (≥3 touches, flag/wedge/trendline, candle close, no 5m, no compressed wicks).'
                        },
                        {
                          key: 'noOverexposure' as const,
                          label: isEs
                            ? 'Sin exposición correlacionada abierta (AUD/NZD, EUR/GBP, CAD/USD) y ≤ 3 ideas activas.'
                            : 'No correlated exposure open (AUD/NZD, EUR/GBP, CAD/USD) and ≤ 3 active ideas.'
                        },
                        {
                          key: 'controlZone' as const,
                          label: isEs
                            ? 'Dentro de la Zona de Control (Analista → Gestor → Trader separados; sin factores estresantes ni prisa).'
                            : 'Inside Control Zone (Analyst → Risk Manager → Trader separated; no stress triggers or FOMO).'
                        }
                      ]
                  ).map(item => (
                    <label
                      key={item.key}
                      className={`flex items-start gap-2.5 p-2.5 rounded-sm border cursor-pointer transition ${
                        preTradeChecks[item.key]
                          ? 'bg-emerald-950/20 border-emerald-500/40 text-[var(--ink)]'
                          : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={preTradeChecks[item.key]}
                        onChange={e => setPreTradeChecks(prev => ({ ...prev, [item.key]: e.target.checked }))}
                        className="mt-0.5 accent-emerald-500 cursor-pointer shrink-0"
                      />
                      <span className="leading-snug">{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* BOTTOM ACTION SECTION: GENERATE STRATEGY REPORT */}
          <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-6 font-mono flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xl">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[var(--accent)] uppercase tracking-wider flex items-center gap-2">
                <span>📑</span> {isEs ? 'REPORTE DE IDEA DE TRADING (PDF)' : 'TRADE IDEA SUMMARY (PDF)'}
              </div>
              <p className="text-[var(--ink-muted)] text-xs font-sans">
                {isEs 
                  ? 'Reúne el sesgo de los 5 pilares, los eventos del calendario y tus notas en una hoja limpia lista para imprimir o guardar en PDF.' 
                  : 'Exports your 5-pillar bias, calendar events, and notes into a clean one-page PDF summary.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button 
                onClick={handlePrint}
                className="bg-[var(--accent)] hover:bg-[var(--ink)] text-[var(--bg)] px-6 py-2.5 rounded-sm text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>🖨️</span> {isEs ? 'EXPORTAR PDF →' : 'EXPORT PDF →'}
              </button>
            </div>
          </div>

        </main>

      </div>

      {/* ========================================================= */}
      {/* 📄 INSTITUTIONAL STRATEGY BRIEFING DOSSIER (PDF / PRINT)  */}
      {/* ========================================================= */}
      <div id="pdf-report-container" className="hidden print:block p-0 text-slate-950 bg-white max-w-4xl mx-auto font-sans leading-normal" style={{ backgroundColor: '#ffffff', color: '#0f172a' }}>
        
        {/* TOP CLASSIFICATION ACCENT BAR */}
        <div className="h-1.5 bg-slate-900 w-full mb-4" />

        {/* INSTITUTIONAL MASTHEAD */}
        <div className="border-b-2 border-slate-900 pb-4 mb-5 flex justify-between items-start">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[9px] font-black tracking-widest bg-slate-900 text-white px-2 py-0.5 uppercase font-mono">
                {isEs ? 'IDEA DE TRADING // RESUMEN' : 'TRADE IDEA // SUMMARY'}
              </span>
              <span className="text-[9px] font-bold text-slate-500 font-mono tracking-wider">
                DOC ID: KGR-QD-{baseCurrency}{quoteCurrency}-{getLocalDateStamp().replace(/-/g, '')}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-950 uppercase font-sans">
              TRADE IDEA — {baseCurrency}/{quoteCurrency} // {getTradeDirectionLabel()}
            </h1>
            <p className="text-[10px] text-slate-600 font-medium font-mono uppercase tracking-wider mt-0.5">
              Kairos Macro Hub // {isEs ? 'Definidor de Sentimiento · Modelo 5 Pilares' : 'Currency Sentiment Definer · 5-Pillar Model'}
            </p>
          </div>
          <div className="text-right">
            <div className="text-3xl font-black text-slate-900 font-mono tracking-tight">
              {baseCurrency}/{quoteCurrency}
            </div>
            <div className="text-[10px] text-slate-500 font-mono mt-0.5">
              {new Date().toLocaleDateString(isEs ? 'es-ES' : 'en-US', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              })}
            </div>
            <div className="text-[9px] text-slate-400 font-mono">
              {isEs ? 'HORA:' : 'TIME:'}{' '}
              {new Date().toLocaleTimeString(isEs ? 'es-ES' : 'en-US', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
              })}
            </div>
          </div>
        </div>

        {/* 1. VERDICT HERO CARD */}
        <div className="mb-5 border border-slate-300 bg-slate-50/80 p-4 rounded-sm print-avoid-break">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-200">
            <div>
              <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 font-mono block">
                {isEs ? '// VEREDICTO DEL PAR' : '// TRADE VERDICT'}
              </span>
              <div className="flex flex-wrap items-center gap-2.5 mt-1">
                {isApproved ? (
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-sm font-black uppercase tracking-wider ${
                    step1Direction === 'buy' ? 'bg-emerald-700 text-white' : 'bg-rose-700 text-white'
                  }`}>
                    <span>{step1Direction === 'buy' ? '▲' : '▼'}</span>
                    {isAPlus
                      ? isEs
                        ? `A+ APROBADO: ${step1Direction === 'buy' ? 'COMPRA (LONG)' : 'VENTA (SHORT)'}`
                        : `A+ APPROVED: ${step1Direction.toUpperCase()}`
                      : isEs
                      ? `APROBADO: ${step1Direction === 'buy' ? 'COMPRA (LONG)' : 'VENTA (SHORT)'}`
                      : `APPROVED: ${step1Direction.toUpperCase()}`}
                  </span>
                ) : isNoTrade ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-sm font-black uppercase tracking-wider bg-slate-800 text-white">
                    <span>■</span>{' '}
                    {isContradiction
                      ? isEs
                        ? 'NO OPERAR (CONTRADICCIÓN)'
                        : 'NO TRADE (CONTRADICTION)'
                      : isEs
                      ? 'SIN OPERACIÓN (NO TRADE)'
                      : 'NO TRADE (CRITERIA NOT MET)'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-sm font-black uppercase tracking-wider bg-slate-600 text-white">
                    <span>●</span> {isEs ? 'SIN SESGO' : 'NEUTRAL / NO BIAS'}
                  </span>
                )}
                <span className="text-xs font-mono text-slate-600">
                  {step1Direction !== 'none'
                    ? isEs
                      ? `Pilares: ${matchCount}/4 a favor · ${opposeCount} en contra`
                      : `Pillars: ${matchCount}/4 aligned · ${opposeCount} opposing`
                    : isEs
                    ? 'Sin suficiente confluencia'
                    : 'Waiting for alignment'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-4 text-right">
              <div className="border-l border-slate-300 pl-4">
                <span className="text-[9px] font-bold uppercase font-mono text-slate-500 block">
                  {isEs ? 'Peso Neto' : 'Net Weight'}
                </span>
                <span className={`text-xl font-black font-mono ${
                  netWeight > 0 ? 'text-emerald-700' : netWeight < 0 ? 'text-rose-700' : 'text-slate-800'
                }`}>
                  {formatWeightedScore(netWeight)} PTS
                </span>
              </div>
              <div className="border-l border-slate-300 pl-4">
                <span className="text-[9px] font-bold uppercase font-mono text-slate-500 block">
                  {isEs ? 'Sesgo Calendario' : 'Calendar Bias'}
                </span>
                <span className={`text-sm font-black font-mono uppercase ${getPillarBiasTextColor(step1Direction)}`}>
                  {formatPillarBiasShort(step1Direction)}
                </span>
              </div>
            </div>
          </div>

          {/* 5-Pillar Metric Cards Ribbon */}
          <div className="grid grid-cols-5 gap-2 pt-3 text-[10px] font-mono">
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'P1 Calendario' : 'P1 Calendar'}</span>
              <span className={`font-bold ${getPillarBiasTextColor(step1Direction)}`}>
                {formatPillarBiasShort(step1Direction)} ({formatSignedScore(netWeight)})
              </span>
            </div>
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'P2 SSI Retail' : 'P2 Retail SSI'}</span>
              <span className={`font-bold uppercase ${getPillarBiasTextColor(pillars.p2)}`}>
                {formatPillarBiasShort(pillars.p2)}
              </span>
            </div>
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'P3 Valoración' : 'P3 Valuation'}</span>
              <span className={`font-bold uppercase ${getPillarBiasTextColor(pillars.p3)}`}>
                {formatPillarBiasShort(pillars.p3)}
              </span>
            </div>
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'P4 Intermercado' : 'P4 Intermarket'}</span>
              <span className={`font-bold uppercase ${getPillarBiasTextColor(pillars.p4)}`}>
                {formatPillarBiasShort(pillars.p4)}
              </span>
            </div>
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'P5 Bancos Cent.' : 'P5 Central Banks'}</span>
              <span className={`font-bold uppercase ${getPillarBiasTextColor(pillars.p5)}`}>
                {formatPillarBiasShort(pillars.p5)}
              </span>
            </div>
          </div>
        </div>

        {/* ACTIVE RISK ALERTS / GUARDRAILS */}
        {pairAlerts.length > 0 && (
          <div className="mb-5 border border-amber-300 bg-amber-50/80 p-3 rounded-sm space-y-1 print-avoid-break">
            <div className="text-[9px] font-bold uppercase tracking-widest text-amber-900 font-mono">
              {isEs ? '// ALERTAS Y REGLAS DE RIESGO ACTIVAS' : '// ACTIVE RISK ALERTS & GUARDRAILS'}
            </div>
            {pairAlerts.map((alertText, idx) => (
              <div key={`pdf_alert_${idx}`} className="text-[10px] text-amber-950 font-sans leading-snug">
                {alertText}
              </div>
            ))}
          </div>
        )}

        {/* 2. SECTION: CALENDAR EVENTS */}
        <div className="mb-5">
          <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1 mb-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-950 font-sans">
              1. {isEs ? 'Eventos del Calendario (Pilar 1)' : 'Calendar Events (Pillar 1)'}
            </h2>
            <span className="text-[9px] font-mono text-slate-500 uppercase">
              {baseCurrency} {formatSignedScore(baseScore)} · {quoteCurrency} {formatSignedScore(quoteScore)} ·{' '}
              {isEs ? 'Neto' : 'Net'} {formatSignedScore(netWeight)} ({isEs ? 'Prev' : 'Prior'} {formatSignedScore(netPrevWeight)} · {isEs ? 'Act' : 'Curr'} {formatSignedScore(netCurrWeight)} · {weekRegime === 'scarcity' ? (isEs ? 'Escasa' : 'Scarcity') : (isEs ? 'Abundante' : 'Abundance')})
            </span>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 text-[10px] uppercase font-bold text-left font-mono">
                <th className="p-2 border border-slate-300 w-[16%]">{isEs ? 'Divisa' : 'Currency'}</th>
                <th className="p-2 border border-slate-300 w-[34%]">{isEs ? 'Evento' : 'Event'}</th>
                <th className="p-2 border border-slate-300 w-[20%]">{isEs ? 'Sesgo' : 'Bias'}</th>
                <th className="p-2 border border-slate-300 w-[30%]">{isEs ? 'Notas' : 'Notes'}</th>
              </tr>
            </thead>
            <tbody>
              {baseEvents.filter(e => e.type !== 'none' || e.bias !== 'none' || Boolean(e.note.trim())).map((e, idx) => (
                <tr key={`b_pr_${idx}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                  <td className="p-2 border border-slate-300 font-bold font-mono">
                    <span className="bg-slate-200 text-slate-900 px-1.5 py-0.5 text-[10px] mr-1">{baseCurrency}</span> (Base)
                  </td>
                  <td className="p-2 border border-slate-300 font-semibold text-slate-900">
                    <span>{getEventTypeLabel(e.type)}</span>
                    <span className={`ml-1.5 px-1 py-0.5 text-[8px] font-mono font-bold uppercase border ${resolveEventWeek(e) === 'previous' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'}`}>
                      {resolveEventWeek(e) === 'previous' ? (isEs ? 'SESGO PREVIO' : 'PRIOR BIAS') : (isEs ? 'ESTA SEM.' : 'THIS WEEK')}
                    </span>
                    {(() => {
                      const tb = getTierBadgeStyle(resolveEventTier(e), isEs);
                      return (
                        <span className={`ml-1 px-1 py-0.5 text-[8px] font-mono font-bold uppercase border ${tb.pdfClassName}`}>
                          {tb.label}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="p-2 border border-slate-300 font-mono text-[11px] font-bold">
                    <span className={e.bias.includes('bullish') ? 'text-emerald-700' : e.bias.includes('bearish') ? 'text-rose-700' : 'text-slate-600'}>
                      {formatBiasLabel(e.bias)}
                    </span>
                  </td>
                  <td className="p-2 border border-slate-300 text-slate-700 font-mono text-[10px] break-words">{e.note || '—'}</td>
                </tr>
              ))}
              {quoteEvents.filter(e => e.type !== 'none' || e.bias !== 'none' || Boolean(e.note.trim())).map((e, idx) => (
                <tr key={`q_pr_${idx}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                  <td className="p-2 border border-slate-300 font-bold font-mono">
                    <span className="bg-slate-200 text-slate-900 px-1.5 py-0.5 text-[10px] mr-1">{quoteCurrency}</span> ({isEs ? 'Cotizada' : 'Quote'})
                  </td>
                  <td className="p-2 border border-slate-300 font-semibold text-slate-900">
                    <span>{getEventTypeLabel(e.type)}</span>
                    <span className={`ml-1.5 px-1 py-0.5 text-[8px] font-mono font-bold uppercase border ${resolveEventWeek(e) === 'previous' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'}`}>
                      {resolveEventWeek(e) === 'previous' ? (isEs ? 'SESGO PREVIO' : 'PRIOR BIAS') : (isEs ? 'ESTA SEM.' : 'THIS WEEK')}
                    </span>
                    {(() => {
                      const tb = getTierBadgeStyle(resolveEventTier(e), isEs);
                      return (
                        <span className={`ml-1 px-1 py-0.5 text-[8px] font-mono font-bold uppercase border ${tb.pdfClassName}`}>
                          {tb.label}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="p-2 border border-slate-300 font-mono text-[11px] font-bold">
                    <span className={e.bias.includes('bullish') ? 'text-emerald-700' : e.bias.includes('bearish') ? 'text-rose-700' : 'text-slate-600'}>
                      {formatBiasLabel(e.bias)}
                    </span>
                  </td>
                  <td className="p-2 border border-slate-300 text-slate-700 font-mono text-[10px] break-words">{e.note || '—'}</td>
                </tr>
              ))}
              {baseEvents.every(e => e.type === 'none' && e.bias === 'none' && !e.note.trim()) &&
                quoteEvents.every(e => e.type === 'none' && e.bias === 'none' && !e.note.trim()) && (
                <tr>
                  <td colSpan={4} className="p-4 text-center text-slate-400 italic">
                    {isEs ? 'Sin eventos registrados para este par.' : 'No events logged for this pair.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 3. SECTION: 5-PILLAR SUMMARY */}
        <div className="mb-5 print-avoid-break">
          <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1 mb-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-950 font-sans">
              2. {isEs ? 'Resumen de los 5 Pilares' : '5-Pillar Summary'}
            </h2>
            <span className="text-[9px] font-mono text-slate-500 uppercase">
              {isEs ? 'Alineación del Par' : 'Pair Alignment'}
            </span>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 text-[10px] uppercase font-bold text-left font-mono">
                <th className="p-2 border border-slate-300 w-[65%]">{isEs ? 'Pilar' : 'Pillar'}</th>
                <th className="p-2 border border-slate-300 text-right w-[35%]">{isEs ? 'Sesgo' : 'Bias'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 1: Calendario y Noticias' : 'Pillar 1: Calendar & News'}</span>
                  <span className="text-[10px] text-slate-500 block">{isEs ? 'Eventos de la semana y balance neto' : 'Weekly events and net score'}</span>
                </td>
                <td className={`p-2 border border-slate-300 text-right font-mono font-bold uppercase ${getPillarBiasTextColor(step1Direction)}`}>
                  {formatBiasLabel(step1Direction)} ({formatSignedScore(netWeight)})
                </td>
              </tr>
              <tr className="bg-slate-50/40">
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 2: Sentimiento Retail (SSI)' : 'Pillar 2: Retail Sentiment (SSI)'}</span>
                  <span className="text-[10px] text-slate-500 block">{isEs ? 'Filtro contrario de posicionamiento retail' : 'Contrarian retail positioning filter'}</span>
                </td>
                <td className={`p-2 border border-slate-300 text-right font-mono font-bold uppercase ${getPillarBiasTextColor(pillars.p2)}`}>
                  {formatPillarBiasShort(pillars.p2)}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 3: Valoración de Divisas' : 'Pillar 3: Currency Weighting'}</span>
                  <span className="text-[10px] text-slate-500 block">{isEs ? 'Inflación, empleo, PIB y PMIs' : 'Inflation, jobs, GDP, and PMIs'}</span>
                </td>
                <td className={`p-2 border border-slate-300 text-right font-mono font-bold uppercase ${getPillarBiasTextColor(pillars.p3)}`}>
                  {formatPillarBiasShort(pillars.p3)}
                </td>
              </tr>
              <tr className="bg-slate-50/40">
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 4: Sentimiento de Riesgo y Materias Primas' : 'Pillar 4: Risk Sentiment & Commodities'}</span>
                  <span className="text-[10px] text-slate-500 block break-words">
                    VIX: {p4Vix || '—'} · WTI: {p4Oil || '—'} · {isEs ? 'Oro' : 'Gold'}: {p4Gold || '—'}
                    {p4Notes ? ` · ${isEs ? 'Nota' : 'Note'}: ${p4Notes}` : ''}
                  </span>
                </td>
                <td className={`p-2 border border-slate-300 text-right font-mono font-bold uppercase ${getPillarBiasTextColor(pillars.p4)}`}>
                  {formatPillarBiasShort(pillars.p4)}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 5: Bancos Centrales y Tasas' : 'Pillar 5: Central Banks & Rates'}</span>
                  <span className="text-[10px] text-slate-500 block break-words">
                    {isEs ? 'Divergencia Hawkish / Dovish' : 'Hawkish / Dovish Divergence'} · {p5Notes ? `${isEs ? 'Nota' : 'Note'}: ${p5Notes}` : (isEs ? 'Sin notas' : 'No notes')}
                  </span>
                </td>
                <td className={`p-2 border border-slate-300 text-right font-mono font-bold uppercase ${getPillarBiasTextColor(pillars.p5)}`}>
                  {formatPillarBiasShort(pillars.p5)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 4. SECTION: MACRO & RISK NOTES */}
        <div className="mb-6 print-avoid-break">
          <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1 mb-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-950 font-sans">
              3. {isEs ? 'Notas Macro y Riesgo' : 'Macro & Risk Notes'}
            </h2>
            <span className="text-[9px] font-mono text-slate-500 uppercase">
              {isEs ? 'Bancos Centrales y Geopolítica' : 'Central Banks & Geopolitics'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="border border-slate-300 p-3 bg-slate-50/50">
              <div className="font-bold text-slate-900 uppercase font-mono text-[10px] pb-1 border-b border-slate-200 mb-2 flex items-center gap-1.5">
                <span>🏛️</span> {isEs ? 'Bancos Centrales y Tasas' : 'Central Banks & Rates'}
              </div>
              <p className="text-slate-700 text-[11px] font-sans leading-relaxed whitespace-pre-wrap break-words">
                {noteCB || (isEs ? 'Sin notas de bancos centrales.' : 'No central bank notes logged.')}
              </p>
            </div>

            <div className="border border-slate-300 p-3 bg-slate-50/50">
              <div className="font-bold text-slate-900 uppercase font-mono text-[10px] pb-1 border-b border-slate-200 mb-2 flex items-center gap-1.5">
                <span>🌐</span> {isEs ? 'Geopolítica y Riesgos de Cola' : 'Geopolitics & Tail Risks'}
              </div>
              <p className="text-slate-700 text-[11px] font-sans leading-relaxed whitespace-pre-wrap break-words">
                {noteGeo || (isEs ? 'Sin riesgos geopolíticos registrados.' : 'No geopolitical risks logged.')}
              </p>
            </div>
          </div>

          <div className="mt-3 border border-slate-300 bg-slate-50 p-3 text-[10px] font-mono flex flex-wrap justify-between gap-2">
            <span><strong>{isEs ? 'MODELO:' : 'MODEL:'}</strong> {getExecutionModelLabel(executionModel)}</span>
            <span><strong>{isEs ? 'CUENTA:' : 'ACCOUNT:'}</strong> {getAccountModeLabel(accountMode)}</span>
            <span><strong>{isEs ? 'SESIÓN:' : 'SESSION:'}</strong> {isEs ? sessionStatus.labelEs : sessionStatus.labelEn} ({sessionStatus.nyTime})</span>
            <span>
              <strong>{executionModel === 'news_le' ? 'L.E. CHECKLIST:' : 'CHECKLIST:'}</strong> {checkedCount}/{totalChecks}
              {isExecutionReady ? (isEs ? ' (LISTO)' : ' (READY)') : ''}
            </span>
          </div>
        </div>

        {/* REPORT FOOTER */}
        <div className="border-t border-slate-300 pt-3 flex justify-between items-center text-[9px] text-slate-400 font-mono">
          <span>KAIROS MACRO TRADING HUB</span>
          <span>{isEs ? 'RESUMEN DE TRADE IDEA' : 'TRADE IDEA SUMMARY'}</span>
          <span>{getLocalDateStamp()}</span>
        </div>

      </div>

    </div>
  );
}
