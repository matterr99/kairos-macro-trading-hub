import {
  CentralBankSeriesConfig,
  HistoricalRatePoint,
  PolicyStance,
} from '../types/centralBank';

export const BANK_CHART_COLORS: Record<string, string> = {
  FED: '#3B82F6',
  ECB: '#EC4899',
  BOJ: '#EAB308',
  BOE: '#EF4444',
  BOC: '#94A3B8',
  RBA: '#10B981',
  RBNZ: '#06B6D4',
  SNB: '#A855F7',
};

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const BASE_24M_MONTHS = [
  '2024-12',
  '2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
  '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
  '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
  '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
];

function buildStepMonths(
  changes: Array<{ date: string; rate: number }>
): Array<{ date: string; rate: number }> {
  let active = changes[0]?.rate ?? 0;
  let idx = 0;
  return BASE_24M_MONTHS.map((m) => {
    while (idx < changes.length && changes[idx].date <= m) {
      active = changes[idx].rate;
      idx++;
    }
    return { date: m, rate: active };
  });
}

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
    seriesId: 'DFEDTARU',
    secondarySeriesId: 'DFF',
    bisCountryCode: 'US',
    fallbackRate: 4.00,
    fallbackPreviousRate: 3.75,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 4.50 },
      { date: '2025-09', rate: 4.25 },
      { date: '2025-11', rate: 4.00 },
      { date: '2026-03', rate: 3.75 },
      { date: '2026-10', rate: 4.00 },
    ]),
    meetings: FED_MEETINGS,
    nextMeeting: getNextMeetingDate(FED_MEETINGS, '2026-12-09T14:00:00'),
    step: 0.25,
  },
  {
    code: 'ECB',
    name: 'European Central Bank (ECB)',
    currency: 'EUR',
    seriesId: 'ECBDFR',
    secondarySeriesId: 'IRSTCB01EZM156N',
    bisCountryCode: 'XM',
    fallbackRate: 2.50,
    fallbackPreviousRate: 2.50,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 3.00 },
      { date: '2025-01', rate: 2.75 },
      { date: '2025-03', rate: 2.50 },
      { date: '2025-06', rate: 2.25 },
      { date: '2026-09', rate: 2.50 },
    ]),
    meetings: ECB_MEETINGS,
    nextMeeting: getNextMeetingDate(ECB_MEETINGS, '2026-12-17T14:15:00'),
    step: 0.25,
  },
  {
    code: 'BOE',
    name: 'Bank of England (BOE)',
    currency: 'GBP',
    seriesId: 'IRSTCB01GBM156N',
    secondarySeriesId: 'IUDSOIA',
    bisCountryCode: 'GB',
    fallbackRate: 3.75,
    fallbackPreviousRate: 3.75,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 4.75 },
      { date: '2025-02', rate: 4.50 },
      { date: '2025-05', rate: 4.25 },
      { date: '2025-08', rate: 4.00 },
      { date: '2026-02', rate: 3.75 },
    ]),
    meetings: BOE_MEETINGS,
    nextMeeting: getNextMeetingDate(BOE_MEETINGS, '2026-12-17T12:00:00'),
    step: 0.25,
  },
  {
    code: 'RBA',
    name: 'Reserve Bank of Australia (RBA)',
    currency: 'AUD',
    seriesId: 'IRSTCB01AUM156N',
    bisCountryCode: 'AU',
    fallbackRate: 4.60,
    fallbackPreviousRate: 4.60,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 4.35 },
      { date: '2025-02', rate: 4.10 },
      { date: '2025-05', rate: 3.85 },
      { date: '2026-02', rate: 4.10 },
      { date: '2026-06', rate: 4.35 },
      { date: '2026-09', rate: 4.60 },
    ]),
    meetings: RBA_MEETINGS,
    nextMeeting: getNextMeetingDate(RBA_MEETINGS, '2026-12-08T14:30:00'),
    step: 0.25,
  },
  {
    code: 'BOC',
    name: 'Bank of Canada (BOC)',
    currency: 'CAD',
    seriesId: 'IRSTCB01CAM156N',
    bisCountryCode: 'CA',
    fallbackRate: 2.50,
    fallbackPreviousRate: 2.25,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 3.25 },
      { date: '2025-01', rate: 3.00 },
      { date: '2025-03', rate: 2.75 },
      { date: '2025-09', rate: 2.50 },
      { date: '2026-01', rate: 2.25 },
      { date: '2026-10', rate: 2.50 },
    ]),
    meetings: BOC_MEETINGS,
    nextMeeting: getNextMeetingDate(BOC_MEETINGS, '2026-12-09T10:00:00'),
    step: 0.25,
  },
  {
    code: 'RBNZ',
    name: 'Reserve Bank of NZ (RBNZ)',
    currency: 'NZD',
    seriesId: 'IRSTCB01NZM156N',
    bisCountryCode: 'NZ',
    fallbackRate: 2.75,
    fallbackPreviousRate: 2.75,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 4.25 },
      { date: '2025-02', rate: 3.75 },
      { date: '2025-04', rate: 3.50 },
      { date: '2025-07', rate: 3.25 },
      { date: '2025-10', rate: 3.00 },
      { date: '2026-04', rate: 2.75 },
    ]),
    meetings: RBNZ_MEETINGS,
    nextMeeting: getNextMeetingDate(RBNZ_MEETINGS, '2027-02-17T14:00:00'),
    step: 0.25,
  },
  {
    code: 'BOJ',
    name: 'Bank of Japan (BOJ)',
    currency: 'JPY',
    seriesId: 'IRSTCB01JPM156N',
    secondarySeriesId: 'INTDSRJPM193N',
    bisCountryCode: 'JP',
    fallbackRate: 1.25,
    fallbackPreviousRate: 1.00,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 0.25 },
      { date: '2025-01', rate: 0.50 },
      { date: '2025-10', rate: 0.75 },
      { date: '2026-03', rate: 1.00 },
      { date: '2026-10', rate: 1.25 },
    ]),
    meetings: BOJ_MEETINGS,
    nextMeeting: getNextMeetingDate(BOJ_MEETINGS, '2026-12-18T12:00:00'),
    step: 0.25,
  },
  {
    code: 'SNB',
    name: 'Swiss National Bank (SNB)',
    currency: 'CHF',
    seriesId: 'IRSTCB01CHM156N',
    bisCountryCode: 'CH',
    fallbackRate: 0.00,
    fallbackPreviousRate: 0.00,
    fallbackHistory: buildStepMonths([
      { date: '2024-12', rate: 0.50 },
      { date: '2025-03', rate: 0.25 },
      { date: '2025-06', rate: 0.00 },
    ]),
    meetings: SNB_MEETINGS,
    nextMeeting: getNextMeetingDate(SNB_MEETINGS, '2026-12-10T09:30:00'),
    step: 0.25,
  },
];

