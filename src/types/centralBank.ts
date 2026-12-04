import { Language } from '../types';

export interface FredObservation {
  realtime_start?: string;
  realtime_end?: string;
  date: string;
  value: string;
}

export interface FredObservationsResponse {
  realtime_start?: string;
  realtime_end?: string;
  observation_start?: string;
  observation_end?: string;
  units?: string;
  output_type?: number;
  file_type?: string;
  order_by?: string;
  sort_order?: string;
  count?: number;
  offset?: number;
  limit?: number;
  observations: FredObservation[];
  error_code?: number;
  error_message?: string;
}

export type PolicyStanceType =
  | 'HIKING_CYCLE'
  | 'RESTRICTIVE_HOLD'
  | 'ON_HOLD'
  | 'EASING_PAUSE'
  | 'CUTTING_CYCLE';

export interface PolicyStance {
  type: PolicyStanceType;
  label: string;
  badgeClass: string;
  score: number; // Institutional weight: -2 to +2
  description: string;
}

export interface CentralBankSeriesConfig {
  code: string;
  name: string;
  currency: string;
  seriesId: string;
  secondarySeriesId?: string;
  bisCountryCode?: string;
  fallbackRate: number;
  fallbackPreviousRate: number;
  fallbackHistory: Array<{ date: string; rate: number }>;
  nextMeeting: string;
  meetings: string[];
  step: number;
}

export interface HistoricalRatePoint {
  date: string; // 'YYYY-MM' or 'YYYY-MM-DD'
  timestamp: number;
  label: string;
  rate: number;
}

export interface CentralBankRateData {
  code: string;
  name: string;
  currency: string;
  seriesId: string;
  latestRate: number;
  previousRate: number | null;
  latestDate: string;
  previousDate: string | null;
  momDeltaBps: number;
  delta3mBps: number;
  delta12mBps: number;
  delta24mBps: number;
  nextMeeting: string;
  meetings: string[];
  step: number;
  history: HistoricalRatePoint[];
  hasLiveHistory: boolean;
  policyStance: PolicyStance;
  isLive: boolean;
  dataSource: 'render-api' | 'fred-proxy' | 'fallback';
  error?: string;
}

export interface CentralBankTerminalProps {
  language?: Language;
  onSelectBank?: (code: string) => void;
  onReturnToHub?: () => void;
  className?: string;
}
