import { CentralBankSeriesConfig, PolicyTone } from '../types/centralBank';

/**
 * Returns the next upcoming ISO meeting timestamp >= now,
 * or falls back to the latest listed meeting / provided fallback.
 */
export function getNextMeetingDate(meetings: string[], fallback: string): string {
  const now = Date.now();
  const sorted = [...meetings]
    .filter((d) => !isNaN(new Date(d).getTime()))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());

  const upcoming = sorted.find((d) => new Date(d).getTime() >= now);
  if (upcoming) return upcoming;
  return sorted[sorted.length - 1] || fallback;
}

const FED_MEETINGS = [
  '2026-12-09T14:00:00',
  '2027-01-27T14:00:00',
  '2027-03-17T14:00:00',
  '2027-05-05T14:00:00',
  '2027-06-16T14:00:00',
  '2027-07-28T14:00:00',
  '2027-09-22T14:00:00',
  '2027-11-03T14:00:00',
  '2027-12-15T14:00:00',
];

const ECB_MEETINGS = [
  '2026-12-17T14:15:00',
  '2027-02-04T14:15:00',
  '2027-03-18T14:15:00',
  '2027-04-29T14:15:00',
  '2027-06-10T14:15:00',
  '2027-07-22T14:15:00',
  '2027-09-09T14:15:00',
  '2027-10-28T14:15:00',
  '2027-12-16T14:15:00',
];

const BOE_MEETINGS = [
  '2026-12-17T12:00:00',
  '2027-02-04T12:00:00',
  '2027-03-18T12:00:00',
  '2027-05-06T12:00:00',
  '2027-06-17T12:00:00',
  '2027-08-05T12:00:00',
  '2027-09-16T12:00:00',
  '2027-11-04T12:00:00',
  '2027-12-16T12:00:00',
];

const RBA_MEETINGS = [
  '2026-12-08T14:30:00',
  '2027-02-02T14:30:00',
  '2027-03-30T14:30:00',
  '2027-05-18T14:30:00',
  '2027-07-06T14:30:00',
  '2027-08-17T14:30:00',
  '2027-09-28T14:30:00',
  '2027-11-02T14:30:00',
  '2027-12-07T14:30:00',
];

const BOC_MEETINGS = [
  '2026-12-09T10:00:00',
  '2027-01-27T10:00:00',
  '2027-03-10T10:00:00',
  '2027-04-21T10:00:00',
  '2027-06-02T10:00:00',
  '2027-07-21T10:00:00',
  '2027-09-08T10:00:00',
  '2027-10-27T10:00:00',
  '2027-12-08T10:00:00',
];

const RBNZ_MEETINGS = [
  '2027-02-17T14:00:00',
  '2027-04-14T14:00:00',
  '2027-05-26T14:00:00',
  '2027-07-14T14:00:00',
  '2027-08-25T14:00:00',
  '2027-10-06T14:00:00',
  '2027-11-24T14:00:00',
];

const BOJ_MEETINGS = [
  '2026-12-18T12:00:00',
  '2027-01-22T12:00:00',
  '2027-03-19T12:00:00',
  '2027-04-30T12:00:00',
  '2027-06-18T12:00:00',
  '2027-07-30T12:00:00',
  '2027-09-17T12:00:00',
  '2027-10-29T12:00:00',
  '2027-12-17T12:00:00',
];

const SNB_MEETINGS = [
  '2026-12-10T09:30:00',
  '2027-03-18T09:30:00',
  '2027-06-17T09:30:00',
  '2027-09-23T09:30:00',
  '2027-12-16T09:30:00',
];

