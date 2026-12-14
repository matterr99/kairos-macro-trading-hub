import { Language } from '../types';
import { translateMacroEvent } from './eventTranslator';

export const CALENDAR_STORAGE_KEY = 'kairos_macro_engine_state_v16';

export type CalendarWeekScope = 'current' | 'previous' | 'both';
export type QuantEventBias = 'very_bullish' | 'bullish' | 'bearish' | 'very_bearish' | 'none';

export interface QuantCalendarEventItem {
  type: string;
  bias: QuantEventBias;
  note: string;
  week: 'current' | 'previous';
  score: number;
  rawLabel: string;
}

export interface CurrencyCalendarSummary {
  events: QuantCalendarEventItem[];
  totalScore: number;
  prevScore: number;
  currScore: number;
  hasCalendarData: boolean;
}

interface RawCalendarEvent {
  ccy?: string;
  event?: string;
  actual?: string;
  forecast?: string;
  previous?: string;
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
        prevScore += item.score;
        events.push({
          type: mapCalendarLabelToQuantEventType(cleaned || localized),
          bias,
          note: `${prefix} ${localized}`,
          week: 'previous',
          score: item.score,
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
      currScore += entry.score;
      events.push({
        type: mapCalendarLabelToQuantEventType(cleaned || rawLabel),
        bias: scoreToQuantBias(entry.score),
        note: `${prefix} ${localized}${readingSnippet}`,
        week: 'current',
        score: entry.score,
        rawLabel: cleaned || rawLabel
      });
    });
  }

  return {
    events,
    totalScore: prevScore + currScore,
    prevScore,
    currScore,
    hasCalendarData: true
  };
}
