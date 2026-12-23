import { useState, useMemo, useCallback } from 'react';
import {
  CalendarDays,
  RefreshCw,
  Copy,
  Check,
  Printer,
  Filter,
  ArrowRight,
  Zap,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import { Language } from '../types';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';
import { evaluateCefSingleEvent, classifyCefDataTier } from '../utils/cefEventEngine';
import {
  parseMacroNumber,
  parseTimeToMinutes,
  formatCanonicalFxPair,
} from '../utils/macroParsing';
import { readStoredValuationTotals } from '../utils/valuationScoring';
import { translateMacroEvent, translateDaySubtitle } from '../utils/eventTranslator';

export interface WeeklyEventSchemeProps {
  language?: Language;
  onReturnToHub?: () => void;
  onOpenCalendar?: () => void;
}

interface RawCalendarEvent {
  time?: string;
  ccy?: string;
  event?: string;
  actual?: string;
  forecast?: string;
  previous?: string;
  coreRuleId?: string | null;
  isCore?: boolean;
}

type EventCategory = 'CB KING' | 'INFLATION' | 'JOBS' | 'GROWTH' | 'PMI' | 'MACRO';

interface ClassifiedEvent {
  dayKey: string;
  daySlot: number; // 0=Mon..4=Fri, 5=Sat, 6=Sun, 7=Other
  dayTitle: string;
  time: string;
  ccy: string;
  event: string;
  actual: string;
  forecast: string;
  previous: string;
  category: EventCategory;
  isTier1: boolean;
  evalStatus: 'beat' | 'miss' | 'inline' | 'pending';
}

const CURRENCY_FILTERS = ['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF', 'CNH'] as const;

function classifyEventCategory(title: string, coreRuleId?: string | null): {
  category: EventCategory;
  isTier1: boolean;
} {
  const s = title.toLowerCase();
  const id = (coreRuleId || '').toLowerCase();
  const tier = classifyCefDataTier(title, coreRuleId || undefined);
  const isHardOrCb = tier === 'cb_king' || tier === 'hard';

  if (
    /rate decision|interest rate|monetary policy|press conference|fomc|ecb|boe|boj|rba|rbnz|boc|snb|powell|lagarde|bailey|ueda|bullock|macklem|minutes|speech|testifies|decisi[oó]n de tipos|pol[ií]tica monetaria|discurso|actas/.test(
      s
    ) ||
    id.includes('_cb')
  ) {
    return { category: 'CB KING', isTier1: true };
  }

  if (
    /\bcpi\b|\bpce\b|\bppi\b|\bipc\b|\bipp\b|hicp|inflation|inflaci[oó]n|trimmed mean|core price|wage price/.test(
      s
    ) ||
    id.includes('cpi') ||
    id.includes('pce') ||
    id.includes('ppi') ||
    id.includes('wpi')
  ) {
    return { category: 'INFLATION', isTier1: isHardOrCb };
  }

  if (
    /nonfarm|non-farm|\bnfp\b|unemployment|desempleo|n[oó]minas|jobless|jolts|employment change|variaci[oó]n del empleo|average hourly earnings|average earnings|cash earnings|claimant|payroll|labor|labour/.test(
      s
    ) ||
    id.includes('nfp') ||
    id.includes('unemp') ||
    id.includes('emp') ||
    id.includes('jolts') ||
    id.includes('claims') ||
    id.includes('wages') ||
    id.includes('earnings')
  ) {
    return { category: 'JOBS', isTier1: isHardOrCb };
  }

  if (
    /\bgdp\b|\bpib\b|retail sales|ventas minoristas|trade balance|balanza comercial|industrial production|producci[oó]n industrial|household spending|gasto de los hogares|building permits/.test(
      s
    ) ||
    id.includes('gdp') ||
    id.includes('retail') ||
    id.includes('trade') ||
    id.includes('ind_prod') ||
    id.includes('spending') ||
    id.includes('permits')
  ) {
    return { category: 'GROWTH', isTier1: isHardOrCb };
  }

  if (
    /\bpmi\b|\bism\b|\bifo\b|\bzew\b|tankan|business confidence|consumer sentiment|westpac|nab |anz |businessnz|hcob|jibun|judo/.test(
      s
    ) ||
    id.includes('pmi') ||
    id.includes('ism') ||
    id.includes('ifo') ||
    id.includes('zew') ||
    id.includes('tankan')
  ) {
    return { category: 'PMI', isTier1: false };
  }

  return { category: 'MACRO', isTier1: isHardOrCb };
}

function evaluateSurprise(
  title: string,
  actualStr?: string,
  forecastStr?: string
): 'beat' | 'miss' | 'inline' | 'pending' {
  const act = parseMacroNumber(actualStr);
  const fcst = parseMacroNumber(forecastStr);
  if (act === null || fcst === null) return 'pending';
  const cef = evaluateCefSingleEvent({
    event: title,
    actual: actualStr,
    forecast: forecastStr,
  });
  if (cef.score > 0) return 'beat';
  if (cef.score < 0) return 'miss';
  return 'inline';
}

export function resolveDaySlot(dayKey: string): { slot: number; shortEn: string; shortEs: string; rest: string } {
  const raw = String(dayKey || '').trim();
  const parts = raw.split(',');
  const firstPart = parts[0].trim();
  const rest = parts.length >= 2 ? parts.slice(1).join(',').trim() : raw;
  const weekdayPart = firstPart
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  if (/^(MONDAY|MON|LUNES|LUN)\b/.test(weekdayPart)) {
    return { slot: 0, shortEn: 'MONDAY', shortEs: 'LUNES', rest };
  }
  if (/^(TUESDAY|TUES|TUE|MARTES)\b/.test(weekdayPart) || (/^MAR\b/.test(weekdayPart) && !/^MAR\s+\d/.test(weekdayPart))) {
    return { slot: 1, shortEn: 'TUESDAY', shortEs: 'MARTES', rest };
  }
  if (/^(WEDNESDAY|WED|MIERCOLES|MIE)\b/.test(weekdayPart)) {
    return { slot: 2, shortEn: 'WEDNESDAY', shortEs: 'MIÉRCOLES', rest };
  }
  if (/^(THURSDAY|THURS|THUR|THU|JUEVES|JUE)\b/.test(weekdayPart)) {
    return { slot: 3, shortEn: 'THURSDAY', shortEs: 'JUEVES', rest };
  }
  if (/^(FRIDAY|FRI|VIERNES|VIE)\b/.test(weekdayPart)) {
    return { slot: 4, shortEn: 'FRIDAY', shortEs: 'VIERNES', rest };
  }
  if (/^(SATURDAY|SAT|SABADO|SAB)\b/.test(weekdayPart)) {
    return { slot: 5, shortEn: 'SATURDAY', shortEs: 'SÁBADO', rest };
  }
  if (/^(SUNDAY|SUN|DOMINGO|DOM)\b/.test(weekdayPart)) {
    return { slot: 6, shortEn: 'SUNDAY', shortEs: 'DOMINGO', rest };
  }

  // Try ISO date YYYY-MM-DD (anchored UTC) or generic date string
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = isoMatch
    ? new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])))
    : new Date(raw);
  if (!Number.isNaN(d.getTime())) {
    const jsDay = isoMatch ? d.getUTCDay() : d.getDay(); // 0=Sun..6=Sat
    const map = [
      { slot: 6, shortEn: 'SUNDAY', shortEs: 'DOMINGO' },
      { slot: 0, shortEn: 'MONDAY', shortEs: 'LUNES' },
      { slot: 1, shortEn: 'TUESDAY', shortEs: 'MARTES' },
      { slot: 2, shortEn: 'WEDNESDAY', shortEs: 'MIÉRCOLES' },
      { slot: 3, shortEn: 'THURSDAY', shortEs: 'JUEVES' },
      { slot: 4, shortEn: 'FRIDAY', shortEs: 'VIERNES' },
      { slot: 5, shortEn: 'SATURDAY', shortEs: 'SÁBADO' },
    ];
    return { ...map[jsDay], rest: raw };
  }

  return { slot: 7, shortEn: raw.toUpperCase(), shortEs: raw.toUpperCase(), rest: '' };
}

