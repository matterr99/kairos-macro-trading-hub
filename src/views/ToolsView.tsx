import { useState, useEffect, useRef, useMemo } from 'react';
import Papa from 'papaparse';
import {
  Download,
  Upload,
  FileSpreadsheet,
  RotateCcw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  TrendingUp,
  Landmark,
  Calendar,
  Clock,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ClipboardPaste,
  X,
  Lock,
  Unlock
} from 'lucide-react';
import { parseCmeConsensusJson, loadCmeEvents, saveCmeEvents, groupConsensusEventsByDay } from '../utils/cmeConsensus';
import { fetchWeeklyCalendar, parseRawInvestingPaste, rowsToCsvFile, downloadRowsAsCsv } from '../utils/weeklyCalendarSync';
import { ToolSubTab, MacroIndicator, Language, ConsensusEvent } from '../types';
import {
  CENTRAL_BANKS,
  INITIAL_CONSENSUS_EVENTS,
  DEFAULT_CURRENCY_INDICATORS,
  PAIRS_LIST
} from '../data/macroData';
import { TRANSLATIONS } from '../locales/translations';
import { KairosMacroHub } from '../components/KairosMacroHub';
import { QuantDesk } from '../components/QuantDesk';
import { PairChecklist } from '../components/PairChecklist';
import { ValuationRankingChart } from '../components/ValuationRankingChart';
import { CurrencyIndicatorChart } from '../components/CurrencyIndicatorChart';
import { CentralBankTerminal } from '../components/CentralBankTerminal';
import { WeeklyEventScheme } from '../components/WeeklyEventScheme';
import { IntermarketPanel } from '../components/IntermarketPanel';
import { SectionDivider } from '../components/SectionDivider';
import { ToolGrid } from '../components/ToolGrid';
import { ToolHeader } from '../components/ToolHeader';
import { ToolGuide } from '../components/ToolGuide';
import { SpreadsheetDropZone } from '../components/SpreadsheetDropZone';
import { getApiBaseUrl } from '../utils/cloudSync';
import { parseMacroNumber, getIsoDateDayDiff } from '../utils/macroParsing';
import {
  formatIndicatorWeight,
  parseIndicatorWeight,
  isPlaceholderZeroForecast as sharedIsPlaceholderZeroForecast,
  evaluateMacroIndicator,
} from '../utils/valuationScoring';
import {
  normalizeCurrencyCode,
  isG10Currency,
  G10_CURRENCIES,
  INVESTING_COUNTRY_TO_CURRENCY_MAP
} from '../utils/currencyUtils';

export interface CentralBankTerminalItem {
  code: string;
  name: string;
  rate: number;
  implied: number;
  nextMeeting: string;
  step: number;
  trajectory: number[];
}

const DEFAULT_RATES_DATA: Record<string, CentralBankTerminalItem> = {
  FED: { code: "FED", name: "Federal Reserve (FED)", rate: 3.63, nextMeeting: "2026-10-14T14:00:00", step: 0.25, implied: 3.78, trajectory: [3.63, 3.78, 3.91, 4.03, 3.88] },
  ECB: { code: "ECB", name: "European Central Bank (ECB)", rate: 2.40, nextMeeting: "2026-10-22T14:15:00", step: 0.25, implied: 2.63, trajectory: [2.40, 2.63, 2.85, 2.95, 2.80] },
  BOE: { code: "BOE", name: "Bank of England (BOE)", rate: 3.75, nextMeeting: "2026-11-05T12:00:00", step: 0.25, implied: 3.87, trajectory: [3.75, 3.87, 4.00, 4.10, 3.95] },
  RBA: { code: "RBA", name: "Reserve Bank of Australia (RBA)", rate: 4.35, nextMeeting: "2026-10-06T14:30:00", step: 0.25, implied: 4.53, trajectory: [4.35, 4.53, 4.70, 4.80, 4.65] },
  BOC: { code: "BOC", name: "Bank of Canada (BOC)", rate: 2.25, nextMeeting: "2026-10-28T10:00:00", step: 0.25, implied: 2.33, trajectory: [2.25, 2.33, 2.40, 2.50, 2.35] },
  RBNZ: { code: "RBNZ", name: "Reserve Bank of NZ (RBNZ)", rate: 2.50, nextMeeting: "2026-10-07T14:00:00", step: 0.25, implied: 2.64, trajectory: [2.50, 2.64, 2.78, 2.92, 2.75] },
  BOJ: { code: "BOJ", name: "Bank of Japan (BOJ)", rate: 1.00, nextMeeting: "2026-10-30T12:00:00", step: 0.10, implied: 1.20, trajectory: [1.00, 1.20, 1.35, 1.50, 1.60] },
  SNB: { code: "SNB", name: "Swiss National Bank (SNB)", rate: 0.00, nextMeeting: "2026-12-10T09:30:00", step: 0.25, implied: 0.05, trajectory: [0.00, 0.05, 0.10, 0.15, 0.05] }
};

interface ToolsViewProps {
  initialSubTab?: ToolSubTab;
  onSubTabChange?: (tab: ToolSubTab) => void;
  language?: Language;
}

