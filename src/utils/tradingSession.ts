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
      hour12: false,
    }).format(now);
    return `${formatted} NY`;
  } catch {
    return formatUtcTime(now);
  }
}

export function getActiveTradingSession(now: Date = new Date()): TradingSessionStatus {
  const day = now.getUTCDay(); // 0 = Sun, 5 = Fri, 6 = Sat
  const hour = now.getUTCHours();
  const utcTime = formatUtcTime(now);
  const nyTime = formatNyTime(now);
  const isFridayAfternoon = day === 5 && hour >= 16;

  // Weekend: Sat all day, Sun before 22:00 UTC, or Fri >= 20:00 UTC
  if (day === 6 || (day === 0 && hour < 22) || (day === 5 && hour >= 20)) {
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

  // London-NY Overlap: 12:00 - 16:00 UTC
  if (hour >= 12 && hour < 16) {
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

  // London Session: 07:00 - 12:00 UTC
  if (hour >= 7 && hour < 12) {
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

  // Late NY (Post-Overlap): 16:00 - 20:00 UTC
  if (hour >= 16 && hour < 20) {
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

  // NY Close / Rollover: 20:00 - 23:00 UTC
  if (hour >= 20 && hour < 23) {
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

  // Asia / Low-Volume: 23:00 - 07:00 UTC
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
