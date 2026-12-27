import { Language } from '../types';

export type CefDataTier = 'cb_king' | 'hard' | 'soft';

export type CefEvaluationStatus =
  | 'pending'
  | 'directional'
  | 'in_line'
  | 'mixed'
  | 'manual_only';

export interface CefRawEventRow {
  event: string;
  ccy?: string;
  actual?: string;
  forecast?: string;
  previous?: string;
  time?: string;
}

export interface CefBlockEvaluation {
  tier: CefDataTier;
  suggestedScore: number; // -2, -1, 0, +1, +2
  status: CefEvaluationStatus;
  isCriticalShock: boolean;
  trendConflict: boolean;
  reasonEn: string;
  reasonEs: string;
}

export interface CefCurrencyBlockScore {
  categoryId: string;
  title?: string;
  eventsSummary?: string;
  score: number;
  tier?: CefDataTier;
}

export interface CefWeeklyRegimeSummary {
  weekType: 'abundance' | 'scarcity';
  effectiveBias: 'bullish' | 'bearish' | 'neutral' | 'contradictory';
  weightedScore: number;
  hardScore: number;
  softScore: number;
  cbScore: number;
  hasHardSoftConflict: boolean;
  hasHardHardConflict: boolean;
  noteEn: string;
  noteEs: string;
}

export function normalizeCefText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function parseCefNumeric(raw: string | number | undefined | null): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let s = String(raw).trim();
  if (!s || s === '—' || s === '-' || s === '--' || s.toLowerCase() === 'n/a') return null;

  s = s.replace(/[$€£¥,]/g, '').replace(/\s+/g, '');
  const isPct = s.endsWith('%');
  if (isPct) s = s.slice(0, -1);

  let mult = 1;
  const suffix = s.slice(-1).toUpperCase();
  if (suffix === 'K') {
    mult = 1_000;
    s = s.slice(0, -1);
  } else if (suffix === 'M') {
    mult = 1_000_000;
    s = s.slice(0, -1);
  } else if (suffix === 'B') {
    mult = 1_000_000_000;
    s = s.slice(0, -1);
  } else if (suffix === 'T') {
    mult = 1_000_000_000_000;
    s = s.slice(0, -1);
  }

  const num = parseFloat(s);
  if (!Number.isFinite(num)) return null;
  return num * mult;
}

export function classifyCefDataTier(label: string, categoryId?: string): CefDataTier {
  const norm = normalizeCefText(`${categoryId || ''} ${label || ''}`);

  // Tier 1: Central Banks ("El Rey")
  if (
    /interest rate|rate decision|monetary policy|deposit facility|cash rate|bank rate|overnight rate|policy rate|fomc|ecb|boe|boj|rba|rbnz|boc|snb|mpc vote|dot plot|economic projections|minutes|summary of opinions|deliberations|press conference|speaks|speech|testimony|jackson hole| Powell|Lagarde|Bailey|Ueda|Bullock|Macklem|Schlegel|Orr/i.test(
      norm
    ) ||
    /_(fomc|ecb|boe|boj|rba|rbnz|boc|snb|cb_king|rates|minutes|speech|policy)/i.test(norm)
  ) {
    return 'cb_king';
  }

  // Tier 2: Hard / Coincident Mandate Data (Inflation, Core Employment, Prelim GDP)
  if (
    /\b(cpi|hicp|pce|ipc|trimmed mean|median cpi|common cpi|weighted mean|inflation)\b/i.test(norm) &&
    !norm.includes('expectation')
  ) {
    return 'hard';
  }
  if (
    /\b(nonfarm|non-farm|nfp|employment change|net employment|unemployment rate|jobless rate|average hourly earnings|average earnings|wage price|wpi|cash earnings|wage growth|negotiated wage|claimant count)\b/i.test(
      norm
    )
  ) {
    return 'hard';
  }
  if (/\b(gdp|pib)\b/i.test(norm) && !norm.includes('gdpnow')) {
    return 'hard';
  }

  // Tier 3: Soft / Leading Surveys & Secondary Coincident Data
  return 'soft';
}

export function isCefInverseIndicator(eventName: string): boolean {
  const norm = normalizeCefText(eventName);
  return (
    norm.includes('unemployment') ||
    norm.includes('jobless') ||
    norm.includes('claimant count') ||
    norm.includes('initial claims') ||
    norm.includes('continuing claims') ||
    norm.includes('desempleo') ||
    norm.includes('paro')
  );
}