export function ToolsView({ initialSubTab = 'all', onSubTabChange, language = 'en' }: ToolsViewProps) {
  const [activeTab, setActiveTab] = useState<ToolSubTab>(initialSubTab);

  // Horizontal scroll buttons for the sticky tools menu on narrow desktop/laptop screens
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false);
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(false);

  const updateTabsScrollState = () => {
    const el = tabsScrollRef.current;
    if (!el) return;
    setCanScrollTabsLeft(el.scrollLeft > 2);
    setCanScrollTabsRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  };

  useEffect(() => {
    updateTabsScrollState();
    const el = tabsScrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => updateTabsScrollState());
    ro.observe(el);
    window.addEventListener('resize', updateTabsScrollState);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateTabsScrollState);
    };
  }, [language]);

  const scrollTabsBy = (delta: number) => {
    const el = tabsScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  // Keep activeTab in sync when parent Header/Footer navigates to a different sub-tab
  useEffect(() => {
    if (initialSubTab) {
      setActiveTab(initialSubTab);
    }
  }, [initialSubTab]);

  const t = TRANSLATIONS[language];

  const handleTabSwitch = (tab: ToolSubTab) => {
    setActiveTab(tab);
    onSubTabChange?.(tab);
  };

  // Risk Calculator saved defaults & state
  const RISK_CALC_PREFS_KEY = 'kairos_risk_calc_prefs_v1';
  const STANDARD_BALANCE_PRESETS = [5000, 10000, 25000, 50000, 100000, 200000] as const;

  type RiskCalcPrefs = { balance: number; acctCurr: string; riskPct: number };
  const loadSavedCalcPrefs = (): RiskCalcPrefs | null => {
    try {
      const raw = localStorage.getItem(RISK_CALC_PREFS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.balance === 'number' &&
        Number.isFinite(parsed.balance) &&
        parsed.balance > 0
      ) {
        return {
          balance: parsed.balance,
          acctCurr: typeof parsed.acctCurr === 'string' && parsed.acctCurr ? parsed.acctCurr : 'USD',
          riskPct:
            typeof parsed.riskPct === 'number' && Number.isFinite(parsed.riskPct) && parsed.riskPct > 0
              ? parsed.riskPct
              : 1.0,
        };
      }
    } catch {}
    return null;
  };

  const [savedCalcPrefs, setSavedCalcPrefs] = useState<RiskCalcPrefs | null>(() => loadSavedCalcPrefs());
  const [calcDefaultSavedNotice, setCalcDefaultSavedNotice] = useState<boolean>(false);
  const [calcAcctCurr, setCalcAcctCurr] = useState<string>(() => savedCalcPrefs?.acctCurr || 'USD');
  const [calcPair, setCalcPair] = useState<string>('EURUSD');
  const [calcBalance, setCalcBalance] = useState<number>(() => savedCalcPrefs?.balance || 10000);
  const [calcRiskPct, setCalcRiskPct] = useState<number>(() => savedCalcPrefs?.riskPct || 1.0);
  const [calcStopPips, setCalcStopPips] = useState<number>(25);

  const handleSaveCalcDefault = () => {
    if (!Number.isFinite(calcBalance) || calcBalance <= 0) return;
    const safeRisk = Number.isFinite(calcRiskPct) && calcRiskPct > 0 ? calcRiskPct : 1.0;
    const prefs: RiskCalcPrefs = {
      balance: Number(calcBalance.toFixed(2)),
      acctCurr: calcAcctCurr,
      riskPct: Number(safeRisk.toFixed(2)),
    };
    try {
      localStorage.setItem(RISK_CALC_PREFS_KEY, JSON.stringify(prefs));
    } catch {}
    setSavedCalcPrefs(prefs);
    setCalcDefaultSavedNotice(true);
    setTimeout(() => setCalcDefaultSavedNotice(false), 2500);
  };

  const handleApplyCalcDefault = () => {
    if (!savedCalcPrefs) return;
    setCalcAcctCurr(savedCalcPrefs.acctCurr);
    setCalcBalance(savedCalcPrefs.balance);
    setCalcRiskPct(savedCalcPrefs.riskPct);
  };

  const handleClearCalcDefault = () => {
    try {
      localStorage.removeItem(RISK_CALC_PREFS_KEY);
    } catch {}
    setSavedCalcPrefs(null);
  };

  // Central Banks state
  const [ratesData, setRatesData] = useState<Record<string, CentralBankTerminalItem>>(() => {
    try {
      const saved = localStorage.getItem('central_bank_terminal_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return DEFAULT_RATES_DATA;
  });
  const [selectedBankKey, setSelectedBankKey] = useState<string>('Overview');
  const [bankSortColumn, setBankSortColumn] = useState<'nextMeeting' | 'name' | 'rate' | 'implied' | 'deltaBps' | 'prob' | 'tone'>('nextMeeting');
  const [bankSortAsc, setBankSortAsc] = useState<boolean>(true);
  const [drillRate, setDrillRate] = useState<string>('');
  const [drillImplied, setDrillImplied] = useState<string>('');
  const [drillMeeting, setDrillMeeting] = useState<string>('');

  const bankJsonFileRef = useRef<HTMLInputElement>(null);
  const bankInvestingFileRef = useRef<HTMLInputElement>(null);
  const currencyInvestingFileRef = useRef<HTMLInputElement>(null);

  const cbMountedRef = useRef(false);

  // Save ratesData to localStorage only after user edits (never write defaults on mount)
  useEffect(() => {
    if (!cbMountedRef.current) {
      cbMountedRef.current = true;
      return;
    }
    try {
      localStorage.setItem('central_bank_terminal_v2', JSON.stringify(ratesData));
    } catch {}
  }, [ratesData]);

  // Risk Calculator live FX state
  const [liveFxToUsd, setLiveFxToUsd] = useState<Record<string, number> | null>(null);
  const [liveFxDate, setLiveFxDate] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'calculator' || liveFxToUsd) return;
    let cancelled = false;
    const applyRates = (ratesObj: Record<string, number>, dateStr?: string) => {
      if (cancelled || !ratesObj || typeof ratesObj !== 'object') return;
      const converted: Record<string, number> = { USD: 1.0 };
      for (const c of ['EUR', 'GBP', 'AUD', 'NZD', 'CAD', 'CHF', 'JPY']) {
        const perUsd = ratesObj[c];
        if (typeof perUsd === 'number' && perUsd > 0) {
          converted[c] = 1 / perUsd;
        }
      }
      if (Object.keys(converted).length >= 5) {
        setLiveFxToUsd(converted);
        setLiveFxDate(dateStr || new Date().toISOString().split('T')[0]);
      }
    };

    (async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/fx-rates`);
        if (res.ok) {
          const data = await res.json();
          if (data?.rates) {
            applyRates(data.rates, data.date);
            return;
          }
        }
      } catch {
        // fallback below
      }
      try {
        const res = await fetch('https://api.frankfurter.dev/v1/latest?from=USD');
        if (res.ok) {
          const data = await res.json();
          if (data?.rates) applyRates(data.rates, data.date);
        }
      } catch {
        // static fallback remains active
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTab, liveFxToUsd]);

  // Consensus state (linked to Calendar Filter + persistent manual overrides)
  const [consensusEvals, setConsensusEvals] = useState<Record<string, 'none' | 'green' | 'red'>>(() => {
    try {
      const saved = localStorage.getItem('kairos_consensus_evals_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  });
  const [consensusSearch, setConsensusSearch] = useState<string>('');
  const [consensusDayFilter, setConsensusDayFilter] = useState<string>('ALL');
  const [consensusViewMode, setConsensusViewMode] = useState<'auto' | 'weekly' | 'valuation' | 'cme'>('auto');
  const [cmeEvents, setCmeEvents] = useState<ConsensusEvent[]>(() => loadCmeEvents());
  const [pastedActuals, setPastedActuals] = useState<
    Array<{ date: string; ccy: string; event: string; actual: string; forecast?: string; previous?: string }>
  >(() => {
    try {
      const saved = localStorage.getItem('kairos_pasted_actuals_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [isCmePasteOpen, setIsCmePasteOpen] = useState<boolean>(false);
  const [cmePasteText, setCmePasteText] = useState<string>('');
  const [cmePasteError, setCmePasteError] = useState<string>('');
  const [recentlyEditedValuationSlots, setRecentlyEditedValuationSlots] = useState<Record<string, number>>({});
  const consensusMountedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!consensusMountedRef.current) {
      consensusMountedRef.current = true;
      return;
    }
    try {
      if (Object.keys(consensusEvals).length === 0) {
        localStorage.removeItem('kairos_consensus_evals_v1');
      } else {
        localStorage.setItem('kairos_consensus_evals_v1', JSON.stringify(consensusEvals));
      }
    } catch {}
  }, [consensusEvals]);

  // Currency Strength state (v3: Normalized ±20 Weighted Model aligned with Excel & Macro CEF.pdf)
  const [currencyIndicators, setCurrencyIndicators] = useState<Record<string, MacroIndicator[]>>(() => {
    try {
      const saved = localStorage.getItem('forex_dashboard_data_v3');
      if (saved) {
        const parsed = JSON.parse(saved);
        const req = ["USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF"];
        if (parsed && typeof parsed === 'object' && req.every(c => Array.isArray(parsed[c]))) {
          return parsed;
        }
      }
    } catch {}
    return DEFAULT_CURRENCY_INDICATORS;
  });
  const [previousValuationLock, setPreviousValuationLock] = useState<{
    totals: Record<string, number>;
    lockedAt: string;
  } | null>(() => {
    try {
      const saved = localStorage.getItem('forex_dashboard_prev_totals_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          if (parsed.totals && typeof parsed.totals === 'object') {
            return {
              totals: parsed.totals,
              lockedAt: typeof parsed.lockedAt === 'string' ? parsed.lockedAt : new Date().toISOString().slice(0, 10),
            };
          }
          // Backwards compatibility with plain Record<string, number>
          return { totals: parsed, lockedAt: new Date().toISOString().slice(0, 10) };
        }
      }
    } catch {}
    return null;
  });
  const VALUATION_LAST_UPDATED_KEY = 'forex_dashboard_last_updated_v1';
  const [valuationLastUpdatedAt, setValuationLastUpdatedAt] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem(VALUATION_LAST_UPDATED_KEY);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && typeof parsed.updatedAt === 'string' && !Number.isNaN(Date.parse(parsed.updatedAt))) {
          return parsed.updatedAt;
        }
      } catch {
        if (!Number.isNaN(Date.parse(raw))) return raw;
      }
    } catch {}
    return null;
  });
  const stampValuationUpdated = (iso: string | null = new Date().toISOString()) => {
    setValuationLastUpdatedAt(iso);
    try {
      if (iso) {
        localStorage.setItem(VALUATION_LAST_UPDATED_KEY, JSON.stringify({ updatedAt: iso }));
      } else {
        localStorage.removeItem(VALUATION_LAST_UPDATED_KEY);
      }
    } catch {}
  };
  const formatLocalDateTime = (isoStr: string): string => {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} · ${hh}:${mi}`;
  };
  const [currencyActiveTab, setCurrencyActiveTab] = useState<string>('dashboard');
  const [recentIndicatorChanges, setRecentIndicatorChanges] = useState<
    Record<string, { oldScore: number; newScore: number; delta: number; updatedAt: string }>
  >(() => {
    try {
      const saved = localStorage.getItem('forex_dashboard_recent_changes_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const clearRecentIndicatorChanges = () => {
    setRecentIndicatorChanges({});
    try {
      localStorage.removeItem('forex_dashboard_recent_changes_v1');
    } catch {}
  };
  const [currencySort, setCurrencySort] = useState<'divergence' | 'bullish' | 'bearish' | 'default'>('divergence');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | 'strong' | 'bullish' | 'bearish'>('all');
  const [isValuationDragOver, setIsValuationDragOver] = useState<boolean>(false);
  const [valuationUpdateMode, setValuationUpdateMode] = useState<'incremental' | 'baseline'>('incremental');
  const [isSyncingValuation, setIsSyncingValuation] = useState<boolean>(false);
  const [isValPasteModalOpen, setIsValPasteModalOpen] = useState<boolean>(false);
  const [valRawPasteText, setValRawPasteText] = useState<string>('');
  const [editingCell, setEditingCell] = useState<{ key: string; raw: string } | null>(null);
  const cancelEditRef = useRef<boolean>(false);
  const [uploadModal, setUploadModal] = useState<{
    isOpen: boolean;
    type: 'success' | 'error';
    title: string;
    message: string;
    updatedCount?: number;
    currencies?: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const valuationMountedRef = useRef<boolean>(false);

  // Save currencyIndicators to localStorage (skip initial mount default snapshot)
  useEffect(() => {
    if (!valuationMountedRef.current) {
      valuationMountedRef.current = true;
      return;
    }
    try {
      localStorage.setItem('forex_dashboard_data_v3', JSON.stringify(currencyIndicators));
    } catch {}
  }, [currencyIndicators]);

  // --- Risk Calculator Math ---
  const CURRENCY_SYMBOLS: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    JPY: '¥',
    AUD: 'A$',
    NZD: 'NZ$',
    CAD: 'C$',
    CHF: 'CHF '
  };

  const calculateRiskValues = () => {
    const safeBalance = Math.max(0, calcBalance || 0);
    const safeRiskPct = Math.max(0, calcRiskPct || 0);
    const safeStopPips = Math.max(0, calcStopPips || 0);
    const cashRisk = safeBalance * (safeRiskPct / 100);
    const quoteCurr = calcPair.substring(3, 6);
    const pipSize = quoteCurr === 'JPY' ? 0.01 : 0.0001;
    const contractUnits = 100000;
    
    const staticRateToUSD: Record<string, number> = {
      USD: 1.0,
      EUR: 1.0845,
      GBP: 1.2982,
      AUD: 0.6588,
      NZD: 0.5974,
      CAD: 1 / 1.3615,
      CHF: 1 / 0.8842,
      JPY: 1 / 154.22
    };
    const rateToUSD = liveFxToUsd ? { ...staticRateToUSD, ...liveFxToUsd } : staticRateToUSD;

    const quoteToUsdRate = rateToUSD[quoteCurr] || 1.0;
    const acctToUsdRate = rateToUSD[calcAcctCurr] || 1.0;
    const quoteToAcctFactor = quoteToUsdRate / acctToUsdRate;

    const pipValueInQuotePerLot = pipSize * contractUnits;
    const pipValueInAcctPerLot = pipValueInQuotePerLot * quoteToAcctFactor;

    let standardLots = 0;
    if (cashRisk > 0 && safeStopPips > 0 && pipValueInAcctPerLot > 0) {
      standardLots = cashRisk / (safeStopPips * pipValueInAcctPerLot);
    }
    const finalLots = standardLots > 0 ? Math.max(0.01, +(standardLots.toFixed(2))) : 0;
    const totalPipVal = finalLots * pipValueInAcctPerLot;

    return {
      cashRisk,
      standardLots: finalLots,
      pipValue: totalPipVal,
      standardPipValue: pipValueInAcctPerLot
    };
  };

  const riskResult = calculateRiskValues();

  // --- Central Bank Tone Classifier ---
  const classifyTone = (deltaBps: number, outcome: string) => {
    if (deltaBps >= 20) {
      return { label: "Strongly Hawkish", class: "text-emerald-300 bg-emerald-950/80 border-emerald-500/50" };
    } else if (deltaBps >= 10 && outcome === "HIKE") {
      return { label: "Hawkish / Hike Bias", class: "text-emerald-400 bg-emerald-950/50 border-emerald-500/30" };
    } else if (outcome === "HOLD" && deltaBps > 5) {
      return { label: "Hawkish Hold", class: "text-teal-300 bg-teal-950/50 border-teal-500/30" };
    } else if (Math.abs(deltaBps) <= 5) {
      return { label: "Neutral / Data-Dependent", class: "text-zinc-300 bg-zinc-800/60 border-zinc-700" };
    } else if (outcome === "HOLD" && deltaBps < -5) {
      return { label: "Dovish Hold", class: "text-amber-300 bg-amber-950/50 border-amber-500/30" };
    } else if (deltaBps <= -6 && deltaBps > -18) {
      return { label: "Dovish Pivot", class: "text-rose-300 bg-rose-950/50 border-rose-500/30" };
    } else {
      return { label: "Strongly Dovish", class: "text-rose-400 bg-rose-950/80 border-rose-500/50" };
    }
  };

  // Helper to format economic multiplier weights ("2.0" => ±4, "1.0" => ±2, "0.5" => ±1)
  const formatWeight = formatIndicatorWeight;
  const parseWeight = parseIndicatorWeight;

  const formatWeightBadge = (weight: any): string => {
    const mult = parseWeight(weight);
    const cap = Math.round(mult * 2);
    return `${mult.toFixed(1)}x (±${cap})`;
  };

  const formatTimeTo24h = (val: any, fallback: string = "08:30:00"): string => {
    if (val === null || val === undefined || val === '') return fallback;
    if (typeof val === 'number' && !isNaN(val)) {
      if (val >= 0 && val < 1) {
        const totalSec = Math.round(val * 86400);
        const h = Math.floor(totalSec / 3600) % 24;
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
    }
    const s = String(val).trim();
    if (!s || s === '—' || s === '-' || s === 'N/A' || s === 'ND') return fallback;

    if (/^0\.\d+$/.test(s)) {
      const num = parseFloat(s);
      if (!isNaN(num)) {
        const totalSec = Math.round(num * 86400);
        const h = Math.floor(totalSec / 3600) % 24;
        const m = Math.floor((totalSec % 3600) / 60);
        const sec = totalSec % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
      }
    }

    const ampmMatch = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i);
    if (ampmMatch) {
      let h = parseInt(ampmMatch[1], 10);
      const m = ampmMatch[2];
      const sec = ampmMatch[3] || '00';
      const isPm = ampmMatch[4].toLowerCase() === 'pm';
      if (isPm && h < 12) h += 12;
      if (!isPm && h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${m}:${sec}`;
    }

    const match24 = s.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
    if (match24) {
      const h = String(parseInt(match24[1], 10)).padStart(2, '0');
      const m = match24[2];
      const sec = match24[3] ? match24[3].padStart(2, '0') : '00';
      return `${h}:${m}:${sec}`;
    }

    return fallback;
  };

  // --- Strict Value Formatting & Display Helpers ---
  const isPercentType = (type: string) =>
    ["CPI", "UNEMP_RATE", "PCT_GROWTH", "EUR_UNEMP_FIXED", "CARD_TRANS", "GBP_RETAIL"].includes((type || '').toUpperCase());

  const isThousandsType = (type: string) =>
    ["NFP", "JOBS_K", "CAD_JOBS", "GBP_CLAIMANT", "GER_UNEMP_CHANGE", "CHF_UNEMP_CHANGE"].includes((type || '').toUpperCase());

  const formatIndicatorDisplay = (val: number | null | undefined, type: string): string => {
    if (val === null || val === undefined || (val as any) === '' || isNaN(val as any)) return '';
    const num = typeof val === 'number' ? val : parseFloat(val);
    if (isNaN(num)) return '';

    if (isPercentType(type)) {
      const pct = num * 100;
      return `${pct.toFixed(2)}%`;
    }
    if (isThousandsType(type)) {
      const rounded = Math.abs(num % 1) > 0.001 ? num.toFixed(1) : String(Math.round(num));
      return `${rounded}k`;
    }
    return String(num);
  };

  const formatNetChangeDisplay = (netChange: number | null | undefined, type: string): string => {
    if (netChange === null || netChange === undefined || (netChange as any) === '' || isNaN(netChange as any)) return '—';
    const num = typeof netChange === 'number' ? netChange : parseFloat(netChange);
    if (isNaN(num)) return '—';

    const prefix = num > 0 ? '+' : '';
    if (isPercentType(type)) {
      const pct = num * 100;
      return `${prefix}${pct.toFixed(2)}%`;
    }
    if (isThousandsType(type)) {
      const rounded = Math.abs(num % 1) > 0.001 ? num.toFixed(1) : String(Math.round(num));
      return `${prefix}${rounded}k`;
    }
    return `${prefix}${num}`;
  };

  // --- Currency Strength Input Parser ---
  const parseInputValue = (input: any, type: string, eventName: string = ''): number | null => {
    if (input === null || input === undefined || input === '') return null;
    let strVal = String(input).trim();
    if (strVal === '-' || strVal === '—' || strVal === 'N/A' || strVal === 'n/a' || strVal === 'ND' || strVal === '') return null;

    const isExplicitPercent = strVal.includes('%');
    const hasK = /k$/i.test(strVal) || /k\b/i.test(strVal);
    const typeUpper = (type || '').toUpperCase();

    // Thousand commas & European comma decimal sanitization
    if (strVal.includes(',') && !strVal.includes('.')) {
      const commaParts = strVal.split(',');
      if (commaParts.length === 2 && commaParts[1].replace(/[^0-9]/g, '').length === 3 && Math.abs(parseInt(commaParts[0], 10)) > 0 && !isExplicitPercent) {
        strVal = strVal.replace(/,/g, '');
      } else {
        strVal = strVal.replace(',', '.');
      }
    } else if (strVal.includes(',') && strVal.includes('.')) {
      if (strVal.indexOf('.') < strVal.indexOf(',')) {
        strVal = strVal.replace(/\./g, '').replace(',', '.');
      } else {
        strVal = strVal.replace(/,/g, '');
      }
    }

    let cleanStr = strVal.replace(/[%+kK]/g, '').trim();
    let num = parseFloat(cleanStr);
    if (isNaN(num)) return null;

    if (isThousandsType(typeUpper)) {
      if (Math.abs(num) >= 500 && !hasK) {
        num = num / 1000;
      }
      return parseFloat(num.toFixed(1));
    }

    if (typeUpper === 'UNEMP_RATE' || typeUpper === 'EUR_UNEMP_FIXED') {
      return parseFloat((num / 100.0).toFixed(4));
    }

    if (isPercentType(typeUpper)) {
      return parseFloat((num / 100.0).toFixed(4));
    }

    const evLower = eventName.toLowerCase();
    if (evLower.includes('westpac') && isExplicitPercent) {
      num = parseFloat((83.5 * (1 + num / 100)).toFixed(1));
    }

    return parseFloat(num.toFixed(2));
  };

  const isPlaceholderZeroForecast = sharedIsPlaceholderZeroForecast;

  // --- Mathematical Scoring Engine (Weighted ±20 Model: Actual vs. Forecast, Excel =D-C logic) ---
  const evaluateIndicator = evaluateMacroIndicator;

  // Weighted Total (Normalized ±20 scale per currency) — pure computation without mutating state
  const calculateCurrencyTotals = () => {
    const totals: Record<string, number> = {};
    for (const c in currencyIndicators) {
      let sum = 0;
      (currencyIndicators[c] || []).forEach(ind => {
        const evalResult = evaluateIndicator(ind);
        sum += (evalResult.score || 0);
      });
      totals[c] = parseFloat(sum.toFixed(1));
    }
    return totals;
  };

  const currencyTotals = calculateCurrencyTotals();

  const latestValuationRelease = useMemo(() => {
    let best: { sortKey: string; date: string; time: string; currency: string; indicator: string } | null = null;
    const g8 = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'];
    for (const curr of g8) {
      const list = currencyIndicators[curr] || [];
      for (const ind of list) {
        if (ind.actual === null || ind.actual === undefined || Number.isNaN(ind.actual)) continue;
        const dStr = String(ind.date || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr)) continue;
        const normTime = formatTimeTo24h(ind.time, '00:00:00');
        const sortKey = `${dStr}T${normTime}`;
        if (!best || sortKey > best.sortKey) {
          const shortTime = normTime.endsWith(':00') ? normTime.slice(0, 5) : normTime;
          best = {
            sortKey,
            date: dStr,
            time: shortTime,
            currency: curr,
            indicator: ind.name,
          };
        }
      }
    }
    return best;
  }, [currencyIndicators]);

  const handleLockPriorWeek = () => {
    if (previousValuationLock) {
      const msg = language === 'es'
        ? '¿Reemplazar la semana previa con las puntuaciones actuales?\n\nTus indicadores no cambian; así podrás cargar los datos de la próxima semana y ver el cambio (Δ).'
        : 'Replace the locked Prior Week with current scores?\n\nYour indicators stay as-is so you can update next week’s data and see Δ changes.';
      if (!window.confirm(msg)) return;
    } else {
      const msg = language === 'es'
        ? '¿Fijar las puntuaciones actuales como "Semana Previa"?\n\nEsto guarda las barras ámbar de referencia para ver cómo cambia (Δ) cada divisa la próxima semana.'
        : 'Lock current scores as "Prior Week"?\n\nThis freezes the amber reference bars so you can see Δ changes as you add next week’s data.';
      if (!window.confirm(msg)) return;
    }
    const lock = {
      totals: { ...currencyTotals },
      lockedAt: new Date().toISOString().slice(0, 10),
    };
    setPreviousValuationLock(lock);
    try {
      localStorage.setItem('forex_dashboard_prev_totals_v1', JSON.stringify(lock));
    } catch {}
  };

  const handleUnlockPriorWeek = () => {
    const msg = language === 'es'
      ? '¿Quitar la referencia de semana previa?'
      : 'Clear the Prior Week reference?';
    if (!window.confirm(msg)) return;
    setPreviousValuationLock(null);
    try {
      localStorage.removeItem('forex_dashboard_prev_totals_v1');
    } catch {}
  };

  const getPairDivergence = (base: string, quote: string) => {
    const bScore = currencyTotals[base] !== undefined ? currencyTotals[base] : 0;
    const qScore = currencyTotals[quote] !== undefined ? currencyTotals[quote] : 0;
    const diff = parseFloat((bScore - qScore).toFixed(1));

    let longPct = Math.max(5, Math.min(95, Math.round(50 + (diff * 2.5))));
    const shortPct = 100 - longPct;

    let biasText = 'NEUTRAL', badgeBg = 'bg-[#111116] text-zinc-500 border-zinc-800';
    if (diff >= 8) { biasText = 'STRONG BULL', badgeBg = 'bg-cyan-950/40 text-cyan-400 border-cyan-900/60'; }
    else if (diff >= 3) { biasText = 'BULLISH', badgeBg = 'bg-emerald-950/30 text-emerald-400 border-emerald-900/40'; }
    else if (diff <= -8) { biasText = 'STRONG BEAR', badgeBg = 'bg-rose-950/40 text-rose-400 border-rose-900/60'; }
    else if (diff <= -3) { biasText = 'BEARISH', badgeBg = 'bg-orange-950/30 text-orange-400 border-orange-900/40'; }

    return { diff, biasText, badgeBg, longPct, shortPct };
  };

  const sortedPairsData = PAIRS_LIST.map((pair) => {
    const base = pair.substring(0, 3);
    const quote = pair.substring(3, 6);
    const div = getPairDivergence(base, quote);
    return { pair, base, quote, ...div };
  }).sort((a, b) => {
    if (currencySort === 'divergence') return Math.abs(b.diff) - Math.abs(a.diff);
    if (currencySort === 'bullish') return b.diff - a.diff;
    if (currencySort === 'bearish') return a.diff - b.diff;
    return 0;
  });

  const filteredPairs = sortedPairsData.filter((p) => {
    if (currencyFilter === 'strong') return Math.abs(p.diff) >= 8;
    if (currencyFilter === 'bullish') return p.diff > 0;
    if (currencyFilter === 'bearish') return p.diff < 0;
    return true;
  });

  const updateIndicatorValue = (curr: string, idx: number, field: 'date' | 'previous' | 'forecast' | 'actual', rawVal: string) => {
    const existingItem = currencyIndicators[curr]?.[idx];
    if (!existingItem) return;

    let parsedFieldVal: number | null = null;
    if (field === 'date') {
      if ((existingItem.date || '') === rawVal) return;
    } else {
      parsedFieldVal = parseInputValue(rawVal, existingItem.type, existingItem.name);
      if (existingItem[field] === parsedFieldVal) return;
    }

    setCurrencyIndicators((prev) => {
      const currentList = [...(prev[curr] || [])];
      const item = { ...currentList[idx] };

      if (field === 'date') {
        item.date = rawVal;
      } else {
        item[field] = parsedFieldVal;
      }

      currentList[idx] = item;
      return {
        ...prev,
        [curr]: currentList,
      };
    });

    stampValuationUpdated();

    if (field === 'actual') {
      const slotKey = `${curr}:${idx}`;
      setRecentlyEditedValuationSlots((prev) => {
        if (parsedFieldVal !== null && !Number.isNaN(parsedFieldVal)) {
          return { ...prev, [slotKey]: Date.now() };
        }
        if (!(slotKey in prev)) return prev;
        const next = { ...prev };
        delete next[slotKey];
        return next;
      });
    }
  };

  const validateAppData = (data: any): boolean => {
    const requiredCurrencies = ["USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF"];
    if (typeof data !== 'object' || data === null) return false;
    return requiredCurrencies.every(curr => Array.isArray(data[curr]));
  };

  const sanitizeImportedState = (rawObj: any): Record<string, MacroIndicator[]> | null => {
    let targetObj = rawObj;
    if (rawObj && typeof rawObj === 'object') {
      if (rawObj.data && validateAppData(rawObj.data)) targetObj = rawObj.data;
      else if (rawObj.appData && validateAppData(rawObj.appData)) targetObj = rawObj.appData;
    }
    if (!validateAppData(targetObj)) return null;

    const cleaned: Record<string, MacroIndicator[]> = JSON.parse(JSON.stringify(targetObj));
    Object.keys(cleaned).forEach(curr => {
      if (Array.isArray(cleaned[curr])) {
        cleaned[curr] = cleaned[curr].map((item: any) => {
          if (!item) return item;
          const defaultInd = (DEFAULT_CURRENCY_INDICATORS[curr] || []).find(d => d.name === item.name);
          const fallbackTime = defaultInd ? (defaultInd.time || "08:30:00") : "08:30:00";
          const cleanTime = formatTimeTo24h(item.time, fallbackTime);
          let cleanDate = item.date;
          if (typeof cleanDate === 'string' && (cleanDate.includes("1899") || cleanDate.includes("1900"))) {
            cleanDate = new Date().toISOString().slice(0, 10);
          }
          // 1. Scale normalization for MoM decimal percentage indicators
          if (item.name && String(item.name).toLowerCase().includes('cpi indicator') && String(item.name).toLowerCase().includes('mom')) {
            if (typeof item.previous === 'number' && Math.abs(item.previous) >= 0.015) {
              item.previous = parseFloat((item.previous / 10).toFixed(4));
            }
            if (typeof item.forecast === 'number' && Math.abs(item.forecast) >= 0.015) {
              item.forecast = parseFloat((item.forecast / 10).toFixed(4));
            }
            if (typeof item.actual === 'number' && Math.abs(item.actual) >= 0.015) {
              item.actual = parseFloat((item.actual / 10).toFixed(4));
            }
          }
          if (item.name && (String(item.name).toLowerCase().includes('card transaction') || String(item.name).toLowerCase().includes('card retail'))) {
            if (typeof item.previous === 'number' && Math.abs(item.previous) >= 0.02) {
              item.previous = parseFloat((item.previous / 10).toFixed(4));
            }
            if (typeof item.forecast === 'number' && Math.abs(item.forecast) >= 0.02) {
              item.forecast = parseFloat((item.forecast / 10).toFixed(4));
            }
            if (typeof item.actual === 'number' && Math.abs(item.actual) >= 0.02) {
              item.actual = parseFloat((item.actual / 10).toFixed(4));
            }
          }

          // 2. Unreleased actuals & placeholder zero-forecast cleanup (prevent placeholder 0 from causing score distortion)
          const indexTypes = ["PMI", "AUD_SERVICES", "CONFIDENCE", "INDEX_SMALL", "SURVEY_5", "ANZ_BIZ"];
          if (indexTypes.includes(item.type) && item.actual === 0 && (item.previous > 5 || item.previous < -5)) {
            item.actual = null;
          }
          if (item.name && item.name.toLowerCase().includes('cpi') && curr === 'CHF' && item.actual === 0 && item.previous !== null && item.previous !== 0) {
            item.actual = null;
          }
          if (item.actual === '' || item.actual === undefined) {
            item.actual = null;
          }
          // Normalize legacy Westpac decimal percentage values (e.g. -0.047 -> 79.6 index level)
          if (item.name && String(item.name).toLowerCase().includes('westpac')) {
            if (typeof item.previous === 'number' && Math.abs(item.previous) > 0 && Math.abs(item.previous) < 0.5) {
              item.previous = parseFloat((83.5 * (1 + item.previous)).toFixed(1));
            }
            if (typeof item.actual === 'number' && Math.abs(item.actual) > 0 && Math.abs(item.actual) < 0.5) {
              item.actual = parseFloat((83.5 * (1 + item.actual)).toFixed(1));
            }
          }
          // Strip placeholder `forecast: 0` so table shows blank and engine falls back cleanly to `previous`
          if (isPlaceholderZeroForecast(item)) {
            item.forecast = null;
          }
          // Also strip placeholder `previous: 0` when both previous & forecast are 0 and actual is null
          if (item.actual === null && item.previous === 0 && item.forecast === 0) {
            item.previous = null;
            item.forecast = null;
          }
          const cleanWeight = formatWeight(item.weight);
          const evalRes = evaluateIndicator(item);
          return {
            ...item,
            time: cleanTime,
            date: cleanDate !== undefined ? cleanDate : item.date,
            weight: cleanWeight,
            netChange: evalRes.netChange,
            score: evalRes.score
          };
        });
      }
    });
    return cleaned;
  };

  // Auto-clean legacy localStorage data (placeholder `forecast: 0`, legacy Westpac decimals) on mount
  useEffect(() => {
    try {
      if (!localStorage.getItem('forex_dashboard_data_v3')) return;
    } catch {
      return;
    }
    setCurrencyIndicators((prev) => {
      const cleaned = sanitizeImportedState(prev);
      if (!cleaned) return prev;
      try {
        if (JSON.stringify(cleaned) === JSON.stringify(prev)) return prev;
      } catch {}
      return cleaned;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleExportData = () => {
    try {
      calculateCurrencyTotals();
      const cleanData = JSON.parse(JSON.stringify(currencyIndicators));
      Object.keys(cleanData).forEach(curr => {
        if (Array.isArray(cleanData[curr])) {
          cleanData[curr].forEach((ind: MacroIndicator) => {
            const evalRes = evaluateIndicator(ind);
            ind.netChange = evalRes.netChange;
            ind.score = evalRes.score;
            const defaultInd = (DEFAULT_CURRENCY_INDICATORS[curr] || []).find(d => d.name === ind.name);
            const fallbackTime = defaultInd ? (defaultInd.time || "08:30:00") : "08:30:00";
            ind.time = formatTimeTo24h(ind.time, fallbackTime);
            ind.weight = formatWeight(ind.weight);
          });
        }
      });
      const exportPayload =
        previousValuationLock || valuationLastUpdatedAt
          ? {
              data: cleanData,
              ...(previousValuationLock ? { previousValuationLock } : {}),
              ...(valuationLastUpdatedAt ? { lastUpdatedAt: valuationLastUpdatedAt } : {}),
            }
          : cleanData;
      const jsonStr = JSON.stringify(exportPayload, null, 2);
      const fileName = `kairos_macro_valuation_data_${new Date().toISOString().split('T')[0]}.json`;
      const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8;" });

      if ((window.navigator as any)?.msSaveOrOpenBlob) {
        (window.navigator as any).msSaveOrOpenBlob(blob, fileName);
        return;
      }

      const url = URL.createObjectURL(blob);
      const downloadAnchor = document.createElement('a');
      downloadAnchor.style.position = 'fixed';
      downloadAnchor.style.top = '-9999px';
      downloadAnchor.style.left = '-9999px';
      downloadAnchor.style.opacity = '0';
      downloadAnchor.href = url;
      downloadAnchor.download = fileName;
      downloadAnchor.setAttribute("download", fileName);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      setTimeout(() => {
        if (document.body.contains(downloadAnchor)) document.body.removeChild(downloadAnchor);
        URL.revokeObjectURL(url);
      }, 1500);
    } catch (err) {
      console.error("Valuation export error:", err);
      alert(language === 'es' ? "Error al exportar los datos de valoración." : "Failed to export valuation backup data.");
    }
  };

  const handleExportCSV = () => {
    try {
      const csvCell = (val: string | number | null | undefined) => {
        const str = val === null || val === undefined ? '' : String(val);
        const safe = /^[=@\t\r]/.test(str) || /^[+-](?![\d.])/.test(str) ? `'${str}` : str;
        return `"${safe.replace(/"/g, '""')}"`;
      };
      let csv = "Currency,Indicator,Date,Time,Actual,Forecast,Previous,Type,Net Change,Score\n";
      Object.keys(currencyIndicators).forEach(curr => {
        const list = currencyIndicators[curr] || [];
        list.forEach(ind => {
          const evalRes = evaluateIndicator(ind);
          const date = ind.date || '';
          const defaultInd = (DEFAULT_CURRENCY_INDICATORS[curr] || []).find(d => d.name === ind.name);
          const fallbackTime = defaultInd ? (defaultInd.time || "08:30:00") : "08:30:00";
          const time = formatTimeTo24h(ind.time, fallbackTime);
          const act = ind.actual !== null && ind.actual !== undefined ? ind.actual : '';
          const fcst = ind.forecast !== null && ind.forecast !== undefined ? ind.forecast : '';
          const prev = ind.previous !== null && ind.previous !== undefined ? ind.previous : '';
          const type = ind.type || '';
          const netChg = evalRes.netChange !== null && evalRes.netChange !== undefined ? evalRes.netChange : '';
          csv += [curr, ind.name || '', date, time, act, fcst, prev, type, netChg, evalRes.score].map(csvCell).join(',') + '\n';
        });
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const fileName = `kairos_valuation_indicators_${new Date().toISOString().split('T')[0]}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (document.body.contains(a)) document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (e: any) {
      alert("Error exporting CSV: " + (e?.message || 'Unknown error'));
    }
  };

  const handleImportData = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setUploadModal(null);
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) {
      processCurrencySpreadsheet(file);
      if (fileInputRef.current) fileInputRef.current.value = '';
      e.target.value = '';
      return;
    }

    const fileReader = new FileReader();
    fileReader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        const sanitized = sanitizeImportedState(parsed);
        if (sanitized) {
          setCurrencyIndicators(sanitized);
          try {
            localStorage.setItem('forex_dashboard_data_v3', JSON.stringify(sanitized));
          } catch {}
          const importedUpdatedAt =
            typeof parsed?.lastUpdatedAt === 'string' && !Number.isNaN(Date.parse(parsed.lastUpdatedAt))
              ? parsed.lastUpdatedAt
              : new Date().toISOString();
          stampValuationUpdated(importedUpdatedAt);
          clearRecentIndicatorChanges();
          setRecentlyEditedValuationSlots({});
          if (parsed?.previousValuationLock?.totals && typeof parsed.previousValuationLock.totals === 'object') {
            const restoredLock = {
              totals: parsed.previousValuationLock.totals,
              lockedAt: parsed.previousValuationLock.lockedAt || new Date().toISOString().slice(0, 10),
            };
            setPreviousValuationLock(restoredLock);
            try {
              localStorage.setItem('forex_dashboard_prev_totals_v1', JSON.stringify(restoredLock));
            } catch {}
          } else {
            setPreviousValuationLock(null);
            try {
              localStorage.removeItem('forex_dashboard_prev_totals_v1');
            } catch {}
          }
          alert(language === 'es' ? "Backup de valoración importado." : "Valuation data imported.");
        } else {
          alert(language === 'es' ? "JSON inválido. Debe incluir las 8 divisas G10." : "Invalid JSON file. Must include the 8 G10 currencies.");
        }
      } catch (err) {
        alert(language === 'es' ? "Archivo JSON inválido." : "Invalid JSON file.");
      }
    };
    fileReader.readAsText(file, "UTF-8");
    if (fileInputRef.current) fileInputRef.current.value = '';
    e.target.value = '';
  };

  const handleResetData = () => {
    const today = new Date().toISOString().slice(0, 10);
    const zeroIndicators: Record<string, MacroIndicator[]> = {};
    const currencyKeys = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'];

    currencyKeys.forEach((curr) => {
      const sourceList = DEFAULT_CURRENCY_INDICATORS[curr] || [];
      zeroIndicators[curr] = sourceList.map((ind) => ({
        name: ind.name,
        date: today,
        time: ind.time || "08:30:00",
        previous: null,
        forecast: null,
        actual: null,
        type: ind.type,
        weight: formatWeight(ind.weight),
        score: 0,
        netChange: null,
      }));
    });

    setCurrencyIndicators(zeroIndicators);
    try {
      localStorage.setItem('forex_dashboard_data_v3', JSON.stringify(zeroIndicators));
    } catch {}
    stampValuationUpdated(null);
    clearRecentIndicatorChanges();
    setRecentlyEditedValuationSlots({});

    setUploadModal({
      isOpen: true,
      type: 'success',
      title: language === 'es' ? "Valores Reiniciados a 0" : "Valuation Reset to 0",
      message: language === 'es'
        ? "Todos los indicadores de las 8 divisas G10 se reiniciaron a 0. Todas las puntuaciones están en neutral."
        : "All indicators across the 8 G10 currencies have been reset to 0. All scores and spreads are now neutral.",
      currencies: currencyKeys,
    });
  };

  // --- Investing.com Country Mapping & Currency Helpers ---
  const COUNTRY_MAP: Record<string, string> = {
    'US': 'USD', 'USA': 'USD', 'UNITED STATES': 'USD', 'ESTADOS UNIDOS': 'USD', 'EEUU': 'USD', 'USD': 'USD',
    'DE': 'EUR', 'DEU': 'EUR', 'GERMANY': 'EUR', 'ALEMANIA': 'EUR',
    'FR': 'EUR', 'FRA': 'EUR', 'FRANCE': 'EUR', 'FRANCIA': 'EUR',
    'IT': 'EUR', 'ITA': 'EUR', 'ITALY': 'EUR', 'ITALIA': 'EUR',
    'ES': 'EUR', 'ESP': 'EUR', 'SPAIN': 'EUR', 'ESPAÑA': 'EUR',
    'EU': 'EUR', 'EMU': 'EUR', 'EURO ZONE': 'EUR', 'EUROZONE': 'EUR', 'ZONA EURO': 'EUR', 'EUR': 'EUR',
    'UK': 'GBP', 'GB': 'GBP', 'GBR': 'GBP', 'UNITED KINGDOM': 'GBP', 'REINO UNIDO': 'GBP', 'ENGLAND': 'GBP', 'INGLATERRA': 'GBP', 'GBP': 'GBP',
    'JP': 'JPY', 'JPN': 'JPY', 'JAPAN': 'JPY', 'JAPÓN': 'JPY', 'JAPON': 'JPY', 'NIPPON': 'JPY', 'JPY': 'JPY',
    'AU': 'AUD', 'AUS': 'AUD', 'AUSTRALIA': 'AUD', 'AUD': 'AUD',
    'NZ': 'NZD', 'NZL': 'NZD', 'NEW ZEALAND': 'NZD', 'NUEVA ZELANDA': 'NZD', 'NZD': 'NZD',
    'CA': 'CAD', 'CAN': 'CAD', 'CANADA': 'CAD', 'CANADÁ': 'CAD', 'CAD': 'CAD',
    'CH': 'CHF', 'CHE': 'CHF', 'SWITZERLAND': 'CHF', 'SUIZA': 'CHF', 'CONFEDERATION': 'CHF', 'CHF': 'CHF',
    'CN': 'CNH', 'CHN': 'CNH', 'CHINA': 'CNH', 'CNH': 'CNH', 'CNY': 'CNH'
  };

  const normalizeEventText = (str: string): string => {
    return (str || '')
      .toLowerCase()
      .replace(/\(.*?\)/g, ' ')
      .replace(/\[.*?\]/g, ' ')
      .replace(/\b(s&p global|s&p|hcob eurozone|hcob|jibun bank|judo bank|businessnz|busnz|procure\.ch|procure|the conference board|conference board|cb|ism|reuters|zdf|ifo|gfk|cbi|nfib|cfib|nab|aig|seco|kof|anz|westpac|jcer|atlanta fed)\b/g, ' ')
      .replace(/\bmanufacturing\b|\bmanufacturero\b/g, 'mfg')
      .replace(/\bnon-manufacturing\b|\bno manufacturero\b|\bservicios\b/g, 'services')
      .replace(/\bunemployment\b|\bdesempleo\b|\bparo\b|\bjobless\b/g, 'unemp')
      .replace(/\bnonfarm payrolls\b|\bnon-farm payrolls\b|\bnon farm payrolls\b|\bnóminas no agrícolas\b|\bnominas no agricolas\b/g, 'nfp')
      .replace(/\bconsumer price\b|\bprecios al consumidor\b|\bindice de precios\b/g, 'cpi')
      .replace(/\bretail sales\b|\bventas minoristas\b/g, 'retail')
      .replace(/\bgdp\b|\bpib\b|\bgross domestic\b/g, 'gdp')
      .replace(/[^a-z0-9]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const inferCurrencyFromText = (text: string): string | null => {
    const s = (text || '').toLowerCase();
    if (/\b(fed|fomc|ism|nfp|nonfarm|u\.s\.|united states|estados unidos|eeuu|atlanta fed|nfib)\b/.test(s)) return 'USD';
    if (/\b(ecb|bce|hcob|german|alemania|eurozone|zona euro|ifo|france|francia|italy|italia|spain|españa)\b/.test(s)) return 'EUR';
    if (/\b(boe|bank of england|banco de inglaterra|uk|u\.k\.|reino unido|claimant|gfk|cbi)\b/.test(s)) return 'GBP';
    if (/\b(boj|bank of japan|banco de japón|japan|japón|japon|tokyo|tokio|tankan|jibun)\b/.test(s)) return 'JPY';
    if (/\b(rba|australia|australian|judo|westpac|nab|aig)\b/.test(s)) return 'AUD';
    if (/\b(rbnz|new zealand|nueva zelanda|businessnz|food price)\b/.test(s)) return 'NZD';
    if (/\b(boc|bank of canada|banco de canadá|canada|canadá|ivey|cfib)\b/.test(s)) return 'CAD';
    if (/\b(snb|swiss|suiza|procure|kof|seco)\b/.test(s)) return 'CHF';
    return null;
  };

  const findIndicatorIndex = (targetCurr: string, rawEvent: string, indList: MacroIndicator[], rawCountryOrCur: string = ''): number => {
    if (!indList || !indList.length) return -1;
    const clean = rawEvent.toLowerCase().trim();
    const ev = clean;
    const ctry = (rawCountryOrCur || '').toLowerCase().trim();

    // Exclude non-indicator calendar noise (speeches, debt auctions, minutes, summits, CFTC positions)
    // NOTE: Trade Balance & GlobalDairyTrade (GDT) are intentionally KEPT for AUD/CAD/JPY/NZD/CHF per Macro CEF.pdf
    if (/\b(speaks|speech|discurso|habla|auction|subasta|minutes|actas|summit|statement|press conference|monetary policy statement|meeting|reunion|bill auction|bond auction|gilt auction|oat auction|btf auction|jgb auction|bobl auction|crude oil|gasoline|refinery|heating oil|rig count|mortgage|m4 money|m3 money|m2 money|net lending|borrowing|budget balance|car registration|passenger cars|vehicle sales|redbook|commodity prices|terms of trade|foreign reserves|foreign bonds|foreign investments|cftc|speculative)\b/i.test(ev)) {
      return -1;
    }

    for (let i = 0; i < indList.length; i++) {
      const ind = indList[i];
      const iname = ind.name.toLowerCase();

      // USD Indicators (Normalized ±20)
      if (targetCurr === "USD") {
        if (iname === "ism mfg pmi") {
          if ((clean.includes("ism manufacturing pmi") || (clean.includes("ism") && clean.includes("manufacturing") && clean.includes("pmi"))) &&
              !clean.includes("non-manufacturing") && !clean.includes("non manufacturing") && !clean.includes("services") &&
              !clean.includes("employment") && !clean.includes("orders") && !clean.includes("prices") && !clean.includes("inventories")) return i;
        }
        if (iname === "ism services pmi") {
          if ((clean.includes("ism services") || clean.includes("ism non-manufacturing")) &&
              clean.includes("pmi") &&
              !clean.includes("employment") && !clean.includes("orders") && !clean.includes("prices") && !clean.includes("business activity")) return i;
        }
        if (iname === "nfp") {
          if (!clean.includes("adp") && !clean.includes("private") && !clean.includes("manufacturing") &&
              (clean.includes("nonfarm payrolls") || clean.includes("non-farm payrolls") || clean.includes("non farm payrolls") || clean.includes("nóminas no agrícolas") || clean.includes("nominas no agricolas"))) return i;
        }
        if (iname === "unemployment rate") {
          if (!clean.includes("u6") && !clean.includes("claims") && (clean === "unemployment rate" || clean.startsWith("unemployment rate ("))) return i;
        }
        if (iname.includes("avg hourly earnings")) {
          if (!clean.includes("yoy") && (clean.includes("average hourly earnings") || clean.includes("ingresos medios por hora"))) return i;
        }
        if (iname.includes("core pce")) {
          if (!clean.includes("yoy") && !clean.includes("qoq") && !/\(q[1-4]\)/.test(clean) && !clean.includes("core pce prices") &&
              (clean.includes("core pce price index") || (clean.includes("core pce") && clean.includes("mom")))) return i;
        }
        if (iname === "cpi mom") {
          if (!clean.includes("core") && !clean.includes("subyacente") && !clean.includes("yoy") && !clean.includes("anual") &&
              (clean === "cpi (mom)" || clean.startsWith("cpi (mom)") || clean.includes("consumer price index (mom)") || clean.includes("ipc (mensual)") || clean.includes("ipc (mom)"))) return i;
        }
        if (iname === "ppi mom") {
          if (!clean.includes("core") && !clean.includes("subyacente") && !clean.includes("yoy") && !clean.includes("anual") &&
              (clean === "ppi (mom)" || clean.startsWith("ppi (mom)") || clean.includes("producer price index (mom)") || clean.includes("ipp (mensual)") || clean.includes("ipp (mom)"))) return i;
        }
        if (iname === "retail sales mom") {
          if (!clean.includes("core") && !clean.includes("ex") && !clean.includes("control") && !clean.includes("yoy") &&
              (clean === "retail sales (mom)" || clean.startsWith("retail sales (mom)") || clean.includes("ventas minoristas (mom)"))) return i;
        }
        if (iname === "cb consumer confidence") {
          if (clean.includes("cb consumer confidence") || clean.includes("conference board consumer confidence")) return i;
        }
        if (iname.includes("uom consumer sentiment")) {
          if (!clean.includes("expectation") && !clean.includes("inflation") && !clean.includes("current condition") && (clean.includes("michigan consumer sentiment") || clean.includes("u-mich") || clean.includes("michigan"))) return i;
        }
      }

      // EUR Indicators (Normalized ±20)
      if (targetCurr === "EUR") {
        const isEurozoneWide = clean.includes("eurozone") || clean.includes("euro zone") || clean.includes("zona euro") || /\bea\b/.test(clean) || /\bemu\b/.test(clean) || ctry === 'eu' || ctry === 'eur' || ctry === 'eurozone' || ctry === 'zona euro';
        const isGermany = clean.includes("german") || clean.includes("germany") || clean.includes("alemania") || ctry === 'de' || ctry === 'ger';
        const isOtherCountry =
          clean.includes("spanish") || clean.includes("spain") || clean.includes("españa") ||
          clean.includes("french") || clean.includes("france") || clean.includes("francia") ||
          clean.includes("italian") || clean.includes("italy") || clean.includes("italia") ||
          clean.includes("dutch") || clean.includes("netherlands") || clean.includes("belgium") ||
          clean.includes("austria") || clean.includes("portugal") || clean.includes("greece") ||
          ['es', 'fr', 'it', 'nl', 'be', 'at', 'pt', 'gr', 'ie', 'fi'].includes(ctry);

        if (iname === "cpi mom") {
          if (!isOtherCountry && !isGermany && !clean.includes("core") && !clean.includes("yoy") &&
              (clean === "cpi (mom)" || clean.startsWith("cpi (mom)") || clean.includes("eurozone cpi (mom)") || clean.includes("hicp (mom)"))) return i;
        }
        if (iname === "hcob mfg pmi") {
          if (!isOtherCountry && !isGermany && !clean.includes("final") &&
              (clean.includes("eurozone manufacturing") || (clean.includes("hcob eurozone") && clean.includes("manufacturing")) || (clean.includes("manufacturing pmi") && isEurozoneWide))) return i;
        }
        if (iname === "hcob services pmi") {
          if (!isOtherCountry && !isGermany && !clean.includes("final") &&
              (clean.includes("eurozone services") || (clean.includes("hcob eurozone") && clean.includes("services")) || (clean.includes("services pmi") && isEurozoneWide))) return i;
        }
        if (iname === "unemployment rate") {
          if (!isOtherCountry && !isGermany && !clean.includes("change") &&
              (clean === "unemployment rate" || clean.startsWith("unemployment rate (") || clean.includes("eurozone unemployment rate"))) return i;
        }
        if (iname.includes("wage growth")) {
          if (!isOtherCountry && (clean.includes("wages") || clean.includes("negotiated wages") || clean.includes("salarios") || clean.includes("labor cost"))) return i;
        }
        if (iname === "retail sales mom") {
          if (!isOtherCountry && !isGermany && !clean.includes("yoy") &&
              (clean === "retail sales (mom)" || clean.startsWith("retail sales (mom)"))) return i;
        }
        if (iname.includes("zew")) {
          if (!isOtherCountry && !clean.includes("current conditions") && (clean.includes("zew economic sentiment") || (clean.includes("zew") && isGermany))) return i;
        }
        if (iname === "industrial production mom") {
          if (!isOtherCountry && !isGermany && !clean.includes("yoy") &&
              clean.includes("industrial production (mom)")) return i;
        }
        if (iname === "consumer confidence") {
          if (!isOtherCountry && !isGermany &&
              (clean === "consumer confidence" || clean.startsWith("consumer confidence (") || clean.includes("eurozone consumer confidence"))) return i;
        }
        if (iname === "ifo business climate") {
          if (!isOtherCountry && !clean.includes("expectation") && !clean.includes("current assessment") && (clean.includes("ifo business climate") || clean.includes("ifo"))) return i;
        }
      }

      // GBP Indicators (Normalized ±20)
      if (targetCurr === "GBP") {
        if (iname === "cpi mom" && !clean.includes("core") && !clean.includes("yoy") && (clean === "cpi (mom)" || clean.startsWith("cpi (mom)"))) return i;
        if (iname.includes("avg earnings") && (clean.includes("average earnings") || clean.includes("ingresos medios")) && !clean.includes("incl")) return i;
        if (iname === "s&p mfg pmi" && clean.includes("manufacturing pmi") && !clean.includes("final")) return i;
        if (iname === "s&p services pmi" && clean.includes("services pmi") && !clean.includes("final")) return i;
        if (iname === "unemployment rate" && (clean === "unemployment rate" || clean.startsWith("unemployment rate ("))) return i;
        if (iname.includes("claimant count") && clean.includes("claimant count")) return i;
        if (iname === "retail sales mom" && !clean.includes("core") && !clean.includes("ex") && !clean.includes("yoy") && !clean.includes("brc") && (clean === "retail sales (mom)" || clean.startsWith("retail sales (mom)"))) return i;
        if (iname.includes("labor productivity") && (clean.includes("labour productivity") || clean.includes("labor productivity") || clean.includes("productividad"))) return i;
        if (iname === "gfk consumer confidence" && (clean.includes("gfk consumer confidence") || clean.includes("gfk"))) return i;
      }

      // JPY Indicators (Normalized ±20 — strict 1-to-1 single-indicator matching)
      if (targetCurr === "JPY") {
        if (iname.includes("tokyo core cpi") && !clean.includes("mom") && !clean.includes("ex food and energy") && !clean.includes("national") && clean.includes("tokyo core cpi")) return i;
        if (iname.includes("cash earnings") && (clean.includes("cash earnings") || clean.includes("wage income") || clean.includes("overall wage") || clean.includes("labor cash earnings"))) return i;
        if (iname.includes("tankan") && clean.includes("tankan") && clean.includes("manufactur") && !clean.includes("non-manufactur") && !clean.includes("non-mfg") && !clean.includes("outlook") && !clean.includes("capex") && !clean.includes("all big") && !clean.includes("small") && !clean.includes("reuters")) return i;
        if (iname === "jibun mfg pmi" && clean.includes("manufacturing pmi") && !clean.includes("services") && !clean.includes("final")) return i;
        if (iname === "jibun services pmi" && clean.includes("services pmi") && !clean.includes("manufacturing") && !clean.includes("final")) return i;
        if (iname.includes("ppi") && !clean.includes("yoy") && !clean.includes("services") && !clean.includes("sppi") && (clean.includes("ppi (mom)") || clean.includes("cgpi (mom)") || (clean.includes("ppi") && clean.includes("mom")))) return i;
        if (iname.includes("household spending") && !clean.includes("yoy") && clean.includes("household spending")) return i;
        if (iname === "trade balance" && !clean.includes("adjusted") && (clean.includes("trade balance") || clean.includes("balanza comercial"))) return i;
        if (iname === "unemployment rate" && (clean === "unemployment rate" || clean.startsWith("unemployment rate ("))) return i;
        if (iname === "consumer confidence" && (clean.includes("household confidence") || clean.includes("consumer survey") || clean.includes("consumer confidence"))) return i;
      }

      // AUD Indicators (Normalized ±20 — strict 1-to-1 single-indicator matching)
      if (targetCurr === "AUD") {
        if (iname.includes("trimmed mean") && clean.includes("trimmed mean cpi") && clean.includes("qoq") && !clean.includes("yoy")) return i;
        if (iname === "employment change" && (clean === "employment change" || clean.startsWith("employment change ("))) return i;
        if (iname === "unemployment rate" && (clean === "unemployment rate" || clean.startsWith("unemployment rate ("))) return i;
        if (iname.includes("wage price index") && !clean.includes("qoq") && (clean.includes("wage price index") || clean.includes("wpi"))) return i;
        if (iname === "gdp qoq" && clean.includes("gdp") && clean.includes("qoq") && !clean.includes("yoy")) return i;
        if (iname === "trade balance" && (clean.includes("trade balance") || clean.includes("balanza comercial"))) return i;
        if (iname === "china mfg pmi" && (clean.includes("china") || clean.includes("caixin") || ctry === 'cn' || ctry === 'cnh' || ctry === 'cny') && clean.includes("manufacturing pmi") && !clean.includes("non-manufacturing") && !clean.includes("services")) return i;
        if (iname === "judo mfg pmi" && clean.includes("manufacturing pmi") && !clean.includes("services") && !clean.includes("china") && !clean.includes("caixin") && !clean.includes("final")) return i;
        if (iname === "judo services pmi" && clean.includes("services pmi") && !clean.includes("manufacturing") && !clean.includes("china") && !clean.includes("caixin") && !clean.includes("final")) return i;
        if (iname === "nab business confidence" && clean.includes("nab business confidence")) return i;
        if (iname.includes("westpac") && (clean.includes("westpac consumer sentiment") || clean.includes("westpac sentiment"))) return i;
      }

      // NZD Indicators (Normalized ±20 — strict 1-to-1 single-indicator matching)
      if (targetCurr === "NZD") {
        if (iname === "cpi qoq" && !clean.includes("yoy") && !clean.includes("food") && (clean === "cpi (qoq)" || clean.startsWith("cpi (qoq)"))) return i;
        if (iname.includes("gdt dairy") && (clean.includes("globaldairytrade") || clean.includes("gdt") || clean.includes("dairy"))) return i;
        if (iname === "trade balance" && (clean.includes("trade balance") || clean.includes("balanza comercial"))) return i;
        if (iname === "unemployment rate" && (clean === "unemployment rate" || clean.startsWith("unemployment rate (") || clean.includes("hlfs unemployment"))) return i;
        if (iname === "employment change qoq" && !clean.includes("migration") && !clean.includes("mei") && !clean.includes("filled") && !clean.includes("yoy") && (clean === "employment change (qoq)" || clean.startsWith("employment change (qoq)") || clean === "employment change")) return i;
        if (iname === "busnz mfg pmi" && (clean.includes("business nz pmi") || clean.includes("businessnz") || clean.includes("mfg pmi") || (clean.includes("manufacturing") && clean.includes("pmi")))) return i;
        if (iname.includes("busnz services pmi") && (clean.includes("performance of services") || clean.includes("services index") || clean.includes("psi") || clean.includes("services pmi"))) return i;
        if (iname.includes("card transactions") && !clean.includes("yoy") && (clean.includes("electronic card") || clean.includes("card transactions") || clean.includes("card retail"))) return i;
        if (iname === "anz business confidence" && (clean.includes("anz business confidence") || clean.includes("business confidence"))) return i;
        if (iname === "credit card spending yoy" && clean.includes("credit card spending") && clean.includes("yoy")) return i;
      }

      // CAD Indicators (Normalized ±20 — strict 1-to-1 single-indicator matching)
      if (targetCurr === "CAD") {
        if (iname.includes("boc trimmed-mean cpi") && !clean.includes("mom") && (clean.includes("trimmed cpi") || clean.includes("trimmed-mean cpi") || clean.includes("cpi trimmed"))) return i;
        if (iname === "net employment change" && (clean === "employment change" || clean.startsWith("employment change (") || clean.includes("net change in employment"))) return i;
        if (iname === "unemployment rate" && (clean === "unemployment rate" || clean.startsWith("unemployment rate ("))) return i;
        if (iname.includes("avg hourly wages") && (clean.includes("hourly wages") || clean.includes("average hourly wages") || clean.includes("wages"))) return i;
        if (iname === "retail sales mom" && !clean.includes("core") && !clean.includes("yoy") && (clean === "retail sales (mom)" || clean.startsWith("retail sales (mom)"))) return i;
        if (iname === "monthly gdp mom" && (clean.startsWith("gdp (mom)") || clean === "gdp (mom)" || clean.includes("monthly gdp"))) return i;
        if (iname === "trade balance" && (clean.includes("trade balance") || clean.includes("balanza comercial"))) return i;
        if (iname === "ippi mom" && !clean.includes("yoy") && (clean.includes("ippi") || (clean.includes("ppi") && clean.includes("mom")))) return i;
        if (iname === "s&p mfg pmi" && clean.includes("manufacturing pmi") && !clean.includes("ivey") && !clean.includes("final")) return i;
        if (iname === "ivey pmi" && clean.includes("ivey pmi") && !clean.includes("n.s.a")) return i;
      }

      // CHF Indicators (Normalized ±20 — strict 1-to-1 single-indicator matching)
      if (targetCurr === "CHF") {
        if (iname === "cpi mom" && !clean.includes("core") && !clean.includes("yoy") && (clean === "cpi (mom)" || clean.startsWith("cpi (mom)"))) return i;
        if (iname === "trade balance" && (clean.includes("trade balance") || clean.includes("balanza comercial"))) return i;
        if (iname === "zew expectations" && clean.includes("zew")) return i;
        if (iname === "procure mfg pmi" && clean.includes("manufacturing pmi")) return i;
        if (iname.includes("kof") && clean.includes("kof")) return i;
        if (iname === "ppi mom" && !clean.includes("yoy") && (clean.includes("ppi (mom)") || clean.includes("producer"))) return i;
        if (iname === "gdp qoq" && !clean.includes("yoy") && clean.includes("gdp (qoq)")) return i;
        if (iname === "real retail sales yoy" && !clean.includes("mom") && clean.includes("retail sales") && clean.includes("yoy")) return i;
        if (iname === "unemployment rate" && clean.includes("unemployment rate") && !clean.includes("change")) return i;
      }
    }

    // Direct name match fallback (exact string match only)
    for (let i = 0; i < indList.length; i++) {
      if (indList[i].name.toLowerCase() === clean) return i;
    }

    return -1;
  };

  const formatSpreadsheetDate = (dateVal: any): string | null => {
    if (dateVal === null || dateVal === undefined || dateVal === '') return null;
    if (dateVal instanceof Date) {
      if (dateVal.getFullYear() > 1905 && dateVal.getFullYear() < 2100) {
        const y = dateVal.getFullYear();
        const m = String(dateVal.getMonth() + 1).padStart(2, '0');
        const d = String(dateVal.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
      return null;
    }
    const str = String(dateVal).trim().replace(/[\u00A0\u200B\r\n\t]/g, ' ');
    if (str.includes('1899') || str.includes('1900')) return null;

    // ISO format: YYYY-MM-DD
    const isoMatch = str.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

    // Excel numeric serial date (e.g. 45000 - 55000)
    const num = typeof dateVal === 'number' ? dateVal : parseFloat(str);
    if (!isNaN(num) && num >= 25000 && num <= 65000 && !str.includes('/') && !str.includes('-') && !str.includes(' ')) {
      const epochDate = new Date(Math.round((num - 25569) * 86400 * 1000));
      if (!isNaN(epochDate.getTime()) && epochDate.getUTCFullYear() > 1990 && epochDate.getUTCFullYear() < 2100) {
        return epochDate.toISOString().slice(0, 10);
      }
    }

    // Formats with slashes or dots: DD/MM/YYYY, DD.MM.YYYY, MM/DD/YYYY, YYYY/MM/DD
    const slashMatch = str.match(/\b(\d{1,4})[\/\.](\d{1,2})[\/\.](\d{1,4})\b/);
    if (slashMatch) {
      const p1 = slashMatch[1];
      const p2 = slashMatch[2];
      const p3 = slashMatch[3];
      let yr = 0, mo = 0, da = 0;
      if (p1.length === 4) {
        yr = parseInt(p1, 10);
        mo = parseInt(p2, 10);
        da = parseInt(p3, 10);
      } else if (p3.length === 4) {
        yr = parseInt(p3, 10);
        const n1 = parseInt(p1, 10);
        const n2 = parseInt(p2, 10);
        if (n1 > 12 && n2 <= 12) {
          da = n1; mo = n2;
        } else if (n2 > 12 && n1 <= 12) {
          mo = n1; da = n2;
        } else {
          // Standard international DD/MM/YYYY
          da = n1; mo = n2;
        }
      }
      if (yr >= 1990 && yr <= 2050 && mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
        return `${yr}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
      }
    }

    // Spanish natural dates: e.g. "Lunes, 2 de Noviembre de 2026" or "2 de noviembre 2026"
    const cleanLower = str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const SPANISH_MONTHS: Record<string, string> = {
      enero: '01', febrero: '02', marzo: '03', abril: '04',
      mayo: '05', junio: '06', julio: '07', agosto: '08',
      septiembre: '09', setiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
      ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06',
      jul: '07', ago: '08', sep: '09', oct: '10', nov: '11', dic: '12'
    };
    const spMatch = cleanLower.match(/(\d{1,2})\s+de\s+([a-z]+)(?:\s+de|\s*,)?\s*(\d{4})/);
    if (spMatch && SPANISH_MONTHS[spMatch[2]]) {
      const d = String(parseInt(spMatch[1], 10)).padStart(2, '0');
      const m = SPANISH_MONTHS[spMatch[2]];
      const y = spMatch[3];
      return `${y}-${m}-${d}`;
    }

    // English natural dates: e.g. "Monday, Nov 2, 2026" or "November 2, 2026"
    const ENGLISH_MONTHS: Record<string, string> = {
      january: '01', february: '02', march: '03', april: '04',
      may: '05', june: '06', july: '07', august: '08',
      september: '09', october: '10', november: '11', december: '12',
      jan: '01', feb: '02', mar: '03', apr: '04', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
    };
    const enMatch = cleanLower.match(/([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?[\s,]+(\d{4})/);
    if (enMatch && ENGLISH_MONTHS[enMatch[1]]) {
      const m = ENGLISH_MONTHS[enMatch[1]];
      const d = String(parseInt(enMatch[2], 10)).padStart(2, '0');
      const y = enMatch[3];
      return `${y}-${m}-${d}`;
    }

    // Standard Date fallback only if valid year between 1990 and 2050
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      const yr = d.getFullYear();
      if (yr >= 1990 && yr <= 2050) {
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const da = String(d.getDate()).padStart(2, '0');
        return `${yr}-${mo}-${da}`;
      }
    }

    return null;
  };

  // Region to G10 currency mapping (declared before Consensus useMemos to avoid TDZ)
  const INVESTING_COM_MAP: Record<string, string> = {
    'US': 'USD',
    'UK': 'GBP',
    'JP': 'JPY',
    'CH': 'CHF',
    'CA': 'CAD',
    'AU': 'AUD',
    'NZ': 'NZD',
    'DE': 'EUR',
    'FR': 'EUR',
    'IT': 'EUR',
    'ES': 'EUR',
    'EU': 'EUR',
    'EMU': 'EUR',
    // Standard 3-letter codes & aliases
    'USD': 'USD', 'USA': 'USD',
    'GBP': 'GBP', 'GB': 'GBP', 'GBR': 'GBP',
    'JPY': 'JPY', 'JPN': 'JPY',
    'CHF': 'CHF', 'CHE': 'CHF',
    'CAD': 'CAD', 'CAN': 'CAD',
    'AUD': 'AUD', 'AUS': 'AUD',
    'NZD': 'NZD', 'NZL': 'NZD',
    'EUR': 'EUR', 'EA': 'EUR', 'GER': 'EUR', 'FRA': 'EUR', 'ITA': 'EUR', 'ESP': 'EUR'
  };

  const G10_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'];

  // High-precision matcher for raw pasted Investing.com prints -> Consensus events (CME & Weekly Calendar)
  const findMatchingPastedActual = (
    rawCcy: string,
    targetTitle: string,
    targetDateIso: string | null,
    prints: Array<{ date: string; ccy: string; event: string; actual: string; forecast?: string; previous?: string }>
  ) => {
    if (!prints.length || !targetTitle) return null;
    const normTargetCcy = INVESTING_COM_MAP[rawCcy] || normalizeCurrencyCode(rawCcy) || rawCcy;
    const STOPWORDS = new Set([
      'the', 'of', 'and', 'in', 'for', 'to', 'on', 'by', 'at', 'a', 'an', 'us', 'uk', 'eu',
      'index', 'rate', 'sa', 'nsa', 'prelim', 'prel', 'final', 'flash', 'rev', 'revised', 'est', 'advance',
    ]);
    const normalizeText = (s: string) =>
      s
        .toLowerCase()
        .replace(/\((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|q[1-4]|prelim|prel|final|flash|rev|revised)[^)]*\)/gi, ' ')
        .replace(/m\/m/g, ' mom ')
        .replace(/y\/y/g, ' yoy ')
        .replace(/q\/q/g, ' qoq ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const getPeriod = (norm: string): string | null => {
      if (/\bmom\b/.test(norm)) return 'mom';
      if (/\byoy\b/.test(norm)) return 'yoy';
      if (/\bqoq\b/.test(norm)) return 'qoq';
      return null;
    };
    const isCore = (norm: string) =>
      /\bcore\b|\bex food\b|\bex energy\b|\bex auto\b|\bex transport\b|\bex transportation\b/.test(norm);
    const isNonMfg = (norm: string) => /\bnon manufacturing\b|\bnonmanufacturing\b|\bservices\b/.test(norm);
    const isMfg = (norm: string) => /\bmanufacturing\b/.test(norm) && !isNonMfg(norm);
    const tokenize = (norm: string) =>
      norm.split(/\s+/).filter((w) => w.length >= 2 && !STOPWORDS.has(w));

    const targetVariants = [targetTitle];
    if (targetTitle.includes('·')) {
      const parts = targetTitle.split('·').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        targetVariants.push(parts[parts.length - 1], parts[0]);
      }
    }

    let bestMatch: (typeof prints)[number] | null = null;
    let bestScore = 0;
    let bestDayDiff = 999;

    for (const p of prints) {
      const pCcy = INVESTING_COM_MAP[p.ccy] || normalizeCurrencyCode(p.ccy) || p.ccy;
      if (pCcy !== normTargetCcy) continue;
      const dayDiff = getIsoDateDayDiff(targetDateIso, p.date);
      if (dayDiff === null || dayDiff > 3) continue;

      const pNorm = normalizeText(p.event);
      if (!pNorm) continue;
      const pPeriod = getPeriod(pNorm);
      const pCore = isCore(pNorm);
      const pNonMfg = isNonMfg(pNorm);
      const pMfg = isMfg(pNorm);
      const pTokens = new Set(tokenize(pNorm));
      if (pTokens.size === 0) continue;

      for (const variant of targetVariants) {
        const tNorm = normalizeText(variant);
        if (!tNorm) continue;
        const tPeriod = getPeriod(tNorm);
        if (tPeriod && pPeriod && tPeriod !== pPeriod) continue;
        if (isCore(tNorm) !== pCore) continue;
        if (isNonMfg(tNorm) && pMfg) continue;
        if (isMfg(tNorm) && pNonMfg) continue;

        let score = 0;
        if (tNorm === pNorm) {
          score = 100;
        } else {
          const tTokens = tokenize(tNorm);
          if (tTokens.length === 0) continue;
          let matches = 0;
          for (const tk of tTokens) {
            if (pTokens.has(tk)) matches++;
          }
          const minLen = Math.min(tTokens.length, pTokens.size);
          const overlapRatio = matches / minLen;
          if (matches >= 2 && overlapRatio >= 0.6) {
            score = Math.round(overlapRatio * 80) + Math.min(matches * 3, 15);
          } else if (matches === 1 && minLen === 1 && (!tPeriod || !pPeriod || tPeriod === pPeriod)) {
            score = 65;
          }
        }

        if (score > bestScore || (score > 0 && score === bestScore && dayDiff < bestDayDiff)) {
          bestScore = score;
          bestDayDiff = dayDiff;
          bestMatch = p;
        }
      }
    }

    return bestMatch;
  };

  // Linked Consensus List: merges Calendar Filter weekly schedule with mid-week Valuation Tool releases
  const {
    consensusList: baseConsensusList,
    consensusSource: baseConsensusSource,
    valuationEnrichedCount,
    hasCalendarData,
    hasValuationData,
  } = useMemo(() => {
    const INVERSE_TYPES = new Set([
      'UNEMP_RATE',
      'EUR_UNEMP_FIXED',
      'GBP_CLAIMANT',
      'GER_UNEMP_CHANGE',
      'CHF_UNEMP_CHANGE',
    ]);
    const isInverseTitle = (title: string) =>
      /unemployment|desempleo|jobless|claimant|solicitudes/i.test(title);

    const evaluateFormattedSurprise = (
      actualText: string,
      forecastText: string,
      inverse: boolean
    ): 'none' | 'green' | 'red' => {
      const act = parseMacroNumber(actualText);
      const fcst = parseMacroNumber(forecastText);
      if (act === null || fcst === null) return 'none';
      const relEps = Math.max(1e-6, Math.abs(fcst) * 1e-6);
      if (Math.abs(act - fcst) <= relEps) return 'none';
      const better = inverse ? act < fcst : act > fcst;
      return better ? 'green' : 'red';
    };

    const calendarRows: ConsensusEvent[] = [];
    let enrichedCount = 0;
    const matchedValuationSlotKeys = new Set<string>();
    const calIsoDates: string[] = [];

    try {
      const calRaw = localStorage.getItem('kairos_macro_engine_state_v16');
      if (calRaw) {
        const cal = JSON.parse(calRaw);
        const daysData = (cal && cal.daysData) || {};
        for (const [dayKey, arr] of Object.entries(daysData)) {
          if (!Array.isArray(arr)) continue;
          const calIso = formatSpreadsheetDate(dayKey);
          if (calIso) calIsoDates.push(calIso);

          arr.forEach((ev: { time?: string; ccy?: string; event?: string; actual?: string; forecast?: string; previous?: string }, idx: number) => {
            const title = String(ev.event || '').trim();
            const rawCcy = String(ev.ccy || '').toUpperCase().trim();
            if (!title || !rawCcy) return;

            const id = `cal_${dayKey}_${rawCcy}_${idx}`;
            const normCcy = normalizeCurrencyCode(rawCcy) || rawCcy;
            const valLookupCcy =
              (['CN', 'CNH', 'CNY'].includes(rawCcy) || normCcy === 'CNH') && /pmi|ppi/i.test(title)
                ? 'AUD'
                : normCcy;

            const valList = currencyIndicators[valLookupCcy] || [];
            const matchedIdx = findIndicatorIndex(valLookupCcy, title, valList, rawCcy);
            const matchedInd = matchedIdx !== -1 ? valList[matchedIdx] : null;

            let displayForecast = String(ev.forecast || '').trim();
            let displayPrior = String(ev.previous || '').trim();
            let rawActual = String(ev.actual || '').trim();
            let valuationSynced = false;
            let inverse = isInverseTitle(title);

            if (matchedInd) {
              if (INVERSE_TYPES.has(matchedInd.type)) inverse = true;
              const valHasActual =
                matchedInd.actual !== null &&
                matchedInd.actual !== undefined &&
                !Number.isNaN(matchedInd.actual);
              const indIso = formatSpreadsheetDate(matchedInd.date);
              const dayDiff = getIsoDateDayDiff(calIso, indIso);
              const isDateAligned = dayDiff !== null && dayDiff <= 3;
              const isManuallyEdited = Boolean(recentlyEditedValuationSlots[`${valLookupCcy}:${matchedIdx}`]);

              if (valHasActual && (isDateAligned || isManuallyEdited)) {
                const formattedValActual = formatIndicatorDisplay(matchedInd.actual, matchedInd.type);
                if (formattedValActual) {
                  rawActual = formattedValActual;
                  valuationSynced = true;
                  enrichedCount++;
                  matchedValuationSlotKeys.add(`${valLookupCcy}:${matchedIdx}`);
                  if (!displayForecast || displayForecast === '—' || displayForecast === '-') {
                    if (
                      matchedInd.forecast !== null &&
                      matchedInd.forecast !== undefined &&
                      !Number.isNaN(matchedInd.forecast) &&
                      !isPlaceholderZeroForecast(matchedInd)
                    ) {
                      displayForecast = formatIndicatorDisplay(matchedInd.forecast, matchedInd.type);
                    }
                  }
                  if (!displayPrior || displayPrior === '—' || displayPrior === '-') {
                    if (
                      matchedInd.previous !== null &&
                      matchedInd.previous !== undefined &&
                      !Number.isNaN(matchedInd.previous)
                    ) {
                      displayPrior = formatIndicatorDisplay(matchedInd.previous, matchedInd.type);
                    }
                  }
                }
              }
            }

            if (!valuationSynced && pastedActuals.length > 0) {
              const pastedMatch = findMatchingPastedActual(rawCcy, title, calIso, pastedActuals);
              if (pastedMatch) {
                rawActual = pastedMatch.actual;
                valuationSynced = true;
                enrichedCount++;
                if ((!displayForecast || displayForecast === '—' || displayForecast === '-') && pastedMatch.forecast) {
                  displayForecast = pastedMatch.forecast;
                }
                if ((!displayPrior || displayPrior === '—' || displayPrior === '-') && pastedMatch.previous) {
                  displayPrior = pastedMatch.previous;
                }
              }
            }

            let autoStatus: 'none' | 'green' | 'red' = 'none';
            if (valuationSynced && matchedInd) {
              const hasInternalForecast =
                matchedInd.forecast !== null &&
                matchedInd.forecast !== undefined &&
                !Number.isNaN(matchedInd.forecast) &&
                !isPlaceholderZeroForecast(matchedInd);
              if (
                hasInternalForecast &&
                matchedInd.actual !== null &&
                matchedInd.actual !== undefined &&
                !Number.isNaN(matchedInd.actual)
              ) {
                const diff = matchedInd.actual - (matchedInd.forecast as number);
                const relEps = Math.max(1e-6, Math.abs(matchedInd.forecast as number) * 1e-6);
                if (Math.abs(diff) > relEps) {
                  const better = inverse ? diff < 0 : diff > 0;
                  autoStatus = better ? 'green' : 'red';
                }
              } else {
                autoStatus = evaluateFormattedSurprise(rawActual, displayForecast, inverse);
              }
            } else {
              autoStatus = evaluateFormattedSurprise(rawActual, displayForecast, inverse);
            }

            calendarRows.push({
              id,
              time: String(ev.time || '—'),
              country: rawCcy,
              indicator: title,
              consensus: displayForecast || '—',
              range: rawActual ? `Act: ${rawActual}` : 'Pending',
              prior: displayPrior || '—',
              status: consensusEvals[id] !== undefined ? consensusEvals[id] : autoStatus,
              dateIso: calIso || dayKey,
              dayLabel: dayKey,
              source: 'calendar',
              valuationSynced,
            });
          });
        }
      }
    } catch {}

    // Append any active-week Valuation releases not already present in the Monday Calendar Filter
    if (calendarRows.length > 0 && calIsoDates.length > 0) {
      calIsoDates.sort();
      const minCalIso = calIsoDates[0];
      const maxCalIso = calIsoDates[calIsoDates.length - 1];
      const minMs = Date.parse(`${minCalIso}T00:00:00Z`) - 3 * 86400000;
      const maxMs = Date.parse(`${maxCalIso}T00:00:00Z`) + 3 * 86400000;

      for (const ccy of ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF']) {
        const list = currencyIndicators[ccy] || [];
        list.forEach((ind, idx) => {
          const slotKey = `${ccy}:${idx}`;
          if (matchedValuationSlotKeys.has(slotKey)) return;
          if (ind.actual === null || ind.actual === undefined || Number.isNaN(ind.actual)) return;

          const indIso = formatSpreadsheetDate(ind.date);
          const indMs = indIso ? Date.parse(`${indIso}T00:00:00Z`) : NaN;
          const isInActiveWeek = !Number.isNaN(indMs) && indMs >= minMs && indMs <= maxMs;
          const isManuallyEdited = Boolean(recentlyEditedValuationSlots[slotKey]);
          if (!isInActiveWeek && !isManuallyEdited) return;

          const actStr = formatIndicatorDisplay(ind.actual, ind.type);
          if (!actStr) return;
          const hasFcst =
            ind.forecast !== null &&
            ind.forecast !== undefined &&
            !Number.isNaN(ind.forecast) &&
            !isPlaceholderZeroForecast(ind);
          const fcstStr = hasFcst ? formatIndicatorDisplay(ind.forecast, ind.type) : '—';
          const prevStr =
            ind.previous !== null && ind.previous !== undefined && !Number.isNaN(ind.previous)
              ? formatIndicatorDisplay(ind.previous, ind.type)
              : '—';

          let autoStatus: 'none' | 'green' | 'red' = 'none';
          if (hasFcst) {
            const inverse = INVERSE_TYPES.has(ind.type) || isInverseTitle(ind.name);
            const diff = (ind.actual as number) - (ind.forecast as number);
            const relEps = Math.max(1e-6, Math.abs(ind.forecast as number) * 1e-6);
            if (Math.abs(diff) > relEps) {
              autoStatus = (inverse ? diff < 0 : diff > 0) ? 'green' : 'red';
            }
          } else {
            const evalRes = evaluateIndicator(ind);
            if (evalRes.score > 0) autoStatus = 'green';
            else if (evalRes.score < 0) autoStatus = 'red';
          }

          const slug = ind.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
          const id = `val_wk_${ccy}_${idx}_${slug}`;
          const normDate = indIso || ind.date || maxCalIso;
          calendarRows.push({
            id,
            time: (ind.time || '—').slice(0, 5),
            country: ccy,
            indicator: ind.name,
            consensus: fcstStr || '—',
            range: `Act: ${actStr}`,
            prior: prevStr || '—',
            status: consensusEvals[id] !== undefined ? consensusEvals[id] : autoStatus,
            dateIso: normDate,
            dayLabel: normDate,
            source: 'calendar',
            valuationSynced: true,
          });
          enrichedCount++;
        });
      }
    }

    const valuationRows: ConsensusEvent[] = [];
    for (const ccy of ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF']) {
      const list = currencyIndicators[ccy] || [];
      list.forEach((ind, idx) => {
        const slug = ind.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        const id = `val_${ccy}_${idx}_${slug}`;
        const hasFcst =
          ind.forecast !== null &&
          ind.forecast !== undefined &&
          !Number.isNaN(ind.forecast) &&
          !isPlaceholderZeroForecast(ind);
        const fcstStr = hasFcst ? formatIndicatorDisplay(ind.forecast, ind.type) : '—';
        const actStr =
          ind.actual !== null && ind.actual !== undefined && !Number.isNaN(ind.actual)
            ? formatIndicatorDisplay(ind.actual, ind.type)
            : '';
        const prevStr =
          ind.previous !== null && ind.previous !== undefined && !Number.isNaN(ind.previous)
            ? formatIndicatorDisplay(ind.previous, ind.type)
            : '—';

        let autoStatus: 'none' | 'green' | 'red' = 'none';
        if (actStr && hasFcst) {
          const inverse = INVERSE_TYPES.has(ind.type) || isInverseTitle(ind.name);
          const diff = (ind.actual as number) - (ind.forecast as number);
          const relEps = Math.max(1e-6, Math.abs(ind.forecast as number) * 1e-6);
          if (Math.abs(diff) > relEps) {
            autoStatus = (inverse ? diff < 0 : diff > 0) ? 'green' : 'red';
          }
        } else if (actStr) {
          const evalRes = evaluateIndicator(ind);
          if (evalRes.score > 0) autoStatus = 'green';
          else if (evalRes.score < 0) autoStatus = 'red';
        }

        const normDate = formatSpreadsheetDate(ind.date) || ind.date || '';
        valuationRows.push({
          id,
          time: (ind.time || '—').slice(0, 5),
          country: ccy,
          indicator: ind.name,
          consensus: fcstStr || '—',
          range: actStr ? `Act: ${actStr}` : 'Pending',
          prior: prevStr || '—',
          status: consensusEvals[id] !== undefined ? consensusEvals[id] : autoStatus,
          dateIso: normDate,
          dayLabel: normDate || '—',
          source: 'valuation',
          valuationSynced: true,
        });
      });
    }
    valuationRows.sort(
      (a, b) =>
        b.dateIso.localeCompare(a.dateIso) ||
        a.country.localeCompare(b.country) ||
        a.indicator.localeCompare(b.indicator)
    );

    const hasValStored =
      Boolean(localStorage.getItem('forex_dashboard_data_v3')) ||
      Object.keys(recentlyEditedValuationSlots).length > 0;
    const hasCal = calendarRows.length > 0;

    if (consensusViewMode === 'valuation') {
      return {
        consensusList: valuationRows,
        consensusSource: 'valuation' as const,
        valuationEnrichedCount: enrichedCount,
        hasCalendarData: hasCal,
        hasValuationData: hasValStored || valuationRows.length > 0,
      };
    }

    if (consensusViewMode === 'weekly') {
      if (hasCal) {
        return {
          consensusList: calendarRows,
          consensusSource: 'calendar' as const,
          valuationEnrichedCount: enrichedCount,
          hasCalendarData: true,
          hasValuationData: hasValStored || valuationRows.length > 0,
        };
      }
      return {
        consensusList: INITIAL_CONSENSUS_EVENTS.map((e) => ({
          ...e,
          status: consensusEvals[e.id] !== undefined ? consensusEvals[e.id] : e.status,
          source: 'sample' as const,
        })),
        consensusSource: 'sample' as const,
        valuationEnrichedCount: 0,
        hasCalendarData: false,
        hasValuationData: hasValStored || valuationRows.length > 0,
      };
    }

    // 'auto' mode
    if (hasCal) {
      return {
        consensusList: calendarRows,
        consensusSource: 'calendar' as const,
        valuationEnrichedCount: enrichedCount,
        hasCalendarData: true,
        hasValuationData: hasValStored || valuationRows.length > 0,
      };
    }
    if (hasValStored) {
      return {
        consensusList: valuationRows,
        consensusSource: 'valuation' as const,
        valuationEnrichedCount: 0,
        hasCalendarData: false,
        hasValuationData: true,
      };
    }
    return {
      consensusList: INITIAL_CONSENSUS_EVENTS.map((e) => ({
        ...e,
        status: consensusEvals[e.id] !== undefined ? consensusEvals[e.id] : e.status,
        source: 'sample' as const,
      })),
      consensusSource: 'sample' as const,
      valuationEnrichedCount: 0,
      hasCalendarData: false,
      hasValuationData: valuationRows.length > 0,
    };
  }, [consensusEvals, activeTab, currencyIndicators, recentlyEditedValuationSlots, consensusViewMode, pastedActuals]);

  // CME / Econoday weekly ranges (imported JSON) take priority in 'auto' and 'cme' modes,
  // and auto-enrich with matching Valuation Tool prints (actual, rangeFlag, BEAT/MISS).
  const { enrichedCmeEvents, cmeValuationEnrichedCount } = useMemo(() => {
    if (cmeEvents.length === 0) {
      return { enrichedCmeEvents: [] as ConsensusEvent[], cmeValuationEnrichedCount: 0 };
    }
    const INVERSE_TYPES = new Set([
      'UNEMP_RATE',
      'EUR_UNEMP_FIXED',
      'GBP_CLAIMANT',
      'GER_UNEMP_CHANGE',
      'CHF_UNEMP_CHANGE',
    ]);
    const isInverseTitle = (title: string) =>
      /unemployment|desempleo|jobless|claimant|claims|solicitudes/i.test(title);

    let syncedCount = 0;
    const enriched = cmeEvents.map((e) => {
      const rawCcy = String(e.country || '').toUpperCase().trim();
      const normCcy = INVESTING_COM_MAP[rawCcy] || normalizeCurrencyCode(rawCcy) || rawCcy;
      const valLookupCcy =
        (['CN', 'CNH', 'CNY', 'CHN', 'CHINA'].includes(rawCcy) || normCcy === 'CNH') &&
        /manufacturing/i.test(e.indicator) &&
        /pmi/i.test(e.indicator) &&
        !/non-manufacturing/i.test(e.indicator)
          ? 'AUD'
          : normCcy;

      const valList = currencyIndicators[valLookupCcy] || [];
      let matchedIdx = findIndicatorIndex(valLookupCcy, e.indicator, valList, rawCcy);
      if (matchedIdx === -1 && e.indicator.includes('·')) {
        const parts = e.indicator.split('·').map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          matchedIdx = findIndicatorIndex(valLookupCcy, parts[parts.length - 1], valList, rawCcy);
          if (matchedIdx === -1) {
            matchedIdx = findIndicatorIndex(valLookupCcy, parts[0], valList, rawCcy);
          }
        }
      }

      const matchedInd = matchedIdx !== -1 ? valList[matchedIdx] : null;
      let nextActual = e.actual;
      let nextRangeFlag = e.rangeFlag;
      let autoStatus = e.status;
      let valuationSynced = Boolean(e.valuationSynced);

      if (matchedInd) {
        const valHasActual =
          matchedInd.actual !== null &&
          matchedInd.actual !== undefined &&
          !Number.isNaN(matchedInd.actual);
        const indIso = formatSpreadsheetDate(matchedInd.date);
        const dayDiff = getIsoDateDayDiff(e.dateIso, indIso);
        const isDateAligned = dayDiff !== null && dayDiff <= 3;
        const isManuallyEdited = Boolean(recentlyEditedValuationSlots[`${valLookupCcy}:${matchedIdx}`]);

        if (valHasActual && (isDateAligned || isManuallyEdited)) {
          const valActualStr = formatIndicatorDisplay(matchedInd.actual, matchedInd.type);
          if (valActualStr) {
            nextActual = valActualStr;
            valuationSynced = true;
            syncedCount++;

            // Recompute ABOVE / BELOW RANGE flag against CME low..high range
            const rangeParts = String(e.range || '').split(/\s+to\s+/i);
            if (rangeParts.length === 2) {
              const aN = parseMacroNumber(valActualStr);
              const lowN = parseMacroNumber(rangeParts[0]);
              const highN = parseMacroNumber(rangeParts[1]);
              if (aN !== null && lowN !== null && highN !== null && highN > lowN) {
                if (aN > highN) nextRangeFlag = 'above';
                else if (aN < lowN) nextRangeFlag = 'below';
                else nextRangeFlag = undefined;
              }
            }

            // Auto-compute BEAT / MISS against CME consensus (or fallback to Valuation forecast)
            const inverse = INVERSE_TYPES.has(matchedInd.type) || isInverseTitle(e.indicator);
            const aNum = parseMacroNumber(valActualStr);
            const cNum = parseMacroNumber(e.consensus);
            if (aNum !== null && cNum !== null) {
              const relEps = Math.max(1e-6, Math.abs(cNum) * 1e-6);
              if (Math.abs(aNum - cNum) <= relEps) {
                autoStatus = 'none';
              } else {
                autoStatus = (inverse ? aNum < cNum : aNum > cNum) ? 'green' : 'red';
              }
            } else if (
              matchedInd.forecast !== null &&
              matchedInd.forecast !== undefined &&
              !Number.isNaN(matchedInd.forecast) &&
              !isPlaceholderZeroForecast(matchedInd)
            ) {
              const diff = (matchedInd.actual as number) - (matchedInd.forecast as number);
              const relEps = Math.max(1e-6, Math.abs(matchedInd.forecast as number) * 1e-6);
              if (Math.abs(diff) <= relEps) {
                autoStatus = 'none';
              } else {
                autoStatus = (inverse ? diff < 0 : diff > 0) ? 'green' : 'red';
              }
            }
          }
        }
      }

      if (!valuationSynced && pastedActuals.length > 0) {
        const pastedMatch = findMatchingPastedActual(rawCcy, e.indicator, e.dateIso, pastedActuals);
        if (pastedMatch) {
          nextActual = pastedMatch.actual;
          valuationSynced = true;
          syncedCount++;

          const rangeParts = String(e.range || '').split(/\s+to\s+/i);
          if (rangeParts.length === 2) {
            const aN = parseMacroNumber(pastedMatch.actual);
            const lowN = parseMacroNumber(rangeParts[0]);
            const highN = parseMacroNumber(rangeParts[1]);
            if (aN !== null && lowN !== null && highN !== null && highN > lowN) {
              if (aN > highN) nextRangeFlag = 'above';
              else if (aN < lowN) nextRangeFlag = 'below';
              else nextRangeFlag = undefined;
            }
          }

          const inverse = isInverseTitle(e.indicator);
          const aNum = parseMacroNumber(pastedMatch.actual);
          const cNum = parseMacroNumber(e.consensus) ?? parseMacroNumber(pastedMatch.forecast);
          if (aNum !== null && cNum !== null) {
            const relEps = Math.max(1e-6, Math.abs(cNum) * 1e-6);
            if (Math.abs(aNum - cNum) <= relEps) {
              autoStatus = 'none';
            } else {
              autoStatus = (inverse ? aNum < cNum : aNum > cNum) ? 'green' : 'red';
            }
          }
        }
      }

      return {
        ...e,
        actual: nextActual,
        rangeFlag: nextRangeFlag,
        valuationSynced,
        status: consensusEvals[e.id] !== undefined ? consensusEvals[e.id] : autoStatus,
      };
    });

    return { enrichedCmeEvents: enriched, cmeValuationEnrichedCount: syncedCount };
  }, [cmeEvents, currencyIndicators, recentlyEditedValuationSlots, consensusEvals, pastedActuals]);

  const showCme = cmeEvents.length > 0 && (consensusViewMode === 'auto' || consensusViewMode === 'cme');
  const consensusList: ConsensusEvent[] = showCme ? enrichedCmeEvents : baseConsensusList;
  const consensusSource: 'calendar' | 'valuation' | 'sample' | 'cme' = showCme ? 'cme' : baseConsensusSource;

  const handleCmeImport = () => {
    try {
      const result = parseCmeConsensusJson(cmePasteText);
      saveCmeEvents(result.events);
      setCmeEvents(result.events);
      setConsensusViewMode('cme');
      setConsensusDayFilter('ALL');
      setCmePasteText('');
      setCmePasteError('');
      setIsCmePasteOpen(false);
    } catch (err) {
      setCmePasteError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCmeClear = () => {
    saveCmeEvents([]);
    setCmeEvents([]);
    setConsensusDayFilter('ALL');
    setConsensusViewMode('auto');
  };

  // 3. Normalizes Imp. (Importance): Maps "High", "Med", "Low" or star counts (1, 2, 3) to numerical weights (5.0, 4.0, 3.0)
  const normalizeImportance = (imp: any): string => {
    if (imp === null || imp === undefined) return "4.0";
    const s = String(imp).trim().toLowerCase();
    if (s === 'high' || s === 'alto' || s === 'alta' || s === '3' || s === '3.0' || s.includes('★★★') || s.includes('3 star') || s.includes('three')) return "5.0";
    if (s === 'med' || s === 'medium' || s === 'medio' || s === 'media' || s === '2' || s === '2.0' || s.includes('★★') || s.includes('2 star') || s.includes('two')) return "4.0";
    if (s === 'low' || s === 'bajo' || s === 'baja' || s === '1' || s === '1.0' || s.includes('★') || s.includes('1 star') || s.includes('one')) return "3.0";
    const num = parseFloat(s);
    if (!isNaN(num)) {
      if (num >= 3) return "5.0";
      if (num >= 2) return "4.0";
      return "3.0";
    }
    return "4.0";
  };

  // 3. DATA NORMALIZATION (INVESTING.COM DISCREPANCIES)
  const parseSpreadsheetValue = (input: any, type: string, eventName: string = ''): number | null => {
    if (input === null || input === undefined || input === '') return null;
    let strVal = String(input).trim().replace(/[\u00A0\u200B\r\n\t]/g, '');
    if (strVal === '-' || strVal === 'N/A' || strVal === 'n/a' || strVal === 'ND' || strVal === '' || strVal === 'NaN') return null;

    const isExplicitPercent = strVal.includes('%');
    const hasK = /k$/i.test(strVal) || /k\b/i.test(strVal);
    const hasM = /m$/i.test(strVal) || /m\b/i.test(strVal);
    const hasB = /b$/i.test(strVal) || /b\b/i.test(strVal);

    // Thousand commas & European comma decimal sanitization
    if (strVal.includes(',') && !strVal.includes('.')) {
      const commaParts = strVal.split(',');
      if (commaParts.length === 2 && commaParts[1].replace(/[^0-9]/g, '').length === 3 && Math.abs(parseInt(commaParts[0], 10)) > 0 && !isExplicitPercent) {
        strVal = strVal.replace(/,/g, '');
      } else {
        strVal = strVal.replace(',', '.');
      }
    } else if (strVal.includes(',') && strVal.includes('.')) {
      if (strVal.indexOf('.') < strVal.indexOf(',')) {
        strVal = strVal.replace(/\./g, '').replace(',', '.');
      } else {
        strVal = strVal.replace(/,/g, '');
      }
    }

    // Clean alphabetical suffixes like "K", "M", "B", "%" and parse string to float
    let cleanStr = strVal.replace(/[%+a-zA-Z]/g, '').trim();
    let num = parseFloat(cleanStr);
    if (isNaN(num)) return null;

    const evLower = eventName.toLowerCase();
    const typeUpper = (type || '').toUpperCase();

    // Fix PMI scaling: If event includes "PMI" and value < 1.0 (e.g. 0.022 or 0.528)
    if (typeUpper === 'PMI' || typeUpper === 'AUD_SERVICES' || evLower.includes('pmi')) {
      if (Math.abs(num) < 1.0 && Math.abs(num) > 0) {
        if (Math.abs(num) >= 0.3) {
          num = num * 100;
        } else if (Math.abs(num) >= 0.03) {
          num = num * 1000;
        } else {
          num = 50 + (num * 100);
        }
      }
      return parseFloat(num.toFixed(1));
    }

    // Fix Unemployment scaling (rate vs change)
    if (typeUpper === 'UNEMP_RATE' || typeUpper === 'EUR_UNEMP_FIXED' || (evLower.includes('unemp') && (evLower.includes('rate') || evLower.includes('tasa') || evLower.includes('paro')))) {
      if (isExplicitPercent) {
        num = num / 100.0;
      } else {
        if (Math.abs(num) >= 1.0) {
          num = num / 100.0; // e.g. 4.1 -> 0.041
        } else if (Math.abs(num) >= 0.15) {
          num = num / 10.0; // e.g. 0.62 -> 0.062, 0.41 -> 0.041
        } else if (Math.abs(num) < 0.015 && Math.abs(num) > 0.001) {
          num = num * 10.0; // recover accidental 0.0062 -> 0.062 or 0.0041 -> 0.041
        }
      }
      return parseFloat(num.toFixed(4));
    }

    // Thousands types stored in thousands (NFP, Jobs changes, Claims, Unemployment change)
    const thousandsTypes = ["NFP", "JOBS_K", "CAD_JOBS", "GBP_CLAIMANT", "GER_UNEMP_CHANGE", "CHF_UNEMP_CHANGE"];
    if (thousandsTypes.includes(typeUpper) || evLower.includes('nfp') || evLower.includes('payrolls') || evLower.includes('claimant')) {
      if (Math.abs(num) >= 500 && !hasK) {
        return parseFloat((num / 1000).toFixed(1));
      }
      return parseFloat(num.toFixed(1));
    }

    // Percentage types stored as decimals (CPI, GDP, Retail Sales, Card Transactions)
    const percentTypes = ["CPI", "PCT_GROWTH", "CARD_TRANS", "GBP_RETAIL"];
    if (percentTypes.includes(typeUpper) || isExplicitPercent) {
      if (!isExplicitPercent && Math.abs(num) >= 20.0) return null;
      if (isExplicitPercent || Math.abs(num) >= 0.1) {
        num = num / 100.0;
      }
      return parseFloat(num.toFixed(4));
    }

    // Trade Balance stored in billions (convert M -> B)
    if (typeUpper === 'TRADE_BAL') {
      if (hasM && !hasB) {
        num = num / 1000.0;
      }
      return parseFloat(num.toFixed(2));
    }

    // Surveys & Confidence Indices (CONFIDENCE, INDEX_SMALL, SURVEY_5, ANZ_BIZ)
    return parseFloat(num.toFixed(2));
  };

  const processCurrencySpreadsheet = (file: File) => {
    if (!file) return;
    setUploadModal(null);
    const fileName = file.name.toLowerCase();

    // 1. JSON Backup Restore
    if (fileName.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const imported = JSON.parse(evt.target?.result as string);
          const sanitized = sanitizeImportedState(imported);
          if (sanitized) {
            setCurrencyIndicators(sanitized);
            try {
              localStorage.setItem('forex_dashboard_data_v3', JSON.stringify(sanitized));
            } catch {}
            const importedUpdatedAt =
              typeof imported?.lastUpdatedAt === 'string' && !Number.isNaN(Date.parse(imported.lastUpdatedAt))
                ? imported.lastUpdatedAt
                : new Date().toISOString();
            stampValuationUpdated(importedUpdatedAt);
            clearRecentIndicatorChanges();
            setRecentlyEditedValuationSlots({});
            if (imported?.previousValuationLock?.totals && typeof imported.previousValuationLock.totals === 'object') {
              const restoredLock = {
                totals: imported.previousValuationLock.totals,
                lockedAt: imported.previousValuationLock.lockedAt || new Date().toISOString().slice(0, 10),
              };
              setPreviousValuationLock(restoredLock);
              try {
                localStorage.setItem('forex_dashboard_prev_totals_v1', JSON.stringify(restoredLock));
              } catch {}
            } else {
              setPreviousValuationLock(null);
              try {
                localStorage.removeItem('forex_dashboard_prev_totals_v1');
              } catch {}
            }
            setUploadModal({
              isOpen: true,
              type: 'success',
              title: language === 'es' ? "Importación Exitosa" : "Backup Restored",
              message: language === 'es' ? "¡Copia de seguridad de Valoración restaurada con éxito!" : "Currency Indicators backup restored successfully!"
            });
          } else {
            setUploadModal({
              isOpen: true,
              type: 'error',
              title: language === 'es' ? "Error en Archivo" : "Invalid Backup",
              message: language === 'es' ? "Archivo JSON inválido. Debe contener las 8 divisas G10." : "Invalid backup JSON file. Must contain valid G10 currency arrays."
            });
          }
        } catch {
          setUploadModal({
            isOpen: true,
            type: 'error',
            title: language === 'es' ? "Error en Archivo" : "Invalid Backup",
            message: language === 'es' ? "Archivo JSON de copia de seguridad inválido." : "Invalid backup JSON file."
          });
        }
      };
      reader.readAsText(file);
      return;
    }

    // 2. Core Matrix Processor for CSV / XLSX / XLS
    const processMatrix = (rawRows: any[][]) => {
      // Clear any prior modal state immediately
      setUploadModal(null);

      if (!rawRows || rawRows.length === 0) {
        setUploadModal({
          isOpen: true,
          type: 'error',
          title: language === 'es' ? "Archivo Vacío" : "Empty File",
          message: language === 'es' ? "El archivo no contiene filas legibles." : "No readable data rows found in uploaded file."
        });
        return;
      }

      const mappedRows = rawRows.map(row => {
        if (!row) return [];
        const cleanRow = (Array.isArray(row) ? row : Object.values(row)).map((cell: any) => {
          if (cell === null || cell === undefined) return '';
          if (cell instanceof Date) {
            // Catch Excel time-only epoch dates (1899/1900)
            if (cell.getFullYear() <= 1905) {
              return String(cell.getHours()).padStart(2, '0') + ':' + String(cell.getMinutes()).padStart(2, '0');
            }
            // Safely convert real dates to YYYY-MM-DD
            const y = cell.getFullYear();
            const m = String(cell.getMonth() + 1).padStart(2, '0');
            const d = String(cell.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
          }
          return String(cell).trim();
        });
        return cleanRow;
      });
      const cleanRows = mappedRows.filter(r => r && r.some((c: any) => c !== ''));
      if (cleanRows.length === 0) {
        setUploadModal({
          isOpen: true,
          type: 'error',
          title: language === 'es' ? "Archivo Vacío" : "Empty File",
          message: language === 'es' ? "El archivo no contiene filas legibles." : "No readable data rows found in uploaded file."
        });
        return;
      }

      // Normalization helper for header detection (accent & case insensitive)
      const cleanHeaderStr = (s: any) => {
        return String(s || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      };

      // Column detection indices
      let headerRowIdx = -1;
      let eventCol = -1;
      let currCol = -1;
      let actualCol = -1;
      let forecastCol = -1;
      let prevCol = -1;
      let impCol = -1;
      let dateCol = -1;
      let timeCol = -1;

      const isEventHeader = (h: string) => /^(event|evento|indicator|indicador|release|acontecimiento|title|titulo|description|descripcion|headline|report|reporte|item|data|nombre)/.test(h) || h.includes('event') || h.includes('indicat') || h.includes('release');
      const isCcyHeader = (h: string) => /^(cur|div|currency|divisa|moneda|country|pais|zone|zona|ccy|iso)/.test(h) || h === 'cur' || h === 'div';
      const isActualHeader = (h: string) => /^(actual|act|dato actual|real|current|publicado|latest|valor actual|valor real)/.test(h) || h.includes('actual') || h.includes('real');
      const isForecastHeader = (h: string) => /^(forecast|fcst|prevision|previsto|pronostico|consenso|consensus|expected|est|estimado|median)/.test(h) || h.includes('forecast') || h.includes('previs') || h.includes('pronost') || h.includes('consen');
      const isPrevHeader = (h: string) => /^(previous|prev|prior|previo|anterior|revisado|last|previo valor)/.test(h) || h.includes('prev') || h.includes('prior') || h.includes('anter');
      const isImpHeader = (h: string) => /^(imp|importance|importancia|vol|volatilidad|impact|impacto)/.test(h) || h === 'imp' || h.includes('imp');
      const isDateHeader = (h: string) => /^(date|fecha|day|dia|release date|period|periodo)/.test(h) || h.includes('fecha') || h.includes('date');
      const isTimeHeader = (h: string) => /^(time|hora|hour)/.test(h) || h.includes('time') || h.includes('hora');

      // Scan rows to detect actual header row
      for (let r = 0; r < Math.min(cleanRows.length, 30); r++) {
        const row = cleanRows[r].map(cleanHeaderStr);
        const hasTime = row.some(isTimeHeader);
        const hasEvent = row.some(isEventHeader);
        const hasCcy = row.some(isCcyHeader);
        const hasNum = row.some(isActualHeader) || row.some(isForecastHeader) || row.some(isPrevHeader);

        // Check for exact Investing.com header row format ['Time', 'Cur.', 'Event', 'Imp.', 'Actual', 'Forecast', 'Previous']
        if ((hasCcy && hasEvent) || (hasEvent && hasNum) || (hasCcy && hasNum) || (hasTime && hasEvent)) {
          headerRowIdx = r;
          row.forEach((cell, idx) => {
            if (isDateHeader(cell) && dateCol === -1) dateCol = idx;
            else if (isTimeHeader(cell) && timeCol === -1) timeCol = idx;
            else if (isCcyHeader(cell) && currCol === -1) currCol = idx;
            else if (isEventHeader(cell) && eventCol === -1) eventCol = idx;
            else if (isImpHeader(cell) && impCol === -1) impCol = idx;
            else if (isActualHeader(cell) && actualCol === -1) actualCol = idx;
            else if (isForecastHeader(cell) && forecastCol === -1) forecastCol = idx;
            else if (isPrevHeader(cell) && prevCol === -1) prevCol = idx;
          });

          // Exact position fallback for standard Investing.com export headers ['Time', 'Cur.', 'Event', 'Imp.', 'Actual', 'Forecast', 'Previous']
          if (timeCol === -1 && row.length >= 7 && (row[0] === 'time' || cleanRows[r][0]?.toLowerCase().includes('time'))) {
            timeCol = 0;
          }
          if (currCol === -1 && row.length >= 7 && (row[1] === 'cur' || cleanRows[r][1]?.toLowerCase().includes('cur'))) {
            currCol = 1;
          }
          if (eventCol === -1 && row.length >= 7) {
            if (row[3] === 'event' || cleanRows[r][3]?.toLowerCase().includes('event') || cleanRows[r][3]?.toLowerCase().includes('evento') || cleanRows[r][3]?.toLowerCase().includes('indicat')) {
              eventCol = 3;
            } else if (row[2] === 'event' || cleanRows[r][2]?.toLowerCase().includes('event') || cleanRows[r][2]?.toLowerCase().includes('evento')) {
              eventCol = 2;
            }
          }
          if (impCol === -1 && row.length >= 7) {
            if (row[2] === 'imp' || cleanRows[r][2]?.toLowerCase().includes('imp')) impCol = 2;
            else if (row[3] === 'imp' || cleanRows[r][3]?.toLowerCase().includes('imp')) impCol = 3;
          }
          if (actualCol === -1 && row.length >= 7 && (row[4] === 'actual' || cleanRows[r][4]?.toLowerCase().includes('actual'))) {
            actualCol = 4;
          }
          if (forecastCol === -1 && row.length >= 7 && (row[5] === 'forecast' || cleanRows[r][5]?.toLowerCase().includes('forecast'))) {
            forecastCol = 5;
          }
          if (prevCol === -1 && row.length >= 7 && (row[6] === 'previous' || cleanRows[r][6]?.toLowerCase().includes('prev'))) {
            prevCol = 6;
          }
          break;
        }
      }

      // Smart column heuristic fallback if headers are missing or not fully identified
      const candidateDataRows = headerRowIdx !== -1 ? cleanRows.slice(headerRowIdx + 1) : cleanRows;
      const sampleRows = candidateDataRows.slice(0, 20);

      if (sampleRows.length > 0) {
        const numCols = Math.max(...sampleRows.map(r => r.length));

        // 1. Detect Currency Column
        if (currCol === -1) {
          for (let c = 0; c < numCols; c++) {
            let ccyMatches = 0;
            sampleRows.forEach(row => {
              const cellVal = row[c];
              const s = typeof cellVal === 'string' ? cellVal.trim().toUpperCase() : String(cellVal || '').trim().toUpperCase();
              const mappedVal = INVESTING_COM_MAP[s] || normalizeCurrencyCode(cellVal);
              if (isG10Currency(mappedVal) || mappedVal === 'CNH') {
                ccyMatches++;
              }
            });
            if (ccyMatches >= Math.max(2, Math.floor(sampleRows.length * 0.25))) {
              currCol = c;
              break;
            }
          }
        }

        // 2. Detect Event Column
        if (eventCol === -1) {
          let bestCol = -1;
          let bestScore = 0;
          for (let c = 0; c < numCols; c++) {
            if (c === currCol) continue;
            let textScore = 0;
            sampleRows.forEach(row => {
              const val = String(row[c] || '').toLowerCase();
              if (val.length >= 5 && isNaN(Number(val)) && !val.includes(':') && !/^\d{4}-\d{2}/.test(val)) {
                textScore += 2;
                if (/pmi|cpi|sales|unemp|payroll|gdp|sentiment|survey|rate|confidence|ipc|desempleo|ventas/i.test(val)) {
                  textScore += 5;
                }
              }
            });
            if (textScore > bestScore) {
              bestScore = textScore;
              bestCol = c;
            }
          }
          if (bestCol !== -1 && bestScore >= 4) {
            eventCol = bestCol;
          }
        }

        // 3. Detect Numeric Columns (Actual, Forecast, Previous)
        if (actualCol === -1 || forecastCol === -1 || prevCol === -1) {
          const numericCols: number[] = [];
          for (let c = 0; c < numCols; c++) {
            if (c === currCol || c === eventCol || c === dateCol || c === timeCol) continue;
            let numCount = 0;
            sampleRows.forEach(row => {
              const val = String(row[c] || '').trim().replace(/[%+]/g, '');
              if (val !== '' && val !== '-' && val !== 'N/A' && !isNaN(parseFloat(val)) && !val.includes(':') && !/^\d{4}-\d{2}/.test(val)) {
                numCount++;
              }
            });
            if (numCount >= Math.max(2, Math.floor(sampleRows.length * 0.2))) {
              numericCols.push(c);
            }
          }
          if (numericCols.length >= 3) {
            if (actualCol === -1) actualCol = numericCols[0];
            if (forecastCol === -1) forecastCol = numericCols[1];
            if (prevCol === -1) prevCol = numericCols[2];
          } else if (numericCols.length === 2) {
            if (actualCol === -1) actualCol = numericCols[0];
            if (prevCol === -1) prevCol = numericCols[1];
          } else if (numericCols.length === 1) {
            if (actualCol === -1) actualCol = numericCols[0];
          }
        }
      }

      const dataRows = headerRowIdx !== -1 ? cleanRows.slice(headerRowIdx + 1) : cleanRows;
      if (dataRows.length === 0) {
        setUploadModal({
          isOpen: true,
          type: 'error',
          title: language === 'es' ? "Sin Filas de Datos" : "No Data Rows",
          message: language === 'es' ? "No se encontraron filas de datos posteriores a los encabezados." : "No data rows found below headers."
        });
        return;
      }

      let currentDate: string | null = null;

      // Check if LocalStorage is empty or needs baseline load
      const isStorageEmpty = !localStorage.getItem('forex_dashboard_data_v3');
      const isBaselineMode = valuationUpdateMode === 'baseline' || isStorageEmpty;

      interface CandidateRelease {
        date: string;
        time: string;
        actual: number | null;
        forecast: number | null;
        previous: number | null;
        weight: string;
        hasActual: boolean;
        eventName: string;
      }
      const slotUpdates: Record<string, Record<number, CandidateRelease[]>> = {};
      const collectedActualPrints: Array<{
        date: string;
        ccy: string;
        event: string;
        actual: string;
        forecast?: string;
        previous?: string;
      }> = [];

      dataRows.forEach((row) => {
        // Check for date row separator (e.g. "Monday, Nov 2, 2026", "Lunes, 2 de Noviembre de 2026", "2026-11-02", etc.)
        const nonBlankCells = row.filter((c: any) => String(c || '').trim() !== '');
        if (nonBlankCells.length <= 3) {
          for (const cell of nonBlankCells) {
            const parsedD = formatSpreadsheetDate(cell);
            if (parsedD) {
              currentDate = parsedD;
              return; // Header/separator row, skip to next row
            }
          }
        }

        if (dateCol !== -1 && row[dateCol]) {
          const parsedDate = formatSpreadsheetDate(row[dateCol]);
          if (parsedDate) currentDate = parsedDate;
        }

        // Extract raw event text
        let rawEvent = '';
        if (eventCol !== -1 && row[eventCol] !== undefined) {
          rawEvent = String(row[eventCol] || '').trim();
        } else {
          const textCells = row.map((c: any) => String(c || '').trim()).filter((s: string) => s.length > 4 && isNaN(Number(s)) && !s.includes(':'));
          if (textCells.length > 0) rawEvent = textCells[0];
        }

        if (!rawEvent || rawEvent.length < 3) return;

        // Extract raw currency value
        let rawCur: any = '';
        if (currCol !== -1 && row[currCol] !== undefined && row[currCol] !== '') {
          rawCur = row[currCol];
        } else if (typeof row === 'object' && row !== null && !Array.isArray(row)) {
          rawCur = (row as any)['Cur.'] || (row as any)['Currency'] || (row as any)['Cur'] || (row as any)['cur.'] || (row as any)['currency'] || (row as any)['Country'] || (row as any)['country'] || '';
        }

        const safeStr = typeof rawCur === 'string' ? rawCur.trim().toUpperCase() : String(rawCur || '').trim().toUpperCase();
        let normalizedCurrency = INVESTING_COM_MAP[safeStr] || safeStr;

        // Route China Manufacturing PMI releases (NOT PPI % or Non-Manufacturing PMI) to AUD's China PMI slot
        if (
          ['CN', 'CNY', 'CNH', 'CHN', 'CHINA'].includes(safeStr) &&
          rawEvent.toLowerCase().includes('manufacturing') &&
          rawEvent.toLowerCase().includes('pmi') &&
          !rawEvent.toLowerCase().includes('non-manufacturing')
        ) {
          normalizedCurrency = 'AUD';
        }

        const G10_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'];

        // Fallback scan ONLY if safeStr was empty or not in G10 (only match valid isolated currency codes or countries)
        if (!G10_CURRENCIES.includes(normalizedCurrency)) {
          const cells = Array.isArray(row) ? row : Object.values(row);
          for (const cell of cells) {
            const s = typeof cell === 'string' ? cell.trim().toUpperCase() : String(cell || '').trim().toUpperCase();
            if (G10_CURRENCIES.includes(s) || (s.length >= 3 && INVESTING_COM_MAP[s])) {
              const mapped = INVESTING_COM_MAP[s];
              if (mapped && G10_CURRENCIES.includes(mapped)) {
                normalizedCurrency = mapped;
                break;
              }
            }
          }
        }

        if (!G10_CURRENCIES.includes(normalizedCurrency)) {
          const inferred = inferCurrencyFromText(rawEvent);
          if (inferred && G10_CURRENCIES.includes(inferred)) {
            normalizedCurrency = inferred;
          }
        }

        // Collect all released prints (even non-Valuation events) for Consensus auto-matching
        if (actualCol !== -1 && row[actualCol] !== undefined) {
          const rawActStr = String(row[actualCol] || '').trim();
          if (
            rawActStr !== '' &&
            rawActStr !== '-' &&
            rawActStr !== '—' &&
            rawActStr !== 'ND' &&
            rawActStr !== 'N/A' &&
            parseMacroNumber(rawActStr) !== null
          ) {
            const rawFcstStr = forecastCol !== -1 && row[forecastCol] !== undefined ? String(row[forecastCol] || '').trim() : '';
            const rawPrevStr = prevCol !== -1 && row[prevCol] !== undefined ? String(row[prevCol] || '').trim() : '';
            let rowReleaseDate = currentDate;
            if (dateCol !== -1 && row[dateCol]) {
              const parsedColDate = formatSpreadsheetDate(row[dateCol]);
              if (parsedColDate) rowReleaseDate = parsedColDate;
            }
            if (!rowReleaseDate) rowReleaseDate = new Date().toISOString().split('T')[0];
            const printCcy = normalizedCurrency || safeStr;
            if (printCcy) {
              collectedActualPrints.push({
                date: rowReleaseDate,
                ccy: printCcy,
                event: rawEvent,
                actual: rawActStr,
                forecast: rawFcstStr && rawFcstStr !== '-' && rawFcstStr !== '—' ? rawFcstStr : undefined,
                previous: rawPrevStr && rawPrevStr !== '-' && rawPrevStr !== '—' ? rawPrevStr : undefined,
              });
            }
          }
        }

        if (!G10_CURRENCIES.includes(normalizedCurrency)) return;

        const targetCurr = normalizedCurrency;
        const indList = DEFAULT_CURRENCY_INDICATORS[targetCurr] || [];
        const matchedIdx = findIndicatorIndex(targetCurr, rawEvent, indList, safeStr || rawCur);

        if (matchedIdx !== -1) {
          const item = indList[matchedIdx];
          let actVal: number | null = null;
          let hasActual = false;

          if (actualCol !== -1 && row[actualCol] !== undefined && row[actualCol] !== '' && row[actualCol] !== '-' && row[actualCol] !== 'ND' && row[actualCol] !== 'N/A') {
            actVal = parseSpreadsheetValue(row[actualCol], item.type, item.name);
            const indexTypes = ["PMI", "AUD_SERVICES", "CONFIDENCE", "INDEX_SMALL", "SURVEY_5", "ANZ_BIZ"];
            if (actVal === 0 && indexTypes.includes(item.type)) {
              actVal = null;
            } else {
              hasActual = true;
            }
          }

          let fcVal: number | null = null;
          if (forecastCol !== -1 && row[forecastCol] !== undefined && row[forecastCol] !== '' && row[forecastCol] !== '-' && row[forecastCol] !== 'ND' && row[forecastCol] !== 'N/A') {
            fcVal = parseSpreadsheetValue(row[forecastCol], item.type, item.name);
          }

          let pvVal: number | null = null;
          if (prevCol !== -1 && row[prevCol] !== undefined && row[prevCol] !== '' && row[prevCol] !== '-' && row[prevCol] !== 'ND' && row[prevCol] !== 'N/A') {
            pvVal = parseSpreadsheetValue(row[prevCol], item.type, item.name);
          }

          let weightVal = item.weight;
          // Preserve curated ±20 economic multiplier weights (do not overwrite with generic Investing.com stars)

          let timeVal = item.time || "08:30:00";
          if (timeCol !== -1 && row[timeCol] !== undefined && row[timeCol] !== '') {
            timeVal = formatTimeTo24h(row[timeCol], timeVal);
          }

          let releaseDate = currentDate;
          if (dateCol !== -1 && row[dateCol]) {
            const parsedColDate = formatSpreadsheetDate(row[dateCol]);
            if (parsedColDate) releaseDate = parsedColDate;
          }
          if (!releaseDate) releaseDate = new Date().toISOString().split('T')[0];

          if (!slotUpdates[targetCurr]) slotUpdates[targetCurr] = {};
          if (!slotUpdates[targetCurr][matchedIdx]) slotUpdates[targetCurr][matchedIdx] = [];

          slotUpdates[targetCurr][matchedIdx].push({
            date: releaseDate,
            time: timeVal,
            actual: actVal,
            forecast: fcVal,
            previous: pvVal,
            weight: weightVal,
            hasActual,
            eventName: rawEvent
          });
        }
      });

      const sameOptionalNum = (a: number | null | undefined, b: number | null | undefined): boolean => {
        const aNull = a === null || a === undefined || Number.isNaN(a);
        const bNull = b === null || b === undefined || Number.isNaN(b);
        if (aNull && bNull) return true;
        if (aNull || bNull) return false;
        return Math.abs((a as number) - (b as number)) <= Math.max(1e-6, Math.abs(b as number) * 1e-6);
      };

      let updatedCount = 0;
      let unchangedCount = 0;
      let olderSkippedCount = 0;
      const updatedCurrencies = new Set<string>();
      const batchChanges: Record<string, { oldScore: number; newScore: number; delta: number; updatedAt: string }> = {};
      const todayIso = new Date().toISOString().slice(0, 10);

      // Compute updated state synchronously BEFORE setCurrencyIndicators so the modal
      // reports the real updatedCount & updatedCurrencies (React 18 batches state updaters asynchronously).
      const baseSource = isBaselineMode ? DEFAULT_CURRENCY_INDICATORS : currencyIndicators;
      const nextState: Record<string, MacroIndicator[]> = JSON.parse(JSON.stringify(baseSource));

      for (const curr of Object.keys(slotUpdates)) {
        const slotMap = slotUpdates[curr];
        if (!nextState[curr]) nextState[curr] = JSON.parse(JSON.stringify(DEFAULT_CURRENCY_INDICATORS[curr] || []));
        const list = [...nextState[curr]];

        for (const slotStr of Object.keys(slotMap)) {
          const slotIdx = parseInt(slotStr, 10);
          const candidates = slotMap[slotIdx];
          if (!candidates || candidates.length === 0 || !list[slotIdx]) continue;

          let chosenCandidate: CandidateRelease | null = null;
          // Class 55: For CAD CPI slot on the same release date, prefer BoC Core (Trimmed/Median/Common) over tax-distorted Headline CPI
          const getCandidatePriority = (c: CandidateRelease): number => {
            if (curr === 'CAD' && list[slotIdx]?.name?.toLowerCase().includes('boc core')) {
              const ev = (c.eventName || '').toLowerCase();
              if (ev.includes('trimmed') || ev.includes('median') || ev.includes('common')) return 2;
              if (ev.includes('core')) return 1;
              return 0;
            }
            return 0;
          };
          const sortCandidates = (arr: CandidateRelease[]) =>
            arr.sort((a, b) => a.date.localeCompare(b.date) || getCandidatePriority(a) - getCandidatePriority(b));

          if (!isBaselineMode) {
            const releasedCandidates = candidates.filter(c => c.hasActual && c.actual !== null && !isNaN(c.actual));
            if (releasedCandidates.length === 0) continue;
            sortCandidates(releasedCandidates);
            chosenCandidate = releasedCandidates[releasedCandidates.length - 1];
          } else {
            const releasedCandidates = candidates.filter(c => c.hasActual && c.actual !== null && !isNaN(c.actual));
            if (releasedCandidates.length > 0) {
              sortCandidates(releasedCandidates);
              chosenCandidate = releasedCandidates[releasedCandidates.length - 1];
            } else {
              sortCandidates(candidates);
              chosenCandidate = candidates[candidates.length - 1];
            }
          }

          if (!chosenCandidate) continue;

          const item = { ...list[slotIdx] };

          // In incremental weekly mode, never overwrite a strictly newer already-released indicator with an older calendar row
          if (
            !isBaselineMode &&
            item.actual !== null &&
            item.date &&
            chosenCandidate.date &&
            chosenCandidate.date < item.date
          ) {
            olderSkippedCount++;
            continue;
          }

          const oldScore = evaluateIndicator(item).score || 0;
          const isNewerRelease = Boolean(chosenCandidate.date && item.date && chosenCandidate.date > item.date);
          const priorActual = item.actual;

          const nextDate = chosenCandidate.date || item.date;
          const nextPrevious =
            chosenCandidate.previous !== null
              ? chosenCandidate.previous
              : isNewerRelease && priorActual !== null
                ? priorActual
                : item.previous;
          const rawNextForecast = chosenCandidate.forecast;
          const nextForecast = isPlaceholderZeroForecast({ ...item, forecast: rawNextForecast })
            ? null
            : rawNextForecast;
          const nextActual = chosenCandidate.actual;

          // In incremental weekly mode, skip rows whose date & values are already saved identically
          if (
            !isBaselineMode &&
            item.actual !== null &&
            item.date === nextDate &&
            sameOptionalNum(item.actual, nextActual) &&
            sameOptionalNum(item.forecast, nextForecast) &&
            sameOptionalNum(item.previous, nextPrevious)
          ) {
            unchangedCount++;
            continue;
          }

          if (chosenCandidate.date) item.date = chosenCandidate.date;
          if (chosenCandidate.time) item.time = chosenCandidate.time;
          item.previous = nextPrevious;
          item.forecast = nextForecast;
          item.actual = nextActual;
          if (chosenCandidate.weight) item.weight = chosenCandidate.weight;

          const evalRes = evaluateIndicator(item);
          item.netChange = evalRes.netChange;
          item.score = evalRes.score;

          if (!isBaselineMode) {
            const newScore = evalRes.score || 0;
            const delta = parseFloat((newScore - oldScore).toFixed(1));
            const valueChanged =
              isNewerRelease ||
              priorActual !== item.actual ||
              oldScore !== newScore;
            if (valueChanged) {
              batchChanges[`${curr}::${item.name}`] = {
                oldScore,
                newScore,
                delta,
                updatedAt: todayIso,
              };
            }
          }

          list[slotIdx] = item;
          updatedCount++;
          updatedCurrencies.add(curr);
        }

        nextState[curr] = list;
      }

      // Persist all released prints for Consensus matching (including events not tracked in Valuation)
      let newlySavedConsensusPrints = 0;
      if (collectedActualPrints.length > 0) {
        const cutoffMs = Date.now() - 30 * 86400000;
        const printMap = new Map<
          string,
          { date: string; ccy: string; event: string; actual: string; forecast?: string; previous?: string }
        >();
        for (const existingPrint of pastedActuals) {
          const ms = Date.parse(`${existingPrint.date}T00:00:00Z`);
          if (!Number.isNaN(ms) && ms < cutoffMs) continue;
          const key = `${existingPrint.date}|${existingPrint.ccy}|${existingPrint.event.toLowerCase().trim()}`;
          printMap.set(key, existingPrint);
        }
        for (const nextPrint of collectedActualPrints) {
          const key = `${nextPrint.date}|${nextPrint.ccy}|${nextPrint.event.toLowerCase().trim()}`;
          const prevPrint = printMap.get(key);
          if (!prevPrint || prevPrint.actual !== nextPrint.actual) {
            newlySavedConsensusPrints++;
          }
          printMap.set(key, nextPrint);
        }
        const mergedPrints = Array.from(printMap.values())
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 400);
        setPastedActuals(mergedPrints);
        try {
          localStorage.setItem('kairos_pasted_actuals_v1', JSON.stringify(mergedPrints));
        } catch {}
      }

      if (updatedCount > 0) {
        setCurrencyIndicators(nextState);
        try {
          localStorage.setItem('forex_dashboard_data_v3', JSON.stringify(nextState));
        } catch {}
        stampValuationUpdated();

        if (isBaselineMode) {
          clearRecentIndicatorChanges();
        } else if (Object.keys(batchChanges).length > 0) {
          const mergedChanges = { ...recentIndicatorChanges, ...batchChanges };
          setRecentIndicatorChanges(mergedChanges);
          try {
            localStorage.setItem('forex_dashboard_recent_changes_v1', JSON.stringify(mergedChanges));
          } catch {}
        }

        const totalSlots = Object.values(nextState).reduce((acc, arr) => acc + (arr?.length || 0), 0);
        const unaffectedCount = Math.max(0, totalSlots - updatedCount);
        const skippedNoteEn = unchangedCount > 0 ? ` ${unchangedCount} already up to date (skipped).` : '';
        const skippedNoteEs = unchangedCount > 0 ? ` ${unchangedCount} ya estaban al día (omitidos).` : '';
        setUploadModal({
          isOpen: true,
          type: 'success',
          title: isBaselineMode
            ? (language === 'es' ? "Base Histórica Cargada" : "Baseline Loaded")
            : (language === 'es' ? "Actualización Semanal Aplicada" : "Weekly Update Applied"),
          message: isBaselineMode
            ? (language === 'es'
                ? `Base cargada: ${updatedCount} indicadores en ${updatedCurrencies.size} divisa(s) (${Array.from(updatedCurrencies).join(', ')}).`
                : `Baseline loaded: ${updatedCount} indicators across ${updatedCurrencies.size} currencies (${Array.from(updatedCurrencies).join(', ')}).`)
            : (language === 'es'
                ? `Actualizados ${updatedCount} indicador(es) en ${updatedCurrencies.size} divisa(s) (${Array.from(updatedCurrencies).join(', ')}).${skippedNoteEs} Los otros ${unaffectedCount} indicadores no cambiaron.`
                : `Updated ${updatedCount} indicator(s) across ${updatedCurrencies.size} currencies (${Array.from(updatedCurrencies).join(', ')}).${skippedNoteEn} ${unaffectedCount} other indicators stayed untouched.`),
          updatedCount,
          currencies: Array.from(updatedCurrencies)
        });
      } else if (unchangedCount > 0 || olderSkippedCount > 0) {
        const totalSkipped = unchangedCount + olderSkippedCount;
        setUploadModal({
          isOpen: true,
          type: 'success',
          title: language === 'es' ? "Todo al Día" : "Already Up to Date",
          message: language === 'es'
            ? `Los ${totalSkipped} indicador(es) detectados ya están guardados con los mismos datos${olderSkippedCount > 0 ? ` (${olderSkippedCount} con fecha anterior omitidos)` : ''}. No se necesitaron cambios.`
            : `All ${totalSkipped} matched indicator(s) are already up to date in Valuation${olderSkippedCount > 0 ? ` (${olderSkippedCount} older release(s) skipped)` : ''}. No changes were needed.`,
          updatedCount: 0,
          currencies: []
        });
      } else if (newlySavedConsensusPrints > 0) {
        setUploadModal({
          isOpen: true,
          type: 'success',
          title: language === 'es' ? "Datos de Consenso Sincronizados" : "Consensus Prints Synced",
          message: language === 'es'
            ? `Se guardaron ${newlySavedConsensusPrints} dato(s) real(es) para el Filtro de Consenso (ningún indicador G10 de Valoración necesitó cambios).`
            : `Saved ${newlySavedConsensusPrints} released print(s) for Consensus matching (no Valuation G10 slots needed changes).`,
          updatedCount: 0,
          currencies: []
        });
      } else {
        setUploadModal({
          isOpen: true,
          type: 'error',
          title: language === 'es' ? "Sin Indicadores Compatibles" : "No Matching Indicators",
          message: language === 'es'
            ? "No se encontraron indicadores G10 compatibles en el archivo. Revisa que sea una exportación del calendario económico."
            : "No matching G10 indicators found in this file. Make sure it’s an economic calendar export."
        });
      }
    };

    // Parse CSV / TSV / TXT
    if (fileName.endsWith('.csv') || fileName.endsWith('.tsv') || fileName.endsWith('.txt')) {
      Papa.parse(file, {
        header: false,
        skipEmptyLines: 'greedy',
        complete: (res) => processMatrix(res.data as any[][]),
        error: (err) => {
          setUploadModal({
            isOpen: true,
            type: 'error',
            title: language === 'es' ? "Error al procesar CSV" : "CSV Parse Error",
            message: err.message
          });
        }
      });
    }
    // Parse XLSX / XLS
    else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const XLSX = await import('xlsx');
          const data = new Uint8Array(evt.target?.result as ArrayBuffer);
          let workbook: any = null;
          try {
            workbook = XLSX.read(data, { type: 'array' });
          } catch (readErr) {
            // Check if HTML table disguised as .xls
            try {
              const textContent = new TextDecoder().decode(data);
              if (textContent.includes('<table') || textContent.includes('<html')) {
                const doc = new DOMParser().parseFromString(textContent, 'text/html');
                const table = doc.querySelector('table');
                if (table) {
                  const rows: any[][] = [];
                  table.querySelectorAll('tr').forEach(tr => {
                    const row: any[] = [];
                    tr.querySelectorAll('td, th').forEach(td => row.push(td.textContent?.trim() || ''));
                    if (row.length > 0) rows.push(row);
                  });
                  if (rows.length > 0) {
                    processMatrix(rows);
                    return;
                  }
                }
              }
            } catch {}
            throw readErr;
          }

          if (workbook && workbook.SheetNames && workbook.SheetNames.length > 0) {
            let bestSheet = workbook.Sheets[workbook.SheetNames[0]];
            let maxRows = 0;
            for (const sName of workbook.SheetNames) {
              const s = workbook.Sheets[sName];
              if (!s || !s['!ref']) continue;
              const testMatrix: any[][] = XLSX.utils.sheet_to_json(s, { header: 1, defval: "" });
              if (testMatrix.length > maxRows) {
                maxRows = testMatrix.length;
                bestSheet = s;
              }
            }

            const sheetMatrix: any[][] = XLSX.utils.sheet_to_json(bestSheet, { header: 1, defval: "" });
            processMatrix(sheetMatrix);
          }
        } catch (err: any) {
          setUploadModal({
            isOpen: true,
            type: 'error',
            title: language === 'es' ? "Error en Hoja Excel" : "Excel Reading Error",
            message: err.message || "Failed to parse Excel spreadsheet"
          });
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      setUploadModal({
        isOpen: true,
        type: 'error',
        title: language === 'es' ? "Formato no compatible" : "Unsupported Format",
        message: language === 'es' ? "Por favor suba un archivo .xlsx, .xls o .csv." : "Please upload a .xlsx, .xls, or .csv file."
      });
    }
  };

  const handleCurrencyInvestingUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setUploadModal(null); // Explicitly reset error modal state
    if (file) processCurrencySpreadsheet(file);
    e.target.value = ''; // Clear file input so user can re-upload the same file
  };

  const handleAutoSyncValuation = async (week: 'this' | 'next' = 'this') => {
    if (isSyncingValuation) return;
    setIsSyncingValuation(true);
    try {
      const result = await fetchWeeklyCalendar(week);
      const csvFile = rowsToCsvFile(result.rows, `kairos_weekly_sync_${week}.csv`);
      processCurrencySpreadsheet(csvFile);
    } catch (err: any) {
      setUploadModal({
        isOpen: true,
        type: 'error',
        title: language === 'es' ? 'Error en Auto-Sync Semanal' : 'Weekly Auto-Sync Failed',
        message:
          err?.message ||
          (language === 'es'
            ? 'No se pudo obtener el calendario semanal. Asegúrate de estar ejecutando ./start.sh.'
            : 'Could not fetch live weekly calendar. Make sure the local dev server (./start.sh) is running.'),
      });
    } finally {
      setIsSyncingValuation(false);
    }
  };

  const valuationPastePreview = useMemo(() => {
    type PasteRowStatus = 'new' | 'revised' | 'unchanged' | 'no_actual' | 'older';
    type PreviewMatch = {
      ccy: string;
      slotName: string;
      rawEvent: string;
      date: string;
      actual: string;
      forecast: string;
      previous: string;
      status: PasteRowStatus;
    };
    const empty = {
      totalRows: 0,
      matched: [] as PreviewMatch[],
      newCount: 0,
      revisedCount: 0,
      unchangedCount: 0,
      noActualCount: 0,
      olderCount: 0,
    };
    if (!valRawPasteText.trim()) return empty;

    const sameNum = (a: number | null | undefined, b: number | null | undefined): boolean => {
      const aNull = a === null || a === undefined || Number.isNaN(a);
      const bNull = b === null || b === undefined || Number.isNaN(b);
      if (aNull && bNull) return true;
      if (aNull || bNull) return false;
      return Math.abs((a as number) - (b as number)) <= Math.max(1e-6, Math.abs(b as number) * 1e-6);
    };
    const indexTypes = ['PMI', 'AUD_SERVICES', 'CONFIDENCE', 'INDEX_SMALL', 'SURVEY_5', 'ANZ_BIZ'];

    const rows = parseRawInvestingPaste(valRawPasteText);
    const dataRows = rows.slice(1);
    const matched: PreviewMatch[] = [];
    let newCount = 0;
    let revisedCount = 0;
    let unchangedCount = 0;
    let noActualCount = 0;
    let olderCount = 0;

    for (const r of dataRows) {
      const [dateStr, , rawCur, rawEvent, , actStr, fcstStr, prevStr] = r;
      if (!rawEvent || !rawCur) continue;
      const safeStr = String(rawCur).trim().toUpperCase();
      let targetCurr = INVESTING_COM_MAP[safeStr] || safeStr;
      if (
        ['CN', 'CNY', 'CNH', 'CHN', 'CHINA'].includes(safeStr) &&
        rawEvent.toLowerCase().includes('manufacturing') &&
        rawEvent.toLowerCase().includes('pmi') &&
        !rawEvent.toLowerCase().includes('non-manufacturing')
      ) {
        targetCurr = 'AUD';
      }
      if (!G10_CURRENCIES.includes(targetCurr)) continue;
      const indList = DEFAULT_CURRENCY_INDICATORS[targetCurr] || [];
      const idx = findIndicatorIndex(targetCurr, rawEvent, indList, safeStr);
      if (idx !== -1) {
        const slot = indList[idx];
        const existing = (currencyIndicators[targetCurr] || [])[idx];

        let actVal: number | null = null;
        let hasActual = false;
        if (actStr && actStr !== '-' && actStr !== 'ND' && actStr !== 'N/A') {
          actVal = parseSpreadsheetValue(actStr, slot.type, rawEvent);
          if (actVal === 0 && indexTypes.includes(slot.type)) {
            actVal = null;
          } else if (actVal !== null && !Number.isNaN(actVal)) {
            hasActual = true;
          }
        }
        const fcVal = fcstStr && fcstStr !== '-' && fcstStr !== 'ND' && fcstStr !== 'N/A'
          ? parseSpreadsheetValue(fcstStr, slot.type, rawEvent)
          : null;
        const pvVal = prevStr && prevStr !== '-' && prevStr !== 'ND' && prevStr !== 'N/A'
          ? parseSpreadsheetValue(prevStr, slot.type, rawEvent)
          : null;
        const normDate = formatSpreadsheetDate(dateStr);

        let status: PasteRowStatus = 'new';
        if (!hasActual) {
          status = 'no_actual';
          noActualCount++;
        } else if (
          valuationUpdateMode !== 'baseline' &&
          existing &&
          existing.actual !== null &&
          existing.date &&
          normDate &&
          normDate < existing.date
        ) {
          status = 'older';
          olderCount++;
        } else if (
          valuationUpdateMode !== 'baseline' &&
          existing &&
          existing.actual !== null &&
          normDate &&
          existing.date === normDate
        ) {
          const nextForecast = isPlaceholderZeroForecast({ ...existing, forecast: fcVal }) ? null : fcVal;
          const nextPrev = pvVal !== null ? pvVal : existing.previous;
          if (
            sameNum(existing.actual, actVal) &&
            sameNum(existing.forecast, nextForecast) &&
            sameNum(existing.previous, nextPrev)
          ) {
            status = 'unchanged';
            unchangedCount++;
          } else {
            status = 'revised';
            revisedCount++;
          }
        } else {
          status = 'new';
          newCount++;
        }

        matched.push({
          ccy: targetCurr,
          slotName: slot.name,
          rawEvent,
          date: dateStr || '—',
          actual: actStr || '—',
          forecast: fcstStr || '—',
          previous: prevStr || '—',
          status,
        });
      }
    }
    return { totalRows: dataRows.length, matched, newCount, revisedCount, unchangedCount, noActualCount, olderCount };
  }, [valRawPasteText, currencyIndicators, valuationUpdateMode]);

  const handleProcessValuationPaste = (alsoDownloadCsv = false) => {
    const rows = parseRawInvestingPaste(valRawPasteText);
    if (rows.length <= 1) {
      setUploadModal({
        isOpen: true,
        type: 'error',
        title: language === 'es' ? 'Sin Filas Válidas' : 'No Valid Rows Found',
        message:
          language === 'es'
            ? 'No se detectaron eventos de Investing.com en el texto pegado.'
            : 'No Investing.com calendar events were detected in the pasted text.',
      });
      return;
    }
    if (alsoDownloadCsv) {
      downloadRowsAsCsv(rows, `investing_valuation_${new Date().toISOString().slice(0, 10)}.csv`);
    }
    const csvFile = rowsToCsvFile(rows, 'pasted_investing.csv');
    setValRawPasteText('');
    setIsValPasteModalOpen(false);
    processCurrencySpreadsheet(csvFile);
  };

  // --- Central Bank Calculations & Trajectory ---
  const calculateBankTrajectory = (rate: number, implied: number, step: number = 0.25): number[] => {
    const delta = implied - rate;
    const p0 = rate;
    const p1 = implied;
    const p2 = Number((p1 + delta * 0.75).toFixed(2));
    const p3 = Number((p2 + delta * 0.50).toFixed(2));
    const p4 = Number((p3 + delta * 0.20).toFixed(2));
    return [Number(p0.toFixed(2)), Number(p1.toFixed(2)), p2, p3, p4];
  };

  const getBankCountdown = (nextMeetingStr: string) => {
    const target = new Date(nextMeetingStr);
    const now = new Date();
    if (isNaN(target.getTime())) return { text: "--", badgeClass: "bg-zinc-800 text-zinc-500" };
    const diffMs = target.getTime() - now.getTime();
    const diffHours = Math.round(diffMs / (1000 * 60 * 60));
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffHours < 0) {
      return { text: "Passed", badgeClass: "bg-zinc-900 text-zinc-500 border border-zinc-800" };
    } else if (diffHours <= 24) {
      return { text: `<${diffHours}h left`, badgeClass: "bg-rose-950/80 text-rose-300 border border-rose-800 font-bold" };
    } else if (diffDays <= 7) {
      return { text: `${diffDays}d left`, badgeClass: "bg-amber-950/50 text-amber-300 border border-amber-700 font-bold" };
    } else {
      return { text: `${diffDays}d left`, badgeClass: "bg-cyan-950/40 text-cyan-300 border border-cyan-800 font-bold" };
    }
  };

  const getBankDetailedCountdown = (nextMeetingStr: string): string => {
    const target = new Date(nextMeetingStr);
    const now = new Date();
    if (isNaN(target.getTime())) return "--";
    const diffMs = target.getTime() - now.getTime();
    if (diffMs <= 0) return "Decision Concluded";
    const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    return `${days}d ${hours}h remaining`;
  };

  const classifyPolicyTone = (deltaBps: number, outcome: string) => {
    if (deltaBps >= 20) {
      return { label: "Strongly Hawkish", class: "text-emerald-300 bg-emerald-950/80 border-emerald-500/50", weight: 4 };
    } else if (deltaBps >= 10 && outcome === "HIKE") {
      return { label: "Hawkish / Hike Bias", class: "text-emerald-400 bg-emerald-950/50 border-emerald-500/30", weight: 3 };
    } else if (outcome === "HOLD" && deltaBps > 5) {
      return { label: "Hawkish Hold", class: "text-teal-300 bg-teal-950/50 border-teal-500/30", weight: 2 };
    } else if (Math.abs(deltaBps) <= 5) {
      return { label: "Neutral / Data-Dependent", class: "text-zinc-300 bg-zinc-800/60 border-zinc-700", weight: 1 };
    } else if (outcome === "HOLD" && deltaBps < -5) {
      return { label: "Dovish Hold", class: "text-amber-300 bg-amber-950/50 border-amber-500/30", weight: -1 };
    } else if (deltaBps <= -6 && deltaBps > -18) {
      return { label: "Dovish Pivot", class: "text-rose-300 bg-rose-950/50 border-rose-500/30", weight: -2 };
    } else {
      return { label: "Strongly Dovish", class: "text-rose-400 bg-rose-950/80 border-rose-500/50", weight: -3 };
    }
  };

  // --- Central Bank Export / Import ---
  const handleExportBankBackup = () => {
    try {
      const cleanData = JSON.parse(JSON.stringify(ratesData));
      const jsonStr = JSON.stringify(cleanData, null, 2);
      const fileName = `central_bank_rates_backup_${new Date().toISOString().slice(0, 10)}.json`;
      const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8;" });

      if ((window.navigator as any)?.msSaveOrOpenBlob) {
        (window.navigator as any).msSaveOrOpenBlob(blob, fileName);
        return;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.position = 'fixed';
      a.style.top = '-9999px';
      a.style.left = '-9999px';
      a.style.opacity = '0';
      a.href = url;
      a.download = fileName;
      a.setAttribute('download', fileName);
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (document.body.contains(a)) document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1500);
    } catch (err) {
      console.error("Central bank export error:", err);
      alert(language === 'es' ? "Error al exportar los datos del banco central." : "Failed to export Central Bank rates backup.");
    }
  };

  const handleImportBankBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const imported = JSON.parse(evt.target?.result as string);
        if (imported && typeof imported === 'object') {
          const cleanImported = JSON.parse(JSON.stringify(imported));
          setRatesData(cleanImported);
          try {
            localStorage.setItem('central_bank_terminal_v2', JSON.stringify(cleanImported));
          } catch {}
          alert(language === 'es' ? "¡Copia de seguridad de tasas del Banco Central restaurada con éxito!" : "Central Bank rates backup restored successfully!");
        } else {
          alert(language === 'es' ? "Archivo JSON de copia de seguridad inválido." : "Invalid backup JSON file.");
        }
      } catch {
        alert(language === 'es' ? "Archivo JSON de copia de seguridad inválido." : "Invalid backup JSON file.");
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file, "UTF-8");
  };

  const handleResetBankDefaults = () => {
    const confirmMsg = language === 'es'
      ? "¿Restablecer las tasas del Banco Central a los valores predeterminados?"
      : "Reset Central Bank rates to baseline defaults?";
    if (confirm(confirmMsg)) {
      const cleanDefaults = JSON.parse(JSON.stringify(DEFAULT_RATES_DATA));
      setRatesData(cleanDefaults);
      try {
        localStorage.removeItem('central_bank_terminal_v2');
      } catch {}
      alert(language === 'es' ? "Tasas del Banco Central restablecidas a los valores predeterminados." : "Central Bank rates reset to defaults.");
    }
  };

  // --- Central Bank Investing.com Upload Parser ---
  const cleanNum = (val: any): number | null => {
    if (val === null || val === undefined || val === '') return null;
    let s = String(val).trim();
    if (s === '-' || s === 'N/A' || s === '') return null;
    if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.');
    else if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '');
    s = s.replace(/[%+]/g, '').trim();
    const parsed = parseFloat(s);
    return isNaN(parsed) ? null : parsed;
  };
  const matchCentralBankEvent = (eventName: string, ccyOrCountry: string): string | null => {
    const ev = (eventName || '').toLowerCase();
    const normalizedCcy = normalizeCurrencyCode(ccyOrCountry);
    const ccy = normalizedCcy || (ccyOrCountry || '').toUpperCase();

    if (ev.includes('fomc') || ev.includes('fed interest rate') || ev.includes('fed funds') || ev.includes('federal reserve')) return 'FED';
    if (ev.includes('ecb interest rate') || ev.includes('ecb main refinancing') || ev.includes('deposit facility rate')) return 'ECB';
    if (ev.includes('boe interest rate') || ev.includes('bank of england') || ev.includes('boe bank rate')) return 'BOE';
    if (ev.includes('rba interest rate') || ev.includes('rba rate decision') || ev.includes('rba cash rate')) return 'RBA';
    if (ev.includes('boc interest rate') || ev.includes('boc rate decision') || ev.includes('bank of canada')) return 'BOC';
    if (ev.includes('rbnz interest rate') || ev.includes('rbnz rate decision') || ev.includes('reserve bank of nz')) return 'RBNZ';
    if (ev.includes('boj interest rate') || ev.includes('boj policy rate') || ev.includes('bank of japan')) return 'BOJ';
    if (ev.includes('snb interest rate') || ev.includes('snb policy rate') || ev.includes('swiss national bank')) return 'SNB';

    if (ev.includes('interest rate') || ev.includes('rate decision') || ev.includes('policy rate')) {
      if (ccy === 'USD' || ccy === 'US' || ev.includes('united states')) return 'FED';
      if (ccy === 'EUR' || ccy === 'EU' || ccy === 'DE' || ev.includes('eurozone') || ev.includes('euro zone')) return 'ECB';
      if (ccy === 'GBP' || ccy === 'UK' || ccy === 'GB' || ev.includes('united kingdom')) return 'BOE';
      if (ccy === 'AUD' || ccy === 'AU' || ev.includes('australia')) return 'RBA';
      if (ccy === 'CAD' || ccy === 'CA' || ev.includes('canada')) return 'BOC';
      if (ccy === 'NZD' || ccy === 'NZ' || ev.includes('new zealand')) return 'RBNZ';
      if (ccy === 'JPY' || ccy === 'JP' || ev.includes('japan')) return 'BOJ';
      if (ccy === 'CHF' || ccy === 'CH' || ev.includes('switzerland')) return 'SNB';
    }
    return null;
  };

  const processBankSpreadsheet = (file: File) => {
    if (!file) return;
    const fileName = file.name.toLowerCase();

    if (fileName.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const imported = JSON.parse(evt.target?.result as string);
          if (imported && typeof imported === 'object') {
            setRatesData(imported);
            alert("Central Bank rates backup restored successfully!");
          }
        } catch {
          alert("Invalid backup JSON file.");
        }
      };
      reader.readAsText(file);
      return;
    }

    const processBankRows = (rows: any[]) => {
      if (!rows || rows.length === 0) {
        alert("No data rows found in uploaded file.");
        return;
      }

      const first = rows[0];
      const keys = Object.keys(first);
      const findKey = (candidates: string[]) => keys.find(k => candidates.includes(k.trim().toLowerCase()));

      const eventKey = findKey(['event', 'indicator', 'event name', 'title']);
      const actualKey = findKey(['actual', 'act']);
      const forecastKey = findKey(['forecast', 'consensus', 'fcst', 'expected']);
      const prevKey = findKey(['previous', 'prev', 'prior']);
      const dateKey = findKey(['date', 'day', 'release date']);
      const timeKey = findKey(['time']);
      const currKey = findKey(['cur.', 'cur', 'currency', 'country', 'zone']);

      if (!eventKey) {
        alert("Could not identify an 'Event' column in the uploaded file.");
        return;
      }

      let updatedCount = 0;
      const updatedNames = new Set<string>();

      setRatesData((prev) => {
        const next = { ...prev };
        let currentDate: string | null = null;

        rows.forEach((row) => {
          if (dateKey && row[dateKey]) {
            currentDate = String(row[dateKey]).trim();
          }

          const rawEvent = String(row[eventKey] || '').trim();
          if (!rawEvent) return;

          const rawCurr = currKey && row[currKey] ? String(row[currKey]).trim() : '';
          const bankCode = matchCentralBankEvent(rawEvent, rawCurr);

          if (bankCode && next[bankCode]) {
            const bank = { ...next[bankCode] };
            let hasUpdated = false;

            if (prevKey && row[prevKey] !== undefined && row[prevKey] !== '' && row[prevKey] !== '-') {
              const parsedRate = cleanNum(row[prevKey]);
              if (parsedRate !== null) {
                bank.rate = parsedRate;
                hasUpdated = true;
              }
            }

            if (forecastKey && row[forecastKey] !== undefined && row[forecastKey] !== '' && row[forecastKey] !== '-') {
              const parsedForecast = cleanNum(row[forecastKey]);
              if (parsedForecast !== null) {
                bank.implied = parsedForecast;
                hasUpdated = true;
              }
            } else if (actualKey && row[actualKey] !== undefined && row[actualKey] !== '' && row[actualKey] !== '-') {
              const parsedAct = cleanNum(row[actualKey]);
              if (parsedAct !== null) {
                bank.implied = parsedAct;
                hasUpdated = true;
              }
            }

            const meetingDate = (dateKey && row[dateKey]) ? String(row[dateKey]).trim() : currentDate;
            if (meetingDate) {
              const d = new Date(meetingDate);
              if (!isNaN(d.getTime())) {
                const y = d.getFullYear();
                const m = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                let timeStr = "12:00:00";
                if (timeKey && row[timeKey] && /^\d{1,2}:\d{2}/.test(String(row[timeKey]).trim())) {
                  const parts = String(row[timeKey]).trim().split(':');
                  timeStr = `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}:00`;
                }
                bank.nextMeeting = `${y}-${m}-${day}T${timeStr}`;
                hasUpdated = true;
              }
            }

            if (hasUpdated) {
              bank.trajectory = calculateBankTrajectory(bank.rate, bank.implied, bank.step);
              next[bankCode] = bank;
              updatedCount++;
              updatedNames.add(bank.name);
            }
          }
        });

        return next;
      });

      if (updatedCount > 0) {
        alert(`Successfully updated ${updatedNames.size} central bank(s) from Investing.com export!\n(${Array.from(updatedNames).join(', ')})`);
      } else {
        alert("Processed export, but no matching G10 Central Bank interest rate decisions were found.");
      }
    };

    if (fileName.endsWith('.csv') || fileName.endsWith('.tsv') || fileName.endsWith('.txt')) {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (res) => processBankRows(res.data),
        error: (err) => alert("CSV parse error: " + err.message)
      });
    } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const XLSX = await import('xlsx');
          const data = new Uint8Array(evt.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
          processBankRows(rows);
        } catch (err: any) {
          alert("Error reading Excel spreadsheet: " + err.message);
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      alert("Unsupported format. Please upload .csv, .xlsx, or .xls file.");
    }
  };

  const handleBankInvestingUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processBankSpreadsheet(file);
    e.target.value = '';
  };

  // Keep latest spreadsheet drop handler in ref to avoid stale closures in window listener
  const currencyDropHandlerRef = useRef(processCurrencySpreadsheet);
  currencyDropHandlerRef.current = processCurrencySpreadsheet;

  // Drag and drop file loading for active tool views
  useEffect(() => {
    const handleDragOver = (e: DragEvent) => {
      if (activeTab === 'currency-strength') {
        e.preventDefault();
      }
    };
    const handleDrop = (e: DragEvent) => {
      if (activeTab === 'currency-strength') {
        e.preventDefault();
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        currencyDropHandlerRef.current(file);
      }
    };
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [activeTab]);

  const handleApplyBankOverride = (bankCode: string) => {
    const r = parseFloat(drillRate);
    const imp = parseFloat(drillImplied);
    if (isNaN(r) || isNaN(imp)) {
      alert("Please enter valid numeric rates.");
      return;
    }
    setRatesData(prev => {
      const current = prev[bankCode];
      if (!current) return prev;
      const updated: CentralBankTerminalItem = {
        ...current,
        rate: r,
        implied: imp,
        nextMeeting: drillMeeting ? (drillMeeting.length === 16 ? drillMeeting + ':00' : drillMeeting) : current.nextMeeting,
        trajectory: calculateBankTrajectory(r, imp, current.step)
      };
      return { ...prev, [bankCode]: updated };
    });
    alert(`Applied rate override and recalculated trajectory for ${bankCode}.`);
  };

  // Sync drilldown inputs when selected bank changes
  useEffect(() => {
    if (selectedBankKey !== 'Overview' && ratesData[selectedBankKey]) {
      const b = ratesData[selectedBankKey];
      setDrillRate(b.rate.toString());
      setDrillImplied(b.implied.toString());
      setDrillMeeting(b.nextMeeting.slice(0, 16));
    }
  }, [selectedBankKey, ratesData]);

  return (
    <div className="w-full bg-[var(--bg)] text-[var(--ink)] font-sans antialiased min-h-screen transition-colors">
      
      {/* PAGE HEADER */}
      <section className="w-full border-b border-[var(--line)] py-8 sm:py-10 print:hidden">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              // {t.tools.badge}
            </span>
            <h1 className="font-sans font-semibold text-2xl sm:text-3xl lg:text-4xl tracking-[-0.025em] leading-[1.1]">
              {t.tools.title}
            </h1>
            <p className="text-[var(--ink-muted)] text-sm leading-relaxed">
              {t.tools.subtitle}
            </p>
          </div>
        </div>
      </section>

      {/* ARCHITECTURAL STICKY TABS BAR (MATCHES HEADER) */}
      <div className="w-full bg-[var(--bg)] border-b border-[var(--line)] sticky top-12 z-30 print:hidden transition-colors">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative flex items-center">
            {canScrollTabsLeft && (
              <button
                type="button"
                onClick={() => scrollTabsBy(-240)}
                aria-label={language === 'es' ? 'Desplazar herramientas a la izquierda' : 'Scroll tools left'}
                title={language === 'es' ? 'Desplazar a la izquierda' : 'Scroll left'}
                className="shrink-0 h-11 w-9 flex items-center justify-center bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--ink)] border-l border-[var(--line)] transition-colors cursor-pointer z-10"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <div
              ref={tabsScrollRef}
              onScroll={updateTabsScrollState}
              className="min-w-0 w-fit max-w-full h-11 flex items-stretch overflow-x-auto no-scrollbar touch-scroll divide-x divide-[var(--line)] border-x border-[var(--line)] scroll-smooth"
            >
            {[
              { id: 'all', label: t.tools.subTabs.all },
              { id: 'calendar-filter', label: t.tools.subTabs.calendarFilter },
              { id: 'weekly-scheme', label: t.tools.subTabs.weeklyScheme },
              { id: 'currency-strength', label: t.tools.subTabs.currencyStrength },
              { id: 'consensus', label: t.tools.subTabs.consensus },
              { id: 'central-banks', label: t.tools.subTabs.centralBanks },
              { id: 'intermarket', label: t.tools.subTabs.intermarket },
              { id: 'pair-checklist', label: t.tools.subTabs.pairChecklist },
              { id: 'quant-desk', label: t.tools.subTabs.quantDesk },
              { id: 'calculator', label: t.tools.subTabs.calculator },
            ].map((tab) => (
              (tab as any).isExternal ? (
                <a
                  key={tab.id}
                  href={(tab as any).href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 h-full flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] border-b-2 border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {tab.label}
                  <span aria-hidden className="text-xs">↗</span>
                </a>
              ) : (
                <button
                  key={tab.id}
                  onClick={() => handleTabSwitch(tab.id as ToolSubTab)}
                  className={`px-5 h-full flex items-center text-[11px] font-semibold uppercase tracking-[0.08em] border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? 'border-[var(--ink)] text-[var(--ink)] bg-[var(--surface)]'
                      : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]/50'
                  }`}
                >
                  {tab.label}
                </button>
              )
            ))}
            </div>
            {canScrollTabsRight && (
              <button
                type="button"
                onClick={() => scrollTabsBy(240)}
                aria-label={language === 'es' ? 'Desplazar herramientas a la derecha' : 'Scroll tools right'}
                title={language === 'es' ? 'Desplazar a la derecha' : 'Scroll right'}
                className="shrink-0 h-11 w-9 flex items-center justify-center bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--ink)] border-r border-[var(--line)] transition-colors cursor-pointer z-10"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SUB-VIEW: SUITE HUB OVERVIEW */}
      {activeTab === 'all' && (
        <section className="w-full py-10 sm:py-12">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
            <ToolGrid language={language} onOpen={handleTabSwitch} />
          </div>
        </section>
      )}

      {/* SUB-VIEW: PAIR CHECKLIST / SCREENER */}
      {activeTab === 'pair-checklist' && (
        <div className="w-full space-y-0">
          <SectionDivider
            label={
              language === 'es'
                ? '// CHECKLIST Y ESCÁNER DE PARES (28 G8)'
                : '// PAIR CHECKLIST & SCREENER (28 G8)'
            }
          />
          <PairChecklist
            onReturnToHub={() => handleTabSwitch('all')}
            onOpenQuantDesk={() => handleTabSwitch('quant-desk')}
            language={language}
          />
        </div>
      )}

      {/* SUB-VIEW: QUANT DESK / CURRENCY SENTIMENT DEFINER */}
      {activeTab === 'quant-desk' && (
        <div className="w-full space-y-0">
          <SectionDivider label={language === 'es' ? '// SENTIMIENTO DE DIVISAS (5 PILARES)' : '// CURRENCY SENTIMENT (5 PILLARS)'} />
          <QuantDesk
            onReturnToHub={() => handleTabSwitch('all')}
            language={language}
          />
        </div>
      )}

      {/* SUB-VIEW: CALENDAR FILTER TOOL */}
      {activeTab === 'calendar-filter' && (
        <div className="w-full space-y-0">
          <SectionDivider label={language === 'es' ? '// CALENDARIO MACRO Y RIESGO' : '// MACRO CALENDAR & RISK'} />
          <KairosMacroHub
            onReturnToHub={() => handleTabSwitch('all')}
            onOpenWeeklyScheme={() => handleTabSwitch('weekly-scheme')}
            language={language}
          />
        </div>
      )}

      {/* SUB-VIEW: WEEKLY KEY-EVENTS SCHEME */}
      {activeTab === 'weekly-scheme' && (
        <div className="w-full space-y-0">
          <SectionDivider label={language === 'es' ? '// ESQUEMA SEMANAL DE EVENTOS' : '// WEEKLY KEY EVENTS'} />
          <WeeklyEventScheme
            onReturnToHub={() => handleTabSwitch('all')}
            onOpenCalendar={() => handleTabSwitch('calendar-filter')}
            language={language}
          />
        </div>
      )}

      {/* SUB-VIEW: CURRENCY STRENGTH & VALUATION ENGINE */}
      {activeTab === 'currency-strength' && (
        <div className="w-full space-y-0">
          
          {/* UNIFIED TOOL HEADER */}
          <ToolHeader
            onReturnToHub={() => handleTabSwitch('all')}
            language={language}
            eyebrow={language === 'es' ? 'VALUACIÓN' : 'VALUATION'}
            tags={[
              'G10 SCOREBOARD',
              '28 FX CROSSES',
              ...(valuationLastUpdatedAt
                ? [`${language === 'es' ? 'ACT:' : 'UPDATED:'} ${formatLocalDateTime(valuationLastUpdatedAt)}`]
                : latestValuationRelease
                ? [`${language === 'es' ? 'ÚLT. DATO:' : 'LATEST DATA:'} ${latestValuationRelease.date} · ${latestValuationRelease.time}`]
                : []),
            ]}
            title={language === 'es' ? 'Fuerza de Divisas' : 'Currency Strength'}
            subtitle={
              language === 'es'
                ? 'Puntuación fundamental de las 8 divisas G10 y sus 28 pares, con actualización semanal o carga de base histórica.'
                : 'Fundamental scores across all 8 G10 currencies and 28 FX pairs, with weekly updates or full baseline loads.'
            }
            actions={
              <>
                {/* Ingestion Mode Switcher: Incremental vs Full Baseline */}
                <div className="flex items-center border border-[var(--line)] bg-[var(--surface)] rounded-[2px] divide-x divide-[var(--line)] h-9 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setValuationUpdateMode('incremental')}
                    className={`flex-1 sm:flex-initial px-3 h-full text-[11px] uppercase tracking-[0.08em] font-semibold transition cursor-pointer ${
                      valuationUpdateMode === 'incremental'
                        ? 'bg-[var(--ink)] text-[var(--bg)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                    title="Weekly mode: updates only this week's releases and leaves older indicators untouched"
                  >
                    {language === 'es' ? 'Semanal' : 'Weekly'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setValuationUpdateMode('baseline')}
                    className={`flex-1 sm:flex-initial px-3 h-full text-[11px] uppercase tracking-[0.08em] font-semibold transition cursor-pointer ${
                      valuationUpdateMode === 'baseline'
                        ? 'bg-[var(--ink)] text-[var(--bg)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                    title="Baseline mode: loads 2 months of history to set starting scores for all currencies"
                  >
                    {language === 'es' ? 'Línea Base' : 'Baseline'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--line-strong)] transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <FileSpreadsheet size={13} className="shrink-0" />
                  <span>Excel/CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportData}
                  className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--line-strong)] transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Download size={13} className="shrink-0" />
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--line-strong)] transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Upload size={13} className="shrink-0" />
                  <span>{language === 'es' ? 'Backup' : 'Import'}</span>
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".json,.xlsx,.xls,.csv,.tsv,application/json"
                  onChange={handleImportData}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleLockPriorWeek}
                  className={`flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5 border ${
                    previousValuationLock
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-[#F59E0B] border-amber-500/60'
                      : 'bg-amber-500/15 hover:bg-amber-500/25 text-[#F59E0B] border-amber-500/50'
                  }`}
                  title={
                    previousValuationLock
                      ? (language === 'es'
                          ? `Semana previa fijada (${previousValuationLock.lockedAt}). Clic para guardar las puntuaciones actuales como nueva Semana Previa.`
                          : `Prior week locked (${previousValuationLock.lockedAt}). Click to save current scores as a new Prior Week.`)
                      : (language === 'es'
                          ? 'Guardar las puntuaciones actuales como Semana Previa para comparar los cambios de la próxima semana'
                          : 'Save current scores as Prior Week to see Δ changes on next week’s updates')
                  }
                >
                  <Lock size={13} className="shrink-0" />
                  <span>
                    {previousValuationLock
                      ? (language === 'es' ? 'Nueva Sem. Previa' : 'Lock New Week')
                      : (language === 'es' ? 'Fijar Semana Previa' : 'Lock Prior Week')}
                  </span>
                </button>
                {previousValuationLock && (
                  <button
                    type="button"
                    onClick={handleUnlockPriorWeek}
                    className="flex-1 sm:flex-initial h-9 px-2.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-rose-500/10 text-[var(--ink-muted)] hover:text-[#EF4444] border border-[var(--line)] hover:border-[#EF4444]/40 transition cursor-pointer inline-flex items-center justify-center gap-1"
                    title={language === 'es' ? 'Quitar base de Semana Previa' : 'Unlock and clear Prior Week baseline'}
                  >
                    <Unlock size={12} className="shrink-0" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSyncingValuation}
                  onClick={() => handleAutoSyncValuation('this')}
                  className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                  title={language === 'es' ? 'Sincronizar automáticamente datos semanales en vivo' : 'Automatically fetch & apply this week’s live G10 releases'}
                >
                  <RefreshCw size={13} className={`shrink-0 ${isSyncingValuation ? 'animate-spin' : ''}`} />
                  <span>{isSyncingValuation ? (language === 'es' ? 'Sincronizando...' : 'Syncing...') : (language === 'es' ? 'Auto-Sync Semana' : 'Auto-Sync Week')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsValPasteModalOpen(true)}
                  className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--accent)] border border-[var(--accent)]/40 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                  title={language === 'es' ? 'Pegar texto copiado directo de Investing.com sin usar Gemini' : 'Paste raw text copied from Investing.com without Gemini'}
                >
                  <ClipboardPaste size={13} className="shrink-0" />
                  <span>{language === 'es' ? 'Pegar Texto' : 'Paste Raw'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => currencyInvestingFileRef.current?.click()}
                  className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <FileSpreadsheet size={13} className="shrink-0" />
                  <span>Investing.com</span>
                </button>
                <input
                  type="file"
                  ref={currencyInvestingFileRef}
                  accept=".csv,.xlsx,.xls,.tsv,.json"
                  onChange={handleCurrencyInvestingUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleResetData}
                  className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-rose-500/10 text-[#EF4444] border border-[var(--line)] hover:border-[#EF4444]/40 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                  title={language === 'es' ? "Reiniciar todos los indicadores a 0" : "Reset all indicator values to 0"}
                >
                  <RotateCcw size={13} className="shrink-0" />
                  <span>{language === 'es' ? 'Reiniciar' : 'Reset'}</span>
                </button>
              </>
            }
          />

          <ToolGuide
            language={language}
            title={language === 'es' ? 'Fuerza y Valoración' : 'Currency Strength & Valuation'}
            whatItDoes={
              language === 'es'
                ? 'Puntúa las 8 divisas G10 de -20 a +20 comparando Actual vs Pronóstico en inflación, empleo, PIB y PMIs.'
                : 'Scores all 8 G10 currencies from -20 to +20 using Actual vs Forecast surprises across inflation, jobs, GDP, and PMIs, and ranks all 28 pairs.'
            }
            steps={
              language === 'es'
                ? [
                    'Usa "Auto-Sync Semana" o "Pegar Texto" para cargar los datos de Investing.com.',
                    'Haz clic en "Fijar Semana Previa" al iniciar la semana para ver las barras Δ en vivo.',
                    'Empareja la divisa más fuerte arriba contra la más débil abajo en la tabla de 28 cruces.',
                  ]
                : [
                    'Click "Auto-Sync Week" or "Paste Raw" to update G10 indicators from Investing.com.',
                    'Click "Lock Prior Week" before a new week starts so you can track live Δ shifts.',
                    'Pair the strongest currency at the top against the weakest at the bottom in the 28-cross table.',
                  ]
            }
            keyRule={
              language === 'es'
                ? 'Modo Semanal añade publicaciones recientes; Línea Base carga 2 meses de historia al empezar desde cero.'
                : 'Use Weekly mode for routine updates; use Baseline mode only when loading a fresh 2-month history.'
            }
          />

          {/* Section 1: Valuation Scorecards & Ranking */}
          <section className="w-full py-8 sm:py-10 border-b border-[var(--line)] bg-[var(--bg)] transition-colors">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6 font-mono">

              {/* Data Freshness & Last Update Timestamp Bar */}
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[11px] font-mono tabular-nums">
                <div className="inline-flex items-center gap-2">
                  <Clock size={13} className="text-[var(--accent)] shrink-0" />
                  <span className="text-[var(--ink-muted)] uppercase tracking-wider text-[10px]">
                    {language === 'es' ? 'Última Actualización:' : 'Last Data Update:'}
                  </span>
                  <span className="font-semibold text-[var(--ink)]">
                    {valuationLastUpdatedAt
                      ? formatLocalDateTime(valuationLastUpdatedAt)
                      : latestValuationRelease
                      ? `${latestValuationRelease.date} · ${latestValuationRelease.time}`
                      : language === 'es'
                      ? 'Sin datos cargados'
                      : 'No data loaded'}
                  </span>
                </div>
                <div className="inline-flex items-center gap-2 flex-wrap">
                  <span className="text-[var(--ink-muted)] uppercase tracking-wider text-[10px]">
                    {language === 'es' ? 'Último Dato Publicado:' : 'Most Recent Release in Data:'}
                  </span>
                  {latestValuationRelease ? (
                    <>
                      <span className="font-semibold text-[var(--ink)]">
                        {latestValuationRelease.date} · {latestValuationRelease.time}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[10px] text-[var(--ink-muted)]">
                        {latestValuationRelease.currency} — {latestValuationRelease.indicator}
                      </span>
                    </>
                  ) : (
                    <span className="text-[var(--ink-muted)]">—</span>
                  )}
                </div>
              </div>

              {/* Unified Valuation Spreadsheet Drop Zone */}
              <SpreadsheetDropZone
                title={language === 'es' ? 'Cargar Tabla de Indicadores Investing.com' : 'Load Investing.com Indicators Table'}
                badge={valuationUpdateMode === 'incremental' ? (language === 'es' ? 'Semanal' : 'Weekly') : (language === 'es' ? 'Línea Base' : 'Baseline')}
                description={
                  valuationUpdateMode === 'incremental'
                    ? (language === 'es'
                        ? 'Modo Semanal: solo actualiza los datos de esta semana y deja intacto el historial.'
                        : 'Weekly Mode: updates only this week’s releases and keeps older data untouched.')
                    : (language === 'es'
                        ? 'Modo Línea Base: carga 2 meses de Investing.com para establecer las puntuaciones iniciales.'
                        : 'Baseline Mode: loads a 2-month Investing.com export to set starting scores.')
                }
                onFileSelected={processCurrencySpreadsheet}
                externalInputRef={currencyInvestingFileRef}
              />

              {/* 8 Currency Scorecards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
                {Object.keys(currencyTotals).map((curr) => {
                  const score = currencyTotals[curr];
                  const prevScore = previousValuationLock?.totals?.[curr] !== undefined ? previousValuationLock.totals[curr] : null;
                  const delta = prevScore !== null ? parseFloat((score - prevScore).toFixed(1)) : null;
                  const isSelected = currencyActiveTab === curr;
                  return (
                    <div
                      key={curr}
                      onClick={() => setCurrencyActiveTab(curr)}
                      className={`p-3.5 border rounded-[2px] text-center transition-colors cursor-pointer group flex flex-col justify-between min-h-[100px] ${
                        isSelected
                          ? 'bg-[var(--surface-2)] border-[var(--accent)] text-[var(--ink)]'
                          : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">{curr}</div>
                        <div className={`text-xl sm:text-2xl font-bold mt-1 tabular-nums ${
                          score > 0 ? 'text-[#10B981]' : score < 0 ? 'text-[#EF4444]' : 'text-[var(--ink-muted)]'
                        }`}>
                          {score > 0 ? `+${score}` : score}
                        </div>
                        {prevScore !== null && delta !== null && (
                          <div className="mt-1 flex items-center justify-center gap-1.5 text-[9px] font-mono tabular-nums">
                            <span className="text-[#F59E0B]">
                              {language === 'es' ? 'Prev:' : 'Prev:'} {prevScore > 0 ? `+${prevScore}` : prevScore}
                            </span>
                            <span className={`font-bold ${delta > 0 ? 'text-[#10B981]' : delta < 0 ? 'text-[#EF4444]' : 'text-[var(--ink-muted)]'}`}>
                              Δ{delta > 0 ? `+${delta}` : delta}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Mini Bipolar Currency Strength Chart Meter */}
                      <div className="mt-2.5 w-full h-1.5 bg-[var(--bg)] flex border border-[var(--line)] relative">
                        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[var(--line-strong)] z-10 -ml-px" />
                        <div className="w-1/2 flex justify-end">
                          {score < 0 && (
                            <div
                              className="bg-[#EF4444] h-full"
                              style={{ width: `${Math.min(100, (Math.abs(score) / 20.0) * 100)}%` }}
                            />
                          )}
                        </div>
                        <div className="w-1/2 flex justify-start">
                          {score > 0 && (
                            <div
                              className="bg-[#10B981] h-full"
                              style={{ width: `${Math.min(100, (score / 20.0) * 100)}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* CURRENCY VALUATION RANKING MATRIX BAR CHART */}
              <div className="pt-1">
                <ValuationRankingChart
                  totals={currencyTotals}
                  previousTotals={previousValuationLock?.totals ?? null}
                  lockedAt={previousValuationLock?.lockedAt ?? null}
                  language={language}
                  onLockPriorWeek={handleLockPriorWeek}
                  onUnlockPriorWeek={handleUnlockPriorWeek}
                  selectedCurrency={currencyActiveTab === 'dashboard' ? 'USD' : currencyActiveTab}
                  onSelectCurrency={(curr) => setCurrencyActiveTab(curr)}
                />
              </div>

            </div>
          </section>

          {/* Section 2: 28 Cross-Pair Directional Bias Engine */}
          <section className="w-full py-10 sm:py-12 border-b border-[var(--line)] bg-[var(--surface-2)]/35 transition-colors">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6 font-mono">
              
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-[var(--line)]">
                <div>
                  <span className="text-[var(--accent)] text-[10px] font-semibold uppercase tracking-[0.12em] block">
                    // PAIR SPREADS
                  </span>
                  <h2 className="font-sans text-xl sm:text-2xl font-semibold text-[var(--ink)] tracking-[-0.02em] mt-1">
                    Pair Bias (28 Pairs)
                  </h2>
                </div>

                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <div className="flex items-center gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-[2px] px-3 h-9 text-xs text-[var(--ink-muted)]">
                    <span className="uppercase text-[10px] tracking-wider">Sort:</span>
                    <select
                      value={currencySort}
                      onChange={(e) => setCurrencySort(e.target.value as any)}
                      className="bg-transparent text-[var(--ink)] font-semibold outline-none cursor-pointer"
                    >
                      <option value="divergence" className="bg-[var(--surface)] text-[var(--ink)]">Max Divergence (|Diff|)</option>
                      <option value="bullish" className="bg-[var(--surface)] text-[var(--ink)]">Most Bullish (+Diff)</option>
                      <option value="bearish" className="bg-[var(--surface)] text-[var(--ink)]">Most Bearish (-Diff)</option>
                      <option value="default" className="bg-[var(--surface)] text-[var(--ink)]">Default Pair Order</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-[2px] px-3 h-9 text-xs text-[var(--ink-muted)]">
                    <span className="uppercase text-[10px] tracking-wider">Filter:</span>
                    <select
                      value={currencyFilter}
                      onChange={(e) => setCurrencyFilter(e.target.value as any)}
                      className="bg-transparent text-[var(--ink)] font-semibold outline-none cursor-pointer"
                    >
                      <option value="all" className="bg-[var(--surface)] text-[var(--ink)]">All Pairs (28)</option>
                      <option value="strong" className="bg-[var(--surface)] text-[var(--ink)]">Strong Div (≥ 8)</option>
                      <option value="bullish" className="bg-[var(--surface)] text-[var(--ink)]">Bullish Only</option>
                      <option value="bearish" className="bg-[var(--surface)] text-[var(--ink)]">Bearish Only</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 28 Pairs Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredPairs.map((p) => {
                  const prevBase = previousValuationLock?.totals?.[p.base];
                  const prevQuote = previousValuationLock?.totals?.[p.quote];
                  const prevDiff =
                    prevBase !== undefined && prevQuote !== undefined
                      ? parseFloat((prevBase - prevQuote).toFixed(1))
                      : null;
                  const diffDelta = prevDiff !== null ? parseFloat((p.diff - prevDiff).toFixed(1)) : null;

                  return (
                  <div key={p.pair} className="bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--line-strong)] rounded-[2px] p-4 space-y-2.5 transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--ink)] text-sm tracking-wide">{p.pair}</span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-[2px] border uppercase tracking-wider ${
                          p.diff > 0
                            ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                            : p.diff < 0
                            ? 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/30'
                            : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)]'
                        }`}>
                          {p.biasText}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] uppercase tabular-nums">
                        {diffDelta !== null && (
                          <span
                            className={`text-[10px] font-bold ${
                              diffDelta > 0 ? 'text-[#10B981]' : diffDelta < 0 ? 'text-[#EF4444]' : 'text-[var(--ink-muted)]'
                            }`}
                            title={`Prior Week Spread: ${prevDiff! > 0 ? `+${prevDiff}` : prevDiff} → Current: ${p.diff > 0 ? `+${p.diff}` : p.diff}`}
                          >
                            Δ{diffDelta > 0 ? `+${diffDelta}` : diffDelta}
                          </span>
                        )}
                        <span>
                          Spread: <span className={`font-semibold ${p.diff > 0 ? 'text-[#10B981]' : p.diff < 0 ? 'text-[#EF4444]' : 'text-[var(--ink)]'}`}>{p.diff > 0 ? `+${p.diff}` : p.diff}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-[#EF4444] font-semibold w-8 text-right tabular-nums">{p.shortPct}%</span>
                      <div className="flex-1 h-1.5 bg-[var(--bg)] flex border border-[var(--line)]">
                        <div className="bg-[#EF4444] h-full" style={{ width: `${p.shortPct}%` }} />
                        <div className="bg-[#10B981] h-full" style={{ width: `${p.longPct}%` }} />
                      </div>
                      <span className="text-[#10B981] font-semibold w-8 tabular-nums">{p.longPct}%</span>
                    </div>
                  </div>
                  );
                })}
              </div>

            </div>
          </section>

          {/* Section 3: Detailed Indicator Inputs & Breakdown Table */}
          <section className="w-full py-10 sm:py-12 border-b border-[var(--line)] bg-[var(--bg)] transition-colors">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6 font-mono">
              
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-[var(--line)]">
                <div className="space-y-1">
                  <span className="text-[var(--accent)] text-[10px] font-semibold uppercase tracking-[0.12em] block">
                    // INDICATOR BREAKDOWN
                  </span>
                  <h2 className="font-sans text-xl sm:text-2xl font-semibold text-[var(--ink)] tracking-[-0.02em]">
                    {currencyActiveTab === 'dashboard' ? 'USD' : currencyActiveTab} Indicators
                  </h2>
                </div>

                <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto max-w-full">
                  <div className="flex items-center max-w-full border border-[var(--line)] rounded-[2px] divide-x divide-[var(--line)] overflow-x-auto no-scrollbar touch-scroll text-xs">
                    {['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'].map((c) => {
                      const hasChanges = Object.keys(recentIndicatorChanges).some((k) => k.startsWith(`${c}::`));
                      return (
                        <button
                          key={c}
                          onClick={() => setCurrencyActiveTab(c)}
                          className={`relative shrink-0 px-3.5 h-9 uppercase tracking-[0.08em] text-[11px] transition cursor-pointer flex items-center justify-center gap-1.5 font-semibold ${
                            (currencyActiveTab === c || (currencyActiveTab === 'dashboard' && c === 'USD'))
                              ? 'bg-[var(--ink)] text-[var(--bg)]'
                              : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)]'
                          }`}
                        >
                          <span>{c}</span>
                          {hasChanges && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0"
                              title={language === 'es' ? 'Eventos actualizados recientemente' : 'Recently updated events'}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {Object.keys(recentIndicatorChanges).length > 0 && (
                    <button
                      type="button"
                      onClick={clearRecentIndicatorChanges}
                      className="h-9 px-2.5 text-[10px] font-mono uppercase tracking-wider border border-amber-500/40 bg-amber-500/10 text-[#F59E0B] hover:bg-amber-500/20 rounded-[2px] transition cursor-pointer"
                      title={language === 'es' ? 'Quitar avisos de eventos actualizados' : 'Dismiss updated event badges'}
                    >
                      {language === 'es' ? 'Limpiar avisos' : 'Clear badges'}
                    </button>
                  )}
                </div>
              </div>

              {/* Fundamental Factor Breakdown Chart for Selected Currency */}
              <CurrencyIndicatorChart
                currency={currencyActiveTab === 'dashboard' ? 'USD' : currencyActiveTab}
                indicators={(currencyIndicators[currencyActiveTab === 'dashboard' ? 'USD' : currencyActiveTab] || []).map(ind => {
                  const evalResult = evaluateIndicator(ind);
                  return {
                    ...ind,
                    score: evalResult.score,
                    netChange: evalResult.netChange
                  };
                })}
                totalScore={currencyTotals[currencyActiveTab === 'dashboard' ? 'USD' : currencyActiveTab] || 0}
              />

              {/* Indicator Table with responsive touch scrolling */}
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] overflow-x-auto touch-scroll">
                <table className="w-full text-left font-mono text-xs min-w-[700px]">
                  <thead>
                    <tr className="text-[var(--ink-muted)] text-[10px] border-b border-[var(--line)] uppercase tracking-[0.08em] bg-[var(--surface-2)]">
                      <th className="p-3.5 pl-5 font-semibold">Indicator Name</th>
                      <th className="p-3.5 w-36 font-semibold">Release Date</th>
                      <th className="p-3.5 w-28 font-semibold">Previous</th>
                      <th className="p-3.5 w-28 font-semibold">Forecast</th>
                      <th className="p-3.5 w-28 font-semibold">Actual</th>
                      <th className="p-3.5 text-right font-semibold">Net Change</th>
                      <th className="p-3.5 text-center font-semibold">Score</th>
                      <th className="p-3.5 text-right pr-5 font-semibold">Weight</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {(currencyIndicators[currencyActiveTab === 'dashboard' ? 'USD' : currencyActiveTab] || []).map((ind, idx) => {
                      const evaluated = evaluateIndicator(ind);
                      const curr = currencyActiveTab === 'dashboard' ? 'USD' : currencyActiveTab;
                      const recentChange = recentIndicatorChanges[`${curr}::${ind.name}`];

                      return (
                        <tr
                          key={ind.name}
                          className={`hover:bg-[var(--surface-2)]/60 transition-colors ${
                            recentChange ? 'bg-amber-500/[0.06] border-l-2 border-l-[#F59E0B]' : ''
                          }`}
                        >
                          <td className="p-3 pl-5 font-semibold text-[var(--ink)]">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span>{ind.name}</span>
                              {recentChange && (
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider rounded-[2px] border ${
                                    recentChange.delta > 0
                                      ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                                      : recentChange.delta < 0
                                      ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                                      : 'bg-amber-500/15 text-[#F59E0B] border-amber-500/40'
                                  }`}
                                  title={`${language === 'es' ? 'Score anterior' : 'Prior score'}: ${recentChange.oldScore > 0 ? `+${recentChange.oldScore}` : recentChange.oldScore} → ${recentChange.newScore > 0 ? `+${recentChange.newScore}` : recentChange.newScore} (${recentChange.updatedAt})`}
                                >
                                  <span>{language === 'es' ? 'ACT' : 'NEW'}</span>
                                  <span>
                                    Δ{recentChange.delta > 0 ? `+${recentChange.delta}` : recentChange.delta}
                                  </span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3">
                            <input
                              type="date"
                              value={ind.date || ''}
                              onChange={(e) => updateIndicatorValue(curr, idx, 'date', e.target.value)}
                              className="w-full h-8 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs px-2 outline-none focus:border-[var(--accent)] font-mono"
                            />
                          </td>
                          {(['previous', 'forecast', 'actual'] as const).map((field) => {
                            const cellKey = `${curr}-${idx}-${field}`;
                            const isEditing = editingCell?.key === cellKey;
                            const displayVal = formatIndicatorDisplay(ind[field], ind.type);
                            return (
                              <td key={field} className="p-3">
                                <input
                                  type="text"
                                  value={isEditing ? editingCell.raw : displayVal}
                                  onFocus={() => {
                                    cancelEditRef.current = false;
                                    setEditingCell({ key: cellKey, raw: displayVal });
                                  }}
                                  onChange={(e) => setEditingCell({ key: cellKey, raw: e.target.value })}
                                  onBlur={() => {
                                    if (cancelEditRef.current) {
                                      cancelEditRef.current = false;
                                      setEditingCell(null);
                                      return;
                                    }
                                    if (editingCell && editingCell.key === cellKey) {
                                      updateIndicatorValue(curr, idx, field, editingCell.raw);
                                      setEditingCell(null);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.currentTarget.blur();
                                    } else if (e.key === 'Escape') {
                                      cancelEditRef.current = true;
                                      setEditingCell(null);
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-full h-8 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs px-2 outline-none focus:border-[var(--accent)] font-mono tabular-nums"
                                />
                              </td>
                            );
                          })}
                          <td className="p-3 text-right tabular-nums text-[var(--ink)] font-semibold">
                            {formatNetChangeDisplay(evaluated.netChange, ind.type)}
                          </td>
                          <td className="p-3 text-center font-semibold tabular-nums">
                            <span className={evaluated.score > 0 ? 'text-[#10B981]' : evaluated.score < 0 ? 'text-[#EF4444]' : 'text-[var(--ink-muted)]'}>
                              {evaluated.score > 0 ? `+${evaluated.score}` : evaluated.score}
                            </span>
                          </td>
                          <td className="p-3 text-right pr-5 text-[var(--ink-muted)] tabular-nums">{formatWeightBadge(ind.weight)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

            </div>
          </section>

        </div>
      )}

      {/* SUB-VIEW: RISK CALCULATOR */}
      {activeTab === 'calculator' && (
        <div className="w-full space-y-0">
          <ToolHeader
            onReturnToHub={() => handleTabSwitch('all')}
            language={language}
            eyebrow={language === 'es' ? 'GESTIÓN DE RIESGO' : 'POSITION SIZING'}
            tags={[
              'LOT SIZING',
              liveFxDate
                ? `${language === 'es' ? 'FX EN VIVO' : 'LIVE FX'} (${liveFxDate})`
                : language === 'es'
                ? 'FX BASE'
                : 'STATIC FX',
            ]}
            title={language === 'es' ? 'Calculadora de Riesgo y Tamaño de Posición' : 'Risk & Position Size Calculator'}
            subtitle={
              language === 'es'
                ? 'Cálculo exacto de lotes con tipos de cambio en vivo, presets de fondeo (Paso 1 y 2) y objetivos R:R.'
                : 'Exact lot sizing with live FX rates, prop-firm risk presets, and 1:1–1:3 R:R targets.'
            }
          />
          <ToolGuide
            language={language}
            title={language === 'es' ? 'Calculadora de Riesgo' : 'Risk & Sizing Calculator'}
            whatItDoes={
              language === 'es'
                ? 'Calcula el lotaje exacto para no arriesgar más del porcentaje permitido sin importar si operas pares USD o cruces como GBP/JPY.'
                : 'Computes exact standard lots from your account currency, stop-loss in pips, and risk %, using live FX rates for accurate cross-pair pip values.'
            }
            steps={
              language === 'es'
                ? [
                    'Elige la divisa, el par FX y un saldo estándar (o guarda tu saldo predeterminado).',
                    'Usa los botones rápidos (0.5%, 1.0%, 1.5% o 2.0%) e ingresa tu Stop Loss en pips.',
                    'Copia el tamaño en Lotes y verifica tus objetivos de beneficio 1:2 / 1:3.',
                  ]
                : [
                    'Select your currency, FX pair, and a standard balance (or save a predetermined default).',
                    'Tap a risk preset (0.5% / 1.0% / 1.5% / 2.0%) and enter your Stop Loss in pips.',
                    'Use the Recommended Position Size and review the 1:2 / 1:3 profit projections.',
                  ]
            }
            keyRule={
              language === 'es'
                ? 'Paso 1 Challenge: 2% por operación en rotación. Cuenta Fondeada Paso 2: 0.5–1% y RR mínimo 1:2.'
                : 'Step 1 Challenge: 2% max risk per trade. Funded Step 2: 0.5–1% risk with minimum 1:2 R:R.'
            }
          />
          <section className="w-full py-8 sm:py-10 border-b border-[var(--line)] bg-[var(--bg)] transition-colors">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6 font-mono">

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] p-5 sm:p-6 space-y-4">
                <span className="text-[var(--ink-muted)] text-[10px] font-semibold uppercase tracking-[0.12em] block pb-2.5 border-b border-[var(--line)]">
                  // INPUTS
                </span>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[var(--ink-muted)] uppercase tracking-[0.06em]">Account Base Currency</label>
                  <select
                    value={calcAcctCurr}
                    onChange={(e) => setCalcAcctCurr(e.target.value)}
                    className="w-full h-10 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs px-3 outline-none focus:border-[var(--accent)]"
                  >
                    <option value="USD">USD - US Dollar</option>
                    <option value="EUR">EUR - Euro</option>
                    <option value="GBP">GBP - British Pound</option>
                    <option value="AUD">AUD - Australian Dollar</option>
                    <option value="CAD">CAD - Canadian Dollar</option>
                    <option value="CHF">CHF - Swiss Franc</option>
                    <option value="JPY">JPY - Japanese Yen</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[var(--ink-muted)] uppercase tracking-[0.06em]">Currency Pair</label>
                  <select
                    value={calcPair}
                    onChange={(e) => setCalcPair(e.target.value)}
                    className="w-full h-10 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs px-3 outline-none focus:border-[var(--accent)]"
                  >
                    {PAIRS_LIST.map((p) => (
                      <option key={p} value={p}>{p.substring(0, 3)}/{p.substring(3, 6)}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] text-[var(--ink-muted)] uppercase tracking-[0.06em]">
                      Account Balance ({calcAcctCurr})
                    </label>
                    <button
                      type="button"
                      onClick={handleSaveCalcDefault}
                      disabled={!calcBalance || calcBalance <= 0}
                      className="px-2 py-0.5 rounded-[2px] text-[10px] font-semibold uppercase tracking-wider border border-[var(--line-strong)] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] text-[var(--accent)] cursor-pointer transition-colors disabled:opacity-40"
                    >
                      {calcDefaultSavedNotice
                        ? language === 'es'
                          ? 'Default Guardado ✓'
                          : 'Saved as Default ✓'
                        : language === 'es'
                        ? 'Guardar Predeterminado'
                        : 'Save as Default'}
                    </button>
                  </div>
                  <input
                    type="number"
                    value={calcBalance}
                    onChange={(e) => setCalcBalance(parseFloat(e.target.value) || 0)}
                    className="w-full h-10 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs px-3 outline-none focus:border-[var(--accent)] tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {STANDARD_BALANCE_PRESETS.map((bal) => (
                      <button
                        key={bal}
                        type="button"
                        onClick={() => setCalcBalance(bal)}
                        className={`px-2 py-1 rounded-[2px] text-[10px] font-semibold border cursor-pointer transition-colors tabular-nums ${
                          calcBalance === bal
                            ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                            : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {CURRENCY_SYMBOLS[calcAcctCurr] || ''}
                        {bal / 1000}K
                      </button>
                    ))}
                  </div>
                  {savedCalcPrefs && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px]">
                      <button
                        type="button"
                        onClick={handleApplyCalcDefault}
                        className="text-[var(--accent)] hover:underline cursor-pointer text-left"
                      >
                        {language === 'es' ? 'Predeterminado:' : 'Saved Default:'}{' '}
                        {CURRENCY_SYMBOLS[savedCalcPrefs.acctCurr] || ''}
                        {savedCalcPrefs.balance.toLocaleString()} {savedCalcPrefs.acctCurr} ·{' '}
                        {savedCalcPrefs.riskPct}%
                      </button>
                      <button
                        type="button"
                        onClick={handleClearCalcDefault}
                        className="text-[var(--ink-faint)] hover:text-[#EF4444] cursor-pointer uppercase"
                      >
                        {language === 'es' ? 'Borrar' : 'Clear'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[var(--ink-muted)] uppercase tracking-[0.06em]">Risk (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={calcRiskPct}
                    onChange={(e) => setCalcRiskPct(parseFloat(e.target.value) || 0)}
                    className="w-full h-10 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs px-3 outline-none focus:border-[var(--accent)] tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      { pct: 0.5, label: '0.5% Funded' },
                      { pct: 1.0, label: '1.0% Funded' },
                      { pct: 1.5, label: '1.5%' },
                      { pct: 2.0, label: '2.0% Step 1' },
                    ].map((preset) => (
                      <button
                        key={preset.pct}
                        type="button"
                        onClick={() => setCalcRiskPct(preset.pct)}
                        className={`px-2 py-1 rounded-[2px] text-[10px] font-semibold border cursor-pointer transition-colors ${
                          calcRiskPct === preset.pct
                            ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                            : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[var(--ink-muted)] uppercase tracking-[0.06em]">Stop Loss Distance (Pips)</label>
                  <input
                    type="number"
                    value={calcStopPips}
                    onChange={(e) => setCalcStopPips(parseFloat(e.target.value) || 0)}
                    className="w-full h-10 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] text-xs px-3 outline-none focus:border-[var(--accent)] tabular-nums"
                  />
                </div>
              </div>

              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] p-5 sm:p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-6">
                  <span className="text-[var(--ink-muted)] text-[10px] font-semibold uppercase tracking-[0.12em] block pb-2.5 border-b border-[var(--line)]">
                    // POSITION SIZE
                  </span>

                  <div className="space-y-4 divide-y divide-[var(--line)] text-xs">
                    <div className="pt-1 flex justify-between items-center">
                      <span className="text-[var(--ink-muted)] uppercase">Cash Risk:</span>
                      <span className="text-lg sm:text-xl font-bold text-[#EF4444] tabular-nums">
                        {CURRENCY_SYMBOLS[calcAcctCurr] || ''}{riskResult.cashRisk.toFixed(2)} {calcAcctCurr}
                      </span>
                    </div>

                    <div className="pt-4 flex justify-between items-center">
                      <span className="text-[var(--ink-muted)] uppercase">Position Size:</span>
                      <span className="text-xl sm:text-2xl font-bold text-[var(--ink)] tabular-nums">
                        {riskResult.standardLots} <span className="text-xs font-normal text-[var(--ink-muted)]">Lots</span>
                      </span>
                    </div>

                    <div className="pt-4 flex justify-between items-center">
                      <span className="text-[var(--ink-muted)] uppercase">Pip Value:</span>
                      <span className="text-xs sm:text-sm font-semibold text-[var(--ink)] tabular-nums">
                        {CURRENCY_SYMBOLS[calcAcctCurr] || ''}{riskResult.pipValue.toFixed(2)} {calcAcctCurr} / pip
                      </span>
                    </div>

                    <div className="pt-4 space-y-2">
                      <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider block">
                        R:R Targets
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {[1, 2, 3].map((rr) => (
                          <div
                            key={rr}
                            className="p-2 bg-[var(--surface-2)] border border-[var(--line)] rounded-[2px] text-center"
                          >
                            <div className="text-[10px] text-[var(--ink-muted)]">1:{rr}</div>
                            <div className="text-xs font-bold text-[#10B981] tabular-nums">
                              +{CURRENCY_SYMBOLS[calcAcctCurr] || ''}
                              {(riskResult.cashRisk * rr).toFixed(0)}
                            </div>
                            <div className="text-[9px] text-[var(--ink-muted)] tabular-nums">
                              {Math.round(calcStopPips * rr)} pips
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 bg-[var(--surface-2)] border border-[var(--line)] rounded-[2px] text-[11px] text-[var(--ink-muted)] leading-relaxed font-sans">
                  1 standard lot = 100,000 units. {liveFxDate ? `Live FX rates (${liveFxDate}).` : 'Using static G10 FX rates.'}
                </div>
              </div>
            </div>
          </div>
        </section>
        </div>
      )}

      {/* SUB-VIEW: CENTRAL BANK TERMINAL */}
      {activeTab === 'central-banks' && (
        <div className="w-full space-y-0">
          <SectionDivider label={language === 'es' ? '// BANCOS CENTRALES G10' : '// G10 CENTRAL BANKS'} />
          <CentralBankTerminal language={language} onReturnToHub={() => handleTabSwitch('all')} />
        </div>
      )}

      {/* SUB-VIEW: INTERMARKET & BOND YIELDS */}
      {activeTab === 'intermarket' && (
        <div className="w-full space-y-0">
          <SectionDivider label={language === 'es' ? '// INTERMERCADO Y BONOS' : '// INTERMARKET & BOND YIELDS'} />
          <IntermarketPanel language={language} onReturnToHub={() => handleTabSwitch('all')} />
        </div>
      )}

      {/* SUB-VIEW: CONSENSUS ENGINE */}
      {activeTab === 'consensus' && (
        <div className="w-full space-y-0">
          <ToolHeader
            onReturnToHub={() => handleTabSwitch('all')}
            language={language}
            eyebrow={language === 'es' ? 'CONSENSO' : 'CONSENSUS'}
            tags={[
              'BEAT / MISS',
              consensusSource === 'cme'
                ? language === 'es'
                  ? `CME · ${cmeEvents.length} CON RANGO`
                  : `CME · ${cmeEvents.length} WITH RANGE`
                : consensusSource === 'calendar' && valuationEnrichedCount > 0
                ? language === 'es'
                  ? 'CALENDARIO + VALORACIÓN'
                  : 'CALENDAR + VALUATION'
                : consensusSource === 'calendar'
                ? language === 'es'
                  ? 'DESDE CALENDARIO'
                  : 'LIVE FROM CALENDAR'
                : consensusSource === 'valuation'
                ? language === 'es'
                  ? 'DESDE VALORACIÓN'
                  : 'LIVE FROM VALUATION'
                : language === 'es'
                ? 'DATOS DE MUESTRA'
                : 'SAMPLE DATA',
              ...(consensusSource === 'calendar' && valuationEnrichedCount > 0
                ? [`${valuationEnrichedCount} VAL SYNCED`]
                : consensusSource === 'cme' && cmeValuationEnrichedCount > 0
                ? [`${cmeValuationEnrichedCount} VAL SYNCED`]
                : []),
            ]}
            title={language === 'es' ? 'Filtro de Consenso' : 'Consensus Filter'}
            subtitle={
              language === 'es'
                ? 'Seguimiento de consenso y BEAT / MISS conectado con tu calendario semanal y las actualizaciones de Valoración.'
                : 'Track consensus expectations and BEAT / MISS prints, linked to your weekly calendar and Valuation updates.'
            }
            actions={
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-[2px] border border-[var(--line-strong)] overflow-hidden min-h-9 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConsensusViewMode('cme')}
                    disabled={cmeEvents.length === 0}
                    className={`px-2 sm:px-3 py-1.5 text-[10px] leading-tight font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      consensusSource === 'cme'
                        ? 'bg-[var(--ink)] text-[var(--bg)]'
                        : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {language === 'es' ? 'CME Rangos' : 'CME Ranges'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConsensusViewMode('weekly')}
                    style={{ borderLeft: '1px solid var(--line)' }}
                    disabled={!hasCalendarData && consensusSource === 'sample'}
                    className={`px-2 sm:px-3 py-1.5 text-[10px] leading-tight font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                      consensusSource === 'calendar' || (consensusViewMode === 'weekly' && consensusSource === 'sample')
                        ? 'bg-[var(--ink)] text-[var(--bg)]'
                        : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {language === 'es' ? 'Semana + Val' : 'Weekly + Val'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConsensusViewMode('valuation')}
                    disabled={!hasValuationData}
                    className={`px-2 sm:px-3 py-1.5 text-[10px] leading-tight font-mono font-semibold uppercase tracking-wider cursor-pointer border-l border-[var(--line)] transition-colors ${
                      consensusSource === 'valuation'
                        ? 'bg-[var(--ink)] text-[var(--bg)]'
                        : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {language === 'es' ? 'Valoración Live' : 'Valuation Live'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => { setCmePasteError(''); setIsCmePasteOpen(true); }}
                  className="h-9 px-3 inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider rounded-[2px] border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer shrink-0"
                >
                  <ClipboardPaste size={13} className="shrink-0" />
                  <span>{language === 'es' ? 'Pegar CME' : 'Paste CME'}</span>
                </button>
                <input
                  type="text"
                  value={consensusSearch}
                  onChange={(e) => setConsensusSearch(e.target.value)}
                  placeholder={language === 'es' ? 'Buscar indicador...' : 'Search indicator...'}
                  className="w-full sm:w-56 h-9 rounded-[2px] bg-[var(--surface)] border border-[var(--line)] focus:border-[var(--accent)] text-[var(--ink)] placeholder:text-[var(--ink-muted)] text-xs px-3 outline-none font-mono transition-colors"
                />
              </div>
            }
          />
          <ToolGuide
            language={language}
            title={language === 'es' ? 'Filtro de Consenso' : 'Consensus Filter'}
            whatItDoes={
              language === 'es'
                ? 'Combina tu calendario semanal con las actualizaciones de Valoración: al actualizar un dato real durante la semana, el BEAT/MISS se actualiza aquí automáticamente.'
                : 'Links your Monday Calendar Filter with mid-week Valuation updates: whenever you enter an Actual in Valuation, matching rows update BEAT/MISS here automatically.'
            }
            steps={
              language === 'es'
                ? [
                    'Carga tu semana el lunes en el Filtro de Calendario.',
                    'Al actualizar datos durante la semana en Valoración, Consenso los sincroniza automáticamente (etiqueta VAL) — o cambia a "Valoración Live" para ver los 80+ indicadores.',
                    'Haz clic en el botón EVALUATE de cualquier fila para fijar manualmente BEAT / MISS.',
                  ]
                : [
                    'Load your week on Monday in Calendar Filter.',
                    'Update Actuals mid-week inside Valuation — matching events auto-update here (marked VAL), or switch to "Valuation Live" to view all G10 indicators.',
                    'Click any row’s button to manually override EVALUATE → BEAT → MISS.',
                  ]
            }
            keyRule={
              language === 'es'
                ? 'En tasas de desempleo y solicitudes de subsidio, un dato MENOR al consenso es positivo (BEAT) para la divisa.'
                : 'For Unemployment Rate & Jobless Claims, a LOWER actual than forecast counts as a bullish BEAT.'
            }
          />
          <section className="w-full py-8 sm:py-10 border-b border-[var(--line)] bg-[var(--bg)] transition-colors">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6 font-mono">
            {(() => {
              const q = consensusSearch.trim().toLowerCase();
              const filteredConsensus = consensusList.filter(
                (e) =>
                  !q ||
                  e.indicator.toLowerCase().includes(q) ||
                  e.country.toLowerCase().includes(q) ||
                  e.dayLabel.toLowerCase().includes(q)
              );
              const dayGroups = groupConsensusEventsByDay(
                filteredConsensus,
                language,
                consensusSource === 'valuation'
              );
              const activeDayKey =
                consensusDayFilter !== 'ALL' && dayGroups.some((g) => g.dayKey === consensusDayFilter)
                  ? consensusDayFilter
                  : 'ALL';
              const visibleGroups =
                activeDayKey === 'ALL' ? dayGroups : dayGroups.filter((g) => g.dayKey === activeDayKey);
              const todayIso = new Date().toISOString().slice(0, 10);

              if (dayGroups.length === 0) {
                return (
                  <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] p-10 text-center text-xs text-[var(--ink-muted)]">
                    {language === 'es'
                      ? 'No se encontraron indicadores para los filtros actuales.'
                      : 'No matching indicators found for the current filters.'}
                  </div>
                );
              }

              return (
                <>
                  {/* Day-of-week filter strip */}
                  {dayGroups.length > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setConsensusDayFilter('ALL')}
                        className={`px-3 py-1.5 rounded-[2px] text-[10px] font-semibold uppercase tracking-wider border cursor-pointer transition-colors ${
                          activeDayKey === 'ALL'
                            ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                            : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--line)] hover:text-[var(--ink)] hover:border-[var(--line-strong)]'
                        }`}
                      >
                        {language === 'es' ? 'Todos los días' : 'All Days'} ({filteredConsensus.length})
                      </button>
                      {dayGroups.map((group) => (
                        <button
                          key={group.dayKey}
                          type="button"
                          onClick={() => setConsensusDayFilter(group.dayKey)}
                          className={`px-3 py-1.5 rounded-[2px] text-[10px] font-semibold uppercase tracking-wider border cursor-pointer transition-colors tabular-nums ${
                            activeDayKey === group.dayKey
                              ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                              : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--line)] hover:text-[var(--ink)] hover:border-[var(--line-strong)]'
                          }`}
                        >
                          {group.shortLabel} ({group.events.length})
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Separate Day Cards by Date of the Week */}
                  <div className="space-y-6">
                    {visibleGroups.map((group, groupIdx) => {
                      const headingId = `consensus-day-${groupIdx}`;
                      const isToday = group.dayKey === todayIso;
                      return (
                        <div
                          key={group.dayKey}
                          className="day-card bg-[var(--surface)] border border-[var(--line)] rounded-[2px] overflow-hidden"
                        >
                          {/* Day Header */}
                          <div className="bg-[var(--surface-2)] border-b border-[var(--line)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <div className="inline-flex items-center gap-2 bg-[var(--accent)]/10 border border-[var(--accent)]/40 px-3 py-1 rounded-[2px] text-[var(--accent)] font-bold text-xs tracking-wider uppercase">
                                <Calendar size={13} className="shrink-0" />
                                <span id={headingId}>{group.fullLabel}</span>
                              </div>
                              {isToday && (
                                <span className="px-2 py-0.5 rounded-[2px] text-[9px] font-bold uppercase tracking-wider bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40">
                                  {language === 'es' ? 'HOY' : 'TODAY'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase">
                              {group.beatCount > 0 && (
                                <span className="px-2 py-0.5 rounded-[2px] bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/35 tabular-nums">
                                  {group.beatCount} BEAT
                                </span>
                              )}
                              {group.missCount > 0 && (
                                <span className="px-2 py-0.5 rounded-[2px] bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/35 tabular-nums">
                                  {group.missCount} MISS
                                </span>
                              )}
                              <span className="text-[var(--ink-muted)] bg-[var(--bg)] px-2.5 py-0.5 border border-[var(--line-strong)] rounded-[2px] tabular-nums">
                                {group.events.length}{' '}
                                {language === 'es'
                                  ? group.events.length === 1 ? 'Evento' : 'Eventos'
                                  : group.events.length === 1 ? 'Event' : 'Events'}
                              </span>
                            </div>
                          </div>

                          {/* Day Table */}
                          <div
                            tabIndex={0}
                            role="region"
                            aria-labelledby={headingId}
                            className="overflow-x-auto touch-scroll"
                          >
                            <table className="w-full text-left font-mono text-xs min-w-[720px]">
                              <thead className="sticky top-0 z-10">
                                <tr className="text-[var(--ink-muted)] text-[10px] border-b border-[var(--line)] uppercase tracking-[0.08em] bg-[var(--bg-subtle)]">
                                  <th scope="col" className="p-3 pl-5 font-semibold w-[115px] whitespace-nowrap">
                                    {consensusSource === 'cme' ? 'Time (CT)' : 'Time (UTC)'}
                                  </th>
                                  <th scope="col" className="p-3 font-semibold w-[88px] whitespace-nowrap">
                                    Currency
                                  </th>
                                  <th scope="col" className="p-3 font-semibold min-w-[220px]">
                                    Indicator
                                  </th>
                                  <th scope="col" className="p-3 text-center font-semibold w-[105px] whitespace-nowrap">
                                    Consensus
                                  </th>
                                  <th scope="col" className="p-3 text-center font-semibold w-[185px] whitespace-nowrap">
                                    {consensusSource === 'cme' ? 'Actual / Low – High' : 'Actual / Range'}
                                  </th>
                                  <th scope="col" className="p-3 text-center font-semibold w-[95px] whitespace-nowrap">
                                    Prior
                                  </th>
                                  <th scope="col" className="p-3 text-center pr-5 font-semibold w-[115px] whitespace-nowrap">
                                    Result
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--line)]">
                                {group.events.map((e) => (
                                  <tr
                                    key={e.id}
                                    className={`transition-colors ${
                                      e.status === 'green'
                                        ? 'bg-[#10B981]/[0.07]'
                                        : e.status === 'red'
                                        ? 'bg-[#EF4444]/[0.07]'
                                        : 'hover:bg-[var(--surface-2)]/60'
                                    }`}
                                  >
                                    <td className="p-3.5 pl-5 text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
                                      {e.time || '—'}
                                    </td>
                                    <td className="p-3.5 font-semibold text-[var(--accent)] whitespace-nowrap">
                                      {e.country}
                                    </td>
                                    <td className="p-3.5 font-sans font-medium text-[var(--ink)]">
                                      {e.indicator}
                                    </td>
                                    <td className="p-3.5 text-center text-[var(--ink)] font-semibold tabular-nums whitespace-nowrap">
                                      {e.consensus}
                                    </td>
                                    <td className="p-3.5 text-center text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
                                      <div className="inline-flex flex-col items-center justify-center gap-0.5">
                                        {e.source === 'cme' && (
                                          <span className="inline-flex items-center gap-1.5">
                                            <span className="text-[var(--ink)] font-semibold">{e.actual || '—'}</span>
                                            {e.rangeFlag && (
                                              <span
                                                className={`px-1 py-0.5 rounded-[2px] text-[9px] font-bold uppercase tracking-wider border ${
                                                  e.rangeFlag === 'above'
                                                    ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                                                    : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                                                }`}
                                              >
                                                {e.rangeFlag === 'above'
                                                  ? language === 'es' ? 'SOBRE RANGO' : 'ABOVE RANGE'
                                                  : language === 'es' ? 'BAJO RANGO' : 'BELOW RANGE'}
                                              </span>
                                            )}
                                          </span>
                                        )}
                                        <span>{e.range}</span>
                                        {e.valuationSynced && (e.source === 'calendar' || e.source === 'cme') && (
                                          <span
                                            title={
                                              language === 'es'
                                                ? 'Actualizado automáticamente desde Herramienta de Valoración'
                                                : 'Auto-updated from Valuation Tool'
                                            }
                                            className="px-1 py-0.5 rounded-[2px] text-[9px] font-bold uppercase tracking-wider bg-[#3B82F6]/15 text-[var(--accent)] border border-[#3B82F6]/30"
                                          >
                                            VAL
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="p-3.5 text-center text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
                                      {e.prior}
                                    </td>
                                    <td className="p-3.5 text-center pr-5 whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextStatus = e.status === 'none' ? 'green' : e.status === 'green' ? 'red' : 'none';
                                          setConsensusEvals((prev) => ({
                                            ...prev,
                                            [e.id]: nextStatus,
                                          }));
                                        }}
                                        className={`h-8 px-3 rounded-[2px] text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer border inline-flex items-center justify-center ${
                                          e.status === 'green'
                                            ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                                            : e.status === 'red'
                                            ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                                            : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)] hover:text-[var(--ink)] hover:border-[var(--line-strong)]'
                                        }`}
                                      >
                                        {e.status === 'green' ? 'BEAT' : e.status === 'red' ? 'MISS' : 'EVALUATE'}
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
          </section>
        </div>
      )}

      {/* CME / Econoday Consensus Range Paste Modal */}
      {isCmePasteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 overflow-y-auto overscroll-contain">
          <div className="bg-[var(--surface)] border border-[var(--line-strong)] max-w-2xl w-full p-5 space-y-4 shadow-2xl font-mono [contain:layout_style_paint]">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
                <ClipboardPaste size={15} className="text-[var(--accent)]" />
                <span>{language === 'es' ? 'Pegar Rangos de Consenso CME' : 'Paste CME Consensus Ranges'}</span>
              </div>
              <button type="button" onClick={() => setIsCmePasteOpen(false)} className="text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] font-sans">
              {language === 'es'
                ? 'Ejecuta scripts/cme-consensus-scraper.js en la consola del calendario de CME y pega aquí el JSON resultante (o el contenido del archivo cme_consensus_*.json).'
                : 'Run scripts/cme-consensus-scraper.js in the CME calendar console, then paste the resulting JSON here (or the content of the cme_consensus_*.json file).'}
            </p>
            <textarea
              value={cmePasteText}
              onChange={(e) => setCmePasteText(e.target.value)}
              rows={10}
              placeholder='{ "source": "CME Group ...", "events": [ ... ] }'
              className="w-full bg-[var(--bg)] border border-[var(--line)] p-3 text-xs text-[var(--ink)] font-mono outline-none focus:border-[var(--accent)]"
            />
            {cmePasteError && <p className="text-[11px] text-[#EF4444] font-sans">{cmePasteError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => { handleCmeClear(); setIsCmePasteOpen(false); }}
                disabled={cmeEvents.length === 0}
                className="h-9 px-3.5 text-[11px] uppercase bg-[var(--bg)] text-[#EF4444] border border-[var(--line)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {language === 'es' ? 'Borrar datos CME' : 'Clear CME data'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCmePasteOpen(false)}
                  className="h-9 px-3.5 text-[11px] uppercase bg-[var(--bg)] text-[var(--ink-muted)] border border-[var(--line)] cursor-pointer"
                >
                  {language === 'es' ? 'Cancelar' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleCmeImport}
                  disabled={!cmePasteText.trim()}
                  className="h-9 px-3.5 text-[11px] uppercase bg-[var(--ink)] text-[var(--bg)] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {language === 'es' ? 'Importar' : 'Import'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Valuation Raw Investing.com Paste Modal */}
      {isValPasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 overflow-y-auto overscroll-contain">
          <div className="bg-[var(--surface)] border border-[var(--line-strong)] max-w-2xl w-full p-5 space-y-4 shadow-2xl font-mono [contain:layout_style_paint]">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
                <ClipboardPaste size={15} className="text-[var(--accent)]" />
                <span>{language === 'es' ? 'Pegar Tabla de Investing.com (Sin Gemini)' : 'Paste Raw Investing.com Table (No Gemini)'}</span>
              </div>
              <button type="button" onClick={() => setIsValPasteModalOpen(false)} className="text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] font-sans">
              {language === 'es'
                ? 'Copia el calendario directamente desde Investing.com (Ctrl+C) y pégalo aquí. Se extraerán automáticamente Actual, Pronóstico y Previo para actualizar los indicadores G10.'
                : 'Copy economic calendar rows directly from Investing.com (Ctrl+C) and paste below. Actual, Forecast, and Previous values will be parsed and applied to matching G10 indicators.'}
            </p>
            <textarea
              value={valRawPasteText}
              onChange={(e) => setValRawPasteText(e.target.value)}
              rows={9}
              placeholder={language === 'es' ? 'Pega aquí el texto copiado de Investing.com...' : 'Paste raw Investing.com text here...'}
              className="w-full bg-[var(--bg)] border border-[var(--line)] p-3 text-xs text-[var(--ink)] font-mono outline-none focus:border-[var(--accent)]"
            />
            {valuationPastePreview.totalRows > 0 && (
              <div className="border border-[var(--line)] bg-[var(--bg)] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase">
                  <span className="text-[var(--ink-muted)]">
                    {language === 'es'
                      ? `Filas detectadas: ${valuationPastePreview.totalRows}`
                      : `Parsed rows: ${valuationPastePreview.totalRows}`}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {valuationPastePreview.newCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/35 font-bold">
                        {valuationPastePreview.newCount} {language === 'es' ? 'NUEVO' : 'NEW'}
                      </span>
                    )}
                    {valuationPastePreview.revisedCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/35 font-bold">
                        {valuationPastePreview.revisedCount} {language === 'es' ? 'REVISADO' : 'REVISED'}
                      </span>
                    )}
                    {valuationPastePreview.unchangedCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-[var(--surface-2)] text-[var(--ink-muted)] border border-[var(--line)] font-semibold">
                        {valuationPastePreview.unchangedCount} {language === 'es' ? 'GUARDADO' : 'SAVED'}
                      </span>
                    )}
                    {valuationPastePreview.noActualCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-[var(--surface-2)] text-[var(--ink-muted)] border border-[var(--line)]">
                        {valuationPastePreview.noActualCount} {language === 'es' ? 'SIN ACT' : 'NO ACT'}
                      </span>
                    )}
                    {valuationPastePreview.olderCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-[var(--surface-2)] text-[var(--ink-muted)] border border-[var(--line)]">
                        {valuationPastePreview.olderCount} {language === 'es' ? 'ANTERIOR' : 'OLDER'}
                      </span>
                    )}
                    <span className={valuationPastePreview.matched.length > 0 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                      {language === 'es'
                        ? `Coincidencias G10: ${valuationPastePreview.matched.length}`
                        : `Matched G10 slots: ${valuationPastePreview.matched.length}`}
                    </span>
                  </div>
                </div>
                {valuationPastePreview.matched.length > 0 && (
                  <div className="max-h-40 overflow-y-auto overflow-x-auto border-t border-[var(--line)] pt-1.5">
                    <table className="w-full text-[10px] font-mono text-left">
                      <thead className="text-[var(--ink-muted)] uppercase border-b border-[var(--line)]">
                        <tr>
                          <th className="py-1 pr-2">CCY</th>
                          <th className="py-1 pr-2">{language === 'es' ? 'Indicador' : 'Target Slot'}</th>
                          <th className="py-1 pr-2">{language === 'es' ? 'Fecha' : 'Date'}</th>
                          <th className="py-1 pr-2 text-right">Act</th>
                          <th className="py-1 pr-2 text-right">Fcst</th>
                          <th className="py-1 pr-2 text-right">Prev</th>
                          <th className="py-1 text-right">{language === 'es' ? 'Estado' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]/50">
                        {valuationPastePreview.matched.map((m, idx) => {
                          const isDimmed = m.status === 'unchanged' || m.status === 'older' || m.status === 'no_actual';
                          const badgeClass =
                            m.status === 'new'
                              ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/35'
                              : m.status === 'revised'
                              ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/35'
                              : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)]';
                          const badgeLabel =
                            m.status === 'new'
                              ? language === 'es' ? 'NUEVO' : 'NEW'
                              : m.status === 'revised'
                              ? language === 'es' ? 'REVISADO' : 'REVISED'
                              : m.status === 'unchanged'
                              ? language === 'es' ? 'GUARDADO' : 'SAVED'
                              : m.status === 'older'
                              ? language === 'es' ? 'ANTERIOR' : 'OLDER'
                              : language === 'es' ? 'SIN ACT' : 'NO ACT';
                          return (
                            <tr key={`${m.ccy}-${m.slotName}-${idx}`} className={isDimmed ? 'opacity-50' : ''}>
                              <td className="py-1 pr-2 font-bold text-[var(--accent)]">{m.ccy}</td>
                              <td className="py-1 pr-2 text-[var(--ink)] truncate max-w-[160px]" title={m.rawEvent}>{m.slotName}</td>
                              <td className="py-1 pr-2 text-[var(--ink-muted)] whitespace-nowrap">{m.date}</td>
                              <td className="py-1 pr-2 text-right font-bold text-[var(--ink)]">{m.actual}</td>
                              <td className="py-1 pr-2 text-right text-[var(--ink-muted)]">{m.forecast}</td>
                              <td className="py-1 pr-2 text-right text-[var(--ink-muted)]">{m.previous}</td>
                              <td className="py-1 text-right whitespace-nowrap">
                                <span className={`px-1.5 py-0.5 text-[9px] font-bold uppercase border rounded-[2px] ${badgeClass}`}>
                                  {badgeLabel}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsValPasteModalOpen(false)}
                className="h-9 px-3.5 text-[11px] uppercase bg-[var(--bg)] text-[var(--ink-muted)] border border-[var(--line)] cursor-pointer"
              >
                {language === 'es' ? 'Cancelar' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleProcessValuationPaste(true)}
                className="h-9 px-3.5 text-[11px] uppercase bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line-strong)] font-semibold cursor-pointer"
              >
                {language === 'es' ? 'Procesar + Descargar CSV' : 'Parse + Download CSV'}
              </button>
              <button
                type="button"
                onClick={() => handleProcessValuationPaste(false)}
                className="h-9 px-4 text-[11px] uppercase bg-[var(--ink)] text-[var(--bg)] font-bold cursor-pointer"
              >
                {language === 'es' ? 'Procesar y Actualizar' : 'Parse & Update'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Macro Calendar Upload Status Modal */}
      {uploadModal && uploadModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 overflow-y-auto overscroll-contain">
          <div className={`max-w-md w-full bg-[var(--surface)] border ${uploadModal.type === 'success' ? 'border-[#10B981]/50' : 'border-[#EF4444]/50'} p-6 rounded-[2px] font-mono space-y-4 shadow-xl [contain:layout_style_paint]`}>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 ${uploadModal.type === 'success' ? 'bg-[#10B981]' : 'bg-[#EF4444]'}`} />
                <span className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${uploadModal.type === 'success' ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                  {uploadModal.type === 'success' ? '// IMPORT COMPLETE' : '// IMPORT NOTICE'}
                </span>
              </div>
              <button
                onClick={() => setUploadModal(null)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink)] text-xs font-mono transition cursor-pointer p-1"
                aria-label="Close modal"
              >
                [ ✕ ]
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-[var(--ink)] text-sm font-semibold uppercase tracking-wide">
                {uploadModal.title}
              </h3>
              <p className="text-[var(--ink-muted)] text-xs font-sans leading-relaxed">
                {uploadModal.message}
              </p>
            </div>

            {uploadModal.currencies && uploadModal.currencies.length > 0 && (
              <div className="pt-2">
                <div className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider mb-1.5 font-mono">
                  {language === 'es' ? 'Divisas Actualizadas:' : 'Updated Currencies:'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {uploadModal.currencies.map(c => (
                    <span key={c} className="px-2 py-0.5 rounded-[2px] bg-[var(--surface-2)] text-[var(--accent)] border border-[var(--line)] text-[10px] font-semibold">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--line)] flex justify-end gap-2">
              <button
                onClick={() => setUploadModal(null)}
                className="h-9 px-4 rounded-[2px] text-xs font-semibold uppercase tracking-[0.08em] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 transition cursor-pointer"
              >
                {language === 'es' ? 'Aceptar' : 'Dismiss'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
