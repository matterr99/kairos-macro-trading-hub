import { Language } from '../types';
import { translateMacroEvent } from './eventTranslator';
import { CefDataTier, classifyCefDataTier } from './cefEventEngine';

export const CALENDAR_STORAGE_KEY = 'kairos_macro_engine_state_v16';

export type CalendarWeekScope = 'current' | 'previous' | 'both';
export type QuantEventBias = 'very_bullish' | 'bullish' | 'bearish' | 'very_bearish' | 'none';

export interface PendingTier1Event {
  ccy: string;
  day: string;
  time: string;
  event: string;
  tier: 'cb_king' | 'hard';
}

export interface PendingDirectionalSoftEvent {
  ccy: string;
  day: string;
  time: string;
  event: string;
  minutesUntil: number | null;
  isImminent: boolean;
}

export interface QuantCalendarEventItem {
  type: string;
  bias: QuantEventBias;
  note: string;
  week: 'current' | 'previous';
  score: number;
  tier: CefDataTier;
  rawLabel: string;
}

export interface CurrencyCalendarSummary {
  events: QuantCalendarEventItem[];
  totalScore: number;
  prevScore: number;
  currScore: number;
  pendingTier1: PendingTier1Event[];
  pendingDirectionalSoft: PendingDirectionalSoftEvent[];
  hasCurrentHardOrCb: boolean;
  hasCalendarData: boolean;
}

export function computeWeightedEventScore(
  rawScore: number,
  tier: CefDataTier,
  week: 'current' | 'previous',
  weekRegime: 'scarcity' | 'abundance'
): number {
  if (!rawScore) return 0;
  const tierMult =
    tier === 'cb_king'
      ? 1.5
      : tier === 'hard'
      ? 1.25
      : Math.abs(rawScore) >= 2
      ? 0.75
      : 0.5;
  const weekMult = week === 'current' ? 1.0 : weekRegime === 'scarcity' ? 0.75 : 0.35;
  return parseFloat((rawScore * tierMult * weekMult).toFixed(1));
}

export function formatWeightedScore(val: number): string {
  const rounded = parseFloat((val || 0).toFixed(1));
  if (rounded === 0) return '0';
  const sign = rounded > 0 ? '+' : '';
  return Number.isInteger(rounded) ? `${sign}${rounded}` : `${sign}${rounded.toFixed(1)}`;
}

interface RawCalendarEvent {
  ccy?: string;
  event?: string;
  actual?: string;
  forecast?: string;
  previous?: string;
  time?: string;
}

interface RawCategoryScore {
  ccy?: string;
  score?: number;
  title?: string;
  eventsSummary?: string;
}

interface RawPrevBreakdownItem {
  label?: string;
  score?: number;
}

interface RawMacroHubState {
  daysData?: Record<string, RawCalendarEvent[]>;
  categoryScores?: Record<string, RawCategoryScore>;
  matrixPrev?: Record<string, number>;
  matrixPrevBreakdown?: Record<string, RawPrevBreakdownItem[]>;
}

export function scoreToQuantBias(score: number): QuantEventBias {
  if (score >= 2) return 'very_bullish';
  if (score === 1) return 'bullish';
  if (score === -1) return 'bearish';
  if (score <= -2) return 'very_bearish';
  return 'none';
}

