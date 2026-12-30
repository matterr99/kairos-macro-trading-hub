import React, { useState, useEffect, useRef, useMemo } from 'react';
import Papa from 'papaparse';
import { Printer, Download, Upload, RotateCcw, Pin, Copy, Check, X, AlertTriangle, AlertCircle, CheckCircle2, Info, FileText, RefreshCw, ClipboardPaste, CalendarDays } from 'lucide-react';
import { Language } from '../types';
import { normalizeCurrencyCode, isG10Currency } from '../utils/currencyUtils';
import { fetchWeeklyCalendar, parseRawInvestingPaste, downloadRowsAsCsv } from '../utils/weeklyCalendarSync';
import { translateMacroEvent } from '../utils/eventTranslator';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';
import { SpreadsheetDropZone } from './SpreadsheetDropZone';
import {
  evaluateCefEventBlock,
  analyzeWeeklyCurrencyRegime,
  getCefTierLabel,
  classifyCefDataTier,
} from '../utils/cefEventEngine';
import { computeWeightedEventScore, formatWeightedScore } from '../utils/calendarToQuantDesk';
import { getActiveTradingSession, TradingSessionStatus } from '../utils/tradingSession';

interface MacroEvent {
  time: string;
  ccy: string;
  event: string;
  actual: string;
  forecast: string;
  previous: string;
  coreRuleId?: string | null;
  isCore?: boolean;
}

interface CategoryScore {
  ccy: string;
  score: number;
  title: string;
  eventsSummary: string;
}

interface PrevBreakdownItem {
  label: string;
  score: number;
}

interface MacroHubState {
  daysData: Record<string, MacroEvent[]>;
  categoryScores: Record<string, CategoryScore>;
  matrixEvents: Record<string, number>;
  matrixTotals: Record<string, number>;
  matrixPrev: Record<string, number>;
  matrixPrevBreakdown: Record<string, PrevBreakdownItem[]>;
  intermarketScores: Record<string, number>;
  dailyNotes: Record<string, string>;
}

export interface KairosMacroHubProps {
  onReturnToHub?: () => void;
  onOpenWeeklyScheme?: () => void;
  language?: Language;
}

const CORE_INDICATOR_RULES: Array<{
  id: string;
  ccy: string;
  match: string[];
  avoid: string[];
}> = [
  // USD - Inflation (PCE/CPI/PPI), Employment (NFP/JOLTS/Wages/Claims), Activity (ISM/PMIs/Retail/Building Permits/GDP)
  { id: 'USD_ISM_MFG', ccy: 'USD', match: ['ism manufacturing pmi', 'ism mfg', 'ism manufacturing', 'pmi manufacturero del ism'], avoid: ['services', 'non-manufacturing'] },
  { id: 'USD_ISM_SERVICES', ccy: 'USD', match: ['ism non-manufacturing pmi', 'ism services pmi', 'ism services', 'pmi del sector servicios del ism', 'pmi no manufacturero'], avoid: [] },
  { id: 'USD_PCE', ccy: 'USD', match: ['pce price index', 'core pce', 'gasto en consumo personal'], avoid: [] },
  { id: 'USD_CPI', ccy: 'USD', match: ['cpi', 'consumer price index', 'ipc'], avoid: [] },
  { id: 'USD_PPI', ccy: 'USD', match: ['ppi', 'producer price', 'ipp'], avoid: ['final'] },
  { id: 'USD_UNEMP', ccy: 'USD', match: ['unemployment rate', 'tasa de desempleo'], avoid: ['youth', 'underemployment'] },
  { id: 'USD_NFP', ccy: 'USD', match: ['nonfarm payrolls', 'non-farm payrolls', 'nfp', 'nominas no agricolas', 'empleo no agricola'], avoid: ['private', 'manufacturing', 'government'] },
  { id: 'USD_JOLTS', ccy: 'USD', match: ['jolts', 'job openings', 'ofertas de empleo'], avoid: [] },
  { id: 'USD_CLAIMS', ccy: 'USD', match: ['initial jobless claims', 'continuing jobless claims', 'jobless claims', '4-week', '4 week', 'solicitudes de desempleo'], avoid: [] },
  { id: 'USD_WAGES', ccy: 'USD', match: ['average hourly earnings', 'ingresos medios por hora'], avoid: [] },
  { id: 'USD_RETAIL', ccy: 'USD', match: ['retail sales', 'ventas minoristas'], avoid: [] },
  { id: 'USD_PERMITS', ccy: 'USD', match: ['building permits', 'permisos de construccion'], avoid: [] },
  { id: 'USD_GDP', ccy: 'USD', match: ['gdp', 'atlanta fed gdpnow', 'gdpnow', 'pib'], avoid: ['final'] },
  { id: 'USD_EIA_OIL', ccy: 'USD', match: ['crude oil inventories', 'eia crude oil', 'inventarios de petroleo crudo'], avoid: ['cushing', 'gasoline', 'distillate'] },

  // EUR - Single Mandate Inflation (CPI/PPI/Wages) + Leading Activity (HCOB PMIs, IFO, ZEW, Ind. Prod.) + German/EZ Trade
  { id: 'EUR_HCOB_MFG', ccy: 'EUR', match: ['hcob euro zone manufacturing pmi', 'german manufacturing pmi', 'pmi manufacturero de la zona euro'], avoid: ['services', 'composite', 'construction', 'final', 'italy', 'spain', 'france', 'french'] },
  { id: 'EUR_HCOB_SERV', ccy: 'EUR', match: ['hcob euro zone services pmi', 'german services pmi', 'pmi servicios de la zona euro'], avoid: ['mfg', 'manufacturing', 'composite', 'construction', 'final', 'italy', 'spain', 'france', 'french'] },
  { id: 'EUR_CPI', ccy: 'EUR', match: ['cpi', 'hicp', 'ipc'], avoid: ['tokyo', 'italian', 'italy', 'spanish', 'spain', 'french', 'france', 'final'] },
  { id: 'EUR_PPI', ccy: 'EUR', match: ['ppi', 'producer price', 'ipp'], avoid: ['final', 'french', 'france', 'italy', 'spain'] },
  { id: 'EUR_IFO', ccy: 'EUR', match: ['german ifo business climate', 'ifo business climate', 'indice ifo de confianza empresarial'], avoid: [] },
  { id: 'EUR_ZEW', ccy: 'EUR', match: ['zew economic sentiment', 'sentimiento economico zew'], avoid: [] },
  { id: 'EUR_IND_PROD', ccy: 'EUR', match: ['euro zone industrial production', 'eurozone industrial production', 'german industrial production', 'industrial production', 'produccion industrial'], avoid: ['italy', 'italian', 'spain', 'spanish', 'french', 'france', 'final'] },
  { id: 'EUR_TRADE', ccy: 'EUR', match: ['german trade balance', 'germany trade balance', 'euro zone trade balance', 'eurozone trade balance', 'balanza comercial'], avoid: ['italy', 'italian', 'spain', 'spanish', 'french', 'france'] },
  { id: 'EUR_RETAIL', ccy: 'EUR', match: ['euro zone retail sales', 'eurozone retail sales', 'ventas minoristas de la zona euro'], avoid: ['italy', 'spain', 'french', 'france', 'final'] },
  { id: 'EUR_GDP', ccy: 'EUR', match: ['euro zone gdp', 'eurozone gdp', 'german gdp', 'pib de la zona euro'], avoid: ['final', 'french', 'france', 'italy', 'spain'] },

  // GBP - Driver #1 Wages (Average Earnings) + CPI + Services PMI + Monthly GDP + UK Trade Balance + Productivity
  { id: 'GBP_EARNINGS', ccy: 'GBP', match: ['average earnings', 'ingresos medios'], avoid: [] },
  { id: 'GBP_CPI', ccy: 'GBP', match: ['cpi', 'uk cpi', 'ipc'], avoid: [] },
  { id: 'GBP_SP_SERV', ccy: 'GBP', match: ['uk services pmi', 'services pmi', 'pmi del sector servicios de gran bretana'], avoid: ['mfg', 'manufacturing', 'composite', 'construction', 'final'] },
  { id: 'GBP_SP_MFG', ccy: 'GBP', match: ['uk manufacturing pmi', 'manufacturing pmi', 'pmi del sector manufacturero de gran bretana'], avoid: ['services', 'composite', 'construction', 'final'] },
  { id: 'GBP_UNEMP', ccy: 'GBP', match: ['unemployment rate', 'claimant count change', 'tasa de desempleo'], avoid: [] },
  { id: 'GBP_PROD', ccy: 'GBP', match: ['labour productivity', 'labor productivity', 'productividad laboral'], avoid: [] },
  { id: 'GBP_TRADE', ccy: 'GBP', match: ['trade balance', 'goods trade balance', 'balanza comercial'], avoid: [] },
  { id: 'GBP_RETAIL', ccy: 'GBP', match: ['retail sales', 'ventas minoristas'], avoid: [] },
  { id: 'GBP_GDP', ccy: 'GBP', match: ['monthly gdp', 'gdp', 'pib mensual', 'pib'], avoid: ['final'] },

  // JPY - Tokyo CPI + National/BoJ Core CPI + Tankan + Cash Earnings + Household Spending/Retail + Trade Balance
  { id: 'JPY_TOKYO_CPI', ccy: 'JPY', match: ['tokyo cpi', 'tokyo core cpi', 'ipc de tokio'], avoid: [] },
  { id: 'JPY_NAT_CPI', ccy: 'JPY', match: ['national cpi', 'national core cpi', 'boj core cpi', 'boj cpi', 'ipc nacional'], avoid: [] },
  { id: 'JPY_TANKAN', ccy: 'JPY', match: ['tankan', 'indice tankan'], avoid: [] },
  { id: 'JPY_EARNINGS', ccy: 'JPY', match: ['labor cash earnings', 'cash earnings', 'ingresos salariales en efectivo'], avoid: [] },
  { id: 'JPY_SPENDING', ccy: 'JPY', match: ['household spending', 'overall household spending', 'gasto de los hogares', 'retail sales', 'ventas minoristas'], avoid: ['large'] },
  { id: 'JPY_TRADE', ccy: 'JPY', match: ['trade balance', 'adjusted trade balance', 'balanza comercial'], avoid: [] },
  { id: 'JPY_JIBUN_MFG', ccy: 'JPY', match: ['jibun bank japan manufacturing', 'jibun bank manufacturing', 'pmi del sector manufacturero de japon'], avoid: ['services', 'composite', 'final'] },
  { id: 'JPY_JIBUN_SERV', ccy: 'JPY', match: ['jibun bank japan services', 'jibun bank services', 'pmi del sector servicios de japon'], avoid: ['mfg', 'manufacturing', 'composite', 'final'] },
  { id: 'JPY_GDP', ccy: 'JPY', match: ['gdp', 'jcer monthly gdp', 'pib'], avoid: ['final'] },

  // AUD - Quarterly/Trimmed/Monthly CPI + Employment + Confidence + Household Spending + Trade Balance
  { id: 'AUD_CPI_ALL', ccy: 'AUD', match: ['cpi', 'trimmed mean cpi', 'weighted mean cpi', 'monthly cpi indicator', 'ipc'], avoid: [] },
  { id: 'AUD_EMP_CHG', ccy: 'AUD', match: ['employment change', 'variacion del empleo', 'cambio en el empleo'], avoid: ['full time', 'part time'] },
  { id: 'AUD_UNEMP', ccy: 'AUD', match: ['unemployment rate', 'tasa de desempleo'], avoid: [] },
  { id: 'AUD_WPI', ccy: 'AUD', match: ['wage price index', 'indice de precios salariales'], avoid: [] },
  { id: 'AUD_SPENDING', ccy: 'AUD', match: ['household spending', 'monthly household spending', 'gasto de los hogares'], avoid: [] },
  { id: 'AUD_TRADE', ccy: 'AUD', match: ['trade balance', 'goods trade balance', 'balanza comercial'], avoid: [] },
  { id: 'AUD_NAB', ccy: 'AUD', match: ['nab business confidence', 'confianza empresarial de nab'], avoid: [] },
  { id: 'AUD_WESTPAC', ccy: 'AUD', match: ['westpac consumer sentiment', 'confianza del consumidor de westpac'], avoid: [] },
  { id: 'AUD_JUDO_PMIS', ccy: 'AUD', match: ['judo bank australia manufacturing', 'judo bank australia services', 'pmi del sector manufacturero de australia', 'pmi del sector servicios de australia'], avoid: ['composite', 'construction', 'final'] },
  { id: 'AUD_GDP', ccy: 'AUD', match: ['gdp', 'pib'], avoid: ['final'] },

  // NZD - Quarterly CPI, Food Prices, GDT Dairy, Trade Balance, Quarterly Employment
  { id: 'NZD_CPI', ccy: 'NZD', match: ['cpi', 'ipc'], avoid: [] },
  { id: 'NZD_FOOD_PRICES', ccy: 'NZD', match: ['food price index', 'food prices', 'indice de precios de los alimentos'], avoid: [] },
  { id: 'NZD_GDT', ccy: 'NZD', match: ['gdt price index', 'global dairy trade'], avoid: [] },
  { id: 'NZD_EMP', ccy: 'NZD', match: ['unemployment rate', 'employment change', 'tasa de desempleo', 'variacion del empleo'], avoid: [] },
  { id: 'NZD_ANZ_BIZ', ccy: 'NZD', match: ['anz business confidence', 'confianza empresarial de anz'], avoid: [] },
  { id: 'NZD_BUSNZ', ccy: 'NZD', match: ['businessnz manufacturing pmi', 'businessnz performance of services', 'pmi manufacturero de businessnz'], avoid: [] },
  { id: 'NZD_CARD', ccy: 'NZD', match: ['electronic card', 'card transactions', 'card retail'], avoid: [] },
  { id: 'NZD_TRADE_GDP', ccy: 'NZD', match: ['trade balance', 'gdp', 'balanza comercial', 'pib'], avoid: [] },

  // CAD - Headline CPI + BoC Core (Median, Trimmed, Common) + Employment + Ivey PMI + Trade + GDP
  { id: 'CAD_CPI_ALL', ccy: 'CAD', match: ['cpi', 'core cpi', 'median cpi', 'trimmed cpi', 'common cpi', 'ipc'], avoid: [] },
  { id: 'CAD_NET_EMP', ccy: 'CAD', match: ['net change in employment', 'employment change', 'variacion neta del empleo'], avoid: ['full time', 'part time'] },
  { id: 'CAD_UNEMP', ccy: 'CAD', match: ['unemployment rate', 'tasa de desempleo'], avoid: [] },
  { id: 'CAD_IVEY', ccy: 'CAD', match: ['ivey pmi', 'pmi del gestor de compras ivey'], avoid: ['unadjusted'] },
  { id: 'CAD_SP_MFG', ccy: 'CAD', match: ['s&p global canada manufacturing', 'pmi del sector manufacturero de canada'], avoid: ['final'] },
  { id: 'CAD_TRADE', ccy: 'CAD', match: ['trade balance', 'balanza comercial'], avoid: [] },
  { id: 'CAD_RETAIL', ccy: 'CAD', match: ['retail sales', 'ventas minoristas'], avoid: [] },
  { id: 'CAD_GDP', ccy: 'CAD', match: ['monthly gdp', 'gdp', 'pib mensual', 'pib'], avoid: ['final'] },

  // CHF - CPI (Deflation/SNB Trigger) + KOF + Procure.ch PMI (Mfg & Services) + Trade Balance
  { id: 'CHF_CPI', ccy: 'CHF', match: ['cpi', 'ipc'], avoid: [] },
  { id: 'CHF_KOF', ccy: 'CHF', match: ['kof economic barometer', 'kof indicator', 'barometro economico kof'], avoid: [] },
  { id: 'CHF_PROCURE', ccy: 'CHF', match: ['procure.ch manufacturing pmi', 'procure.ch services pmi', 'procure.ch pmi', 'pmi del sector manufacturero de procure.ch'], avoid: [] },
  { id: 'CHF_GDP_RETAIL', ccy: 'CHF', match: ['gdp', 'real retail sales', 'retail sales', 'trade balance', 'pib', 'ventas minoristas', 'balanza comercial'], avoid: [] },

  // CNH - China Catalysts Driving AUD, NZD & Global Commodities
  { id: 'CNH_PPI', ccy: 'CNH', match: ['ppi', 'producer price', 'ipp'], avoid: [] },
  { id: 'CNH_MFG_PMI', ccy: 'CNH', match: ['manufacturing pmi', 'caixin manufacturing pmi', 'pmi manufacturero'], avoid: ['services', 'composite', 'non-manufacturing'] },
  { id: 'CNH_GDP_IND', ccy: 'CNH', match: ['gdp', 'industrial production', 'pib', 'produccion industrial'], avoid: [] },
  { id: 'CNH_TRADE', ccy: 'CNH', match: ['trade balance', 'imports', 'exports', 'balanza comercial'], avoid: [] },
  { id: 'CNH_TSF', ccy: 'CNH', match: ['total social financing', 'aggregate financing', 'new yuan loans', 'loan prime rate'], avoid: [] }
];

