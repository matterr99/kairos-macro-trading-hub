import { MacroIndicator } from '../types';
import { G10_CURRENCIES } from './currencyUtils';

export const VALUATION_STORAGE_KEY = 'forex_dashboard_data_v3';

export function formatIndicatorWeight(weight: unknown): string {
  if (typeof weight === 'number' && !Number.isNaN(weight) && weight > 0) {
    if (weight <= 2.5) return weight.toFixed(1);
    if (weight >= 4.0) return '1.0';
    return '0.5';
  }
  const s = String(weight || '').trim().toLowerCase().replace(/x$/, '');
  if (s === '2.0' || s === '2' || s === '2x') return '2.0';
  if (s === '1.0' || s === '1' || s === '1x') return '1.0';
  if (s === '0.5' || s === '.5' || s === '0.5x') return '0.5';
  if (s === 'high' || s === 'h' || s === '5.0' || s === '5') return '1.0';
  if (s === 'med' || s === 'medium' || s === 'm' || s === '4.0' || s === '4') return '1.0';
  if (s === 'low' || s === 'l' || s === '3.0' || s === '3') return '0.5';
  const num = parseFloat(s);
  if (!Number.isNaN(num) && num > 0 && num <= 2.5) return num.toFixed(1);
  return '1.0';
}

export function parseIndicatorWeight(weight: unknown): number {
  return parseFloat(formatIndicatorWeight(weight));
}

export function isPlaceholderZeroForecast(ind: MacroIndicator): boolean {
  if (ind.forecast !== 0) return false;
  const typeUpper = (ind.type || '').toUpperCase();
  const hasPrev =
    ind.previous !== null &&
    ind.previous !== undefined &&
    (ind.previous as unknown) !== '' &&
    !Number.isNaN(ind.previous as number);
  const prevVal = hasPrev ? (ind.previous as number) : 0;

  if (['PMI', 'AUD_SERVICES', 'UNEMP_RATE', 'EUR_UNEMP_FIXED'].includes(typeUpper)) {
    return true;
  }
  if (['CONFIDENCE', 'INDEX_SMALL', 'SURVEY_5', 'ANZ_BIZ'].includes(typeUpper)) {
    return hasPrev && Math.abs(prevVal) >= 5;
  }
  if (['CPI', 'PCT_GROWTH', 'GBP_RETAIL', 'CARD_TRANS'].includes(typeUpper)) {
    return hasPrev && Math.abs(prevVal) >= 0.012;
  }
  if (typeUpper === 'TRADE_BAL') {
    const hasAct =
      ind.actual !== null &&
      ind.actual !== undefined &&
      !Number.isNaN(ind.actual as number);
    return (
      hasPrev &&
      Math.abs(prevVal) >= 0.5 &&
      (!hasAct || Math.sign(ind.actual as number) === Math.sign(prevVal))
    );
  }
  return false;
}