function normalizeLabel(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function includesAny(text: string, patterns: string[]): boolean {
  return patterns.some((p) => text.includes(p));
}

export function mapCalendarLabelToQuantEventType(rawLabel: string): string {
  const norm = normalizeLabel(rawLabel || '');
  if (!norm) return 'none';

  // 1. Central Banks (specific -> general)
  if (includesAny(norm, ['minutes', 'actas', 'summary of opinions', 'summary of deliberations', 'deliberations'])) {
    return 'Central Bank';
  }
  if (includesAny(norm, ['monetary policy report', 'economic projections', 'dot plot', 'outlook report', 'monetary policy assessment', 'proyecciones', 'informe de politica monetaria'])) {
    return 'Monetary Policy Report';
  }
  if (includesAny(norm, ['speaks', 'speech', 'testimony', 'discurso', 'comparecencia', 'jackson hole'])) {
    return 'CB Speech';
  }
  if (includesAny(norm, ['interest rate', 'rate decision', 'deposit facility', 'monetary policy', 'rate statement', 'fomc', 'press conference', 'cash rate', 'overnight rate', 'policy rate', 'bank rate', 'mpc vote', 'tasas de interes', 'tipos de interes', 'rueda de prensa', 'decision de tasas'])) {
    return 'CB Press';
  }

  // 2. Inflation & Prices
  if (includesAny(norm, ['food price', 'fpi', 'precios de los alimentos'])) {
    return 'Food Prices';
  }
  if (includesAny(norm, ['inflation expectations', 'expectativas de inflacion'])) {
    return 'Inflation Expectations';
  }
  if (includesAny(norm, ['ppi', 'producer price', 'cgpi', 'corporate goods price', 'ippi', 'rmpi', 'ipp'])) {
    return 'PPI';
  }
  if (includesAny(norm, ['cpi', 'hicp', 'pce', 'ipc', 'trimmed mean', 'weighted mean', 'inflation', 'inflacion'])) {
    return 'Inflation';
  }

  // 3. Labor Market & Earnings
  if (includesAny(norm, ['adp'])) {
    return 'ADP Employment';
  }
  if (includesAny(norm, ['jolts', 'job openings', 'ofertas de empleo'])) {
    return 'JOLTS';
  }
  if (includesAny(norm, ['claimant count'])) {
    return 'Claimant Count';
  }
  if (includesAny(norm, ['jobless claims', 'continuing jobless', 'solicitudes de desempleo', 'peticiones'])) {
    return 'Jobless Claims';
  }
  if (includesAny(norm, ['labour productivity', 'labor productivity', 'productividad laboral', 'employment cost', 'eci'])) {
    return 'Labor Productivity';
  }
  if (includesAny(norm, ['average earnings', 'average hourly earnings', 'hourly wages', 'wage price', 'wpi', 'cash earnings', 'wage income', 'wage growth', 'negotiated wage', 'labor cost', 'labour cost', 'salarios', 'ingresos medios', 'ingresos salariales'])) {
    return 'Average Earnings';
  }
  if (includesAny(norm, ['nfp', 'nonfarm', 'non-farm', 'unemployment', 'employment change', 'net employment', 'net change in employment', 'filled jobs', 'mei jobs', 'desempleo', 'empleo', 'nominas'])) {
    return 'Employment';
  }

  // 4. Economic Activity & Commodities
  if (includesAny(norm, ['gdt', 'dairy', 'lacteo'])) {
    return 'GDT Dairy';
  }
  if (includesAny(norm, ['crude oil', 'eia', 'petroleo'])) {
    return 'Crude Oil Inventories';
  }
  if (includesAny(norm, ['total social financing', 'aggregate financing', 'new yuan loans', 'new loans', 'loan prime rate', 'lpr', 'tsf'])) {
    return 'China Credit / Loans';
  }
  if (includesAny(norm, ['durable goods', 'bienes duraderos', 'factory orders', 'pedidos de fabrica', 'machinery orders', 'capex', 'philly fed', 'empire state'])) {
    return 'Durable Goods';
  }
  if (includesAny(norm, ['new home sales', 'existing home sales', 'housing starts', 'building approvals', 'building consents', 'halifax house', 'nationwide hpi', 'home loans', 'mortgage approvals'])) {
    return 'Housing';
  }
  if (includesAny(norm, ['building permits', 'permisos de construccion'])) {
    return 'Building Permits';
  }
  if (includesAny(norm, ['trade balance', 'goods trade', 'exports', 'imports', 'balanza comercial', 'exportaciones', 'importaciones'])) {
    return 'Trade Balance';
  }
  if (includesAny(norm, ['industrial production', 'manufacturing production', 'produccion industrial'])) {
    return 'Industrial Production';
  }
  if (includesAny(norm, ['household spending', 'personal spending', 'personal income', 'electronic card', 'card transactions', 'card retail', 'gasto de los hogares', 'gasto personal'])) {
    return 'Household Spending';
  }
  if (includesAny(norm, ['retail sales', 'ventas minoristas'])) {
    return 'Retail Sales';
  }
  if (includesAny(norm, ['ifo', 'zew', 'tankan', 'nab', 'anz', 'cfib', 'kof', 'boc business', 'business confidence', 'business climate', 'confianza empresarial', 'clima empresarial', 'barometro'])) {
    return 'Business Confidence';
  }
  if (includesAny(norm, ['consumer confidence', 'consumer sentiment', 'michigan', 'u-mich', 'westpac', 'gfk', 'seco', 'consumer survey', 'household confidence', 'confianza del consumidor', 'sentimiento'])) {
    return 'Consumer Sentiment';
  }
  if (includesAny(norm, ['pmi', 'ism', 'hcob', 'jibun', 'judo', 'ivey', 'procure', 'svme', 'busnz', 'business nz', 'businessnz', 'performance of services', 'caixin'])) {
    return 'PMIs';
  }
  if (includesAny(norm, ['gdp', 'gdpnow', 'jcer', 'pib'])) {
    return 'GDP';
  }

  // 5. Risk, Geopolitics & Fiscal
  if (includesAny(norm, ['geopolit', 'war', 'tariff', 'arancel'])) {
    return 'Geopolitics';
  }
  if (includesAny(norm, ['budget', 'autumn', 'spring statement', 'fiscal', 'bond', 'yield', 'debt', 'deuda'])) {
    return 'Fiscal / Bond Yields';
  }

  return 'none';
}

function cleanEventLabel(rawLabel: string, ccy: string): string {
  return rawLabel
    .replace(new RegExp(`^${ccy}\\s*-\\s*`, 'i'), '')
    .replace(new RegExp(`\\s*\\(${ccy}\\)$`, 'i'), '')
    .trim();
}

function findActualForecastSnippet(
  daysData: Record<string, RawCalendarEvent[]> | undefined,
  ccy: string,
  summaryText: string,
  isEs: boolean
): string {
  if (!daysData || !summaryText) return '';
  const summaryNorm = normalizeLabel(summaryText);
  if (!summaryNorm) return '';

  const allEvents = Object.values(daysData).flat();
  for (const ev of allEvents) {
    if (!ev || String(ev.ccy || '').toUpperCase().trim() !== ccy) continue;
    const evName = String(ev.event || '').trim();
    if (!evName) continue;
    const evNorm = normalizeLabel(evName);
    if (!summaryNorm.includes(evNorm) && !evNorm.includes(summaryNorm)) continue;

    const act = String(ev.actual ?? '').trim();
    const fcst = String(ev.forecast ?? '').trim();
    const isEmptyVal = (v: string) => !v || v === '—' || v === '-' || v === '--';
    if (!isEmptyVal(act)) {
      const fcstLabel = isEs ? 'Prev' : 'Fcst';
      return !isEmptyVal(fcst) ? ` (Act: ${act} | ${fcstLabel}: ${fcst})` : ` (Act: ${act})`;
    }
  }
  return '';
}

export function localizeCalendarNote(note: string, language: Language): string {
  if (!note) return note;
  const match = note.match(/^\[(Prev|Ant|Curr|Act)\]\s*(.*)$/i);
  if (!match) return note;

  const isEs = language === 'es';
  const rawTag = match[1].toLowerCase();
  const isPrev = rawTag === 'prev' || rawTag === 'ant';
  const nextPrefix = isPrev ? (isEs ? '[Ant]' : '[Prev]') : (isEs ? '[Act]' : '[Curr]');
  const rest = match[2] || '';

  // Preserve trailing (Act: ... | Fcst/Prev: ...) reading snippet if present
  const snippetMatch = rest.match(/^(.*?)(\s*\(Act:[^)]*\))$/);
  const body = snippetMatch ? snippetMatch[1] : rest;
  let snippet = snippetMatch ? snippetMatch[2] : '';

  if (snippet) {
    snippet = isEs
      ? snippet.replace(/\|\s*Fcst:/g, '| Prev:')
      : snippet.replace(/\|\s*Prev:/g, '| Fcst:');
  }

  const localizedBody = isEs
    ? body
        .split(' / ')
        .map((part) => translateMacroEvent(part.trim(), 'es'))
        .join(' / ')
    : body;

  return `${nextPrefix} ${localizedBody}${snippet}`;
}

