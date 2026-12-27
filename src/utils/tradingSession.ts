export type TradingSessionId =
  | 'london_ny_overlap'
  | 'london'
  | 'ny_late'
  | 'ny_rollover'
  | 'asia'
  | 'weekend';

export type SessionTone = 'optimal' | 'caution' | 'avoid';

export interface TradingSessionStatus {
  id: TradingSessionId;
  tone: SessionTone;
  labelEn: string;
  labelEs: string;
  detailEn: string;
  detailEs: string;
  utcTime: string;
  nyTime: string;
  isFridayAfternoon: boolean;
}

const ASIA_NEWS_CURRENCIES = new Set(['AUD', 'NZD', 'JPY']);

function formatUtcTime(now: Date): string {
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} UTC`;
}

function formatNyTime(now: Date): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(now);
    return `${formatted} NY`;
  } catch {
    return formatUtcTime(now);
  }
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getZonedHourAndDay(now: Date, timeZone: string): { day: number; hour: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const weekdayPart = parts.find((p) => p.type === 'weekday')?.value ?? '';
    const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '';
    const day = WEEKDAY_MAP[weekdayPart] ?? now.getUTCDay();
    const hour = Number.parseInt(hourPart, 10);
    return { day, hour: Number.isFinite(hour) ? hour % 24 : now.getUTCHours() };
  } catch {
    return { day: now.getUTCDay(), hour: now.getUTCHours() };
  }
}

export function getActiveTradingSession(now: Date = new Date()): TradingSessionStatus {
  const ny = getZonedHourAndDay(now, 'America/New_York');
  const lon = getZonedHourAndDay(now, 'Europe/London');
  const utcTime = formatUtcTime(now);
  const nyTime = formatNyTime(now);
  const isFridayAfternoon = ny.day === 5 && ny.hour >= 12;

  // Weekend: Sat all day, Sun before 17:00 NY open, or Fri >= 17:00 NY close
  if (ny.day === 6 || (ny.day === 0 && ny.hour < 17) || (ny.day === 5 && ny.hour >= 17)) {
    return {
      id: 'weekend',
      tone: 'avoid',
      labelEn: 'WEEKEND / MARKET CLOSED',
      labelEs: 'FIN DE SEMANA / MERCADO CERRADO',
      detailEn: 'Markets closed or Friday close. Plan for next week — do not hold challenges over the weekend.',
      detailEs: 'Mercado cerrado o cierre de viernes. Planifica la próxima semana — sin challenges en fin de semana.',
      utcTime,
      nyTime,
      isFridayAfternoon,
    };
  }

  // London-NY Overlap: London open (08:00-17:00 London) & NY 08:00-12:00 (DST-accurate year-round)
  if (lon.hour >= 8 && lon.hour < 17 && ny.hour >= 8 && ny.hour < 12) {
    return {
      id: 'london_ny_overlap',
      tone: 'optimal',
      labelEn: 'LONDON–NY OVERLAP',
      labelEs: 'SOLAPE LONDRES–NY',
      detailEn: 'Peak institutional liquidity window. Ideal for Standard Principal Model & US macro releases.',
      detailEs: 'Máxima liquidez institucional. Ventana ideal para Modelo Estándar Principal y datos de EE. UU.',
      utcTime,
      nyTime,
      isFridayAfternoon,
    };
  }

  // London Session (pre-NY): London open (08:00-17:00 London) before NY 08:00
  if (lon.hour >= 8 && lon.hour < 17 && ny.hour < 8) {
    return {
      id: 'london',
      tone: 'optimal',
      labelEn: 'LONDON SESSION',
      labelEs: 'SESIÓN DE LONDRES',
      detailEn: 'Active institutional volume. Valid window for Standard Principal Model entries.',
      detailEs: 'Volumen institucional activo. Ventana válida para entradas del Modelo Estándar Principal.',
      utcTime,
      nyTime,
      isFridayAfternoon,
    };
  }

  // Late NY (Post-Overlap): 12:00 - 16:00 NY
  if (ny.hour >= 12 && ny.hour < 16) {
    return {
      id: 'ny_late',
      tone: 'caution',
      labelEn: isFridayAfternoon ? 'FRIDAY LATE NY' : 'LATE NY SESSION',
      labelEs: isFridayAfternoon ? 'VIERNES TARDE NY' : 'NY TARDE (POST-SOLAPE)',
      detailEn: isFridayAfternoon
        ? 'Friday afternoon — London closed & weekend gap risk. Avoid opening new positions.'
        : 'London liquidity fading. Manage open trades; be selective with new entries.',
      detailEs: isFridayAfternoon
        ? 'Tarde de viernes — Londres cerrado y riesgo de gap de fin de semana. Evitar nuevas entradas.'
        : 'Liquidez de Londres disminuyendo. Gestionar trades abiertos; ser selectivo con nuevas entradas.',
      utcTime,
      nyTime,
      isFridayAfternoon,
    };
  }

  // NY Close / Rollover: 16:00 - 19:00 NY
  if (ny.hour >= 16 && ny.hour < 19) {
    return {
      id: 'ny_rollover',
      tone: 'avoid',
      labelEn: 'NY CLOSE / ROLLOVER',
      labelEs: 'CIERRE NY / ROLLOVER',
      detailEn: 'Low volume & widening spreads. Do NOT open Standard Model trades during rollover.',
      detailEs: 'Bajo volumen y spreads amplios. NO abrir operaciones del Modelo Estándar en rollover.',
      utcTime,
      nyTime,
      isFridayAfternoon,
    };
  }

  // Asia / Low-Volume: 19:00 NY until London 08:00 open
  return {
    id: 'asia',
    tone: 'avoid',
    labelEn: 'ASIA / LOW VOLUME',
    labelEs: 'ASIA / BAJO VOLUMEN',
    detailEn: 'Avoid Standard Model breakouts (high fakeout risk). Valid only for scheduled News (L.E.) on AUD, NZD, or JPY.',
    detailEs: 'Evitar rupturas del Modelo Estándar (alto riesgo de trampa). Válido solo para Noticias (L.E.) en AUD, NZD o JPY.',
    utcTime,
    nyTime,
    isFridayAfternoon,
  };
}

export function evaluateSessionForTrade(
  session: TradingSessionStatus,
  base: string,
  quote: string,
  executionModel: 'standard_principal' | 'standard_secondary' | 'news_le'
): { tone: SessionTone; messageEn: string; messageEs: string } {
  const hasAsiaCcy =
    ASIA_NEWS_CURRENCIES.has(base.toUpperCase()) ||
    ASIA_NEWS_CURRENCIES.has(quote.toUpperCase());

  if (session.id === 'asia' && executionModel === 'news_le' && hasAsiaCcy) {
    return {
      tone: 'caution',
      messageEn: `Asia session — permitted ONLY for a scheduled tier-1 News (L.E.) catalyst on ${base}/${quote}.`,
      messageEs: `Sesión de Asia — permitido SOLO ante un catalizador programado de Noticias (L.E.) en ${base}/${quote}.`,
    };
  }

  if (session.id === 'ny_late' && session.isFridayAfternoon) {
    return {
      tone: 'avoid',
      messageEn: 'Friday late NY — avoid new entries before weekly close & weekend gap risk.',
      messageEs: 'Viernes tarde NY — evitar nuevas entradas antes del cierre semanal y riesgo de gap.',
    };
  }

  return {
    tone: session.tone,
    messageEn: session.detailEn,
    messageEs: session.detailEs,
  };
}

export interface FridayRiskContext {
  isFriday: boolean;
  isLastFridayOfMonth: boolean;
  isQuarterEndRebalance: boolean;
}

/**
 * Checks whether `now` (in America/New_York) is a Friday, and whether it is the
 * Last Friday of the Month or Quarter-End (Mar/Jun/Sep/Dec) portfolio rebalancing window
 * (Finanstrading Classes 46, 51, 53).
 */
export function getFridayRiskContext(now: Date = new Date()): FridayRiskContext {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
    }).formatToParts(now);

    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
    const isFriday = weekday === 'Fri';
    if (!isFriday) {
      return { isFriday: false, isLastFridayOfMonth: false, isQuarterEndRebalance: false };
    }

    const year = Number(parts.find((p) => p.type === 'year')?.value ?? now.getUTCFullYear());
    const month = Number(parts.find((p) => p.type === 'month')?.value ?? now.getUTCMonth() + 1);
    const day = Number(parts.find((p) => p.type === 'day')?.value ?? now.getUTCDate());
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const isLastFridayOfMonth = day + 7 > daysInMonth;
    const isQuarterEndRebalance = isLastFridayOfMonth && [3, 6, 9, 12].includes(month);

    return { isFriday, isLastFridayOfMonth, isQuarterEndRebalance };
  } catch {
    const isFriday = now.getDay() === 5;
    if (!isFriday) {
      return { isFriday: false, isLastFridayOfMonth: false, isQuarterEndRebalance: false };
    }
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const isLastFridayOfMonth = now.getDate() + 7 > daysInMonth;
    const isQuarterEndRebalance = isLastFridayOfMonth && [2, 5, 8, 11].includes(now.getMonth());
    return { isFriday, isLastFridayOfMonth, isQuarterEndRebalance };
  }
}
