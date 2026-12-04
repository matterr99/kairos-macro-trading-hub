import { useState, useEffect } from 'react';
import {
  Landmark,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  Calendar,
  Clock,
  Activity,
  RotateCcw,
  Download,
  RefreshCw,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import { CentralBankTerminalProps, CentralBankRateData } from '../types/centralBank';
import { useCentralBankRates } from '../hooks/useCentralBankRates';
import {
  getMeetingCountdown,
  calculateRateMetrics,
  calculatePolicyTone,
  calculateTrajectoryCurve,
} from '../utils/centralBankUtils';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';

type SortColumn = 'nextMeeting' | 'name' | 'rate' | 'implied' | 'deltaBps' | 'prob' | 'tone';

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
    lastUpdated,
    setImpliedOverride,
    resetImpliedOverrides,
    hasCustomImplied,
  } = useCentralBankRates();

  const [selectedBankKey, setSelectedBankKey] = useState<string>('Overview');
  const [sortColumn, setSortColumn] = useState<SortColumn>('nextMeeting');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [simulatedOffsetBps, setSimulatedOffsetBps] = useState<number>(0);
  const [impliedInput, setImpliedInput] = useState<string>('');

  const currentBank: CentralBankRateData | undefined =
    selectedBankKey !== 'Overview' ? data[selectedBankKey] : undefined;

  useEffect(() => {
    if (currentBank) {
      setImpliedInput(currentBank.impliedRate.toFixed(2));
    }
  }, [currentBank?.code, currentBank?.impliedRate]);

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
    setSimulatedOffsetBps(0);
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

  const handleApplyImpliedOverride = (code: string) => {
    const parsed = parseFloat(impliedInput);
    if (Number.isNaN(parsed) || parsed < -2 || parsed > 25) return;
    setImpliedOverride(code, parsed);
    setSimulatedOffsetBps(0);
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
    } else if (sortColumn === 'implied') {
      valA = a.impliedRate;
      valB = b.impliedRate;
    } else if (sortColumn === 'deltaBps') {
      valA = a.forwardDeltaBps;
      valB = b.forwardDeltaBps;
    } else if (sortColumn === 'prob') {
      valA = a.displayProb;
      valB = b.displayProb;
    } else if (sortColumn === 'tone') {
      valA = a.policyTone.score;
      valB = b.policyTone.score;
    } else {
      valA = new Date(a.nextMeeting).getTime();
      valB = new Date(b.nextMeeting).getTime();
    }

    if (valA < valB) return sortAsc ? -1 : 1;
    if (valA > valB) return sortAsc ? 1 : -1;
    return 0;
  });

  const translateToneLabel = (label: string) => {
    if (!isEs) return label;
    const map: Record<string, string> = {
      'Strongly Hawkish': 'Fuertemente Hawkish',
      'Hawkish Bias': 'Sesgo Hawkish',
      'Hawkish Hold': 'Pausa Hawkish',
      'Data-Dependent': 'Dependiente de Datos',
      'Dovish Hold': 'Pausa Dovish',
      'Dovish Pivot': 'Giro Dovish',
      'Strongly Dovish': 'Fuertemente Dovish',
    };
    return map[label] || label;
  };

  const translateOutcome = (outcome: 'HIKE' | 'CUT' | 'HOLD') => {
    if (!isEs) return outcome;
    if (outcome === 'HIKE') return 'SUBIDA';
    if (outcome === 'CUT') return 'RECORTE';
    return 'PAUSA';
  };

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

      {hasCustomImplied && (
        <button
          type="button"
          onClick={resetImpliedOverrides}
          className="h-9 px-3 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[#F59E0B] border border-[#F59E0B]/30 text-[11px] font-semibold uppercase tracking-[0.08em] transition cursor-pointer flex items-center gap-1.5"
          title={isEs ? 'Restablecer tasas implícitas personalizadas' : 'Reset custom implied rates'}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{isEs ? 'Restablecer' : 'Reset Overrides'}</span>
        </button>
      )}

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
        className="h-9 bg-[var(--surface)] border border-[var(--line-strong)] text-[var(--ink)] text-xs px-3 rounded-[2px] outline-none focus:border-[var(--accent)] font-mono cursor-pointer"
      >
        <option value="Overview">
          {isEs ? 'Resumen (Todos los Bancos)' : 'Overview (All Banks)'}
        </option>
        {Object.values(data).map((b) => (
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
        eyebrow="POLICY RADAR_V2"
        tags={[
          'G10 TERMINAL',
          isLiveConnected
            ? isEs
              ? `API EN VIVO (${liveCount}/8)`
              : `LIVE API (${liveCount}/8)`
            : isLoading
            ? isEs
              ? 'SINCRONIZANDO...'
              : 'SYNCING...'
            : isEs
            ? 'BASE REFERENCIAL'
            : 'BASELINE FALLBACK',
        ]}
        title={isEs ? 'Terminal de Bancos Centrales G10' : 'G10 Central Bank Terminal'}
        subtitle={
          isEs
            ? 'Expectativas de política monetaria, curvas implícitas editables y clasificación automática de tono institucional.'
            : 'Monetary policy expectations, editable OIS/FedWatch implied forwards, and automated institutional tone classification.'
        }
        actions={headerActions}
      />

      <ToolGuide
        language={language}
        title={isEs ? 'Terminal de Bancos Centrales' : 'Central Bank Terminal'}
        whatItDoes={
          isEs
            ? 'Muestra la tasa oficial en vivo de los 8 bancos centrales del G10 y calcula las probabilidades implícitas y el tono de política monetaria.'
            : 'Tracks live official policy rates across all 8 G10 central banks and calculates implied move probabilities and automated policy tone.'
        }
        steps={
          isEs
            ? [
                'Revisa qué bancos están subiendo o recortando tasas y cuánto falta para la próxima decisión.',
                'Haz clic en cualquier fila para introducir precios de mercado (OIS / CME FedWatch) en Forward Implícito.',
                'Usa el simulador de estrés para proyectar cómo cambiaría el tono ante +25 o -25 bps.',
              ]
            : [
                'Scan which G10 central banks are tightening, easing, or holding and how many days remain until the next decision.',
                'Click any bank row to enter live OIS / CME FedWatch pricing under Implied Forward.',
                'Use the Stress Simulator to test how a ±25 bps shock shifts probabilities and tone.',
              ]
        }
        keyRule={
          isEs
            ? 'Los tipos de interés son "El Rey" en Forex: compra la divisa con banco más hawkish frente al banco más dovish.'
            : 'Interest Rates are King in FX: pair the most hawkish central bank against the most dovish.'
        }
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 font-mono">
        {/* API STATUS BANNER */}
        {!isLoading && (!isLiveConnected || error) && (
          <div className="bg-[var(--surface)] border border-[#F59E0B]/40 rounded-[2px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5 sm:mt-0" />
              <div className="font-sans text-[var(--ink-secondary)] leading-relaxed">
                <span className="font-mono font-semibold text-[#F59E0B] uppercase tracking-wider text-[11px] mr-2">
                  {isEs ? 'Modo Referencial' : 'Baseline Mode'}
                </span>
                {error
                  ? isEs
                    ? `No se pudo sincronizar con la API de tasas en vivo (${error}). Mostrando tasas base de referencia.`
                    : `Live rate API unavailable (${error}). Displaying baseline benchmark rates.`
                  : isEs
                  ? 'Mostrando tasas base de referencia. Haga clic en Sincronizar para consultar la API en vivo.'
                  : 'Displaying baseline benchmark rates. Click Sync Data to query the live API.'}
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

        {/* VIEW 1: OVERVIEW MATRIX TABLE */}
        {selectedBankKey === 'Overview' && (
          <div className="macro-panel p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 pb-3 border-b border-[var(--line)]">
              <div>
                <h2 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-[0.08em] flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-[var(--accent)]" />
                  {isEs
                    ? 'Matriz de Expectativas de Política Monetaria G10'
                    : 'G10 Policy Rate Expectations Matrix'}
                </h2>
                <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
                  {isEs
                    ? 'Haga clic en cualquier fila para editar el Forward Implícito (OIS/FedWatch) y simular escenarios.'
                    : 'Click any row to open trajectory curve, scenario simulator, and custom OIS/FedWatch forward input.'}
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
                      {isEs ? 'Tasa Actual' : 'Benchmark Rate'} {renderSortIcon('rate')}
                    </th>
                    <th
                      onClick={() => toggleSort('implied')}
                      className="p-3 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                    >
                      {isEs ? 'Forward Implícito' : 'Implied Forward'} {renderSortIcon('implied')}
                    </th>
                    <th
                      onClick={() => toggleSort('deltaBps')}
                      className="p-3 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                    >
                      Delta (bps) {renderSortIcon('deltaBps')}
                    </th>
                    <th
                      onClick={() => toggleSort('prob')}
                      className="p-3 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                    >
                      {isEs ? 'Probabilidad' : 'Move Probability'} {renderSortIcon('prob')}
                    </th>
                    <th
                      onClick={() => toggleSort('tone')}
                      className="p-3 pr-4 text-center cursor-pointer hover:text-[var(--ink)] select-none whitespace-nowrap"
                    >
                      {isEs ? 'Tono Evaluado' : 'Evaluated Policy Tone'} {renderSortIcon('tone')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[var(--line)]">
                  {bankRows.map((b) => {
                    const countdown = getMeetingCountdown(b.nextMeeting);
                    const deltaColor =
                      b.forwardDeltaBps > 0
                        ? 'text-[#10B981] font-semibold'
                        : b.forwardDeltaBps < 0
                        ? 'text-[#EF4444] font-semibold'
                        : 'text-[var(--ink-muted)]';
                    const probBarColor =
                      b.outcome === 'HIKE'
                        ? 'bg-[#10B981]'
                        : b.outcome === 'CUT'
                        ? 'bg-[#EF4444]'
                        : 'bg-[var(--accent)]';

                    return (
                      <tr
                        key={b.code}
                        onClick={() => handleBankSelect(b.code)}
                        className="hover:bg-[var(--surface-hover)] transition-colors cursor-pointer group"
                      >
                        {/* Next Meeting */}
                        <td className="p-3.5 pl-4 text-[var(--ink-secondary)] font-semibold whitespace-nowrap">
                          <div className="flex items-center gap-2">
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
                          <div className="flex items-center gap-2">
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
                        <td className="p-3.5 text-center text-[var(--ink)] tabular-nums">
                          {b.latestRate.toFixed(2)}%
                          {b.momDeltaBps !== 0 && (
                            <span
                              className={`block text-[9px] ${
                                b.momDeltaBps > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                              }`}
                            >
                              {b.momDeltaBps > 0 ? '+' : ''}
                              {b.momDeltaBps} bps {isEs ? 'ant.' : 'prior'}
                            </span>
                          )}
                        </td>

                        {/* Implied Forward */}
                        <td className="p-3.5 text-center text-[var(--accent)] font-semibold tabular-nums">
                          <div className="inline-flex items-center gap-1">
                            <span>{b.impliedRate.toFixed(2)}%</span>
                            {b.isCustomImplied && (
                              <span
                                className="text-[8px] px-1 py-0.2 rounded-[2px] bg-[#3B82F6]/10 border border-[#3B82F6]/30 text-[var(--accent)] uppercase"
                                title={isEs ? 'Valor personalizado' : 'Custom OIS/FedWatch override'}
                              >
                                EDIT
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Delta */}
                        <td className={`p-3.5 text-center tabular-nums ${deltaColor}`}>
                          {b.forwardDeltaBps > 0 ? '+' : ''}
                          {b.forwardDeltaBps.toFixed(1)}
                        </td>

                        {/* Probability Bar */}
                        <td className="p-3.5 text-center tabular-nums">
                          <div className="flex flex-col items-center gap-1 w-28 mx-auto">
                            <span className="font-semibold text-[var(--ink)] text-[11px]">
                              {b.displayProb}%{' '}
                              <span className="text-[9px] text-[var(--ink-muted)]">
                                {translateOutcome(b.outcome)}
                              </span>
                            </span>
                            <div className="w-full h-1 bg-[var(--surface-2)] rounded-[2px] overflow-hidden border border-[var(--line)]">
                              <div
                                className={`h-full ${probBarColor}`}
                                style={{ width: `${b.displayProb}%` }}
                              />
                            </div>
                            {b.outcome === 'HOLD' && b.moveProb > 0 && (
                              <span className="text-[9px] text-[var(--ink-muted)]">
                                {b.moveProb}% {translateOutcome(b.moveDirection)}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Policy Tone */}
                        <td className="p-3.5 pr-4 text-center whitespace-nowrap">
                          <span
                            className={`px-2.5 py-1 text-[10px] font-semibold border rounded-[2px] tracking-wide inline-block ${b.policyTone.badgeClass}`}
                          >
                            {translateToneLabel(b.policyTone.label)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VIEW 2: BANK DRILLDOWN DEEP DIVE */}
        {selectedBankKey !== 'Overview' &&
          currentBank &&
          (() => {
            const b = currentBank;
            const countdown = getMeetingCountdown(b.nextMeeting);

            const currentRate = b.latestRate;
            const simulatedImplied = Number((b.impliedRate + simulatedOffsetBps / 100).toFixed(2));
            const drillMetrics = calculateRateMetrics(currentRate, simulatedImplied, b.step);
            const simulatedTone = calculatePolicyTone(
              currentRate,
              b.previousRate,
              simulatedImplied,
              drillMetrics.outcome
            );
            const yVals = calculateTrajectoryCurve(currentRate, simulatedImplied, b.step);

            const minY = Math.min(...yVals) - 0.25;
            const maxY = Math.max(...yVals) + 0.25;
            const rangeY = maxY - minY || 1;
            const chartHeight = 160;
            const chartWidth = 560;
            const paddingX = 48;
            const paddingY = 26;
            const stepX = (chartWidth - paddingX * 2) / (yVals.length - 1);

            const points = yVals.map((val, idx) => {
              const x = paddingX + idx * stepX;
              const y =
                chartHeight - paddingY - ((val - minY) / rangeY) * (chartHeight - paddingY * 2);
              return { x, y, val };
            });

            const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
            const areaPoints = `${points[0].x},${chartHeight - paddingY} ${polylinePoints} ${
              points[points.length - 1].x
            },${chartHeight - paddingY}`;

            const xLabels = isEs
              ? ['Tasa Actual', 'Decisión (M1)', 'Reunión +2', 'Reunión +3', 'Reunión +4']
              : ['Current Rate', 'Decision (M1)', 'Meeting +2', 'Meeting +3', 'Meeting +4'];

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
                    <span>{isEs ? 'Volver a la Matriz' : 'Return to Overview Matrix'}</span>
                  </button>
                  <div className="flex items-center gap-2">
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
                      {b.isLive ? `LIVE: ${b.seriesId}` : `BASE: ${b.seriesId}`}
                    </span>
                  </div>
                </div>

                {/* 4 Primary Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="macro-panel p-5 space-y-2 border-l-2 border-l-[#3B82F6]">
                    <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest">
                      <span>{isEs ? 'Próxima Decisión' : 'Next Meeting Decision'}</span>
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
                      <span>{isEs ? 'Tasa de Referencia' : 'Current Benchmark Rate'}</span>
                      <Landmark className="w-3.5 h-3.5 text-[#10B981]" />
                    </div>
                    <div className="text-xl font-semibold text-[var(--ink)] tracking-tight tabular-nums">
                      {currentRate.toFixed(2)}%
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1.5">
                      <span>
                        {isEs ? 'Paso:' : 'Step:'} {b.step.toFixed(2)}%
                      </span>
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
                      <span>{isEs ? 'Tasa Forward Implícita' : 'Implied Forward Rate'}</span>
                      <Activity className="w-3.5 h-3.5 text-[var(--accent)]" />
                    </div>
                    <div className="text-xl font-semibold text-[var(--accent)] tracking-tight tabular-nums">
                      {simulatedImplied.toFixed(2)}%
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                      Spread: {drillMetrics.deltaBps > 0 ? `+${drillMetrics.deltaBps}` : drillMetrics.deltaBps}{' '}
                      bps
                    </div>
                  </div>

                  <div className="macro-panel p-5 space-y-2 border-l-2 border-l-[#F59E0B]">
                    <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] uppercase tracking-widest gap-2">
                      <span>{isEs ? 'Precio & Tono' : 'Pricing & Policy Tone'}</span>
                      <span
                        className={`px-1.5 py-0.5 text-[9px] font-semibold border rounded-[2px] ${simulatedTone.badgeClass}`}
                      >
                        {translateToneLabel(simulatedTone.label)}
                      </span>
                    </div>
                    <div className="text-xl font-semibold text-[var(--ink)] tracking-tight tabular-nums">
                      {drillMetrics.displayProb}% {translateOutcome(drillMetrics.outcome)}
                    </div>
                    <div
                      className="text-[11px] text-[var(--ink-muted)] truncate font-sans"
                      title={simulatedTone.description}
                    >
                      {simulatedTone.description}
                    </div>
                  </div>
                </div>

                {/* Trajectory Curve & Simulator / Implied Override */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Left 2 Cols: Trajectory Chart */}
                  <div className="lg:col-span-2 macro-panel p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                      <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider flex items-center gap-2">
                        <Activity className="w-4 h-4 text-[var(--accent)]" />
                        {isEs
                          ? 'Curva de Trayectoria Forward Implícita'
                          : 'Implied Forward Policy Trajectory Curve'}
                      </h3>
                      <span className="text-[10px] text-[var(--ink-muted)] font-mono">
                        {isEs ? 'Horizonte: Próximas 4 Decisiones' : 'Horizon: Next 4 Decisions'}
                      </span>
                    </div>

                    <div className="w-full bg-[var(--bg-subtle)] border border-[var(--line)] p-4 rounded-[2px] flex flex-col items-center justify-center">
                      <svg
                        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                        className="w-full h-auto max-h-[240px]"
                      >
                        <defs>
                          <linearGradient id="kairosCurveGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {/* Horizontal gridlines */}
                        {[0, 0.5, 1].map((pct, idx) => {
                          const y = paddingY + pct * (chartHeight - paddingY * 2);
                          const labelVal = (maxY - pct * rangeY).toFixed(2);
                          return (
                            <g key={idx}>
                              <line
                                x1={paddingX}
                                y1={y}
                                x2={chartWidth - paddingX}
                                y2={y}
                                stroke="var(--line)"
                                strokeDasharray="3,3"
                              />
                              <text
                                x={paddingX - 6}
                                y={y + 3}
                                fill="var(--ink-muted)"
                                fontSize="9"
                                fontFamily="monospace"
                                textAnchor="end"
                              >
                                {labelVal}%
                              </text>
                            </g>
                          );
                        })}

                        <polygon points={areaPoints} fill="url(#kairosCurveGrad)" />

                        <polyline
                          points={polylinePoints}
                          fill="none"
                          stroke="#3B82F6"
                          strokeWidth="2.5"
                        />

                        {points.map((p, idx) => (
                          <g key={idx}>
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r="4"
                              fill="var(--surface)"
                              stroke="#3B82F6"
                              strokeWidth="2"
                            />
                            <text
                              x={p.x}
                              y={p.y - 9}
                              fill="var(--ink)"
                              fontSize="10"
                              fontFamily="monospace"
                              fontWeight="bold"
                              textAnchor="middle"
                            >
                              {p.val.toFixed(2)}%
                            </text>
                            <text
                              x={p.x}
                              y={chartHeight - 6}
                              fill="var(--ink-muted)"
                              fontSize="9"
                              fontFamily="monospace"
                              textAnchor="middle"
                            >
                              {xLabels[idx]}
                            </text>
                          </g>
                        ))}
                      </svg>
                    </div>
                  </div>

                  {/* Right Col: OIS Implied Forward Override + Stress Simulator */}
                  <div className="space-y-4">
                    {/* Implied Forward Input Card */}
                    <div className="macro-panel p-5 space-y-3">
                      <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider flex items-center gap-2">
                        <SlidersHorizontal className="w-4 h-4 text-[var(--accent)]" />
                        {isEs ? 'Forward Implícito (OIS / FedWatch)' : 'Implied Forward (OIS / FedWatch)'}
                      </h3>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans leading-relaxed">
                        {isEs
                          ? 'Ingrese el precio de mercado (CME FedWatch / swaps OIS) para calcular probabilidades reales.'
                          : 'Enter live market pricing (CME FedWatch / OIS swaps) to compute live meeting probabilities.'}
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleApplyImpliedOverride(b.code);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="number"
                          step="0.01"
                          value={impliedInput}
                          onChange={(e) => setImpliedInput(e.target.value)}
                          className="w-full h-9 bg-[var(--bg-subtle)] border border-[var(--line-strong)] text-[var(--ink)] text-xs px-3 rounded-[2px] outline-none focus:border-[var(--accent)] font-mono tabular-nums"
                          aria-label={isEs ? 'Tasa forward implícita' : 'Implied forward rate'}
                        />
                        <button
                          type="submit"
                          className="h-9 px-3.5 rounded-[2px] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 text-[11px] font-semibold uppercase tracking-[0.06em] cursor-pointer shrink-0"
                        >
                          {isEs ? 'Aplicar' : 'Apply'}
                        </button>
                      </form>
                      {b.isCustomImplied && (
                        <button
                          type="button"
                          onClick={() => setImpliedOverride(b.code, null)}
                          className="text-[10px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer"
                        >
                          {isEs ? 'Restaurar valor por defecto' : 'Clear custom override'}
                        </button>
                      )}
                    </div>

                    {/* Scenario Stress Simulator */}
                    <div className="macro-panel p-5 space-y-4">
                      <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider flex items-center gap-2">
                        <RotateCcw className="w-4 h-4 text-[var(--accent)]" />
                        {isEs ? 'Simulador de Estrés' : 'Scenario Stress Simulator'}
                      </h3>
                      <p className="text-[11px] text-[var(--ink-muted)] font-sans">
                        {isEs
                          ? 'Simule choques paralelos en la curva para proyectar transmisión cambiaria.'
                          : 'Simulate shock adjustments to central bank rates to project transmission across currency pairs.'}
                      </p>

                      <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--ink-muted)]">
                            {isEs ? 'Desplazar Curva:' : 'Shift Curve:'}
                          </span>
                          <span
                            className={`font-semibold tabular-nums ${
                              simulatedOffsetBps > 0
                                ? 'text-[#10B981]'
                                : simulatedOffsetBps < 0
                                ? 'text-[#EF4444]'
                                : 'text-[var(--ink-secondary)]'
                            }`}
                          >
                            {simulatedOffsetBps > 0 ? `+${simulatedOffsetBps}` : simulatedOffsetBps} bps
                          </span>
                        </div>

                        <input
                          type="range"
                          min="-100"
                          max="100"
                          step="25"
                          value={simulatedOffsetBps}
                          onChange={(e) => setSimulatedOffsetBps(parseInt(e.target.value, 10))}
                          className="w-full accent-[#3B82F6] cursor-pointer"
                        />

                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSimulatedOffsetBps(-25)}
                            className="px-2 py-1.5 text-[10px] bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#EF4444] border border-[#EF4444]/30 rounded-[2px] font-semibold transition cursor-pointer"
                          >
                            -25 bps ({isEs ? 'Recorte' : 'Cut'})
                          </button>
                          <button
                            type="button"
                            onClick={() => setSimulatedOffsetBps(0)}
                            className="px-2 py-1.5 text-[10px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] text-[var(--ink-secondary)] border border-[var(--line)] rounded-[2px] font-semibold transition cursor-pointer"
                          >
                            0 bps ({isEs ? 'Pausa' : 'Hold'})
                          </button>
                          <button
                            type="button"
                            onClick={() => setSimulatedOffsetBps(25)}
                            className="px-2 py-1.5 text-[10px] bg-[#10B981]/10 hover:bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30 rounded-[2px] font-semibold transition cursor-pointer"
                          >
                            +25 bps ({isEs ? 'Subida' : 'Hike'})
                          </button>
                        </div>

                        <div className="p-3 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] space-y-1.5 text-[11px] text-[var(--ink-muted)]">
                          <div className="flex justify-between">
                            <span>{isEs ? 'Tasa de Referencia Actual:' : 'Current Benchmark Rate:'}</span>
                            <span className="text-[var(--ink)] font-semibold tabular-nums">
                              {currentRate.toFixed(2)}%
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>{isEs ? 'Forward Implícito Simulado:' : 'Simulated Implied Forward:'}</span>
                            <span className="text-[var(--accent)] font-semibold tabular-nums">
                              {simulatedImplied.toFixed(2)}%
                            </span>
                          </div>
                        </div>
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