function isNonDirectionalNoiseLine(eventName: string): boolean {
  const norm = normalizeCefText(eventName);
  return (
    norm.includes('participation rate') ||
    norm.includes('tasa de participacion') ||
    norm.includes('u6') ||
    norm.includes('private nonfarm')
  );
}

function isCoreInflationLine(eventName: string): boolean {
  const norm = normalizeCefText(eventName);
  return (
    norm.includes('core') ||
    norm.includes('subyacente') ||
    norm.includes('trimmed') ||
    norm.includes('median') ||
    norm.includes('common') ||
    norm.includes('weighted mean')
  );
}

interface SingleRowEval {
  score: number;
  isCriticalShock: boolean;
  trendConflict: boolean;
  hasActual: boolean;
  hasForecast: boolean;
  usedPreviousFallback: boolean;
  isQuarterlyRevision: boolean;
  isCore: boolean;
  isInflation: boolean;
  isEmployment: boolean;
  isUnemployment: boolean;
  isWages: boolean;
  isSoft: boolean;
}

export function evaluateCefSingleEvent(
  row: CefRawEventRow,
  tierOverride?: CefDataTier
): SingleRowEval {
  const name = normalizeCefText(row.event);
  const ccy = String(row.ccy || '').toUpperCase().trim();
  const tier = tierOverride ?? classifyCefDataTier(row.event);
  const actual = parseCefNumeric(row.actual);
  const forecast = parseCefNumeric(row.forecast);
  const previous = parseCefNumeric(row.previous);

  const isInflation = /\b(cpi|hicp|pce|ppi|ipc|inflation|trimmed|median|common)\b/.test(name);
  const isUnemployment = isCefInverseIndicator(name);
  const isWages = /earnings|wage|salario|ingresos medios/.test(name);
  const isEmployment =
    !isUnemployment &&
    !isWages &&
    /nonfarm|non-farm|nfp|employment change|net employment|adp|jolts|job openings/.test(name);

  const usedPreviousFallback = forecast === null && previous !== null;
  const isQuarterlyRevision = /\(\s*q[1-4]\s*\)/i.test(row.event || '');

  const base: SingleRowEval = {
    score: 0,
    isCriticalShock: false,
    trendConflict: false,
    hasActual: actual !== null,
    hasForecast: forecast !== null,
    usedPreviousFallback,
    isQuarterlyRevision,
    isCore: isCoreInflationLine(name),
    isInflation,
    isEmployment,
    isUnemployment,
    isWages,
    isSoft: tier === 'soft',
  };

  if (actual === null || (forecast === null && previous === null)) {
    return base;
  }

  const ref = forecast !== null ? forecast : (previous as number);
  const diff = parseFloat((actual - ref).toFixed(4));
  let rawScore = 0;
  let isCriticalShock = false;

  // 1. PMIs (ISM, HCOB, S&P, Jibun, Judo, Ivey, BusNZ, Procure, Caixin)
  if (/\b(pmi|ism|tankan|ivey|procure|svme|busnz|caixin)\b/.test(name) && !name.includes('prices')) {
    if (actual < 42 && actual > 10) {
      // Class 11: PMI < 42 = severe recession red flag
      rawScore = -2;
      isCriticalShock = true;
    } else {
      if (diff >= 2.5) {
        rawScore = 2;
        isCriticalShock = true;
      } else if (diff >= 0.8) {
        rawScore = 1;
      } else if (diff > -0.8) {
        rawScore = 0; // Class 26/46: inside noise band
      } else if (diff > -2.5) {
        rawScore = -1;
      } else {
        rawScore = -2;
        isCriticalShock = true;
      }
      // Still in contraction (<50) shouldn't score +2 on modest bounce
      if (actual < 50 && rawScore > 1) {
        rawScore = 1;
        isCriticalShock = false;
      }
    }
  }
  // 2. Unemployment Rate (Inverse Polarity)
  else if (name.includes('unemployment rate') || name.includes('jobless rate') || name.includes('tasa de desempleo')) {
    // Class 47: Eurozone unemployment 6.1% - 6.3% noise band
    if (ccy === 'EUR' && actual >= 6.1 && actual <= 6.3 && Math.abs(diff) <= 0.1) {
      rawScore = 0;
    } else if (diff <= -0.2) {
      rawScore = 2;
    } else if (diff <= -0.1) {
      rawScore = 1;
    } else if (diff < 0.1) {
      rawScore = 0;
    } else if (diff < 0.2) {
      rawScore = -1;
    } else {
      rawScore = -2;
    }
  }
  // 3. Jobless Claims / Claimant Count (Inverse Polarity, in thousands)
  else if (
    name.includes('jobless claims') ||
    name.includes('initial claims') ||
    name.includes('continuing claims') ||
    name.includes('claimant count') ||
    name.includes('solicitudes de desempleo')
  ) {
    const isScaledK = Math.abs(actual) >= 1000 || Math.abs(ref) >= 1000;
    const threshold1 = isScaledK ? 10_000 : 10;
    const threshold2 = isScaledK ? 25_000 : 25;
    if (diff <= -threshold2) rawScore = 2;
    else if (diff <= -threshold1) rawScore = 1;
    else if (diff < threshold1) rawScore = 0;
    else if (diff < threshold2) rawScore = -1;
    else rawScore = -2;
  }
  // 4a. ADP Payrolls ("la ruleta" — Classes 15, 41, 47, 52: ignore unless extreme / outside L.E.)
  else if (name.includes('adp')) {
    const isScaledK = Math.abs(actual) >= 1000 || Math.abs(ref) >= 1000;
    const t1 = isScaledK ? 75_000 : 75;
    const t2 = isScaledK ? 130_000 : 130;
    if (actual <= 0) {
      rawScore = -2;
      isCriticalShock = true;
    } else if (diff >= t2) {
      rawScore = 2;
      isCriticalShock = true;
    } else if (diff >= t1) {
      rawScore = 1;
    } else if (diff > -t1) {
      rawScore = 0;
    } else if (diff > -t2) {
      rawScore = -1;
    } else {
      rawScore = -2;
      isCriticalShock = true;
    }
  }
  // 4b. US NFP (Official Nonfarm Payrolls)
  else if (name.includes('nonfarm') || name.includes('non-farm') || name.includes('nfp')) {
    const isScaledK = Math.abs(actual) >= 1000 || Math.abs(ref) >= 1000;
    const t1 = isScaledK ? 20_000 : 20;
    const t2 = isScaledK ? 50_000 : 50;
    if (actual <= 0) {
      rawScore = -2;
      isCriticalShock = true;
    } else if (diff >= t2) {
      rawScore = 2;
    } else if (diff >= t1) {
      rawScore = 1;
    } else if (diff > -t1) {
      rawScore = 0; // Class 25 & 42: <20K NFP deviation is non-directional
    } else if (diff > -t2) {
      rawScore = -1;
    } else {
      rawScore = -2;
    }
  }
  // 5. G10 Employment Change (CAD, AUD, NZD)
  else if (name.includes('employment change') || name.includes('net employment')) {
    const isScaledK = Math.abs(actual) >= 1000 || Math.abs(ref) >= 1000;
    const t1 = isScaledK ? 10_000 : 10;
    const t2 = isScaledK ? 35_000 : 35;
    if (diff >= t2) rawScore = 2;
    else if (diff >= t1) rawScore = 1;
    else if (diff > -t1) rawScore = 0;
    else if (diff > -t2) rawScore = -1;
    else rawScore = -2;
  }
  // 6. Inflation (CPI, Core CPI, PCE, PPI), Wages, GDP, Retail Sales, Durable Goods / Orders (percentage points)
  else if (
    isInflation ||
    isWages ||
    /\b(gdp|pib|retail sales|ventas minoristas|industrial production|household spending)\b/.test(name) ||
    (String(row.actual || '').includes('%') &&
      /\b(durable goods|factory orders|machinery orders|manufacturing sales|capex|fixed asset investment)\b/.test(name))
  ) {
    // Inflation & GDP use 0.1% / 0.25% thresholds (0.2% when no forecast and falling back to previous);
    // Retail Sales / Ind Prod use 0.2% / 0.5%; Durable Goods / Orders use 0.3% / 0.8%
    const isStrict = isInflation || isWages || /\b(gdp|pib)\b/.test(name);
    const isOrders = /\b(durable goods|factory orders|machinery orders|manufacturing sales|capex|fixed asset investment)\b/.test(name);
    const t1 = isStrict ? (usedPreviousFallback ? 0.2 : 0.1) : isOrders ? 0.3 : 0.2;
    const t2 = isStrict ? 0.25 : isOrders ? 0.8 : 0.5;
    if (diff >= t2) rawScore = 2;
    else if (diff >= t1) rawScore = 1;
    else if (diff > -t1) rawScore = 0; // Class 25: <0.1% is in-line
    else if (diff > -t2) rawScore = -1;
    else rawScore = -2;

    if (usedPreviousFallback && !isCriticalShock && Math.abs(rawScore) > 1) {
      rawScore = Math.sign(rawScore);
    }
  }
  // 7. Consumer & Business Confidence Surveys (ZEW, IFO, Michigan, CB, GfK, Westpac, NAB, ANZ, KOF)
  else if (/confidence|sentiment|michigan|zew|ifo|gfk|westpac|nab|anz|cfib|kof|climate/.test(name)) {
    if (diff >= 5.0) {
      rawScore = 2;
      isCriticalShock = true;
    } else if (diff >= 1.5) {
      rawScore = 1;
    } else if (diff > -1.5) {
      rawScore = 0;
    } else if (diff > -5.0) {
      rawScore = -1;
    } else {
      rawScore = -2;
      isCriticalShock = true;
    }
  }
  // 8. Trade Balance / Oil Inventories / JOLTS / Building Permits / Generic
  else {
    const scale = Math.max(Math.abs(ref), 1);
    const rel = diff / scale;
    const inv = isUnemployment ? -1 : 1;
    if (rel >= 0.12) rawScore = 2 * inv;
    else if (rel >= 0.04) rawScore = 1 * inv;
    else if (rel > -0.04) rawScore = 0;
    else if (rel > -0.12) rawScore = -1 * inv;
    else rawScore = -2 * inv;
  }

  // Class 25, 43, 45: Forecast vs. Previous ("Ponderación") conflict check
  let trendConflict = false;
  if (!isCriticalShock && rawScore !== 0 && forecast !== null && previous !== null) {
    const prevDelta = parseFloat((actual - previous).toFixed(4));
    const trendSign = isUnemployment ? -Math.sign(prevDelta) : Math.sign(prevDelta);
    if (trendSign !== 0 && trendSign !== Math.sign(rawScore)) {
      trendConflict = true;
      rawScore = rawScore > 0 ? rawScore - 1 : rawScore + 1;
    }
  }

  // Class 10, 26, 52: Soft Data capped at ±1 unless extreme L.E. shock
  if (tier === 'soft' && !isCriticalShock && Math.abs(rawScore) > 1) {
    rawScore = Math.sign(rawScore);
  }

  return {
    ...base,
    score: rawScore,
    isCriticalShock,
    trendConflict,
  };
}

