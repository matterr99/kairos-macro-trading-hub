import { ConsensusEvent, Language } from '../types';
import { formatCanonicalFxPair, parseMacroNumber, parseTimeToMinutes } from './macroParsing';
import { evaluateCefSingleEvent, classifyCefDataTier, CefDataTier } from './cefEventEngine';
import { readStoredValuationTotals } from './valuationScoring';
import { G10_CENTRAL_BANK_CONFIGS } from './centralBankUtils';

/**
 * CME / Econoday weekly consensus-range import.
 * Input = JSON produced by scripts/cme-consensus-scraper.js
 */
export const CME_STORAGE_KEY = 'kairos_cme_consensus_v1';

interface RawCmeEvent {
  dateIso?: string;
  time?: string;
  country?: string;
  calendarEvent?: string;
  indicator?: string;
  consensus?: string;
  low?: string;
  high?: string;
  actual?: string;
  previous?: string;
  impact?: string;
}

export interface CmeImportResult {
  events: ConsensusEvent[];
  weekStart: string;
  generatedAt: string;
}

export interface ConsensusDayGroup {
  dayKey: string;
  sortOrder: string;
  fullLabel: string;
  shortLabel: string;
  events: ConsensusEvent[];
  beatCount: number;
  missCount: number;
}

const INVERSE_RE = /unemployment|jobless|claimant|claims/i;

const DAY_NAMES_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DAY_SHORT_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const DAY_NAMES_ES = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
const DAY_SHORT_ES = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];

