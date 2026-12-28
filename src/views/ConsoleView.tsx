import { useMemo } from 'react';
import { ArrowRight, BookOpen, Clock, ShieldCheck, XCircle } from 'lucide-react';
import { NavigationTab, ToolSubTab, ResearchArticle, Language, Theme } from '../types';
import { RESEARCH_ARTICLES } from '../data/macroData';
import { RESEARCH_ARTICLES_ES } from '../locales/translations';
import { readDeskReadinessSnapshot } from '../utils/deskReadiness';

interface ConsoleViewProps {
  onSelectTab: (tab: NavigationTab, subTab?: ToolSubTab) => void;
  onOpenArticle?: (article: ResearchArticle) => void;
  language?: Language;
  theme?: Theme;
}

export function ConsoleView({
  onSelectTab,
  onOpenArticle,
  language = 'en',
  theme = 'dark',
}: ConsoleViewProps) {
  const isLight = theme === 'light';
  const isEs = language === 'es';

  const readiness = useMemo(() => readDeskReadinessSnapshot(isEs), [isEs]);

  const articles = isEs ? RESEARCH_ARTICLES_ES : RESEARCH_ARTICLES;
  const featuredArticle = articles.find((a) => a.featured) || articles[0];
  const secondaryArticles = articles.filter((a) => a.id !== featuredArticle.id).slice(0, 2);

  const borderLine = isLight ? 'border-slate-900/10' : 'border-white/[0.07]';
  const divideLine = isLight ? 'divide-slate-900/10' : 'divide-white/[0.07]';
  const surfaceBg = isLight ? 'bg-[#FFFFFF]' : 'bg-[#0F1319]';
  const subtleSurfaceBg = isLight ? 'bg-[#F1F3F6]' : 'bg-[#0C0F14]';
  const primaryText = isLight ? 'text-[#0B0E11]' : 'text-[#F0F3F6]';
  const mutedText = isLight ? 'text-[#4B5565]' : 'text-[#8A94A6]';
  const hoverBg = isLight ? 'hover:bg-slate-900/[0.025]' : 'hover:bg-white/[0.025]';

  const handleOpenFeatured = () => {
    if (onOpenArticle && featuredArticle) {
      onOpenArticle(featuredArticle);
    } else {
      onSelectTab('research');
    }
  };

  const sessionToneText =
    readiness.session.tone === 'optimal'
      ? 'text-[#10B981]'
      : readiness.session.tone === 'caution'
      ? 'text-[#F59E0B]'
      : 'text-[#EF4444]';

  const pipelineSteps: Array<{
    code: string;
    title: string;
    question: string;
    subTab: ToolSubTab;
  }> = isEs
    ? [
        {
          code: 'P5',
          title: 'Banco Central',
          question: '¿Hacia dónde van las tasas y el diferencial de carry?',
          subTab: 'central-banks',
        },
        {
          code: 'P3',
          title: 'Valoración Macro',
          question: '¿Se acelera la inflación, el empleo y el crecimiento?',
          subTab: 'currency-strength',
        },
        {
          code: 'P4',
          title: 'Intermercado',
          question: '¿Confirman los bonos 2Y/10Y, el VIX y el petróleo WTI?',
          subTab: 'intermarket',
        },
        {
          code: 'P1',
          title: 'Catalizador y L.E.',
          question: '¿Hay un dato fresco que empuje o una mina Tier-1?',
          subTab: 'calendar-filter',
        },
        {
          code: 'P2',
          title: 'SSI y Quant Desk',
          question: '¿Está atrapado el retail? Valida los 5 pilares y exporta PDF.',
          subTab: 'pair-checklist',
        },
      ]
    : [
        {
          code: 'P5',
          title: 'Central Bank',
          question: 'Where are policy rate paths and carry differentials headed?',
          subTab: 'central-banks',
        },
        {
          code: 'P3',
          title: 'Macro Valuation',
          question: 'Are domestic inflation, jobs, and growth accelerating?',
          subTab: 'currency-strength',
        },
        {
          code: 'P4',
          title: 'Intermarket Risk',
          question: 'Do US 2Y/10Y yields, VIX, and WTI crude confirm?',
          subTab: 'intermarket',
        },
        {
          code: 'P1',
          title: 'Catalyst & L.E.',
          question: 'Is there a fresh data driver—or a pending Tier-1 landmine?',
          subTab: 'calendar-filter',
        },
        {
          code: 'P2',
          title: 'SSI & Quant Desk',
          question: 'Is retail trapped on the wrong side? Validate & export PDF.',
          subTab: 'pair-checklist',
        },
      ];

  return (
    <div className={`w-full flex flex-col ${primaryText}`}>
      {/* =================================================================== */}
      {/* ACT 1: EDITORIAL MACRO MANIFESTO HERO + LIVE DESK TELEMETRY STRIP   */}
      {/* =================================================================== */}
      <section className="w-full">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-12 lg:pt-20 lg:pb-16">
          <div className="max-w-3xl mx-auto text-center flex flex-col items-center space-y-6">
            <span className={`font-mono text-[11px] font-medium uppercase tracking-[0.16em] ${mutedText}`}>
              {isEs ? 'KAIROS GLOBAL RESEARCH · MESA FX FUNDAMENTAL' : 'KAIROS GLOBAL RESEARCH · FUNDAMENTAL FX DESK'}
            </span>

            <h1
              style={{ textWrap: 'balance' }}
              className="font-sans font-semibold text-3xl sm:text-4xl xl:text-[48px] tracking-[-0.035em] leading-[1.06]"
            >
              {isEs
                ? 'Opera lo que Mueve el Capital. No Líneas Sobre el Precio de Ayer.'
                : "Trade What Moves Capital. Not Lines Drawn Over Yesterday's Price."}
            </h1>

            <p className={`text-sm sm:text-[15px] leading-relaxed max-w-2xl mx-auto ${mutedText}`}>
              {isEs
                ? 'Los bancos centrales y los fondos institucionales no mueven miles de millones por un cruce de indicadores en 15 minutos. Las divisas cambian de precio cuando se reajustan las tasas, la inflación, el empleo y los flujos de riesgo — el gráfico solo afina tu entrada.'
                : 'Central banks and institutional desks do not move billions because an oscillator crossed on a 15-minute chart. Currencies reprice when rate paths, inflation, labor data, and cross-asset risk flows shift — charts only time the entry.'}
            </p>

            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onSelectTab('tools')}
                className={`h-10 px-5 rounded-[4px] text-xs font-semibold tracking-wide inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  isLight
                    ? 'bg-[#0B0E11] text-[#FFFFFF] hover:bg-[#1E293B]'
                    : 'bg-[#FFFFFF] text-[#0B0E11] hover:bg-[#E5E7EB]'
                }`}
              >
                <span>{isEs ? 'Abrir Mesa de Trading' : 'Open Trading Desk'}</span>
                <ArrowRight size={13} />
              </button>

              <button
                type="button"
                onClick={handleOpenFeatured}
                className={`h-10 px-5 rounded-[4px] border text-xs font-semibold tracking-wide inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  isLight
                    ? 'border-slate-900/15 text-[#0B0E11] bg-white hover:bg-slate-50'
                    : 'border-white/[0.14] text-[#F0F3F6] bg-transparent hover:bg-white/[0.05]'
                }`}
              >
                <BookOpen size={13} />
                <span>{isEs ? 'Leer Tesis Macro' : 'Read Featured Thesis'}</span>
              </button>
            </div>
          </div>

          {/* 4-CELL ARCHITECTURAL LIVE TELEMETRY STRIP */}
          <div
            className={`mt-12 border ${borderLine} ${surfaceBg} rounded-[4px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x ${divideLine}`}
          >
            <div className="p-4 sm:p-5 flex flex-col justify-between gap-1.5">
              <span className={`font-mono text-[10px] uppercase tracking-[0.12em] flex items-center gap-1.5 ${mutedText}`}>
                <Clock size={11} />
                {isEs ? 'SESIÓN ACTIVA' : 'ACTIVE FX SESSION'}
              </span>
              <span className={`font-mono text-xs font-semibold tabular-nums ${sessionToneText}`}>
                {isEs ? readiness.session.labelEs : readiness.session.labelEn} · {readiness.session.nyTime}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('tools', 'weekly-scheme')}
              className={`group p-4 sm:p-5 text-left flex flex-col justify-between gap-1.5 transition-colors cursor-pointer ${hoverBg}`}
            >
              <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${mutedText}`}>
                {isEs ? 'RÉGIMEN SEMANAL (CLASE 55)' : 'WEEK MACRO REGIME (CLASS 55)'}
              </span>
              <span className="font-mono text-xs font-semibold text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                {readiness.calendar.hasCalendar
                  ? `${isEs ? readiness.calendar.labelEs : readiness.calendar.labelEn} (${readiness.calendar.priorWeightLabel})`
                  : isEs
                  ? 'Abrir Esquema Semanal →'
                  : 'Open Weekly Scheme →'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('tools', 'pair-checklist')}
              className={`group p-4 sm:p-5 text-left flex flex-col justify-between gap-1.5 transition-colors cursor-pointer ${hoverBg}`}
            >
              <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${mutedText}`}>
                {isEs ? 'COBERTURA INSTITUCIONAL' : 'INSTITUTIONAL COVERAGE'}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                {isEs ? '8 Bancos G10 · 28 Pares FX →' : '8 G10 Central Banks · 28 FX Pairs →'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('tools', 'quant-desk')}
              className={`group p-4 sm:p-5 text-left flex flex-col justify-between gap-1.5 transition-colors cursor-pointer ${hoverBg}`}
            >
              <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${mutedText}`}>
                {isEs ? 'REGLA DE DECISIÓN' : 'DECISION WEIGHTING'}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                {isEs ? '80% Mapa Macro · 20% Timing Gráfico →' : '80% Macro Map · 20% Chart Timing →'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* ACT 2: THE ENGINE & MAP (80%) VS. THE PARKING SENSOR (20%)          */}
      {/* =================================================================== */}
      <section className={`w-full border-t ${borderLine} ${subtleSurfaceBg}`}>
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-8">
          <div className="max-w-2xl space-y-2">
            <span className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${mutedText}`}>
              {isEs ? 'FILOSOFÍA DEL SITIO · POR QUÉ IMPORTA LA MACRO' : 'CORE PHILOSOPHY · WHY FUNDAMENTALS LEAD'}
            </span>
            <h2 className="font-sans font-semibold text-2xl sm:text-3xl tracking-[-0.025em] leading-tight">
              {isEs ? 'El Motor y el Mapa vs. el Sensor de Estacionamiento' : 'The Engine & Map vs. The Parking Sensor'}
            </h2>
          </div>

          <div
            className={`border ${borderLine} ${surfaceBg} rounded-[4px] grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x ${divideLine}`}
          >
            {/* Left: The Retail Trap */}
            <div className="p-6 sm:p-9 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 ${mutedText}`}>
                  <XCircle size={13} className="text-[#EF4444]" />
                  {isEs ? '01 · LA TRAMPA RETAIL · 100% GRÁFICO' : '01 · THE RETAIL TRAP · 100% CHART LINES'}
                </span>
              </div>

              <h3 className="font-sans font-semibold text-lg tracking-tight">
                {isEs ? 'Por qué los setups "perfectos" se rompen en segundos' : 'Why "perfect" chart setups get wiped out in seconds'}
              </h3>

              <ul className={`space-y-3 text-sm leading-relaxed ${mutedText}`}>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs text-[#EF4444] mt-0.5">—</span>
                  <span>
                    {isEs
                      ? 'Operar solo con líneas e indicadores es manejar mirando el espejo retrovisor: solo muestra precios pasados.'
                      : 'Trading purely off lines and oscillators is driving via the rearview mirror — it only shows where price already was.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs text-[#EF4444] mt-0.5">—</span>
                  <span>
                    {isEs
                      ? 'Los soportes parecen "respetarse" en horas sin volumen, pero se pulverizan cuando entra liquidez institucional tras un dato Tier-1.'
                      : 'Support lines seem to "hold" during quiet low-volume hours, then shatter instantly when real institutional size hits after a Tier-1 print.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs text-[#EF4444] mt-0.5">—</span>
                  <span>
                    {isEs
                      ? 'Sin mapa fundamental, quedas ciego ante bancos centrales, rupturas L.E. y minas económicas pendientes.'
                      : 'Without a macro map, you trade blind into central bank repricing, L.E. expectation breaks, and pending data landmines.'}
                  </span>
                </li>
              </ul>
            </div>

            {/* Right: The Kairos 80/20 Edge */}
            <div className="p-6 sm:p-9 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 ${mutedText}`}>
                  <ShieldCheck size={13} className="text-[#10B981]" />
                  {isEs ? '02 · EL ENFOQUE KAIROS · 80% MACRO / 20% TÉCNICO' : '02 · THE KAIROS MODEL · 80% MACRO / 20% TECHNICAL'}
                </span>
              </div>

              {/* Crisp 80 / 20 Proportion Bar */}
              <div className="space-y-2">
                <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-[var(--surface-2)]">
                  <div className="w-[80%] bg-[#3B82F6]" />
                  <div className="w-[20%] bg-[#10B981]" />
                </div>
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em]">
                  <span className="text-[var(--ink)] font-semibold">
                    {isEs ? '80% MOTOR FUNDAMENTAL (DIRECCIÓN Y PAR)' : '80% FUNDAMENTAL ENGINE (DIRECTION & PAIR)'}
                  </span>
                  <span className={mutedText}>
                    {isEs ? '20% SENSOR TÉCNICO' : '20% CHART SENSOR'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className={`p-4 border ${borderLine} rounded-[4px] space-y-1.5`}>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
                    {isEs ? 'EL MAPA (FUNDAMENTALES)' : 'THE MAP (FUNDAMENTALS)'}
                  </div>
                  <p className={`text-xs leading-relaxed ${mutedText}`}>
                    {isEs
                      ? 'Define QUÉ par operar, en QUÉ dirección fluye el capital institucional y CUÁNDO aparcar una divisa antes de datos clave.'
                      : 'Decides WHAT pair to trade, WHICH direction institutional capital is flowing, and WHEN to stay parked ahead of Tier-1 risk.'}
                  </p>
                </div>

                <div className={`p-4 border ${borderLine} rounded-[4px] space-y-1.5`}>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
                    {isEs ? 'EL SENSOR (ANÁLISIS TÉCNICO)' : 'THE SENSOR (TECHNICALS)'}
                  </div>
                  <p className={`text-xs leading-relaxed ${mutedText}`}>
                    {isEs
                      ? 'Se usa solo al final para ubicar zonas de reacción, validar liquidez de sesión y colocar un Stop-Loss limpio — nunca contra la macro.'
                      : 'Used strictly at the end to refine reaction zones, check session liquidity, and place a clean Stop-Loss — never overriding the map.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* ACT 3: INTERACTIVE 5-PILLAR DECISION PIPELINE                       */}
      {/* =================================================================== */}
      <section className={`w-full border-t ${borderLine}`}>
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <span className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${mutedText}`}>
                {isEs ? 'PROCESO DE 5 PILARES · DE LA MACRO A LA EJECUCIÓN' : '5-PILLAR PROCESS · FROM MACRO TO EXECUTION'}
              </span>
              <h2 className="font-sans font-semibold text-2xl sm:text-3xl tracking-[-0.025em] leading-tight">
                {isEs ? 'Cómo una Idea Macro se Convierte en un Trade' : 'How a Macro Thesis Becomes a Trade'}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('tools')}
              className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${mutedText} hover:text-[var(--ink)] transition-colors inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto`}
            >
              <span>{isEs ? 'Ver los 8 módulos' : 'Explore all 8 modules'}</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div
            className={`border ${borderLine} ${surfaceBg} rounded-[4px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x ${divideLine}`}
          >
            {pipelineSteps.map((step, idx) => (
              <button
                key={step.code}
                type="button"
                onClick={() => onSelectTab('tools', step.subTab)}
                className={`group p-5 sm:p-6 text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer ${hoverBg}`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${mutedText}`}>
                      0{idx + 1} · {step.code}
                    </span>
                    <ArrowRight
                      size={13}
                      className={`${mutedText} opacity-50 group-hover:opacity-100 group-hover:text-[var(--ink)] group-hover:translate-x-0.5 transition-all`}
                    />
                  </div>
                  <h3 className="font-sans font-semibold text-sm tracking-tight group-hover:text-[var(--accent)] transition-colors">
                    {step.title}
                  </h3>
                  <p className={`text-xs leading-relaxed ${mutedText}`}>{step.question}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* ACT 4: FROM THE RESEARCH DESK (BLOG POSTS + CORE QUOTE)             */}
      {/* =================================================================== */}
      <section className={`w-full border-t ${borderLine} ${subtleSurfaceBg}`}>
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <span className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${mutedText}`}>
                {isEs ? 'DESDE LA MESA DE ANÁLISIS · ARTÍCULOS MACRO' : 'FROM THE RESEARCH DESK · MACRO ESSAYS'}
              </span>
              <h2 className="font-sans font-semibold text-2xl sm:text-3xl tracking-[-0.025em] leading-tight">
                {isEs ? 'Por qué los Fundamentales Ganan en el Largo Plazo' : 'Why Fundamentals Win Over the Long Run'}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('research')}
              className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${mutedText} hover:text-[var(--ink)] transition-colors inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto`}
            >
              <span>{isEs ? 'Ver todos los artículos' : 'View all research'}</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Spotlight Featured Essay Card */}
            {featuredArticle && (
              <div
                onClick={handleOpenFeatured}
                className={`lg:col-span-7 group border ${borderLine} ${surfaceBg} rounded-[4px] p-7 sm:p-9 flex flex-col justify-between gap-6 cursor-pointer transition-colors ${
                  isLight ? 'hover:border-slate-900/25' : 'hover:border-white/20'
                }`}
              >
                <div className="space-y-4">
                  <div className={`flex flex-wrap items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.1em] ${mutedText}`}>
                    <span className="font-semibold text-[var(--accent)]">
                      {featuredArticle.category}
                    </span>
                    <span>·</span>
                    <span>{featuredArticle.readTime}</span>
                  </div>

                  <blockquote className="font-sans font-semibold text-xl sm:text-2xl tracking-[-0.02em] leading-snug border-l border-[var(--accent)] pl-4">
                    {isEs
                      ? '"Las operaciones no fallan por trazar mal las líneas. Las líneas no mueven los mercados financieros."'
                      : '"Chart setups don\'t fail because you drew lines wrong. Lines don\'t move financial markets."'}
                  </blockquote>

                  <div className="space-y-1.5 pt-1">
                    <h3 className="font-sans font-semibold text-base sm:text-lg group-hover:text-[var(--accent)] transition-colors">
                      {featuredArticle.title}
                    </h3>
                    <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                      {featuredArticle.summary}
                    </p>
                  </div>
                </div>

                <div className={`pt-4 border-t ${borderLine} flex items-center justify-between`}>
                  <span className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${mutedText} group-hover:text-[var(--ink)] transition-colors`}>
                    {isEs ? 'Leer ensayo completo' : 'Read full essay'}
                  </span>
                  <ArrowRight size={14} className={`${mutedText} group-hover:text-[var(--ink)] transition-transform group-hover:translate-x-0.5`} />
                </div>
              </div>
            )}

            {/* Companion Dossiers Column */}
            <div className="lg:col-span-5 flex flex-col gap-5">
              {secondaryArticles.map((art) => (
                <div
                  key={art.id}
                  onClick={() => (onOpenArticle ? onOpenArticle(art) : onSelectTab('research'))}
                  className={`flex-1 group border ${borderLine} ${surfaceBg} rounded-[4px] p-6 flex flex-col justify-between gap-4 cursor-pointer transition-colors ${
                    isLight ? 'hover:border-slate-900/25' : 'hover:border-white/20'
                  }`}
                >
                  <div className="space-y-2">
                    <div className={`flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] ${mutedText}`}>
                      <span className="font-semibold text-[var(--ink)]">{art.category}</span>
                      <span>·</span>
                      <span>{art.readTime}</span>
                    </div>
                    <h3 className="font-sans font-semibold text-base tracking-tight group-hover:text-[var(--accent)] transition-colors leading-snug">
                      {art.title}
                    </h3>
                    <p className={`text-xs leading-relaxed line-clamp-2 ${mutedText}`}>
                      {art.summary}
                    </p>
                  </div>

                  <div className={`pt-3 border-t ${borderLine} flex items-center justify-between`}>
                    <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.08em] ${mutedText} group-hover:text-[var(--ink)] transition-colors`}>
                      {isEs ? 'Abrir análisis' : 'Read dossier'}
                    </span>
                    <ArrowRight size={13} className={`${mutedText} group-hover:text-[var(--ink)] transition-transform group-hover:translate-x-0.5`} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
