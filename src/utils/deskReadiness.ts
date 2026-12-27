import {
  getActiveTradingSession,
  getFridayRiskContext,
  TradingSessionStatus,
  FridayRiskContext,
} from './tradingSession';
import { loadCmeEvents } from './cmeConsensus';
import { loadPairChecklistState, CANONICAL_G8_PAIRS } from './pairChecklistEngine';
import {
  readStoredWeekRegimeSummary,
  StoredWeekRegimeSummary,
} from '../components/WeeklyEventScheme';

export interface DeskReadinessSnapshot {
  session: TradingSessionStatus;
  fridayRisk: FridayRiskContext;
  isHolidayWindow: boolean;
  calendar: StoredWeekRegimeSummary;
  valuation: {
    hasData: boolean;
    hasPriorLock: boolean;
    ageDays: number | null;
    isStale: boolean;
  };
  cmeLe: {
    count: number;
    hasData: boolean;
  };
  pairChecklist: {
    ssiFilledCount: number;
    reviewedCount: number;
    totalPairs: number;
  };
}

function checkHolidayThinLiquidity(now: Date = new Date()): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(now);
    const month = Number(parts.find((p) => p.type === 'month')?.value ?? now.getUTCMonth() + 1);
    const day = Number(parts.find((p) => p.type === 'day')?.value ?? now.getUTCDate());
    return (month === 12 && day >= 23) || (month === 1 && day <= 2);
  } catch {
    const month = now.getMonth() + 1;
    const day = now.getDate();
    return (month === 12 && day >= 23) || (month === 1 && day <= 2);
  }
}

export function readDeskReadinessSnapshot(isEs: boolean = false): DeskReadinessSnapshot {
  const now = new Date();
  const session = getActiveTradingSession(now);
  const fridayRisk = getFridayRiskContext(now);
  const isHolidayWindow = checkHolidayThinLiquidity(now);
  const calendar = readStoredWeekRegimeSummary(isEs);

  // Valuation readiness
  let valHasData = false;
  let valHasPriorLock = false;
  let valAgeDays: number | null = null;
  try {
    if (typeof window !== 'undefined') {
      const valRaw = localStorage.getItem('forex_dashboard_data_v3');
      if (valRaw) {
        const parsed = JSON.parse(valRaw);
        valHasData = Boolean(parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0);
      }
      const prevRaw = localStorage.getItem('forex_dashboard_prev_totals_v1');
      if (prevRaw) {
        const parsedPrev = JSON.parse(prevRaw);
        valHasPriorLock = Boolean(parsedPrev && typeof parsedPrev === 'object');
      }
      const updatedRaw = localStorage.getItem('forex_dashboard_last_updated_v1');
      if (updatedRaw) {
        let isoStr: string | null = null;
        try {
          const parsedUpd = JSON.parse(updatedRaw);
          if (parsedUpd && typeof parsedUpd === 'object' && typeof parsedUpd.updatedAt === 'string') {
            isoStr = parsedUpd.updatedAt;
          } else if (typeof parsedUpd === 'string') {
            isoStr = parsedUpd;
          }
        } catch {
          isoStr = updatedRaw;
        }
        if (isoStr) {
          const ms = Date.parse(isoStr);
          if (!Number.isNaN(ms)) {
            valAgeDays = Math.max(0, Math.floor((now.getTime() - ms) / 86_400_000));
          }
        }
      }
    }
  } catch {
    // ignore malformed storage
  }
  const valIsStale = valAgeDays === null ? !valHasData : valAgeDays > 7;

  // CME L.E. readiness
  let cmeCount = 0;
  try {
    cmeCount = loadCmeEvents().length;
  } catch {
    cmeCount = 0;
  }

  // Pair Checklist readiness
  let ssiFilledCount = 0;
  let reviewedCount = 0;
  try {
    const pcState = loadPairChecklistState();
    for (const pair of CANONICAL_G8_PAIRS) {
      const entry = pcState.entries[pair.symbol];
      if (!entry) continue;
      if (typeof entry.ssiLongPct === 'number') ssiFilledCount++;
      if (entry.reviewed) reviewedCount++;
    }
  } catch {
    // ignore
  }

  return {
    session,
    fridayRisk,
    isHolidayWindow,
    calendar,
    valuation: {
      hasData: valHasData,
      hasPriorLock: valHasPriorLock,
      ageDays: valAgeDays,
      isStale: valIsStale,
    },
    cmeLe: {
      count: cmeCount,
      hasData: cmeCount > 0,
    },
    pairChecklist: {
      ssiFilledCount,
      reviewedCount,
      totalPairs: CANONICAL_G8_PAIRS.length,
    },
  };
}