export function evaluateMacroIndicator(
  ind: MacroIndicator
): { netChange: number | null; score: number } {
  if (
    ind.actual === null ||
    ind.actual === undefined ||
    (ind.actual as unknown) === '' ||
    Number.isNaN(ind.actual as number)
  ) {
    return { netChange: null, score: 0 };
  }

  const rawHasForecast =
    ind.forecast !== null &&
    ind.forecast !== undefined &&
    (ind.forecast as unknown) !== '' &&
    !Number.isNaN(ind.forecast as number);
  const hasForecast = rawHasForecast && !isPlaceholderZeroForecast(ind);
  const hasPrevious =
    ind.previous !== null &&
    ind.previous !== undefined &&
    (ind.previous as unknown) !== '' &&
    !Number.isNaN(ind.previous as number);

  if (!hasForecast && !hasPrevious) {
    return { netChange: null, score: 0 };
  }
  const refVal = hasForecast ? (ind.forecast as number) : (ind.previous as number);

  const indexTypes = ['PMI', 'AUD_SERVICES', 'CONFIDENCE', 'INDEX_SMALL', 'SURVEY_5', 'ANZ_BIZ'];
  if (indexTypes.includes(ind.type) && ind.actual === 0 && (refVal > 5 || refVal < -5)) {
    return { netChange: null, score: 0 };
  }

  const netChange = parseFloat((ind.actual - refVal).toFixed(4));
  let rawScore = 0;
  let isCriticalShock = false;

  switch (ind.type) {
    case 'PMI':
    case 'AUD_SERVICES':
      if (ind.actual < 42) {
        rawScore = -2;
        isCriticalShock = true;
      } else {
        if (netChange >= 2.0) rawScore = 2;
        else if (netChange >= 0.8) rawScore = 1;
        else if (netChange > -0.8) rawScore = 0;
        else if (netChange > -2.0) rawScore = -1;
        else rawScore = -2;
        if (ind.actual < 50 && rawScore > 1) rawScore = 1;
        if (ind.actual >= 50 && rawScore < -1 && netChange > -2.5) rawScore = -1;
      }
      break;
    case 'CPI':
    case 'PCT_GROWTH':
    case 'GBP_RETAIL':
    case 'CARD_TRANS':
      if (netChange >= 0.003) rawScore = 2;
      else if (netChange >= 0.001) rawScore = 1;
      else if (netChange > -0.001) rawScore = 0;
      else if (netChange > -0.003) rawScore = -1;
      else rawScore = -2;
      break;
    case 'UNEMP_RATE':
      if (netChange <= -0.002) rawScore = 2;
      else if (netChange <= -0.001) rawScore = 1;
      else if (netChange < 0.001) rawScore = 0;
      else if (netChange < 0.002) rawScore = -1;
      else rawScore = -2;
      break;
    case 'EUR_UNEMP_FIXED':
      if (ind.actual >= 0.061 && ind.actual <= 0.063) {
        rawScore = 0;
      } else {
        if (netChange <= -0.002) rawScore = 2;
        else if (netChange <= -0.001) rawScore = 1;
        else if (netChange < 0.001) rawScore = 0;
        else if (netChange < 0.002) rawScore = -1;
        else rawScore = -2;
      }
      break;
    case 'GBP_CLAIMANT':
    case 'GER_UNEMP_CHANGE':
    case 'CHF_UNEMP_CHANGE':
      if (netChange <= -15.0) rawScore = 2;
      else if (netChange <= -3.0) rawScore = 1;
      else if (netChange < 3.0) rawScore = 0;
      else if (netChange < 15.0) rawScore = -1;
      else rawScore = -2;
      break;
    case 'JOBS_K':
    case 'CAD_JOBS':
      if (netChange >= 40.0) rawScore = 2;
      else if (netChange >= 10.0) rawScore = 1;
      else if (netChange > -10.0) rawScore = 0;
      else if (netChange > -40.0) rawScore = -1;
      else rawScore = -2;
      break;
    case 'NFP':
      if (ind.actual <= 0) {
        rawScore = -2;
        isCriticalShock = true;
      } else {
        if (netChange >= 50) rawScore = 2;
        else if (netChange >= 20) rawScore = 1;
        else if (netChange > -20) rawScore = 0;
        else if (netChange > -50) rawScore = -1;
        else rawScore = -2;
      }
      break;
    case 'TRADE_BAL':
      if (netChange >= 0.5) rawScore = 2;
      else if (netChange >= 0.1) rawScore = 1;
      else if (netChange > -0.1) rawScore = 0;
      else if (netChange > -0.5) rawScore = -1;
      else rawScore = -2;
      break;
    case 'CONFIDENCE':
    case 'INDEX_SMALL':
    case 'SURVEY_5':
    case 'ANZ_BIZ':
      if (netChange >= 4.0) rawScore = 2;
      else if (netChange >= 1.0) rawScore = 1;
      else if (netChange > -1.0) rawScore = 0;
      else if (netChange > -4.0) rawScore = -1;
      else rawScore = -2;
      break;
    default:
      rawScore = netChange > 0 ? 1 : netChange < 0 ? -1 : 0;
  }

  if (!isCriticalShock && rawScore !== 0 && hasForecast && hasPrevious) {
    const prevDelta = parseFloat((ind.actual - (ind.previous as number)).toFixed(4));
    const isInverseType = [
      'UNEMP_RATE',
      'EUR_UNEMP_FIXED',
      'GBP_CLAIMANT',
      'GER_UNEMP_CHANGE',
      'CHF_UNEMP_CHANGE',
    ].includes(ind.type);
    const trendSign = isInverseType ? -Math.sign(prevDelta) : Math.sign(prevDelta);
    if (trendSign !== 0 && trendSign !== Math.sign(rawScore)) {
      rawScore = rawScore > 0 ? rawScore - 1 : rawScore + 1;
    }
  }

  const mult = parseIndicatorWeight(ind.weight);
  const weightedScore = parseFloat((rawScore * mult).toFixed(1));
  return { netChange, score: weightedScore };
}

export function calculateValuationTotals(
  data: Record<string, MacroIndicator[]>
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const c of Object.keys(data)) {
    let sum = 0;
    const list = Array.isArray(data[c]) ? data[c] : [];
    for (const ind of list) {
      sum += evaluateMacroIndicator(ind).score || 0;
    }
    totals[c] = parseFloat(sum.toFixed(1));
  }
  return totals;
}

export function readStoredValuationTotals(): Record<string, number> {
  try {
    const raw = localStorage.getItem(VALUATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const hasG10 = G10_CURRENCIES.some((c) => Array.isArray(parsed[c]));
    if (!hasG10) return {};
    return calculateValuationTotals(parsed as Record<string, MacroIndicator[]>);
  } catch {
    return {};
  }
}
