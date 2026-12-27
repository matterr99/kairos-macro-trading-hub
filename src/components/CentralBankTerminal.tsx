import { useState } from 'react';
import {
  Landmark,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  Calendar,
  Clock,
  Activity,
  Download,
  RefreshCw,
  AlertTriangle,
  TrendingUp,
  Grid3X3,
  BarChart3,
  ArrowLeftRight,
  SlidersHorizontal,
  Edit3,
  Check,
  X,
  RotateCcw,
} from 'lucide-react';
import { CentralBankTerminalProps, CentralBankRateData } from '../types/centralBank';
import { useCentralBankRates } from '../hooks/useCentralBankRates';
import {
  BANK_CHART_COLORS,
  formatMeetingDateShort,
  getMeetingCountdown,
} from '../utils/centralBankUtils';
import {
  FxCarryMatrix,
  OverviewCycleCharts,
  RateDifferentialChart,
  SingleBankHistoryChart,
  YieldLadderAndTimeline,
} from './CentralBankCharts';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';

type SortColumn = 'nextMeeting' | 'name' | 'rate' | 'momDelta' | 'delta12m' | 'stance';
type OverviewChartTab = 'cycles' | 'spread' | 'carry' | 'ladder';

export function CentralBankTerminal({
  language = 'en',
  onSelectBank,
  onReturnToHub,
  className = '',
}: CentralBankTerminalProps) {
  const isEs = language === 'es';
  const {
    data,
    isLoading,
    error,
    refetch,
    isLiveConnected,
    liveCount,
    hasLiveHistory,
    lastUpdated,
    activeOverrides,
    setManualRateOverride,
    clearManualRateOverride,
  } = useCentralBankRates();

  const [editingBankCode, setEditingBankCode] = useState<string | null>(null);
  const [editingRateInput, setEditingRateInput] = useState<string>('');

  const [selectedBankKey, setSelectedBankKey] = useState<string>('Overview');
  const [overviewTab, setOverviewTab] = useState<OverviewChartTab>('cycles');
  const [spreadPair, setSpreadPair] = useState<[string, string]>(['FED', 'ECB']);
  const [sortColumn, setSortColumn] = useState<SortColumn>('nextMeeting');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [whatIfBps, setWhatIfBps] = useState<number>(0);

  const currentBank: CentralBankRateData | undefined =
    selectedBankKey !== 'Overview' ? data[selectedBankKey] : undefined;

  const toggleSort = (col: SortColumn) => {
    if (sortColumn === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortColumn(col);
      setSortAsc(true);
    }
  };

  const renderSortIcon = (col: SortColumn) => {
    if (sortColumn !== col) {
      return <ArrowUpDown className="w-3 h-3 inline ml-1 text-[var(--ink-faint)]" />;
    }
    return sortAsc ? (
      <ArrowUp className="w-3 h-3 inline ml-1 text-[var(--accent)]" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1 text-[var(--accent)]" />
    );
  };

  const handleBankSelect = (key: string) => {
    setSelectedBankKey(key);
    setWhatIfBps(0);
    onSelectBank?.(key);
  };

  const handleExportJSON = () => {
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kairos-central-banks-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const bankRows = Object.values(data).sort((a, b) => {
    let valA: string | number;
    let valB: string | number;

    if (sortColumn === 'name') {
      valA = a.name;
      valB = b.name;
    } else if (sortColumn === 'rate') {
      valA = a.latestRate;
      valB = b.latestRate;
    } else if (sortColumn === 'momDelta') {
      valA = a.momDeltaBps;
      valB = b.momDeltaBps;
    } else if (sortColumn === 'delta12m') {
      valA = a.delta12mBps;
      valB = b.delta12mBps;
    } else if (sortColumn === 'stance') {
      valA = a.policyStance.score;
      valB = b.policyStance.score;
    } else {
      valA = new Date(a.nextMeeting).getTime();
      valB = new Date(b.nextMeeting).getTime();
    }

    if (valA < valB) return sortAsc ? -1 : 1;
    if (valA > valB) return sortAsc ? 1 : -1;
    return 0;
  });

  const translateStanceLabel = (label: string) => {
    if (!isEs) return label;
    const map: Record<string, string> = {
      'Hiking Cycle': 'Ciclo de Subidas',
      'Cutting Cycle': 'Ciclo de Recortes',
      'Easing Pause': 'Pausa tras Recortes',
      'Restrictive Hold': 'Pausa Restrictiva',
      'On Hold': 'En Pausa',
    };
    return map[label] || label;
  };

  const allBanks = Object.values(data);
  const upNextBank =
    [...allBanks].sort(
      (a, b) => new Date(a.nextMeeting).getTime() - new Date(b.nextMeeting).getTime()
    )[0] || bankRows[0];

  const yieldSorted = [...allBanks].sort((a, b) => b.latestRate - a.latestRate);
  const highYieldBank = yieldSorted[0];
  const lowYieldBank = yieldSorted[yieldSorted.length - 1];
  const highLowSpreadBps =
    highYieldBank && lowYieldBank
      ? Math.round((highYieldBank.latestRate - lowYieldBank.latestRate) * 100)
      : 0;

  const headerActions = (
    <>
      <button
        type="button"
        onClick={() => refetch()}
        disabled={isLoading}
        className="h-9 px-3.5 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--ink)] border border-[var(--line-strong)] text-[11px] font-semibold uppercase tracking-[0.08em] transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${isLoading ? 'animate-spin' : ''}`} />
        <span>{isLoading ? (isEs ? 'Sincronizando...' : 'Syncing...') : isEs ? 'Sincronizar' : 'Sync Data'}</span>
      </button>

      <button
        type="button"
        onClick={handleExportJSON}
        className="h-9 px-3.5 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--ink-secondary)] border border-[var(--line)] text-[11px] font-semibold uppercase tracking-[0.08em] transition cursor-pointer flex items-center gap-1.5"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isEs ? 'Exportar JSON' : 'Export JSON'}</span>
      </button>

      <select
        value={selectedBankKey}
        onChange={(e) => handleBankSelect(e.target.value)}
        aria-label={isEs ? 'Seleccionar Banco Central' : 'Select Central Bank'}
        className="h-9 w-full sm:w-auto max-w-full min-w-0 bg-[var(--surface)] border border-[var(--line-strong)] text-[var(--ink)] text-xs px-3 rounded-[2px] outline-none focus:border-[var(--accent)] font-mono cursor-pointer"
      >
        <option value="Overview">
          {isEs ? 'Resumen (Todos los Bancos)' : 'Overview (All Banks)'}
        </option>
        {allBanks.map((b) => (
          <option key={b.code} value={b.code}>
            {b.name}
          </option>
        ))}
      </select>
    </>
  );

  return (
    <div className={`w-full bg-[var(--bg)] text-[var(--ink)] transition-colors ${className}`}>
      <ToolHeader
        onReturnToHub={onReturnToHub}
        language={language}
        eyebrow={isEs ? 'PILAR 5 · POLÍTICA MONETARIA' : 'PILLAR 5 · MONETARY POLICY'}
        tags={[
          'G10 CENTRAL BANKS',
          isLiveConnected
            ? isEs
              ? `EN VIVO (${liveCount}/8)`
              : `LIVE (${liveCount}/8)`
            : isLoading
            ? isEs
              ? 'SINCRONIZANDO...'
              : 'SYNCING...'
            : isEs
            ? 'DATOS BASE'
            : 'FALLBACK DATA',
        ]}
        title={isEs ? 'P5 · Terminal de Bancos Centrales' : 'P5 · Central Bank Terminal'}
        subtitle={
          isEs
            ? 'Tasas oficiales (24M BIS/FRED), spreads 1v1, matriz de carry FX y próximas decisiones.'
            : 'Live policy rate cycles (24M BIS/FRED), 1v1 spreads, FX carry matrix, and upcoming decisions.'
        }
        actions={headerActions}
      />

      <ToolGuide
        language={language}
        title={isEs ? 'Terminal de Bancos Centrales' : 'Central Bank Terminal'}
        whatItDoes={
          isEs
            ? 'Sigue las tasas de los 8 bancos centrales del G10, su historial de 24 meses, diferenciales de carry y próximas reuniones.'
            : 'Tracks official rates for all 8 G10 central banks, 24-month rate history, 1v1 spreads, FX carry matrix, and meeting dates.'
        }
        steps={
          isEs
            ? [
                'Mira qué bancos están subiendo o bajando tasas en Ciclos de Tasas (6M / 12M / 24M).',
                'Usa Spread 1v1 o la Matriz Carry FX para ver el diferencial de tasas entre cualquier par G10.',
                'Haz clic en un banco para ver sus últimos 12 datos y probar un cambio de ±25 bps en el carry.',
              ]
            : [
                'See which G10 banks are hiking or cutting in the 6M / 12M / 24M Policy Cycles charts.',
                'Open 1v1 Spread or click any cell in the FX Carry Matrix to compare rate differentials between two currencies.',
                'Click any bank to see its last 12 rate prints, next meetings, and ±25 bps what-if carry impact.',
              ]
        }
        keyRule={
          isEs
            ? 'Las tasas mandan en Forex: empareja la divisa con tasas altas o subiendo contra la de tasas bajas o recortando.'
            : 'Interest rates are king in FX: pair high or hiking currencies against low or cutting ones.'
        }
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 font-mono">
        {/* API STATUS BANNER */}
        {!isLoading && (!isLiveConnected || liveCount < 8 || Boolean(error)) && (
          <div className="bg-[var(--surface)] border border-[#F59E0B]/40 rounded-[2px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5 sm:mt-0" />
              <div className="font-sans text-[var(--ink-secondary)] leading-relaxed">
                <span className="font-mono font-semibold text-[#F59E0B] uppercase tracking-wider text-[11px] mr-2">
                  {isLiveConnected && liveCount < 8
                    ? isEs
                      ? `En Vivo Parcial (${liveCount}/8)`
                      : `Partial Live (${liveCount}/8)`
                    : isEs
                    ? 'Datos Base'
                    : 'Fallback Data'}
                </span>
                {error
                  ? isEs
                    ? `Fuente en vivo degradada (${error}). Mostrando tasas base donde falten.`
                    : `${error}`
                  : isEs
                  ? 'Mostrando tasas base. Haz clic en Sincronizar para actualizar.'
                  : 'Showing fallback rates. Click Sync Data to refresh.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isLoading}
              className="px-3 py-1.5 rounded-[2px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--line-strong)] text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink)] cursor-pointer shrink-0 self-start sm:self-auto"
            >
              {isEs ? 'Reintentar' : 'Retry Sync'}
            </button>
          </div>
        )}

        {/* VIEW 1: OVERVIEW ANALYTICS + MATRIX TABLE */}
        {selectedBankKey === 'Overview' && (
          <div className="space-y-6">
            {/* 3-KPI SUMMARY STRIP */}
            {upNextBank && highYieldBank && lowYieldBank && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => handleBankSelect(upNextBank.code)}
                  className="macro-panel p-4 text-left hover:border-[var(--accent)] transition cursor-pointer space-y-1.5 border-l-2 border-l-[#3B82F6]"
                >
                  <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest">
                    <span>{isEs ? 'PRÓXIMA DECISIÓN' : 'NEXT DECISION'}</span>
                    <Calendar className="w-3.5 h-3.5 text-[var(--accent)]" />
                  </div>
                  <div className="text-base sm:text-lg font-semibold text-[var(--ink)] tracking-tight flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: BANK_CHART_COLORS[upNextBank.code] || '#3B82F6' }}
                    />
                    <span className="truncate">{upNextBank.name}</span>
                  </div>
                  <div className="text-[11px] text-[var(--accent)] font-mono flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    <span>
                      {formatMeetingDateShort(upNextBank.nextMeeting)} ·{' '}
                      {getMeetingCountdown(upNextBank.nextMeeting).text}
                    </span>
                  </div>
                </button>

                <div className="macro-panel p-4 space-y-1.5 border-l-2 border-l-[#10B981]">
                  <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest">
                    <span>
                      {isEs ? 'TASA Y POSTURA' : 'RATE & STANCE'} ({upNextBank.code})
                    </span>
                    <Landmark className="w-3.5 h-3.5 text-[#10B981]" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base sm:text-lg font-semibold text-[var(--ink)] tabular-nums">
                      {upNextBank.latestRate.toFixed(2)}%
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[9px] font-semibold border rounded-[2px] ${upNextBank.policyStance.badgeClass}`}
                    >
                      {translateStanceLabel(upNextBank.policyStance.label)}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
                    Obs: {upNextBank.latestDate} · 12M:{' '}
                    <span
                      className={
                        upNextBank.delta12mBps > 0
                          ? 'text-[#10B981]'
                          : upNextBank.delta12mBps < 0
                          ? 'text-[#EF4444]'
                          : 'text-[var(--ink)]'
                      }
                    >
                      {upNextBank.delta12mBps > 0 ? `+${upNextBank.delta12mBps}` : upNextBank.delta12mBps} bps
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSpreadPair([highYieldBank.code, lowYieldBank.code]);
                    setOverviewTab('spread');
                  }}
                  className="macro-panel p-4 text-left hover:border-[var(--accent)] transition cursor-pointer space-y-1.5 border-l-2 border-l-[#F59E0B]"
                >
                  <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest">
                    <span>{isEs ? 'SPREAD G10 (MÁX − MÍN)' : 'G10 YIELD SPREAD (HIGH − LOW)'}</span>
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#F59E0B]" />
                  </div>
                  <div className="text-base sm:text-lg font-semibold text-[#10B981] tabular-nums">
                    +{highLowSpreadBps} bps
                  </div>
                  <div className="text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
                    {highYieldBank.code} ({highYieldBank.latestRate.toFixed(2)}%) vs{' '}
                    {lowYieldBank.code} ({lowYieldBank.latestRate.toFixed(2)}%)
                  </div>
                </button>
              </div>
            )}

            {/* 4-TAB ANALYTICS SWITCHER */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-3">
                {[
                  {
                    id: 'cycles' as OverviewChartTab,
                    label: isEs ? 'Ciclos de Tasas (24M)' : 'Policy Cycles (24M)',
                    icon: TrendingUp,
                  },
                  {
                    id: 'spread' as OverviewChartTab,
                    label: isEs ? 'Spread 1v1' : '1v1 Spread',
                    icon: ArrowLeftRight,
                  },
                  {
                    id: 'carry' as OverviewChartTab,
                    label: isEs ? 'Matriz Carry FX' : 'FX Carry Matrix',
                    icon: Grid3X3,
                  },
                  {
                    id: 'ladder' as OverviewChartTab,
                    label: isEs ? 'Ranking y Reuniones' : 'Yield Ladder & Meetings',
                    icon: BarChart3,
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = overviewTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOverviewTab(tab.id)}
                      className={`px-3.5 py-2 rounded-[2px] border text-[11px] font-mono font-semibold uppercase tracking-[0.06em] transition cursor-pointer flex items-center gap-2 ${
                        active
                          ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                          : 'bg-[var(--surface)] text-[var(--ink-secondary)] border-[var(--line)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {overviewTab === 'cycles' && (
                <OverviewCycleCharts
                  banks={data}
                  hasLiveHistory={hasLiveHistory}
                  onSelectBank={handleBankSelect}
                  isEs={isEs}
                />
              )}

              {overviewTab === 'spread' && (
                <RateDifferentialChart
                  banks={data}
                  bankA={spreadPair[0]}
                  bankB={spreadPair[1]}
                  onChangePair={(a, b) => setSpreadPair([a, b])}
                  isEs={isEs}
                />
              )}

              {overviewTab === 'carry' && (
                <FxCarryMatrix
                  banks={data}
                  onSelectPair={(a, b) => {
                    setSpreadPair([a, b]);
                    setOverviewTab('spread');
                  }}
                  isEs={isEs}
                />
              )}

              {overviewTab === 'ladder' && (
                <YieldLadderAndTimeline
                  banks={data}
                  onSelectBank={handleBankSelect}
                  isEs={isEs}
                />
              )}
            </div>

            {/* OVERVIEW MATRIX TABLE */}
            <div className="macro-panel p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 pb-3 border-b border-[var(--line)]">
                <div>
                  <h2 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-[0.08em] flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-[var(--accent)]" />
                    {isEs
                      ? 'Tasas Oficiales G10'
                      : 'G10 Policy Rates'}
                  </h2>
                  <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                    {isEs
                      ? 'Haz clic en un banco para ver su historial de 24 meses, calendario y simulación de carry.'
                      : 'Click any bank to view its 24-month history, meeting dates, and what-if carry spreads.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {lastUpdated && isLiveConnected && (
                    <span className="text-[10px] text-[var(--ink-muted)] font-mono">
                      {isEs ? 'Actualizado:' : 'Synced:'}{' '}
                      {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                  <span className="chip">8 G10 {isEs ? 'Bancos' : 'Central Banks'}</span>
                </div>
              </div>

              <div className="overflow-x-auto touch-scroll">
                <table className="w-full text-left font-mono text-xs min-w-[820px] border-collapse">
                  <thead>
                    <tr className="text-[var(--ink-muted)] text-[10px] border-b border-[var(--line)] uppercase tracking-[0.08em] bg-[var(--surface-2)]">
                      <th
                        onClick={() => toggleSort('nextMeeting')}
                        className="p-3 pl-4 cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                      >
                        {isEs ? 'Próxima Decisión' : 'Next Decision'} {renderSortIcon('nextMeeting')}
                      </th>
                      <th
                        onClick={() => toggleSort('name')}
                        className="p-3 cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                      >
                        {isEs ? 'Banco Central' : 'Central Bank'} {renderSortIcon('name')}
                      </th>
                      <th
                        onClick={() => toggleSort('rate')}
                        className="p-3 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                      >
                        {isEs ? 'Tasa Oficial' : 'Policy Rate'} {renderSortIcon('rate')}
                      </th>
                      <th
                        onClick={() => toggleSort('momDelta')}
                        className="p-3 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                      >
                        {isEs ? 'Último Mov. (bps)' : 'Last Move (bps)'} {renderSortIcon('momDelta')}
                      </th>
                      <th
                        onClick={() => toggleSort('delta12m')}
                        className="p-3 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                      >
                        {isEs ? 'Cambio 12M (bps)' : '12M Change (bps)'} {renderSortIcon('delta12m')}
                      </th>
                      <th
                        onClick={() => toggleSort('stance')}
                        className="p-3 pr-4 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                      >
                        {isEs ? 'Postura Actual' : 'Policy Stance'} {renderSortIcon('stance')}
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[var(--line)]">
                    {bankRows.map((b) => {
                      const countdown = getMeetingCountdown(b.nextMeeting);
                      const momColor =
                        b.momDeltaBps > 0
                          ? 'text-[#10B981] font-semibold'
                          : b.momDeltaBps < 0
                          ? 'text-[#EF4444] font-semibold'
                          : 'text-[var(--ink-muted)]';
                      const cycleColor =
                        b.delta12mBps > 0
                          ? 'text-[#10B981] font-semibold'
                          : b.delta12mBps < 0
                          ? 'text-[#EF4444] font-semibold'
                          : 'text-[var(--ink-muted)]';

                      return (
                        <tr
                          key={b.code}
                          onClick={() => handleBankSelect(b.code)}
                          className="hover:bg-[var(--surface-hover)] transition-colors cursor-pointer group"
                        >
                          {/* Next Meeting */}
                          <td className="p-3.5 pl-4 text-[var(--ink-secondary)] font-semibold whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="tabular-nums">{b.nextMeeting.split('T')[0]}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded-[2px] text-[9px] uppercase tracking-wider ${countdown.badgeClass}`}
                              >
                                {countdown.text}
                              </span>
                            </div>
                          </td>

                          {/* Bank Name & Series Indicator */}
                          <td className="p-3.5 font-semibold text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  b.isLive ? 'bg-[#10B981]' : 'bg-[var(--ink-faint)]'
                                }`}
                                title={
                                  b.isLive
                                    ? `Live (${b.dataSource}): ${b.seriesId}`
                                    : 'Baseline reference rate'
                                }
                              />
                              <span>{b.name}</span>
                              <span
                                className={`text-[9px] font-mono px-1.5 py-0.5 rounded-[2px] border ${
                                  b.isLive
                                    ? 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30'
                                    : 'text-[var(--ink-muted)] bg-[var(--surface-2)] border-[var(--line)]'
                                }`}
                              >
                                {b.isLive ? 'LIVE' : 'BASE'}
                              </span>
                            </div>
                          </td>

                          {/* Benchmark Rate */}
                          <td
                            className="p-3.5 text-center text-[var(--ink)] font-semibold tabular-nums"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {editingBankCode === b.code ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const parsed = parseFloat(editingRateInput);
                                  if (Number.isFinite(parsed)) {
                                    setManualRateOverride(b.code, parsed);
                                  }
                                  setEditingBankCode(null);
                                }}
                                className="inline-flex items-center justify-center gap-1"
                              >
                                <input
                                  type="number"
                                  step="0.05"
                                  autoFocus
                                  value={editingRateInput}
                                  onChange={(e) => setEditingRateInput(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') setEditingBankCode(null);
                                  }}
                                  className="w-16 px-1.5 py-0.5 text-center text-xs font-mono bg-[var(--bg)] border border-[var(--accent)] rounded-[2px] text-[var(--ink)] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  title={isEs ? 'Guardar tasa manual' : 'Save manual rate'}
                                  className="p-1 text-[#10B981] hover:bg-[#10B981]/15 rounded-[2px] cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBankCode(null)}
                                  title={isEs ? 'Cancelar' : 'Cancel'}
                                  className="p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-2)] rounded-[2px] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </form>
                            ) : (
                              <div className="inline-flex flex-col items-center">
                                <div className="inline-flex items-center gap-1.5">
                                  <span>{b.latestRate.toFixed(2)}%</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingBankCode(b.code);
                                      setEditingRateInput(b.latestRate.toFixed(2));
                                    }}
                                    title={
                                      isEs
                                        ? 'Editar tasa manualmente (se auto-actualiza cuando BIS publique una fecha más reciente)'
                                        : 'Override rate manually (auto-expires when BIS publishes a newer date)'
                                    }
                                    className="p-0.5 text-[var(--ink-faint)] hover:text-[var(--accent)] rounded-[2px] cursor-pointer transition-colors"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                  {activeOverrides[b.code] && (
                                    <button
                                      type="button"
                                      onClick={() => clearManualRateOverride(b.code)}
                                      title={isEs ? 'Restaurar tasa de BIS/FRED' : 'Reset to live BIS/FRED rate'}
                                      className="p-0.5 text-amber-400 hover:text-amber-300 rounded-[2px] cursor-pointer transition-colors"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                                <span className="inline-flex items-center gap-1 text-[9px] font-normal text-[var(--ink-faint)]">
                                  <span>{b.latestDate}</span>
                                  {activeOverrides[b.code] && (
                                    <span className="text-[8px] font-mono px-1 py-px rounded-[2px] text-amber-400 bg-amber-500/10 border border-amber-500/30">
                                      MANUAL
                                    </span>
                                  )}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Last Move (MoM) */}
                          <td className={`p-3.5 text-center tabular-nums ${momColor}`}>
                            {b.momDeltaBps > 0 ? '+' : ''}
                            {b.momDeltaBps.toFixed(1)}
                          </td>

                          {/* 12M Cycle Delta */}
                          <td className={`p-3.5 text-center tabular-nums ${cycleColor}`}>
                            {b.delta12mBps > 0 ? '+' : ''}
                            {b.delta12mBps.toFixed(1)}
                          </td>

                          {/* Policy Stance */}
                          <td className="p-3.5 pr-4 text-center whitespace-nowrap">
                            <span
                              className={`px-2.5 py-1 text-[10px] font-semibold border rounded-[2px] tracking-wide inline-block ${b.policyStance.badgeClass}`}
                            >
                              {translateStanceLabel(b.policyStance.label)}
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
        )}

        {/* VIEW 2: BANK DRILLDOWN DEEP DIVE */}
        {selectedBankKey !== 'Overview' &&
          currentBank &&
          (() => {
            const b = currentBank;
            const countdown = getMeetingCountdown(b.nextMeeting);
            const recentHistory = [...b.history].slice(-12).reverse();
            const startWindowRate = b.history[0]?.rate ?? b.latestRate;

            const whatIfRate = Number((b.latestRate + whatIfBps / 100).toFixed(2));
            const compareAnchors = ['FED', 'ECB', 'BOJ'].filter((c) => c !== b.code && data[c]);

            return (
              <div className="space-y-6">
                {/* Header back button */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleBankSelect('Overview')}
                    className="h-9 px-3.5 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--ink)] border border-[var(--line-strong)] text-xs uppercase tracking-[0.08em] flex items-center gap-2 transition cursor-pointer font-semibold"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{isEs ? 'Volver al Resumen' : 'Back to Overview'}</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[var(--accent)] font-semibold uppercase tracking-wider">
                      {b.name}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-[2px] border font-mono ${
                        b.isLive
                          ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                          : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)]'
                      }`}
                    >
                      {b.isLive
                        ? `LIVE: ${b.seriesId} (${b.latestDate})`
                        : `BASE: ${b.seriesId} (${b.latestDate})`}
                    </span>
                  </div>
                </div>

                {/* 4 Primary Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="macro-panel p-5 space-y-2 border-l-2 border-l-[#3B82F6]">
                    <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest">
                      <span>{isEs ? 'Próxima Decisión' : 'Next Decision'}</span>
                      <Calendar className="w-3.5 h-3.5 text-[var(--accent)]" />
                    </div>
                    <div className="text-xl font-semibold text-[var(--ink)] tracking-tight tabular-nums">
                      {b.nextMeeting.split('T')[0]}
                    </div>
                    <div className="text-xs text-[var(--accent)] font-semibold flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      <span>{countdown.text}</span>
                    </div>
                  </div>

                  <div className="macro-panel p-5 space-y-2 border-l-2 border-l-[#10B981]">
                    <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest">
                      <span>{isEs ? 'Tasa Actual' : 'Current Rate'}</span>
                      <Landmark className="w-3.5 h-3.5 text-[#10B981]" />
                    </div>
                    <div className="text-xl font-semibold text-[var(--ink)] tracking-tight tabular-nums">
                      {b.latestRate.toFixed(2)}%
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1.5">
                      <span>Obs: {b.latestDate}</span>
                      {b.momDeltaBps !== 0 && (
                        <span className={b.momDeltaBps > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                          ({b.momDeltaBps > 0 ? '+' : ''}
                          {b.momDeltaBps} bps)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="macro-panel p-5 space-y-2 border-l-2 border-l-[#3B82F6]">
                    <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest">
                      <span>{isEs ? 'Cambio 12M' : '12M Change'}</span>
                      <Activity className="w-3.5 h-3.5 text-[var(--accent)]" />
                    </div>
                    <div
                      className={`text-xl font-semibold tracking-tight tabular-nums ${
                        b.delta12mBps > 0
                          ? 'text-[#10B981]'
                          : b.delta12mBps < 0
                          ? 'text-[#EF4444]'
                          : 'text-[var(--ink)]'
                      }`}
                    >
                      {b.delta12mBps > 0 ? `+${b.delta12mBps.toFixed(1)}` : b.delta12mBps.toFixed(1)} bps
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                      3M Δ: {b.delta3mBps > 0 ? `+${b.delta3mBps}` : b.delta3mBps} bps · 24M Δ:{' '}
                      {b.delta24mBps > 0 ? `+${b.delta24mBps}` : b.delta24mBps} bps
                    </div>
                  </div>

                  <div className="macro-panel p-5 space-y-2 border-l-2 border-l-[#F59E0B]">
                    <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest gap-2">
                      <span>{isEs ? 'Postura Monetaria' : 'Policy Stance'}</span>
                      <span
                        className={`px-1.5 py-0.5 text-[9px] font-semibold border rounded-[2px] ${b.policyStance.badgeClass}`}
                      >
                        {translateStanceLabel(b.policyStance.label)}
                      </span>
                    </div>
                    <div className="text-xl font-semibold text-[var(--ink)] tracking-tight tabular-nums">
                      {b.currency} · {b.latestRate.toFixed(2)}%
                    </div>
                    <div
                      className="text-[11px] text-[var(--ink-muted)] truncate font-sans"
                      title={b.policyStance.description}
                    >
                      {b.policyStance.description}
                    </div>
                  </div>
                </div>

                {/* History Chart + Table | Upcoming Schedule + What-If Carry */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Left 2 Cols: History Chart + Recent 12 Releases Table */}
                  <div className="lg:col-span-2 min-w-0 space-y-6">
                    <SingleBankHistoryChart bank={b} whatIfBps={whatIfBps} isEs={isEs} />

                    <div className="macro-panel p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
                        <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider flex items-center gap-2">
                          <Landmark className="w-4 h-4 text-[var(--accent)]" />
                          {isEs
                            ? 'Historial de Tasas (Últimos 12 Datos)'
                            : 'Rate History (Last 12 Prints)'}
                        </h3>
                        <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                          {b.seriesId}
                        </span>
                      </div>

                      <div className="overflow-x-auto touch-scroll">
                        <table className="w-full text-left font-mono text-xs border-collapse min-w-[460px]">
                          <thead>
                            <tr className="text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] border-b border-[var(--line)] bg-[var(--surface-2)]">
                              <th className="p-2.5 pl-3">{isEs ? 'Fecha' : 'Date'}</th>
                              <th className="p-2.5 text-center">
                                {isEs ? 'Tasa (%)' : 'Rate (%)'}
                              </th>
                              <th className="p-2.5 text-center">
                                {isEs ? 'Cambio Mensual (bps)' : 'MoM (bps)'}
                              </th>
                              <th className="p-2.5 pr-3 text-right">
                                {isEs ? 'Cambio Acum. (bps)' : 'Total Change'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--line)]">
                            {recentHistory.map((pt) => {
                              const origIdx = b.history.findIndex((x) => x.date === pt.date);
                              const prevPt = origIdx > 0 ? b.history[origIdx - 1] : null;
                              const momBps = prevPt
                                ? Number(((pt.rate - prevPt.rate) * 100).toFixed(1))
                                : 0;
                              const cumBps = Number(((pt.rate - startWindowRate) * 100).toFixed(1));

                              return (
                                <tr key={pt.date} className="hover:bg-[var(--surface-hover)]">
                                  <td className="p-2.5 pl-3 text-[var(--ink)] font-semibold">
                                    {pt.label}
                                  </td>
                                  <td className="p-2.5 text-center tabular-nums text-[var(--ink)] font-semibold">
                                    {pt.rate.toFixed(2)}%
                                  </td>
                                  <td
                                    className={`p-2.5 text-center tabular-nums ${
                                      momBps > 0
                                        ? 'text-[#10B981] font-semibold'
                                        : momBps < 0
                                        ? 'text-[#EF4444] font-semibold'
                                        : 'text-[var(--ink-muted)]'
                                    }`}
                                  >
                                    {momBps > 0 ? `+${momBps}` : momBps} bps
                                  </td>
                                  <td
                                    className={`p-2.5 pr-3 text-right tabular-nums ${
                                      cumBps > 0
                                        ? 'text-[#10B981]'
                                        : cumBps < 0
                                        ? 'text-[#EF4444]'
                                        : 'text-[var(--ink-muted)]'
                                    }`}
                                  >
                                    {cumBps > 0 ? `+${cumBps}` : cumBps} bps
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Right Col: Upcoming Meeting Schedule + Transient What-If Carry Impact */}
                  <div className="min-w-0 space-y-4">
                    <div className="macro-panel p-5 space-y-3">
                      <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider flex items-center gap-2 border-b border-[var(--line)] pb-2.5">
                        <Calendar className="w-4 h-4 text-[var(--accent)]" />
                        {isEs ? 'Próximas Reuniones' : 'Upcoming Meetings'}
                      </h3>
                      <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1 text-xs">
                        {b.meetings.map((iso, idx) => {
                          const cd = getMeetingCountdown(iso);
                          return (
                            <div
                              key={iso}
                              className="flex items-center justify-between p-2 rounded-[2px] bg-[var(--bg-subtle)] border border-[var(--line)]"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[10px] text-[var(--ink-faint)]">
                                  M{idx + 1}
                                </span>
                                <span className="font-semibold text-[var(--ink)]">
                                  {formatMeetingDateShort(iso)}
                                </span>
                              </div>
                              <span
                                className={`px-1.5 py-0.5 rounded-[2px] text-[9px] uppercase ${cd.badgeClass}`}
                              >
                                {cd.text}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Transient What-If Carry Impact Preview */}
                    <div className="macro-panel p-5 space-y-4">
                      <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider flex items-center gap-2">
                        <SlidersHorizontal className="w-4 h-4 text-[var(--accent)]" />
                        {isEs ? 'Simulador de Carry (±25 bps)' : 'What-If Carry (±25 bps)'}
                      </h3>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans">
                        {isEs
                          ? 'Mira cómo cambia el spread contra USD/EUR/JPY si mueven ±25 bps en la próxima reunión.'
                          : 'See how a ±25 bps move at the next meeting shifts spreads vs USD/EUR/JPY.'}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => setWhatIfBps(-25)}
                          className={`px-2 py-1.5 text-[10px] rounded-[2px] border font-semibold cursor-pointer transition ${
                            whatIfBps === -25
                              ? 'bg-[#EF4444]/20 border-[#EF4444] text-[#EF4444]'
                              : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
                          }`}
                        >
                          -25 bps ({isEs ? 'Recorte' : 'Cut'})
                        </button>
                        <button
                          type="button"
                          onClick={() => setWhatIfBps(0)}
                          className={`px-2 py-1.5 text-[10px] rounded-[2px] border font-semibold cursor-pointer transition ${
                            whatIfBps === 0
                              ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                              : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-secondary)]'
                          }`}
                        >
                          0 bps ({isEs ? 'Actual' : 'Spot'})
                        </button>
                        <button
                          type="button"
                          onClick={() => setWhatIfBps(25)}
                          className={`px-2 py-1.5 text-[10px] rounded-[2px] border font-semibold cursor-pointer transition ${
                            whatIfBps === 25
                              ? 'bg-[#10B981]/20 border-[#10B981] text-[#10B981]'
                              : 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                          }`}
                        >
                          +25 bps ({isEs ? 'Subida' : 'Hike'})
                        </button>
                      </div>

                      <div className="p-3 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] space-y-2 text-[11px]">
                        <div className="flex justify-between pb-1.5 border-b border-[var(--line)]">
                          <span className="text-[var(--ink-muted)]">
                            {isEs ? 'Tasa simulada:' : 'New Rate:'}
                          </span>
                          <span className="font-semibold text-[var(--accent)] tabular-nums">
                            {whatIfRate.toFixed(2)}%
                          </span>
                        </div>
                        {compareAnchors.map((anchorCode) => {
                          const anchor = data[anchorCode];
                          const spreadBps = Math.round((whatIfRate - anchor.latestRate) * 100);
                          return (
                            <div key={anchorCode} className="flex justify-between">
                              <span className="text-[var(--ink-muted)]">
                                vs {anchor.code} ({anchor.latestRate.toFixed(2)}%):
                              </span>
                              <span
                                className={`font-semibold tabular-nums ${
                                  spreadBps > 0
                                    ? 'text-[#10B981]'
                                    : spreadBps < 0
                                    ? 'text-[#EF4444]'
                                    : 'text-[var(--ink-muted)]'
                                }`}
                              >
                                {spreadBps > 0 ? `+${spreadBps}` : spreadBps} bps
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
      </div>
    </div>
  );
}