const WHITELIST: Record<string, string[]> = {
  UNIVERSAL: [
    'interest rate decision', 'deposit facility rate', 'monetary policy statement', 'rate statement', 'fomc statement',
    'press conference', 'meeting minutes', 'summary of opinions', 'summary of deliberations', 'economic projections',
    'summary of economic projections', 'outlook report', 'jackson hole', 'autumn budget', 'autumn forecast statement', 'spring statement',
    'dot plot', 'monetary policy assessment', 'monetary policy report', 'mpc vote',
    'cash rate', 'overnight rate', 'policy rate', 'bank rate', 'loan prime rate',
    'tasas de interes', 'tipos de interes', 'politica monetaria', 'actas', 'rueda de prensa', 'proyecciones economicas',
    'manufacturing pmi', 'services pmi', 'non-manufacturing pmi',
    'pmi manufacturero', 'pmi de servicios', 'pmi no manufacturero'
  ],
  USD: ['ism', 'cpi', 'pce', 'ppi', 'unemployment rate', 'unemployment', 'nfp', 'nonfarm payrolls', 'non-farm payrolls', 'adp', 'average hourly earnings', 'employment cost index', 'eci', 'jobless claims', 'continuing jobless', 'jolts', 'retail sales', 'personal spending', 'personal income', 'building permits', 'permisos de construccion', 'trade balance', 'gdp', 'gdpnow', 'atlanta fed', 'cb consumer confidence', 'michigan', 'u-mich', 'crude oil inventories', 'eia crude oil', 'durable goods', 'bienes duraderos', 'new home sales', 'ventas de viviendas nuevas', 'existing home sales', 'ventas de viviendas de segunda mano', 'housing starts', 'inicios de construccion', 'industrial production', 'produccion industrial', 'philly fed', 'philadelphia fed', 'empire state', 'ny empire state', 'chicago pmi', 'challenger job cuts', 'factory orders', 'ipc', 'tasa de desempleo', 'balanza comercial', 'gasto personal'],
  CAD: ['ivey', 'cpi', 'median cpi', 'trimmed cpi', 'common cpi', 'ppi', 'ippi', 'ipp', 'rmpi', 'unemployment rate', 'unemployment', 'net employment change', 'employment change', 'average hourly wages', 'hourly wages', 'retail sales', 'trade balance', 'monthly gdp', 'gdp', 'boc business outlook', 'cfib', 'cb consumer survey', 'housing starts', 'inicios de construccion', 'building permits', 'permisos de construccion', 'manufacturing sales', 'ventas manufactureras', 'wholesale sales', 'raw materials price', 'industrial product price', 'current account', 'ipc', 'tasa de desempleo', 'desempleo', 'empleo', 'ventas minoristas', 'balanza comercial', 'pib'],
  EUR: ['hcob', 'cpi', 'hicp', 'ppi', 'negotiated wage', 'wage growth', 'unemployment', 'germany unemp', 'retail sales', 'industrial production', 'produccion industrial', 'trade balance', 'gdp', 'ifo', 'zew', 'consumer confidence', 'gfk', 'sentix', 'factory orders', 'pedidos de fabrica', 'german retail sales', 'current account', 'cuenta corriente', 'business climate', 'economic sentiment', 'ipc', 'tasa de desempleo', 'desempleo', 'ventas minoristas', 'balanza comercial', 'pib', 'confianza del consumidor', 'clima empresarial'],
  CHF: ['procure', 'svme', 'cpi', 'ppi', 'unemp', 'unemployment', 'retail sales', 'trade balance', 'gdp', 'kof', 'seco', 'consumer sentiment', 'sight deposits', 'depositos a la vista', 'snb sight', 'foreign exchange reserves', 'reservas de divisas', 'producer and import prices', 'snb quarterly bulletin', 'zew expectations', 'ipc', 'tasa de desempleo', 'desempleo', 'ventas minoristas', 'balanza comercial', 'pib'],
  GBP: ['cpi', 'ppi', 'average earnings', 'unemployment rate', 'unemployment', 'claimant count', 'employment change', 'labour productivity', 'labor productivity', 'industrial production', 'manufacturing production', 'retail sales', 'trade balance', 'goods trade balance', 'monthly gdp', 'gdp', 'gfk', 'brc retail sales', 'halifax house', 'nationwide hpi', 'construction pmi', 'cbi industrial', 'cbi distributive', 'rics house', 'public sector net borrowing', 'business investment', 'mortgage approvals', 'ipc', 'tasa de desempleo', 'desempleo', 'ventas minoristas', 'balanza comercial', 'pib'],
  JPY: ['jibun', 'tokyo cpi', 'national cpi', 'boj core cpi', 'boj cpi', 'ppi', 'cgpi', 'corporate goods price', 'unemployment rate', 'unemployment', 'cash earnings', 'wage income', 'household spending', 'retail sales', 'industrial production', 'trade balance', 'gdp', 'jcer', 'tankan', 'consumer survey', 'household confidence', 'consumer confidence', 'machinery orders', 'core machinery orders', 'pedidos de maquinaria', 'capital spending', 'current account', 'cuenta corriente', 'tertiary industry', 'services ppi', 'sppi', 'service ppi', 'housing starts', 'ipc', 'tasa de desempleo', 'desempleo', 'ventas minoristas', 'balanza comercial', 'pib', 'gasto de los hogares'],
  AUD: ['judo', 'cpi', 'trimmed mean', 'weighted mean', 'monthly cpi indicator', 'mi inflation', 'ppi', 'wage price index', 'wpi', 'unemployment rate', 'unemployment', 'employment change', 'household spending', 'retail sales', 'trade balance', 'gdp', 'westpac', 'nab', 'building approvals', 'aprobaciones de construccion', 'private capital expenditure', 'capex', 'private sector credit', 'company gross operating profits', 'home loans', 'anz job advertisements', 'job ads', 'melbourne institute', 'ipc', 'tasa de desempleo', 'desempleo', 'empleo', 'ventas minoristas', 'balanza comercial', 'pib'],
  NZD: ['busnz', 'business nz', 'businessnz', 'performance of services', 'psi', 'cpi', 'food price', 'fpi', 'inflation expectations', 'ppi', 'unemployment rate', 'unemployment', 'employment change', 'labor cost', 'labour cost', 'mei jobs', 'filled jobs', 'electronic card', 'card transactions', 'card retail', 'retail sales', 'trade balance', 'gdp', 'anz', 'westpac', 'gdt', 'globaldairytrade', 'global dairy trade', 'building consents', 'permisos de construccion', 'anz commodity price', 'current account', 'cuenta corriente', 'business confidence', 'consumer confidence', 'nzier', 'overseas trade', 'ipc', 'tasa de desempleo', 'desempleo', 'balanza comercial', 'pib'],
  CNH: ['lpr', 'cpi', 'ppi', 'gdp', 'caixin', 'manufacturing pmi', 'industrial production', 'retail sales', 'trade balance', 'exports', 'imports', 'tsf', 'total social financing', 'new yuan loans', 'new loans', 'aggregate financing', 'fixed asset investment', 'inversion en activos fijos', 'house prices', 'unemployment rate', 'services pmi', 'caixin services', 'non-manufacturing pmi', 'foreign direct investment', 'fdi', 'ipc', 'balanza comercial', 'pib']
};

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH'];

const APPROVED_PAIRS = [
  'EURUSD', 'GBPUSD', 'AUDUSD', 'NZDUSD', 'USDCAD', 'USDCHF', 'USDJPY',
  'EURGBP', 'EURAUD', 'EURNZD', 'EURCAD', 'EURCHF', 'EURJPY',
  'GBPAUD', 'GBPNZD', 'GBPCAD', 'GBPCHF', 'GBPJPY',
  'AUDNZD', 'AUDCAD', 'AUDCHF', 'AUDJPY',
  'NZDCAD', 'NZDCHF', 'NZDJPY',
  'CADCHF', 'CADJPY', 'CHFJPY',
  'USDCNH', 'EURCNH'
];

function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCoreRuleId(ccy: string, eventName: string): string | null {
  const normEvent = normalizeText(eventName);
  const matchingRules = CORE_INDICATOR_RULES.filter(r => r.ccy === ccy);

  for (const rule of matchingRules) {
    const hasMatch = rule.match.some(m => normEvent.includes(normalizeText(m)));
    if (hasMatch) {
      const hasAvoid = rule.avoid.some(a => normEvent.includes(normalizeText(a)));
      if (!hasAvoid) {
        return rule.id;
      }
    }
  }
  return null;
}

const PERIPHERAL_EUR_CODES = new Set([
  'IT', 'ES', 'FR', 'NL', 'BE', 'AT', 'PT', 'GR', 'IE', 'FI', 'SK', 'SI', 'LU', 'EE', 'LV', 'LT', 'MT', 'CY'
]);

function isWhitelisted(ccy: string, eventName: string, rawCountry?: string): boolean {
  if (!eventName) return false;
  if (!CURRENCIES.includes(ccy) && ccy !== 'CNY' && ccy !== 'CN') return false;
  const lower = normalizeText(eventName);

  const blacklist = [
    // Energy noise (EIA Crude Oil Inventories kept as CAD/Oil catalyst per Macro CEF.pdf p. 44)
    'opec', 'gasoline inventories', 'distillate stocks', 'cushing crude', 'baker hughes',
    // Sovereign Debt, Bond, Note & Bill Auctions
    'auction', 'bill auction', 'note auction', 'bond auction', 'oat', 'bund', 'btp', 'gilt', 'jgb',
    'subasta', 'obligacion', 'bonos', 'letras',
    // Car Registrations, Housing & Construction Noise (Building Permits KEPT for USD per Classes 12-13)
    'car registration', 'car registrations', 'auto sales', 'matriculaciones',
    'housing starts', 'building approvals', 'building consents',
    'home sales', 'halifax', 'nationwide', 'nahb', 'construction pmi',
    // Fiscal, Positioning & Lagging Secondary Releases (UK Autumn Budget / Spring Statement kept per Class 54)
    'budget balance', 'federal budget', 'treasury budget', 'public sector net borrowing', 'current account', 'tic net', 'foreign securities',
    'cftc', 'speculative net', 'factory orders', 'machine orders', 'wholesale sales',
    'manufacturing sales', 'business inventories', 'capacity utilization',
    'redbook', 'consumer credit',
    // Redundant Final Revisions & Sub-Lines (4-week Jobless Claims & Continuing Claims KEPT per Class 15; Participation Rate blocked per Class 52)
    'final', 'participation rate', 'tasa de participacion',
    'composite pmi', 'pmi compuesto', 'unadjusted', 'n s a',
    'full employment change', 'full time employment', 'part time employment',
    'u6', 'underemployment', 'youth unemployment', 'large retailers',
    'michigan current conditions', 'michigan consumer expectations',
    'michigan 1 year', 'michigan 5 year', 'michigan inflation expectations',
    'export price', 'import price',
    'private nonfarm payrolls', 'manufacturing payrolls', 'government payrolls',
    // Minor Regional Surveys & Calendar Non-Events
    'fed regional', 'dallas fed', 'richmond fed', 'kansas city fed', 'chicago fed',
    'buba', 'bank holiday', 'daylight saving'
  ];
  if (blacklist.some(term => lower.includes(normalizeText(term)))) return false;

  // Class 05 & 11: For USD, ignore S&P Global Manufacturing/Services PMIs (keep ISM Manufacturing & ISM Services)
  if (ccy === 'USD' && (lower.includes('s p global') || lower.includes('sp global'))) {
    return false;
  }

  // EUR Regional Noise Filter (Keep Eurozone aggregate & Germany; block peripheral & French secondary prints)
  if (ccy === 'EUR') {
    const regionalNoise = ['italy', 'italian', 'spain', 'spanish', 'france', 'french', 'francia', 'belgium', 'austria', 'greece', 'portugal', 'dutch', 'netherlands'];
    const isAllowedSpeech = lower.includes('lagarde') || lower.includes('schnabel') || lower.includes('lane') || lower.includes('nagel') || lower.includes('villeroy') || lower.includes('knot') || lower.includes('panetta') || lower.includes('escriva') || lower.includes('de cos');
    const isCoreMacro = lower.includes('euro zone') || lower.includes('eurozone') || lower.includes('german') || lower.includes('germany') || lower.includes('ifo') || lower.includes('zew');
    const rawUpper = String(rawCountry || '').trim().toUpperCase();
    if (rawUpper && PERIPHERAL_EUR_CODES.has(rawUpper) && !isAllowedSpeech && !isCoreMacro) {
      return false;
    }
    if (regionalNoise.some(term => lower.includes(term)) && !isAllowedSpeech && !isCoreMacro) {
      return false;
    }
  }

  // Central Bank & Executive Speakers Filter ("Los Ruidosos" vs "Los Monolitos" - Macro CEF.pdf pp. 59-61)
  if (lower.includes('speaks') || lower.includes('speech') || lower.includes('testimony') || lower.includes('discurso')) {
    if (ccy === 'USD') return true; // Includes Fed voters/regionals & US President
    if (ccy === 'EUR') {
      const ecbVips = ['lagarde', 'schnabel', 'lane', 'nagel', 'villeroy', 'knot', 'panetta', 'escriva', 'de cos', 'president'];
      return ecbVips.some(name => lower.includes(name));
    }
    if (ccy === 'GBP') {
      const boeVips = ['bailey', 'pill', 'mann', 'dhingra', 'greene', 'taylor', 'ramsden', 'governor', 'mpc member'];
      return boeVips.some(name => lower.includes(name));
    }
    if (ccy === 'CAD') return lower.includes('macklem') || lower.includes('rogers') || lower.includes('governor');
    if (ccy === 'AUD') return lower.includes('bullock') || lower.includes('governor');
    if (ccy === 'NZD') return lower.includes('breman') || lower.includes('orr') || lower.includes('conway') || lower.includes('governor');
    if (ccy === 'JPY') return lower.includes('ueda') || lower.includes('governor');
    if (ccy === 'CHF') return lower.includes('schlegel') || lower.includes('president') || lower.includes('chairman');
    return false;
  }

  const coreRuleId = getCoreRuleId(ccy, eventName);
  if (coreRuleId) return true;

  if (WHITELIST.UNIVERSAL.some(term => lower.includes(normalizeText(term)))) return true;

  const targetCcy = (ccy === 'CNY' || ccy === 'CN') ? 'CNH' : ccy;
  const terms = WHITELIST[targetCcy] || [];
  return terms.some(term => lower.includes(normalizeText(term)));
}

function getCategorySentimentTitle(ccy: string, eventName: string, isEs: boolean): string {
  const norm = normalizeText(eventName);

  // ISM sub-components (Macro CEF.pdf p. 9): Prices -> Inflation, Employment -> Labor
  if (norm.includes('ism') && (norm.includes('prices') || norm.includes('precios'))) {
    return isEs ? `Inflación y Presión de Precios (${ccy})` : `Inflation & Price Pressures (${ccy})`;
  }
  if (norm.includes('ism') && (norm.includes('employment') || norm.includes('empleo'))) {
    return isEs ? `Mercado Laboral y Salarios (${ccy})` : `Labor Market & Employment (${ccy})`;
  }
  if (norm.includes('crude oil') || norm.includes('eia crude') || norm.includes('petroleo crudo')) {
    return isEs ? `Energía y Petróleo — Evaluar en Oil/CAD (No USD)` : `Energy & Crude Oil — Score in Oil/CAD (Not USD)`;
  }
  if (norm.includes('adp')) {
    return isEs ? `ADP ("La Ruleta" — Solo Extremos/L.E.) (${ccy})` : `ADP ("Roulette" — Extreme/L.E. Only) (${ccy})`;
  }
  if (norm.includes('building permits') || norm.includes('permisos de construccion')) {
    return isEs ? `Permisos de Construcción — Adelantado (${ccy})` : `Building Permits — Leading (${ccy})`;
  }
  if (
    norm.includes('durable goods') || norm.includes('bienes duraderos') ||
    norm.includes('factory orders') || norm.includes('pedidos de fabrica') ||
    norm.includes('machinery orders') || norm.includes('pedidos de maquinaria') ||
    norm.includes('industrial production') || norm.includes('produccion industrial') ||
    norm.includes('manufacturing sales') || norm.includes('capex') ||
    norm.includes('capital expenditure') || norm.includes('fixed asset investment') ||
    norm.includes('philly fed') || norm.includes('empire state')
  ) {
    return isEs ? `Manufactura y Bienes Duraderos (${ccy})` : `Manufacturing & Durable Goods (${ccy})`;
  }
  if (
    norm.includes('new home sales') || norm.includes('existing home sales') ||
    norm.includes('housing starts') || norm.includes('building approvals') ||
    norm.includes('building consents') || norm.includes('halifax house') ||
    norm.includes('nationwide hpi') || norm.includes('rics house') ||
    norm.includes('mortgage approvals') || norm.includes('home loans') ||
    norm.includes('house prices')
  ) {
    return isEs ? `Vivienda y Construcción (${ccy})` : `Housing & Construction (${ccy})`;
  }

  if (norm.includes('pmi') || norm.includes('manufacturing') || norm.includes('services') || norm.includes('manufacturero') || norm.includes('servicios') || norm.includes('ifo') || norm.includes('zew') || norm.includes('kof') || norm.includes('tankan') || norm.includes('industry') || norm.includes('industria')) {
    return isEs ? `Actividad Económica y PMI (${ccy})` : `Economic Activity & PMIs (${ccy})`;
  }
  if (norm.includes('cpi') || norm.includes('pce') || norm.includes('ipc') || norm.includes('inflation') || norm.includes('inflacion') || norm.includes('ppi') || norm.includes('ipp') || norm.includes('price') || norm.includes('precios') || norm.includes('hicp')) {
    return isEs ? `Inflación y Presión de Precios (${ccy})` : `Inflation & Price Pressures (${ccy})`;
  }
  if (norm.includes('employment') || norm.includes('payroll') || norm.includes('unemployment') || norm.includes('desempleo') || norm.includes('empleo') || norm.includes('claimant') || norm.includes('jobs') || norm.includes('jobless') || norm.includes('claims') || norm.includes('solicitudes de desempleo') || norm.includes('jolts') || norm.includes('adp') || norm.includes('nominas') || norm.includes('earnings') || norm.includes('wages') || norm.includes('salarial')) {
    return isEs ? `Mercado Laboral y Salarios (${ccy})` : `Labor Market & Employment (${ccy})`;
  }
  if (norm.includes('retail sales') || norm.includes('ventas minoristas') || norm.includes('card transactions') || norm.includes('household spending') || norm.includes('gasto de los hogares') || norm.includes('retail') || norm.includes('ventas') || norm.includes('sales') || norm.includes('consumer') || norm.includes('consumidor') || norm.includes('spending') || norm.includes('gasto') || norm.includes('card') || norm.includes('tarjeta')) {
    return isEs ? `Ventas Minoristas y Consumo (${ccy})` : `Consumer Spending & Retail (${ccy})`;
  }
  if (norm.includes('trade balance') || norm.includes('goods trade') || norm.includes('exports') || norm.includes('imports') || norm.includes('balanza comercial') || norm.includes('exportaciones') || norm.includes('importaciones')) {
    return isEs ? `Balanza Comercial y Cuenta Corriente (${ccy})` : `Trade Balance & Current Account (${ccy})`;
  }
  if (norm.includes('rate') || norm.includes('tasa') || norm.includes('tipos') || norm.includes('central bank') || norm.includes('banco central') || norm.includes('interest') || norm.includes('interes') || norm.includes('policy') || norm.includes('politica') || norm.includes('speaks') || norm.includes('speech') || norm.includes('testimony') || norm.includes('discurso') || norm.includes('minutes') || norm.includes('actas') || norm.includes('deliberations') || norm.includes('summary of opinions') || norm.includes('outlook report') || norm.includes('mpc') || norm.includes('jackson hole') || norm.includes('dot plot') || norm.includes('lpr')) {
    return isEs ? `Decisión de Tasas y Política (${ccy})` : `Rate Decision & Policy (${ccy})`;
  }
  if (norm.includes('confidence') || norm.includes('confianza') || norm.includes('sentiment') || norm.includes('sentimiento') || norm.includes('optimism') || norm.includes('optimismo') || norm.includes('barometer') || norm.includes('barometro')) {
    return isEs ? `Confianza Empresarial / Consumidor (${ccy})` : `Business / Consumer Confidence (${ccy})`;
  }
  if (norm.includes('gdp') || norm.includes('pib') || norm.includes('growth') || norm.includes('crecimiento')) {
    return isEs ? `Crecimiento del PIB (${ccy})` : `GDP & Economic Growth (${ccy})`;
  }
  return isEs ? `Indicadores Generales (${ccy})` : `General Indicators (${ccy})`;
}

