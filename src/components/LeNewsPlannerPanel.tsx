import { useState, useEffect, useMemo } from 'react';
import { ArrowRight, RotateCcw, Zap, AlertTriangle, CheckCircle2, MinusCircle } from 'lucide-react';
import { ConsensusEvent, Language } from '../types';
import {
  analyzeLeEvent,
  normalizeLeCurrency,
  parseRangeBounds,
  recommendLeCounterparties,
  LeCounterpartySuggestion,
} from '../utils/cmeConsensus';
import { classifyCefDataTier, CefDataTier } from '../utils/cefEventEngine';

export interface LeQuantDeskHandoff {
  base: string;
  quote: string;
  direction: 'buy' | 'sell';
  eventCcy: string;
  eventTitle: string;
  bias: 'very_bullish' | 'bullish' | 'bearish' | 'very_bearish';
  tier: CefDataTier;
  note: string;
}

interface LeNewsPlannerPanelProps {
  language: Language;
  selectedEvent: ConsensusEvent | null;
  onSendToQuantDesk: (payload: LeQuantDeskHandoff) => void;
}

const G8_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF'] as const;

function getLeTierBadge(tier: CefDataTier, isEs: boolean): { label: string; className: string; title: string } {
  if (tier === 'cb_king') {
    return {
      label: isEs ? 'BC' : 'CB',
      className: 'bg-purple-950/50 text-purple-300 border-purple-500/50',
      title: isEs
        ? 'Banco Central (Rey) — motor principal de volatilidad y L.E.'
        : 'Central Bank (King) — primary L.E. volatility driver',
    };
  }
  if (tier === 'hard') {
    return {
      label: isEs ? 'DURO' : 'HARD',
      className: 'bg-sky-950/50 text-sky-300 border-sky-500/50',
      title: isEs
        ? 'Dato Duro (Tier-1) — motor principal para rupturas L.E.'
        : 'Hard Data (Tier-1) — primary mover for L.E. breaks',
    };
  }
  return {
    label: isEs ? 'BLANDO' : 'SOFT',
    className: 'bg-slate-800/70 text-slate-300 border-slate-600/60',
    title: isEs
      ? 'Dato Blando (Secundario) — requiere ruptura L.E. extrema para mover precio'
      : 'Soft Data (Secondary) — needs an extreme L.E. break to drive follow-through',
  };
}