function splitScoreIntoChunks(score: number): number[] {
  const sign = score >= 0 ? 1 : -1;
  let remaining = Math.abs(Math.round(score));
  const chunks: number[] = [];
  while (remaining >= 2) {
    chunks.push(sign * 2);
    remaining -= 2;
  }
  if (remaining === 1) {
    chunks.push(sign * 1);
  }
  return chunks;
}

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 1, january: 1, ene: 1, enero: 1,
  feb: 2, february: 2, febrero: 2,
  mar: 3, march: 3, marzo: 3,
  apr: 4, april: 4, abr: 4, abril: 4,
  may: 5, mayo: 5,
  jun: 6, june: 6, junio: 6,
  jul: 7, july: 7, julio: 7,
  aug: 8, august: 8, ago: 8, agosto: 8,
  sep: 9, sept: 9, september: 9, septiembre: 9,
  oct: 10, october: 10, octubre: 10,
  nov: 11, november: 11, noviembre: 11,
  dec: 12, december: 12, dic: 12, diciembre: 12,
};

function parseDayKeyToIsoDate(dayKey: string): string | null {
  const raw = String(dayKey || '').trim();
  if (!raw) return null;

  const isoMatch = raw.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const norm = normalizeLabel(raw);

  // English style: "sunday, december 27, 2026" or "dec 27 2026"
  const enMatch = norm.match(/\b([a-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (enMatch && MONTH_INDEX_MAP[enMatch[1]]) {
    const m = String(MONTH_INDEX_MAP[enMatch[1]]).padStart(2, '0');
    const d = String(parseInt(enMatch[2], 10)).padStart(2, '0');
    return `${enMatch[3]}-${m}-${d}`;
  }

  // Spanish style: "domingo, 27 de diciembre de 2026" or "27 dic 2026"
  const esMatch = norm.match(/\b(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+)?(\d{4})\b/);
  if (esMatch && MONTH_INDEX_MAP[esMatch[2]]) {
    const m = String(MONTH_INDEX_MAP[esMatch[2]]).padStart(2, '0');
    const d = String(parseInt(esMatch[1], 10)).padStart(2, '0');
    return `${esMatch[3]}-${m}-${d}`;
  }

  return null;
}

function parseDayWeekdayIndex(dayKey: string): number | null {
  const norm = normalizeLabel(dayKey);
  if (norm.includes('sunday') || norm.includes('domingo')) return 0;
  if (norm.includes('monday') || norm.includes('lunes')) return 1;
  if (norm.includes('tuesday') || norm.includes('martes')) return 2;
  if (norm.includes('wednesday') || norm.includes('miercoles')) return 3;
  if (norm.includes('thursday') || norm.includes('jueves')) return 4;
  if (norm.includes('friday') || norm.includes('viernes')) return 5;
  if (norm.includes('saturday') || norm.includes('sabado')) return 6;

  const iso = parseDayKeyToIsoDate(dayKey);
  if (iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (!Number.isNaN(dt.getTime())) {
      return dt.getUTCDay(); // 0=Sun..6=Sat
    }
  }
  return null;
}

function getNyNowClock(): { weekdayIdx: number; minutesOfDay: number; todayIso: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const wd = parts.find((p) => p.type === 'weekday')?.value ?? '';
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return {
      weekdayIdx: map[wd] ?? 0,
      minutesOfDay: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
      todayIso: year && month && day ? `${year}-${month}-${day}` : '',
    };
  } catch {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return {
      weekdayIdx: d.getDay(),
      minutesOfDay: d.getHours() * 60 + d.getMinutes(),
      todayIso: `${y}-${m}-${day}`,
    };
  }
}

function getNyTodayWeekdayIndex(): number {
  return getNyNowClock().weekdayIdx;
}

function parseEventTimeToMinutes(rawTime: string): number | null {
  const s = String(rawTime || '').trim();
  if (!s || /all\s*day|tentative|^[—-]+$/i.test(s)) return null;

  const ampm = s.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (ampm) {
    let h = parseInt(ampm[1], 10);
    const m = parseInt(ampm[2], 10);
    const meridiem = ampm[3].toLowerCase();
    if (h < 1 || h > 12 || m < 0 || m > 59) return null;
    if (meridiem === 'am') {
      h = h === 12 ? 0 : h;
    } else {
      h = h === 12 ? 12 : h + 12;
    }
    return h * 60 + m;
  }

  const h24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    const h = parseInt(h24[1], 10);
    const m = parseInt(h24[2], 10);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  return null;
}

const DIRECTIONAL_SOFT_PATTERNS = [
  'ism',
  'pmi',
  'retail sales',
  'jolts',
  'job openings',
  'jobless claims',
  'ppi',
  'producer price',
  'zew',
  'ifo',
  'tankan',
  'nab',
  'anz',
  'cfib',
  'kof',
  'consumer confidence',
  'consumer sentiment',
  'michigan',
  'westpac',
  'gfk',
  'business confidence',
  'business climate',
  'durable goods',
  'factory orders',
  'industrial production',
  'manufacturing production',
  'household spending',
  'personal spending',
  'trade balance',
  'gdt',
  'dairy',
  'building permits',
  'housing starts',
  'home sales',
  'adp',
];

function isDirectionalSoftEvent(eventName: string, ccy: string): boolean {
  if (classifyCefDataTier(eventName) !== 'soft') return false;
  const lower = normalizeLabel(eventName);
  if (
    lower.includes('participation rate') ||
    lower.includes('u6') ||
    lower.includes('private nonfarm') ||
    lower.includes('gdpnow')
  ) {
    return false;
  }
  if (ccy === 'EUR' && lower.includes('pmi') && lower.includes('final')) {
    return false;
  }
  return includesAny(lower, DIRECTIONAL_SOFT_PATTERNS);
}

export function readPendingDirectionalSoftEvents(currency: string): PendingDirectionalSoftEvent[] {
  const ccy = currency.toUpperCase().trim();
  if (!ccy || typeof localStorage === 'undefined') return [];

  const { weekdayIdx: todayIdx, minutesOfDay: nowMins, todayIso } = getNyNowClock();
  if (todayIdx === 6) return [];

  let parsed: RawMacroHubState | null = null;
  try {
    const raw = localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (!raw) return [];
    parsed = JSON.parse(raw) as RawMacroHubState;
  } catch {
    return [];
  }

  const daysData = parsed?.daysData;
  if (!daysData || typeof daysData !== 'object') return [];

  const seen = new Set<string>();
  const results: PendingDirectionalSoftEvent[] = [];

  for (const [dayKey, rows] of Object.entries(daysData)) {
    if (!Array.isArray(rows)) continue;
    const dayIso = parseDayKeyToIsoDate(dayKey);
    const dayIdx = parseDayWeekdayIndex(dayKey);
    const isToday = dayIso !== null && todayIso ? dayIso === todayIso : dayIdx === todayIdx;
    if (!isToday) continue;

    for (const ev of rows) {
      if (!ev || String(ev.ccy || '').toUpperCase().trim() !== ccy) continue;
      const evName = String(ev.event || '').trim();
      if (!evName) continue;

      const act = String(ev.actual ?? '').trim();
      const isEmptyAct = !act || act === '—' || act === '-' || act === '--' || act.toLowerCase() === 'n/a';
      if (!isEmptyAct) continue;

      if (!isDirectionalSoftEvent(evName, ccy)) continue;

      const time = String(ev.time || '').trim();
      const lower = normalizeLabel(evName);
      const dedupeKey = `${dayKey}|${time}|${lower}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const eventMins = parseEventTimeToMinutes(time);
      const minutesUntil = eventMins !== null ? eventMins - nowMins : null;
      if (minutesUntil !== null && minutesUntil < -15) continue;

      const isImminent = minutesUntil !== null && minutesUntil >= -15 && minutesUntil <= 60;
      results.push({
        ccy,
        day: dayKey,
        time,
        event: evName,
        minutesUntil,
        isImminent,
      });
    }
  }

  results.sort((a, b) => (a.minutesUntil ?? 9999) - (b.minutesUntil ?? 9999));
  return results;
}

export function readPendingTier1Events(currency: string): PendingTier1Event[] {
  const ccy = currency.toUpperCase().trim();
  if (!ccy || typeof localStorage === 'undefined') return [];

  let parsed: RawMacroHubState | null = null;
  try {
    const raw = localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (!raw) return [];
    parsed = JSON.parse(raw) as RawMacroHubState;
  } catch {
    return [];
  }

  const daysData = parsed?.daysData;
  if (!daysData || typeof daysData !== 'object') return [];

  const { weekdayIdx: todayIdx, minutesOfDay: nowMins, todayIso } = getNyNowClock();
  const seen = new Set<string>();
  const results: PendingTier1Event[] = [];

  for (const [dayKey, rows] of Object.entries(daysData)) {
    if (!Array.isArray(rows)) continue;
    const dayIso = parseDayKeyToIsoDate(dayKey);
    const dayIdx = parseDayWeekdayIndex(dayKey);
    let isToday = false;
    if (dayIso !== null && todayIso) {
      if (dayIso < todayIso) continue;
      isToday = dayIso === todayIso;
    } else if (dayIdx !== null) {
      if (todayIdx <= 5 && dayIdx < todayIdx) continue;
      isToday = dayIdx === todayIdx;
    }

    for (const ev of rows) {
      if (!ev || String(ev.ccy || '').toUpperCase().trim() !== ccy) continue;
      const evName = String(ev.event || '').trim();
      if (!evName) continue;

      const act = String(ev.actual ?? '').trim();
      const isEmptyAct = !act || act === '—' || act === '-' || act === '--' || act.toLowerCase() === 'n/a';
      if (!isEmptyAct) continue;

      const time = String(ev.time || '').trim();
      if (isToday) {
        const fcst = String(ev.forecast ?? '').trim();
        const isEmptyFcst = !fcst || fcst === '—' || fcst === '-' || fcst === '--' || fcst.toLowerCase() === 'n/a';
        if (isEmptyFcst) {
          const eventMins = parseEventTimeToMinutes(time);
          if (eventMins !== null && nowMins > eventMins + 45) continue;
        }
      }

      const lower = normalizeLabel(evName);
      if (
        lower.includes('participation rate') ||
        lower.includes('u6') ||
        lower.includes('private nonfarm') ||
        lower.includes('gdpnow')
      ) {
        continue;
      }

      const tier = classifyCefDataTier(evName);
      if (tier !== 'cb_king' && tier !== 'hard') continue;

      const dedupeKey = `${dayKey}|${time}|${lower}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      results.push({
        ccy,
        day: dayKey,
        time,
        event: evName,
        tier,
      });
    }
  }

  return results;
}

export function readCurrencyCalendarEvents(
  currency: string,
  scope: CalendarWeekScope,
  language: Language = 'en'
): CurrencyCalendarSummary {
  const ccy = currency.toUpperCase().trim();
  const isEs = language === 'es';
  const empty: CurrencyCalendarSummary = {
    events: [],
    totalScore: 0,
    prevScore: 0,
    currScore: 0,
    pendingTier1: [],
    pendingDirectionalSoft: [],
    hasCurrentHardOrCb: false,
    hasCalendarData: false
  };

  if (typeof localStorage === 'undefined') return empty;

  let parsed: RawMacroHubState | null = null;
  try {
    const raw = localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (!raw) return empty;
    parsed = JSON.parse(raw) as RawMacroHubState;
  } catch {
    return empty;
  }

  if (!parsed || typeof parsed !== 'object') return empty;

  const events: QuantCalendarEventItem[] = [];
  let prevScore = 0;
  let currScore = 0;
  let hasCurrentHardOrCb = false;

  // 1. Previous Week
  if (scope === 'previous' || scope === 'both') {
    const rawPrevList = Array.isArray(parsed.matrixPrevBreakdown?.[ccy])
      ? parsed.matrixPrevBreakdown![ccy]
      : [];
    const validPrevItems = rawPrevList.filter(
      (item): item is { label: string; score: number } =>
        Boolean(item) && typeof item.score === 'number' && item.score !== 0
    );

    if (validPrevItems.length > 0) {
      validPrevItems.forEach((item) => {
        const cleaned = cleanEventLabel(String(item.label || ''), ccy);
        const localized = cleaned ? translateMacroEvent(cleaned, language) : (isEs ? 'Evento Semana Anterior' : 'Previous Week Event');
        const prefix = isEs ? '[Ant]' : '[Prev]';
        const bias = scoreToQuantBias(item.score);
        const tier = classifyCefDataTier(cleaned || localized);
        prevScore += item.score;
        events.push({
          type: mapCalendarLabelToQuantEventType(cleaned || localized),
          bias,
          note: `${prefix} ${localized}`,
          week: 'previous',
          score: item.score,
          tier,
          rawLabel: cleaned || localized
        });
      });
    } else if (typeof parsed.matrixPrev?.[ccy] === 'number' && parsed.matrixPrev[ccy] !== 0) {
      const carryover = parsed.matrixPrev[ccy];
      const chunks = splitScoreIntoChunks(carryover);
      const prefix = isEs ? '[Ant]' : '[Prev]';
      const baseText = isEs ? 'Arrastre Semana Anterior' : 'Previous Week Carryover';
      chunks.forEach((chunkScore, idx) => {
        prevScore += chunkScore;
        const suffix = chunks.length > 1 ? ` (${idx + 1}/${chunks.length})` : '';
        events.push({
          type: 'none',
          bias: scoreToQuantBias(chunkScore),
          note: `${prefix} ${baseText}${suffix}`,
          week: 'previous',
          score: chunkScore,
          tier: 'soft',
          rawLabel: baseText
        });
      });
    }
  }

  // 2. Current Week
  if (scope === 'current' || scope === 'both') {
    const categoryScores = parsed.categoryScores || {};
    Object.values(categoryScores).forEach((entry) => {
      if (
        !entry ||
        typeof entry.ccy !== 'string' ||
        entry.ccy.toUpperCase().trim() !== ccy ||
        typeof entry.score !== 'number' ||
        entry.score === 0
      ) {
        return;
      }
      const rawLabel = String(entry.eventsSummary || entry.title || '').trim();
      const cleaned = cleanEventLabel(rawLabel, ccy);
      const localized = cleaned
        ? translateMacroEvent(cleaned, language)
        : (isEs ? 'Evento Evaluado' : 'Evaluated Event');
      const readingSnippet = findActualForecastSnippet(parsed?.daysData, ccy, cleaned || rawLabel, isEs);
      const prefix = isEs ? '[Act]' : '[Curr]';
      const tier = classifyCefDataTier(cleaned || rawLabel);
      if (tier === 'cb_king' || tier === 'hard') {
        hasCurrentHardOrCb = true;
      }
      currScore += entry.score;
      events.push({
        type: mapCalendarLabelToQuantEventType(cleaned || rawLabel),
        bias: scoreToQuantBias(entry.score),
        note: `${prefix} ${localized}${readingSnippet}`,
        week: 'current',
        score: entry.score,
        tier,
        rawLabel: cleaned || rawLabel
      });
    });
  }

  return {
    events,
    totalScore: prevScore + currScore,
    prevScore,
    currScore,
    pendingTier1: readPendingTier1Events(ccy),
    pendingDirectionalSoft: readPendingDirectionalSoftEvents(ccy),
    hasCurrentHardOrCb,
    hasCalendarData: true
  };
}
