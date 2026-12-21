import { ConsensusEvent, Language } from '../types';
import { parseMacroNumber, parseTimeToMinutes } from './macroParsing';
import { evaluateCefSingleEvent } from './cefEventEngine';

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
