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
import { evaluateCefSingleEvent, classifyCefDataTier, CefDataTier } from '../utils/cefEventEngine';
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
  daySlot: number; // 0=Sun, 1=Mon..5=Fri, 6=Sat, 7=Other
  dayTitle: string;
  time: string;
  ccy: string;
  event: string;
  actual: string;
  forecast: string;
  previous: string;
  category: EventCategory;
  dataTier: CefDataTier;
  isTier1: boolean;
  evalStatus: 'beat' | 'miss' | 'inline' | 'pending';
}

const CURRENCY_FILTERS = ['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF', 'CNH'] as const;
const G8_REGIME_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'] as const;
const ALL_REGIME_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF', 'CNH'] as const;

function getTierBadgeStyle(tier: CefDataTier, isEs: boolean): { label: string; className: string } {
  if (tier === 'cb_king') {
    return {
      label: isEs ? 'BC' : 'CB',
      className: 'bg-purple-950/50 text-purple-300 border-purple-500/50',
    };
  }
  if (tier === 'hard') {
    return {
      label: isEs ? 'DURO' : 'HARD',
      className: 'bg-sky-950/50 text-sky-300 border-sky-500/50',
    };
  }
  return {
    label: isEs ? 'BLANDO' : 'SOFT',
    className: 'bg-slate-800/70 text-slate-300 border-slate-600/60',
  };
}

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

  if (/^(SUNDAY|SUN|DOMINGO|DOM)\b/.test(weekdayPart)) {
    return { slot: 0, shortEn: 'SUNDAY', shortEs: 'DOMINGO', rest };
  }
  if (/^(MONDAY|MON|LUNES|LUN)\b/.test(weekdayPart)) {
    return { slot: 1, shortEn: 'MONDAY', shortEs: 'LUNES', rest };
  }
  if (/^(TUESDAY|TUES|TUE|MARTES)\b/.test(weekdayPart) || (/^MAR\b/.test(weekdayPart) && !/^MAR\s+\d/.test(weekdayPart))) {
    return { slot: 2, shortEn: 'TUESDAY', shortEs: 'MARTES', rest };
  }
  if (/^(WEDNESDAY|WED|MIERCOLES|MIE)\b/.test(weekdayPart)) {
    return { slot: 3, shortEn: 'WEDNESDAY', shortEs: 'MIÉRCOLES', rest };
  }
  if (/^(THURSDAY|THURS|THUR|THU|JUEVES|JUE)\b/.test(weekdayPart)) {
    return { slot: 4, shortEn: 'THURSDAY', shortEs: 'JUEVES', rest };
  }
  if (/^(FRIDAY|FRI|VIERNES|VIE)\b/.test(weekdayPart)) {
    return { slot: 5, shortEn: 'FRIDAY', shortEs: 'VIERNES', rest };
  }
  if (/^(SATURDAY|SAT|SABADO|SAB)\b/.test(weekdayPart)) {
    return { slot: 6, shortEn: 'SATURDAY', shortEs: 'SÁBADO', rest };
  }

  // Try ISO date YYYY-MM-DD (anchored UTC) or generic date string
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = isoMatch
    ? new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])))
    : new Date(raw);
  if (!Number.isNaN(d.getTime())) {
    const jsDay = isoMatch ? d.getUTCDay() : d.getDay(); // 0=Sun..6=Sat
    const map = [
      { slot: 0, shortEn: 'SUNDAY', shortEs: 'DOMINGO' },
      { slot: 1, shortEn: 'MONDAY', shortEs: 'LUNES' },
      { slot: 2, shortEn: 'TUESDAY', shortEs: 'MARTES' },
      { slot: 3, shortEn: 'WEDNESDAY', shortEs: 'MIÉRCOLES' },
      { slot: 4, shortEn: 'THURSDAY', shortEs: 'JUEVES' },
      { slot: 5, shortEn: 'FRIDAY', shortEs: 'VIERNES' },
      { slot: 6, shortEn: 'SATURDAY', shortEs: 'SÁBADO' },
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

export interface StoredWeekRegimeSummary {
  hasCalendar: boolean;
  totalEvents: number;
  coreEventsCount: number;
  pendingHardCbCount: number;
  hasPriorLock: boolean;
  globalRegime: 'abundance' | 'selective' | 'scarcity';
  labelEn: string;
  labelEs: string;
  priorWeightLabel: string;
  g8HardCbBlocks: number;
  g8CbBlocks: number;
}

function computeWeekRegimeFromEvents(events: ClassifiedEvent[]) {
  const seenBlocks = new Map<string, { ccy: string; tier: CefDataTier }>();
  const softCounts: Record<string, number> = {};

  for (const ev of events) {
    if (ev.dataTier === 'soft') {
      softCounts[ev.ccy] = (softCounts[ev.ccy] || 0) + 1;
      continue;
    }
    const blockKey = `${ev.daySlot}_${ev.ccy}_${ev.category}`;
    const existing = seenBlocks.get(blockKey);
    if (!existing || (existing.tier !== 'cb_king' && ev.dataTier === 'cb_king')) {
      seenBlocks.set(blockKey, { ccy: ev.ccy, tier: ev.dataTier });
    }
  }

  const perCurrency = ALL_REGIME_CURRENCIES.map((ccy) => {
    let cbBlocks = 0;
    let hardBlocks = 0;
    seenBlocks.forEach((b) => {
      if (b.ccy !== ccy) return;
      if (b.tier === 'cb_king') cbBlocks++;
      else if (b.tier === 'hard') hardBlocks++;
    });
    const hardOrCbBlocks = cbBlocks + hardBlocks;
    const softCount = softCounts[ccy] || 0;
    const regime: 'abundance' | 'scarcity' = hardOrCbBlocks >= 1 ? 'abundance' : 'scarcity';
    return { ccy, cbBlocks, hardBlocks, hardOrCbBlocks, softCount, regime };
  });

  const g8Rows = perCurrency.filter((r) =>
    (G8_REGIME_CURRENCIES as readonly string[]).includes(r.ccy)
  );
  const g8HardCbBlocks = g8Rows.reduce((acc, r) => acc + r.hardOrCbBlocks, 0);
  const g8CbBlocks = g8Rows.reduce((acc, r) => acc + r.cbBlocks, 0);
  const abundantG8 = g8Rows.filter((r) => r.regime === 'abundance');
  const scarcityG8 = g8Rows.filter((r) => r.regime === 'scarcity');
  const usdRow = perCurrency.find((r) => r.ccy === 'USD');
  const usdHardCbBlocks = usdRow?.hardOrCbBlocks ?? 0;

  let globalRegime: 'abundance' | 'selective' | 'scarcity' = 'selective';
  if (
    g8HardCbBlocks >= 5 ||
    abundantG8.length >= 4 ||
    g8CbBlocks >= 2 ||
    (usdHardCbBlocks >= 2 && g8HardCbBlocks >= 4)
  ) {
    globalRegime = 'abundance';
  } else if (g8HardCbBlocks <= 2 && abundantG8.length <= 2 && g8CbBlocks === 0) {
    globalRegime = 'scarcity';
  }

  const labelEn =
    globalRegime === 'abundance'
      ? 'ABUNDANCE WEEK'
      : globalRegime === 'scarcity'
      ? 'SCARCITY WEEK'
      : 'SELECTIVE / MIXED WEEK';
  const labelEs =
    globalRegime === 'abundance'
      ? 'SEMANA DE ABUNDANCIA'
      : globalRegime === 'scarcity'
      ? 'SEMANA DE ESCASEZ'
      : 'SEMANA SELECTIVA / MIXTA';

  const ruleEn =
    globalRegime === 'abundance'
      ? 'Heavy Hard Data / Central Bank schedule (Class 55). Prior-week bias takes a back seat (×0.35) — fresh CPI, Jobs & CB prints can erase or flip last week’s bias immediately. Park active currencies ahead of Tier-1 prints.'
      : globalRegime === 'scarcity'
      ? 'Few or no Hard Data / CB catalysts this week (Class 55). Lean on Prior-Week Bias (×0.75) + confirming directional data, and ignore isolated soft counter-data.'
      : 'Split regime (Class 55): apply Abundance rules (park ahead of print; fresh data dominates) on currencies tagged ABUNDANCE, and Scarcity rules (Prior Bias ×0.75) on currencies tagged SCARCITY.';

  const ruleEs =
    globalRegime === 'abundance'
      ? 'Semana cargada de Datos Duros / Bancos Centrales (Clase 55). El sesgo previo pasa a segundo plano (×0.35): nuevos datos de IPC, Empleo o BC pueden borrar o girar el sesgo al instante. Aparca divisas activas antes del dato.'
      : globalRegime === 'scarcity'
      ? 'Pocos o ningún catalizador Duro / BC esta semana (Clase 55). Apóyate en el Sesgo Previo (×0.75) + datos que confirmen dirección, e ignora datos blandos aislados en contra.'
      : 'Régimen mixto (Clase 55): aplica reglas de Abundancia (aparcar antes del dato; manda el dato nuevo) en divisas ABUNDANTES, y reglas de Escasez (Sesgo Previo ×0.75) en divisas en ESCASEZ.';

  const priorWeightLabel =
    globalRegime === 'scarcity'
      ? '×0.75'
      : globalRegime === 'abundance'
      ? '×0.35'
      : '×0.35 / ×0.75';

  return {
    globalRegime,
    labelEn,
    labelEs,
    ruleEn,
    ruleEs,
    priorWeightLabel,
    g8HardCbBlocks,
    g8CbBlocks,
    abundantG8Count: abundantG8.length,
    scarcityG8Count: scarcityG8.length,
    perCurrency,
  };
}

export function readStoredWeekRegimeSummary(isEs: boolean = false): StoredWeekRegimeSummary {
  const parsedEvents: ClassifiedEvent[] = [];
  let hasPriorLock = false;

  try {
    const calRaw = typeof window !== 'undefined' ? localStorage.getItem('kairos_macro_engine_state_v16') : null;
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
          const dataTier = classifyCefDataTier(title, item.coreRuleId || undefined);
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
            dataTier,
            isTier1: isCoreFlag,
            evalStatus: evaluateSurprise(title, item.actual, item.forecast),
          });
        }
      }

      const matrixPrev = cal?.matrixPrev;
      if (matrixPrev && typeof matrixPrev === 'object') {
        hasPriorLock = (G8_REGIME_CURRENCIES as readonly string[]).some(
          (c) => typeof matrixPrev[c] === 'number' && matrixPrev[c] !== 0
        );
      }
      if (!hasPriorLock && cal?.matrixPrevBreakdown && typeof cal.matrixPrevBreakdown === 'object') {
        hasPriorLock = Object.values(cal.matrixPrevBreakdown).some(
          (v) => Array.isArray(v) && v.length > 0
        );
      }
    }
  } catch {
    // ignore malformed storage
  }

  const regime = computeWeekRegimeFromEvents(parsedEvents);
  const coreEventsCount = parsedEvents.filter((e) => e.isTier1).length;
  const pendingHardCbCount = parsedEvents.filter(
    (e) => (e.dataTier === 'hard' || e.dataTier === 'cb_king') && e.evalStatus === 'pending'
  ).length;

  return {
    hasCalendar: parsedEvents.length > 0,
    totalEvents: parsedEvents.length,
    coreEventsCount,
    pendingHardCbCount,
    hasPriorLock,
    globalRegime: regime.globalRegime,
    labelEn: regime.labelEn,
    labelEs: regime.labelEs,
    priorWeightLabel: regime.priorWeightLabel,
    g8HardCbBlocks: regime.g8HardCbBlocks,
    g8CbBlocks: regime.g8CbBlocks,
  };
}