export function LeNewsPlannerPanel({
  language,
  selectedEvent,
  onSendToQuantDesk,
}: LeNewsPlannerPanelProps) {
  const isEs = language === 'es';

  const [eventCcy, setEventCcy] = useState<string>('USD');
  const [eventTitle, setEventTitle] = useState<string>('');
  const [lowInput, setLowInput] = useState<string>('');
  const [consensusInput, setConsensusInput] = useState<string>('');
  const [highInput, setHighInput] = useState<string>('');
  const [actualInput, setActualInput] = useState<string>('');

  useEffect(() => {
    if (!selectedEvent) return;
    const ccy = normalizeLeCurrency(selectedEvent.country || 'USD');
    const bounds = parseRangeBounds(selectedEvent.range || '');
    setEventCcy(G8_CURRENCIES.includes(ccy as (typeof G8_CURRENCIES)[number]) ? ccy : 'USD');
    setEventTitle(selectedEvent.indicator || '');
    setLowInput(bounds.lowRaw || '');
    setConsensusInput(selectedEvent.consensus && selectedEvent.consensus !== '-' ? selectedEvent.consensus : '');
    setHighInput(bounds.highRaw || '');
    setActualInput(selectedEvent.actual || '');
  }, [selectedEvent]);

  const analysis = useMemo(
    () =>
      analyzeLeEvent({
        indicator: eventTitle,
        low: lowInput,
        high: highInput,
        consensus: consensusInput,
        actual: actualInput,
      }),
    [eventTitle, lowInput, highInput, consensusInput, actualInput]
  );

  const eventTier = useMemo<CefDataTier>(() => classifyCefDataTier(eventTitle), [eventTitle]);
  const tierBadge = getLeTierBadge(eventTier, isEs);

  const bullishPairs = useMemo(
    () => recommendLeCounterparties(eventCcy, 'bullish'),
    [eventCcy]
  );
  const bearishPairs = useMemo(
    () => recommendLeCounterparties(eventCcy, 'bearish'),
    [eventCcy]
  );

  const handleResetCustom = () => {
    setEventTitle('');
    setLowInput('');
    setConsensusInput('');
    setHighInput('');
    setActualInput('');
  };

  const triggerHandoff = (sug: LeCounterpartySuggestion, side: 'bullish' | 'bearish') => {
    const isExtreme =
      analysis.verdict === 'extreme_bullish_le' || analysis.verdict === 'extreme_bearish_le';
    const bias: LeQuantDeskHandoff['bias'] =
      side === 'bullish'
        ? isExtreme
          ? 'very_bullish'
          : 'bullish'
        : isExtreme
        ? 'very_bearish'
        : 'bearish';
    const title = eventTitle.trim() || (isEs ? 'Evento L.E.' : 'L.E. Event');
    const rangeTxt = lowInput && highInput ? `L.E. [${lowInput}..${highInput}]` : 'L.E.';
    const actTxt = actualInput.trim() ? ` · Act: ${actualInput.trim()}` : '';
    const fcstTxt = consensusInput.trim() ? ` | Fcst: ${consensusInput.trim()}` : '';
    const multTxt =
      analysis.rangeMultiple !== null && analysis.rangeMultiple > 0
        ? ` (${analysis.rangeMultiple}× R)`
        : '';

    onSendToQuantDesk({
      base: sug.base,
      quote: sug.quote,
      direction: sug.tradeDirection,
      eventCcy,
      eventTitle: title,
      bias,
      tier: eventTier,
      note: `[Curr] ${title} — ${rangeTxt}${actTxt}${fcstTxt}${multTxt}`,
    });
  };

  const isBullishVerdict =
    analysis.verdict === 'bullish_le' || analysis.verdict === 'extreme_bullish_le';
  const isBearishVerdict =
    analysis.verdict === 'bearish_le' || analysis.verdict === 'extreme_bearish_le';
  const isInsideRange = analysis.verdict === 'inside_range';

  const verdictBanner = (() => {
    const multLabel =
      analysis.rangeMultiple !== null && analysis.rangeMultiple > 0
        ? ` · +${analysis.rangeMultiple}× R`
        : analysis.touchedEdgeOnly && (analysis.verdict === 'bullish_le' || analysis.verdict === 'bearish_le')
        ? isEs
          ? ' · BORDE L.E. (CLASE 25)'
          : ' · AT L.E. BOUND (CLASS 25)'
        : '';
    if (analysis.verdict === 'extreme_bullish_le') {
      return {
        tone: 'border-emerald-500/70 bg-emerald-950/35 text-emerald-300',
        icon: <Zap size={14} className="shrink-0 text-emerald-400" />,
        label: isEs
          ? `RUPTURA L.E. ALCISTA EXTREMA (${eventCcy} COMPRA${multLabel})`
          : `EXTREME BULLISH L.E. BREAK (BUY ${eventCcy}${multLabel})`,
      };
    }
    if (analysis.verdict === 'bullish_le') {
      return {
        tone: 'border-emerald-500/50 bg-emerald-950/20 text-emerald-300',
        icon: <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />,
        label: isEs
          ? `RUPTURA L.E. ALCISTA (${eventCcy} COMPRA${multLabel})`
          : `BULLISH L.E. BREAK (BUY ${eventCcy}${multLabel})`,
      };
    }
    if (analysis.verdict === 'extreme_bearish_le') {
      return {
        tone: 'border-rose-500/70 bg-rose-950/35 text-rose-300',
        icon: <Zap size={14} className="shrink-0 text-rose-400" />,
        label: isEs
          ? `RUPTURA L.E. BAJISTA EXTREMA (${eventCcy} VENTA${multLabel})`
          : `EXTREME BEARISH L.E. BREAK (SELL ${eventCcy}${multLabel})`,
      };
    }
    if (analysis.verdict === 'bearish_le') {
      return {
        tone: 'border-rose-500/50 bg-rose-950/20 text-rose-300',
        icon: <CheckCircle2 size={14} className="shrink-0 text-rose-400" />,
        label: isEs
          ? `RUPTURA L.E. BAJISTA (${eventCcy} VENTA${multLabel})`
          : `BEARISH L.E. BREAK (SELL ${eventCcy}${multLabel})`,
      };
    }
    if (isInsideRange) {
      return {
        tone: 'border-amber-500/60 bg-amber-950/25 text-amber-300',
        icon: <MinusCircle size={14} className="shrink-0 text-amber-400" />,
        label: analysis.touchedEdgeOnly
          ? isEs
            ? 'TOCÓ EL BORDE L.E. EN DATO BLANDO — CLASE 26 EXIGE RUPTURA ESTRICTA FUERA DEL RANGO (OMITIR)'
            : 'TOUCHED L.E. EDGE ON SOFT DATA — CLASS 26 REQUIRES STRICT BREAK OUTSIDE RANGE (SKIP)'
          : isEs
          ? 'DENTRO DEL RANGO L.E. — SIN TRADE DE NOTICIAS (OMITIR)'
          : 'INSIDE L.E. RANGE — NO NEWS TRADE (SKIP)',
      };
    }
    return {
      tone: 'border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--ink-muted)]',
      icon: <AlertTriangle size={14} className="shrink-0 text-[var(--ink-muted)]" />,
      label: isEs
        ? 'ESPERANDO DATO REAL — INGRESA EL PRINT EN VIVO PARA CALCULAR RUPTURA L.E.'
        : 'AWAITING PRINT — TYPE LIVE ACTUAL TO CALCULATE L.E. BREAK',
    };
  })();

  // Position of actual marker on visual range bar (map -25..125 -> 2%..98%)
  const markerLeftPct =
    analysis.positionPct !== null
      ? Math.max(2, Math.min(98, 18 + (analysis.positionPct / 100) * 64))
      : null;

  return (
    <div className="rounded-[2px] border border-[var(--line-strong)] bg-[var(--surface)] p-4 sm:p-5 space-y-4 font-mono">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-[2px] bg-[#3B82F6]/15 border border-[#3B82F6]/40 text-[#3B82F6]">
            {isEs ? 'PLANIFICADOR L.E. (CLASES 25–27)' : 'L.E. NEWS PLANNER (CLASSES 25–27)'}
          </span>
          {eventTitle.trim().length > 0 && (
            <span
              title={tierBadge.title}
              className={`px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded-[2px] border ${tierBadge.className}`}
            >
              {tierBadge.label}
            </span>
          )}
          {selectedEvent?.time && (
            <span className="text-[11px] text-[var(--ink-muted)]">
              {selectedEvent.dayLabel ? `${selectedEvent.dayLabel.split(',')[0]} · ` : ''}
              {selectedEvent.time}
            </span>
          )}
          {analysis.isInverse && (
            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded-[2px] border border-purple-500/50 bg-purple-950/40 text-purple-300">
              {isEs ? 'POLARIDAD INVERSA (MENOR = ALCISTA)' : 'INVERSE POLARITY (LOWER = BULLISH)'}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleResetCustom}
          className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider rounded-[2px] border border-[var(--line)] bg-[var(--bg)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:border-[var(--line-strong)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <RotateCcw size={11} />
          <span>{isEs ? 'Limpiar / Manual' : 'Clear / Custom'}</span>
        </button>
      </div>

      {/* Event Selector + 4 Numeric Inputs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-2">
          <label className="block text-[9px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
            {isEs ? 'Divisa' : 'Currency'}
          </label>
          <select
            value={eventCcy}
            onChange={(e) => setEventCcy(e.target.value)}
            className="w-full h-9 px-2.5 rounded-[2px] bg-[var(--bg)] border border-[var(--line)] text-xs font-bold text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          >
            {G8_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-4">
          <label className="block text-[9px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
            {isEs ? 'Evento (haz clic en cualquier fila abajo)' : 'Event (click any row below)'}
          </label>
          <input
            type="text"
            value={eventTitle}
            onChange={(e) => setEventTitle(e.target.value)}
            placeholder={isEs ? 'ej. US Core CPI (MoM)' : 'e.g. US Core CPI (MoM)'}
            className="w-full h-9 px-2.5 rounded-[2px] bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="block text-[9px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              {isEs ? 'Mínimo (Low)' : 'Low (Min)'}
            </label>
            <input
              type="text"
              value={lowInput}
              onChange={(e) => setLowInput(e.target.value)}
              placeholder="0.1%"
              className="w-full h-9 px-2.5 rounded-[2px] bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              {isEs ? 'Consenso' : 'Consensus'}
            </label>
            <input
              type="text"
              value={consensusInput}
              onChange={(e) => setConsensusInput(e.target.value)}
              placeholder="0.2%"
              className="w-full h-9 px-2.5 rounded-[2px] bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              {isEs ? 'Máximo (High)' : 'High (Max)'}
            </label>
            <input
              type="text"
              value={highInput}
              onChange={(e) => setHighInput(e.target.value)}
              placeholder="0.3%"
              className="w-full h-9 px-2.5 rounded-[2px] bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase tracking-wider text-[#3B82F6] font-bold mb-1">
              {isEs ? 'Dato Real (Vivo)' : 'Live Actual'}
            </label>
            <input
              type="text"
              value={actualInput}
              onChange={(e) => setActualInput(e.target.value)}
              placeholder={isEs ? 'Escribir...' : 'Type print...'}
              className="w-full h-9 px-2.5 rounded-[2px] bg-[#3B82F6]/10 border border-[#3B82F6]/50 text-xs font-bold text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>
        </div>
      </div>

      {/* Trigger Cards + Visual Range Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="p-3 rounded-[2px] border border-emerald-500/40 bg-emerald-950/15">
          <div className="text-[9px] uppercase tracking-wider text-emerald-400 font-bold">
            {isEs ? `Disparador L.E. Alcista (Comprar ${eventCcy})` : `Bullish L.E. Trigger (Buy ${eventCcy})`}
          </div>
          <div className="text-base font-black text-emerald-300 mt-1">{analysis.bullishTrigger}</div>
        </div>

        <div className="p-3 rounded-[2px] border border-[var(--line)] bg-[var(--bg)]">
          <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-[var(--ink-muted)]">
            <span>{isEs ? 'Ancho de Rango (R)' : 'Range Width (R)'}</span>
            <span className="font-bold text-[var(--ink)]">
              {analysis.rangeWidth !== null ? analysis.rangeWidth : '—'}
            </span>
          </div>
          {/* Visual L.E. Range Bar */}
          <div className="relative mt-3 h-2.5 rounded-full bg-[var(--surface-2)] border border-[var(--line)]">
            <div
              className="absolute top-0 bottom-0 bg-[#3B82F6]/25 border-x border-[#3B82F6]/60"
              style={{ left: '18%', right: '18%' }}
            />
            {markerLeftPct !== null && (
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-[var(--bg)] shadow ${
                  isBullishVerdict
                    ? 'bg-emerald-400'
                    : isBearishVerdict
                    ? 'bg-rose-400'
                    : 'bg-amber-400'
                }`}
                style={{ left: `${markerLeftPct}%` }}
                title={`Actual: ${actualInput}`}
              />
            )}
          </div>
          <div className="flex justify-between text-[9px] text-[var(--ink-faint)] mt-1">
            <span>{lowInput || 'Low'}</span>
            <span>{consensusInput || 'Fcst'}</span>
            <span>{highInput || 'High'}</span>
          </div>
        </div>

        <div className="p-3 rounded-[2px] border border-rose-500/40 bg-rose-950/15">
          <div className="text-[9px] uppercase tracking-wider text-rose-400 font-bold">
            {isEs ? `Disparador L.E. Bajista (Vender ${eventCcy})` : `Bearish L.E. Trigger (Sell ${eventCcy})`}
          </div>
          <div className="text-base font-black text-rose-300 mt-1">{analysis.bearishTrigger}</div>
        </div>
      </div>

      {/* Live Verdict Banner */}
      <div className={`px-3.5 py-2.5 rounded-[2px] border flex items-center gap-2 text-xs font-bold tracking-wide ${verdictBanner.tone}`}>
        {verdictBanner.icon}
        <span>{verdictBanner.label}</span>
      </div>

      {/* Best Counterparty Pairs (Auto-Matched from Valuation + CB) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Bullish L.E. Side */}
        <div
          className={`p-3 rounded-[2px] border transition-opacity ${
            isBearishVerdict
              ? 'opacity-45 border-[var(--line)] bg-[var(--bg)]'
              : isBullishVerdict
              ? 'border-emerald-500/60 bg-emerald-950/15'
              : 'border-[var(--line)] bg-[var(--bg)]'
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-2">
            {isEs ? `Si sale L.E. Alcista (Comprar ${eventCcy})` : `If Bullish L.E. (Buy ${eventCcy})`}
          </div>
          <div className="space-y-2">
            {bullishPairs.map((sug) => (
              <div
                key={`bull_${sug.pair}`}
                className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-[2px] bg-[var(--surface)] border border-[var(--line)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-black uppercase rounded-[2px] ${
                        sug.tradeDirection === 'buy'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {sug.tradeDirection === 'buy' ? (isEs ? 'COMPRA' : 'BUY') : isEs ? 'VENTA' : 'SELL'}
                    </span>
                    <span className="text-xs font-bold text-[var(--ink)]">{sug.pair}</span>
                  </div>
                  <div className="text-[10px] text-[var(--ink-muted)] font-sans mt-0.5">
                    {isEs ? sug.reasonEs : sug.reasonEn}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerHandoff(sug, 'bullish')}
                  className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider rounded-[2px] bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 border border-[#3B82F6]/40 text-[#3B82F6] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <span>Quant Desk (L.E.)</span>
                  <ArrowRight size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Bearish L.E. Side */}
        <div
          className={`p-3 rounded-[2px] border transition-opacity ${
            isBullishVerdict
              ? 'opacity-45 border-[var(--line)] bg-[var(--bg)]'
              : isBearishVerdict
              ? 'border-rose-500/60 bg-rose-950/15'
              : 'border-[var(--line)] bg-[var(--bg)]'
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400 mb-2">
            {isEs ? `Si sale L.E. Bajista (Vender ${eventCcy})` : `If Bearish L.E. (Sell ${eventCcy})`}
          </div>
          <div className="space-y-2">
            {bearishPairs.map((sug) => (
              <div
                key={`bear_${sug.pair}`}
                className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-[2px] bg-[var(--surface)] border border-[var(--line)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-black uppercase rounded-[2px] ${
                        sug.tradeDirection === 'buy'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {sug.tradeDirection === 'buy' ? (isEs ? 'COMPRA' : 'BUY') : isEs ? 'VENTA' : 'SELL'}
                    </span>
                    <span className="text-xs font-bold text-[var(--ink)]">{sug.pair}</span>
                  </div>
                  <div className="text-[10px] text-[var(--ink-muted)] font-sans mt-0.5">
                    {isEs ? sug.reasonEs : sug.reasonEn}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerHandoff(sug, 'bearish')}
                  className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider rounded-[2px] bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 border border-[#3B82F6]/40 text-[#3B82F6] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <span>Quant Desk (L.E.)</span>
                  <ArrowRight size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Classes 25-27 Execution Rules Footer Strip */}
      <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-[var(--ink-muted)] font-sans">
        <span>
          <strong className="text-[var(--ink)] font-mono">{isEs ? 'IMPULSO:' : 'IMPULSE:'}</strong>{' '}
          {isEs ? '10–40 pips (60+ pips = tarde, esperar retroceso)' : '10–40 pips (60+ pips = too late, wait for pullback)'}
        </span>
        <span>
          <strong className="text-[var(--ink)] font-mono">SL / R:R:</strong>{' '}
          {isEs ? '10–60p estructura 1H/30m · R:R 1:1–1:2 máx · Salida intradía' : '10–60p 1H/30m structure · 1:1–1:2 R:R max · Intraday exit'}
        </span>
        <span>
          <strong className="text-[var(--ink)] font-mono">{isEs ? 'CUENTA:' : 'ACCOUNT:'}</strong>{' '}
          {isEs ? '4.ª Cuenta de Noticias (Zona de Control)' : '4th News Account (Control Zone)'}
        </span>
      </div>
    </div>
  );
}