function getSmartGroupTitle(ccy: string, events: MacroEvent[], isEs: boolean): string {
  if (events.length === 1) {
    return `${translateMacroEvent(events[0].event, isEs ? 'es' : 'en')} (${ccy})`;
  }
  const baseCategory = getCategorySentimentTitle(ccy, events[0].event, isEs);
  const coreEvent = events.find(e => e.isCore);
  if (coreEvent) {
    const localizedCoreName = translateMacroEvent(coreEvent.event, isEs ? 'es' : 'en');
    return `${localizedCoreName} + ${isEs ? 'Bloque de Datos' : 'Data Block'} (${ccy})`;
  }
  return `${baseCategory} [${events.length} ${isEs ? 'indicadores' : 'indicators'}]`;
}

function formatDayLabel(dayKey: string, isEs: boolean): string {
  if (!dayKey) return '';
  const parts = dayKey.split(',');
  if (parts.length >= 2) {
    const rawDay = parts[0].trim().toUpperCase();
    const dateRest = parts.slice(1).join(',').trim();

    const enToEs: Record<string, string> = {
      SUNDAY: 'DOMINGO', MONDAY: 'LUNES', TUESDAY: 'MARTES',
      WEDNESDAY: 'MIÉRCOLES', THURSDAY: 'JUEVES', FRIDAY: 'VIERNES', SATURDAY: 'SÁBADO'
    };
    const esToEn: Record<string, string> = {
      DOMINGO: 'SUNDAY', LUNES: 'MONDAY', MARTES: 'TUESDAY',
      'MIÉRCOLES': 'WEDNESDAY', MIERCOLES: 'WEDNESDAY', JUEVES: 'THURSDAY', VIERNES: 'FRIDAY', 'SÁBADO': 'SATURDAY', SABADO: 'SATURDAY'
    };

    if (isEs) {
      const dayEs = enToEs[rawDay] || rawDay;
      return `${dayEs}, ${dateRest}`;
    } else {
      const dayEn = esToEn[rawDay] || rawDay;
      return `${dayEn}, ${dateRest}`;
    }
  }
  return dayKey;
}

interface CanonicalDayBlock {
  day: string;
  events: MacroEvent[];
  smartTitle: string;
  summaryText: string;
  categoryId: string;
  ccy: string;
}

function sortCalendarDayKeys(keys: string[]): string[] {
  const getDayRank = (dayKey: string): number => {
    const raw = String(dayKey || '').trim();
    const parsedTime = Date.parse(raw.replace(/^[A-Za-zÁÉÍÓÚÑáéíóúñ]+,\s*/, ''));
    if (!Number.isNaN(parsedTime) && parsedTime > 946684800000) {
      return parsedTime;
    }
    const norm = raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (norm.includes('sunday') || norm.includes('domingo')) return 0;
    if (norm.includes('monday') || norm.includes('lunes')) return 1;
    if (norm.includes('tuesday') || norm.includes('martes')) return 2;
    if (norm.includes('wednesday') || norm.includes('miercoles')) return 3;
    if (norm.includes('thursday') || norm.includes('jueves')) return 4;
    if (norm.includes('friday') || norm.includes('viernes')) return 5;
    if (norm.includes('saturday') || norm.includes('sabado')) return 6;
    return 7;
  };
  return [...keys].sort((a, b) => getDayRank(a) - getDayRank(b));
}

function buildCanonicalDayBlocks(
  daysData: Record<string, MacroEvent[]>,
  isEs: boolean
): Record<string, CanonicalDayBlock[]> {
  const result: Record<string, CanonicalDayBlock[]> = {};
  Object.keys(daysData || {}).forEach(day => {
    const rawEvents = daysData[day] || [];
    const events = rawEvents.filter(e => isWhitelisted(e.ccy, e.event));
    if (events.length === 0) return;

    const blocks: CanonicalDayBlock[] = [];
    const groupedMap = new Map<string, { ccy: string; scoreCcy: string; categoryKey: string; events: MacroEvent[] }>();

    events.forEach((item) => {
      // Use language-independent (EN) category key so toggling EN/ES never duplicates scores
      const currentCategory = getCategorySentimentTitle(item.ccy, item.event, false);
      const normEv = normalizeText(item.event);
      // Route EIA Crude Oil Inventories to CAD (Oil) instead of polluting USD macro score
      const scoreCcy =
        item.ccy === 'USD' && (normEv.includes('crude oil') || normEv.includes('eia crude'))
          ? 'CAD'
          : item.ccy;
      const groupKey = `${item.ccy}::${currentCategory}`;
      const existing = groupedMap.get(groupKey);
      if (existing) {
        existing.events.push(item);
      } else {
        groupedMap.set(groupKey, {
          ccy: item.ccy,
          scoreCcy,
          categoryKey: currentCategory,
          events: [item],
        });
      }
    });

    let blockIdx = 0;
    groupedMap.forEach((group) => {
      const smartTitle = getSmartGroupTitle(group.ccy, group.events, isEs);
      const summaryText = Array.from(new Set(group.events.map(e => e.event))).join(' / ');
      const categoryId = `${day}-${group.scoreCcy}-${group.categoryKey}-${blockIdx}`.replace(/[^a-zA-Z0-9]/g, '-');
      blocks.push({
        day,
        events: [...group.events],
        smartTitle,
        summaryText,
        categoryId,
        ccy: group.scoreCcy
      });
      blockIdx++;
    });

    if (blocks.length > 0) {
      result[day] = blocks;
    }
  });
  return result;
}

function reconcileCategoryScores(
  daysData: Record<string, MacroEvent[]>,
  rawScores?: Record<string, CategoryScore>
): Record<string, CategoryScore> {
  if (!rawScores || typeof rawScores !== 'object') return {};
  const dayBlocksMap = buildCanonicalDayBlocks(daysData, false);
  const allBlocks = Object.values(dayBlocksMap).flat();
  if (allBlocks.length === 0) return rawScores;

  const validBlockMap = new Map<string, CanonicalDayBlock>();
  allBlocks.forEach(b => validBlockMap.set(b.categoryId, b));

  const cleaned: Record<string, CategoryScore> = {};

  // Pass 1: Keep exact canonical matches with non-zero scores
  Object.entries(rawScores).forEach(([catId, entry]) => {
    if (entry && entry.score !== 0 && validBlockMap.has(catId)) {
      cleaned[catId] = entry;
    }
  });

  // Pass 2: Migrate legacy/cloned keys (e.g. old filtered blockIdx or ES-language keys)
  // to their matching unscored canonical block, dropping duplicates/orphans
  Object.entries(rawScores).forEach(([catId, entry]) => {
    if (!entry || entry.score === 0 || validBlockMap.has(catId)) return;
    const entrySummary = (entry.eventsSummary || '').trim().toLowerCase();
    const matched = allBlocks.find(b => {
      if (cleaned[b.categoryId]) return false;
      if (b.ccy !== entry.ccy) return false;
      const dayPrefix = `${b.day}-${b.ccy}-`.replace(/[^a-zA-Z0-9]/g, '-');
      if (!catId.startsWith(dayPrefix)) return false;
      const blockSummary = b.summaryText.trim().toLowerCase();
      return (
        entrySummary === blockSummary ||
        (entrySummary.length > 0 && (blockSummary.includes(entrySummary) || entrySummary.includes(blockSummary)))
      );
    });
    if (matched) {
      cleaned[matched.categoryId] = {
        ...entry,
        eventsSummary: matched.summaryText
      };
    }
  });

  return cleaned;
}

