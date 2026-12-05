import { ConsensusEvent } from '../types';
import { parseMacroNumber } from './macroParsing';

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

const INVERSE_RE = /unemployment|jobless|claimant|claims/i;

const DAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAY_NAMES[dt.getUTCDay()]}, ${MONTH_NAMES[m - 1]} ${String(d).padStart(2, '0')}, ${y}`;
}

/** "09:30 AM CT" → minutes since midnight (for sorting) */
function timeToMinutes(t: string): number {
  const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return 0;
  let h = parseInt(m[1], 10) % 12;
  if ((m[3] || '').toUpperCase() === 'PM') h += 12;
  return h * 60 + parseInt(m[2], 10);
}

function evaluate(
  actual: string,
  consensus: string,
  inverse: boolean
): 'none' | 'green' | 'red' {
  const a = parseMacroNumber(actual);
  const c = parseMacroNumber(consensus);
  if (a === null || c === null) return 'none';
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
      id: `cme_${r.dateIso}_${r.country || 'XX'}_${i}`,
      time: r.time || '',
      country: r.country || '',
      indicator,
      consensus: r.consensus || '-',
      range: `${r.low} to ${r.high}`,
      prior: r.previous || '-',
      status: evaluate(actual, r.consensus || '', inverse),
      dateIso: r.dateIso,
      dayLabel: dayLabel(r.dateIso),
      source: 'cme',
      actual: actual || undefined,
      impact: r.impact as ConsensusEvent['impact'],
      rangeFlag,
    });
  });

  if (!events.length) throw new Error('The JSON has events, but none with a consensus range (low/high).');

  events.sort(
    (a, b) => a.dateIso.localeCompare(b.dateIso) || timeToMinutes(a.time) - timeToMinutes(b.time)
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
