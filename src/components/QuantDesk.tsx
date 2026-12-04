import React, { useState, useEffect, useRef } from 'react';
import { FileText, Download, Upload, RotateCcw, Sparkles, BookOpen } from 'lucide-react';
import { Language } from '../types';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';
import { G10_CENTRAL_BANK_CONFIGS } from '../utils/centralBankUtils';
import { readStoredValuationTotals } from '../utils/valuationScoring';
import { CB_LIVE_RATES_CACHE_KEY } from '../hooks/useCentralBankRates';
import { INTERMARKET_CACHE_KEY } from '../hooks/useIntermarketData';
import { JOURNAL_DRAFT_SESSION_KEY } from './TradeJournal';

interface QuantDeskProps {
  onReturnToHub: () => void;
  onLogToJournal?: () => void;
  language?: Language;
}

interface EventRow {
  id: string;
  type: string;
  bias: 'very_bullish' | 'bullish' | 'bearish' | 'very_bearish' | 'none';
  note: string;
}

interface PillarsState {
  p2: 'buy' | 'sell' | 'neutral';
  p3: 'buy' | 'sell' | 'neutral';
  p4: 'buy' | 'sell' | 'neutral';
  p5: 'buy' | 'sell' | 'neutral';
}

const G10_CURRENCIES = ['EUR', 'USD', 'GBP', 'AUD', 'NZD', 'CAD', 'CHF', 'JPY'];