export function WeeklyEventScheme({
  language = 'en',
  onReturnToHub,
  onOpenCalendar,
}: WeeklyEventSchemeProps) {
  const isEs = language === 'es';
  const [filterMode, setFilterMode] = useState<'core' | 'hard_cb' | 'all'>('core');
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
            const dataTier = classifyCefDataTier(title, item.coreRuleId || undefined);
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
              dataTier,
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
      if (filterMode === 'core' && !ev.isTier1) return false;
      if (filterMode === 'hard_cb' && ev.dataTier === 'soft') return false;
      if (currencyFilter !== 'ALL' && ev.ccy !== currencyFilter) return false;
      return true;
    });
  }, [events, filterMode, currencyFilter]);

  // Finanstrading Class 55: Scarcity vs. Abundance Week Regime (Global + Per-Currency)
  const weekRegime = useMemo(() => computeWeekRegimeFromEvents(events), [events]);

  const weekdayBuckets = useMemo(() => {
    const hasSunday = events.some((ev) => ev.daySlot === 0);
    const allSlots: Array<{ slot: number; title: string }> = isEs
      ? [
          { slot: 0, title: 'DOMINGO' },
          { slot: 1, title: 'LUNES' },
          { slot: 2, title: 'MARTES' },
          { slot: 3, title: 'MIÉRCOLES' },
          { slot: 4, title: 'JUEVES' },
          { slot: 5, title: 'VIERNES' },
        ]
      : [
          { slot: 0, title: 'SUNDAY' },
          { slot: 1, title: 'MONDAY' },
          { slot: 2, title: 'TUESDAY' },
          { slot: 3, title: 'WEDNESDAY' },
          { slot: 4, title: 'THURSDAY' },
          { slot: 5, title: 'FRIDAY' },
        ];

    const activeSlots = hasSunday ? allSlots : allSlots.slice(1);
    const buckets: Array<{ slot: number; title: string; subtitle: string; items: ClassifiedEvent[] }> =
      activeSlots.map((s) => ({
        slot: s.slot,
        title: s.title,
        subtitle: '',
        items: [],
      }));

    // Pre-fill day subtitles from all loaded events so empty filtered days still show their date
    for (const ev of events) {
      const b = buckets.find((x) => x.slot === ev.daySlot);
      if (b && !b.subtitle && ev.dayTitle.includes('·')) {
        b.subtitle = ev.dayTitle.split('·')[1].trim();
      }
    }

    const extraBuckets = new Map<number, { slot: number; title: string; subtitle: string; items: ClassifiedEvent[] }>();

    for (const ev of filteredEvents) {
      const b = buckets.find((x) => x.slot === ev.daySlot);
      if (b) {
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
  }, [events, filteredEvents, isEs]);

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
    const filterLabelEn =
      filterMode === 'hard_cb' ? 'Hard & CB Only' : filterMode === 'core' ? 'Core Scheme' : 'All Events';
    const filterLabelEs =
      filterMode === 'hard_cb' ? 'Solo Duros y BC' : filterMode === 'core' ? 'Esquema Core' : 'Todos los Eventos';
    const abundantList = weekRegime.perCurrency.filter((r) => r.regime === 'abundance').map((r) => `${r.ccy} (${r.hardOrCbBlocks})`).join(', ') || (isEs ? 'Ninguna' : 'None');
    const scarcityList = weekRegime.perCurrency.filter((r) => r.regime === 'scarcity').map((r) => r.ccy).join(', ') || (isEs ? 'Ninguna' : 'None');

    const lines: string[] = isEs
      ? [
          `# ESQUEMA MACRO SEMANAL KAIROS`,
          `Régimen Semanal (Clase 55): **${weekRegime.labelEs}** (${weekRegime.g8HardCbBlocks} bloques Duros/BC · Sesgo Previo ${weekRegime.priorWeightLabel})`,
          `Abundantes: ${abundantList} | Escasez: ${scarcityList}`,
          `Filtro: ${filterLabelEs} | Divisa: ${currencyFilter === 'ALL' ? 'TODAS' : currencyFilter}`,
          `Día de Mayor Riesgo: ${summary.peakDay}`,
          `Divisas con Catalizadores Clave: ${summary.landmines.join(', ') || 'Ninguna'}`,
          '',
        ]
      : [
          `# KAIROS WEEKLY MACRO SCHEME`,
          `Week Regime (Class 55): **${weekRegime.labelEn}** (${weekRegime.g8HardCbBlocks} Hard/CB blocks · Prior Bias ${weekRegime.priorWeightLabel})`,
          `Abundance: ${abundantList} | Scarcity: ${scarcityList}`,
          `Filter: ${filterLabelEn} | Currency: ${currencyFilter}`,
          `Peak Volatility Day: ${summary.peakDay}`,
          `Key Catalyst Currencies: ${summary.landmines.join(', ') || 'None'}`,
          '',
        ];

    for (const bucket of [...weekdayBuckets.weekdays, ...weekdayBuckets.extras]) {
      const sub = bucket.subtitle ? translateDaySubtitle(bucket.subtitle, language) : '';
      lines.push(`## ${bucket.title}${sub ? ` (${sub})` : ''}`);
      if (bucket.items.length === 0) {
        lines.push(isEs ? `- Sin eventos programados para este filtro` : `- No scheduled events for this filter`);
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
          const tierTag = getTierBadgeStyle(ev.dataTier, isEs).label;
          lines.push(`- [${evTime}] **${ev.ccy}** [${tierTag}] (${getCategoryLabel(ev.category, isEs)}) — ${evTitle}${stats ? ` (${stats})` : ''}`);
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
  }, [weekdayBuckets, filterMode, currencyFilter, summary, weekRegime, isEs, language]);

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
            ? 'Mapa de domingo a viernes con los eventos clave tomados de tu Filtro de Calendario.'
            : 'Sunday–Friday map of the key events pulled from your Calendar Filter.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                setFilterMode((m) => (m === 'core' ? 'hard_cb' : m === 'hard_cb' ? 'all' : 'core'))
              }
              className={`h-9 px-3.5 rounded-[2px] border text-[11px] font-semibold uppercase tracking-[0.08em] cursor-pointer flex items-center gap-1.5 transition-colors ${
                filterMode === 'hard_cb'
                  ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                  : filterMode === 'core'
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[var(--accent)]'
                  : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-secondary)]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>
                {filterMode === 'hard_cb'
                  ? isEs
                    ? 'Solo Duros + BC'
                    : 'Hard & CB Only'
                  : filterMode === 'core'
                  ? isEs
                    ? 'Esquema Core'
                    : 'Core Scheme'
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
            {/* Class 55: Scarcity vs. Abundance Week Regime Banner + Per-Currency Strip */}
            <div
              className={`macro-panel p-4 sm:p-5 space-y-3.5 border-l-2 ${
                weekRegime.globalRegime === 'abundance'
                  ? 'border-l-[#F59E0B]'
                  : weekRegime.globalRegime === 'scarcity'
                  ? 'border-l-sky-400'
                  : 'border-l-purple-400'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      {isEs ? 'RÉGIMEN SEMANAL (CLASE 55)' : 'WEEK REGIME (CLASS 55)'}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-[2px] text-[10px] font-bold uppercase tracking-wider border ${
                        weekRegime.globalRegime === 'abundance'
                          ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
                          : weekRegime.globalRegime === 'scarcity'
                          ? 'bg-sky-950/60 text-sky-300 border-sky-500/50'
                          : 'bg-purple-950/50 text-purple-300 border-purple-500/50'
                      }`}
                    >
                      {isEs ? weekRegime.labelEs : weekRegime.labelEn}
                    </span>
                    <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-semibold bg-[var(--surface-2)] text-[var(--ink-secondary)] border border-[var(--line)] tabular-nums">
                      {weekRegime.g8HardCbBlocks}{' '}
                      {isEs ? 'Bloques Duros/BC' : 'Hard/CB Blocks'}
                    </span>
                    {weekRegime.g8CbBlocks > 0 && (
                      <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-semibold bg-purple-950/50 text-purple-300 border border-purple-500/40 tabular-nums">
                        {weekRegime.g8CbBlocks} {isEs ? 'BC' : 'CB'}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-[2px] text-[10px] font-semibold bg-[var(--surface-2)] text-[var(--ink-muted)] border border-[var(--line)] tabular-nums">
                      {isEs ? 'Sesgo Previo:' : 'Prior Bias:'} {weekRegime.priorWeightLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] font-sans leading-relaxed">
                    {isEs ? weekRegime.ruleEs : weekRegime.ruleEn}
                  </p>
                </div>
                <div className="text-[10px] text-[var(--ink-muted)] shrink-0 tabular-nums">
                  {weekRegime.abundantG8Count}/8 G8{' '}
                  {isEs ? 'en Abundancia' : 'in Abundance'} · {weekRegime.scarcityG8Count}/8{' '}
                  {isEs ? 'en Escasez' : 'in Scarcity'}
                </div>
              </div>

              {/* Per-Currency Scarcity / Abundance Clickable Strip */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--line)]">
                <span className="text-[9px] uppercase tracking-wider text-[var(--ink-muted)] mr-1">
                  {isEs ? 'POR DIVISA:' : 'BY CURRENCY:'}
                </span>
                {weekRegime.perCurrency.map((row) => {
                  const isActive = currencyFilter === row.ccy;
                  const isAbundant = row.regime === 'abundance';
                  return (
                    <button
                      key={row.ccy}
                      type="button"
                      onClick={() => setCurrencyFilter((prev) => (prev === row.ccy ? 'ALL' : row.ccy))}
                      title={
                        isAbundant
                          ? isEs
                            ? `${row.ccy}: Abundancia (${row.hardOrCbBlocks} bloque(s) Duro/BC, ${row.softCount} blando(s)) — aparcar antes del dato.`
                            : `${row.ccy}: Abundance (${row.hardOrCbBlocks} Hard/CB block(s), ${row.softCount} soft) — park before print.`
                          : isEs
                          ? `${row.ccy}: Escasez (0 Duros/BC, ${row.softCount} blando(s)) — manda el Sesgo Previo (×0.75).`
                          : `${row.ccy}: Scarcity (0 Hard/CB, ${row.softCount} soft) — lean on Prior Bias (×0.75).`
                      }
                      className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold uppercase tracking-wider border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                        isActive
                          ? 'ring-1 ring-[var(--ink)] bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                          : isAbundant
                          ? 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/40 hover:bg-[#F59E0B]/20'
                          : 'bg-sky-950/35 text-sky-300 border-sky-500/35 hover:bg-sky-950/60'
                      }`}
                    >
                      <span className="font-bold">{row.ccy}</span>
                      <span className="text-[9px] opacity-90">
                        {isAbundant
                          ? `${isEs ? 'ABUND.' : 'ABUND.'} (${row.hardOrCbBlocks})`
                          : isEs
                          ? 'ESCASEZ'
                          : 'SCARCITY'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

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

            {/* Sun - Fri Scheme Board */}
            <div
              className={`grid grid-cols-1 md:grid-cols-2 ${
                weekdayBuckets.weekdays.length === 6 ? 'lg:grid-cols-3 xl:grid-cols-6' : 'xl:grid-cols-5'
              } gap-4`}
            >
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
                            <div className="flex items-center gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded-[2px] text-[9px] font-bold border ${
                                  getTierBadgeStyle(ev.dataTier, isEs).className
                                }`}
                              >
                                {getTierBadgeStyle(ev.dataTier, isEs).label}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-[2px] text-[9px] font-semibold border ${getCategoryBadgeClass(
                                  ev.category
                                )}`}
                              >
                                {getCategoryLabel(ev.category, isEs)}
                              </span>
                            </div>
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