const MONTH_NAMES_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTH_NAMES_ES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAY_NAMES_EN[dt.getUTCDay()]}, ${MONTH_NAMES_EN[m - 1]} ${String(d).padStart(2, '0')}, ${y}`;
}

export function formatConsensusDayMeta(
  dateIso: string,
  fallbackLabel: string,
  language: Language = 'en'
): { dayKey: string; sortOrder: string; fullLabel: string; shortLabel: string } {
  const isEs = language === 'es';
  const rawIso = String(dateIso || '').trim();
  const isoMatch = rawIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (!Number.isNaN(dt.getTime()) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dow = dt.getUTCDay();
      const dd = String(d).padStart(2, '0');
      const fullLabel = isEs
        ? `${DAY_NAMES_ES[dow]}, ${dd} ${MONTH_NAMES_ES[m - 1]} ${y}`
        : `${DAY_NAMES_EN[dow]}, ${MONTH_NAMES_EN[m - 1]} ${dd}, ${y}`;
      const shortLabel = isEs
        ? `${DAY_SHORT_ES[dow]} · ${dd} ${MONTH_NAMES_ES[m - 1]}`
        : `${DAY_SHORT_EN[dow]} · ${MONTH_NAMES_EN[m - 1]} ${dd}`;
      return {
        dayKey: rawIso,
        sortOrder: rawIso,
        fullLabel,
        shortLabel,
      };
    }
  }

  const rawText = String(fallbackLabel || rawIso || '—').trim();
  const norm = rawText
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  const weekdayPatterns: Array<{ re: RegExp; dow: number; slot: number }> = [
    { re: /^(MONDAY|MON|LUNES|LUN)\b/, dow: 1, slot: 1 },
    { re: /^(TUESDAY|TUES|TUE|MARTES)\b/, dow: 2, slot: 2 },
    { re: /^(WEDNESDAY|WED|MIERCOLES|MIE)\b/, dow: 3, slot: 3 },
    { re: /^(THURSDAY|THURS|THUR|THU|JUEVES|JUE)\b/, dow: 4, slot: 4 },
    { re: /^(FRIDAY|FRI|VIERNES|VIE)\b/, dow: 5, slot: 5 },
    { re: /^(SATURDAY|SAT|SABADO|SAB)\b/, dow: 6, slot: 6 },
    { re: /^(SUNDAY|SUN|DOMINGO|DOM)\b/, dow: 0, slot: 7 },
  ];

  for (const wp of weekdayPatterns) {
    if (wp.re.test(norm)) {
      const rest = rawText.includes(',') ? rawText.split(',').slice(1).join(',').trim().toUpperCase() : '';
      const dayName = isEs ? DAY_NAMES_ES[wp.dow] : DAY_NAMES_EN[wp.dow];
      const shortName = isEs ? DAY_SHORT_ES[wp.dow] : DAY_SHORT_EN[wp.dow];
      return {
        dayKey: rawIso || rawText,
        sortOrder: `0000-00-0${wp.slot}_${rawText}`,
        fullLabel: rest ? `${dayName}, ${rest}` : dayName,
        shortLabel: rest ? `${shortName} · ${rest.replace(/,?\s*\d{4}$/, '')}` : shortName,
      };
    }
  }

  const fallbackUpper = rawText.toUpperCase();
  return {
    dayKey: rawIso || fallbackUpper || 'UNDATED',
    sortOrder: `9999-99-99_${fallbackUpper}`,
    fullLabel: fallbackUpper || (isEs ? 'SIN FECHA' : 'UNDATED'),
    shortLabel: fallbackUpper || '—',
  };
}

export function groupConsensusEventsByDay(
  events: ConsensusEvent[],
  language: Language = 'en',
  descendingDays: boolean = false
): ConsensusDayGroup[] {
  const bucketMap = new Map<string, ConsensusDayGroup>();

  for (const ev of events) {
    const meta = formatConsensusDayMeta(ev.dateIso, ev.dayLabel, language);
    let group = bucketMap.get(meta.dayKey);
    if (!group) {
      group = {
        dayKey: meta.dayKey,
        sortOrder: meta.sortOrder,
        fullLabel: meta.fullLabel,
        shortLabel: meta.shortLabel,
        events: [],
        beatCount: 0,
        missCount: 0,
      };
      bucketMap.set(meta.dayKey, group);
    }
    group.events.push(ev);
    if (ev.status === 'green') group.beatCount++;
    else if (ev.status === 'red') group.missCount++;
  }

  const groups = Array.from(bucketMap.values());
  groups.forEach((g) => {
    g.events.sort(
      (a, b) =>
        parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time) ||
        a.country.localeCompare(b.country) ||
        a.indicator.localeCompare(b.indicator)
    );
  });

  groups.sort((a, b) =>
    descendingDays
      ? b.sortOrder.localeCompare(a.sortOrder)
      : a.sortOrder.localeCompare(b.sortOrder)
  );

  return groups;
}

function evaluate(
  actual: string,
  consensus: string,
  inverse: boolean,
  indicatorName?: string
): 'none' | 'green' | 'red' {
  const a = parseMacroNumber(actual);
  const c = parseMacroNumber(consensus);
  if (a === null || c === null) return 'none';
  if (indicatorName) {
    const cef = evaluateCefSingleEvent({
      event: indicatorName,
      actual,
      forecast: consensus,
    });
    if (cef.score > 0) return 'green';
    if (cef.score < 0) return 'red';
    return 'none';
  }
  if (Math.abs(a - c) <= Math.max(1e-6, Math.abs(c) * 1e-6)) return 'none';
  const better = inverse ? a < c : a > c;
  return better ? 'green' : 'red';
}

export function parseCmeConsensusJson(text: string): CmeImportResult {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Not valid JSON. Paste the full content of the cme_consensus_*.json file.');
  }
  const raw: RawCmeEvent[] = Array.isArray(data) ? data : data && Array.isArray(data.events) ? data.events : [];
  if (!raw.length) throw new Error('No events found in the JSON (expected an "events" array).');

  const events: ConsensusEvent[] = [];
  raw.forEach((r, i) => {
    if (!r.dateIso || !r.indicator || !r.low || !r.high) return;
    const cleanIso = String(r.dateIso).trim().slice(0, 10);
    const evName = String(r.calendarEvent || '').replace(/^[A-Z]{2,3}:\s*/, '').trim();
    const indicator =
      evName && evName.toLowerCase() !== r.indicator.toLowerCase() ? `${evName} · ${r.indicator}` : r.indicator;
    const inverse = INVERSE_RE.test(indicator);
    const actual = (r.actual || '').trim();

    const aN = parseMacroNumber(actual);
    const lowN = parseMacroNumber(r.low);
    const highN = parseMacroNumber(r.high);
    let rangeFlag: ConsensusEvent['rangeFlag'];
    if (aN !== null && lowN !== null && highN !== null && highN > lowN) {
      if (aN > highN) rangeFlag = 'above';
      else if (aN < lowN) rangeFlag = 'below';
    }

    events.push({
      id: `cme_${cleanIso}_${r.country || 'XX'}_${i}`,
      time: r.time || '',
      country: r.country || '',
      indicator,
      consensus: r.consensus || '-',
      range: `${r.low} to ${r.high}`,
      prior: r.previous || '-',
      status: evaluate(actual, r.consensus || '', inverse, indicator),
      dateIso: cleanIso,
      dayLabel: dayLabel(cleanIso),
      source: 'cme',
      actual: actual || undefined,
      impact: r.impact as ConsensusEvent['impact'],
      rangeFlag,
    });
  });

  if (!events.length) throw new Error('The JSON has events, but none with a consensus range (low/high).');

  events.sort(
    (a, b) => a.dateIso.localeCompare(b.dateIso) || parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time)
  );

  return {
    events,
    weekStart: String(data?.weekStart || events[0].dateIso),
    generatedAt: String(data?.generatedAt || ''),
  };
}

export function loadCmeEvents(): ConsensusEvent[] {
  try {
    const saved = localStorage.getItem(CME_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCmeEvents(events: ConsensusEvent[]): void {
  try {
    if (!events.length) localStorage.removeItem(CME_STORAGE_KEY);
    else localStorage.setItem(CME_STORAGE_KEY, JSON.stringify(events));
  } catch {
    /* storage unavailable */
  }
}

// --- L.E. (Límites de Expectación) News Trading Engine (Classes 25–27) ---

export interface LeRangeAnalysis {
  low: number | null;
  high: number | null;
  consensus: number | null;
  actual: number | null;
  lowRaw: string;
  highRaw: string;
  rangeWidth: number | null;
  isInverse: boolean;
  bullishTrigger: string;
  bearishTrigger: string;
  verdict:
    | 'pending'
    | 'inside_range'
    | 'bullish_le'
    | 'extreme_bullish_le'
    | 'bearish_le'
    | 'extreme_bearish_le';
  rangeMultiple: number | null;
  positionPct: number | null;
  dataTier: CefDataTier;
  touchedEdgeOnly: boolean;
}

export interface LeCounterpartySuggestion {
  pair: string;
  base: string;
  quote: string;
  counterparty: string;
  tradeDirection: 'buy' | 'sell';
  score: number;
  reasonEn: string;
  reasonEs: string;
}

export function normalizeLeCurrency(raw: string): string {
  const s = String(raw || '').trim().toUpperCase();
  const map: Record<string, string> = {
    US: 'USD',
    USA: 'USD',
    USD: 'USD',
    EU: 'EUR',
    EZ: 'EUR',
    EMU: 'EUR',
    DE: 'EUR',
    GER: 'EUR',
    EUR: 'EUR',
    UK: 'GBP',
    GB: 'GBP',
    GBR: 'GBP',
    GBP: 'GBP',
    JP: 'JPY',
    JPN: 'JPY',
    JPY: 'JPY',
    CA: 'CAD',
    CAN: 'CAD',
    CAD: 'CAD',
    AU: 'AUD',
    AUS: 'AUD',
    AUD: 'AUD',
    NZ: 'NZD',
    NZL: 'NZD',
    NZD: 'NZD',
    CH: 'CHF',
    CHE: 'CHF',
    CHF: 'CHF',
  };
  return map[s] || s;
}

export function parseRangeBounds(rangeStr: string): {
  low: number | null;
  high: number | null;
  lowRaw: string;
  highRaw: string;
} {
  const raw = String(rangeStr || '').trim();
  if (!raw || raw === '—' || raw === '-') {
    return { low: null, high: null, lowRaw: '', highRaw: '' };
  }
  const parts = raw.split(/\s+to\s+|\s+a\s+|\s+[-–—]\s+/i);
  if (parts.length < 2) {
    return { low: null, high: null, lowRaw: '', highRaw: '' };
  }
  const lowRaw = parts[0].trim();
  const highRaw = parts[1].trim();
  return {
    low: parseMacroNumber(lowRaw),
    high: parseMacroNumber(highRaw),
    lowRaw,
    highRaw,
  };
}

export function analyzeLeEvent(params: {
  indicator: string;
  range?: string;
  low?: string;
  high?: string;
  consensus?: string;
  actual?: string;
}): LeRangeAnalysis {
  const isInverse = INVERSE_RE.test(params.indicator || '');
  const dataTier = classifyCefDataTier(params.indicator || '');
  const isHardOrCb = dataTier === 'hard' || dataTier === 'cb_king';
  const parsedRange = parseRangeBounds(params.range || '');

  const lowRaw = (params.low !== undefined ? params.low : parsedRange.lowRaw).trim();
  const highRaw = (params.high !== undefined ? params.high : parsedRange.highRaw).trim();
  const low = parseMacroNumber(lowRaw);
  const high = parseMacroNumber(highRaw);
  const consensus = parseMacroNumber(params.consensus || '');
  const actual = parseMacroNumber(params.actual || '');

  const hasValidRange = low !== null && high !== null && high >= low;
  const rangeWidth = hasValidRange ? parseFloat((high! - low!).toFixed(4)) : null;

  const bullishTrigger = hasValidRange
    ? isInverse
      ? `< ${lowRaw || low}`
      : `> ${highRaw || high}`
    : '—';
  const bearishTrigger = hasValidRange
    ? isInverse
      ? `> ${highRaw || high}`
      : `< ${lowRaw || low}`
    : '—';

  if (!hasValidRange || actual === null) {
    return {
      low,
      high,
      consensus,
      actual,
      lowRaw,
      highRaw,
      rangeWidth,
      isInverse,
      bullishTrigger,
      bearishTrigger,
      verdict: 'pending',
      rangeMultiple: null,
      positionPct: null,
      dataTier,
      touchedEdgeOnly: false,
    };
  }

  let positionPct: number | null = null;
  if (rangeWidth !== null && rangeWidth > 0) {
    const rawPct = ((actual - low!) / rangeWidth) * 100;
    positionPct = Math.max(-25, Math.min(125, Math.round(rawPct)));
  } else {
    positionPct = actual > high! ? 125 : actual < low! ? -25 : 50;
  }

  const strictlyAbove = actual > high!;
  const strictlyBelow = actual < low!;
  const canTouchEdge = rangeWidth !== null && rangeWidth > 0;
  const touchedHigh = canTouchEdge && actual === high! && (consensus === null || high! > consensus);
  const touchedLow = canTouchEdge && actual === low! && (consensus === null || low! < consensus);

  // Finanstrading Classes 25-26: Hard Data / CB touching the L.E. edge away from consensus is actionable; Soft Data must break strictly outside
  const brokeAbove = strictlyAbove || (isHardOrCb && touchedHigh);
  const brokeBelow = strictlyBelow || (isHardOrCb && touchedLow);

  if (!brokeAbove && !brokeBelow) {
    return {
      low,
      high,
      consensus,
      actual,
      lowRaw,
      highRaw,
      rangeWidth,
      isInverse,
      bullishTrigger,
      bearishTrigger,
      verdict: 'inside_range',
      rangeMultiple: 0,
      positionPct,
      dataTier,
      touchedEdgeOnly: !isHardOrCb && (touchedHigh || touchedLow),
    };
  }

  const distanceOutside = brokeAbove ? Math.max(0, actual - high!) : Math.max(0, low! - actual);
  const rangeMultiple =
    rangeWidth !== null && rangeWidth > 0
      ? parseFloat((distanceOutside / rangeWidth).toFixed(2))
      : 1.0;

  const isBullish = isInverse ? brokeBelow : brokeAbove;
  const isExtreme = rangeMultiple >= 0.5;

  const verdict: LeRangeAnalysis['verdict'] = isBullish
    ? isExtreme
      ? 'extreme_bullish_le'
      : 'bullish_le'
    : isExtreme
    ? 'extreme_bearish_le'
    : 'bearish_le';

  return {
    low,
    high,
    consensus,
    actual,
    lowRaw,
    highRaw,
    rangeWidth,
    isInverse,
    bullishTrigger,
    bearishTrigger,
    verdict,
    rangeMultiple,
    positionPct,
    dataTier,
    touchedEdgeOnly: isHardOrCb && !strictlyAbove && !strictlyBelow,
  };
}

const G8_LIST = ['EUR', 'GBP', 'AUD', 'NZD', 'USD', 'CAD', 'CHF', 'JPY'] as const;

export function recommendLeCounterparties(
  eventCurrency: string,
  eventDirection: 'bullish' | 'bearish'
): LeCounterpartySuggestion[] {
  const ccy = normalizeLeCurrency(eventCurrency);
  if (!G8_LIST.includes(ccy as (typeof G8_LIST)[number])) return [];

  const valTotals = readStoredValuationTotals();

  let cbMap: Record<string, { latestRate?: number; policyStance?: { score?: number; label?: string } }> = {};
  try {
    const raw = localStorage.getItem('kairos_cb_live_rates_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      const data = parsed?.data || parsed;
      if (data && typeof data === 'object') {
        Object.values(data).forEach((item: any) => {
          if (item?.currency) cbMap[String(item.currency).toUpperCase()] = item;
        });
      }
    }
  } catch {
    /* ignore */
  }

  const candidates = G8_LIST.filter((other) => other !== ccy).map((other) => {
    const val = typeof valTotals[other] === 'number' ? valTotals[other] : 0;
    const cfg = G10_CENTRAL_BANK_CONFIGS.find((c) => c.currency === other);
    const cb = cbMap[other];
    const rate = typeof cb?.latestRate === 'number' ? cb.latestRate : cfg?.fallbackRate ?? 0;
    const stanceScore = typeof cb?.policyStance?.score === 'number' ? cb.policyStance.score : 0;
    // Higher composite = stronger / more hawkish currency
    const strengthScore = parseFloat((val + stanceScore * 3 + rate * 0.5).toFixed(1));
    return { other, val, rate, stanceScore, strengthScore };
  });

  // If event is BULLISH (buy ccy), pair against WEAKEST counterparties (lowest strengthScore)
  // If event is BEARISH (sell ccy), pair against STRONGEST counterparties (highest strengthScore)
  candidates.sort((a, b) =>
    eventDirection === 'bullish'
      ? a.strengthScore - b.strengthScore
      : b.strengthScore - a.strengthScore
  );

  return candidates.slice(0, 2).map((cand) => {
    const formatted = formatCanonicalFxPair(ccy, cand.other).pair;
    const [base, quote] = formatted.split('/');
    const ccyIsBase = base === ccy;
    const tradeDirection: 'buy' | 'sell' =
      eventDirection === 'bullish'
        ? ccyIsBase
          ? 'buy'
          : 'sell'
        : ccyIsBase
        ? 'sell'
        : 'buy';

    const valSign = cand.val > 0 ? `+${cand.val}` : `${cand.val}`;
    const reasonEn =
      eventDirection === 'bullish'
        ? `Weakest counterparty (${cand.other}: Val ${valSign} · Rate ${cand.rate.toFixed(2)}%)`
        : `Strongest counterparty (${cand.other}: Val ${valSign} · Rate ${cand.rate.toFixed(2)}%)`;
    const reasonEs =
      eventDirection === 'bullish'
        ? `Contraparte más débil (${cand.other}: Val ${valSign} · Tasa ${cand.rate.toFixed(2)}%)`
        : `Contraparte más fuerte (${cand.other}: Val ${valSign} · Tasa ${cand.rate.toFixed(2)}%)`;

    return {
      pair: formatted,
      base,
      quote,
      counterparty: cand.other,
      tradeDirection,
      score: cand.strengthScore,
      reasonEn,
      reasonEs,
    };
  });
}