export function formatMeetingDateShort(isoOrDate: string): string {
  const datePart = String(isoOrDate || '').split('T')[0];
  const m = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoOrDate;
  const monthIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  return `${SHORT_MONTHS[monthIdx]} ${m[3]}, ${m[1]}`;
}

export const MAX_LIVE_RATE_AGE_DAYS = 90;

export function isFreshRateDate(
  dateStr: string,
  maxAgeDays: number = MAX_LIVE_RATE_AGE_DAYS,
  referenceMs: number = Date.now()
): boolean {
  const clean = String(dateStr || '').trim();
  let obsMs = 0;
  const full = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (full) {
    obsMs = Date.UTC(Number(full[1]), Number(full[2]) - 1, Number(full[3]));
  } else {
    const month = clean.match(/^(\d{4})-(\d{2})/);
    if (month) {
      obsMs = Date.UTC(Number(month[1]), Number(month[2]), 0);
    }
  }
  if (!obsMs || !Number.isFinite(obsMs)) return false;
  return referenceMs - obsMs <= maxAgeDays * 86400000 && obsMs <= referenceMs + 7 * 86400000;
}

export function parseHistoryTimestamp(dateStr: string): number {
  const clean = String(dateStr || '').trim();
  const full = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (full) {
    return Date.UTC(Number(full[1]), Number(full[2]) - 1, Number(full[3]));
  }
  const month = clean.match(/^(\d{4})-(\d{2})/);
  if (month) {
    return Date.UTC(Number(month[1]), Number(month[2]) - 1, 15);
  }
  const parsed = Date.parse(clean);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatHistoryMonthLabel(dateStr: string): string {
  const clean = String(dateStr || '').trim();
  const full = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (full) {
    const idx = Math.max(0, Math.min(11, Number(full[2]) - 1));
    return `${SHORT_MONTHS[idx]} ${full[3]}, ${full[1]}`;
  }
  const month = clean.match(/^(\d{4})-(\d{2})/);
  if (month) {
    const idx = Math.max(0, Math.min(11, Number(month[2]) - 1));
    return `${SHORT_MONTHS[idx]} ${month[1]}`;
  }
  return clean || '--';
}

/**
 * Returns sorted upcoming meeting ISO strings (>= referenceMs), capped at maxCount.
 */
export function getUpcomingMeetings(
  meetings: string[],
  maxCount: number = 9,
  referenceMs: number = Date.now()
): string[] {
  const sorted = [...meetings]
    .filter((d) => !Number.isNaN(new Date(d).getTime()))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());

  const upcoming = sorted.filter((d) => new Date(d).getTime() >= referenceMs);
  if (upcoming.length > 0) {
    return upcoming.slice(0, maxCount);
  }
  return sorted.length > 0 ? [sorted[sorted.length - 1]] : [];
}