function getCategoryLabel(cat: EventCategory, isEs: boolean): string {
  if (!isEs) return cat;
  switch (cat) {
    case 'CB KING':
      return 'BANCO CENTRAL';
    case 'INFLATION':
      return 'INFLACIÓN';
    case 'JOBS':
      return 'EMPLEO';
    case 'GROWTH':
      return 'CRECIMIENTO';
    case 'PMI':
      return 'PMI';
    default:
      return 'MACRO';
  }
}

function getCategoryBadgeClass(cat: EventCategory): string {
  switch (cat) {
    case 'CB KING':
      return 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/40';
    case 'INFLATION':
      return 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/35';
    case 'JOBS':
      return 'text-[#3B82F6] bg-[#3B82F6]/10 border-[#3B82F6]/35';
    case 'GROWTH':
      return 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/35';
    case 'PMI':
      return 'text-[#8B5CF6] bg-[#8B5CF6]/10 border-[#8B5CF6]/35';
    default:
      return 'text-[var(--ink-muted)] bg-[var(--surface-2)] border-[var(--line)]';
  }
}

export function WeeklyEventScheme({
  language = 'en',
  onReturnToHub,
  onOpenCalendar,
}: WeeklyEventSchemeProps) {
  const isEs = language === 'es';
  const [tier1Only, setTier1Only] = useState<boolean>(true);
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [copiedMd, setCopiedMd] = useState<boolean>(false);

  const { events, valuationTotals } = useMemo(() => {
    void refreshTick;
    const parsedEvents: ClassifiedEvent[] = [];

    try {
      const calRaw = localStorage.getItem('kairos_macro_engine_state_v16');
      if (calRaw) {
        const cal = JSON.parse(calRaw);
        const daysData = (cal && cal.daysData) || {};
        for (const [dayKey, arr] of Object.entries(daysData)) {
          if (!Array.isArray(arr)) continue;
          const dayMeta = resolveDaySlot(dayKey);
          const dayTitle = isEs ? dayMeta.shortEs : dayMeta.shortEn;

          for (const item of arr as RawCalendarEvent[]) {
            const title = String(item.event || '').trim();
            const ccy = String(item.ccy || '').toUpperCase().trim();
            if (!title || !ccy) continue;
            const { category, isTier1 } = classifyEventCategory(title, item.coreRuleId);
            const isCoreFlag = Boolean(item.isCore) || isTier1;

            parsedEvents.push({
              dayKey,
              daySlot: dayMeta.slot,
              dayTitle: dayMeta.rest && dayMeta.rest !== dayKey ? `${dayTitle} · ${dayMeta.rest}` : dayTitle,
              time: String(item.time || '—'),
              ccy,
              event: title,
              actual: String(item.actual ?? '').trim(),
              forecast: String(item.forecast ?? '').trim(),
              previous: String(item.previous ?? '').trim(),
              category,
              isTier1: isCoreFlag,
              evalStatus: evaluateSurprise(title, item.actual, item.forecast),
            });
          }
        }
      }
    } catch {
      // ignore malformed storage
    }

    const totals = readStoredValuationTotals();

    return { events: parsedEvents, valuationTotals: totals };
  }, [refreshTick, isEs]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (tier1Only && !ev.isTier1) return false;
      if (currencyFilter !== 'ALL' && ev.ccy !== currencyFilter) return false;
      return true;
    });
  }, [events, tier1Only, currencyFilter]);

  const weekdayBuckets = useMemo(() => {
    const baseLabels = isEs
      ? ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES']
      : ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];

    const buckets: Array<{ slot: number; title: string; subtitle: string; items: ClassifiedEvent[] }> =
      baseLabels.map((lbl, idx) => ({
        slot: idx,
        title: lbl,
        subtitle: '',
        items: [],
      }));

    const extraBuckets = new Map<number, { slot: number; title: string; subtitle: string; items: ClassifiedEvent[] }>();

    for (const ev of filteredEvents) {
      if (ev.daySlot >= 0 && ev.daySlot <= 4) {
        const b = buckets[ev.daySlot];
        if (!b.subtitle && ev.dayTitle.includes('·')) {
          b.subtitle = ev.dayTitle.split('·')[1].trim();
        }
        b.items.push(ev);
      } else {
        if (!extraBuckets.has(ev.daySlot)) {
          extraBuckets.set(ev.daySlot, {
            slot: ev.daySlot,
            title: ev.dayTitle.split('·')[0].trim(),
            subtitle: ev.dayTitle.includes('·') ? ev.dayTitle.split('·')[1].trim() : '',
            items: [],
          });
        }
        extraBuckets.get(ev.daySlot)!.items.push(ev);
      }
    }

    const sortByTime = (a: ClassifiedEvent, b: ClassifiedEvent) =>
      parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time) || a.ccy.localeCompare(b.ccy);
    buckets.forEach((b) => b.items.sort(sortByTime));
    extraBuckets.forEach((b) => b.items.sort(sortByTime));

    return {
      weekdays: buckets,
      extras: Array.from(extraBuckets.values()).sort((a, b) => a.slot - b.slot),
    };
  }, [filteredEvents, isEs]);

  const summary = useMemo(() => {
    const tier1All = events.filter((e) => e.isTier1);
    const dayCounts = new Map<string, number>();
    const landmineSet = new Set<string>();

    for (const ev of tier1All) {
      const label = ev.dayTitle.split('·')[0].trim();
      dayCounts.set(label, (dayCounts.get(label) || 0) + 1);
      if (ev.category === 'CB KING' || ev.category === 'INFLATION' || ev.category === 'JOBS') {
        landmineSet.add(ev.ccy);
      }
    }

    let peakDay = '—';
    let peakCount = 0;
    for (const [day, count] of dayCounts.entries()) {
      if (count > peakCount) {
        peakCount = count;
        peakDay = `${day} (${count})`;
      }
    }

    const releasedCount = filteredEvents.filter((e) => e.evalStatus !== 'pending').length;

    return {
      totalTier1: tier1All.length,
      totalAll: events.length,
      peakDay,
      landmines: Array.from(landmineSet),
      releasedCount,
    };
  }, [events, filteredEvents]);

  const watchPairs = useMemo(() => {
    const entries = Object.entries(valuationTotals);
    if (entries.length === 0 || summary.landmines.length === 0) return [];
    const sortedDesc = [...entries].sort((a, b) => b[1] - a[1]);
    const strongest = sortedDesc.filter(([, s]) => s > 0).slice(0, 2);
    const weakest = [...sortedDesc].reverse().filter(([, s]) => s < 0).slice(0, 2);
    const ideas: Array<{ pair: string; bias: 'BULLISH' | 'BEARISH'; reason: string }> = [];

    for (const [strongCcy, strongScore] of strongest) {
      for (const [weakCcy, weakScore] of weakest) {
        if (strongCcy === weakCcy) continue;
        const spread = Number((strongScore - weakScore).toFixed(1));
        if (spread < 3) continue;
        const hasCatalyst =
          summary.landmines.includes(strongCcy) || summary.landmines.includes(weakCcy);
        if (!hasCatalyst) continue;
        const { pair, bias } = formatCanonicalFxPair(strongCcy, weakCcy);
        const [baseCcy, quoteCcy] = pair.split('/');
        const baseScore = baseCcy === strongCcy ? strongScore : weakScore;
        const quoteScore = quoteCcy === strongCcy ? strongScore : weakScore;
        const formatSigned = (s: number) => (s > 0 ? `+${s}` : `${s}`);
        const activeLegs = [baseCcy, quoteCcy].filter((c) => summary.landmines.includes(c));
        ideas.push({
          pair,
          bias,
          reason: `${baseCcy} (${formatSigned(baseScore)}) vs ${quoteCcy} (${formatSigned(quoteScore)}) · ${isEs ? 'Catalizador' : 'Catalyst'}: ${activeLegs.join(', ')}`,
        });
      }
    }
    return ideas.slice(0, 4);
  }, [valuationTotals, summary.landmines, isEs]);

  const handleCopyMarkdown = useCallback(async () => {
    const lines: string[] = isEs
      ? [
          `# ESQUEMA MACRO SEMANAL KAIROS`,
          `Filtro: ${tier1Only ? 'Solo Catalizadores Tier-1' : 'Todos los Eventos'} | Divisa: ${currencyFilter === 'ALL' ? 'TODAS' : currencyFilter}`,
          `Día de Mayor Riesgo: ${summary.peakDay}`,
          `Divisas con Catalizadores Clave: ${summary.landmines.join(', ') || 'Ninguna'}`,
          '',
        ]
      : [
          `# KAIROS WEEKLY MACRO SCHEME`,
          `Filter: ${tier1Only ? 'Tier-1 Core Catalysts' : 'All Events'} | Currency: ${currencyFilter}`,
          `Peak Volatility Day: ${summary.peakDay}`,
          `Key Catalyst Currencies: ${summary.landmines.join(', ') || 'None'}`,
          '',
        ];

    for (const bucket of [...weekdayBuckets.weekdays, ...weekdayBuckets.extras]) {
      const sub = bucket.subtitle ? translateDaySubtitle(bucket.subtitle, language) : '';
      lines.push(`## ${bucket.title}${sub ? ` (${sub})` : ''}`);
      if (bucket.items.length === 0) {
        lines.push(isEs ? `- Sin eventos ${tier1Only ? 'Tier-1 ' : ''}programados` : `- No scheduled ${tier1Only ? 'Tier-1 ' : ''}events`);
      } else {
        for (const ev of bucket.items) {
          const stats = [
            ev.actual ? `${isEs ? 'Act' : 'Act'}: ${ev.actual}` : null,
            ev.forecast ? `${isEs ? 'Pron' : 'Fcst'}: ${ev.forecast}` : null,
            ev.previous ? `Prev: ${ev.previous}` : null,
          ]
            .filter(Boolean)
            .join(' | ');
          const evTitle = translateMacroEvent(ev.event, language);
          const evTime = translateMacroEvent(ev.time, language);
          lines.push(`- [${evTime}] **${ev.ccy}** (${getCategoryLabel(ev.category, isEs)}) — ${evTitle}${stats ? ` (${stats})` : ''}`);
        }
      }
      lines.push('');
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }, [weekdayBuckets, tier1Only, currencyFilter, summary, isEs, language]);

  return (
    <div className="w-full bg-[var(--bg)] text-[var(--ink)] font-sans antialiased min-h-screen pb-16 transition-colors">
      <ToolHeader
        onReturnToHub={onReturnToHub}
        language={language}
        eyebrow={isEs ? 'ESQUEMA SEMANAL' : 'WEEKLY SCHEME'}
        tags={isEs ? ['AUTO-GENERADO', 'VINCULADO AL CALENDARIO'] : ['AUTO-GENERATED', 'CALENDAR LINKED']}
        title={isEs ? 'Esquema Semanal de Eventos Clave' : 'Weekly Key-Events Scheme'}
        subtitle={
          isEs
            ? 'Mapa de lunes a viernes con los eventos clave tomados de tu Filtro de Calendario.'
            : 'Monday–Friday map of the key events pulled from your Calendar Filter.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => setTier1Only((v) => !v)}
              className={`h-9 px-3.5 rounded-[2px] border text-[11px] font-semibold uppercase tracking-[0.08em] cursor-pointer flex items-center gap-1.5 transition-colors ${
                tier1Only
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[var(--accent)]'
                  : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-secondary)]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>
                {tier1Only
                  ? isEs
                    ? 'Solo Tier-1'
                    : 'Tier-1 Core Only'
                  : isEs
                  ? 'Todos los Eventos'
                  : 'All Events'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="h-9 px-3.5 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--line-strong)] text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink)] cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>{isEs ? 'Actualizar' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyMarkdown}
              disabled={filteredEvents.length === 0}
              className="h-9 px-3.5 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--line)] text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-secondary)] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {copiedMd ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedMd ? (isEs ? 'Copiado' : 'Copied') : isEs ? 'Copiar Markdown' : 'Copy Markdown'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={filteredEvents.length === 0}
              className="h-9 px-3.5 rounded-[2px] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 text-[11px] font-semibold uppercase tracking-[0.08em] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isEs ? 'Imprimir Esquema' : 'Print Scheme'}</span>
            </button>
          </>
        }
      />

      <ToolGuide
        language={language}
        title={isEs ? 'Esquema Semanal Automático' : 'Auto Weekly Scheme'}
        whatItDoes={
          isEs
            ? 'Convierte lo que cargaste en el Filtro de Calendario en un mapa de lunes a viernes con los datos que mueven divisas (Bancos Centrales, Inflación, Empleo, PIB y PMIs).'
            : 'Turns the Investing.com data from Calendar Filter into a Monday–Friday map of high-impact FX events (Central Banks, Inflation, Jobs, Growth, and PMIs).'
        }
        steps={
          isEs
            ? [
                'Pega o sincroniza la semana en el Filtro de Calendario.',
                'Abre esta pestaña: el esquema clasifica y ordena los catalizadores al instante.',
                'Filtra por divisa o copia el resumen en Markdown para tu preparación semanal.',
              ]
            : [
                'Paste or auto-sync your week inside Calendar Filter.',
                'Open this tab — every catalyst is grouped Monday through Friday automatically.',
                'Filter by currency or copy/print your roadmap before the Monday open.',
              ]
        }
        keyRule={
          isEs
            ? 'No abras operaciones justo antes de eventos CB KING, INFLATION o JOBS en las divisas marcadas.'
            : 'Avoid opening new trades right before CB KING, INFLATION, or JOBS releases on active currencies.'
        }
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 font-mono">
        {events.length === 0 ? (
          <div className="macro-panel p-8 sm:p-12 text-center space-y-4">
            <CalendarDays className="w-8 h-8 text-[var(--accent)] mx-auto" />
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ink)]">
                {isEs ? 'Sin datos de calendario cargados aún' : 'No Investing.com Calendar Data Loaded Yet'}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] font-sans leading-relaxed">
                {isEs
                  ? 'Carga o pega el calendario de Investing.com en el Filtro de Calendario para ver el esquema aquí.'
                  : 'Paste or upload your weekly Investing.com data in Calendar Filter to see your Monday–Friday schedule here.'}
              </p>
            </div>
            {onOpenCalendar && (
              <button
                type="button"
                onClick={onOpenCalendar}
                className="h-10 px-5 rounded-[2px] bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold uppercase tracking-wider cursor-pointer inline-flex items-center gap-2"
              >
                <span>{isEs ? 'Ir al Filtro de Calendario' : 'Open Calendar Filter'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Top Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="macro-panel p-4 space-y-1.5 border-l-2 border-l-[#3B82F6]">
                <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-widest block">
                  {isEs ? 'Catalizadores Tier-1' : 'Tier-1 Catalysts'}
                </span>
                <div className="text-xl font-semibold text-[var(--ink)] tabular-nums">
                  {summary.totalTier1}{' '}
                  <span className="text-xs text-[var(--ink-muted)] font-normal">
                    / {summary.totalAll} {isEs ? 'totales' : 'total'}
                  </span>
                </div>
              </div>

              <div className="macro-panel p-4 space-y-1.5 border-l-2 border-l-[#F59E0B]">
                <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-widest block">
                  {isEs ? 'Día de Mayor Riesgo' : 'Peak Volatility Day'}
                </span>
                <div className="text-lg font-semibold text-[#F59E0B] truncate">{summary.peakDay}</div>
              </div>

              <div className="macro-panel p-4 space-y-1.5 border-l-2 border-l-[#EF4444]">
                <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-widest block">
                  {isEs ? 'Divisas con Minas Clave' : 'Active Catalyst Currencies'}
                </span>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {summary.landmines.length > 0 ? (
                    summary.landmines.map((ccy) => (
                      <span
                        key={ccy}
                        className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-semibold bg-[#EF4444]/10 text-[#EF4444] border border-[#EF4444]/30"
                      >
                        {ccy === 'ALL' ? (isEs ? 'TODAS' : 'ALL') : ccy}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">—</span>
                  )}
                </div>
              </div>

              <div className="macro-panel p-4 space-y-1.5 border-l-2 border-l-[#10B981]">
                <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-widest block">
                  {isEs ? 'Publicados vs Pendientes' : 'Released Prints'}
                </span>
                <div className="text-xl font-semibold text-[var(--ink)] tabular-nums">
                  {summary.releasedCount}{' '}
                  <span className="text-xs text-[var(--ink-muted)] font-normal">
                    / {filteredEvents.length} {isEs ? 'mostrados' : 'shown'}
                  </span>
                </div>
              </div>
            </div>

            {/* Currency Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap print:hidden">
              {CURRENCY_FILTERS.map((ccy) => (
                <button
                  key={ccy}
                  type="button"
                  onClick={() => setCurrencyFilter(ccy)}
                  className={`px-2.5 py-1 rounded-[2px] text-[10px] font-semibold uppercase tracking-wider border cursor-pointer transition-colors ${
                    currencyFilter === ccy
                      ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                      : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--line)] hover:text-[var(--ink)]'
                  }`}
                >
                  {ccy === 'ALL' ? (isEs ? 'TODAS' : 'ALL') : ccy}
                </button>
              ))}
            </div>

            {/* Pairs to Watch Strip (Valuation x Active Catalysts) */}
            {watchPairs.length > 0 && (
              <div className="macro-panel p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink)]">
                  <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>
                    {isEs
                      ? 'Pares con Divergencia + Catalizador Semanal'
                      : 'Divergence Pairs with Weekly Catalysts'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {watchPairs.map((item) => (
                    <div
                      key={item.pair}
                      className="p-2.5 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-[var(--ink)]">{item.pair}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded-[2px] border flex items-center gap-1 ${
                            item.bias === 'BULLISH'
                              ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                              : 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/30'
                          }`}
                        >
                          {item.bias === 'BULLISH' ? (
                            <TrendingUp className="w-2.5 h-2.5" />
                          ) : (
                            <TrendingDown className="w-2.5 h-2.5" />
                          )}
                          {item.bias === 'BULLISH'
                            ? isEs
                              ? 'SESGO ALCISTA'
                              : 'BULLISH SPREAD'
                            : isEs
                            ? 'SESGO BAJISTA'
                            : 'BEARISH SPREAD'}
                        </span>
                      </div>
                      <p className="text-[10px] text-[var(--ink-muted)] font-sans">{item.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Mon - Fri Scheme Board */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
              {weekdayBuckets.weekdays.map((bucket) => (
                <div key={bucket.slot} className="macro-panel flex flex-col min-h-[260px] min-w-0">
                  <div className="px-3.5 py-2.5 border-b border-[var(--line)] bg-[var(--surface-2)] flex items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--ink)] tracking-wider">
                        {bucket.title}
                      </div>
                      {bucket.subtitle && (
                        <div className="text-[10px] text-[var(--ink-muted)]">{translateDaySubtitle(bucket.subtitle, language)}</div>
                      )}
                    </div>
                    <span className="chip text-[10px]">{bucket.items.length}</span>
                  </div>

                  <div className="p-3 space-y-2.5 flex-grow">
                    {bucket.items.length === 0 ? (
                      <div className="text-[11px] text-[var(--ink-faint)] font-sans py-8 text-center">
                        {isEs ? 'Sin eventos clave' : 'No key events'}
                      </div>
                    ) : (
                      bucket.items.map((ev, idx) => (
                        <div
                          key={`${ev.ccy}-${ev.event}-${idx}`}
                          className="p-2.5 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-[var(--ink-muted)] tabular-nums">
                                {translateMacroEvent(ev.time, language)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold bg-[var(--surface)] border border-[var(--line-strong)] text-[var(--ink)]">
                                {ev.ccy}
                              </span>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded-[2px] text-[9px] font-semibold border ${getCategoryBadgeClass(
                                ev.category
                              )}`}
                            >
                              {getCategoryLabel(ev.category, isEs)}
                            </span>
                          </div>

                          <div className="text-[11px] font-sans font-medium text-[var(--ink)] leading-snug">
                            {translateMacroEvent(ev.event, language)}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-[var(--ink-muted)] tabular-nums pt-0.5">
                            <span>
                              {ev.forecast ? `${isEs ? 'Pron' : 'F'}: ${ev.forecast}` : `${isEs ? 'Pron' : 'F'}: —`}{' '}
                              {ev.previous ? `· ${isEs ? 'Prev' : 'P'}: ${ev.previous}` : ''}
                            </span>
                            {ev.actual && (
                              <span
                                className={`font-semibold inline-flex items-center gap-0.5 ${
                                  ev.evalStatus === 'beat'
                                    ? 'text-[#10B981]'
                                    : ev.evalStatus === 'miss'
                                    ? 'text-[#EF4444]'
                                    : 'text-[var(--ink)]'
                                }`}
                              >
                                {ev.evalStatus === 'beat' && <TrendingUp className="w-2.5 h-2.5" />}
                                {ev.evalStatus === 'miss' && <TrendingDown className="w-2.5 h-2.5" />}
                                {isEs ? 'Act' : 'A'}: {ev.actual}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Weekend / Extra Days if present */}
            {weekdayBuckets.extras.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {weekdayBuckets.extras.map((bucket) => (
                  <div key={bucket.slot} className="macro-panel p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                      <span className="text-xs font-bold text-[var(--ink)]">
                        {bucket.title} {bucket.subtitle ? `· ${translateDaySubtitle(bucket.subtitle, language)}` : ''}
                      </span>
                      <span className="chip text-[10px]">{bucket.items.length}</span>
                    </div>
                    <div className="space-y-2">
                      {bucket.items.map((ev, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 text-xs bg-[var(--bg-subtle)] border border-[var(--line)] px-3 py-2 rounded-[2px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] text-[var(--ink-muted)]">{translateMacroEvent(ev.time, language)}</span>
                            <span className="font-bold text-[var(--accent)]">{ev.ccy}</span>
                            <span className="font-sans text-[var(--ink)] truncate">{translateMacroEvent(ev.event, language)}</span>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded-[2px] text-[9px] border shrink-0 ${getCategoryBadgeClass(
                              ev.category
                            )}`}
                          >
                            {getCategoryLabel(ev.category, isEs)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