export function evaluateCefEventBlock(
  rows: CefRawEventRow[],
  categoryId?: string,
  title?: string
): CefBlockEvaluation {
  const combinedLabel = `${title || ''} ${rows.map((r) => r.event).join(' ')}`;
  const tier = classifyCefDataTier(combinedLabel, categoryId);

  // Central bank speeches, minutes, or rate statements without numeric Actual/Forecast require qualitative grading
  const nonNoiseRows = rows.filter((r) => !isNonDirectionalNoiseLine(r.event));
  const evaluated = nonNoiseRows.map((r) => evaluateCefSingleEvent(r, tier));
  const withActual = evaluated.filter((e) => e.hasActual);

  if (withActual.length === 0) {
    return {
      tier,
      suggestedScore: 0,
      status: tier === 'cb_king' ? 'manual_only' : 'pending',
      isCriticalShock: false,
      trendConflict: false,
      reasonEn:
        tier === 'cb_king'
          ? 'CB / Policy — Grade statement, projections & vote split'
          : 'Awaiting release',
      reasonEs:
        tier === 'cb_king'
          ? 'BC / Política — Evaluar comunicado, proyecciones y votos'
          : 'Esperando publicación',
    };
  }

  const withNumericRef = withActual.filter((e) => e.hasForecast || e.score !== 0);
  if (withNumericRef.length === 0) {
    return {
      tier,
      suggestedScore: 0,
      status: 'manual_only',
      isCriticalShock: false,
      trendConflict: false,
      reasonEn: 'No forecast benchmark — Grade qualitatively',
      reasonEs: 'Sin previsión — Evaluar cualitativamente',
    };
  }

  const anyCritical = withActual.some((e) => e.isCriticalShock);
  const anyTrendConflict = withActual.some((e) => e.trendConflict);

  // Rule A (Class 14, 52, 55): Inflation block — Core vs Headline & MoM vs YoY check
  const allInflationRows = withActual.filter((e) => e.isInflation);
  if (allInflationRows.length > 0) {
    // Prioritize current monthly/headline rows over backward-looking quarterly revisions (Q1-Q4) when both exist
    const nonQuarterlyInflation = allInflationRows.filter((e) => !e.isQuarterlyRevision);
    const inflationRows = nonQuarterlyInflation.length > 0 ? nonQuarterlyInflation : allInflationRows;

    const coreRows = inflationRows.filter((e) => e.isCore);
    const headlineRows = inflationRows.filter((e) => !e.isCore);

    const coreSigns = new Set(coreRows.map((e) => Math.sign(e.score)).filter((s) => s !== 0));
    const headlineSigns = new Set(headlineRows.map((e) => Math.sign(e.score)).filter((s) => s !== 0));

    // Internal Core conflict (e.g., Core MoM up, Core YoY down)
    if (coreSigns.size > 1) {
      return {
        tier,
        suggestedScore: 0,
        status: 'mixed',
        isCriticalShock: false,
        trendConflict: anyTrendConflict,
        reasonEn: 'Mixed Core Inflation (MoM vs YoY conflict) — Non-Directional',
        reasonEs: 'Inflación Subyacente Mixta (MoM vs YoY) — No Direccional',
      };
    }

    const coreSign = coreSigns.size === 1 ? Array.from(coreSigns)[0] : 0;
    const headSign = headlineSigns.size === 1 ? Array.from(headlineSigns)[0] : 0;

    // Class 52: Core vs Headline opposite directions -> Non-Directional (0)
    if (coreSign !== 0 && headSign !== 0 && coreSign !== headSign) {
      return {
        tier,
        suggestedScore: 0,
        status: 'mixed',
        isCriticalShock: false,
        trendConflict: anyTrendConflict,
        reasonEn: 'Mixed Inflation (Core vs Headline conflict) — Ignore (0)',
        reasonEs: 'Inflación Mixta (Subyacente vs General) — Ignorar (0)',
      };
    }

    if (headlineSigns.size > 1 && coreSign === 0) {
      return {
        tier,
        suggestedScore: 0,
        status: 'mixed',
        isCriticalShock: false,
        trendConflict: anyTrendConflict,
        reasonEn: 'Mixed Headline Inflation (MoM vs YoY) — Non-Directional',
        reasonEs: 'Inflación General Mixta (MoM vs YoY) — No Direccional',
      };
    }

    const primaryPool = coreRows.length > 0 && coreSign !== 0 ? coreRows : inflationRows;
    let maxAbs = primaryPool.reduce(
      (best, cur) => (Math.abs(cur.score) > Math.abs(best) ? cur.score : best),
      0
    );

    if (maxAbs === 0) {
      return {
        tier,
        suggestedScore: 0,
        status: 'in_line',
        isCriticalShock: false,
        trendConflict: anyTrendConflict,
        reasonEn: anyTrendConflict
          ? 'In-line / Forecast vs Trend conflict — Non-Directional'
          : 'In-line (<0.1% deviation) — Non-Directional',
        reasonEs: anyTrendConflict
          ? 'En línea / Conflicto Previsión vs Tendencia — No Direccional'
          : 'En línea (<0.1% desviación) — No Direccional',
      };
    }

    const nonZeroPool = primaryPool.filter((e) => e.score !== 0);
    const allPrevFallback = nonZeroPool.length > 0 && nonZeroPool.every((e) => e.usedPreviousFallback);
    if (allPrevFallback && Math.abs(maxAbs) > 1) {
      maxAbs = Math.sign(maxAbs);
    }

    const prevSuffixEn = allPrevFallback ? ' (vs Prev — verify)' : '';
    const prevSuffixEs = allPrevFallback ? ' (vs Ant — verificar)' : '';

    return {
      tier,
      suggestedScore: maxAbs,
      status: 'directional',
      isCriticalShock: anyCritical,
      trendConflict: anyTrendConflict,
      reasonEn:
        coreSign !== 0
          ? `Aligned Core Inflation (${maxAbs > 0 ? '+' : ''}${maxAbs})${prevSuffixEn}`
          : `Aligned Inflation (${maxAbs > 0 ? '+' : ''}${maxAbs})${prevSuffixEn}`,
      reasonEs:
        coreSign !== 0
          ? `Inflación Subyacente Alineada (${maxAbs > 0 ? '+' : ''}${maxAbs})${prevSuffixEs}`
          : `Inflación Alineada (${maxAbs > 0 ? '+' : ''}${maxAbs})${prevSuffixEs}`,
    };
  }

  // Rule B (Class 42, 49, 52): Employment block — Payrolls vs Unemployment vs Wages
  const laborRows = withActual.filter((e) => e.isEmployment || e.isUnemployment || e.isWages);
  if (laborRows.length > 1) {
    const signs = new Set(laborRows.map((e) => Math.sign(e.score)).filter((s) => s !== 0));
    if (signs.size > 1) {
      return {
        tier,
        suggestedScore: 0,
        status: 'mixed',
        isCriticalShock: false,
        trendConflict: anyTrendConflict,
        reasonEn: 'Mixed Labor Report (Jobs vs Unemployment/Wages) — Ignore (0)',
        reasonEs: 'Empleo Mixto (Nóminas vs Desempleo/Salarios) — Ignorar (0)',
      };
    }
  }

  // Rule C: General multi-line check
  const allSigns = new Set(withActual.map((e) => Math.sign(e.score)).filter((s) => s !== 0));
  if (allSigns.size > 1) {
    return {
      tier,
      suggestedScore: 0,
      status: 'mixed',
      isCriticalShock: false,
      trendConflict: anyTrendConflict,
      reasonEn: 'Conflicting Sub-Indicators — Non-Directional (0)',
      reasonEs: 'Sub-indicadores Contradictorios — No Direccional (0)',
    };
  }

  let bestScore = withActual.reduce(
    (best, cur) => (Math.abs(cur.score) > Math.abs(best) ? cur.score : best),
    0
  );

  // Enforce Soft Data cap (±1 unless critical L.E. shock)
  if (tier === 'soft' && !anyCritical && Math.abs(bestScore) > 1) {
    bestScore = Math.sign(bestScore);
  }

  if (bestScore === 0) {
    return {
      tier,
      suggestedScore: 0,
      status: 'in_line',
      isCriticalShock: false,
      trendConflict: anyTrendConflict,
      reasonEn: anyTrendConflict
        ? 'Forecast vs Previous conflict — Non-Directional (0)'
        : 'Within Relevance Range — Non-Directional (0)',
      reasonEs: anyTrendConflict
        ? 'Conflicto Previsión vs Anterior — No Direccional (0)'
        : 'Dentro de Rango de Relevancia — No Direccional (0)',
    };
  }

  const tierTagEn = tier === 'cb_king' ? 'CB King' : tier === 'hard' ? 'Hard Data' : 'Soft Data';
  const tierTagEs = tier === 'cb_king' ? 'BC Rey' : tier === 'hard' ? 'Dato Duro' : 'Dato Blando';

  return {
    tier,
    suggestedScore: bestScore,
    status: 'directional',
    isCriticalShock: anyCritical,
    trendConflict: anyTrendConflict,
    reasonEn: `${tierTagEn} ${bestScore > 0 ? 'Bullish' : 'Bearish'} (${bestScore > 0 ? '+' : ''}${bestScore})${
      anyCritical ? ' · L.E. Extreme' : ''
    }`,
    reasonEs: `${tierTagEs} ${bestScore > 0 ? 'Alcista' : 'Bajista'} (${bestScore > 0 ? '+' : ''}${bestScore})${
      anyCritical ? ' · Extremo L.E.' : ''
    }`,
  };
}