/**
 * Normalizes remote 24M history or anchors fallback history with the latest live spot rate.
 */
export function normalizeBankHistory(params: {
  remoteHistory?: Array<{ date: string; rate: number }>;
  fallbackHistory: Array<{ date: string; rate: number }>;
  latestRate: number;
  latestDate: string;
}): { history: HistoricalRatePoint[]; hasLiveHistory: boolean } {
  const { remoteHistory, fallbackHistory, latestRate, latestDate } = params;

  const cleanSeries = (raw: Array<{ date: string; rate: number }>): HistoricalRatePoint[] => {
    const byMonth = new Map<string, HistoricalRatePoint>();
    const sorted = [...raw]
      .filter((item) => item && item.date && typeof item.rate === 'number' && Number.isFinite(item.rate))
      .map((item) => ({
        date: String(item.date).trim(),
        timestamp: parseHistoryTimestamp(item.date),
        label: formatHistoryMonthLabel(item.date),
        rate: Number(item.rate.toFixed(4)),
      }))
      .filter((item) => item.timestamp > 0)
      .sort((a, b) => a.timestamp - b.timestamp);

    for (const pt of sorted) {
      byMonth.set(pt.date.slice(0, 7), pt);
    }
    return Array.from(byMonth.values()).sort((a, b) => a.timestamp - b.timestamp);
  };

  const cleanedRemote = Array.isArray(remoteHistory) ? cleanSeries(remoteHistory) : [];
  const hasLiveHistory =
    cleanedRemote.length >= 3 &&
    isFreshRateDate(cleanedRemote[cleanedRemote.length - 1].date);
  const base = hasLiveHistory ? cleanedRemote : cleanSeries(fallbackHistory);

  // Anchor final observation with live spot latestRate/latestDate
  const safeLatestRate = Number(latestRate.toFixed(4));
  const safeLatestDate = latestDate || (base[base.length - 1]?.date ?? '2026-11');
  const latestMonth = safeLatestDate.slice(0, 7);
  const latestTs = parseHistoryTimestamp(safeLatestDate);

  const anchored = [...base];
  const last = anchored[anchored.length - 1];
  const newPoint: HistoricalRatePoint = {
    date: safeLatestDate,
    timestamp: latestTs > 0 ? latestTs : Date.now(),
    label: formatHistoryMonthLabel(safeLatestDate),
    rate: safeLatestRate,
  };

  if (!last) {
    anchored.push(newPoint);
  } else if (last.date.slice(0, 7) === latestMonth) {
    anchored[anchored.length - 1] = newPoint;
  } else if (newPoint.timestamp >= last.timestamp) {
    anchored.push(newPoint);
  }

  return {
    history: anchored.slice(-24),
    hasLiveHistory,
  };
}

/**
 * Slices historical observations to a 6M, 12M, or 24M calendar window anchored to anchorMaxMs.
 */