export const G10_CENTRAL_BANK_CONFIGS: CentralBankSeriesConfig[] = [
  {
    code: 'FED',
    name: 'Federal Reserve (FED)',
    currency: 'USD',
    seriesId: 'DFEDTARU', // Federal Funds Target Range - Upper Limit
    secondarySeriesId: 'DFF',
    bisCountryCode: 'US',
    fallbackRate: 3.75,
    fallbackPreviousRate: 4.00,
    meetings: FED_MEETINGS,
    nextMeeting: getNextMeetingDate(FED_MEETINGS, '2026-12-09T14:00:00'),
    step: 0.25,
    impliedOffset: 0,
  },
  {
    code: 'ECB',
    name: 'European Central Bank (ECB)',
    currency: 'EUR',
    seriesId: 'ECBDFR', // ECB Deposit Facility Rate
    secondarySeriesId: 'IRSTCB01EZM156N',
    bisCountryCode: 'XM',
    fallbackRate: 2.50,
    fallbackPreviousRate: 2.50,
    meetings: ECB_MEETINGS,
    nextMeeting: getNextMeetingDate(ECB_MEETINGS, '2026-12-17T14:15:00'),
    step: 0.25,
    impliedOffset: 0,
  },
  {
    code: 'BOE',
    name: 'Bank of England (BOE)',
    currency: 'GBP',
    seriesId: 'IRSTCB01GBM156N', // Official Bank Rate for United Kingdom
    secondarySeriesId: 'IUDSOIA',
    bisCountryCode: 'GB',
    fallbackRate: 3.75,
    fallbackPreviousRate: 4.00,
    meetings: BOE_MEETINGS,
    nextMeeting: getNextMeetingDate(BOE_MEETINGS, '2026-12-17T12:00:00'),
    step: 0.25,
    impliedOffset: 0,
  },
  {
    code: 'RBA',
    name: 'Reserve Bank of Australia (RBA)',
    currency: 'AUD',
    seriesId: 'IRSTCB01AUM156N', // Cash Rate Target for Australia
    bisCountryCode: 'AU',
    fallbackRate: 4.35,
    fallbackPreviousRate: 4.35,
    meetings: RBA_MEETINGS,
    nextMeeting: getNextMeetingDate(RBA_MEETINGS, '2026-12-08T14:30:00'),
    step: 0.25,
    impliedOffset: 0,
  },
  {
    code: 'BOC',
    name: 'Bank of Canada (BOC)',
    currency: 'CAD',
    seriesId: 'IRSTCB01CAM156N', // Target Rate for Canada
    bisCountryCode: 'CA',
    fallbackRate: 2.25,
    fallbackPreviousRate: 2.50,
    meetings: BOC_MEETINGS,
    nextMeeting: getNextMeetingDate(BOC_MEETINGS, '2026-12-09T10:00:00'),
    step: 0.25,
    impliedOffset: 0,
  },
  {
    code: 'RBNZ',
    name: 'Reserve Bank of NZ (RBNZ)',
    currency: 'NZD',
    seriesId: 'IRSTCB01NZM156N', // Official Cash Rate for New Zealand
    bisCountryCode: 'NZ',
    fallbackRate: 2.50,
    fallbackPreviousRate: 2.75,
    meetings: RBNZ_MEETINGS,
    nextMeeting: getNextMeetingDate(RBNZ_MEETINGS, '2027-02-17T14:00:00'),
    step: 0.25,
    impliedOffset: 0,
  },
  {
    code: 'BOJ',
    name: 'Bank of Japan (BOJ)',
    currency: 'JPY',
    seriesId: 'IRSTCB01JPM156N', // Policy Rate for Japan
    secondarySeriesId: 'INTDSRJPM193N',
    bisCountryCode: 'JP',
    fallbackRate: 1.00,
    fallbackPreviousRate: 0.75,
    meetings: BOJ_MEETINGS,
    nextMeeting: getNextMeetingDate(BOJ_MEETINGS, '2026-12-18T12:00:00'),
    step: 0.25,
    impliedOffset: 0,
  },
  {
    code: 'SNB',
    name: 'Swiss National Bank (SNB)',
    currency: 'CHF',
    seriesId: 'IRSTCB01CHM156N', // Policy Rate for Switzerland
    bisCountryCode: 'CH',
    fallbackRate: 0.00,
    fallbackPreviousRate: 0.00,
    meetings: SNB_MEETINGS,
    nextMeeting: getNextMeetingDate(SNB_MEETINGS, '2026-12-10T09:30:00'),
    step: 0.25,
    impliedOffset: 0,
  },
];

export interface RateMetrics {
  deltaBps: number;
  moveProb: number;
  holdProb: number;
  displayProb: number;
  outcome: 'HIKE' | 'CUT' | 'HOLD';
  moveDirection: 'HIKE' | 'CUT' | 'HOLD';
}

/**
 * Computes consistent forward delta, move vs. hold probabilities, and projected meeting outcome.
 */
export function calculateRateMetrics(
  latestRate: number,
  impliedRate: number,
  step: number = 0.25
): RateMetrics {
  const deltaBps = Number(((impliedRate - latestRate) * 100).toFixed(1));
  const stepBps = Math.max(1, step * 100);
  const moveProb = Math.min(100, Math.max(0, Math.round((Math.abs(deltaBps) / stepBps) * 100)));
  const holdProb = 100 - moveProb;
  const outcome: 'HIKE' | 'CUT' | 'HOLD' =
    deltaBps > stepBps * 0.5 ? 'HIKE' : deltaBps < -stepBps * 0.5 ? 'CUT' : 'HOLD';
  const moveDirection: 'HIKE' | 'CUT' | 'HOLD' =
    deltaBps > 0 ? 'HIKE' : deltaBps < 0 ? 'CUT' : 'HOLD';
  const displayProb = outcome === 'HOLD' ? holdProb : moveProb;

  return {
    deltaBps,
    moveProb,
    holdProb,
    displayProb,
    outcome,
    moveDirection,
  };
}

/**
 * Dynamic Policy Tone Classification Engine
 * Evaluates the policy stance by evaluating:
 * 1. MoM / prior observation delta (most recent vs prior observation)
 * 2. Forward market implied delta (market pricing vs current rate)
 * 3. Meeting outcome projection (Hike, Cut, Hold)
 */
