import { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { ToolSubTab, Language } from '../types';
import { TRANSLATIONS } from '../locales/translations';
import { readDeskReadinessSnapshot } from '../utils/deskReadiness';

export const CENTRAL_BANK_URL = 'https://central-bank-tool.onrender.com/';

interface ToolEntry {
  id: ToolSubTab;
  step: string;
  stage: 'setup' | 'scan' | 'exec';
  tag: string;
  badge?: string;
  title: string;
  desc: string;
  cta: string;
  highlight?: boolean;
  external?: boolean;
}

export function getToolCatalog(language: Language): ToolEntry[] {
  const es = language === 'es';
  const t = TRANSLATIONS[language].tools;

  return [
    {
      id: 'calendar-filter',
      step: '01',
      stage: 'setup',
      tag: es ? 'Pilar 1 · Calendario' : 'Pillar 1 · Calendar',
      badge: es ? 'Base Semanal' : 'Weekly Base',
      title: t.hubCard1Title,
      desc: t.hubCard1Desc,
      cta: es ? 'Abrir Calendario' : 'Open Calendar',
    },
    {
      id: 'weekly-scheme',
      step: '02',
      stage: 'setup',
      tag: es ? 'Clase 55 · Régimen' : 'Class 55 · Regime',
      badge: es ? 'Escasez / Abundancia' : 'Scarcity / Abundance',
      title: es ? 'Esquema Semanal de Eventos' : 'Weekly Key-Events Scheme',
      desc: es
        ? 'Mapa automático de Lunes a Viernes con indicador de Semana de Escasez vs. Abundancia y pesos de sesgo previo.'
        : 'Automatic Monday–Friday Tier-1 roadmap with Scarcity vs. Abundance regime banner and prior-bias weights.',
      cta: es ? 'Ver Esquema' : 'Open Scheme',
    },
    {
      id: 'currency-strength',
      step: '03',
      stage: 'setup',
      tag: es ? 'Pilar 3 · Valoración' : 'Pillar 3 · Valuation',
      badge: es ? '28 Cruces G10' : '28 Cross Pairs',
      title: t.hubCard2Title,
      desc: t.hubCard2Desc,
      cta: es ? 'Abrir Valoración' : 'Open Valuation',
    },
    {
      id: 'central-banks',
      step: '04',
      stage: 'setup',
      tag: es ? 'Pilar 5 · El Rey' : 'Pillar 5 · The King',
      badge: '8 G10 Banks',
      title: t.hubCard5Title,
      desc: t.hubCard5Desc,
      cta: es ? 'Abrir Bancos Centrales' : 'Open Central Banks',
    },
    {
      id: 'intermarket',
      step: '05',
      stage: 'scan',
      tag: es ? 'Pilar 4 · Bonos & Riesgo' : 'Pillar 4 · Yields & Risk',
      badge: 'FRED Live',
      title: es ? 'P4 · Intermercado y Rendimientos' : 'P4 · Intermarket & Bond Yields',
      desc: es
        ? 'Bonos US 2Y/10Y, curva 2s10s, VIX en vivo, petróleo WTI e índice USD con lectura rápida de Risk-On/Off.'
        : 'Live US 2Y & 10Y Treasury yields, 2s10s spread, VIX, WTI oil, and Broad USD index with a quick Risk-On/Off read.',
      cta: es ? 'Ver Intermercado' : 'View Intermarket',
    },
    {
      id: 'pair-checklist',
      step: '06',
      stage: 'scan',
      tag: es ? 'Escáner Diario · 5 Pilares' : 'Daily Screener · 5 Pillars',
      badge: es ? '28 Pares · SSI' : '28 Pairs · SSI',
      title: es ? 'Checklist y Escáner de Pares' : 'Pair Checklist & Screener',
      desc: es
        ? 'Filtra y ordena los 28 pares G8 por tasas, valoración, riesgo intermercado, calendario (PARK · TIER-1) y SSI hasta hallar setups A+ o Estándar.'
        : 'Filter and rank all 28 G8 pairs by rates, valuation, intermarket risk, calendar (PARK · TIER-1), and SSI to isolate A+ or Standard setups.',
      cta: es ? 'Escanear 28 Pares' : 'Scan 28 Pairs',
      highlight: true,
    },
    {
      id: 'consensus',
      step: '07',
      stage: 'exec',
      tag: es ? 'Catalizador en Vivo · CME' : 'Live Catalyst · CME',
      badge: 'CME · L.E.',
      title: t.hubCard6Title,
      desc: es
        ? 'Carga tu JSON de CME (Límites de Expectación), valida rupturas extremas en vivo (Duro vs. Blando) y elige el mejor par contraparte.'
        : 'Upload your CME consensus JSON (Límites de Expectación), validate live extreme breaks (Hard vs. Soft), and pick the best counterparty pair.',
      cta: es ? 'Abrir Planificador L.E.' : 'Open L.E. Planner',
    },
    {
      id: 'quant-desk',
      step: '08',
      stage: 'exec',
      tag: es ? 'Validación Final · PDF' : 'Execution Gate · PDF',
      badge: es ? '5 Pilares · 7 Checks' : '5 Pillars · 7 Checks',
      title: es ? 'Quant Desk · Validador 5 Pilares' : 'Quant Desk · 5-Pillar Validator',
      desc: es
        ? 'Checklist final de 5 pilares + 7 controles previos a la entrada con alertas de sesión, viernes de cierre y exportación de Trade Idea en PDF.'
        : 'Final 5-pillar trade sign-off + 7 pre-trade guardrails with session/Friday risk checks and institutional Trade Idea PDF export.',
      cta: es ? 'Abrir Quant Desk' : 'Open Quant Desk',
      highlight: true,
    },
  ];
}

interface ToolGridProps {
  language: Language;
  onOpen: (tab: ToolSubTab) => void;
}

export function ToolGrid({ language, onOpen }: ToolGridProps) {
  const isEs = language === 'es';
  const tools = useMemo(() => getToolCatalog(language), [language]);
  const readiness = useMemo(() => readDeskReadinessSnapshot(isEs), [isEs]);

  const stage1 = tools.filter((t) => t.stage === 'setup');
  const stage2 = tools.filter((t) => t.stage === 'scan');
  const stage3 = tools.filter((t) => t.stage === 'exec');

  const sessionBadgeClass =
    readiness.session.tone === 'optimal'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
      : readiness.session.tone === 'caution'
      ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
      : 'border-rose-500/40 bg-rose-500/10 text-rose-400';

  const regimeBadgeClass = !readiness.calendar.hasCalendar
    ? 'text-[var(--ink-muted)]'
    : readiness.calendar.globalRegime === 'abundance'
    ? 'text-rose-400'
    : readiness.calendar.globalRegime === 'scarcity'
    ? 'text-emerald-400'
    : 'text-amber-400';

  const renderCard = (tool: ToolEntry) => {
    const dynamicBadge =
      tool.id === 'calendar-filter' && readiness.calendar.hasCalendar
        ? `${readiness.calendar.coreEventsCount} TIER-1`
        : tool.id === 'weekly-scheme' && readiness.calendar.hasCalendar
        ? readiness.calendar.globalRegime === 'abundance'
          ? isEs
            ? 'ABUNDANCIA'
            : 'ABUNDANCE'
          : readiness.calendar.globalRegime === 'scarcity'
          ? isEs
            ? 'ESCASEZ'
            : 'SCARCITY'
          : isEs
          ? 'SELECTIVA'
          : 'SELECTIVE'
        : tool.id === 'consensus' && readiness.cmeLe.hasData
        ? `${readiness.cmeLe.count} CME`
        : tool.id === 'pair-checklist' && readiness.pairChecklist.ssiFilledCount > 0
        ? `${readiness.pairChecklist.ssiFilledCount}/28 SSI`
        : tool.badge;

    const cardClasses = `group macro-card p-5 sm:p-6 flex flex-col justify-between text-left cursor-pointer h-full min-h-[196px] ${
      tool.highlight ? 'border-[var(--line-strong)] hover:border-[var(--accent)]' : ''
    }`;

    const content = (
      <>
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--ink-muted)] truncate">
              <span className="text-[var(--accent)] mr-1.5">{tool.step}</span>
              {tool.tag}
            </span>
            {dynamicBadge && (
              <span className="chip text-[10px] font-mono shrink-0">{dynamicBadge}</span>
            )}
          </div>

          <h3 className="font-sans font-semibold text-[15px] text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors tracking-tight leading-snug">
            {tool.title}
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ink-muted)] font-normal">
            {tool.desc}
          </p>
        </div>

        <div className="mt-4 pt-3 border-t border-[var(--line)] flex items-center justify-between">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] group-hover:text-[var(--ink)] transition-colors">
            {tool.cta}
          </span>
          <span className="text-[var(--ink-muted)] group-hover:text-[var(--ink)] transition-transform group-hover:translate-x-0.5">
            {tool.external ? <ArrowUpRight size={14} /> : <ArrowRight size={14} />}
          </span>
        </div>
      </>
    );

    return tool.external ? (
      <a
        key={tool.id}
        href={CENTRAL_BANK_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={cardClasses}
      >
        {content}
      </a>
    ) : (
      <button key={tool.id} type="button" onClick={() => onOpen(tool.id)} className={cardClasses}>
        {content}
      </button>
    );
  };

  return (
    <div className="space-y-8">
      {/* COMPACT COCKPIT HEADER + LIVE SESSION / RISK STRIP */}
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              {isEs ? 'MESA DE TRADING MACRO' : 'MACRO TRADING DESK'}
            </span>
            <h1 className="font-sans font-semibold text-2xl sm:text-3xl tracking-[-0.025em] leading-[1.12] text-[var(--ink)]">
              {isEs ? 'Flujo de Trabajo: Domingo → Sesión → Ejecución' : 'Workflow Cockpit: Sunday → Session → Execution'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.08em]">
            <span
              title={isEs ? readiness.session.detailEs : readiness.session.detailEn}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border font-semibold ${sessionBadgeClass}`}
            >
              <Clock size={12} />
              <span>
                {isEs ? readiness.session.labelEs : readiness.session.labelEn} · {readiness.session.nyTime}
              </span>
            </span>

            {readiness.isHolidayWindow && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border border-amber-500/45 bg-amber-500/10 text-amber-400 font-semibold">
                <AlertTriangle size={12} />
                <span>{isEs ? 'LIQUIDEZ FESTIVA (DIC 23–ENE 2)' : 'HOLIDAY THIN LIQUIDITY (DEC 23–JAN 2)'}</span>
              </span>
            )}

            {(readiness.fridayRisk.isQuarterEndRebalance || readiness.fridayRisk.isLastFridayOfMonth) && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border border-rose-500/45 bg-rose-500/10 text-rose-400 font-semibold">
                <AlertTriangle size={12} />
                <span>
                  {readiness.fridayRisk.isQuarterEndRebalance
                    ? isEs
                      ? 'REEQUILIBRIO TRIMESTRAL (CLASE 51)'
                      : 'QUARTER-END REBALANCING (CLASS 51)'
                    : isEs
                    ? 'ÚLTIMO VIERNES DEL MES (CLASE 46)'
                    : 'LAST FRIDAY OF MONTH (CLASS 46)'}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* 5-CELL WEEKLY SETUP & DATA FRESHNESS BAR */}
        <div className="border border-[var(--line)] bg-[var(--surface)] rounded-[4px] overflow-hidden">
          <div className="px-4 py-2 border-b border-[var(--line)] bg-[var(--surface-2)]/50 flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            <span>{isEs ? 'ESTADO DE DATOS Y PREPARACIÓN SEMANAL' : 'WEEKLY SETUP & DATA FRESHNESS'}</span>
            <span className="hidden sm:inline">
              {isEs ? 'Haz clic en cualquier bloque para actualizar' : 'Click any checkpoint to jump directly'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--line)]">
            {/* 1. P1 Calendar & Prior */}
            <button
              type="button"
              onClick={() => onOpen('calendar-filter')}
              className="p-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <span>{isEs ? '1. P1 Calendario' : '1. P1 Calendar'}</span>
                {readiness.calendar.hasCalendar && readiness.calendar.hasPriorLock ? (
                  <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle size={13} className="text-amber-400 shrink-0" />
                )}
              </div>
              <div className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums truncate">
                {readiness.calendar.hasCalendar
                  ? `${readiness.calendar.coreEventsCount} Tier-1 · ${
                      readiness.calendar.hasPriorLock
                        ? isEs
                          ? 'Previo OK'
                          : 'Prior Locked'
                        : isEs
                        ? 'Fijar Previo'
                        : 'Lock Prior'
                    }`
                  : isEs
                  ? 'Sin calendario cargado'
                  : 'Empty — Sync Week'}
              </div>
            </button>

            {/* 2. Class 55 Week Regime */}
            <button
              type="button"
              onClick={() => onOpen('weekly-scheme')}
              className="p-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <span>{isEs ? '2. Régimen (Clase 55)' : '2. Week Regime (Cl. 55)'}</span>
                <span className="text-[10px] text-[var(--ink-faint)] tabular-nums">
                  {readiness.calendar.hasCalendar ? readiness.calendar.priorWeightLabel : '—'}
                </span>
              </div>
              <div className={`font-mono text-xs font-semibold truncate ${regimeBadgeClass}`}>
                {readiness.calendar.hasCalendar
                  ? isEs
                    ? readiness.calendar.labelEs
                    : readiness.calendar.labelEn
                  : isEs
                  ? 'Sincroniza Calendario'
                  : 'Sync Calendar First'}
              </div>
            </button>

            {/* 3. P3 Macro Valuation */}
            <button
              type="button"
              onClick={() => onOpen('currency-strength')}
              className="p-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <span>{isEs ? '3. P3 Valoración' : '3. P3 Valuation'}</span>
                {!readiness.valuation.isStale ? (
                  <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle size={13} className="text-amber-400 shrink-0" />
                )}
              </div>
              <div className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums truncate">
                {readiness.valuation.ageDays !== null
                  ? readiness.valuation.ageDays === 0
                    ? isEs
                      ? 'Actualizado hoy'
                      : 'Updated today'
                    : isEs
                    ? `Hace ${readiness.valuation.ageDays}d${readiness.valuation.isStale ? ' (Actualizar)' : ''}`
                    : `${readiness.valuation.ageDays}d ago${readiness.valuation.isStale ? ' (Stale)' : ''}`
                  : readiness.valuation.hasData
                  ? isEs
                    ? 'Datos guardados'
                    : 'Saved data'
                  : isEs
                  ? 'Cargar datos base'
                  : 'Load baseline'}
              </div>
            </button>

            {/* 4. CME L.E. JSON */}
            <button
              type="button"
              onClick={() => onOpen('consensus')}
              className="p-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <span>{isEs ? '4. Rangos CME L.E.' : '4. CME L.E. Ranges'}</span>
                {readiness.cmeLe.hasData ? (
                  <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-[var(--ink-faint)]" aria-hidden="true" />
                )}
              </div>
              <div className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums truncate">
                {readiness.cmeLe.hasData
                  ? isEs
                    ? `${readiness.cmeLe.count} eventos CME`
                    : `${readiness.cmeLe.count} CME events`
                  : isEs
                  ? 'Subir archivo .json'
                  : 'Upload CME .json'}
              </div>
            </button>

            {/* 5. 28-Pair SSI Scan */}
            <button
              type="button"
              onClick={() => onOpen('pair-checklist')}
              className="p-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <span>{isEs ? '5. Escáner 28 Pares' : '5. 28-Pair Scan'}</span>
                <ArrowRight size={12} className="text-[var(--accent)] shrink-0" />
              </div>
              <div className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums truncate">
                {`${readiness.pairChecklist.ssiFilledCount}/${readiness.pairChecklist.totalPairs} SSI · ${readiness.pairChecklist.reviewedCount} ${
                  isEs ? 'Rev.' : 'Rev.'
                }`}
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* STAGE 01: WEEKLY MACRO FOUNDATION */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" aria-hidden="true" />
            <span>
              {isEs
                ? '01 · Base Macro Semanal (Domingo y Post-Datos)'
                : '01 · Weekly Macro Foundation (Sunday & Post-Release)'}
            </span>
          </div>
          <span className="hidden md:inline font-mono text-[10px] text-[var(--ink-muted)]">
            {isEs ? 'Sincroniza datos, régimen y tasas' : 'Sync calendar, regime, valuation & rates'}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {stage1.map(renderCard)}
        </div>
      </div>

      {/* STAGE 02: DAILY CONTEXT & PAIR SELECTION */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
            <span>
              {isEs
                ? '02 · Contexto Diario y Selección de Pares (Pre-Sesión)'
                : '02 · Daily Context & Pair Selection (Pre-Session)'}
            </span>
          </div>
          <span className="hidden md:inline font-mono text-[10px] text-[var(--ink-muted)]">
            {isEs ? 'Filtra los 28 pares a 1–2 ideas limpias' : 'Filter 28 pairs down to 1–2 high-conviction setups'}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {stage2.map(renderCard)}
        </div>
      </div>

      {/* STAGE 03: LIVE CATALYST & EXECUTION GATE */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            <span>
              {isEs
                ? '03 · Catalizador en Vivo y Validación Final (Ejecución)'
                : '03 · Live Catalyst & Execution Gate (Pre-Trade)'}
            </span>
          </div>
          <span className="hidden md:inline font-mono text-[10px] text-[var(--ink-muted)]">
            {isEs ? 'Rupturas L.E. o firma final en PDF' : 'Trade live L.E. breaks or sign off Trade Idea PDF'}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {stage3.map(renderCard)}
        </div>
      </div>
    </div>
  );
}