export function QuantDesk({ onReturnToHub, onLogToJournal, language = 'en' }: QuantDeskProps) {
  const isEs = language === 'es';
  const [autoFillNotice, setAutoFillNotice] = useState<string | null>(null);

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
  const [preTradeChecks, setPreTradeChecks] = useState<{
    noPendingNews: boolean;
    cleanZone: boolean;
    validPattern: boolean;
    noOverexposure: boolean;
    controlZone: boolean;
  }>({
    noPendingNews: false,
    cleanZone: false,
    validPattern: false,
    noOverexposure: false,
    controlZone: false
  });
  const [hasHydrated, setHasHydrated] = useState<boolean>(false);
  const hasPersistedDataRef = useRef<boolean>(false);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('kairos_sentiment_definer_data');
      if (saved) {
        hasPersistedDataRef.current = true;
        const data = JSON.parse(saved);
        if (data.baseCurrency) setBaseCurrency(data.baseCurrency);
        if (data.quoteCurrency) setQuoteCurrency(data.quoteCurrency);
        if (data.noteCB !== undefined) setNoteCB(data.noteCB);
        if (data.noteGeo !== undefined) setNoteGeo(data.noteGeo);
        if (data.p4Vix !== undefined) setP4Vix(data.p4Vix);
        if (data.p4Oil !== undefined) setP4Oil(data.p4Oil);
        if (data.p4Gold !== undefined) setP4Gold(data.p4Gold);
        if (data.p4Notes !== undefined) setP4Notes(data.p4Notes);
        if (data.p5Notes !== undefined) setP5Notes(data.p5Notes);
        if (data.executionModel) setExecutionModel(data.executionModel);
        if (data.accountMode) setAccountMode(data.accountMode);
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
          setBaseEvents(data.baseEvents.map((e: any, idx: number) => ({
            id: `b_${idx}_${Date.now()}`,
            type: e.type || 'none',
            bias: e.bias || 'none',
            note: e.note || ''
          })));
        }
        if (Array.isArray(data.quoteEvents) && data.quoteEvents.length > 0) {
          setQuoteEvents(data.quoteEvents.map((e: any, idx: number) => ({
            id: `q_${idx}_${Date.now()}`,
            type: e.type || 'none',
            bias: e.bias || 'none',
            note: e.note || ''
          })));
        }
      }
    } catch (e) {
      console.error('Failed to parse saved Quant Desk state', e);
    } finally {
      setHasHydrated(true);
    }
  }, []);

  // Save to localStorage whenever state changes (only after initial hydration and non-default edits)
  useEffect(() => {
    if (!hasHydrated) return;
    const isDefaultState =
      baseCurrency === 'EUR' &&
      quoteCurrency === 'AUD' &&
      !noteCB &&
      !noteGeo &&
      !p4Vix &&
      !p4Oil &&
      !p4Gold &&
      !p4Notes &&
      !p5Notes &&
      executionModel === 'standard_principal' &&
      accountMode === 'challenge' &&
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
      noteCB,
      noteGeo,
      p4Vix,
      p4Oil,
      p4Gold,
      p4Notes,
      p5Notes,
      executionModel,
      accountMode,
      preTradeChecks,
      state: pillars,
      baseEvents: baseEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note })),
      quoteEvents: quoteEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note }))
    };
    try {
      localStorage.setItem('kairos_sentiment_definer_data', JSON.stringify(data));
    } catch {
      // ignore
    }
  }, [hasHydrated, baseCurrency, quoteCurrency, noteCB, noteGeo, p4Vix, p4Oil, p4Gold, p4Notes, p5Notes, executionModel, accountMode, preTradeChecks, pillars, baseEvents, quoteEvents]);

  // Mathematical Score Calculation (Aligned with Finanstrading Course Rules: 3-or-1, CB King, Contradiction Veto)
  let netWeight = 0;
  let activeEventsCount = 0;
  let hasGeopolitics = false;
  let hasMajorCatalyst = false;

  const isMajorType = (t: string) => ['CB Press', 'Central Bank', 'Geopolitics', 'Fiscal / Bond Yields', 'Inflation', 'Employment'].includes(t);

  baseEvents.forEach(evt => {
    if (evt.type === 'Geopolitics' && evt.bias !== 'none') hasGeopolitics = true;
    if ((evt.bias === 'very_bullish' || evt.bias === 'very_bearish') && isMajorType(evt.type)) hasMajorCatalyst = true;
    if (evt.bias === 'very_bullish') { netWeight += 2; activeEventsCount++; }
    else if (evt.bias === 'bullish') { netWeight += 1; activeEventsCount++; }
    else if (evt.bias === 'bearish') { netWeight -= 1; activeEventsCount++; }
    else if (evt.bias === 'very_bearish') { netWeight -= 2; activeEventsCount++; }
  });

  quoteEvents.forEach(evt => {
    if (evt.type === 'Geopolitics' && evt.bias !== 'none') hasGeopolitics = true;
    if ((evt.bias === 'very_bullish' || evt.bias === 'very_bearish') && isMajorType(evt.type)) hasMajorCatalyst = true;
    if (evt.bias === 'very_bullish') { netWeight -= 2; activeEventsCount++; }
    else if (evt.bias === 'bullish') { netWeight -= 1; activeEventsCount++; }
    else if (evt.bias === 'bearish') { netWeight += 1; activeEventsCount++; }
    else if (evt.bias === 'very_bearish') { netWeight += 2; activeEventsCount++; }
  });

  const step1Direction = netWeight > 0 ? 'buy' : netWeight < 0 ? 'sell' : 'none';
  const oppositeDirection = step1Direction === 'buy' ? 'sell' : step1Direction === 'sell' ? 'buy' : 'none';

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
    netWeight !== 0 &&
    (opposeCount >= matchCount || (cbOpposes && !hasMajorCatalyst));

  // 3-or-1 Fundamental Threshold (Classes 39, 42, 45)
  const meets3Or1 = Math.abs(netWeight) >= 2 || hasMajorCatalyst || matchCount >= 3;
  const isApproved = activeEventsCount > 0 && netWeight !== 0 && matchCount >= 2 && !isContradiction && meets3Or1;
  const isAPlus = isApproved && opposeCount === 0 && matchCount >= 3 && pillars.p5 === step1Direction;
  const isNoTrade = activeEventsCount > 0 && netWeight !== 0 && !isApproved;

  // Pair-Specific Course Guardrails (Classes 21, 31, 34, 37, 44, 49)
  const pairAlerts: string[] = [];
  const sellingCcy = step1Direction === 'buy' ? quoteCurrency : step1Direction === 'sell' ? baseCurrency : '';
  const buyingCcy = step1Direction === 'buy' ? baseCurrency : step1Direction === 'sell' ? quoteCurrency : '';
  if (baseCurrency === 'CHF' || quoteCurrency === 'CHF') {
    pairAlerts.push(
      isEs
        ? '⚠️ Regla CHF (Clase 37): Trazar zonas SOLO en 4H (NUNCA 1H). BNS muy intervencionista.'
        : '⚠️ CHF Rule (Class 37): Draw zones in 4H ONLY (NEVER 1H). SNB is highly interventionist.'
    );
  }
  if (sellingCcy === 'CHF') {
    pairAlerts.push(
      isEs
        ? '⚠️ Corto en CHF: Riesgo de Short Squeeze en pánico + superávit comercial estructural.'
        : '⚠️ Shorting CHF: Carries Risk-Off Short Squeeze & structural current-account surplus risk.'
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
  if (riskOpposes && sellingCcy === 'AUD') {
    pairAlerts.push(
      isEs
        ? '⚠️ Veto Risk-On AUD (Clase 52): P4 (VIX/Materias Primas) en contra — evitar cortos swing en AUD si S&P 500 y materias primas suben con fuerza.'
        : '⚠️ AUD Risk-On Veto (Class 52): P4 (VIX/Commodities) opposes — avoid swing-shorting AUD while equities & broad commodities surge.'
    );
  }
  if (new Date().getDay() === 5) {
    pairAlerts.push(
      isEs
        ? '⚠️ Regla de Viernes (Clases 46, 53): Evitar decisiones mayores los viernes (cierre semanal / reequilibrio de carteras a fin de mes).'
        : '⚠️ Friday Caution (Classes 46, 53): Avoid major new trade decisions on Fridays (weekly close / month-end portfolio rebalancing).'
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

  const checkedCount = Object.values(preTradeChecks).filter(Boolean).length;
  const isExecutionReady = isApproved && checkedCount === 5 && (accountMode !== 'funded' || isAPlus);

  // Add / remove event rows
  const addBaseEvent = () => {
    setBaseEvents(prev => [...prev, { id: `b_${Date.now()}_${Math.random()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const removeBaseEvent = (id: string) => {
    setBaseEvents(prev => prev.length > 1 ? prev.filter(e => e.id !== id) : [{ id: `b_${Date.now()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const updateBaseEvent = (id: string, updates: Partial<EventRow>) => {
    setBaseEvents(prev => prev.map(e => e.id === id ? { ...e, ...updates } : e));
  };

  const addQuoteEvent = () => {
    setQuoteEvents(prev => [...prev, { id: `q_${Date.now()}_${Math.random()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const removeQuoteEvent = (id: string) => {
    setQuoteEvents(prev => prev.length > 1 ? prev.filter(e => e.id !== id) : [{ id: `q_${Date.now()}`, type: 'none', bias: 'none', note: '' }]);
  };

  const updateQuoteEvent = (id: string, updates: Partial<EventRow>) => {
    setQuoteEvents(prev => prev.map(e => e.id === id ? { ...e, ...updates } : e));
  };

  const togglePillar = (pKey: keyof PillarsState, val: 'buy' | 'sell' | 'neutral') => {
    setPillars(prev => ({ ...prev, [pKey]: val }));
  };

  const handleAutoFillFromHub = () => {
    const filled: string[] = [];

    // 1. Valuation Tool (Pillar 3) — computed dynamically from saved indicators
    const totals = readStoredValuationTotals();
    if (Object.keys(totals).length > 0) {
      const baseScore = totals[baseCurrency] ?? 0;
      const quoteScore = totals[quoteCurrency] ?? 0;
      const diff = baseScore - quoteScore;
      const p3Next: 'buy' | 'sell' | 'neutral' =
        diff >= 2 ? 'buy' : diff <= -2 ? 'sell' : 'neutral';
      setPillars((prev) => ({ ...prev, p3: p3Next }));
      filled.push(
        `P3 Val (${baseCurrency} ${baseScore.toFixed(1)} vs ${quoteCurrency} ${quoteScore.toFixed(1)})`
      );
    }

    // 2. Central Bank Rates & Overrides (Pillar 5)
    try {
      const ovRaw = localStorage.getItem('kairos_cb_implied_overrides_v1');
      const overrides = ovRaw ? JSON.parse(ovRaw) : {};
      const liveRaw = sessionStorage.getItem(CB_LIVE_RATES_CACHE_KEY);
      const liveRates = liveRaw ? JSON.parse(liveRaw) : {};
      const baseCfg = G10_CENTRAL_BANK_CONFIGS.find((c) => c.currency === baseCurrency);
      const quoteCfg = G10_CENTRAL_BANK_CONFIGS.find((c) => c.currency === quoteCurrency);
      if (baseCfg && quoteCfg) {
        const baseSpot =
          typeof liveRates?.[baseCfg.code] === 'number'
            ? liveRates[baseCfg.code]
            : baseCfg.fallbackRate;
        const quoteSpot =
          typeof liveRates?.[quoteCfg.code] === 'number'
            ? liveRates[quoteCfg.code]
            : quoteCfg.fallbackRate;
        const baseEff =
          typeof overrides?.[baseCfg.code] === 'number' ? overrides[baseCfg.code] : baseSpot;
        const quoteEff =
          typeof overrides?.[quoteCfg.code] === 'number' ? overrides[quoteCfg.code] : quoteSpot;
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

    // 3. Intermarket Cache (Pillar 4 VIX & WTI)
    try {
      const imRaw = sessionStorage.getItem(INTERMARKET_CACHE_KEY);
      if (imRaw) {
        const im = JSON.parse(imRaw);
        const vix = im?.series?.VIXCLS?.value;
        const oil = im?.series?.DCOILWTICO?.value;
        if (typeof vix === 'number') setP4Vix(vix.toFixed(2));
        if (typeof oil === 'number') setP4Oil(oil.toFixed(2));
        if (typeof vix === 'number' || typeof oil === 'number') filled.push('P4 VIX/WTI');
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
        ? 'No se encontraron datos guardados en Valoración/CB todavía.'
        : 'No saved Valuation/CB data found yet.';
    setAutoFillNotice(msg);
    setTimeout(() => setAutoFillNotice(null), 4000);
  };

  const handleLogToJournal = () => {
    const dir: 'BUY' | 'SELL' =
      step1Direction === 'sell'
        ? 'SELL'
        : step1Direction === 'buy'
        ? 'BUY'
        : pillars.p5 === 'sell'
        ? 'SELL'
        : 'BUY';
    const mappedModel =
      executionModel === 'standard_principal'
        ? 'standard'
        : executionModel === 'standard_secondary'
        ? 'secondary'
        : 'news';
    const grade = isAPlus ? 'A+' : isApproved ? 'A' : 'B';
    const draft = {
      pair: `${baseCurrency}${quoteCurrency}`,
      direction: dir,
      model: mappedModel,
      grade,
      accountMode: accountMode === 'funded' ? 'step2' : 'step1',
      notes: [noteCB, p5Notes, p4Notes, noteGeo].filter(Boolean).join(' | ').slice(0, 220),
    };
    try {
      sessionStorage.setItem(JOURNAL_DRAFT_SESSION_KEY, JSON.stringify(draft));
    } catch {
      // ignore
    }
    onLogToJournal?.();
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
    if (window.confirm(isEs ? '¿Reiniciar todos los datos de la Mesa Cuantitativa?' : 'Reset all Quant Desk sentiment data?')) {
      hasPersistedDataRef.current = false;
      localStorage.removeItem('kairos_sentiment_definer_data');
      setBaseCurrency('EUR');
      setQuoteCurrency('AUD');
      setBaseEvents([{ id: `b_${Date.now()}`, type: 'none', bias: 'none', note: '' }]);
      setQuoteEvents([{ id: `q_${Date.now()}`, type: 'none', bias: 'none', note: '' }]);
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
      setPreTradeChecks({
        noPendingNews: false,
        cleanZone: false,
        validPattern: false,
        noOverexposure: false,
        controlZone: false
      });
    }
  };

  // Export Backup
  const handleExportBackup = () => {
    const data = {
      baseCurrency,
      quoteCurrency,
      noteCB,
      noteGeo,
      p4Vix,
      p4Oil,
      p4Gold,
      p4Notes,
      p5Notes,
      executionModel,
      accountMode,
      preTradeChecks,
      state: pillars,
      baseEvents: baseEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note })),
      quoteEvents: quoteEvents.map(e => ({ type: e.type, bias: e.bias, note: e.note }))
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kairos_sentiment_${baseCurrency}_${quoteCurrency}_${new Date().toISOString().slice(0, 10)}.json`;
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
        if (data.noteCB !== undefined) setNoteCB(data.noteCB);
        if (data.noteGeo !== undefined) setNoteGeo(data.noteGeo);
        if (data.p4Vix !== undefined) setP4Vix(data.p4Vix);
        if (data.p4Oil !== undefined) setP4Oil(data.p4Oil);
        if (data.p4Gold !== undefined) setP4Gold(data.p4Gold);
        if (data.p4Notes !== undefined) setP4Notes(data.p4Notes);
        if (data.p5Notes !== undefined) setP5Notes(data.p5Notes);
        if (data.executionModel) setExecutionModel(data.executionModel);
        if (data.accountMode) setAccountMode(data.accountMode);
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
          setBaseEvents(data.baseEvents.map((item: any, idx: number) => ({
            id: `b_${idx}_${Date.now()}`,
            type: item.type || 'none',
            bias: item.bias || 'none',
            note: item.note || ''
          })));
        }
        if (Array.isArray(data.quoteEvents) && data.quoteEvents.length > 0) {
          setQuoteEvents(data.quoteEvents.map((item: any, idx: number) => ({
            id: `q_${idx}_${Date.now()}`,
            type: item.type || 'none',
            bias: item.bias || 'none',
            note: item.note || ''
          })));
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
    const tradeTitle = `Trade Idea - ${baseCurrency}/${quoteCurrency} - ${direction}`;
    const previousTitle = document.title;

    document.title = tradeTitle;

    const restoreTitle = () => {
      document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };

    window.addEventListener('afterprint', restoreTitle);

    try {
      window.print();
    } finally {
      setTimeout(restoreTitle, 2500);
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
          eyebrow="QUANT DESK"
          tags={[
            isEs ? 'MODELO 5 PILARES' : '5-PILLAR MODEL',
            isEs ? 'SENTIMIENTO G10' : 'G10 SENTIMENT',
          ]}
          title={isEs ? 'Definidor Cuantitativo de Sentimiento' : 'Currency Sentiment Definer'}
          subtitle={
            isEs
              ? 'Mesa cuantitativa de verificación de sentimiento. Evalúa catalizadores de noticias, filtro minorista contrario (SSI), ponderaciones macroeconómicas, sentimiento de riesgo y trayectoria de bancos centrales.'
              : 'Quantitative sentiment verification desk. Evaluates Tier-1 news catalysts, retail crowd positioning (SSI), macro multi-factor weights, risk appetite, and central bank trajectory into directional verdicts.'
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
              ? 'Evalúa cualquier cruce G10 combinando noticias, posicionamiento contrario (SSI), valoración macro, sentimiento de riesgo y bancos centrales para dar un veredicto de APROBADO o NO OPERAR.'
              : 'Scores any G10 pair across 5 institutional pillars (News, SSI Crowd, Valuation, Risk/VIX, and Central Banks) and enforces contradiction & A+ filters.'
          }
          steps={
            isEs
              ? [
                  'Elige el par Base/Cotizada o haz clic en "Auto-Fill desde Valoración y BC".',
                  'Registra los eventos recientes (P1) y ajusta los pilares restantes (P2–P5).',
                  'Verifica el Checklist Pre-Trade y pulsa "Registrar en Diario →" antes de ejecutar.',
                ]
              : [
                  'Select your Base/Quote pair and click "Auto-Fill from Valuation & CB".',
                  'Add recent Tier-1 event catalysts (P1) and confirm SSI & Risk alignment (P2–P4).',
                  'Complete the 5-point Pre-Trade Gate and click "Log Setup to Journal →".',
                ]
          }
          keyRule={
            isEs
              ? 'Regla 3-o-1: exige ≥3 razones claras o 1 catalizador mayor; datos contradictorios o BC en contra = NO OPERAR.'
              : '3-or-1 Rule: require ≥3 clear reasons or 1 major unpriced catalyst; conflicting pillars or opposing CB = NO TRADE.'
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
                    // {isEs ? 'PAR ACTIVO SELECCIONADO' : 'ACTIVE CURRENCY PAIR'}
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
                      onChange={(e) => {
                        const next = e.target.value;
                        if (next === quoteCurrency) {
                          handleSwapCurrencies();
                        } else {
                          setBaseCurrency(next);
                        }
                      }} 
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
                      onChange={(e) => {
                        const next = e.target.value;
                        if (next === baseCurrency) {
                          handleSwapCurrencies();
                        } else {
                          setQuoteCurrency(next);
                        }
                      }} 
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
                      {netWeight > 0 ? `+${netWeight}` : netWeight}
                    </span>
                    <span className="text-[10px] text-[var(--ink-muted)] font-sans">
                      {isEs ? 'balance pts' : 'pts balance'}
                    </span>
                  </div>
                </div>

                <div className="bg-[var(--bg)] border border-[var(--line)] rounded-sm p-3 min-w-[180px]">
                  <span className="text-[9px] text-[var(--ink-muted)] uppercase tracking-widest block font-bold">
                    {isEs ? 'RÉGIMEN DE MERCADO' : 'REGIME CLASSIFICATION'}
                  </span>
                  <div className="mt-1">
                    {hasGeopolitics ? (
                      <span className="text-[10px] font-mono bg-rose-950/30 border border-rose-900/70 text-rose-400 px-2 py-0.5 rounded-sm inline-block font-bold">
                        ⚠️ {isEs ? 'Alto Riesgo Geopolítico' : 'High Geopolitical Hazard'}
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-muted)] px-2 py-0.5 rounded-sm inline-block">
                        {isEs ? 'Perfil de Volatilidad Normal' : 'Normal Volatility Profile'}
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
                  // {isEs ? 'VEREDICTO TÁCTICO DEL SISTEMA' : 'SYSTEM TACTICAL VERDICT'}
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
                            ? `Alineación insuficiente (${matchCount}/4 coincidieron).`
                            : `Insufficient factor agreement (${matchCount}/4 agreed).`)}
                    </span>
                  </>
                )}

                {!isApproved && !isNoTrade && (
                  <>
                    <span className="text-base font-black mt-1 text-[var(--ink-muted)] tracking-wider">
                      {isEs ? 'SIN SESGO' : 'NO BIAS'}
                    </span>
                    <span className="text-[10px] text-[var(--ink-muted)] mt-1 font-sans">
                      {isEs ? 'Añade un evento económico debajo para evaluar sesgo.' : 'Add an economic event below to evaluate direction.'}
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
            <div className="lg:col-span-7 space-y-6">
              
              <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl space-y-5">
                
                <div className="flex justify-between items-center border-b border-[var(--line)] pb-3 font-mono">
                  <div>
                    <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase block">
                      // {isEs ? 'PUNTO 1: CATALIZADORES FUNDAMENTALES' : 'POINT 1: FUNDAMENTAL CATALYSTS'}
                    </span>
                    <h3 className="text-sm font-bold text-[var(--ink)] uppercase tracking-wider mt-0.5">
                      {isEs ? 'Calendario Económico y Noticias Clave' : 'Economic Calendar & News Feed'}
                    </h3>
                  </div>
                  <span className="text-[10px] text-[var(--ink-muted)] bg-[var(--bg)] border border-[var(--line)] px-2 py-1 rounded-sm">
                    {isEs ? 'Regla: Eventos Tier-1' : 'Rule Base: Tier-1 Events'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  
                  {/* BASE CURRENCY EVENTS PANEL */}
                  <div className="bg-[var(--bg)] p-4 rounded-sm border border-[var(--line)] space-y-3 font-mono">
                    <div className="flex justify-between items-center border-b border-[var(--line)] pb-2">
                      <span className="text-xs font-bold text-[var(--accent)] uppercase">
                        {isEs ? `Eventos ${baseCurrency} (Base)` : `${baseCurrency} Events (Base)`}
                      </span>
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
                        <div key={evt.id} className="bg-[var(--surface)] border border-[var(--line)] rounded-sm p-3 space-y-2 relative">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <select 
                              value={evt.type} 
                              onChange={(e) => updateBaseEvent(evt.id, { type: e.target.value })}
                              className="w-full sm:flex-grow bg-[var(--bg)] border border-[var(--line)] text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 cursor-pointer min-w-0 font-mono min-h-[38px] sm:min-h-[34px]"
                            >
                              <option value="none">-- {isEs ? 'SELECCIONAR EVENTO' : 'SELECT EVENT'} --</option>
                              <optgroup label={isEs ? "Bancos Centrales" : "Central Banks"} className="bg-[var(--bg)]">
                                <option value="CB Press">{isEs ? 'Decisión / Conferencia B.C.' : 'C.B. Decisions / Press Conf'}</option>
                                <option value="Central Bank">{isEs ? 'Minutas de Banco Central' : 'Central Bank Minutes'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Actividad Económica" : "Economic Activity & Growth"} className="bg-[var(--bg)]">
                                <option value="GDP">{isEs ? 'PIB (Crecimiento)' : 'GDP (Growth Rate)'}</option>
                                <option value="PMIs">{isEs ? 'PMIs (Mfg/Servicios)' : 'PMIs (Mfg/Services)'}</option>
                                <option value="Retail Sales">{isEs ? 'Ventas Minoristas' : 'Retail Sales'}</option>
                                <option value="Consumer Sentiment">{isEs ? 'Confianza Consumidor' : 'Consumer Sentiment'}</option>
                                <option value="Industrial Production">{isEs ? 'Producción Industrial' : 'Industrial Prod.'}</option>
                                <option value="Building Permits">{isEs ? 'Permisos de Construcción' : 'Building Permits'}</option>
                                <option value="Trade Balance">{isEs ? 'Balanza Comercial' : 'Trade Balance'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Inflación y Precios" : "Inflation & Prices"} className="bg-[var(--bg)]">
                                <option value="Inflation">{isEs ? 'Inflación (IPC/PCE)' : 'Inflation (CPI/PCE)'}</option>
                                <option value="PPI">{isEs ? 'IPP (Inflación Mayorista)' : 'PPI (Producer Inflation)'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Empleo y Salarios" : "Labor Market & Earnings"} className="bg-[var(--bg)]">
                                <option value="Employment">{isEs ? 'NFP / Desempleo' : 'Employment (NFP/UR)'}</option>
                                <option value="JOLTS">{isEs ? 'JOLTS (Ofertas de Empleo)' : 'JOLTS Job Openings'}</option>
                                <option value="Jobless Claims">{isEs ? 'Peticiones Desempleo (4-sem)' : 'Jobless Claims (4-wk)'}</option>
                                <option value="Average Earnings">{isEs ? 'Salarios / Ingresos' : 'Average Earnings / Wages'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Geopolítica y Deuda" : "Risk, Geopolitics & Debt"} className="bg-[var(--bg)]">
                                <option value="Geopolitics">{isEs ? 'Geopolítica / Guerra / Aranceles' : 'Geopolitics / War Risk'}</option>
                                <option value="Fiscal / Bond Yields">{isEs ? 'Deuda Soberana / Bonos / Fiscal' : 'Sovereign Debt / Bond Yields / Fiscal'}</option>
                              </optgroup>
                            </select>

                            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                              <select 
                                value={evt.bias} 
                                onChange={(e) => updateBaseEvent(evt.id, { bias: e.target.value as any })}
                                className="flex-1 sm:w-36 bg-[var(--bg)] border border-[var(--line)] text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-bold cursor-pointer font-mono min-h-[38px] sm:min-h-[34px]"
                              >
                                <option value="none">-- {isEs ? 'SESGO' : 'BIAS'} --</option>
                                <option value="very_bullish" className="text-emerald-400">🟢 {isEs ? 'MUY ALCISTA (+2)' : 'VERY BULLISH (+2)'}</option>
                                <option value="bullish" className="text-yellow-400">🟡 {isEs ? 'ALCISTA (+1)' : 'BULLISH (+1)'}</option>
                                <option value="bearish" className="text-orange-400">🟠 {isEs ? 'BAJISTA (-1)' : 'BEARISH (-1)'}</option>
                                <option value="very_bearish" className="text-rose-400">🔴 {isEs ? 'MUY BAJISTA (-2)' : 'VERY BEARISH (-2)'}</option>
                              </select>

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
                            placeholder={isEs ? "Objetivo de consenso, métricas real vs pronóstico..." : "Consensus targets, actual vs prior metrics..."}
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
                  <div className="bg-[var(--bg)] p-4 rounded-sm border border-[var(--line)] space-y-3 font-mono">
                    <div className="flex justify-between items-center border-b border-[var(--line)] pb-2">
                      <span className="text-xs font-bold text-[var(--accent)] uppercase">
                        {isEs ? `Eventos ${quoteCurrency} (Cotizada)` : `${quoteCurrency} Events (Quote)`}
                      </span>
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
                        <div key={evt.id} className="bg-[var(--surface)] border border-[var(--line)] rounded-sm p-3 space-y-2 relative">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <select 
                              value={evt.type} 
                              onChange={(e) => updateQuoteEvent(evt.id, { type: e.target.value })}
                              className="w-full sm:flex-grow bg-[var(--bg)] border border-[var(--line)] text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 cursor-pointer min-w-0 font-mono min-h-[38px] sm:min-h-[34px]"
                            >
                              <option value="none">-- {isEs ? 'SELECCIONAR EVENTO' : 'SELECT EVENT'} --</option>
                              <optgroup label={isEs ? "Bancos Centrales" : "Central Banks"} className="bg-[var(--bg)]">
                                <option value="CB Press">{isEs ? 'Decisión / Conferencia B.C.' : 'C.B. Decisions / Press Conf'}</option>
                                <option value="Central Bank">{isEs ? 'Minutas de Banco Central' : 'Central Bank Minutes'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Actividad Económica" : "Economic Activity & Growth"} className="bg-[var(--bg)]">
                                <option value="GDP">{isEs ? 'PIB (Crecimiento)' : 'GDP (Growth Rate)'}</option>
                                <option value="PMIs">{isEs ? 'PMIs (Mfg/Servicios)' : 'PMIs (Mfg/Services)'}</option>
                                <option value="Retail Sales">{isEs ? 'Ventas Minoristas' : 'Retail Sales'}</option>
                                <option value="Consumer Sentiment">{isEs ? 'Confianza Consumidor' : 'Consumer Sentiment'}</option>
                                <option value="Industrial Production">{isEs ? 'Producción Industrial' : 'Industrial Prod.'}</option>
                                <option value="Building Permits">{isEs ? 'Permisos de Construcción' : 'Building Permits'}</option>
                                <option value="Trade Balance">{isEs ? 'Balanza Comercial' : 'Trade Balance'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Inflación y Precios" : "Inflation & Prices"} className="bg-[var(--bg)]">
                                <option value="Inflation">{isEs ? 'Inflación (IPC/PCE)' : 'Inflation (CPI/PCE)'}</option>
                                <option value="PPI">{isEs ? 'IPP (Inflación Mayorista)' : 'PPI (Producer Inflation)'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Empleo y Salarios" : "Labor Market & Earnings"} className="bg-[var(--bg)]">
                                <option value="Employment">{isEs ? 'NFP / Desempleo' : 'Employment (NFP/UR)'}</option>
                                <option value="JOLTS">{isEs ? 'JOLTS (Ofertas de Empleo)' : 'JOLTS Job Openings'}</option>
                                <option value="Jobless Claims">{isEs ? 'Peticiones Desempleo (4-sem)' : 'Jobless Claims (4-wk)'}</option>
                                <option value="Average Earnings">{isEs ? 'Salarios / Ingresos' : 'Average Earnings / Wages'}</option>
                              </optgroup>
                              <optgroup label={isEs ? "Geopolítica y Deuda" : "Risk, Geopolitics & Debt"} className="bg-[var(--bg)]">
                                <option value="Geopolitics">{isEs ? 'Geopolítica / Guerra / Aranceles' : 'Geopolitics / War Risk'}</option>
                                <option value="Fiscal / Bond Yields">{isEs ? 'Deuda Soberana / Bonos / Fiscal' : 'Sovereign Debt / Bond Yields / Fiscal'}</option>
                              </optgroup>
                            </select>

                            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                              <select 
                                value={evt.bias} 
                                onChange={(e) => updateQuoteEvent(evt.id, { bias: e.target.value as any })}
                                className="flex-1 sm:w-36 bg-[var(--bg)] border border-[var(--line)] text-[10px] sm:text-xs p-2 sm:p-1.5 rounded-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-bold cursor-pointer font-mono min-h-[38px] sm:min-h-[34px]"
                              >
                                <option value="none">-- {isEs ? 'SESGO' : 'BIAS'} --</option>
                                <option value="very_bullish" className="text-emerald-400">🟢 {isEs ? 'MUY ALCISTA (+2)' : 'VERY BULLISH (+2)'}</option>
                                <option value="bullish" className="text-yellow-400">🟡 {isEs ? 'ALCISTA (+1)' : 'BULLISH (+1)'}</option>
                                <option value="bearish" className="text-orange-400">🟠 {isEs ? 'BAJISTA (-1)' : 'BEARISH (-1)'}</option>
                                <option value="very_bearish" className="text-rose-400">🔴 {isEs ? 'MUY BAJISTA (-2)' : 'VERY BEARISH (-2)'}</option>
                              </select>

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
                            placeholder={isEs ? "Objetivo de consenso, métricas real vs pronóstico..." : "Consensus targets, actual vs prior metrics..."}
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
                    ? '* Nota: Datos alcistas en la divisa Base suman (+), mientras que en la Cotizada restan (-). La selección de Geopolítica activa el régimen de riesgo de cola.'
                    : '* Note: Base currency positive events add positive bias (+), while Quote currency positive events subtract from the pair ratio (-). Geopolitics flags high-volatility tail-risk regimes.'}
                </p>
              </div>

              {/* MACRO INTELLIGENCE DOSSIER (WEEKLY NOTES) */}
              <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl space-y-4 font-mono">
                <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                  <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase">
                    // {isEs ? 'DOSSIER MACRO Y REGISTRO DE RIESGOS' : 'MACRO RISK & DOSSIER LOGS'}
                  </span>
                  <span className="text-[10px] text-[var(--ink-muted)]">
                    {isEs ? 'AUTO-GUARDADO ACTIVO' : 'AUTO-SAVED TO PERSISTENCE'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--ink-muted)] uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                      <span className="text-[var(--accent)]">🏛️</span> {isEs ? 'Política Monetaria y Bancos Centrales' : 'Central Bank Policy Trajectory'}
                    </label>
                    <textarea 
                      value={noteCB} 
                      onChange={(e) => setNoteCB(e.target.value)} 
                      rows={4}
                      className="w-full bg-[var(--bg)] border border-[var(--line)] rounded-sm p-3 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-mono leading-relaxed transition resize-none" 
                      placeholder={isEs ? "Registra expectativas de tasas de interés, forward guidance, conferencias de prensa y votos de gobernadores..." : "Track interest rate expectations, forward guidance, press conferences, and dissent counts..."}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--ink-muted)] uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                      <span className="text-rose-400">🛡️</span> {isEs ? 'Riesgo Geopolítico y Sucesos Extremos' : 'Geopolitical Risk & Tail Events'}
                    </label>
                    <textarea 
                      value={noteGeo} 
                      onChange={(e) => setNoteGeo(e.target.value)} 
                      rows={4}
                      className="w-full bg-[var(--bg)] border border-[var(--line)] rounded-sm p-3 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-mono leading-relaxed transition resize-none" 
                      placeholder={isEs ? "Registra conflictos comerciales, aranceles, flujos a bonos refugio, escaladas y perturbaciones de suministro..." : "Track trade conflicts, tariffs, safe-haven bond flows, defense escalations, and supply chain shifts..."}
                    />
                  </div>
                </div>
              </div>

            </div>

            {/* RIGHT 5 COLS: POINTS 2-5 SUPPORTING MARKET FACTORS */}
            <div className="lg:col-span-5 space-y-6">
              
              <div className="bg-[var(--surface)] rounded-sm border border-[var(--line)] p-5 sm:p-6 shadow-2xl space-y-4 font-mono">
                
                <div className="flex justify-between items-center border-b border-[var(--line)] pb-3">
                  <div>
                    <span className="text-[var(--accent)] font-bold text-[10px] tracking-widest uppercase block">
                      // {isEs ? 'PUNTOS 2–5: PILARES DE APOYO' : 'POINTS 2–5: SUPPORTING PILLARS'}
                    </span>
                    <h4 className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider mt-0.5">
                      {isEs ? 'Matriz de Consenso Multifactorial' : 'Multi-Factor Consensus Matrix'}
                    </h4>
                  </div>
                  <span className="text-[9px] bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/40 px-2 py-0.5 rounded-sm font-bold uppercase">
                    {isEs ? 'REQUIERE ≥ 2 COINCIDENCIAS' : 'NEED ≥ 2 TO AGREE'}
                  </span>
                </div>

                {/* PILLAR 2: RETAIL SENTIMENT (SSI) */}
                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-3">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 2' : 'PILLAR 2'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Sentimiento Minorista (SSI)' : 'Retail Sentiment (SSI)'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs ? 'Filtro contrario de posicionamiento minorista.' : 'Contrarian retail crowd positioning filter.'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p2', 'buy')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p2 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p2', 'sell')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p2 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p2', 'neutral')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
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
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 3' : 'PILLAR 3'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Ponderación de Divisas' : 'Currency Weighting'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs ? 'Puntuación macro: inflación, empleo y PIB.' : 'Macro score based on inflation, jobs & GDP.'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p3', 'buy')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p3 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p3', 'sell')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p3 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p3', 'neutral')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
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
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 4' : 'PILLAR 4'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Sentimiento de Riesgo (Intermercados)' : 'Risk Sentiment (Cross-Asset)'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs ? 'Régimen general: bolsas, oro y materias primas.' : 'Market regime across equities, gold & commodities.'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p4', 'buy')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p4 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p4', 'sell')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p4 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p4', 'neutral')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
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
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--line)]">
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
                    <div className="sm:col-span-3">
                      <label className="block text-[8px] font-bold text-[var(--ink-muted)] uppercase mb-1">
                        {isEs ? 'Impulsores de Apetito por Riesgo' : 'Risk Appetite Drivers'}
                      </label>
                      <input 
                        type="text" 
                        value={p4Notes} 
                        onChange={(e) => setP4Notes(e.target.value)} 
                        placeholder={isEs ? "ej. Rally en bolsas = Risk-ON que favorece divisas de alto beta..." : "e.g. Equity rally = Risk-ON environment favoring high-beta..."}
                        className="w-full bg-[var(--surface)] border border-[var(--line)] rounded-sm p-2 sm:p-1.5 text-xs focus:outline-none focus:border-[var(--accent)]/50 text-[var(--ink)] font-mono min-h-[36px] sm:min-h-[32px]"
                      />
                    </div>
                  </div>
                </div>

                {/* PILLAR 5: CENTRAL BANKS & INTEREST RATES */}
                <div className="bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-3">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                      <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">// {isEs ? 'PILAR 5' : 'PILLAR 5'}</span>
                      <h5 className="text-xs font-bold text-[var(--ink)] uppercase">{isEs ? 'Tasas de Interés y Bancos Centrales' : 'Interest Rates & Policy'}</h5>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                        {isEs ? 'Divergencia Hawkish vs Dovish y diferenciales.' : 'Hawkish vs Dovish divergence & yield spreads.'}
                      </p>
                    </div>
                    <div className="flex gap-1.5 w-full sm:w-auto shrink-0 justify-end">
                      <button 
                        onClick={() => togglePillar('p5', 'buy')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p5 === 'buy' 
                            ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--accent)]'
                        }`}
                      >
                        {isEs ? 'COMPRA' : 'BUY'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p5', 'sell')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[76px] border text-[11px] sm:text-[10px] px-3 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
                          pillars.p5 === 'sell' 
                            ? 'bg-rose-950/40 text-rose-300 border-rose-500' 
                            : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:text-rose-400'
                        }`}
                      >
                        {isEs ? 'VENTA' : 'SELL'}
                      </button>
                      <button 
                        onClick={() => togglePillar('p5', 'neutral')} 
                        className={`flex-1 sm:flex-initial text-center sm:min-w-[56px] border text-[11px] sm:text-[10px] px-2.5 py-2 sm:py-1.5 rounded-sm font-bold transition cursor-pointer min-h-[38px] sm:min-h-[34px] flex items-center justify-center ${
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
                  // {isEs ? 'PROTOCOLO DE EJECUCIÓN Y GESTIÓN DE RIESGO' : 'EXECUTION PROTOCOL & PRE-TRADE RISK GATE'}
                </span>
                <h3 className="text-sm font-bold text-[var(--ink)] uppercase tracking-wider mt-0.5">
                  {isEs ? 'Modelo de Entrada, Riesgo de Cuenta y Checklist Final' : 'Entry Model, Account Risk Mode & Mandatory Gate'}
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
                  ? (isEs ? '✓ LISTO PARA EJECUTAR (5/5)' : '✓ EXECUTION READY (5/5)')
                  : (isEs ? `CHECKLIST (${checkedCount}/5)` : `CHECKLIST (${checkedCount}/5)`)}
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
                        onClick={() => setExecutionModel(m.id)}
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
                  <div className="grid grid-cols-2 gap-2">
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

              {/* Right 7 cols: 5 Mandatory Pre-Trade Checkboxes */}
              <div className="lg:col-span-7 bg-[var(--bg)] border border-[var(--line)] p-4 rounded-sm space-y-2.5">
                <span className="text-[9px] text-[var(--ink-muted)] font-bold uppercase tracking-wider block">
                  {isEs ? '3. Verificación Obligatoria Pre-Entrada (Clases 32, 34, 38, 46, 50)' : '3. Mandatory Pre-Entry Checklist (Classes 32, 34, 38, 46, 50)'}
                </span>
                <div className="space-y-2 font-sans text-xs">
                  {[
                    {
                      key: 'noPendingNews' as const,
                      label: isEs
                        ? `Sin noticia de alto impacto pendiente en ${baseCurrency} o ${quoteCurrency} (aparcar divisa antes de tipos/NFP/CPI).`
                        : `No pending high-impact release on ${baseCurrency} or ${quoteCurrency} (park currency before rates/NFP/CPI).`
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
                  ].map(item => (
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
                <span>📑</span> {isEs ? 'BRIEFING ESTRATÉGICO INSTITUCIONAL' : 'INSTITUTIONAL STRATEGY BRIEFING'}
              </div>
              <p className="text-[var(--ink-muted)] text-xs font-sans">
                {isEs 
                  ? 'Consolida los vectores de sentimiento, catalizadores de noticias y notas de dossier en un reporte ejecutivo profesional listo para imprimir en PDF.' 
                  : 'Compile active currency sentiment vectors, event catalysts, and dossier notes into an audit-ready print/PDF briefing report.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onLogToJournal && (
                <button
                  type="button"
                  onClick={handleLogToJournal}
                  className="bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] text-[var(--ink)] border border-[var(--line-strong)] px-4 py-2.5 rounded-sm text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer"
                >
                  <BookOpen size={14} className="text-[var(--accent)]" />
                  <span>{isEs ? 'Registrar en Diario →' : 'Log Setup to Journal →'}</span>
                </button>
              )}
              <button 
                onClick={handlePrint}
                className="bg-[var(--accent)] hover:bg-[var(--ink)] text-[var(--bg)] px-6 py-2.5 rounded-sm text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>🖨️</span> {isEs ? 'GENERAR REPORTE.PDF →' : 'GENERATE REPORT.PDF →'}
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
                {isEs ? 'IDEA DE TRADING // AUDITORÍA INSTITUCIONAL' : 'TRADE IDEA // INSTITUTIONAL AUDIT'}
              </span>
              <span className="text-[9px] font-bold text-slate-500 font-mono tracking-wider">
                DOC ID: KGR-QD-{baseCurrency}{quoteCurrency}-{new Date().toISOString().slice(0, 10).replace(/-/g, '')}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-950 uppercase font-sans">
              TRADE IDEA — {baseCurrency}/{quoteCurrency} // {getTradeDirectionLabel()}
            </h1>
            <p className="text-[10px] text-slate-600 font-medium font-mono uppercase tracking-wider mt-0.5">
              Kairos Global Research // {isEs ? 'Definidor de Sentimiento de Divisas · Modelo de 5 Pilares' : 'Currency Sentiment Definer · 5-Pillars Quantitative Macro Model'}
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
            <div className="text-[9px] text-slate-400 font-mono">EXECUTION TIME: {new Date().toISOString().slice(11, 19)} UTC</div>
          </div>
        </div>

        {/* 1. EXECUTIVE STRATEGY VERDICT HERO CARD */}
        <div className="mb-5 border border-slate-300 bg-slate-50/80 p-4 rounded-sm">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-200">
            <div>
              <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 font-mono block">
                {isEs ? '// VEREDICTO SISTÉMICO TÁCTICO' : '// SYSTEM TACTICAL VERDICT'}
              </span>
              <div className="flex items-center gap-2.5 mt-1">
                {isApproved ? (
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-sm font-black uppercase tracking-wider ${
                    step1Direction === 'buy' ? 'bg-emerald-700 text-white' : 'bg-rose-700 text-white'
                  }`}>
                    <span>{step1Direction === 'buy' ? '▲' : '▼'}</span>
                    {isEs
                      ? `APROBADO: OPERACIÓN ${step1Direction === 'buy' ? 'COMPRA (LONG)' : 'VENTA (SHORT)'}`
                      : `APPROVED: ${step1Direction.toUpperCase()} POSITION`}
                  </span>
                ) : isNoTrade ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-sm font-black uppercase tracking-wider bg-slate-800 text-white">
                    <span>■</span> {isEs ? 'SIN OPERACIÓN (NO TRADE)' : 'NO TRADE (CRITERIA NOT MET)'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-sm font-black uppercase tracking-wider bg-slate-600 text-white">
                    <span>●</span> {isEs ? 'SIN SESGO DIRECCIONAL' : 'NEUTRAL / NO BIAS'}
                  </span>
                )}
                <span className="text-xs font-mono text-slate-600">
                  {isApproved
                    ? (isEs ? 'Confluencia direccional confirmada' : 'Directional confluence confirmed')
                    : (isEs ? 'Esperando convergencia de factores' : 'Awaiting factor convergence')}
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
                  {netWeight > 0 ? `+${netWeight}` : netWeight} PTS
                </span>
              </div>
              <div className="border-l border-slate-300 pl-4">
                <span className="text-[9px] font-bold uppercase font-mono text-slate-500 block">
                  {isEs ? 'Sesgo Calendario' : 'Calendar Bias'}
                </span>
                <span className="text-sm font-black font-mono text-slate-900 uppercase">
                  {step1Direction}
                </span>
              </div>
            </div>
          </div>

          {/* Metric Cards Ribbon */}
          <div className="grid grid-cols-4 gap-2 pt-3 text-[10px] font-mono">
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'Par Base / Cotizada' : 'Base / Quote Pair'}</span>
              <span className="font-bold text-slate-900 text-xs">{baseCurrency} / {quoteCurrency}</span>
            </div>
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'Pilar 1 (Calendario)' : 'Pillar 1 (Calendar)'}</span>
              <span className="font-bold text-slate-900">{formatBiasLabel(step1Direction)} ({netWeight > 0 ? `+${netWeight}` : netWeight})</span>
            </div>
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'Sentimiento SSI (P2)' : 'Retail SSI (P2)'}</span>
              <span className="font-bold text-slate-900 uppercase">{pillars.p2}</span>
            </div>
            <div className="bg-white border border-slate-200 p-2">
              <span className="text-slate-400 block text-[8px] uppercase">{isEs ? 'Ponderación (P3)' : 'Weighting (P3)'}</span>
              <span className="font-bold text-slate-900 uppercase">{pillars.p3}</span>
            </div>
          </div>
        </div>

        {/* 2. SECTION: FUNDAMENTAL CALENDAR CORE CATALYST MATRIX */}
        <div className="mb-5">
          <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1 mb-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-950 font-sans">
              1. {isEs ? 'Matriz de Catalizadores Fundamentales de Calendario' : 'Fundamental Calendar Catalyst Matrix'}
            </h2>
            <span className="text-[9px] font-mono text-slate-500 uppercase">
              {activeEventsCount} {isEs ? 'Eventos Analizados' : 'Events Analyzed'}
            </span>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 text-[10px] uppercase font-bold text-left font-mono">
                <th className="p-2 border border-slate-300 w-[16%]">{isEs ? 'Divisa' : 'Asset Focus'}</th>
                <th className="p-2 border border-slate-300 w-[34%]">{isEs ? 'Evento Económico' : 'Economic Event'}</th>
                <th className="p-2 border border-slate-300 w-[20%]">{isEs ? 'Sesgo Direccional' : 'Directional Bias'}</th>
                <th className="p-2 border border-slate-300 w-[30%]">{isEs ? 'Notas del Analista / Rango' : 'Analyst Execution Notes'}</th>
              </tr>
            </thead>
            <tbody>
              {baseEvents.filter(e => e.type !== 'none' || e.bias !== 'none').map((e, idx) => (
                <tr key={`b_pr_${idx}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                  <td className="p-2 border border-slate-300 font-bold font-mono">
                    <span className="bg-slate-200 text-slate-900 px-1.5 py-0.5 text-[10px] mr-1">{baseCurrency}</span> (Base)
                  </td>
                  <td className="p-2 border border-slate-300 font-semibold text-slate-900">{e.type !== 'none' ? e.type : (isEs ? 'Evento general' : 'General Event')}</td>
                  <td className="p-2 border border-slate-300 font-mono text-[11px] font-bold">
                    <span className={e.bias.includes('bullish') ? 'text-emerald-700' : e.bias.includes('bearish') ? 'text-rose-700' : 'text-slate-600'}>
                      {formatBiasLabel(e.bias)}
                    </span>
                  </td>
                  <td className="p-2 border border-slate-300 text-slate-700 font-mono text-[10px]">{e.note || '—'}</td>
                </tr>
              ))}
              {quoteEvents.filter(e => e.type !== 'none' || e.bias !== 'none').map((e, idx) => (
                <tr key={`q_pr_${idx}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                  <td className="p-2 border border-slate-300 font-bold font-mono">
                    <span className="bg-slate-200 text-slate-900 px-1.5 py-0.5 text-[10px] mr-1">{quoteCurrency}</span> ({isEs ? 'Cotizada' : 'Quote'})
                  </td>
                  <td className="p-2 border border-slate-300 font-semibold text-slate-900">{e.type !== 'none' ? e.type : (isEs ? 'Evento general' : 'General Event')}</td>
                  <td className="p-2 border border-slate-300 font-mono text-[11px] font-bold">
                    <span className={e.bias.includes('bullish') ? 'text-emerald-700' : e.bias.includes('bearish') ? 'text-rose-700' : 'text-slate-600'}>
                      {formatBiasLabel(e.bias)}
                    </span>
                  </td>
                  <td className="p-2 border border-slate-300 text-slate-700 font-mono text-[10px]">{e.note || '—'}</td>
                </tr>
              ))}
              {baseEvents.every(e => e.type === 'none' && e.bias === 'none') && quoteEvents.every(e => e.type === 'none' && e.bias === 'none') && (
                <tr>
                  <td colSpan={4} className="p-4 text-center text-slate-400 italic">
                    {isEs ? 'Sin eventos de catalizadores registrados para este par.' : 'No catalyst events registered for this asset pair.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 3. SECTION: 5-PILLARS QUANTITATIVE SCORECARD VECTORS */}
        <div className="mb-5">
          <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1 mb-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-950 font-sans">
              2. {isEs ? 'Alineación de Factores del Modelo (5 Pilares Estratégicos)' : 'Strategic Quantitative Factor Alignment (5 Pillars)'}
            </h2>
            <span className="text-[9px] font-mono text-slate-500 uppercase">
              {isEs ? 'Matriz de Confluencia Multivariada' : 'Multivariate Confluence Matrix'}
            </span>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 text-[10px] uppercase font-bold text-left font-mono">
                <th className="p-2 border border-slate-300 w-[65%]">{isEs ? 'Pilar Estratégico Cuantitativo' : 'Strategic Pillar Factor'}</th>
                <th className="p-2 border border-slate-300 text-right w-[35%]">{isEs ? 'Estado / Alineación' : 'Pillar Alignment'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 1: Calendario Fundamental' : 'Pillar 1: Fundamental Calendar'}</span>
                  <span className="text-[10px] text-slate-500 block">{isEs ? 'Catalizadores económicos semanales y diferenciales de datos' : 'Weekly economic catalysts and net scoring differential'}</span>
                </td>
                <td className="p-2 border border-slate-300 text-right font-mono font-bold uppercase text-slate-900">
                  {formatBiasLabel(step1Direction)} ({netWeight > 0 ? `+${netWeight}` : netWeight})
                </td>
              </tr>
              <tr className="bg-slate-50/40">
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 2: Sentimiento Minorista (Filtro Contrarian SSI)' : 'Pillar 2: Retail SSI Sentiment (Contrarian)'}</span>
                  <span className="text-[10px] text-slate-500 block">{isEs ? 'Posicionamiento especulativo y sesgo en contra de la multitud' : 'Speculative crowd positioning against extreme retail bias'}</span>
                </td>
                <td className="p-2 border border-slate-300 text-right font-mono font-bold uppercase text-slate-900">
                  {pillars.p2}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 3: Matriz de Ponderación de Divisas (Fuerza Macro)' : 'Pillar 3: Currency Weighting Scorecard (Macro Metrics)'}</span>
                  <span className="text-[10px] text-slate-500 block">{isEs ? 'Salud económica subyacente, empleo, inflación y manufactura' : 'Underlying macro strength, labor market, inflation and PMIs'}</span>
                </td>
                <td className="p-2 border border-slate-300 text-right font-mono font-bold uppercase text-slate-900">
                  {pillars.p3}
                </td>
              </tr>
              <tr className="bg-slate-50/40">
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 4: Sentimiento de Riesgo y Materias Primas' : 'Pillar 4: Risk Sentiment & Commodities'}</span>
                  <span className="text-[10px] text-slate-500 block">
                    {isEs ? 'Entorno Risk-On / Risk-Off' : 'Risk-On / Risk-Off Regimes'} · VIX: {p4Vix || '—'} · {isEs ? 'Petróleo WTI' : 'WTI Crude'}: {p4Oil || '—'} · {isEs ? 'Oro' : 'Gold'}: {p4Gold || '—'}
                  </span>
                </td>
                <td className="p-2 border border-slate-300 text-right font-mono font-bold uppercase text-slate-900">
                  {pillars.p4}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-slate-300">
                  <span className="font-bold text-slate-900 font-mono text-[11px]">{isEs ? 'Pilar 5: Bancos Centrales y Trayectoria de Tipos' : 'Pillar 5: Central Banks & Rate Trajectories'}</span>
                  <span className="text-[10px] text-slate-500 block">
                    {isEs ? 'Divergencia Hawkish / Dovish' : 'Hawkish / Dovish Divergence'} · {p5Notes ? `${isEs ? 'Nota' : 'Note'}: ${p5Notes}` : (isEs ? 'Sin divergencia crítica' : 'No critical divergence')}
                  </span>
                </td>
                <td className="p-2 border border-slate-300 text-right font-mono font-bold uppercase text-slate-900">
                  {pillars.p5}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 4. SECTION: CORE MACRO REGIME RISK INTELLIGENCE DOSSIER */}
        <div className="mb-6">
          <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1 mb-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-950 font-sans">
              3. {isEs ? 'Dossier de Inteligencia y Régimen Macro' : 'Core Macro Regime Risk Intelligence Dossier'}
            </h2>
            <span className="text-[9px] font-mono text-slate-500 uppercase">
              {isEs ? 'Evaluación Cualitativa de Riesgos de Cola' : 'Qualitative Tail-Risk Evaluation'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="border border-slate-300 p-3 bg-slate-50/50">
              <div className="font-bold text-slate-900 uppercase font-mono text-[10px] pb-1 border-b border-slate-200 mb-2 flex items-center gap-1.5">
                <span>🏛️</span> {isEs ? 'Trayectorias de Política Monetaria' : 'Monetary Policy Trajectories'}
              </div>
              <p className="text-slate-700 text-[11px] font-serif leading-relaxed whitespace-pre-wrap">
                {noteCB || (isEs ? 'Perfiles monetarios consolidados dentro de las bandas de guía institucionales.' : 'Monetary tracking profiles consolidated within official guidance bands.')}
              </p>
            </div>

            <div className="border border-slate-300 p-3 bg-slate-50/50">
              <div className="font-bold text-slate-900 uppercase font-mono text-[10px] pb-1 border-b border-slate-200 mb-2 flex items-center gap-1.5">
                <span>🌐</span> {isEs ? 'Riesgos Geopolíticos y Eventos de Cola' : 'Geopolitical Hazards & Tail Risks'}
              </div>
              <p className="text-slate-700 text-[11px] font-serif leading-relaxed whitespace-pre-wrap">
                {noteGeo || (isEs ? 'Sin parámetros de riesgo geopolítico material registrados para este ciclo.' : 'No material geopolitical tail risk logged for the current trading cycle.')}
              </p>
            </div>
          </div>

          <div className="mt-3 border border-slate-300 bg-slate-50 p-3 text-[10px] font-mono flex flex-wrap justify-between gap-2">
            <span><strong>{isEs ? 'MODELO:' : 'MODEL:'}</strong> {executionModel.toUpperCase()}</span>
            <span><strong>{isEs ? 'CUENTA:' : 'ACCOUNT:'}</strong> {accountMode === 'funded' ? 'FUNDED (0.5-1% / A+ / 2% WITHDRAWAL)' : 'CHALLENGE (2% / 4-ACCT ROTATION)'}</span>
            <span><strong>{isEs ? 'CHECKLIST:' : 'GATE:'}</strong> {checkedCount}/5</span>
          </div>
        </div>

        {/* INSTITUTIONAL AUDIT FOOTER */}
        <div className="border-t border-slate-300 pt-3 flex justify-between items-center text-[9px] text-slate-400 font-mono">
          <span>KAIROS QUANTITATIVE TRADING INTELLIGENCE SYSTEM™</span>
          <span>RESTRICTED DISTRIBUTION // INSTITUTIONAL AUDIT COPY</span>
          <span>PAGE 1 OF 1</span>
        </div>

      </div>

    </div>
  );
}