export function calculatePolicyTone(
  latestRate: number,
  previousRate: number | null,
  impliedRate: number,
  outcome: 'HIKE' | 'CUT' | 'HOLD'
): PolicyTone {
  const momDeltaBps =
    previousRate !== null ? Number(((latestRate - previousRate) * 100).toFixed(1)) : 0;
  const forwardDeltaBps = Number(((impliedRate - latestRate) * 100).toFixed(1));

  // Aggressive tightening or full hike priced >= 25 bps
  if (momDeltaBps >= 20 || forwardDeltaBps >= 25) {
    return {
      type: 'STRONGLY_HAWKISH',
      label: 'Strongly Hawkish',
      badgeClass: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30',
      score: 3,
      description:
        'Active monetary tightening phase with aggressive rate hikes and upward revision to terminal rates.',
    };
  }

  // Aggressive easing or full cut priced <= -25 bps
  if (momDeltaBps <= -20 || forwardDeltaBps <= -25) {
    return {
      type: 'STRONGLY_DOVISH',
      label: 'Strongly Dovish',
      badgeClass: 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30',
      score: -3,
      description:
        'Rapid monetary stimulus and emergency rate cuts to combat disinflation or recessionary pressure.',
    };
  }

  // Moderate hike priced or recent hike without dovish reversal
  if ((outcome === 'HIKE' && forwardDeltaBps >= 10) || (momDeltaBps > 5 && forwardDeltaBps >= 0)) {
    return {
      type: 'HAWKISH',
      label: 'Hawkish Bias',
      badgeClass: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30',
      score: 2,
      description:
        'Restrictive posture. Policy rate elevated relative to neutral with tightening lean.',
    };
  }

  // Moderate cut priced or recent cut without hawkish reversal
  if ((outcome === 'CUT' && forwardDeltaBps <= -10) || (momDeltaBps < -5 && forwardDeltaBps <= 0)) {
    return {
      type: 'DOVISH',
      label: 'Dovish Pivot',
      badgeClass: 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30',
      score: -2,
      description:
        'Active easing trajectory; policy rates decreasing to support sovereign growth conditions.',
    };
  }

  // Hold with hawkish forward skew
  if (outcome === 'HOLD' && forwardDeltaBps > 5) {
    return {
      type: 'HAWKISH_HOLD',
      label: 'Hawkish Hold',
      badgeClass: 'text-[#3B82F6] bg-[#3B82F6]/10 border-[#3B82F6]/30',
      score: 1,
      description:
        'Rates held steady at higher levels; communication stresses higher-for-longer regime.',
    };
  }

  // Hold with dovish forward easing
  if (outcome === 'HOLD' && forwardDeltaBps < -5) {
    return {
      type: 'DOVISH_HOLD',
      label: 'Dovish Hold',
      badgeClass: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30',
      score: -1,
      description:
        'Rates paused with guidance opening the door to imminent easing cycles.',
    };
  }

  // Neutral hold / balanced data-dependent (including mixed prior-vs-forward signals)
  return {
    type: 'NEUTRAL',
    label: 'Data-Dependent',
    badgeClass: 'text-[var(--ink-secondary)] bg-[var(--surface-2)] border-[var(--line-strong)]',
    score: 0,
    description:
      'Balanced risks between growth and inflation; decision driven by high-frequency economic surprises.',
  };
}

/**
 * Calculates a 5-point implied path trajectory curve
 */
export function calculateTrajectoryCurve(
  currentRate: number,
  impliedRate: number,
  _step: number = 0.25
): number[] {
  const delta = impliedRate - currentRate;
  const p0 = currentRate;
  const p1 = impliedRate;
  const p2 = Number((p1 + delta * 0.75).toFixed(2));
  const p3 = Number((p2 + delta * 0.5).toFixed(2));
  const p4 = Number((p3 + delta * 0.2).toFixed(2));
  return [Number(p0.toFixed(2)), Number(p1.toFixed(2)), p2, p3, p4];
}

/**
 * Computes human-friendly decision countdowns
 */
export function getMeetingCountdown(nextMeetingStr: string): {
  days: number;
  text: string;
  badgeClass: string;
} {
  const target = new Date(nextMeetingStr);
  const now = new Date();
  if (isNaN(target.getTime())) {
    return {
      days: 0,
      text: '--',
      badgeClass: 'bg-[var(--surface-2)] text-[var(--ink-muted)] border border-[var(--line)]',
    };
  }
  const diffMs = target.getTime() - now.getTime();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffHours < 0) {
    return {
      days: diffDays,
      text: 'Passed',
      badgeClass: 'bg-[var(--surface-2)] text-[var(--ink-faint)] border border-[var(--line)]',
    };
  } else if (diffHours <= 24) {
    return {
      days: 0,
      text: `<${Math.max(1, diffHours)}h left`,
      badgeClass: 'bg-[#EF4444]/10 text-[#EF4444] border border-[#EF4444]/30 font-semibold',
    };
  } else if (diffDays <= 7) {
    return {
      days: diffDays,
      text: `${diffDays}d left`,
      badgeClass: 'bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/30 font-semibold',
    };
  } else {
    return {
      days: diffDays,
      text: `${diffDays}d left`,
      badgeClass: 'bg-[#3B82F6]/10 text-[#3B82F6] border border-[#3B82F6]/30',
    };
  }
}