export const KairosMacroHub: React.FC<KairosMacroHubProps> = ({
  onReturnToHub,
  onOpenWeeklyScheme,
  language = 'en'
}) => {
  const isEs = language === 'es';

  // Persistence State
  const [globalState, setGlobalState] = useState<MacroHubState>(() => {
    try {
      const saved = localStorage.getItem('kairos_macro_engine_state_v16');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const rawDaysData = parsed.daysData || {};
          const repairedDaysData: Record<string, MacroEvent[]> = {};
          Object.keys(rawDaysData).forEach(day => {
            repairedDaysData[day] = (rawDaysData[day] || []).map((item: any) => {
              let cleanTime = item.time || "—";
              if (typeof cleanTime === 'string' && (cleanTime.includes("1899") || cleanTime.includes("1900"))) {
                const timeMatch = cleanTime.match(/\b(\d{1,2}:\d{2})(:\d{2})?\b/);
                if (timeMatch) cleanTime = timeMatch[1];
                else cleanTime = "—";
              }
              const ruleId = getCoreRuleId(item.ccy, item.event);
              return { ...item, time: cleanTime, coreRuleId: ruleId, isCore: Boolean(ruleId) };
            });
          });

          return {
            daysData: repairedDaysData,
            categoryScores: reconcileCategoryScores(repairedDaysData, parsed.categoryScores),
            matrixEvents: parsed.matrixEvents || {},
            matrixTotals: parsed.matrixTotals || {},
            matrixPrev: Object.fromEntries(
              ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH', 'VIX', 'Oil', 'Gold'].map((k) => [
                k,
                typeof parsed.matrixPrev?.[k] === 'number' ? parsed.matrixPrev[k] : 0,
              ])
            ),
            matrixPrevBreakdown: Object.fromEntries(
              ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH', 'VIX', 'Oil', 'Gold'].map((k) => [
                k,
                Array.isArray(parsed.matrixPrevBreakdown?.[k]) ? parsed.matrixPrevBreakdown[k] : [],
              ])
            ),
            intermarketScores: Object.fromEntries(
              ['VIX', 'Oil', 'Gold'].map((k) => [
                k,
                typeof parsed.intermarketScores?.[k] === 'number' ? parsed.intermarketScores[k] : 0,
              ])
            ),
            dailyNotes: parsed.dailyNotes || {}
          };
        }
      }
    } catch (e) {
      console.error(e);
    }
    return {
      daysData: {},
      categoryScores: {},
      matrixEvents: { USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0, VIX: 0, Oil: 0, Gold: 0 },
      matrixTotals: { USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0, VIX: 0, Oil: 0, Gold: 0 },
      matrixPrev: { USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0, VIX: 0, Oil: 0, Gold: 0 },
      matrixPrevBreakdown: { USD: [], EUR: [], GBP: [], JPY: [], CAD: [], AUD: [], NZD: [], CHF: [], CNH: [], VIX: [], Oil: [], Gold: [] },
      intermarketScores: { VIX: 0, Oil: 0, Gold: 0 },
      dailyNotes: {}
    };
  });

  const [activeCurrencyFilter, setActiveCurrencyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isDivergenceExpanded, setIsDivergenceExpanded] = useState<boolean>(false);
  const [divergenceDirectionFilter, setDivergenceDirectionFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [divergenceMinDiff, setDivergenceMinDiff] = useState<number>(3);
  const [divergenceCurrencyFilter, setDivergenceCurrencyFilter] = useState<string>('ALL');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    confirmStyle?: 'danger' | 'warning' | 'primary';
    onConfirm: () => void;
  } | null>(null);

  const [toast, setToast] = useState<{
    id: number;
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);
  const [copiedReportText, setCopiedReportText] = useState<boolean>(false);
  const [isSyncingCalendar, setIsSyncingCalendar] = useState<boolean>(false);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState<boolean>(false);
  const [rawPasteText, setRawPasteText] = useState<string>('');
  const [sessionStatus, setSessionStatus] = useState<TradingSessionStatus>(() =>
    getActiveTradingSession()
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setSessionStatus(getActiveTradingSession());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast(prev => (prev?.id === id ? null : prev));
    }, 4000);
  };

  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmStyle: 'danger' | 'warning' | 'primary' = 'primary',
    confirmText?: string,
    cancelText?: string
  ) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      confirmStyle,
      confirmText: confirmText || (isEs ? 'Confirmar' : 'Confirm'),
      cancelText: cancelText || (isEs ? 'Cancelar' : 'Cancel'),
      onConfirm: () => {
        setConfirmModal(null);
        onConfirm();
      }
    });
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const reportIframeRef = useRef<HTMLIFrameElement>(null);

  // Sync state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('kairos_macro_engine_state_v16', JSON.stringify(globalState));
    } catch (err) {
      console.error('Storage sync error:', err);
    }
  }, [globalState]);

  // Canonical, filter-independent & language-independent event blocks
  const canonicalDayBlocks = useMemo(
    () => buildCanonicalDayBlocks(globalState.daysData, isEs),
    [globalState.daysData, isEs]
  );

  // Compute live matrix events & totals
  const computedMatrix = useMemo(() => {
    const events: Record<string, number> = {
      USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0
    };

    const allCanonicalBlocks = Object.values(canonicalDayBlocks).flat();
    if (allCanonicalBlocks.length > 0) {
      allCanonicalBlocks.forEach(block => {
        const entry = globalState.categoryScores[block.categoryId];
        if (entry && entry.ccy && events[entry.ccy] !== undefined) {
          const tier = classifyCefDataTier(`${entry.title || ''} ${entry.eventsSummary || ''}`, block.categoryId);
          events[entry.ccy] += computeWeightedEventScore(entry.score, tier, 'current', 'abundance');
        }
      });
    } else {
      Object.entries(globalState.categoryScores).forEach(([catId, entry]: [string, CategoryScore]) => {
        if (entry && entry.ccy && events[entry.ccy] !== undefined) {
          const tier = classifyCefDataTier(`${entry.title || ''} ${entry.eventsSummary || ''}`, catId);
          events[entry.ccy] += computeWeightedEventScore(entry.score, tier, 'current', 'abundance');
        }
      });
    }

    const totals: Record<string, number> = {};
    CURRENCIES.forEach(ccy => {
      events[ccy] = parseFloat((events[ccy] || 0).toFixed(1));
      const prev = globalState.matrixPrev[ccy] !== undefined ? globalState.matrixPrev[ccy] : 0;
      const ev = events[ccy] || 0;
      totals[ccy] = parseFloat((prev + ev).toFixed(1));
    });

    ['VIX', 'Oil', 'Gold'].forEach(asset => {
      const prev = globalState.matrixPrev[asset] !== undefined ? globalState.matrixPrev[asset] : 0;
      const rating = globalState.intermarketScores[asset] || 0;
      totals[asset] = prev + rating;
    });

    return { events, totals };
  }, [canonicalDayBlocks, globalState.categoryScores, globalState.matrixPrev, globalState.intermarketScores]);

  // Evaluated events helper
  const getCurrencyEvaluatedEventsList = (ccy: string): PrevBreakdownItem[] => {
    const list: PrevBreakdownItem[] = [];
    if (['VIX', 'Oil', 'Gold'].includes(ccy)) {
      const score = globalState.intermarketScores[ccy] || 0;
      if (score !== 0) {
        list.push({
          label: isEs ? `Evaluación de ${ccy}` : `${ccy} Assessment`,
          score
        });
      }
      return list;
    }

    const allCanonicalBlocks = Object.values(canonicalDayBlocks).flat();
    if (allCanonicalBlocks.length > 0) {
      allCanonicalBlocks.forEach(block => {
        if (block.ccy !== ccy) return;
        const entry = globalState.categoryScores?.[block.categoryId];
        if (entry && entry.score !== 0) {
          const rawLabel = block.summaryText || entry.eventsSummary || entry.title || '';
          const cleanName = rawLabel
            .replace(new RegExp(`^${ccy}\\s*-\\s*`, 'i'), '')
            .replace(new RegExp(`\\s*\\(${ccy}\\)$`, 'i'), '')
            .trim();
          const localizedLabel = translateMacroEvent(cleanName, language);
          list.push({
            label: localizedLabel || (isEs ? 'Evento evaluado' : 'Evaluated event'),
            score: entry.score
          });
        }
      });
      return list;
    }

    Object.values(globalState.categoryScores || {}).forEach(entry => {
      if (entry && entry.ccy === ccy && entry.score !== 0) {
        const rawLabel = entry.eventsSummary || entry.title || '';
        const cleanName = rawLabel
          .replace(new RegExp(`^${ccy}\\s*-\\s*`, 'i'), '')
          .replace(new RegExp(`\\s*\\(${ccy}\\)$`, 'i'), '')
          .trim();
        const localizedLabel = translateMacroEvent(cleanName, language);
        list.push({
          label: localizedLabel || (isEs ? 'Evento evaluado' : 'Evaluated event'),
          score: entry.score
        });
      }
    });
    return list;
  };

  const getFullCurrencyBreakdownGrouped = (ccy: string) => {
    const rawPrevList = globalState.matrixPrevBreakdown?.[ccy] || [];
    const prevList = rawPrevList.map(item => ({
      ...item,
      label: translateMacroEvent(item.label, language)
    }));
    const prevTotal = globalState.matrixPrev?.[ccy] !== undefined ? globalState.matrixPrev[ccy] : 0;
    const currList = getCurrencyEvaluatedEventsList(ccy);

    return { prevList, prevTotal, currList };
  };

  // Divergence Calculation
  const divergences = useMemo(() => {
    const results: Array<{
      pair: string;
      actionBadge: string;
      direction: 'BUY' | 'SELL';
      strong: string;
      weak: string;
      strongScore: number;
      weakScore: number;
      diff: number;
    }> = [];

    for (let i = 0; i < CURRENCIES.length; i++) {
      for (let j = 0; j < CURRENCIES.length; j++) {
        if (i === j) continue;
        const c1 = CURRENCIES[i];
        const c2 = CURRENCIES[j];
        const s1 = computedMatrix.totals[c1] || 0;
        const s2 = computedMatrix.totals[c2] || 0;
        const diff = parseFloat((s1 - s2).toFixed(1));

        if (diff >= 3) {
          const strong = c1;
          const weak = c2;
          let base = '';
          let quote = '';
          let actionText = '';
          let direction: 'BUY' | 'SELL' = 'BUY';

          const pairCandidate = `${strong}${weak}`;
          const reverseCandidate = `${weak}${strong}`;

          if (!APPROVED_PAIRS.includes(pairCandidate)) {
            if (APPROVED_PAIRS.includes(reverseCandidate)) {
              base = weak;
              quote = strong;
              direction = 'SELL';
              actionText = isEs ? `VENTA ${base}/${quote}` : `SELL ${base}/${quote}`;
            } else {
              base = strong;
              quote = weak;
              direction = 'BUY';
              actionText = isEs ? `COMPRA ${base}/${quote}` : `BUY ${base}/${quote}`;
            }
          } else {
            base = strong;
            quote = weak;
            direction = 'BUY';
            actionText = isEs ? `COMPRA ${base}/${quote}` : `BUY ${base}/${quote}`;
          }

          results.push({
            pair: `${base}/${quote}`,
            actionBadge: actionText,
            direction,
            strong,
            weak,
            strongScore: computedMatrix.totals[strong] || 0,
            weakScore: computedMatrix.totals[weak] || 0,
            diff
          });
        }
      }
    }

    results.sort((a, b) => (b.diff - a.diff) || (b.strongScore - a.strongScore));
    return results;
  }, [computedMatrix.totals, isEs]);

  const divergenceFilterStats = useMemo(() => {
    const byCurrencyAndSpread = divergences.filter(d => {
      const matchesCcy = divergenceCurrencyFilter === 'ALL' || d.strong === divergenceCurrencyFilter || d.weak === divergenceCurrencyFilter;
      return matchesCcy && d.diff >= divergenceMinDiff;
    });

    const byCurrencyAndDir = divergences.filter(d => {
      const matchesCcy = divergenceCurrencyFilter === 'ALL' || d.strong === divergenceCurrencyFilter || d.weak === divergenceCurrencyFilter;
      const matchesDir = divergenceDirectionFilter === 'ALL' || d.direction === divergenceDirectionFilter;
      return matchesCcy && matchesDir;
    });

    const currencyCounts: Record<string, number> = {};
    CURRENCIES.forEach(ccy => {
      currencyCounts[ccy] = divergences.filter(d =>
        (d.strong === ccy || d.weak === ccy) &&
        (divergenceDirectionFilter === 'ALL' || d.direction === divergenceDirectionFilter) &&
        d.diff >= divergenceMinDiff
      ).length;
    });

    const filtered = byCurrencyAndSpread.filter(
      d => divergenceDirectionFilter === 'ALL' || d.direction === divergenceDirectionFilter
    );

    return {
      filtered,
      allDirCount: byCurrencyAndSpread.length,
      buyCount: byCurrencyAndSpread.filter(d => d.direction === 'BUY').length,
      sellCount: byCurrencyAndSpread.filter(d => d.direction === 'SELL').length,
      tierCounts: {
        3: byCurrencyAndDir.filter(d => d.diff >= 3).length,
        4: byCurrencyAndDir.filter(d => d.diff >= 4).length,
        5: byCurrencyAndDir.filter(d => d.diff >= 5).length,
        6: byCurrencyAndDir.filter(d => d.diff >= 6).length
      },
      currencyCounts
    };
  }, [divergences, divergenceDirectionFilter, divergenceMinDiff, divergenceCurrencyFilter]);

  const hasActiveDivergenceFilters =
    divergenceDirectionFilter !== 'ALL' ||
    divergenceMinDiff !== 3 ||
    divergenceCurrencyFilter !== 'ALL';

  const resetDivergenceFilters = () => {
    setDivergenceDirectionFilter('ALL');
    setDivergenceMinDiff(3);
    setDivergenceCurrencyFilter('ALL');
  };

  // Handlers for Score Buttons
  const setCategoryScore = (categoryId: string, ccy: string, scoreVal: number, title: string, eventsSummary: string) => {
    setGlobalState(prev => {
      const nextScores = { ...prev.categoryScores };
      if (scoreVal === 0) {
        delete nextScores[categoryId];
      } else {
        nextScores[categoryId] = {
          ccy,
          score: scoreVal,
          title,
          eventsSummary
        };
      }
      return {
        ...prev,
        categoryScores: nextScores
      };
    });
  };

  const setIntermarketScore = (asset: string, scoreVal: number) => {
    setGlobalState(prev => ({
      ...prev,
      intermarketScores: {
        ...prev.intermarketScores,
        [asset]: scoreVal
      }
    }));
  };

  const updatePrevMatrix = (asset: string, val: string) => {
    const num = parseFloat(val) || 0;
    setGlobalState(prev => ({
      ...prev,
      matrixPrev: {
        ...prev.matrixPrev,
        [asset]: num
      }
    }));
  };

  const updateDailyNote = (day: string, note: string) => {
    setGlobalState(prev => ({
      ...prev,
      dailyNotes: {
        ...prev.dailyNotes,
        [day]: note
      }
    }));
  };

  // Lock Current as Previous Week
  const lockCurrentAsPreviousWeek = () => {
    const hasCategoryScores = Object.values(globalState.categoryScores || {}).some(entry => entry && entry.score !== 0);
    const hasIntermarket = Object.values(globalState.intermarketScores || {}).some(v => v !== 0);
    const hasDaysData = Object.values(globalState.daysData || {}).some(events => Array.isArray(events) && events.length > 0);
    const hasMatrixEvents = Object.values(computedMatrix.events || {}).some(v => v !== 0);

    if (!hasCategoryScores && !hasIntermarket && !hasDaysData && !hasMatrixEvents) {
      showToast(
        isEs
          ? '⚠️ No hay eventos ni puntajes para fijar. Puntúa algún evento (+2, +1, -1, -2) o carga un calendario primero.'
          : '⚠️ No scored events to lock. Score some events (+2, +1, -1, -2) or load a calendar first.',
        'error'
      );
      return;
    }

    const title = isEs ? 'Fijar como Semana Previa' : 'Lock as Prior Week';
    const msg = isEs
      ? '¿Fijar esta semana como "Semana Previa"?\n\nGuardará tus puntajes actuales como base de la matriz y limpiará el calendario para que cargues la nueva semana.'
      : 'Lock this week as "Prior Week"?\n\nThis saves your current scores as the matrix baseline and clears the calendar for the new week.';

    showConfirm(
      title,
      msg,
      () => {
        const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH', 'VIX', 'Oil', 'Gold'];
        const newPrevBreakdown: Record<string, PrevBreakdownItem[]> = {};
        const newPrevTotals: Record<string, number> = {};

        currencies.forEach(ccy => {
          const eventsList = getCurrencyEvaluatedEventsList(ccy);
          newPrevBreakdown[ccy] = eventsList;
          newPrevTotals[ccy] = ['VIX', 'Oil', 'Gold'].includes(ccy)
            ? eventsList.reduce((acc, item) => acc + item.score, 0)
            : parseFloat((computedMatrix.events[ccy] || 0).toFixed(1));
        });

        setGlobalState(prev => ({
          ...prev,
          matrixPrev: newPrevTotals,
          matrixPrevBreakdown: newPrevBreakdown,
          intermarketScores: { VIX: 0, Oil: 0, Gold: 0 },
          daysData: {},
          categoryScores: {},
          dailyNotes: {}
        }));

        showToast(
          isEs
            ? '📌 Semana guardada como Base Previa. Ya puedes cargar la nueva semana.'
            : '📌 Prior week locked as baseline. You can now load the new week.',
          'success'
        );
      },
      'warning',
      isEs ? 'Sí, Fijar Semana' : 'Yes, Lock Week'
    );
  };

  // Reset Everything
  const resetAllScores = () => {
    const title = isEs ? 'Reiniciar Tablero' : 'Reset Dashboard';
    const msg = isEs
      ? '¿Reiniciar todo? Se borrarán el calendario, los puntajes, la base previa y las notas.'
      : 'Reset everything? This clears the calendar, scores, prior baseline, and notes.';

    showConfirm(
      title,
      msg,
      () => {
        try {
          localStorage.removeItem('kairos_macro_engine_state_v16');
        } catch (e) {
          console.error(e);
        }
        setGlobalState({
          daysData: {},
          categoryScores: {},
          matrixEvents: { USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0, VIX: 0, Oil: 0, Gold: 0 },
          matrixTotals: { USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0, VIX: 0, Oil: 0, Gold: 0 },
          matrixPrev: { USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0, VIX: 0, Oil: 0, Gold: 0 },
          matrixPrevBreakdown: { USD: [], EUR: [], GBP: [], JPY: [], CAD: [], AUD: [], NZD: [], CHF: [], CNH: [], VIX: [], Oil: [], Gold: [] },
          intermarketScores: { VIX: 0, Oil: 0, Gold: 0 },
          dailyNotes: {}
        });
        showToast(
          isEs ? '🗑️ Tablero reiniciado.' : '🗑️ Dashboard reset.',
          'info'
        );
      },
      'danger',
      isEs ? 'Sí, Reiniciar Todo' : 'Yes, Reset All'
    );
  };

  // Export JSON Backup
  const exportStateJSON = () => {
    try {
      const fullState = {
        ...globalState,
        matrixEvents: computedMatrix.events,
        matrixTotals: computedMatrix.totals
      };
      const cleanState = JSON.parse(JSON.stringify(fullState));
      const dataStr = JSON.stringify(cleanState, null, 2);
      const fileName = `kairos_macro_hub_backup_${new Date().toISOString().slice(0, 10)}.json`;
      const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8;' });

      if ((window.navigator as any)?.msSaveOrOpenBlob) {
        (window.navigator as any).msSaveOrOpenBlob(blob, fileName);
        showToast(isEs ? 'Respaldo JSON descargado con éxito.' : 'JSON backup downloaded successfully.', 'success');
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
      showToast(isEs ? 'Respaldo JSON generado con éxito.' : 'JSON backup generated successfully.', 'success');
    } catch (err) {
      console.error(err);
      showToast(isEs ? 'Error al exportar el archivo JSON.' : 'Error exporting JSON backup file.', 'error');
    }
  };

  // Import JSON Backup
  const importStateJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = evt => {
      try {
        const parsed = JSON.parse(evt.target?.result as string);
        if (parsed && typeof parsed === 'object') {
          const hasValidCalendar = parsed.daysData && typeof parsed.daysData === 'object' && Object.keys(parsed.daysData).length > 0;
          const hasPriorOrIntermarket = Boolean(parsed.matrixPrev || parsed.matrixPrevBreakdown || parsed.intermarketScores);
          if (hasValidCalendar || hasPriorOrIntermarket) {
            const reevaluatedDaysData: Record<string, MacroEvent[]> = {};
            Object.keys(parsed.daysData || {}).forEach(day => {
              const events = parsed.daysData[day] || [];
              reevaluatedDaysData[day] = events.map((item: any) => {
                let cleanTime = item.time || "—";
                if (typeof cleanTime === 'string' && (cleanTime.includes("1899") || cleanTime.includes("1900"))) {
                   const timeMatch = cleanTime.match(/\b(\d{1,2}:\d{2})(:\d{2})?\b/);
                   if (timeMatch) cleanTime = timeMatch[1];
                   else cleanTime = "—";
                }

                const ruleId = getCoreRuleId(item.ccy, item.event);
                return {
                  ...item,
                  time: cleanTime,
                  coreRuleId: ruleId,
                  isCore: Boolean(ruleId)
                };
              });
            });

            setGlobalState({
              daysData: reevaluatedDaysData,
              categoryScores: reconcileCategoryScores(reevaluatedDaysData, parsed.categoryScores),
              matrixEvents: parsed.matrixEvents || {},
              matrixTotals: parsed.matrixTotals || {},
              matrixPrev: Object.assign({ USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0, AUD: 0, NZD: 0, CHF: 0, CNH: 0, VIX: 0, Oil: 0, Gold: 0 }, parsed.matrixPrev || {}),
              matrixPrevBreakdown: Object.assign({ USD: [], EUR: [], GBP: [], JPY: [], CAD: [], AUD: [], NZD: [], CHF: [], CNH: [], VIX: [], Oil: [], Gold: [] }, parsed.matrixPrevBreakdown || {}),
              intermarketScores: Object.assign({ VIX: 0, Oil: 0, Gold: 0 }, parsed.intermarketScores || {}),
              dailyNotes: parsed.dailyNotes || {}
            });
            showToast(
              isEs
                ? 'Respaldo cargado. Eventos actualizados con las reglas actuales.'
                : 'Backup loaded. Events updated with current rules.',
              'success'
            );
          } else {
            showToast(isEs ? 'Este archivo JSON no contiene un calendario válido.' : 'JSON file does not contain a valid calendar.', 'error');
          }
        }
      } catch (err) {
        console.error(err);
        showToast(isEs ? 'Archivo JSON inválido o corrupto.' : 'Invalid JSON file.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Generate Institutional Printable HTML Report
  const escapeHtml = (val: string) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const generateReportHTML = () => {
    const title = isEs ? "CALENDARIO ECONÓMICO SEMANAL — REPORTE DE RIESGO" : "WEEKLY ECONOMIC CALENDAR — MACRO RISK REPORT";
    const subtitle = isEs ? "Kairos Macro Hub · Resumen Semanal de Fuerza y Catalizadores" : "Kairos Macro Hub · Weekly Strength & Catalyst Summary";
    const dateStr = new Date().toLocaleDateString(isEs ? 'es-ES' : 'en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    let daysHtml = '';
    const dayKeys = sortCalendarDayKeys(Object.keys(globalState.daysData || {}));
    if (dayKeys.length === 0) {
      daysHtml = `<p style="padding: 20px; text-align: center; color: #64748b; font-style: italic;">${isEs ? 'No hay eventos evaluados cargados en el calendario activo.' : 'No evaluated events loaded in active calendar.'}</p>`;
    } else {
      dayKeys.forEach(day => {
        const dayBlocks = canonicalDayBlocks[day] || [];
        if (dayBlocks.length === 0) return;

        let rowsHtml = '';
        dayBlocks.forEach(block => {
          block.events.forEach(item => {
            rowsHtml += `
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 5px 6px; font-family: monospace; font-size: 10px;">${escapeHtml(item.time)}</td>
              <td style="padding: 5px 6px; font-weight: bold; font-size: 10px;">${escapeHtml(item.ccy)}</td>
              <td style="padding: 5px 6px; font-size: 10px; color: #0f172a;">${escapeHtml(translateMacroEvent(item.event, language))}</td>
              <td style="padding: 5px 6px; font-weight: bold; font-size: 10px; text-align: right;">${escapeHtml(item.actual || '—')}</td>
              <td style="padding: 5px 6px; font-size: 10px; text-align: right; color: #64748b;">${escapeHtml(item.forecast || '—')}</td>
              <td style="padding: 5px 6px; font-size: 10px; text-align: right; color: #64748b;">${escapeHtml(item.previous || '—')}</td>
            </tr>
          `;
          });

          const matchingScore = globalState.categoryScores?.[block.categoryId];
          const scoreVal = matchingScore ? matchingScore.score : 0;
          const scoreColor = scoreVal > 0 ? '#166534' : (scoreVal < 0 ? '#991b1b' : '#475569');
          const scoreBg = scoreVal > 0 ? '#dcfce7' : (scoreVal < 0 ? '#fee2e2' : '#f1f5f9');
          const formattedVal = scoreVal > 0 ? `+${scoreVal}` : `${scoreVal}`;

          rowsHtml += `
              <tr style="background-color: #fefce8; border-top: 1px solid #e2e8f0; border-bottom: 2px solid #cbd5e1;">
                <td colspan="5" style="padding: 6px 8px; font-weight: bold; font-size: 10px; color: #854d0e; font-style: italic;">
                  📊 ${escapeHtml(block.smartTitle)}
                </td>
                <td style="padding: 4px; text-align: center;">
                  <span style="display: inline-block; padding: 2px 6px; border-radius: 3px; font-weight: bold; font-size: 10px; font-family: monospace; color: ${scoreColor}; background-color: ${scoreBg};">
                    ${formattedVal}
                  </span>
                </td>
              </tr>
            `;
        });

        const dayNote = globalState.dailyNotes[day] || '';
        daysHtml += `
          <div style="margin-top: 18px; page-break-inside: avoid;">
            <div style="background-color: #0f172a; color: white; padding: 6px 10px; font-weight: bold; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">
              ${escapeHtml(day)}
            </div>
            <table style="width: 100%; border-collapse: collapse; font-family: sans-serif;">
              <thead>
                <tr style="background-color: #f8fafc; border-bottom: 2px solid #0f172a; text-align: left; font-size: 10px; color: #475569;">
                  <th style="padding: 6px; width: 10%;">${isEs ? 'HORA' : 'TIME'}</th>
                  <th style="padding: 6px; width: 8%;">${isEs ? 'DIVISA' : 'CCY'}</th>
                  <th style="padding: 6px; width: 44%;">${isEs ? 'CATALIZADOR / EVENTO' : 'CATALYST / EVENT'}</th>
                  <th style="padding: 6px; width: 12%; text-align: right;">${isEs ? 'ACTUAL' : 'ACTUAL'}</th>
                  <th style="padding: 6px; width: 13%; text-align: right;">${isEs ? 'PRONÓSTICO' : 'FORECAST'}</th>
                  <th style="padding: 6px; width: 13%; text-align: center;">${isEs ? 'PREV / EVAL' : 'PREV / SCORE'}</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
            ${dayNote ? `
              <div style="border: 1px dashed #cbd5e1; background: #fafafa; padding: 6px 10px; margin-top: 6px; border-radius: 4px; font-size: 10px; color: #334155;">
                <strong>${isEs ? 'Notas:' : 'Notes:'}</strong> ${escapeHtml(dayNote)}
              </div>
            ` : ''}
          </div>
        `;
      });
    }

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    @page { size: A4; margin: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #ffffff; color: #0f172a; margin: 0; padding: 20px; line-height: 1.4; }
    .report-card { max-width: 900px; margin: 0 auto; }
    h1 { font-size: 16px; margin: 0; color: #0f172a; border-bottom: 2px solid #0f172a; padding-bottom: 4px; text-transform: uppercase; letter-spacing: 0.05em; }
    h2 { font-size: 10px; color: #64748b; margin: 4px 0 16px 0; font-weight: normal; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th, td { padding: 4px 6px; }
    .matrix-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 10px; margin-bottom: 16px; }
    .matrix-title { font-weight: bold; font-size: 11px; color: #0f172a; margin-bottom: 6px; text-transform: uppercase; }
    @media print {
      body { padding: 12mm; }
      .no-print { display: none !important; }
      .page-break { page-break-before: always; }
      * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    }
  </style>
</head>
<body>
  <div class="report-card">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 12px;">
      <div>
        <h1 style="border: none; padding: 0;">${title}</h1>
        <h2>${subtitle}</h2>
      </div>
      <div style="font-size: 9px; color: #64748b; font-family: monospace; text-align: right;">
        ${dateStr}
      </div>
    </div>

    <!-- Matrix Summary Table -->
    <div class="matrix-box">
      <div class="matrix-title">${isEs ? 'MATRIZ DE FUERZA RELATIVA (G10 + INTERMERCADO)' : 'RELATIVE STRENGTH MATRIX (G10 + INTERMARKET)'}</div>
      <table>
        <thead>
          <tr style="background-color: #0f172a; color: white;">
            <th style="text-align: left; width: 40%;">${isEs ? 'ACTIVO / DIVISA' : 'ASSET / CURRENCY'}</th>
            <th style="text-align: center; width: 20%;">${isEs ? 'BASE PREVIA' : 'PRIOR BASELINE'}</th>
            <th style="text-align: center; width: 20%;">${isEs ? 'ESTA SEMANA' : 'ACTIVE WEEK'}</th>
            <th style="text-align: center; width: 20%;">${isEs ? 'TOTAL COMBINADO' : 'NET TOTAL'}</th>
          </tr>
        </thead>
        <tbody>
          <tr style="background-color: #e2e8f0; font-weight: bold;"><td colspan="4" style="color: #0f172a; font-size: 9px;">${isEs ? 'SECCIÓN A: DIVISAS G10' : 'SECTION A: G10 CURRENCIES'}</td></tr>
          ${['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH'].map(ccy => {
            const prev = globalState.matrixPrev[ccy] || 0;
            const active = computedMatrix.events[ccy] || 0;
            const net = computedMatrix.totals[ccy] || 0;
            return `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="font-weight: bold;">${ccy}</td>
                <td style="text-align: center; color: #64748b;">${prev > 0 ? '+' : ''}${prev}</td>
                <td style="text-align: center; color: #0f172a;">${active > 0 ? '+' : ''}${active}</td>
                <td style="text-align: center; font-weight: bold; color: ${net > 0 ? '#166534' : (net < 0 ? '#991b1b' : '#475569')};">${net > 0 ? '+' : ''}${net}</td>
              </tr>
            `;
          }).join('')}
          <tr style="background-color: #e2e8f0; font-weight: bold;"><td colspan="4" style="color: #0f172a; font-size: 9px;">${isEs ? 'SECCIÓN B: INTERMERCADO Y RIESGO' : 'SECTION B: INTERMARKET & RISK'}</td></tr>
          ${[
            ['VIX', isEs ? 'VIX (Índice de Volatilidad)' : 'VIX (Volatility Index)'],
            ['Oil', isEs ? 'Petróleo (Crudo WTI)' : 'Crude Oil (WTI)'],
            ['Gold', isEs ? 'Oro (XAU/USD)' : 'Gold (XAU/USD)']
          ].map(([asset, label]) => {
            const prev = globalState.matrixPrev[asset] || 0;
            const active = globalState.intermarketScores[asset] || 0;
            const net = computedMatrix.totals[asset] !== undefined ? computedMatrix.totals[asset] : (prev + active);
            return `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="font-weight: bold;">${label}</td>
                <td style="text-align: center; color: #64748b;">${prev > 0 ? '+' : ''}${prev}</td>
                <td style="text-align: center; color: #0f172a;">${active > 0 ? '+' : ''}${active}</td>
                <td style="text-align: center; font-weight: bold; color: ${net > 0 ? '#166534' : (net < 0 ? '#991b1b' : '#475569')};">${net > 0 ? '+' : ''}${net}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>

    <!-- Day Events Breakdown -->
    ${daysHtml}

    <div style="margin-top: 30px; border-top: 1px solid #cbd5e1; padding-top: 8px; text-align: center; font-size: 8px; color: #94a3b8; font-family: monospace;">
      ${isEs ? 'Kairos Macro Trading Hub · Reporte Semanal' : 'Kairos Macro Trading Hub · Weekly Report'}
    </div>
  </div>
</body>
</html>`;
  };

  const handleDownloadHTMLReport = () => {
    try {
      const htmlContent = generateReportHTML();
      const fileName = `kairos_macro_report_${new Date().toISOString().slice(0, 10)}.html`;
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (document.body.contains(a)) document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1500);
      showToast(isEs ? 'Reporte HTML descargado con éxito.' : 'HTML report downloaded successfully.', 'success');
    } catch (err) {
      console.error(err);
      showToast(isEs ? 'Error al generar descarga de reporte.' : 'Failed to download report file.', 'error');
    }
  };

  const handleCopyReportText = () => {
    try {
      const textLines: string[] = [];
      textLines.push(isEs ? '=== REPORTE SEMANAL MACRO KAIROS ===' : '=== KAIROS WEEKLY MACRO REPORT ===');
      textLines.push(`Date: ${new Date().toISOString().slice(0, 10)}`);
      textLines.push('');
      textLines.push(isEs ? '--- MATRIZ DE FUERZA G10 FOREX ---' : '--- G10 FOREX STRENGTH MATRIX ---');
      ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH'].forEach(ccy => {
        const net = computedMatrix.totals[ccy] || 0;
        const prev = globalState.matrixPrev[ccy] || 0;
        const act = computedMatrix.events[ccy] || 0;
        textLines.push(`${ccy}: Prior ${prev >= 0 ? '+' : ''}${prev} | Active ${act >= 0 ? '+' : ''}${act} | Net Total: ${net >= 0 ? '+' : ''}${net}`);
      });
      textLines.push('');
      textLines.push(isEs ? '--- INTERMERCADO ---' : '--- INTERMARKET ---');
      ['VIX', 'Oil', 'Gold'].forEach(asset => {
        const net = computedMatrix.totals[asset] !== undefined ? computedMatrix.totals[asset] : (globalState.matrixPrev[asset] || 0) + (globalState.intermarketScores[asset] || 0);
        textLines.push(`${asset}: Net Score ${net >= 0 ? '+' : ''}${net}`);
      });

      if (divergences.length > 0) {
        textLines.push('');
        textLines.push(isEs ? '--- DIVERGENCIAS DETECTADAS ---' : '--- DETECTED DIVERGENCES ---');
        divergences.forEach(d => {
          textLines.push(`${d.actionBadge} (Spread: +${d.diff}) [${d.strong}: +${d.strongScore} vs ${d.weak}: ${d.weakScore}]`);
        });
      }

      navigator.clipboard.writeText(textLines.join('\n'));
      setCopiedReportText(true);
      showToast(isEs ? 'Resumen copiado al portapapeles.' : 'Summary copied to clipboard.', 'success');
      setTimeout(() => setCopiedReportText(false), 2500);
    } catch (err) {
      console.error(err);
      showToast(isEs ? 'Error al copiar al portapapeles.' : 'Failed to copy summary to clipboard.', 'error');
    }
  };

  const handlePrintReport = () => {
    try {
      const iframeWin = reportIframeRef.current?.contentWindow;
      if (iframeWin) {
        iframeWin.focus();
        iframeWin.print();
      } else {
        window.print();
      }
    } catch (err) {
      console.warn('print prevented, falling back to HTML download:', err);
      handleDownloadHTMLReport();
    }
  };

  // Process Spreadsheet Files (CSV, XLSX, XLS)
  const COUNTRY_MAP: Record<string, string> = {
    'US': 'USD', 'USA': 'USD', 'UNITED STATES': 'USD', 'ESTADOS UNIDOS': 'USD',
    'DE': 'EUR', 'DEU': 'EUR', 'GERMANY': 'EUR', 'ALEMANIA': 'EUR',
    'FR': 'EUR', 'FRA': 'EUR', 'FRANCE': 'EUR', 'FRANCIA': 'EUR',
    'IT': 'EUR', 'ITA': 'EUR', 'ITALY': 'EUR', 'ITALIA': 'EUR',
    'ES': 'EUR', 'ESP': 'EUR', 'SPAIN': 'EUR', 'ESPAÑA': 'EUR',
    'EU': 'EUR', 'EMU': 'EUR', 'EURO ZONE': 'EUR', 'EUROZONE': 'EUR', 'ZONA EURO': 'EUR',
    'UK': 'GBP', 'GB': 'GBP', 'GBR': 'GBP', 'UNITED KINGDOM': 'GBP', 'REINO UNIDO': 'GBP',
    'JP': 'JPY', 'JPN': 'JPY', 'JAPAN': 'JPY', 'JAPON': 'JPY', 'JAPÓN': 'JPY',
    'AU': 'AUD', 'AUS': 'AUD', 'AUSTRALIA': 'AUD',
    'NZ': 'NZD', 'NZL': 'NZD', 'NEW ZEALAND': 'NZD', 'NUEVA ZELANDA': 'NZD',
    'CA': 'CAD', 'CAN': 'CAD', 'CANADA': 'CAD', 'CANADÁ': 'CAD',
    'CH': 'CHF', 'CHE': 'CHF', 'SWITZERLAND': 'CHF', 'SUIZA': 'CHF',
    'CN': 'CNH', 'CHN': 'CNH', 'CNY': 'CNH', 'CHINA': 'CNH',
    'USD': 'USD', 'EUR': 'EUR', 'GBP': 'GBP', 'JPY': 'JPY',
    'AUD': 'AUD', 'NZD': 'NZD', 'CAD': 'CAD', 'CHF': 'CHF', 'CNH': 'CNH'
  };

  const processSpreadsheetRows = (rawRows: any[][]) => {
    if (!rawRows || rawRows.length === 0) {
      showToast(isEs ? 'El archivo no contiene filas legibles.' : 'No readable data rows found in the file.', 'error');
      return;
    }

    const parsedDaysData: Record<string, MacroEvent[]> = {};
    let currentDay = isEs ? 'LUNES (GENERAL)' : 'MONDAY (GENERAL)';

    // 1. Detect Header Column Indices if present
    const colIdx = {
      date: -1,
      time: -1,
      ccy: -1,
      event: -1,
      actual: -1,
      forecast: -1,
      previous: -1
    };

    let headerRowIdx = -1;
    for (let r = 0; r < Math.min(rawRows.length, 15); r++) {
      const row = (rawRows[r] || []).map(c => String(c || '').trim().toLowerCase());
      const hasEventHeader = row.some(c => c === 'event' || c === 'indicator' || c === 'evento' || c === 'indicador');
      const hasCcyHeader = row.some(c => c === 'cur.' || c === 'cur' || c === 'currency' || c === 'divisa' || c === 'moneda' || c === 'country' || c === 'pais' || c === 'país');
      if (hasEventHeader || hasCcyHeader) {
        headerRowIdx = r;
        row.forEach((cell, idx) => {
          if (['date', 'fecha', 'day', 'dia'].includes(cell)) colIdx.date = idx;
          if (['time', 'hora', 'time (et)', 'time (utc)'].includes(cell)) colIdx.time = idx;
          if (['cur.', 'cur', 'currency', 'divisa', 'moneda', 'country', 'pais', 'zone'].includes(cell)) colIdx.ccy = idx;
          if (['event', 'indicator', 'evento', 'indicador', 'economic calendar'].includes(cell)) colIdx.event = idx;
          if (['actual', 'act', 'actual value'].includes(cell)) colIdx.actual = idx;
          if (['forecast', 'consensus', 'fcst', 'prevision', 'previsión', 'expected'].includes(cell)) colIdx.forecast = idx;
          if (['previous', 'prior', 'prev', 'anterior'].includes(cell)) colIdx.previous = idx;
        });
        break;
      }
    }

    // Helper to format a Date into standardized day header
    const formatDayString = (d: Date): string => {
      const dayNames = isEs
        ? ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO']
        : ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
      const dayName = dayNames[d.getUTCDay()];
      const dateStr = d.toLocaleDateString(isEs ? 'es-ES' : 'en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).toUpperCase();
      return `${dayName}, ${dateStr}`;
    };

    rawRows.forEach((row, rowIndex) => {
      if (!row || row.length === 0 || rowIndex === headerRowIdx) return;
      const cleanRow = row.map((cell: any) => {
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
      const fullRowText = cleanRow.join(' ').toLowerCase();
      if (!fullRowText) return;

      // 2. Date Detection
      let detectedDay = '';
      const dayNameRegex = /(monday|tuesday|wednesday|thursday|friday|saturday|sunday|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)[,\s]+([a-z]+|\d{1,2})[,\s]+(\d{1,2}|\d{4})/i;
      const dateMatch = fullRowText.match(dayNameRegex);

      if (dateMatch) {
        detectedDay = dateMatch[0].toUpperCase();
      } else {
        const dateCandidates = colIdx.date !== -1 && cleanRow[colIdx.date]
          ? [cleanRow[colIdx.date]]
          : cleanRow.slice(0, 3);

        for (const cell of dateCandidates) {
          if (!cell) continue;
          if (cell.includes('/') || cell.includes('-') || cell.includes('.') || /^\d{5}(\.\d+)?$/.test(cell)) {
            let d: Date | null = null;
            if (/^\d{5}(\.\d+)?$/.test(cell)) {
              const serial = parseFloat(cell);
              if (serial > 40000 && serial < 60000) {
                d = new Date(Math.round((serial - 25569) * 86400 * 1000));
              }
            } else {
              const tryDate = new Date(cell);
              if (!isNaN(tryDate.getTime()) && tryDate.getFullYear() > 2000 && tryDate.getFullYear() < 2100) {
                d = tryDate;
              } else {
                const parts = cell.split(/[/.-]/);
                if (parts.length === 3) {
                  const p0 = parseInt(parts[0], 10);
                  const p1 = parseInt(parts[1], 10);
                  const p2 = parseInt(parts[2], 10);
                  const year = p2 < 100 ? p2 + 2000 : p2;
                  let month = 0;
                  let day = 1;
                  if (p0 > 12) {
                    day = p0;
                    month = p1 - 1;
                  } else {
                    month = p0 - 1;
                    day = p1;
                  }
                  d = new Date(Date.UTC(year, month, day));
                }
              }
            }
            if (d && !isNaN(d.getTime())) {
              detectedDay = formatDayString(d);
              break;
            }
          }
        }
      }

      if (detectedDay) {
        currentDay = detectedDay;
        if (!parsedDaysData[currentDay]) parsedDaysData[currentDay] = [];
      }

      // Check if this row is ONLY a date header with no indicator data
      // Check if this row is ONLY a date header with no indicator data
      const hasAnyCcy = cleanRow.some(c => {
        const norm = normalizeCurrencyCode(c);
        return isG10Currency(norm) || CURRENCIES.includes(norm) || COUNTRY_MAP[c.toUpperCase()] !== undefined;
      });
      const nonEmptyCells = cleanRow.filter(Boolean);
      if (detectedDay && !hasAnyCcy && nonEmptyCells.length <= 2) {
        return; // Date header only
      }

      // 3. Extract Event Fields
      let time = '';
      let ccy = '';
      let rawCountry = '';
      let event = '';
      let actual = '';
      let forecast = '';
      let previous = '';

      if (colIdx.event !== -1 && cleanRow[colIdx.event]) {
        event = cleanRow[colIdx.event];
        if (colIdx.time !== -1) time = cleanRow[colIdx.time] || '';
        if (colIdx.ccy !== -1) {
          const rawC = cleanRow[colIdx.ccy];
          rawCountry = rawC;
          const norm = normalizeCurrencyCode(rawC);
          ccy = isG10Currency(norm) || CURRENCIES.includes(norm) ? norm : (COUNTRY_MAP[rawC.toUpperCase()] || '');
        }
        if (colIdx.actual !== -1) actual = cleanRow[colIdx.actual] || '';
        if (colIdx.forecast !== -1) forecast = cleanRow[colIdx.forecast] || '';
        if (colIdx.previous !== -1) previous = cleanRow[colIdx.previous] || '';
      }

      // Fallback: heuristic positional scanning if column headers not matched or incomplete
      if (!event || !ccy) {
        let foundCcyIdx = -1;
        for (let i = 0; i < Math.min(cleanRow.length, 6); i++) {
          const cellVal = cleanRow[i];
          const norm = normalizeCurrencyCode(cellVal);
          if (isG10Currency(norm) || CURRENCIES.includes(norm) || COUNTRY_MAP[cellVal.toUpperCase()]) {
            foundCcyIdx = i;
            rawCountry = cellVal;
            ccy = isG10Currency(norm) || CURRENCIES.includes(norm) ? norm : (COUNTRY_MAP[cellVal.toUpperCase()] || cellVal);
            break;
          }
        }

        if (foundCcyIdx !== -1) {
          for (let i = 0; i < foundCcyIdx; i++) {
            if (/^\d{1,2}:\d{2}/.test(cleanRow[i]) || /^\d{1,2}\.\d{2}/.test(cleanRow[i])) {
              time = cleanRow[i];
              break;
            }
          }

          let eventIdx = -1;
          for (let i = foundCcyIdx + 1; i < cleanRow.length; i++) {
            const val = cleanRow[i].trim();
            if (/^(high|medium|low|vol\.|bull|\d|★|\s*)$/i.test(val)) continue;
            eventIdx = i;
            event = val;
            break;
          }

          if (eventIdx !== -1) {
            const postEvent = cleanRow.slice(eventIdx + 1).filter(c => c.trim() !== '');
            if (postEvent.length >= 3) {
              actual = postEvent[0];
              forecast = postEvent[1];
              previous = postEvent[2];
            } else if (postEvent.length === 2) {
              actual = postEvent[0];
              forecast = postEvent[1];
            } else if (postEvent.length === 1) {
              actual = postEvent[0];
            }
          }
        }
      }

      if (!ccy || !event) return;
      const normalizedCcy = normalizeCurrencyCode(ccy);
      if (isG10Currency(normalizedCcy) || CURRENCIES.includes(normalizedCcy)) {
        ccy = normalizedCcy;
      } else if (COUNTRY_MAP[ccy]) {
        ccy = COUNTRY_MAP[ccy];
      }
      if (!CURRENCIES.includes(ccy)) return;

      if (isWhitelisted(ccy, event, rawCountry)) {
        if (!parsedDaysData[currentDay]) parsedDaysData[currentDay] = [];
        const ruleId = getCoreRuleId(ccy, event);
        parsedDaysData[currentDay].push({
          time,
          ccy,
          event,
          actual,
          forecast,
          previous,
          coreRuleId: ruleId,
          isCore: Boolean(ruleId)
        });
      }
    });

    const totalEvents = Object.values(parsedDaysData).reduce((sum, evs) => sum + evs.length, 0);
    const dayCount = Object.keys(parsedDaysData).filter(k => parsedDaysData[k].length > 0).length;

    if (totalEvents > 0) {
      // Clean up empty days
      const filteredDaysData: Record<string, MacroEvent[]> = {};
      Object.keys(parsedDaysData).forEach(k => {
        if (parsedDaysData[k].length > 0) filteredDaysData[k] = parsedDaysData[k];
      });

      setGlobalState(prev => ({
        ...prev,
        daysData: filteredDaysData,
        categoryScores: reconcileCategoryScores(filteredDaysData, prev.categoryScores)
      }));
      showToast(
        isEs
          ? `✅ Listo: ${totalEvents} eventos cargados en ${dayCount} días.`
          : `✅ Loaded ${totalEvents} events across ${dayCount} days.`,
        'success'
      );
    } else {
      showToast(
        isEs
          ? 'No se encontraron eventos válidos. Revisa que el archivo sea de Investing.com (.csv o .xlsx).'
          : 'No valid events found. Make sure the file is from Investing.com (.csv or .xlsx).',
        'error'
      );
    }
  };

  const processUploadedFile = (file: File) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast(
        isEs
          ? 'Archivo demasiado grande (máximo 10 MB).'
          : 'File too large (maximum 10 MB allowed).',
        'error'
      );
      return;
    }
    const fileName = file.name.toLowerCase();

    if (fileName.endsWith('.csv') || fileName.endsWith('.tsv') || fileName.endsWith('.txt')) {
      Papa.parse(file, {
        header: false,
        skipEmptyLines: true,
        complete: (results) => {
          processSpreadsheetRows(results.data as any[][]);
        },
        error: (err) => {
          showToast((isEs ? 'Error al procesar archivo CSV: ' : 'Error parsing CSV file: ') + err.message, 'error');
        }
      });
    } else {
      const reader = new FileReader();
      reader.onload = async (e: any) => {
        try {
          const XLSX = await import('xlsx');
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array', cellDates: true });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const json: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
          processSpreadsheetRows(json);
        } catch (err: any) {
          console.error('Excel parse error:', err);
          showToast(
            isEs
              ? 'Error al procesar el archivo Excel. Verifica que sea un archivo válido (.xlsx o .xls).'
              : 'Error parsing Excel spreadsheet. Please ensure it is a valid .xlsx or .xls file.',
            'error'
          );
        }
      };
      reader.readAsArrayBuffer(file);
    }
  };

  const getScoreScaleStyle = (score: number) => {
    if (score >= 4) return 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/60 font-black shadow-[0_0_8px_rgba(16,185,129,0.2)]';
    if (score > 0) return 'bg-yellow-950/70 text-yellow-300 border border-yellow-500/50 font-bold';
    if (score === 0) return 'bg-zinc-800/80 text-zinc-300 border border-zinc-700/60 font-medium';
    if (score > -4) return 'bg-orange-950/70 text-orange-300 border border-orange-500/50 font-bold';
    return 'bg-rose-950/80 text-rose-300 border border-rose-500/60 font-black shadow-[0_0_8px_rgba(244,63,94,0.2)]';
  };

  const getCurrencyBadgeClass = (ccy: string) => {
    switch (ccy) {
      case 'USD': return 'bg-[#D9E1F2] text-[#0f172a]';
      case 'EUR': return 'bg-[#FFF2CC] text-[#0f172a]';
      case 'GBP': return 'bg-[#E2EFDA] text-[#0f172a]';
      case 'JPY': return 'bg-[#FCE4D6] text-[#0f172a]';
      case 'CAD': return 'bg-[#E1D5E7] text-[#0f172a]';
      case 'AUD': return 'bg-[#D5E8D4] text-[#0f172a]';
      case 'NZD': return 'bg-[#DAE8FC] text-[#0f172a]';
      case 'CHF': return 'bg-[#F8CECC] text-[#0f172a]';
      case 'CNH':
      case 'CNY': return 'bg-[#FFE6CC] text-[#0f172a]';
      default: return 'bg-[#E2E8F0] text-[#0f172a]';
    }
  };

  const forexCurrencies = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH'];
  const intermarketAssets = [
    { id: 'VIX', name: isEs ? 'VIX (Volatilidad)' : 'VIX Volatility' },
    { id: 'Oil', name: isEs ? 'Petróleo (Crudo WTI)' : 'Crude Oil (WTI)' },
    { id: 'Gold', name: isEs ? 'Oro (XAU/USD)' : 'Gold (XAU/USD)' }
  ];

  const handleAutoSyncWeekly = async (week: 'this' | 'next' = 'this') => {
    if (isSyncingCalendar) return;
    setIsSyncingCalendar(true);
    try {
      const result = await fetchWeeklyCalendar(week);
      // processSpreadsheetRows handles its own success/0-events error toast
      processSpreadsheetRows(result.rows);
    } catch (err: any) {
      showToast(
        isEs
          ? `Error en Auto-Sync: ${err?.message || 'Verifica conexión local (./start.sh)'}`
          : `Auto-Sync failed: ${err?.message || 'Ensure local dev server (./start.sh) is running'}`,
        'error'
      );
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  const handleProcessRawPaste = (alsoDownloadCsv = false) => {
    const rows = parseRawInvestingPaste(rawPasteText);
    if (rows.length <= 1) {
      showToast(
        isEs
          ? 'No se detectaron filas válidas de Investing.com en el texto pegado.'
          : 'No valid Investing.com rows detected in pasted text.',
        'error'
      );
      return;
    }
    if (alsoDownloadCsv) {
      downloadRowsAsCsv(rows, `investing_calendar_${new Date().toISOString().slice(0, 10)}.csv`);
    }
    processSpreadsheetRows(rows);
    setRawPasteText('');
    setIsPasteModalOpen(false);
  };

  return (
    <div className="w-full bg-[var(--bg)] text-[var(--ink)] font-sans antialiased min-h-screen space-y-6 pb-16 selection:bg-[#3B82F6]/30">
      
      {/* 1. UNIFIED TOOL HEADER */}
      <ToolHeader
        onReturnToHub={onReturnToHub}
        language={language}
        eyebrow={isEs ? 'PILAR 1 · CALENDARIO MACRO' : 'PILLAR 1 · MACRO CALENDAR'}
        tags={isEs ? ['11 ECONOMÍAS', 'MACRO TIER-1'] : ['11 ECONOMIES', 'TIER-1 MACRO']}
        title={isEs ? 'P1 · Calendario Económico' : 'P1 · Economic Calendar'}
        subtitle={
          isEs
            ? 'Filtra el calendario económico de las 11 economías clave: deja solo eventos Tier-1, puntúa cada bloque y detecta divergencias.'
            : 'Filters the economic calendar across 11 major economies: isolates Tier-1 releases, scores each block, and flags divergences.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={lockCurrentAsPreviousWeek}
              className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-amber-400 border border-[var(--line)] hover:border-amber-400/40 transition font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5"
              title={isEs ? 'Guardar semana actual como base previa' : 'Save current week as prior baseline'}
            >
              <Pin size={13} />
              <span>{isEs ? 'Fijar Semana Previa' : 'Lock Prior Week'}</span>
            </button>

            <button
              type="button"
              disabled={isSyncingCalendar}
              onClick={() => handleAutoSyncWeekly('this')}
              className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5"
              title={isEs ? 'Descargar el calendario semanal en vivo' : 'Fetch this week’s live G10 calendar'}
            >
              <RefreshCw size={13} className={isSyncingCalendar ? 'animate-spin' : ''} />
              <span>{isSyncingCalendar ? (isEs ? 'Sincronizando...' : 'Syncing...') : (isEs ? 'Auto-Sync Semana' : 'Auto-Sync Week')}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPasteModalOpen(true)}
              className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--accent)] border border-[var(--accent)]/40 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
              title={isEs ? 'Pegar texto copiado directo de Investing.com sin usar Gemini' : 'Paste raw text copied from Investing.com without Gemini'}
            >
              <ClipboardPaste size={13} />
              <span>{isEs ? 'Pegar Investing' : 'Paste Investing'}</span>
            </button>

            {onOpenWeeklyScheme && (
              <button
                type="button"
                onClick={onOpenWeeklyScheme}
                className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 text-[var(--accent)] border border-[#3B82F6]/40 transition cursor-pointer inline-flex items-center justify-center gap-1.5 font-semibold"
                title={isEs ? 'Ver esquema semanal automático de eventos clave' : 'Open automatic Monday–Friday key events scheme'}
              >
                <CalendarDays size={13} />
                <span>{isEs ? 'Esquema Semanal' : 'Weekly Scheme'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={exportStateJSON}
              className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--line-strong)] transition cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <Download size={13} />
              <span>{isEs ? 'Exportar JSON' : 'Export JSON'}</span>
            </button>

            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--line-strong)] transition cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <Upload size={13} />
              <span>{isEs ? 'Cargar JSON' : 'Load JSON'}</span>
            </button>
            <input
              type="file"
              ref={jsonInputRef}
              accept=".json"
              className="hidden"
              onChange={importStateJSON}
            />

            <button
              type="button"
              onClick={resetAllScores}
              className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--surface)] hover:bg-rose-500/10 text-[#EF4444] border border-[var(--line)] hover:border-[#EF4444]/40 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw size={13} />
              <span>{isEs ? 'Reiniciar' : 'Reset'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsReportModalOpen(true)}
              className="flex-1 sm:flex-initial h-9 px-3.5 rounded-[2px] text-[11px] uppercase tracking-[0.08em] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <FileText size={13} />
              <span>{isEs ? 'Exportar PDF' : 'Export PDF'}</span>
            </button>
          </>
        }
      />

      <ToolGuide
        language={language}
        title={isEs ? 'Filtro de Calendario' : 'Calendar Filter'}
        whatItDoes={
          isEs
            ? 'Filtra el ruido de Investing.com dejando solo los eventos Tier-1 del G10, puntúa cada día por divisa y detecta divergencias.'
            : 'Cuts out Investing.com noise to keep Tier-1 G10 releases, scores each currency, and spots divergences.'
        }
        steps={
          isEs
            ? [
                'Usa "Pegar Investing" o sube tu archivo CSV/XLSX de la semana.',
                'Asigna la puntuación (+1 / -1) a cada bloque de noticias relevante.',
                'Haz clic en "Esquema Semanal" arriba para ver tu mapa Lunes–Viernes al instante.',
              ]
            : [
                'Click "Paste Investing" or upload your weekly CSV/XLSX file.',
                'Score each relevant country release block and track VIX/Oil/Gold intermarkets.',
                'Click "Weekly Scheme" above to generate your Monday–Friday roadmap automatically.',
              ]
        }
        keyRule={
          isEs
            ? 'Al inicio de cada semana nueva, usa "Fijar Semana Previa" antes de sobrescribir con datos nuevos.'
            : 'At the start of a new week, click "Lock Prior Week" before overwriting with fresh weekly data.'
        }
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">

        {/* 2. UNIFIED DROP ZONE FOR EXCEL & CSV UPLOAD */}
        <input
          type="file"
          ref={fileInputRef}
          accept=".csv, .xlsx, .xls, .tsv, text/csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
          className="hidden"
          onChange={e => {
            if (e.target.files?.length) {
              processUploadedFile(e.target.files[0]);
              e.target.value = '';
            }
          }}
        />
        <SpreadsheetDropZone
          title={isEs ? 'Cargar Calendario Económico Investing.com' : 'Load Investing.com Economic Calendar'}
          badge={isEs ? 'Filtro Tier-1' : 'Tier-1 Filter'}
          description={
            isEs
              ? 'Arrastra tu Excel o CSV de Investing.com aquí o haz clic para buscarlo. Filtra automáticamente USD, EUR, GBP, JPY, CAD, AUD, NZD, CHF y CNH.'
              : 'Drop your Investing.com Excel or CSV file here or click to browse. Auto-filters Tier-1 events for USD, EUR, GBP, JPY, CAD, AUD, NZD, CHF, and CNH.'
          }
          onFileSelected={processUploadedFile}
          externalInputRef={fileInputRef}
        />

        {/* 3. DIVERGENCE SCANNER */}
        <div className="macro-panel p-4 sm:p-5 font-mono space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-[var(--line)] pb-3 gap-2">
            <div>
              <span className="text-[var(--accent)] font-bold text-xs uppercase tracking-wider flex items-center gap-2">
                <span>⚡</span> {isEs ? 'Divergencias Macro' : 'Macro Divergences'}
              </span>
              <p className="text-[10px] text-[var(--ink-muted)] font-sans mt-0.5">
                {isEs ? 'Pares con diferencia de puntaje ≥ 3 pts (de mayor a menor)' : 'Pairs with a score spread ≥ 3 pts (highest first)'}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/40 px-2.5 py-1 font-bold">
                {hasActiveDivergenceFilters
                  ? `${divergenceFilterStats.filtered.length} / ${divergences.length} ${isEs ? 'Filtrados' : 'Filtered'}`
                  : `${divergences.length} ${isEs ? 'Pares Aprobados' : 'Approved Pairs'}`}
              </span>
              {divergenceFilterStats.filtered.length > 2 && (
                <button
                  type="button"
                  onClick={() => setIsDivergenceExpanded(!isDivergenceExpanded)}
                  className="bg-[var(--accent)]/15 hover:bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/40 text-[11px] px-3 py-1 font-bold transition flex items-center gap-1 shadow-sm cursor-pointer min-h-[32px]"
                >
                  {isDivergenceExpanded 
                    ? (isEs ? '↑ Mostrar Menos (Top 2)' : '↑ Show Less (Top 2)') 
                    : (isEs ? `↕️ Ver todos (${divergenceFilterStats.filtered.length} Pares)` : `↕️ View All (${divergenceFilterStats.filtered.length} Pairs)`)}
                </button>
              )}
            </div>
          </div>

          {divergences.length > 0 && (
            <div className="bg-[#05060a] border border-[var(--line)] p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              {/* Direction Filter: ALL / BUY / SELL */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider font-bold shrink-0">
                  {isEs ? 'Dirección:' : 'Direction:'}
                </span>
                <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setDivergenceDirectionFilter('ALL')}
                    className={`px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold uppercase border transition cursor-pointer min-h-[34px] flex items-center justify-center gap-1 ${
                      divergenceDirectionFilter === 'ALL'
                        ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--accent)]'
                        : 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <span>{isEs ? 'TODAS' : 'ALL'}</span>
                    <span className="opacity-80">({divergenceFilterStats.allDirCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDivergenceDirectionFilter('BUY')}
                    className={`px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold uppercase border transition cursor-pointer min-h-[34px] flex items-center justify-center gap-1 ${
                      divergenceDirectionFilter === 'BUY'
                        ? 'bg-emerald-500 text-black border-emerald-400'
                        : 'bg-emerald-950/30 text-emerald-400 border-emerald-500/30 hover:bg-emerald-950/60'
                    }`}
                  >
                    <span>▲ {isEs ? 'COMPRAS' : 'BUY'}</span>
                    <span className="opacity-85">({divergenceFilterStats.buyCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDivergenceDirectionFilter('SELL')}
                    className={`px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold uppercase border transition cursor-pointer min-h-[34px] flex items-center justify-center gap-1 ${
                      divergenceDirectionFilter === 'SELL'
                        ? 'bg-rose-500 text-black border-rose-400'
                        : 'bg-rose-950/30 text-rose-400 border-rose-500/30 hover:bg-rose-950/60'
                    }`}
                  >
                    <span>▼ {isEs ? 'VENTAS' : 'SELL'}</span>
                    <span className="opacity-85">({divergenceFilterStats.sellCount})</span>
                  </button>
                </div>
              </div>

              {/* Priority / Spread Threshold + Currency Filter */}
              <div className="flex flex-col md:flex-row md:items-center gap-2.5 flex-wrap">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider font-bold shrink-0">
                    {isEs ? 'Divergencia Mín:' : 'Min Spread:'}
                  </span>
                  <div className="grid grid-cols-4 sm:flex items-center gap-1 w-full sm:w-auto">
                    {([
                      { val: 3, label: '≥ 3' },
                      { val: 4, label: '≥ 4' },
                      { val: 5, label: '≥ 5' },
                      { val: 6, label: isEs ? '≥ 6 Top' : '≥ 6 Top' }
                    ] as const).map(tier => {
                      const isActive = divergenceMinDiff === tier.val;
                      const tierCount = divergenceFilterStats.tierCounts[tier.val];
                      return (
                        <button
                          key={tier.val}
                          type="button"
                          onClick={() => setDivergenceMinDiff(tier.val)}
                          className={`px-2 py-1.5 text-[10px] font-bold uppercase border transition cursor-pointer min-h-[34px] flex items-center justify-center gap-1 ${
                            isActive
                              ? tier.val >= 6
                                ? 'bg-amber-400 text-black border-amber-300'
                                : 'bg-[var(--ink)] text-[var(--bg)] border-[var(--accent)]'
                              : 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line)] hover:bg-[var(--surface-2)]'
                          }`}
                        >
                          <span>{tier.label}</span>
                          <span className="opacity-75">({tierCount})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <select
                    aria-label={isEs ? 'Filtrar divergencias por divisa' : 'Filter divergences by currency'}
                    value={divergenceCurrencyFilter}
                    onChange={e => setDivergenceCurrencyFilter(e.target.value)}
                    className="flex-1 sm:flex-initial bg-[#030305] border border-[var(--line)] px-2.5 py-1.5 text-[11px] text-[var(--ink)] focus:outline-none focus:border-[var(--accent)] font-mono min-h-[34px] cursor-pointer"
                  >
                    <option value="ALL">{isEs ? '🌐 Todas las Divisas' : '🌐 All Currencies'}</option>
                    {CURRENCIES.map(ccy => (
                      <option key={ccy} value={ccy}>
                        {ccy} ({divergenceFilterStats.currencyCounts[ccy] || 0})
                      </option>
                    ))}
                  </select>

                  {hasActiveDivergenceFilters && (
                    <button
                      type="button"
                      onClick={resetDivergenceFilters}
                      className="px-2.5 py-1.5 text-[10px] font-bold uppercase bg-[var(--surface-2)] hover:bg-[var(--surface-2)] text-amber-300 border border-amber-500/40 transition cursor-pointer min-h-[34px] shrink-0"
                    >
                      {isEs ? '✕ Limpiar' : '✕ Clear'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {divergenceFilterStats.filtered.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs items-start">
              {(isDivergenceExpanded ? divergenceFilterStats.filtered : divergenceFilterStats.filtered.slice(0, 2)).map(d => {
                const strongData = getFullCurrencyBreakdownGrouped(d.strong);
                const weakData = getFullCurrencyBreakdownGrouped(d.weak);
                const isBuy = d.direction === 'BUY';
                const cnhScore = computedMatrix.totals['CNH'] || 0;
                const oilScore = computedMatrix.totals['Oil'] || 0;
                const vixScore = computedMatrix.totals['VIX'] || 0;
                const riskAlerts: string[] = [];
                if (d.weak === 'CHF') {
                  riskAlerts.push(
                    isEs
                      ? '⚠️ Alerta CHF: Cuidado con cortos en CHF en pánico (riesgo de Short Squeeze por superávit comercial).'
                      : '⚠️ CHF Caution: Shorting CHF in panic risks a Risk-Off Short Squeeze.'
                  );
                }
                if ((d.strong === 'AUD' || d.strong === 'NZD') && cnhScore <= -2) {
                  riskAlerts.push(
                    isEs
                      ? `⚠️ Contexto China (CNH ${cnhScore}): Debilidad en China presiona al ${d.strong}.`
                      : `⚠️ China Headwind (CNH ${cnhScore}): Weak China cycle pressures ${d.strong}.`
                  );
                }
                if (d.strong === 'CAD' && oilScore <= -2) {
                  riskAlerts.push(
                    isEs
                      ? `⚠️ Contexto Petróleo (${oilScore}): Crudo débil frena la fortaleza del CAD (abortar compras CAD).`
                      : `⚠️ Oil Headwind (${oilScore}): Weak crude oil weighs on CAD (abort CAD longs).`
                  );
                }
                if (d.strong === 'JPY' && oilScore >= 2) {
                  riskAlerts.push(
                    isEs
                      ? `⚠️ Contexto Petróleo (+${oilScore}): Japón es importador neto de energía; crudo caro perjudica al JPY.`
                      : `⚠️ Oil Headwind (+${oilScore}): Japan is a net energy importer; surging crude weighs on JPY.`
                  );
                }
                if (['AUD', 'NZD', 'CAD', 'GBP'].includes(d.strong) && vixScore <= -2) {
                  riskAlerts.push(
                    isEs
                      ? `⚠️ Régimen Risk-Off (VIX ${vixScore}): Aversión al riesgo favorece refugios (CHF/JPY/USD) sobre ${d.strong}.`
                      : `⚠️ Risk-Off Regime (VIX ${vixScore}): Risk aversion favors havens (CHF/JPY/USD) over ${d.strong}.`
                  );
                }
                if ((d.weak === 'JPY' || d.weak === 'CHF') && vixScore <= -2) {
                  riskAlerts.push(
                    isEs
                      ? `⚠️ Veto VIX Risk-Off (${vixScore}): NO vender divisas refugio (${d.weak}) en picos de aversión al riesgo.`
                      : `⚠️ Risk-Off VIX Veto (${vixScore}): Do NOT short safe-haven (${d.weak}) during Risk-Off spikes.`
                  );
                }
                if (d.weak === 'AUD' && vixScore >= 2) {
                  riskAlerts.push(
                    isEs
                      ? `⚠️ Veto Risk-On AUD (Clase 52 · VIX +${vixScore}): Apetito por riesgo / materias primas al alza — evitar cortos swing en AUD.`
                      : `⚠️ AUD Risk-On Veto (Class 52 · VIX +${vixScore}): Falling VIX / booming commodities — avoid swing-shorting AUD.`
                  );
                }
                const tierBadge =
                  d.diff >= 6
                    ? {
                        label: isEs ? 'EXTREMA' : 'EXTREME',
                        classes: 'bg-amber-950/90 text-amber-300 border-amber-500/60'
                      }
                    : d.diff === 5
                    ? {
                        label: isEs ? 'ALTA' : 'HIGH',
                        classes: 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/50'
                      }
                    : d.diff === 4
                    ? {
                        label: isEs ? 'FUERTE' : 'STRONG',
                        classes: 'bg-indigo-950/90 text-indigo-300 border-indigo-500/40'
                      }
                    : {
                        label: isEs ? 'BASE' : 'BASE',
                        classes: 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line-strong)]'
                      };

                const strongCurrNet = strongData.currList.reduce((acc, item) => acc + item.score, 0);
                const weakCurrNet = weakData.currList.reduce((acc, item) => acc + item.score, 0);
                const hasCurrEvents = strongData.currList.length > 0 || weakData.currList.length > 0;
                const hasPriorConflict =
                  (strongData.prevTotal !== 0 && strongCurrNet !== 0 && Math.sign(strongData.prevTotal) !== Math.sign(strongCurrNet)) ||
                  (weakData.prevTotal !== 0 && weakCurrNet !== 0 && Math.sign(weakData.prevTotal) !== Math.sign(weakCurrNet));

                const freshnessBadge = !hasCurrEvents
                  ? {
                      label: isEs ? 'SOLO SESGO PREVIO' : 'PRIOR BIAS ONLY',
                      title: isEs
                        ? 'Sin catalizadores puntuados esta semana — válido en Semanas Escasas; verifica squawks en vivo y noticias próximas.'
                        : 'No fresh catalysts scored this week — valid in Scarcity Weeks; check live squawks & upcoming high-impact events.',
                      classes: 'bg-amber-950/80 text-amber-300 border-amber-500/50',
                    }
                  : hasPriorConflict
                  ? {
                      label: isEs ? 'CAMBIO DE SESGO' : 'DIRECTION SHIFT',
                      title: isEs
                        ? 'Los eventos de esta semana contradicen el sesgo de la semana previa.'
                        : 'This week’s scored events oppose the prior week’s bias.',
                      classes: 'bg-rose-950/80 text-rose-300 border-rose-500/50',
                    }
                  : {
                      label: isEs ? 'CONFIRMADO ESTA SEM.' : 'CONFIRMED THIS WEEK',
                      title: isEs
                        ? 'Catalizadores de esta semana confirman la dirección del par.'
                        : 'Current-week catalysts confirm the pair direction.',
                      classes: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
                    };

                return (
                  <div key={d.pair} className="macro-card p-4 sm:p-5 space-y-3 flex flex-col justify-start h-full">
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-3 gap-2">
                      <div>
                        <span className="text-[9px] text-[var(--ink-muted)] uppercase font-mono block">
                          {isEs ? 'Oportunidad Macro' : 'Macro Opportunity'}
                        </span>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-[var(--accent)] text-lg font-mono tracking-tight">{d.pair}</span>
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 border uppercase tracking-wider ${tierBadge.classes}`}>
                            {tierBadge.label}
                          </span>
                          <span
                            title={freshnessBadge.title}
                            className={`text-[9px] font-mono font-bold px-1.5 py-0.5 border uppercase tracking-wider ${freshnessBadge.classes}`}
                          >
                            {freshnessBadge.label}
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <span className={`${isBuy ? 'bg-emerald-950/90 text-emerald-400 border-emerald-500/50' : 'bg-rose-950/90 text-rose-400 border-rose-500/50'} border px-3 py-1 text-xs font-black block mb-1`}>
                          {d.actionBadge}
                        </span>
                        <span className="text-[10px] text-[var(--ink-muted)]">
                          {isEs ? 'Diferencial:' : 'Spread:'} <strong className="text-[var(--ink)]">{d.diff} pts</strong>
                        </span>
                      </div>
                    </div>

                    {riskAlerts.length > 0 && (
                      <div className="space-y-1">
                        {riskAlerts.map((alertMsg, rIdx) => (
                          <div key={rIdx} className="text-[10px] font-mono px-2.5 py-1.5 bg-amber-950/40 border border-amber-500/40 text-amber-200 leading-snug">
                            {alertMsg}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-sans">
                      {(() => {
                        const strongCard = (
                          <div key={`strong-${d.strong}`} className="bg-[var(--surface)] border border-emerald-500/30 p-3 space-y-2">
                            <div className="flex justify-between items-center border-b border-emerald-500/20 pb-1 font-mono">
                              <span className="font-bold text-emerald-400 text-xs">
                                {d.strong} ({d.strongScore > 0 ? `+${d.strongScore}` : d.strongScore})
                              </span>
                              <span className="text-[9px] text-emerald-500 font-bold uppercase">{isEs ? 'Fuerte' : 'Strong'}</span>
                            </div>
                            <div className="space-y-1.5">
                              <div className="space-y-1">
                                <span className="text-[9px] text-amber-300 font-mono font-bold uppercase tracking-wider block">
                                  📌 {isEs ? 'Sem. Previa' : 'Prior Week'} ({strongData.prevTotal > 0 ? '+' : ''}{strongData.prevTotal}):
                                </span>
                                {strongData.prevList.length > 0 ? (
                                  strongData.prevList.map((b, idx) => (
                                    <div key={idx} className="flex items-center justify-between text-[10px] text-[var(--ink)] bg-[var(--surface-2)]/60 px-2 py-0.5 border border-[var(--line)]">
                                      <span className="pr-1 truncate">{b.label}</span>
                                      <span className={`font-mono font-bold ${b.score > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {b.score > 0 ? '+' : ''}{b.score}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <span className="text-[9px] text-[var(--ink-muted)] italic block pl-1">{isEs ? 'Sin eventos previos' : 'No prior events'}</span>
                                )}
                              </div>

                              <div className="space-y-1 pt-1 border-t border-[var(--line)]">
                                <span className="text-[9px] text-[var(--accent)] font-mono font-bold uppercase tracking-wider block">
                                  ⚡ {isEs ? 'Esta Semana:' : 'This Week:'}
                                </span>
                                {strongData.currList.length > 0 ? (
                                  strongData.currList.map((b, idx) => (
                                    <div key={idx} className="flex items-center justify-between text-[10px] text-[var(--ink)] bg-[var(--surface-2)] px-2 py-0.5 border border-[var(--line-strong)]">
                                      <span className="pr-1 truncate">{b.label}</span>
                                      <span className={`font-mono font-bold ${b.score > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {b.score > 0 ? '+' : ''}{b.score}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <span className="text-[9px] text-[var(--ink-muted)] italic block pl-1">{isEs ? 'Pendiente evaluar' : 'Pending evaluation'}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        );

                        const weakCard = (
                          <div key={`weak-${d.weak}`} className="bg-[var(--surface)] border border-rose-500/30 p-3 space-y-2">
                            <div className="flex justify-between items-center border-b border-rose-500/20 pb-1 font-mono">
                              <span className="font-bold text-rose-400 text-xs">
                                {d.weak} ({d.weakScore > 0 ? `+${d.weakScore}` : d.weakScore})
                              </span>
                              <span className="text-[9px] text-rose-500 font-bold uppercase">{isEs ? 'Débil' : 'Weak'}</span>
                            </div>
                            <div className="space-y-1.5">
                              <div className="space-y-1">
                                <span className="text-[9px] text-amber-300 font-mono font-bold uppercase tracking-wider block">
                                  📌 {isEs ? 'Sem. Previa' : 'Prior Week'} ({weakData.prevTotal > 0 ? '+' : ''}{weakData.prevTotal}):
                                </span>
                                {weakData.prevList.length > 0 ? (
                                  weakData.prevList.map((b, idx) => (
                                    <div key={idx} className="flex items-center justify-between text-[10px] text-[var(--ink)] bg-[var(--surface-2)]/60 px-2 py-0.5 border border-[var(--line)]">
                                      <span className="pr-1 truncate">{b.label}</span>
                                      <span className={`font-mono font-bold ${b.score > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {b.score > 0 ? '+' : ''}{b.score}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <span className="text-[9px] text-[var(--ink-muted)] italic block pl-1">{isEs ? 'Sin eventos previos' : 'No prior events'}</span>
                                )}
                              </div>

                              <div className="space-y-1 pt-1 border-t border-[var(--line)]">
                                <span className="text-[9px] text-[var(--accent)] font-mono font-bold uppercase tracking-wider block">
                                  ⚡ {isEs ? 'Esta Semana:' : 'This Week:'}
                                </span>
                                {weakData.currList.length > 0 ? (
                                  weakData.currList.map((b, idx) => (
                                    <div key={idx} className="flex items-center justify-between text-[10px] text-[var(--ink)] bg-[var(--surface-2)] px-2 py-0.5 border border-[var(--line-strong)]">
                                      <span className="pr-1 truncate">{b.label}</span>
                                      <span className={`font-mono font-bold ${b.score > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {b.score > 0 ? '+' : ''}{b.score}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <span className="text-[9px] text-[var(--ink-muted)] italic block pl-1">{isEs ? 'Pendiente evaluar' : 'Pending evaluation'}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        );

                        // Match canonical pair order (BASE on left, QUOTE on right)
                        const baseCcy = d.pair.split('/')[0];
                        return baseCcy === d.strong ? [strongCard, weakCard] : [weakCard, strongCard];
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : divergences.length > 0 ? (
            <div className="p-6 text-center text-[var(--ink-muted)] bg-[#05060a] border border-[var(--line)] space-y-2.5">
              <p className="text-xs font-semibold text-[var(--ink)]">
                {isEs
                  ? 'Ninguna oportunidad coincide con los filtros seleccionados.'
                  : 'No opportunities match the selected filters.'}
              </p>
              <button
                type="button"
                onClick={resetDivergenceFilters}
                className="px-3.5 py-1.5 text-[11px] font-bold uppercase bg-[var(--accent)]/15 hover:bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/40 transition cursor-pointer"
              >
                {isEs ? 'Restablecer Filtros del Escáner' : 'Reset Scanner Filters'}
              </button>
            </div>
          ) : (
            <div className="p-6 text-center text-[var(--ink-muted)] bg-[#05060a] border border-[var(--line)] space-y-1">
              <span className="text-xl block mb-1">⚖️</span>
              <p className="text-xs font-semibold text-[var(--ink)]">
                {isEs 
                  ? 'Sin divergencias ≥ 3 puntos por ahora'
                  : 'No divergences ≥ 3 pts right now'}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                {isEs
                  ? 'Puntúa los eventos de abajo para calcular las divergencias.'
                  : 'Score the events below to calculate live divergences.'}
              </p>
            </div>
          )}
        </div>

        {/* 4. CONSOLIDATED QUANTITATIVE MATRIX */}
        <div className="macro-panel p-4 sm:p-5 space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-[var(--line)] pb-3 gap-2">
            <div>
              <span className="text-[var(--accent)] font-bold text-xs uppercase tracking-wider block font-mono">
                {isEs ? 'Matriz Semanal de Eventos (P1)' : 'Weekly Event Score Matrix (P1)'}
              </span>
              <p className="text-[10px] text-[var(--ink-muted)] font-sans mt-0.5">
                {isEs 
                  ? 'Base semana previa + eventos ponderados (BC ×1.5 · Duro ×1.25 · Blando ×0.5)'
                  : 'Prior week baseline + tier-weighted events (CB ×1.5 · Hard ×1.25 · Soft ×0.5)'}
              </p>
            </div>

            {/* Score scale legend + live session badge */}
            <div className="flex items-center gap-1.5 text-[9px] font-mono flex-wrap">
              <span
                title={isEs ? sessionStatus.detailEs : sessionStatus.detailEn}
                className={`px-2 py-0.5 border font-bold uppercase tracking-wider ${
                  sessionStatus.tone === 'optimal'
                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/50'
                    : sessionStatus.tone === 'caution'
                    ? 'bg-amber-950/70 text-amber-300 border-amber-500/50'
                    : 'bg-rose-950/70 text-rose-300 border-rose-500/50'
                }`}
              >
                {isEs ? sessionStatus.labelEs : sessionStatus.labelEn} · {sessionStatus.nyTime}
              </span>
              <span className="px-2 py-0.5 bg-emerald-950/80 text-emerald-300 border border-emerald-500/50 font-bold">{isEs ? '+4 a +10' : '+4 to +10'}</span>
              <span className="px-2 py-0.5 bg-yellow-950/70 text-yellow-300 border border-yellow-500/50 font-bold">{isEs ? '+1 a +3' : '+1 to +3'}</span>
              <span className="px-2 py-0.5 bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line-strong)] font-bold">0</span>
              <span className="px-2 py-0.5 bg-orange-950/70 text-orange-300 border border-orange-500/50 font-bold">{isEs ? '-1 a -3' : '-1 to -3'}</span>
              <span className="px-2 py-0.5 bg-rose-950/80 text-rose-300 border border-rose-500/50 font-bold">{isEs ? '-4 a -10' : '-4 to -10'}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 2xl:gap-8">
            {/* Section A: Forex Core */}
            <div className="table-touch-wrapper overflow-x-auto touch-scroll bg-[#05060a] p-3.5 sm:p-4 border border-[var(--line)]">
              <span className="text-[10px] font-bold text-[var(--accent)] uppercase tracking-wider block mb-2.5 font-mono">
                {isEs ? '// SECCIÓN A: DIVISAS G10' : '// SECTION A: G10 CURRENCIES'}
              </span>
              <table className="w-full text-xs text-left min-w-[320px]">
                <thead>
                  <tr className="text-[var(--ink-muted)] text-[10px] border-b border-[var(--line)] font-mono uppercase">
                    <th className="p-2">{isEs ? 'Divisa' : 'Currency'}</th>
                    <th className="p-2 text-center">{isEs ? 'Previo (Fijo)' : 'Prior (Fixed)'}</th>
                    <th className="p-2 text-center">{isEs ? 'Eventos (Auto)' : 'Events (Auto)'}</th>
                    <th className="p-2 text-center">{isEs ? 'Total Combinado' : 'Combined Total'}</th>
                  </tr>
                </thead>
                <tbody>
                  {forexCurrencies.map(asset => {
                    const prev = globalState.matrixPrev[asset] !== undefined ? globalState.matrixPrev[asset] : 0;
                    const ev = computedMatrix.events[asset] || 0;
                    const tot = computedMatrix.totals[asset] || 0;
                    const assetBlocks = Object.entries(globalState.categoryScores || {})
                      .filter(([, entry]) => entry && entry.ccy === asset && entry.score !== 0)
                      .map(([catId, entry]) => ({
                        categoryId: catId,
                        title: entry.title,
                        eventsSummary: entry.eventsSummary,
                        score: entry.score,
                        tier: classifyCefDataTier(`${entry.title || ''} ${entry.eventsSummary || ''}`, catId),
                      }));
                    const regime = analyzeWeeklyCurrencyRegime(prev, assetBlocks);
                    return (
                      <tr key={asset} className="border-b border-[var(--line)] hover:bg-[#0a0a0f] transition">
                        <td className="p-2 font-bold text-[var(--ink)]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`${getCurrencyBadgeClass(asset)} text-[10px] px-2.5 py-0.5 font-mono font-bold`}>
                              {asset}
                            </span>
                            {regime.effectiveBias === 'contradictory' ? (
                              <span
                                title={isEs ? regime.noteEs : regime.noteEn}
                                className="text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 bg-amber-950/80 text-amber-300 border border-amber-500/50"
                              >
                                {isEs ? 'CONTRAD.' : 'MIXED'}
                              </span>
                            ) : regime.hasHardSoftConflict ? (
                              <span
                                title={isEs ? regime.noteEs : regime.noteEn}
                                className="text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 bg-sky-950/70 text-sky-300 border border-sky-500/40"
                              >
                                {isEs ? 'DURO>BLANDO' : 'HARD>SOFT'}
                              </span>
                            ) : regime.weekType === 'abundance' ? (
                              <span
                                title={isEs ? regime.noteEs : regime.noteEn}
                                className="text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 bg-[var(--surface-2)] text-[var(--ink-muted)] border border-[var(--line)]"
                              >
                                {isEs ? 'DURO' : 'HARD'}
                              </span>
                            ) : prev !== 0 && ev === 0 ? (
                              <span
                                title={
                                  isEs
                                    ? 'Solo Sesgo Previo — sin eventos puntuados esta semana todavía.'
                                    : 'Prior Bias Only — no current-week scored events yet.'
                                }
                                className="text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 bg-amber-950/70 text-amber-300 border border-amber-500/50"
                              >
                                {isEs ? 'SOLO PREVIO' : 'PRIOR ONLY'}
                              </span>
                            ) : prev !== 0 && ev !== 0 && Math.sign(prev) !== Math.sign(ev) ? (
                              <span
                                title={
                                  isEs
                                    ? 'Los datos de esta semana contradicen el sesgo de la semana previa.'
                                    : 'This week’s prints oppose last week’s prior bias.'
                                }
                                className="text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 bg-rose-950/70 text-rose-300 border border-rose-500/50"
                              >
                                {isEs ? 'GIRO' : 'FLIP'}
                              </span>
                            ) : ev !== 0 ? (
                              <span
                                title={isEs ? regime.noteEs : regime.noteEn}
                                className="text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 bg-[var(--surface-2)] text-[var(--ink-muted)] border border-[var(--line)]"
                              >
                                {isEs ? 'ESCASA' : 'SCARCITY'}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="p-2 text-center text-[var(--ink-muted)] font-mono">
                          <input
                            type="number"
                            step="any"
                            value={prev}
                            onChange={e => updatePrevMatrix(asset, e.target.value)}
                            className="w-14 bg-[var(--bg)] border border-[var(--line-strong)] px-1.5 py-1 text-center text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)] font-mono font-bold"
                          />
                        </td>
                        <td className="p-2 text-center font-mono text-xs text-[var(--ink)] font-bold">
                          {formatWeightedScore(ev)}
                        </td>
                        <td className="p-2 text-center font-mono text-xs">
                          <span className={`px-2.5 py-1 inline-block ${getScoreScaleStyle(tot)}`}>
                            {formatWeightedScore(tot)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Section B: Commodities & Cross-Asset Risk */}
            <div className="table-touch-wrapper overflow-x-auto touch-scroll bg-[#05060a] p-3.5 sm:p-4 border border-[var(--line)]">
              <span className="text-[10px] font-bold text-[var(--accent)] uppercase tracking-wider block mb-2.5 font-mono">
                {isEs ? '// SECCIÓN B: INTERMERCADO Y RIESGO' : '// SECTION B: INTERMARKET & RISK'}
              </span>
              <table className="w-full text-xs text-left min-w-[340px]">
                <thead>
                  <tr className="text-[var(--ink-muted)] text-[10px] border-b border-[var(--line)] font-mono uppercase">
                    <th className="p-2">{isEs ? 'Activo' : 'Asset'}</th>
                    <th className="p-2 text-center">{isEs ? 'Previo (Fijo)' : 'Prior (Fixed)'}</th>
                    <th className="p-2 text-center">{isEs ? 'Evaluación' : 'Rating'}</th>
                    <th className="p-2 text-center">{isEs ? 'Total Combinado' : 'Combined Total'}</th>
                  </tr>
                </thead>
                <tbody>
                  {intermarketAssets.map(item => {
                    const prev = globalState.matrixPrev[item.id] !== undefined ? globalState.matrixPrev[item.id] : 0;
                    const curScore = globalState.intermarketScores[item.id] || 0;
                    const tot = computedMatrix.totals[item.id] || 0;

                    return (
                      <tr key={item.id} className="border-b border-[var(--line)] hover:bg-[#0a0a0f] transition">
                        <td className="p-2 font-bold text-[var(--ink)] text-xs">{item.name}</td>
                        <td className="p-2 text-center text-[var(--ink-muted)] font-mono">
                          <input
                            type="number"
                            value={prev}
                            onChange={e => updatePrevMatrix(item.id, e.target.value)}
                            className="w-14 bg-[var(--bg)] border border-[var(--line-strong)] px-1.5 py-1 text-center text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)] font-mono font-bold"
                          />
                        </td>
                        <td className="p-2 text-center font-mono">
                          <div className="flex items-center justify-center gap-1">
                            {[2, 1, 0, -1, -2].map(scoreOption => {
                              const isActive = curScore === scoreOption;
                              const activeClass =
                                scoreOption === 2
                                  ? 'bg-emerald-600 text-white border-emerald-400 shadow-sm'
                                  : scoreOption === 1
                                  ? 'bg-emerald-500 text-white border-emerald-400 shadow-sm'
                                  : scoreOption === 0
                                  ? 'bg-[var(--surface-2)] text-white border-[var(--line-strong)] shadow-sm'
                                  : scoreOption === -1
                                  ? 'bg-rose-500 text-white border-rose-400 shadow-sm'
                                  : 'bg-rose-700 text-white border-rose-500 shadow-sm';

                              return (
                                <button
                                  key={scoreOption}
                                  type="button"
                                  onClick={() => setIntermarketScore(item.id, scoreOption)}
                                  className={`w-7 h-7 sm:w-8 sm:h-7 inline-flex items-center justify-center text-[10px] font-bold border transition cursor-pointer ${
                                    isActive
                                      ? activeClass
                                      : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--line-strong)]'
                                  }`}
                                >
                                  {scoreOption > 0 ? `+${scoreOption}` : scoreOption}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="p-2 text-center font-mono text-xs">
                          <span className={`px-2.5 py-1 inline-block ${getScoreScaleStyle(tot)}`}>
                            {tot > 0 ? `+${tot}` : tot}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 5. CALENDAR FILTER BAR */}
        <div className="macro-panel p-3.5 flex flex-col md:flex-row gap-3 justify-between items-center text-xs font-mono">
          <div className="flex items-center gap-1.5 flex-wrap w-full md:w-auto">
            <span className="text-[var(--ink-muted)] text-[10px] font-bold uppercase mr-1">
              {isEs ? 'Filtrar:' : 'Filter:'}
            </span>
            {['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNH'].map(c => {
              const isSelected = activeCurrencyFilter === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setActiveCurrencyFilter(c)}
                  className={`px-3 py-1.5 font-bold cursor-pointer transition text-[11px] sm:text-xs min-h-[38px] flex items-center justify-center ${
                    isSelected
                      ? 'bg-[var(--ink)] text-[var(--bg)]'
                      : 'bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink)] hover:bg-[var(--surface-2)] hover:border-[var(--line-strong)]'
                  }`}
                >
                  {c === 'ALL' ? (isEs ? 'TODAS' : 'ALL') : c}
                </button>
              );
            })}

          </div>

          <div className="w-full md:w-auto flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={isEs ? '🔍 Buscar evento...' : '🔍 Search event...'}
              className="w-full md:w-56 bg-[#030305] border border-[var(--line)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)] font-mono min-h-[36px]"
            />
          </div>
        </div>

        {/* 6. INTERACTIVE WEEKLY CALENDAR & SENTIMENT GRADING */}
        <div className="space-y-6">
          {sortCalendarDayKeys(Object.keys(globalState.daysData)).map(day => {
            const canonicalBlocks = canonicalDayBlocks[day] || [];
            if (canonicalBlocks.length === 0) return null;

            const q = searchQuery.trim().toLowerCase();
            const blocks = canonicalBlocks
              .filter(block => activeCurrencyFilter === 'ALL' || block.ccy === activeCurrencyFilter)
              .map(block => {
                if (!q) return block;
                const matchingEvents = block.events.filter(
                  e =>
                    (e.event || '').toLowerCase().includes(q) ||
                    translateMacroEvent(e.event || '', language).toLowerCase().includes(q) ||
                    (e.ccy || '').toLowerCase().includes(q)
                );
                return { ...block, events: matchingEvents };
              })
              .filter(block => block.events.length > 0);

            if (blocks.length === 0) return null;

            const visibleEventCount = blocks.reduce((sum, b) => sum + b.events.length, 0);
            const formattedDayTitle = formatDayLabel(day, isEs);

            return (
              <div
                key={day}
                className="day-card space-y-4 overflow-hidden"
              >
                {/* Day Header */}
                <div className="bg-[#0b0f19] border-b border-[var(--line)] px-4 sm:px-5 py-3.5 flex justify-between items-center">
                  <div className="flex items-center gap-2 bg-[var(--accent)]/10 border border-[var(--accent)]/40 px-3 py-1.5 text-[var(--accent)] font-bold font-mono text-xs shadow-sm">
                    <span>📅</span>
                    <span className="tracking-wider">{formattedDayTitle}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[10px]">
                    <span className="text-[var(--ink-muted)] bg-[var(--surface-2)] px-2.5 py-0.5 border border-[var(--line-strong)] font-bold">
                      {visibleEventCount} {isEs ? 'Eventos' : 'Events'}
                    </span>
                  </div>
                </div>

                {/* Day Table with touch scroll */}
                <div className="table-touch-wrapper px-3 sm:px-4 overflow-x-auto touch-scroll">
                  <table className="w-full text-left text-xs font-mono border-collapse table-fixed min-w-[620px]">
                    <thead>
                      <tr className="text-[var(--ink-muted)] text-[10px] border-b border-[var(--line)] uppercase tracking-wider">
                        <th className="p-2.5 w-[10%]">{isEs ? 'Hora' : 'Time (UTC)'}</th>
                        <th className="p-2.5 w-[10%]">{isEs ? 'Divisa' : 'Currency'}</th>
                        <th className="p-2.5 w-[44%]">{isEs ? 'Evento Económico' : 'Economic Indicator'}</th>
                        <th className="p-2.5 w-[12%]">{isEs ? 'Actual' : 'Actual'}</th>
                        <th className="p-2.5 w-[12%]">{isEs ? 'Pronóstico' : 'Forecast'}</th>
                        <th className="p-2.5 w-[12%]">{isEs ? 'Previo' : 'Previous'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blocks.map(block => {
                        const scoreObj = globalState.categoryScores[block.categoryId];
                        const currentScore = scoreObj ? scoreObj.score : 0;
                        const summaryText = block.summaryText;

                        return (
                          <React.Fragment key={block.categoryId}>
                            {block.events.map((item, itemIdx) => {
                              const rowClass = itemIdx % 2 === 0
                                ? 'bg-transparent border-b border-[var(--line)]'
                                : 'bg-[var(--surface-2)]/40 border-b border-[var(--line)]';

                              return (
                                <tr key={`${item.event}-${itemIdx}`} className={`${rowClass} hover:bg-[var(--surface-2)]/40 transition`}>
                                  <td className="p-2.5 text-[var(--ink-muted)] font-mono text-[11px] font-bold">{item.time ? translateMacroEvent(item.time, language) : '—'}</td>
                                  <td className="p-2.5">
                                    <span className={`${getCurrencyBadgeClass(item.ccy)} px-2 py-0.5 font-bold text-[9px] tracking-wide`}>
                                      {item.ccy}
                                    </span>
                                  </td>
                                  <td className="p-2.5 font-sans text-xs font-medium truncate pr-2">
                                    <span className="text-[var(--ink)] truncate">
                                      {translateMacroEvent(item.event, language)}
                                    </span>
                                  </td>
                                  <td className="p-2.5 font-bold text-[var(--ink)] font-mono truncate">{item.actual || '—'}</td>
                                  <td className="p-2.5 text-[var(--ink-muted)] font-mono truncate">{item.forecast || '—'}</td>
                                  <td className="p-2.5 text-[var(--ink-muted)] font-mono truncate">{item.previous || '—'}</td>
                                </tr>
                              );
                            })}

                            {/* Group Sentiment Assessment Box */}
                            {(() => {
                              const cefEval = evaluateCefEventBlock(block.events, block.categoryId, block.smartTitle);
                              const tierClass =
                                cefEval.tier === 'cb_king'
                                  ? 'bg-purple-950/70 text-purple-300 border-purple-500/50'
                                  : cefEval.tier === 'hard'
                                  ? 'bg-amber-950/70 text-amber-300 border-amber-500/50'
                                  : 'bg-zinc-900/80 text-zinc-400 border-zinc-700/60';
                              const evalBadgeClass =
                                cefEval.status === 'mixed'
                                  ? 'bg-amber-950/70 text-amber-300 border-amber-500/50'
                                  : cefEval.status === 'in_line'
                                  ? 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line-strong)]'
                                  : cefEval.status === 'directional'
                                  ? cefEval.suggestedScore > 0
                                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/50'
                                    : 'bg-rose-950/70 text-rose-300 border-rose-500/50'
                                  : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)]';
                              const canAutoApply =
                                cefEval.status === 'directional' ||
                                cefEval.status === 'in_line' ||
                                cefEval.status === 'mixed';

                              return (
                                <tr>
                                  <td colSpan={6} className="py-2.5 px-1">
                                    <div className="bg-gradient-to-r from-amber-950/20 via-zinc-900/40 to-zinc-900/20 border border-amber-500/30 p-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 my-1">
                                      <div className="flex flex-col gap-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="text-amber-400 text-xs shrink-0">📊</span>
                                          <span className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 border shrink-0 ${tierClass}`}>
                                            {getCefTierLabel(cefEval.tier, language)}
                                          </span>
                                          <span className="text-xs font-bold text-amber-200 tracking-wide">
                                            {block.smartTitle}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {canAutoApply ? (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setCategoryScore(
                                                  block.categoryId,
                                                  block.ccy,
                                                  cefEval.suggestedScore,
                                                  block.smartTitle,
                                                  summaryText
                                                )
                                              }
                                              title={
                                                isEs
                                                  ? 'Haz clic para aplicar la sugerencia CEF'
                                                  : 'Click to apply CEF suggestion'
                                              }
                                              className={`text-[9px] font-mono font-bold px-2 py-0.5 border transition cursor-pointer hover:brightness-110 ${evalBadgeClass}`}
                                            >
                                              CEF: {isEs ? cefEval.reasonEs : cefEval.reasonEn}
                                            </button>
                                          ) : (
                                            <span className={`text-[9px] font-mono px-2 py-0.5 border ${evalBadgeClass}`}>
                                              CEF: {isEs ? cefEval.reasonEs : cefEval.reasonEn}
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1.5 font-mono shrink-0 self-end sm:self-auto">
                                        <span className="text-[10px] text-[var(--ink-muted)] mr-1 uppercase">
                                          {isEs ? 'Puntuación:' : 'Score:'}
                                        </span>
                                        {[2, 1, 0, -1, -2].map(scoreVal => {
                                          const isScoreActive = currentScore === scoreVal;
                                          const activeColor =
                                            scoreVal === 2
                                              ? 'bg-emerald-600 text-white border-emerald-400 shadow-sm'
                                              : scoreVal === 1
                                              ? 'bg-emerald-500 text-white border-emerald-300 shadow-sm'
                                              : scoreVal === 0
                                              ? 'bg-[var(--surface-2)] text-white border-[var(--line-strong)] shadow-sm'
                                              : scoreVal === -1
                                              ? 'bg-rose-500 text-white border-rose-400 shadow-sm'
                                              : 'bg-rose-700 text-white border-rose-500 shadow-sm';

                                          return (
                                            <button
                                              key={scoreVal}
                                              type="button"
                                              onClick={() => setCategoryScore(block.categoryId, block.ccy, scoreVal, block.smartTitle, summaryText)}
                                              className={`w-8 h-7 sm:w-8 sm:h-6 inline-flex items-center justify-center text-[10px] font-bold border transition cursor-pointer ${
                                                isScoreActive
                                                  ? activeColor
                                                  : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                                              }`}
                                            >
                                              {scoreVal > 0 ? `+${scoreVal}` : scoreVal}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })()}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Day Notes Textarea */}
                <div className="px-3 sm:px-4 pb-4">
                  <textarea
                    value={globalState.dailyNotes[day] || ''}
                    onChange={e => updateDailyNote(day, e.target.value)}
                    rows={1.5}
                    placeholder={isEs
                      ? `Notas para ${formattedDayTitle} (discursos, noticias inesperadas)...`
                      : `Notes for ${formattedDayTitle} (unscheduled speeches, breaking news)...`}
                    className="w-full bg-[#030305] border border-[var(--line)] p-2.5 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]/50 font-mono transition placeholder-zinc-600"
                  />
                </div>
              </div>
            );
          })}
        </div>

      </div>

      {/* IN-APP CONFIRMATION MODAL (Reliable inside iframes & mobile) */}
      {confirmModal?.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 overflow-y-auto overscroll-contain animate-in fade-in duration-200">
          <div className="bg-[var(--surface)] border border-[var(--line-strong)] rounded-[2px] max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 font-sans text-left [contain:layout_style_paint]">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${confirmModal.confirmStyle === 'danger' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'}`}>
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[var(--ink)] tracking-wide">
                {confirmModal.title}
              </h3>
            </div>
            <p className="text-xs text-[var(--ink)] leading-relaxed whitespace-pre-line font-mono bg-[var(--bg-subtle)] border border-[var(--line)] p-3.5 rounded-[2px]">
              {confirmModal.message}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-3.5 py-2 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)] border border-[var(--line)] rounded transition cursor-pointer min-h-[36px]"
              >
                {confirmModal.cancelText}
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className={`px-4 py-2 text-xs font-bold rounded transition cursor-pointer min-h-[36px] ${
                  confirmModal.confirmStyle === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-black'
                }`}
              >
                {confirmModal.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP NOTIFICATION TOAST */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-[2px] shadow-2xl text-xs font-mono border animate-in slide-in-from-bottom duration-300 bg-[var(--surface)] border-[var(--accent)]/50 text-[var(--accent)]">
          {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
          {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
          {toast.type === 'info' && <Info className="w-4 h-4 text-[var(--accent)] shrink-0" />}
          <span className="leading-tight">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-2 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* WEEKLY MACRO RISK REPORT MODAL */}
      {/* PASTE RAW INVESTING.COM MODAL */}
      {isPasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 overflow-y-auto overscroll-contain">
          <div className="bg-[var(--surface)] border border-[var(--line-strong)] max-w-2xl w-full p-5 space-y-4 shadow-2xl font-mono [contain:layout_style_paint]">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink)] uppercase tracking-wider">
                <ClipboardPaste size={15} className="text-[var(--accent)]" />
                <span>{isEs ? 'Pegar Calendario de Investing.com (Sin Gemini)' : 'Paste Raw Investing.com Calendar (No Gemini)'}</span>
              </div>
              <button type="button" onClick={() => setIsPasteModalOpen(false)} className="text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] font-sans">
              {isEs
                ? 'Copia la tabla de Investing.com (Ctrl+C) y pégala aquí. Separa fechas, horas y valores Actual/Pronóstico/Previo automáticamente.'
                : 'Copy rows from Investing.com (Ctrl+C) and paste below. It splits dates, times, and Actual/Forecast/Previous values automatically.'}
            </p>
            <textarea
              value={rawPasteText}
              onChange={(e) => setRawPasteText(e.target.value)}
              rows={9}
              placeholder={isEs ? 'Pega aquí el texto copiado de Investing.com...' : 'Paste raw Investing.com economic calendar text here...'}
              className="w-full bg-[var(--bg)] border border-[var(--line)] p-3 text-xs text-[var(--ink)] font-mono outline-none focus:border-[var(--accent)]"
            />
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsPasteModalOpen(false)}
                className="h-9 px-3.5 text-[11px] uppercase bg-[var(--bg)] text-[var(--ink-muted)] border border-[var(--line)] cursor-pointer"
              >
                {isEs ? 'Cancelar' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleProcessRawPaste(true)}
                className="h-9 px-3.5 text-[11px] uppercase bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line-strong)] font-semibold cursor-pointer"
              >
                {isEs ? 'Procesar + Descargar CSV' : 'Parse + Download CSV'}
              </button>
              <button
                type="button"
                onClick={() => handleProcessRawPaste(false)}
                className="h-9 px-4 text-[11px] uppercase bg-[var(--ink)] text-[var(--bg)] font-bold cursor-pointer"
              >
                {isEs ? 'Procesar y Cargar' : 'Parse & Load'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isReportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-black/90 overflow-y-auto overscroll-contain">
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden [contain:layout_style_paint]">
            {/* Modal Header */}
            <div className="p-4 border-b border-[var(--line)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-[var(--accent)]" />
                <span className="text-xs font-bold text-[var(--ink)] uppercase tracking-wider font-mono">
                  {isEs ? 'Reporte Semanal Macro (PDF / Imprimir)' : 'Weekly Macro Report (PDF / Print)'}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handlePrintReport}
                  className="px-3.5 py-1.5 bg-[var(--accent)] hover:bg-[var(--ink)] text-[var(--bg)] text-xs font-bold rounded flex items-center gap-1.5 transition cursor-pointer shadow-sm min-h-[34px]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {isEs ? 'Imprimir / Guardar PDF' : 'Print / Save PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadHTMLReport}
                  className="px-3 py-1.5 bg-[var(--surface-2)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line-strong)] text-xs rounded flex items-center gap-1.5 transition cursor-pointer min-h-[34px]"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isEs ? 'Descargar HTML' : 'Download HTML'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyReportText}
                  className="px-3 py-1.5 bg-[var(--surface-2)] hover:bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--line-strong)] text-xs rounded flex items-center gap-1.5 transition cursor-pointer min-h-[34px]"
                >
                  {copiedReportText ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {isEs ? (copiedReportText ? 'Copiado' : 'Copiar Texto') : (copiedReportText ? 'Copied' : 'Copy Text')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(false)}
                  className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] rounded transition cursor-pointer ml-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Preview Body (Isolated iframe prevents global CSS leakage and enables clean report printing) */}
            <div className="bg-white flex-grow overflow-hidden">
              <iframe
                ref={reportIframeRef}
                title="Kairos Weekly Macro Report"
                srcDoc={generateReportHTML()}
                sandbox="allow-modals allow-same-origin"
                className="w-full h-full min-h-[65vh] border-0 bg-white"
              />
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