export function sliceHistoryByMonths(
  history: HistoricalRatePoint[],
  months: 6 | 12 | 24,
  anchorMaxMs?: number
): HistoricalRatePoint[] {
  if (!history || history.length <= 2) return history || [];
  const anchorMs =
    anchorMaxMs && Number.isFinite(anchorMaxMs)
      ? anchorMaxMs
      : history[history.length - 1].timestamp;
  const anchorDate = new Date(anchorMs);
  const cutoffMs = Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth() - months, 1);

  const inWindow = history.filter((pt) => pt.timestamp >= cutoffMs);
  const beforeCutoff = history.filter((pt) => pt.timestamp < cutoffMs);
  const prevAnchor = beforeCutoff[beforeCutoff.length - 1];

  if (prevAnchor && cutoffMs - prevAnchor.timestamp <= 95 * 86400000) {
    return [prevAnchor, ...inWindow];
  }
  if (inWindow.length > 0) {
    return inWindow;
  }
  const sliceCount = months + 1;
  return history.length <= sliceCount ? history : history.slice(history.length - sliceCount);
}

/**
 * Computes 3M, 12M, and full-window cycle deltas in basis points.
 */
export function computeHistoryDeltas(history: HistoricalRatePoint[]): {
  delta3mBps: number;
  delta12mBps: number;
  delta24mBps: number;
} {
  if (!history || history.length < 2) {
    return { delta3mBps: 0, delta12mBps: 0, delta24mBps: 0 };
  }
  const last = history[history.length - 1];
  const ref3m = history[Math.max(0, history.length - 1 - 3)];
  const ref12m = history[Math.max(0, history.length - 1 - 12)];
  const ref24m = history[0];

  return {
    delta3mBps: Number(((last.rate - ref3m.rate) * 100).toFixed(1)),
    delta12mBps: Number(((last.rate - ref12m.rate) * 100).toFixed(1)),
    delta24mBps: Number(((last.rate - ref24m.rate) * 100).toFixed(1)),
  };
}

/**
 * Evaluates a bank's historical policy rate at targetMs using step-constant or linear interpolation.
 */
export function interpolateHistoricalRate(
  history: HistoricalRatePoint[],
  targetMs: number,
  stepped: boolean
): number {
  if (!history || history.length === 0) return 0;
  if (targetMs <= history[0].timestamp) return history[0].rate;
  const last = history[history.length - 1];
  if (targetMs >= last.timestamp) return last.rate;

  if (stepped) {
    let activeRate = history[0].rate;
    for (const pt of history) {
      if (pt.timestamp <= targetMs) {
        activeRate = pt.rate;
      } else {
        break;
      }
    }
    return activeRate;
  }

  for (let i = 0; i < history.length - 1; i++) {
    const a = history[i];
    const b = history[i + 1];
    if (targetMs >= a.timestamp && targetMs <= b.timestamp) {
      const span = b.timestamp - a.timestamp;
      if (span <= 0) return b.rate;
      const t = (targetMs - a.timestamp) / span;
      return Number((a.rate + t * (b.rate - a.rate)).toFixed(4));
    }
  }

  return last.rate;
}

/**
 * Data-driven Policy Stance Engine using realized rate trajectory (MoM, 3M, 12M & level).
 */
export function calculateCyclePolicyStance(
  latestRate: number,
  momDeltaBps: number,
  delta3mBps: number,
  delta12mBps: number
): PolicyStance {
  if (momDeltaBps > 5 || delta3mBps >= 20 || delta12mBps >= 50) {
    return {
      type: 'HIKING_CYCLE',
      label: 'Hiking Cycle',
      badgeClass: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30',
      score: 2,
      description: 'Actively hiking rates.',
    };
  }

  if (momDeltaBps < -5 || delta3mBps <= -20) {
    return {
      type: 'CUTTING_CYCLE',
      label: 'Cutting Cycle',
      badgeClass: 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30',
      score: -2,
      description: 'Actively cutting rates.',
    };
  }

  if (delta12mBps <= -25) {
    return {
      type: 'EASING_PAUSE',
      label: 'Easing Pause',
      badgeClass: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30',
      score: -1,
      description: 'Paused after net rate cuts over the past 12 months.',
    };
  }

  if (latestRate >= 3.5) {
    return {
      type: 'RESTRICTIVE_HOLD',
      label: 'Restrictive Hold',
      badgeClass: 'text-[#3B82F6] bg-[#3B82F6]/10 border-[#3B82F6]/30',
      score: 1,
      description: 'Holding rates high in restrictive territory.',
    };
  }

  return {
    type: 'ON_HOLD',
    label: 'On Hold',
    badgeClass: 'text-[var(--ink-secondary)] bg-[var(--surface-2)] border-[var(--line-strong)]',
    score: 0,
    description: 'Holding steady while waiting for fresh CPI and jobs data.',
  };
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
