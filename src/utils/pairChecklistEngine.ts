import { Language } from '../types';
import { CentralBankRateData } from '../types/centralBank';
import { IntermarketSnapshot } from '../hooks/useIntermarketData';
import { G10_CENTRAL_BANK_CONFIGS } from './centralBankUtils';
import {
  CalendarWeekScope,
  computeWeightedEventScore,
  CurrencyCalendarSummary,
  PendingDirectionalSoftEvent,
  PendingTier1Event,
  readCurrencyCalendarEvents,
} from './calendarToQuantDesk';

export const PAIR_CHECKLIST_STORAGE_KEY = 'kairos_pair_checklist_v1';

export const FX_HIERARCHY = ['EUR', 'GBP', 'AUD', 'NZD', 'USD', 'CAD', 'CHF', 'JPY'] as const;
export type G8Currency = (typeof FX_HIERARCHY)[number];

export interface CanonicalPair {
  symbol: string;
  base: G8Currency;
  quote: G8Currency;
  isMajor: boolean;
}

export const MAJOR_PAIR_SYMBOLS = new Set([
  'EUR/USD',
  'GBP/USD',
  'AUD/USD',
  'NZD/USD',
  'USD/CAD',
  'USD/CHF',
  'USD/JPY',
]);

export const CANONICAL_G8_PAIRS: CanonicalPair[] = (() => {
  const list: CanonicalPair[] = [];
  for (let i = 0; i < FX_HIERARCHY.length; i++) {
    for (let j = i + 1; j < FX_HIERARCHY.length; j++) {
      const base = FX_HIERARCHY[i];
      const quote = FX_HIERARCHY[j];
      const symbol = `${base}/${quote}`;
      list.push({
        symbol,
        base,
        quote,
        isMajor: MAJOR_PAIR_SYMBOLS.has(symbol),
      });
    }
  }
  return list;
})();

export type PillarDirection = 'buy' | 'sell' | 'neutral';
export type TradeDirection = 'buy' | 'sell' | 'none';
export type RiskRegime = 'risk_on' | 'neutral' | 'risk_off';
export type RiskOverride = 'auto' | RiskRegime;
export type OilRegime = 'bullish' | 'neutral' | 'bearish';
export type OilOverride = 'auto' | OilRegime;
export type OilCrashOverride = 'auto' | 'yes' | 'no';
export type PairVerdict = 'a_plus' | 'standard' | 'watch' | 'vetoed' | 'skip';
export type P1Freshness = 'fresh_confirmed' | 'fresh_only' | 'fresh_conflict' | 'prior_only' | 'none';

export interface PairManualEntry {
  ssiLongPct: number | null;
  p5Override: 'auto' | PillarDirection;
  note: string;
  reviewed: boolean;
}

export interface PairChecklistStorageState {
  favorites: string[];
  entries: Record<string, PairManualEntry>;
  riskOverride: RiskOverride;
  oilOverride: OilOverride;
  audRiskOnSurge: boolean;
  calendarScope: CalendarWeekScope;
}

export const DEFAULT_MANUAL_ENTRY: PairManualEntry = {
  ssiLongPct: null,
  p5Override: 'auto',
  note: '',
  reviewed: false,
};

export const DEFAULT_CHECKLIST_STATE: PairChecklistStorageState = {
  favorites: [],
  entries: {},
  riskOverride: 'auto',
  oilOverride: 'auto',
  audRiskOnSurge: false,
  calendarScope: 'both',
};

export function loadPairChecklistState(): PairChecklistStorageState {
  try {
    const raw = localStorage.getItem(PAIR_CHECKLIST_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CHECKLIST_STATE };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_CHECKLIST_STATE };
    const oilOverride: OilOverride =
      parsed.oilOverride === 'bullish' ||
      parsed.oilOverride === 'neutral' ||
      parsed.oilOverride === 'bearish'
        ? parsed.oilOverride
        : parsed.oilCrashOverride === 'yes'
        ? 'bearish'
        : parsed.oilCrashOverride === 'no'
        ? 'neutral'
        : 'auto';
    return {
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites.filter((s: unknown): s is string => typeof s === 'string')
        : [],
      entries:
        parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {},
      riskOverride:
        parsed.riskOverride === 'risk_on' ||
        parsed.riskOverride === 'neutral' ||
        parsed.riskOverride === 'risk_off'
          ? parsed.riskOverride
          : 'auto',
      oilOverride,
      audRiskOnSurge: Boolean(parsed.audRiskOnSurge),
      calendarScope:
        parsed.calendarScope === 'current' ||
        parsed.calendarScope === 'previous' ||
        parsed.calendarScope === 'both'
          ? parsed.calendarScope
          : 'both',
    };
  } catch {
    return { ...DEFAULT_CHECKLIST_STATE };
  }
}