export function analyzeWeeklyCurrencyRegime(
  prevScore: number,
  currentBlocks: CefCurrencyBlockScore[]
): CefWeeklyRegimeSummary {
  let cbScore = 0;
  let hardScore = 0;
  let softScore = 0;
  let softWeightedSum = 0;
  let hasCb = false;
  let hasHard = false;
  const hardDirections = new Set<number>();

  for (const b of currentBlocks) {
    if (!b || !b.score) continue;
    const tier = b.tier ?? classifyCefDataTier(`${b.title || ''} ${b.eventsSummary || ''}`, b.categoryId);
    if (tier === 'cb_king') {
      cbScore += b.score;
      hasCb = true;
      hardDirections.add(Math.sign(b.score));
    } else if (tier === 'hard') {
      hardScore += b.score;
      hasHard = true;
      hardDirections.add(Math.sign(b.score));
    } else {
      softScore += b.score;
      softWeightedSum += b.score * (Math.abs(b.score) >= 2 ? 0.75 : 0.5);
    }
  }

  // Class 55: Abundance Week (Hard Data or CB present) vs Scarcity Week (Soft only / quiet)
  const weekType: 'abundance' | 'scarcity' = hasCb || hasHard ? 'abundance' : 'scarcity';

  const coreHardNet = cbScore * 1.5 + hardScore * 1.25;
  const hasHardHardConflict = hardDirections.size > 1;
  const hasHardSoftConflict =
    coreHardNet !== 0 && softScore !== 0 && Math.sign(coreHardNet) !== Math.sign(softScore);

  // Class 55: In Scarcity weeks, Prior Week carryover carries high weight (0.75x); in Abundance weeks, Hard Data dominates (carryover 0.35x)
  const prevWeight = weekType === 'scarcity' ? 0.75 : 0.35;
  const weightedScore = parseFloat(
    (prevScore * prevWeight + cbScore * 1.5 + hardScore * 1.25 + softWeightedSum).toFixed(1)
  );

  // Class 43, 46, 51: Two major Hard/CB prints contradicting each other -> Contradictory / Brake
  if (hasHardHardConflict && Math.abs(coreHardNet) <= 1.5) {
    return {
      weekType,
      effectiveBias: 'contradictory',
      weightedScore,
      hardScore,
      softScore,
      cbScore,
      hasHardSoftConflict,
      hasHardHardConflict: true,
      noteEn: 'Contradictory Hard Data / CB — Wait (Brake Week)',
      noteEs: 'Datos Duros / BC Contradictorios — Esperar (Freno)',
    };
  }

  // Class 46/55: In Scarcity week, if Soft Data opposes a strong Prior Week bias -> Neutralize to Wait
  if (
    weekType === 'scarcity' &&
    prevScore !== 0 &&
    softScore !== 0 &&
    Math.sign(prevScore) !== Math.sign(softScore) &&
    Math.abs(weightedScore) < 1.25
  ) {
    return {
      weekType,
      effectiveBias: 'neutral',
      weightedScore,
      hardScore,
      softScore,
      cbScore,
      hasHardSoftConflict: false,
      hasHardHardConflict: false,
      noteEn: 'Soft Data opposes Prior Bias — Degraded to Neutral',
      noteEs: 'Dato Blando contradice Sesgo Previo — Degradado a Neutro',
    };
  }

  const effectiveBias: 'bullish' | 'bearish' | 'neutral' =
    weightedScore >= 0.75 ? 'bullish' : weightedScore <= -0.75 ? 'bearish' : 'neutral';

  let noteEn =
    weekType === 'abundance'
      ? hasHardSoftConflict
        ? 'Hard Data / CB overrides Soft Data'
        : 'Abundance Week — Hard Data / CB drives bias'
      : 'Scarcity Week — Prior Week bias + Soft confirmation';
  let noteEs =
    weekType === 'abundance'
      ? hasHardSoftConflict
        ? 'Dato Duro / BC prevalece sobre Dato Blando'
        : 'Semana Abundante — Dato Duro / BC marca el sesgo'
      : 'Semana Escasa — Sesgo Previo + confirmación blanda';

  if (effectiveBias === 'neutral') {
    noteEn = 'Neutral — No clear directional edge';
    noteEs = 'Neutro — Sin ventaja direccional clara';
  }

  return {
    weekType,
    effectiveBias,
    weightedScore,
    hardScore,
    softScore,
    cbScore,
    hasHardSoftConflict,
    hasHardHardConflict,
    noteEn,
    noteEs,
  };
}

export function getCefTierLabel(tier: CefDataTier, language: Language): string {
  if (language === 'es') {
    if (tier === 'cb_king') return 'BC REY';
    if (tier === 'hard') return 'DATO DURO';
    return 'DATO BLANDO';
  }
  if (tier === 'cb_king') return 'CB KING';
  if (tier === 'hard') return 'HARD DATA';
  return 'SOFT DATA';
}