export function savePairChecklistState(state: PairChecklistStorageState): void {
  try {
    localStorage.setItem(PAIR_CHECKLIST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function readPreviousValuationTotals(): Record<string, number> {
  try {
    const raw = localStorage.getItem('forex_dashboard_prev_totals_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    if (parsed.totals && typeof parsed.totals === 'object') {
      return parsed.totals as Record<string, number>;
    }
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

export interface AutoIntermarketRead {
  vix: number | null;
  vixDelta: number | null;
  oil: number | null;
  oilDelta: number | null;
  autoRiskRegime: RiskRegime;
  autoOilRegime: OilRegime;
  autoOilCrashing: boolean;
}

export function deriveAutoRiskRegime(snapshot: IntermarketSnapshot | null): AutoIntermarketRead {
  const vix = snapshot?.series?.VIXCLS?.value ?? null;
  const vixDelta = snapshot?.series?.VIXCLS?.delta ?? null;
  const oil = snapshot?.series?.DCOILWTICO?.value ?? null;
  const oilDelta = snapshot?.series?.DCOILWTICO?.delta ?? null;
  const oilPrev = snapshot?.series?.DCOILWTICO?.prev ?? null;

  let autoRiskRegime: RiskRegime = 'neutral';
  if (vix !== null) {
    if (vix >= 25 || (vix >= 20 && vixDelta !== null && vixDelta >= 1.5)) {
      autoRiskRegime = 'risk_off';
    } else if (vix < 15 || (vix < 18 && vixDelta !== null && vixDelta <= -1.0)) {
      autoRiskRegime = 'risk_on';
    }
  }

  const oilPct = oilPrev !== null && oilPrev > 0 && oilDelta !== null ? oilDelta / oilPrev : null;

  let autoOilRegime: OilRegime = 'neutral';
  if (oilDelta !== null) {
    if (oilDelta >= 1.0 || (oilPct !== null && oilPct >= 0.015)) {
      autoOilRegime = 'bullish';
    } else if (oilDelta <= -1.0 || (oilPct !== null && oilPct <= -0.015)) {
      autoOilRegime = 'bearish';
    }
  }

  const autoOilCrashing = Boolean(
    oilDelta !== null &&
      (oilDelta <= -2.0 || (oilPct !== null && oilPct <= -0.03))
  );

  return {
    vix,
    vixDelta,
    oil,
    oilDelta,
    autoRiskRegime,
    autoOilRegime,
    autoOilCrashing,
  };
}

export function computeIntermarketP4Direction(
  base: string,
  quote: string,
  effectiveRiskRegime: RiskRegime,
  effectiveOilRegime: OilRegime
): PillarDirection {
  const baseTier = CURRENCY_RISK_TIER[base as G8Currency] ?? 0;
  const quoteTier = CURRENCY_RISK_TIER[quote as G8Currency] ?? 0;
  const isCadPair = base === 'CAD' || quote === 'CAD';

  const riskDirScore =
    effectiveRiskRegime === 'risk_on'
      ? Math.sign(baseTier - quoteTier)
      : effectiveRiskRegime === 'risk_off'
      ? Math.sign(quoteTier - baseTier)
      : 0;

  const oilDirScore = !isCadPair
    ? 0
    : effectiveOilRegime === 'bullish'
    ? base === 'CAD'
      ? 1
      : -1
    : effectiveOilRegime === 'bearish'
    ? base === 'CAD'
      ? -1
      : 1
    : 0;

  const p4Combined = riskDirScore + oilDirScore;
  return p4Combined > 0 ? 'buy' : p4Combined < 0 ? 'sell' : 'neutral';
}

const CURRENCY_RISK_TIER: Record<G8Currency, number> = {
  JPY: -2,
  CHF: -2,
  USD: -1,
  EUR: 0,
  GBP: 1,
  CAD: 1,
  AUD: 2,
  NZD: 2,
};

const MAJOR_EVENT_TYPES = new Set([
  'CB Press',
  'Central Bank',
  'Monetary Policy Report',
  'Geopolitics',
  'Fiscal / Bond Yields',
  'Inflation',
  'Employment',
]);

export interface PairEvaluationInput {
  pair: CanonicalPair;
  manual: PairManualEntry;
  cbRatesByCurrency: Record<string, CentralBankRateData>;
  valuationTotals: Record<string, number>;
  prevValuationTotals: Record<string, number>;
  calendarByCurrency: Record<string, CurrencyCalendarSummary>;
  effectiveRiskRegime: RiskRegime;
  effectiveOilRegime: OilRegime;
  effectiveOilCrashing: boolean;
  audRiskOnSurge: boolean;
  language: Language;
}

export interface EvaluatedPairContext {
  pair: CanonicalPair;
  manual: PairManualEntry;
  // P1 Calendar
  baseCalScore: number;
  quoteCalScore: number;
  basePrevScore: number;
  baseCurrScore: number;
  quotePrevScore: number;
  quoteCurrScore: number;
  netCalWeight: number;
  netPrevWeight: number;
  netCurrWeight: number;
  p1Freshness: P1Freshness;
  isWeakPrevBasis: boolean;
  pairWeekRegime: 'abundance' | 'scarcity';
  pendingTier1Events: PendingTier1Event[];
  hasPendingTier1: boolean;
  pendingSoftEvents: PendingDirectionalSoftEvent[];
  imminentSoftEvents: PendingDirectionalSoftEvent[];
  hasImminentSoft: boolean;
  activeEventsCount: number;
  hasMajorCatalyst: boolean;
  p1Direction: TradeDirection;
  // P2 Retail SSI
  p2: PillarDirection;
  ssiLongPct: number | null;
  ssiShortPct: number | null;
  // P3 Valuation
  baseVal: number;
  quoteVal: number;
  valDiff: number;
  baseValWoW: number | null;
  quoteValWoW: number | null;
  hasValuationData: boolean;
  p3: PillarDirection;
  // P4 Risk
  p4: PillarDirection;
  effectiveRiskRegime: RiskRegime;
  effectiveOilRegime: OilRegime;
  effectiveOilCrashing: boolean;
  isCadPair: boolean;
  // P5 Central Banks
  baseCbCode: string;
  quoteCbCode: string;
  baseRate: number;
  quoteRate: number;
  rateDiff: number;
  baseStanceLabel: string;
  quoteStanceLabel: string;
  p5Auto: PillarDirection;
  p5: PillarDirection;
  // Aggregate Verdict
  direction: TradeDirection;
  directionSource: 'calendar' | 'macro' | 'none';
  matchCount: number;
  opposeCount: number;
  verdict: PairVerdict;
  vetoes: string[];
  guardrails: string[];
  confluenceScore: number;
}

export function indexCbRatesByCurrency(
  cbData: Record<string, CentralBankRateData>
): Record<string, CentralBankRateData> {
  const byCcy: Record<string, CentralBankRateData> = {};
  Object.values(cbData).forEach((item) => {
    if (item?.currency) {
      byCcy[item.currency.toUpperCase()] = item;
    }
  });
  return byCcy;
}

export function evaluatePairContext(input: PairEvaluationInput): EvaluatedPairContext {
  const {
    pair,
    manual,
    cbRatesByCurrency,
    valuationTotals,
    prevValuationTotals,
    calendarByCurrency,
    effectiveRiskRegime,
    effectiveOilRegime,
    effectiveOilCrashing,
    audRiskOnSurge,
    language,
  } = input;
  const isEs = language === 'es';
  const { base, quote } = pair;

  // 1. P1: Calendar & News Divergence (Tier-Weighted + Pending Tier-1 Radar)
  const baseCal = calendarByCurrency[base];
  const quoteCal = calendarByCurrency[quote];
  const baseEvents = baseCal?.events ?? [];
  const quoteEvents = quoteCal?.events ?? [];
  const pendingTier1Events: PendingTier1Event[] = [
    ...(baseCal?.pendingTier1 ?? []),
    ...(quoteCal?.pendingTier1 ?? []),
  ];
  const hasPendingTier1 = pendingTier1Events.length > 0;
  const pairWeekRegime: 'abundance' | 'scarcity' =
    baseCal?.hasCurrentHardOrCb || quoteCal?.hasCurrentHardOrCb || hasPendingTier1
      ? 'abundance'
      : 'scarcity';

  let basePrevScore = 0;
  let baseCurrScore = 0;
  baseEvents.forEach((ev) => {
    const w = computeWeightedEventScore(ev.score, ev.tier, ev.week, pairWeekRegime);
    if (ev.week === 'previous') basePrevScore += w;
    else baseCurrScore += w;
  });

  let quotePrevScore = 0;
  let quoteCurrScore = 0;
  quoteEvents.forEach((ev) => {
    const w = computeWeightedEventScore(ev.score, ev.tier, ev.week, pairWeekRegime);
    if (ev.week === 'previous') quotePrevScore += w;
    else quoteCurrScore += w;
  });

  basePrevScore = parseFloat(basePrevScore.toFixed(1));
  baseCurrScore = parseFloat(baseCurrScore.toFixed(1));
  quotePrevScore = parseFloat(quotePrevScore.toFixed(1));
  quoteCurrScore = parseFloat(quoteCurrScore.toFixed(1));

  const baseCalScore = parseFloat((basePrevScore + baseCurrScore).toFixed(1));
  const quoteCalScore = parseFloat((quotePrevScore + quoteCurrScore).toFixed(1));
  const netCalWeight = parseFloat((baseCalScore - quoteCalScore).toFixed(1));
  const netPrevWeight = parseFloat((basePrevScore - quotePrevScore).toFixed(1));
  const netCurrWeight = parseFloat((baseCurrScore - quoteCurrScore).toFixed(1));

  const allPairEvents = [...baseEvents, ...quoteEvents];
  const activeEventsCount = allPairEvents.length;
  const hasCurrentWeekEvents = allPairEvents.some((ev) => ev.week === 'current');
  const hasPrevWeekEvents = allPairEvents.some((ev) => ev.week === 'previous');
  const p1Freshness: P1Freshness =
    activeEventsCount === 0
      ? 'none'
      : !hasCurrentWeekEvents && hasPrevWeekEvents
      ? 'prior_only'
      : !hasPrevWeekEvents && hasCurrentWeekEvents
      ? 'fresh_only'
      : netPrevWeight !== 0 &&
        netCurrWeight !== 0 &&
        Math.sign(netPrevWeight) !== Math.sign(netCurrWeight)
      ? 'fresh_conflict'
      : netCurrWeight === 0 && netPrevWeight !== 0
      ? 'prior_only'
      : 'fresh_confirmed';
  const hasMajorCatalyst = allPairEvents.some(
    (ev) =>
      (ev.bias === 'very_bullish' || ev.bias === 'very_bearish') &&
      MAJOR_EVENT_TYPES.has(ev.type)
  );
  const p1Direction: TradeDirection =
    netCalWeight >= 0.5 ? 'buy' : netCalWeight <= -0.5 ? 'sell' : 'none';
  const hasPriorHardOrCb = allPairEvents.some(
    (ev) => ev.week === 'previous' && (ev.tier === 'cb_king' || ev.tier === 'hard')
  );
  const isWeakPrevBasis =
    p1Freshness === 'prior_only' &&
    p1Direction !== 'none' &&
    !hasPriorHardOrCb &&
    Math.abs(netPrevWeight) < 1.5;

  const pendingSoftEvents: PendingDirectionalSoftEvent[] = [
    ...(baseCal?.pendingDirectionalSoft ?? []),
    ...(quoteCal?.pendingDirectionalSoft ?? []),
  ].sort((a, b) => (a.minutesUntil ?? 9999) - (b.minutesUntil ?? 9999));
  const imminentSoftEvents = pendingSoftEvents.filter((ev) => ev.isImminent);
  const hasImminentSoft = imminentSoftEvents.length > 0;

  // 2. P5: Central Banks & Interest Rates
  const baseCb = cbRatesByCurrency[base];
  const quoteCb = cbRatesByCurrency[quote];
  const baseCfg = G10_CENTRAL_BANK_CONFIGS.find((c) => c.currency === base);
  const quoteCfg = G10_CENTRAL_BANK_CONFIGS.find((c) => c.currency === quote);
  const baseCbCode = baseCb?.code ?? baseCfg?.code ?? base;
  const quoteCbCode = quoteCb?.code ?? quoteCfg?.code ?? quote;
  const baseRate = baseCb?.latestRate ?? baseCfg?.fallbackRate ?? 0;
  const quoteRate = quoteCb?.latestRate ?? quoteCfg?.fallbackRate ?? 0;
  const rateDiff = parseFloat((baseRate - quoteRate).toFixed(2));
  const baseStanceScore = baseCb?.policyStance?.score ?? 0;
  const quoteStanceScore = quoteCb?.policyStance?.score ?? 0;
  const stanceDiff = baseStanceScore - quoteStanceScore;
  const baseStanceLabel = baseCb?.policyStance?.label ?? 'ON HOLD';
  const quoteStanceLabel = quoteCb?.policyStance?.label ?? 'ON HOLD';

  // Class 03, 28, 39, 51, 55: Policy trajectory (hiking vs cutting stance) leads FX expectations ahead of static spot rate carry
  const p5Auto: PillarDirection =
    stanceDiff >= 1
      ? 'buy'
      : stanceDiff <= -1
      ? 'sell'
      : rateDiff > 0.1
      ? 'buy'
      : rateDiff < -0.1
      ? 'sell'
      : 'neutral';
  const p5: PillarDirection = manual.p5Override === 'auto' ? p5Auto : manual.p5Override;

  // 3. P3: Currency Valuation / Strength
  const hasValuationData = Object.keys(valuationTotals).length > 0;
  const baseVal = valuationTotals[base] ?? 0;
  const quoteVal = valuationTotals[quote] ?? 0;
  const valDiff = parseFloat((baseVal - quoteVal).toFixed(1));
  const baseValWoW =
    typeof prevValuationTotals[base] === 'number'
      ? parseFloat((baseVal - prevValuationTotals[base]).toFixed(1))
      : null;
  const quoteValWoW =
    typeof prevValuationTotals[quote] === 'number'
      ? parseFloat((quoteVal - prevValuationTotals[quote]).toFixed(1))
      : null;
  const p3: PillarDirection =
    hasValuationData && valDiff >= 2
      ? 'buy'
      : hasValuationData && valDiff <= -2
      ? 'sell'
      : 'neutral';

  // 4. P4: Risk Sentiment & Commodities
  const isCadPair = base === 'CAD' || quote === 'CAD';
  const p4: PillarDirection = computeIntermarketP4Direction(
    base,
    quote,
    effectiveRiskRegime,
    effectiveOilRegime
  );

  // 5. P2: Retail Sentiment (SSI) — Contrarian
  const ssiLongPct =
    typeof manual.ssiLongPct === 'number' && Number.isFinite(manual.ssiLongPct)
      ? Math.max(0, Math.min(100, Math.round(manual.ssiLongPct)))
      : null;
  const ssiShortPct = ssiLongPct !== null ? 100 - ssiLongPct : null;
  const p2: PillarDirection =
    ssiLongPct === null
      ? 'neutral'
      : ssiLongPct >= 70
      ? 'sell'
      : ssiLongPct <= 30
      ? 'buy'
      : 'neutral';

  // Direction & Macro Bias
  const macroScore =
    (p5 === 'buy' ? 2 : p5 === 'sell' ? -2 : 0) +
    (p3 === 'buy' ? 1 : p3 === 'sell' ? -1 : 0) +
    (p4 === 'buy' ? 1 : p4 === 'sell' ? -1 : 0) +
    (p2 === 'buy' ? 1 : p2 === 'sell' ? -1 : 0);
  const macroDirection: TradeDirection =
    macroScore > 0 ? 'buy' : macroScore < 0 ? 'sell' : 'none';

  const direction: TradeDirection = p1Direction !== 'none' ? p1Direction : macroDirection;
  const directionSource: 'calendar' | 'macro' | 'none' =
    p1Direction !== 'none' ? 'calendar' : macroDirection !== 'none' ? 'macro' : 'none';
  const oppositeDirection: TradeDirection =
    direction === 'buy' ? 'sell' : direction === 'sell' ? 'buy' : 'none';

  // Match / Oppose counts across P2–P5
  let matchCount = 0;
  let opposeCount = 0;
  if (direction !== 'none') {
    ([p2, p3, p4, p5] as PillarDirection[]).forEach((pillarDir) => {
      if (pillarDir === direction) matchCount++;
      else if (pillarDir === oppositeDirection) opposeCount++;
    });
  }

  const buyingCcy = direction === 'buy' ? base : direction === 'sell' ? quote : '';
  const sellingCcy = direction === 'buy' ? quote : direction === 'sell' ? base : '';

  // Red-Light Vetoes & Guardrails (1-to-1 with Trade Selection Playbook)
  const vetoes: string[] = [];
  const guardrails: string[] = [];

  if (direction !== 'none') {
    // 1. SSI 85–99% with you
    if (
      (direction === 'buy' && ssiLongPct !== null && ssiLongPct >= 85) ||
      (direction === 'sell' && ssiLongPct !== null && ssiLongPct <= 15)
    ) {
      vetoes.push(
        isEs
          ? `Veto SSI (${ssiLongPct}% Long): 85–99% del público está en tu misma dirección — ESPERA o cambia de par.`
          : `SSI Red-Light Veto (${ssiLongPct}% Long): 85–99% of retail is trading with you — WAIT or switch pairs.`
      );
    }

    // 2. VIX Risk-Off Veto
    if (
      effectiveRiskRegime === 'risk_off' &&
      (['JPY', 'CHF'].includes(sellingCcy) || ['AUD', 'GBP'].includes(buyingCcy))
    ) {
      vetoes.push(
        isEs
          ? `Veto Risk-Off (VIX): NO vender refugios (JPY/CHF) ni comprar riesgo (AUD/GBP) en pánico.`
          : `Risk-Off VIX Veto: Do NOT sell safe havens (JPY/CHF) or buy risk (AUD/GBP) during VIX fear.`
      );
    }

    // 3. Oil Crash CAD Buy Veto
    if (effectiveOilCrashing && buyingCcy === 'CAD') {
      vetoes.push(
        isEs
          ? `Veto Crudo WTI: Petróleo cayendo con fuerza — NO comprar CAD.`
          : `Crude Oil Veto: WTI oil is crashing — do NOT buy CAD.`
      );
    }

    // 4. AUD Risk-On Short Veto
    if ((effectiveRiskRegime === 'risk_on' || audRiskOnSurge) && sellingCcy === 'AUD') {
      vetoes.push(
        isEs
          ? `Veto Risk-On AUD: No vender AUD en swing mientras el apetito por riesgo / materias primas suben.`
          : `AUD Risk-On Veto: Do NOT swing-short AUD while risk appetite / commodities are surging.`
      );
    }

    // 5. CB ("El Rey") Opposition Veto (when P1 is active)
    if (p1Direction !== 'none' && p5 === oppositeDirection && !hasMajorCatalyst) {
      vetoes.push(
        isEs
          ? `Veto Banco Central (P5 "El Rey"): Tasas/BC en contra sin un catalizador mayor nuevo.`
          : `Central Bank Veto (P5 "The King"): Rates/CB oppose your P1 direction without a brand-new major catalyst.`
      );
    }

    // 6. Contradiction Veto (when P1 is active)
    if (p1Direction !== 'none' && opposeCount >= matchCount) {
      vetoes.push(
        isEs
          ? `Veto Contradicción: Pilares en contra (${opposeCount}) ≥ pilares a favor (${matchCount}).`
          : `Contradiction Veto: Opposing pillars (${opposeCount}) ≥ matching pillars (${matchCount}).`
      );
    }
  }

  // Non-blocking Guardrails
  if (hasPendingTier1) {
    const preview = pendingTier1Events
      .slice(0, 3)
      .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
      .join(' · ');
    const more = pendingTier1Events.length > 3 ? ` +${pendingTier1Events.length - 3}` : '';
    guardrails.push(
      isEs
        ? `APARCAR DIVISA — Evento(s) Tier-1 / BC Pendiente(s): ${preview}${more}. Espera la publicación antes de entrar (no apuestes antes de noticias de alto impacto).`
        : `PARK CURRENCY — Pending Tier-1 / CB Event(s): ${preview}${more}. Wait for the print before entering (do not gamble into High-Impact news).`
    );
  }
  if (hasImminentSoft) {
    const preview = imminentSoftEvents
      .slice(0, 2)
      .map((ev) => {
        const timing =
          ev.minutesUntil !== null && ev.minutesUntil > 0
            ? isEs
              ? `en ${ev.minutesUntil}m`
              : `in ${ev.minutesUntil}m`
            : isEs
            ? 'en vivo/pendiente'
            : 'live/pending';
        return `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time}, ${timing})` : ` (${timing})`}`;
      })
      .join(' · ');
    guardrails.push(
      isEs
        ? `DATO BLANDO INMINENTE — ${preview}: Espera la publicación antes de entrar; si rompe L.E. en tu contra, descarta el par.`
        : `SOFT RELEASE SOON — ${preview}: Wait for the print before clicking entry; if it breaks L.E. against your bias, skip the pair.`
    );
  } else if (pendingSoftEvents.length > 0) {
    const preview = pendingSoftEvents
      .slice(0, 2)
      .map((ev) => `${ev.ccy}: ${ev.event}${ev.time ? ` (${ev.time})` : ''}`)
      .join(' · ');
    const more = pendingSoftEvents.length > 2 ? ` +${pendingSoftEvents.length - 2}` : '';
    guardrails.push(
      isEs
        ? `Dato(s) Blando(s) Hoy: ${preview}${more}. Operable ahora en Semana de Escasez; solo evita entrar 15–30 min antes de la publicación.`
        : `Today’s Soft Release(s): ${preview}${more}. Actionable now in a Scarcity Week, just avoid entering 15–30m ahead of the print.`
    );
  }
  if (p1Freshness === 'prior_only') {
    guardrails.push(
      isWeakPrevBasis
        ? isEs
          ? 'Base Previa Débil (P1): El arrastre proviene solo de datos blandos menores de la semana pasada (sin BC/Dato Duro y |Ant| < 1.5) — retenido en OBSERVAR hasta confirmación nueva.'
          : 'Weak Prior Basis (P1): Carryover comes only from minor soft prior-week data (no CB/Hard print & |Prev| < 1.5) — held at WATCH until fresh confirmation arrives.'
        : isEs
        ? 'Solo Sesgo Previo (P1): Sin catalizadores nuevos esta semana — válido en Semanas Escasas; verifica squawks en vivo (Financial Juice) y aparca antes de noticias de alto impacto.'
        : 'Prior Bias Only (P1): 100% Prior Week events with no fresh catalysts yet — valid in Scarcity Weeks; verify live squawks (Financial Juice) and park before upcoming high-impact releases.'
    );
  } else if (p1Freshness === 'fresh_conflict') {
    guardrails.push(
      isEs
        ? 'Cambio de Sesgo (P1): Los datos de esta semana contradicen el Sesgo Previo — en Semanas Abundantes el dato duro actual prevalece.'
        : 'Direction Shift (P1): This week’s net calendar data opposes Prior Week bias — in Abundance Weeks fresh hard data overrides prior bias.'
    );
  }
  if (effectiveRiskRegime === 'risk_on' && sellingCcy === 'NZD') {
    guardrails.push(
      isEs
        ? 'Precaución Risk-On NZD: Vender NZD (divisa commodity) contra un entorno Risk-On / materias primas al alza añade riesgo de ruptura alcista.'
        : 'NZD Risk-On Caution: Shorting commodity currency NZD into a Risk-On / rising-commodities regime carries elevated upside breakout risk.'
    );
  }
  if (base === 'CHF' || quote === 'CHF') {
    guardrails.push(
      isEs
        ? 'Regla CHF: Trazar zonas SOLO en 4H (NUNCA 1H). BNS muy intervencionista.'
        : 'CHF Rule: Draw reaction zones on 4H ONLY (NEVER 1H). SNB is highly interventionist.'
    );
  }
  if (
    (base === 'AUD' && quote === 'NZD') ||
    (base === 'NZD' && quote === 'AUD') ||
    (base === 'EUR' && quote === 'GBP') ||
    (base === 'GBP' && quote === 'EUR')
  ) {
    guardrails.push(
      isEs
        ? 'Par Bandera Correlacionado (~90%, Clases 06/39): Ambas economías se mueven juntas en riesgo global — operar SOLO con divergencia doméstica clara de BC o IPC/Empleo.'
        : 'Correlated Flag Pair (~90%, Classes 06/39): Both economies move together on global risk — trade ONLY on clear domestic CB or CPI/Jobs divergence.'
    );
  }
  if (sellingCcy === 'CHF') {
    guardrails.push(
      isEs
        ? 'Corto en CHF: Riesgo de short squeeze en pánico + superávit comercial.'
        : 'Shorting CHF: Risk-off short-squeeze risk + persistent current-account surplus.'
    );
  }

  // Verdict Classification
  const meets3Or1 = Math.abs(netCalWeight) >= 1.5 || hasMajorCatalyst || matchCount >= 3;
  let verdict: PairVerdict = 'skip';

  if (direction === 'none') {
    verdict = 'skip';
  } else if (vetoes.length > 0) {
    verdict = 'vetoed';
  } else if (p1Direction !== 'none') {
    if (isWeakPrevBasis) {
      verdict = matchCount >= 2 && opposeCount === 0 ? 'watch' : 'skip';
    } else {
      const isApproved = activeEventsCount > 0 && matchCount >= 2 && meets3Or1;
      const isAPlus = isApproved && opposeCount === 0 && matchCount >= 3 && p5 === p1Direction && !hasPendingTier1;
      verdict = isAPlus ? 'a_plus' : isApproved ? 'standard' : 'skip';
    }
  } else {
    // Macro-aligned pair waiting for a P1 Calendar catalyst
    verdict = matchCount >= 2 && opposeCount === 0 && p5 === macroDirection ? 'watch' : 'skip';
  }

  // Confluence Rank Score
  const verdictBase: Record<PairVerdict, number> = {
    a_plus: 400,
    standard: 300,
    watch: 200,
    skip: 100,
    vetoed: 0,
  };
  const confluenceScore = parseFloat(
    (
      verdictBase[verdict] +
      matchCount * 20 -
      opposeCount * 25 +
      Math.min(Math.abs(netCalWeight), 8) * 5 +
      Math.min(Math.abs(valDiff), 12) * 2 +
      Math.min(Math.abs(rateDiff), 5) * 4 +
      (ssiLongPct !== null ? 4 : 0)
    ).toFixed(1)
  );

  return {
    pair,
    manual,
    baseCalScore,
    quoteCalScore,
    basePrevScore,
    baseCurrScore,
    quotePrevScore,
    quoteCurrScore,
    netCalWeight,
    netPrevWeight,
    netCurrWeight,
    p1Freshness,
    isWeakPrevBasis,
    pairWeekRegime,
    pendingTier1Events,
    hasPendingTier1,
    pendingSoftEvents,
    imminentSoftEvents,
    hasImminentSoft,
    activeEventsCount,
    hasMajorCatalyst,
    p1Direction,
    p2,
    ssiLongPct,
    ssiShortPct,
    baseVal,
    quoteVal,
    valDiff,
    baseValWoW,
    quoteValWoW,
    hasValuationData,
    p3,
    p4,
    effectiveRiskRegime,
    effectiveOilRegime,
    effectiveOilCrashing,
    isCadPair,
    baseCbCode,
    quoteCbCode,
    baseRate,
    quoteRate,
    rateDiff,
    baseStanceLabel,
    quoteStanceLabel,
    p5Auto,
    p5,
    direction,
    directionSource,
    matchCount,
    opposeCount,
    verdict,
    vetoes,
    guardrails,
    confluenceScore,
  };
}

export function buildQuantDeskPayloadFromPair(
  ctx: EvaluatedPairContext,
  calendarScope: CalendarWeekScope,
  intermarketSnapshot: IntermarketSnapshot | null,
  language: Language
) {
  const { base, quote } = ctx.pair;
  const baseCal = readCurrencyCalendarEvents(base, calendarScope, language);
  const quoteCal = readCurrencyCalendarEvents(quote, calendarScope, language);

  const baseEvents =
    baseCal.events.length > 0
      ? baseCal.events.map((ev) => ({ type: ev.type, bias: ev.bias, note: ev.note, week: ev.week, tier: ev.tier }))
      : [{ type: 'none', bias: 'none', note: '', week: 'current' as const }];
  const quoteEvents =
    quoteCal.events.length > 0
      ? quoteCal.events.map((ev) => ({ type: ev.type, bias: ev.bias, note: ev.note, week: ev.week, tier: ev.tier }))
      : [{ type: 'none', bias: 'none', note: '', week: 'current' as const }];

  const vix = intermarketSnapshot?.series?.VIXCLS?.value;
  const oil = intermarketSnapshot?.series?.DCOILWTICO?.value;
  const bps = Math.round(ctx.rateDiff * 100);
  const bpsSigned = `${bps >= 0 ? '+' : ''}${bps} bps`;

  const regimeLabel =
    ctx.effectiveRiskRegime === 'risk_off'
      ? 'Risk-Off'
      : ctx.effectiveRiskRegime === 'risk_on'
      ? 'Risk-On'
      : 'Neutral';

  const oilLabel = ctx.effectiveOilCrashing
    ? 'Oil Crashing'
    : ctx.effectiveOilRegime === 'bullish'
    ? 'Oil Bullish'
    : ctx.effectiveOilRegime === 'bearish'
    ? 'Oil Bearish'
    : 'Oil Neutral';

  return {
    baseCurrency: base,
    quoteCurrency: quote,
    calendarScope,
    noteCB: `${ctx.baseCbCode} ${ctx.baseRate.toFixed(2)}% vs ${ctx.quoteCbCode} ${ctx.quoteRate.toFixed(2)}% (${bpsSigned})`,
    noteGeo: '',
    p4Vix: typeof vix === 'number' ? vix.toFixed(2) : '',
    p4Oil: typeof oil === 'number' ? oil.toFixed(2) : '',
    p4Gold: '',
    p4Notes: `${regimeLabel} · ${oilLabel}${ctx.ssiLongPct !== null ? ` · SSI ${ctx.ssiLongPct}% Long` : ''}`,
    p5Notes: ctx.manual.note || '',
    executionModel: 'standard_principal',
    accountMode: 'challenge',
    weekRegime: ctx.pairWeekRegime,
    preTradeChecks: {
      noPendingNews: false,
      activeSession: false,
      extramacroChecked: false,
      cleanZone: false,
      validPattern: false,
      noOverexposure: false,
      controlZone: false,
    },
    state: {
      p2: ctx.p2,
      p3: ctx.p3,
      p4: ctx.p4,
      p5: ctx.p5,
    },
    baseEvents,
    quoteEvents,
  };
}
