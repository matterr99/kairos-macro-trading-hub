import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Calendar,
  Grid3X3,
} from 'lucide-react';
import { CentralBankRateData } from '../types/centralBank';
import {
  BANK_CHART_COLORS,
  interpolateHistoricalRate,
  parseHistoryTimestamp,
  sliceHistoryByMonths,
} from '../utils/centralBankUtils';
import { formatCanonicalFxPair } from '../utils/macroParsing';

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortMonthYear(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '--';
  return `${MONTH_ABBR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function formatMonthTick(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '--';
  return `${MONTH_ABBR[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}`;
}

function computeNiceBounds(
  values: number[],
  minSpan: number,
  padFraction: number = 0.14
): { min: number; max: number; range: number } {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) {
    return { min: 0, max: minSpan, range: minSpan };
  }
  let min = Math.min(...finite);
  let max = Math.max(...finite);
  const rawSpan = max - min;
  if (rawSpan < minSpan) {
    const mid = (min + max) / 2;
    min = mid - minSpan / 2;
    max = mid + minSpan / 2;
  } else {
    const pad = rawSpan * padFraction;
    min -= pad;
    max += pad;
  }
  const range = Math.max(minSpan * 0.5, max - min);
  return { min, max, range };
}

function generateTicks(min: number, max: number, count: number): number[] {
  const steps = Math.max(2, count);
  const out: number[] = [];
  for (let i = 0; i < steps; i++) {
    const frac = i / (steps - 1);
    out.push(min + (max - min) * frac);
  }
  return out;
}

function buildStepPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const curr = pts[i];
    if (!Number.isFinite(curr.x) || !Number.isFinite(curr.y)) break;
    d += ` H ${curr.x.toFixed(1)} V ${curr.y.toFixed(1)}`;
  }
  return d;
}

function buildLinePath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  return pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}

function buildStepAreaPath(pts: Array<{ x: number; y: number }>, baseY: number): string {
  if (pts.length === 0) return '';
  const line = buildStepPath(pts);
  const first = pts[0];
  const last = pts[pts.length - 1];
  return `${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;
}

function buildLineAreaPath(pts: Array<{ x: number; y: number }>, baseY: number): string {
  if (pts.length === 0) return '';
  const line = buildLinePath(pts);
  const first = pts[0];
  const last = pts[pts.length - 1];
  return `${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;
}

function translateStanceLabel(label: string, isEs: boolean): string {
  if (!isEs) return label;
  const map: Record<string, string> = {
    'Hiking Cycle': 'Ciclo de Subidas',
    'Cutting Cycle': 'Ciclo de Recortes',
    'Easing Pause': 'Pausa tras Recortes',
    'Restrictive Hold': 'Pausa Restrictiva',
    'On Hold': 'En Pausa',
  };
  return map[label] || label;
}

/* ============================================================================
 * 1. OVERVIEW DUAL CHARTS (HISTORICAL CYCLES: RELATIVE Δ BPS + STEPPED LEVEL)
 * ========================================================================== */

interface OverviewCycleChartsProps {
  banks: Record<string, CentralBankRateData>;
  hasLiveHistory: boolean;
  onSelectBank: (code: string) => void;
  isEs: boolean;
}

interface CycleHoverInfo {
  chart: 'relative' | 'level';
  code: string;
  label: string;
  rate: number;
  deltaBps: number;
  xPct: number;
  yPct: number;
}

export function OverviewCycleCharts({
  banks,
  hasLiveHistory,
  onSelectBank,
  isEs,
}: OverviewCycleChartsProps) {
  const bankList = useMemo(() => Object.values(banks), [banks]);
  const allCodes = useMemo(() => bankList.map((b) => b.code), [bankList]);

  const [windowMonths, setWindowMonths] = useState<6 | 12 | 24>(12);
  const [visibleCodes, setVisibleCodes] = useState<string[]>(() =>
    Object.keys(BANK_CHART_COLORS)
  );
  const [stepLineLevel, setStepLineLevel] = useState<boolean>(true);
  const [hoverInfo, setHoverInfo] = useState<CycleHoverInfo | null>(null);

  const activeSet = useMemo(() => new Set(visibleCodes), [visibleCodes]);
  const visibleBanks = useMemo(
    () => bankList.filter((b) => activeSet.has(b.code)),
    [bankList, activeSet]
  );

  const globalMaxTs = useMemo(() => {
    const allTs = bankList.flatMap((b) => b.history.map((p) => p.timestamp));
    return allTs.length > 0 ? Math.max(...allTs) : Date.now();
  }, [bankList]);

  const seriesByBank = useMemo(() => {
    const out: Record<
      string,
      Array<{ date: string; timestamp: number; label: string; rate: number; deltaBps: number }>
    > = {};
    for (const b of bankList) {
      const sliced = sliceHistoryByMonths(b.history, windowMonths, globalMaxTs);
      const startRate = sliced[0]?.rate ?? b.latestRate;
      out[b.code] = sliced.map((pt) => ({
        ...pt,
        deltaBps: Number(((pt.rate - startRate) * 100).toFixed(1)),
      }));
    }
    return out;
  }, [bankList, windowMonths, globalMaxTs]);

  const toggleCode = (code: string) => {
    setVisibleCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const toggleAllCodes = () => {
    if (visibleCodes.length === allCodes.length) {
      setVisibleCodes([]);
    } else {
      setVisibleCodes(allCodes);
    }
  };

  const { minTs, spanTs, xTicks } = useMemo(() => {
    const source = visibleBanks.length > 0 ? visibleBanks : bankList;
    const timestamps = source.flatMap((b) => (seriesByBank[b.code] || []).map((p) => p.timestamp));
    const rawMaxT = timestamps.length > 0 ? Math.max(...timestamps) : Date.now();
    const maxDate = new Date(rawMaxT);
    const minWindowCutoff = Date.UTC(
      maxDate.getUTCFullYear(),
      maxDate.getUTCMonth() - windowMonths,
      1
    );
    const rawMinT = timestamps.length > 0 ? Math.min(...timestamps) : minWindowCutoff;
    const minT = Math.max(rawMinT, minWindowCutoff);
    const maxT = rawMaxT > minT ? rawMaxT : minT + 180 * 86400000;
    const span = maxT - minT;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
      frac: f,
      label: formatShortMonthYear(minT + span * f),
    }));
    return { minTs: minT, spanTs: span, xTicks: ticks };
  }, [visibleBanks, bankList, seriesByBank, windowMonths]);

  const relBounds = useMemo(() => {
    const vals = visibleBanks.flatMap((b) =>
      (seriesByBank[b.code] || []).map((p) => p.deltaBps)
    );
    vals.push(0);
    return computeNiceBounds(vals, 50, 0.14);
  }, [visibleBanks, seriesByBank]);

  const lvlBounds = useMemo(() => {
    const vals = visibleBanks.flatMap((b) => (seriesByBank[b.code] || []).map((p) => p.rate));
    if (vals.length === 0) vals.push(0, 5);
    return computeNiceBounds(vals, 0.6, 0.12);
  }, [visibleBanks, seriesByBank]);

  const W = 600;
  const H = 255;
  const padL = 52;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (ts: number) => padL + ((ts - minTs) / Math.max(1, spanTs)) * plotW;
  const toRelY = (bps: number) =>
    padT + plotH - ((bps - relBounds.min) / relBounds.range) * plotH;
  const toLvlY = (rate: number) =>
    padT + plotH - ((rate - lvlBounds.min) / lvlBounds.range) * plotH;

  const zeroY = toRelY(0);
  const relTicks = generateTicks(relBounds.min, relBounds.max, 5).reverse();
  const lvlTicks = generateTicks(lvlBounds.min, lvlBounds.max, 5).reverse();

  const renderLegendRow = () => (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {bankList.map((b) => {
          const on = activeSet.has(b.code);
          const color = BANK_CHART_COLORS[b.code] || '#3B82F6';
          return (
            <button
              key={b.code}
              type="button"
              onClick={() => toggleCode(b.code)}
              aria-pressed={on}
              className={`px-2 py-0.5 rounded-[2px] border text-[10px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                on
                  ? 'bg-[var(--surface-2)] border-[var(--line-strong)] text-[var(--ink)]'
                  : 'bg-transparent border-[var(--line)] text-[var(--ink-faint)] opacity-55'
              }`}
            >
              <span className="w-2.5 h-1 rounded-[1px]" style={{ backgroundColor: color }} />
              <span>{b.code}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={toggleAllCodes}
        className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)] hover:text-[var(--ink)] px-2 py-0.5 border border-[var(--line)] rounded-[2px] cursor-pointer"
      >
        {visibleCodes.length === allCodes.length
          ? isEs
            ? 'Ocultar'
            : 'Clear'
          : isEs
          ? 'Todos'
          : 'Show All'}
      </button>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Window Selector + Live History Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            {isEs ? 'Periodo:' : 'Window:'}
          </span>
          <div className="inline-flex rounded-[2px] border border-[var(--line-strong)] overflow-hidden text-[10px] font-mono">
            {([6, 12, 24] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setWindowMonths(m)}
                className={`px-2.5 py-1 cursor-pointer ${
                  windowMonths === m
                    ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded-[2px] border text-[10px] font-mono uppercase tracking-wider ${
            hasLiveHistory
              ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
              : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--line)]'
          }`}
        >
          {hasLiveHistory
            ? isEs
              ? 'HISTORIAL 24M BIS / FRED'
              : '24M BIS / FRED LIVE'
            : isEs
            ? 'SPOT EN VIVO + BASE'
            : 'LIVE SPOT + FALLBACK'}
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* LEFT CHART: RELATIVE (Δ bps over selected cycle window) */}
        <div className="macro-panel p-4 sm:p-5 space-y-3 flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <h3 className="text-[11px] sm:text-xs font-semibold text-[var(--ink)] uppercase tracking-[0.08em]">
                {isEs
                  ? `CAMBIO DE TASAS (${windowMonths}M)`
                  : `RATE CHANGES (${windowMonths}M)`}
              </h3>
            </div>
            <span className="text-[10px] font-mono text-[var(--ink-muted)]">
              Δ vs {windowMonths}M {isEs ? 'Inicio' : 'Start'} (bps)
            </span>
          </div>

          {renderLegendRow()}

          <div className="relative w-full bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] p-2">
            {hoverInfo && hoverInfo.chart === 'relative' && (
              <div
                className="pointer-events-none absolute z-10 px-2.5 py-1.5 rounded-[2px] bg-[var(--surface)] border border-[var(--line-strong)] text-[10px] font-mono shadow-sm whitespace-nowrap"
                style={{
                  ...(hoverInfo.xPct > 52
                    ? { right: `${Math.max(2, 100 - hoverInfo.xPct)}%` }
                    : { left: `${Math.max(2, hoverInfo.xPct)}%` }),
                  top: `${Math.max(4, hoverInfo.yPct - 18)}%`,
                }}
              >
                <span
                  className="font-semibold mr-1.5"
                  style={{ color: BANK_CHART_COLORS[hoverInfo.code] }}
                >
                  {hoverInfo.code}
                </span>
                <span className="text-[var(--ink-muted)] mr-1.5">{hoverInfo.label}</span>
                <span
                  className={`font-semibold tabular-nums ${
                    hoverInfo.deltaBps > 0
                      ? 'text-[#10B981]'
                      : hoverInfo.deltaBps < 0
                      ? 'text-[#EF4444]'
                      : 'text-[var(--ink)]'
                  }`}
                >
                  {hoverInfo.deltaBps > 0 ? `+${hoverInfo.deltaBps}` : hoverInfo.deltaBps} bps
                </span>
                <span className="text-[var(--ink-muted)] ml-1.5">
                  ({hoverInfo.rate.toFixed(2)}%)
                </span>
              </div>
            )}

            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto"
              onMouseLeave={() => setHoverInfo(null)}
            >
              {relTicks.map((val, idx) => {
                const y = toRelY(val);
                const rounded = Math.round(val);
                const color =
                  rounded > 0
                    ? '#10B981'
                    : rounded < 0
                    ? '#EF4444'
                    : 'var(--ink-muted)';
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="var(--line)"
                      strokeOpacity="0.6"
                      strokeDasharray="2,3"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      fill={color}
                      fontSize="9"
                      fontFamily="monospace"
                      textAnchor="end"
                    >
                      {rounded > 0 ? `+${rounded}` : rounded}
                    </text>
                  </g>
                );
              })}

              {xTicks.map((t, idx) => {
                const x = padL + t.frac * plotW;
                return (
                  <g key={idx}>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={H - padB}
                      stroke="var(--line)"
                      strokeOpacity="0.4"
                    />
                    <text
                      x={x}
                      y={H - 9}
                      fill="var(--ink-muted)"
                      fontSize="9"
                      fontFamily="monospace"
                      textAnchor={idx === 0 ? 'start' : idx === xTicks.length - 1 ? 'end' : 'middle'}
                    >
                      {t.label}
                    </text>
                  </g>
                );
              })}

              {zeroY >= padT && zeroY <= H - padB && (
                <line
                  x1={padL}
                  y1={zeroY}
                  x2={W - padR}
                  y2={zeroY}
                  stroke="var(--ink-muted)"
                  strokeDasharray="4,4"
                  strokeWidth="1.2"
                />
              )}

              {visibleBanks.map((b) => {
                const color = BANK_CHART_COLORS[b.code] || '#3B82F6';
                const series = seriesByBank[b.code] || [];
                const pts = series.map((p) => ({
                  x: toX(p.timestamp),
                  y: toRelY(p.deltaBps),
                  raw: p,
                }));
                return (
                  <g key={b.code}>
                    <path
                      d={buildLinePath(pts)}
                      fill="none"
                      stroke={color}
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    {pts.map((pt, idx) => (
                      <circle
                        key={`${b.code}-rel-${idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={idx === pts.length - 1 ? 3.5 : 2.3}
                        fill="var(--bg)"
                        stroke={color}
                        strokeWidth="1.8"
                        className="cursor-pointer"
                        onMouseEnter={() =>
                          setHoverInfo({
                            chart: 'relative',
                            code: b.code,
                            label: pt.raw.label,
                            rate: pt.raw.rate,
                            deltaBps: pt.raw.deltaBps,
                            xPct: (pt.x / W) * 100,
                            yPct: (pt.y / H) * 100,
                          })
                        }
                        onClick={() => onSelectBank(b.code)}
                      />
                    ))}
                  </g>
                );
              })}

              {visibleBanks.length === 0 && (
                <text
                  x={W / 2}
                  y={H / 2}
                  fill="var(--ink-muted)"
                  fontSize="11"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  {isEs ? 'Selecciona un banco arriba' : 'Select at least one bank above'}
                </text>
              )}
            </svg>
          </div>
        </div>

        {/* RIGHT CHART: LEVEL (% Step Line default ON) */}
        <div className="macro-panel p-4 sm:p-5 space-y-3 flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <h3 className="text-[11px] sm:text-xs font-semibold text-[var(--ink)] uppercase tracking-[0.08em]">
                {isEs
                  ? `NIVEL DE TASAS (${windowMonths}M)`
                  : `RATE LEVELS (${windowMonths}M)`}
              </h3>
            </div>
            <label className="flex items-center gap-2 text-[10px] font-mono text-[var(--ink-secondary)] cursor-pointer select-none">
              <span>{isEs ? 'Escalón' : 'Step Line'}</span>
              <button
                type="button"
                role="switch"
                aria-checked={stepLineLevel}
                onClick={() => setStepLineLevel((s) => !s)}
                className={`w-8 h-4 rounded-full p-0.5 transition-colors cursor-pointer ${
                  stepLineLevel
                    ? 'bg-[var(--accent)]'
                    : 'bg-[var(--surface-2)] border border-[var(--line-strong)]'
                }`}
              >
                <span
                  className={`block w-3 h-3 rounded-full bg-white transition-transform ${
                    stepLineLevel ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </label>
          </div>

          {renderLegendRow()}

          <div className="relative w-full bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] p-2">
            {hoverInfo && hoverInfo.chart === 'level' && (
              <div
                className="pointer-events-none absolute z-10 px-2.5 py-1.5 rounded-[2px] bg-[var(--surface)] border border-[var(--line-strong)] text-[10px] font-mono shadow-sm whitespace-nowrap"
                style={{
                  ...(hoverInfo.xPct > 52
                    ? { right: `${Math.max(2, 100 - hoverInfo.xPct)}%` }
                    : { left: `${Math.max(2, hoverInfo.xPct)}%` }),
                  top: `${Math.max(4, hoverInfo.yPct - 18)}%`,
                }}
              >
                <span
                  className="font-semibold mr-1.5"
                  style={{ color: BANK_CHART_COLORS[hoverInfo.code] }}
                >
                  {hoverInfo.code}
                </span>
                <span className="text-[var(--ink-muted)] mr-1.5">{hoverInfo.label}</span>
                <span className="font-semibold text-[var(--ink)] tabular-nums">
                  {hoverInfo.rate.toFixed(2)}%
                </span>
                <span className="text-[var(--ink-muted)] ml-1.5">
                  ({hoverInfo.deltaBps > 0 ? `+${hoverInfo.deltaBps}` : hoverInfo.deltaBps} bps)
                </span>
              </div>
            )}

            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto"
              onMouseLeave={() => setHoverInfo(null)}
            >
              {lvlTicks.map((val, idx) => {
                const y = toLvlY(val);
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="var(--line)"
                      strokeOpacity="0.6"
                      strokeDasharray="2,3"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      fill="var(--ink-muted)"
                      fontSize="9"
                      fontFamily="monospace"
                      textAnchor="end"
                    >
                      {val.toFixed(2)}%
                    </text>
                  </g>
                );
              })}

              {xTicks.map((t, idx) => {
                const x = padL + t.frac * plotW;
                return (
                  <g key={idx}>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={H - padB}
                      stroke="var(--line)"
                      strokeOpacity="0.4"
                    />
                    <text
                      x={x}
                      y={H - 9}
                      fill="var(--ink-muted)"
                      fontSize="9"
                      fontFamily="monospace"
                      textAnchor={idx === 0 ? 'start' : idx === xTicks.length - 1 ? 'end' : 'middle'}
                    >
                      {t.label}
                    </text>
                  </g>
                );
              })}

              {visibleBanks.map((b) => {
                const color = BANK_CHART_COLORS[b.code] || '#3B82F6';
                const series = seriesByBank[b.code] || [];
                const pts = series.map((p) => ({
                  x: toX(p.timestamp),
                  y: toLvlY(p.rate),
                  raw: p,
                }));
                const d = stepLineLevel
                  ? `${buildStepPath(pts)} H ${(W - padR).toFixed(1)}`
                  : buildLinePath(pts);
                return (
                  <g key={b.code}>
                    <path
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    {pts.map((pt, idx) => (
                      <circle
                        key={`${b.code}-lvl-${idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={idx === pts.length - 1 ? 3.5 : 2.3}
                        fill="var(--bg)"
                        stroke={color}
                        strokeWidth="1.8"
                        className="cursor-pointer"
                        onMouseEnter={() =>
                          setHoverInfo({
                            chart: 'level',
                            code: b.code,
                            label: pt.raw.label,
                            rate: pt.raw.rate,
                            deltaBps: pt.raw.deltaBps,
                            xPct: (pt.x / W) * 100,
                            yPct: (pt.y / H) * 100,
                          })
                        }
                        onClick={() => onSelectBank(b.code)}
                      />
                    ))}
                  </g>
                );
              })}

              {visibleBanks.length === 0 && (
                <text
                  x={W / 2}
                  y={H / 2}
                  fill="var(--ink-muted)"
                  fontSize="11"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  {isEs ? 'Selecciona un banco arriba' : 'Select at least one bank above'}
                </text>
              )}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. 1v1 HISTORICAL RATE DIFFERENTIAL & SPREAD ANALYZER
 * ========================================================================== */

interface RateDifferentialChartProps {
  banks: Record<string, CentralBankRateData>;
  bankA: string;
  bankB: string;
  onChangePair: (nextA: string, nextB: string) => void;
  isEs: boolean;
}

export function RateDifferentialChart({
  banks,
  bankA,
  bankB,
  onChangePair,
  isEs,
}: RateDifferentialChartProps) {
  const [windowMonths, setWindowMonths] = useState<6 | 12 | 24>(12);
  const [relativeMode, setRelativeMode] = useState<boolean>(false);
  const [stepLine, setStepLine] = useState<boolean>(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const bankList = useMemo(() => Object.values(banks), [banks]);
  const aData = banks[bankA] || bankList[0];
  const bData = banks[bankB] || bankList[1] || bankList[0];

  const {
    unionPoints,
    aTsSet,
    bTsSet,
    currentSpreadBps,
    windowDeltaBps,
    minSpreadBps,
    maxSpreadBps,
  } = useMemo(() => {
    if (!aData || !bData) {
      return {
        unionPoints: [],
        aTsSet: new Set<number>(),
        bTsSet: new Set<number>(),
        currentSpreadBps: 0,
        windowDeltaBps: 0,
        minSpreadBps: 0,
        maxSpreadBps: 0,
      };
    }
    const pairMaxTs = Math.max(
      aData.history[aData.history.length - 1]?.timestamp ?? 0,
      bData.history[bData.history.length - 1]?.timestamp ?? 0
    );
    const histA = sliceHistoryByMonths(aData.history, windowMonths, pairMaxTs || undefined);
    const histB = sliceHistoryByMonths(bData.history, windowMonths, pairMaxTs || undefined);
    const aSet = new Set(histA.map((p) => p.timestamp));
    const bSet = new Set(histB.map((p) => p.timestamp));

    const tsSet = new Set<number>();
    for (const p of histA) tsSet.add(p.timestamp);
    for (const p of histB) tsSet.add(p.timestamp);
    const sortedTs = Array.from(tsSet).sort((x, y) => x - y);

    const startRateA = histA[0]?.rate ?? aData.latestRate;
    const startRateB = histB[0]?.rate ?? bData.latestRate;

    const pts = sortedTs.map((ts) => {
      const rateA = interpolateHistoricalRate(histA, ts, stepLine);
      const rateB = interpolateHistoricalRate(histB, ts, stepLine);
      const relA = Number(((rateA - startRateA) * 100).toFixed(1));
      const relB = Number(((rateB - startRateB) * 100).toFixed(1));
      const spreadBps = Number(((rateA - rateB) * 100).toFixed(1));
      const relSpreadBps = Number((relA - relB).toFixed(1));
      return {
        ts,
        label: formatMonthTick(ts),
        rateA,
        rateB,
        relA,
        relB,
        spreadBps,
        relSpreadBps,
      };
    });

    const curSpread = Number(((aData.latestRate - bData.latestRate) * 100).toFixed(1));
    const startSpread = pts.length > 0 ? pts[0].spreadBps : curSpread;
    const allSpreads = pts.map((p) => p.spreadBps);
    const minS = allSpreads.length > 0 ? Math.min(...allSpreads) : curSpread;
    const maxS = allSpreads.length > 0 ? Math.max(...allSpreads) : curSpread;

    return {
      unionPoints: pts,
      aTsSet: aSet,
      bTsSet: bSet,
      currentSpreadBps: curSpread,
      windowDeltaBps: Number((curSpread - startSpread).toFixed(1)),
      minSpreadBps: minS,
      maxSpreadBps: maxS,
    };
  }, [aData, bData, windowMonths, stepLine]);

  if (!aData || !bData || unionPoints.length === 0) return null;

  const isNeutralCarry = Math.abs(currentSpreadBps) < 0.5;
  const pairMeta =
    aData.currency === bData.currency
      ? { pair: `${aData.currency}/${bData.currency}`, bias: 'BULLISH' as const }
      : formatCanonicalFxPair(aData.currency, bData.currency);

  const minTs = unionPoints[0].ts;
  const maxTs = unionPoints[unionPoints.length - 1].ts;
  const spanTs = Math.max(1, maxTs - minTs);
  const spreadXTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
    frac,
    label: formatShortMonthYear(minTs + spanTs * frac),
  }));

  const W = 760;
  const H1 = 195;
  const H2 = 165;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;

  const toX = (ts: number) => padL + ((ts - minTs) / spanTs) * plotW;

  const seriesValues = unionPoints.flatMap((p) =>
    relativeMode ? [p.relA, p.relB] : [p.rateA, p.rateB]
  );
  const topBounds = computeNiceBounds(
    relativeMode ? [...seriesValues, 0] : seriesValues,
    relativeMode ? 40 : 0.6,
    0.14
  );
  const topPlotH = H1 - padT - padB;
  const toTopY = (v: number) => padT + topPlotH - ((v - topBounds.min) / topBounds.range) * topPlotH;

  const spreadVals = unionPoints.map((p) => (relativeMode ? p.relSpreadBps : p.spreadBps));
  spreadVals.push(relativeMode ? 0 : currentSpreadBps);
  const botBounds = computeNiceBounds(spreadVals, 35, 0.16);
  const botPlotH = H2 - padT - padB;
  const toBotY = (v: number) => padT + botPlotH - ((v - botBounds.min) / botBounds.range) * botPlotH;

  const ptsA = unionPoints.map((p) => ({
    x: toX(p.ts),
    y: toTopY(relativeMode ? p.relA : p.rateA),
  }));
  const ptsB = unionPoints.map((p) => ({
    x: toX(p.ts),
    y: toTopY(relativeMode ? p.relB : p.rateB),
  }));
  const ptsS = unionPoints.map((p) => ({
    x: toX(p.ts),
    y: toBotY(relativeMode ? p.relSpreadBps : p.spreadBps),
  }));

  const refSpreadVal = relativeMode ? 0 : currentSpreadBps;
  const refSpreadY = toBotY(refSpreadVal);

  const colorA = BANK_CHART_COLORS[aData.code] || '#3B82F6';
  const colorB = BANK_CHART_COLORS[bData.code] || '#EC4899';
  const activeHover = hoverIdx !== null ? unionPoints[hoverIdx] : null;

  return (
    <div className="macro-panel p-4 sm:p-6 space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={aData.code}
            onChange={(e) => onChangePair(e.target.value, bData.code)}
            aria-label="Bank A"
            className="h-9 bg-[var(--bg-subtle)] border border-[var(--line-strong)] text-[var(--ink)] text-xs px-3 rounded-[2px] font-mono font-semibold cursor-pointer outline-none focus:border-[var(--accent)]"
          >
            {bankList.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code} · {b.latestRate.toFixed(2)}%
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onChangePair(bData.code, aData.code)}
            title={isEs ? 'Invertir bancos' : 'Swap banks'}
            className="h-9 w-9 flex items-center justify-center rounded-[2px] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] border border-[var(--line-strong)] text-[var(--ink)] cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          <select
            value={bData.code}
            onChange={(e) => onChangePair(aData.code, e.target.value)}
            aria-label="Bank B"
            className="h-9 bg-[var(--bg-subtle)] border border-[var(--line-strong)] text-[var(--ink)] text-xs px-3 rounded-[2px] font-mono font-semibold cursor-pointer outline-none focus:border-[var(--accent)]"
          >
            {bankList.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code} · {b.latestRate.toFixed(2)}%
              </option>
            ))}
          </select>

          {aData.code !== bData.code && (
            <span className="px-2.5 py-1 rounded-[2px] border border-[var(--line-strong)] bg-[var(--bg-subtle)] text-[10px] font-mono uppercase tracking-wider text-[var(--ink-secondary)]">
              Carry:{' '}
              {isNeutralCarry ? (
                <strong className="text-[var(--ink)]">NEUTRAL (0 bps)</strong>
              ) : (
                <strong className={currentSpreadBps > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                  {pairMeta.bias === 'BULLISH' ? 'LONG' : 'SHORT'} {pairMeta.pair}
                </strong>
              )}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[2px] border border-[var(--line-strong)] overflow-hidden text-[10px] font-mono">
            {([6, 12, 24] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setWindowMonths(m)}
                className={`px-2 py-1.5 cursor-pointer ${
                  windowMonths === m
                    ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)]'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-[2px] border border-[var(--line-strong)] overflow-hidden text-[10px] font-mono uppercase">
            <button
              type="button"
              onClick={() => setRelativeMode(false)}
              className={`px-2.5 py-1.5 cursor-pointer ${
                !relativeMode
                  ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                  : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {isEs ? 'Absoluta (%)' : 'Absolute (%)'}
            </button>
            <button
              type="button"
              onClick={() => setRelativeMode(true)}
              className={`px-2.5 py-1.5 cursor-pointer ${
                relativeMode
                  ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                  : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {isEs ? 'Relativa (bps)' : 'Relative (bps)'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setStepLine((s) => !s)}
            className={`px-2.5 py-1.5 rounded-[2px] border text-[10px] font-mono uppercase cursor-pointer ${
              stepLine
                ? 'border-[var(--accent)] text-[var(--accent)] bg-[#3B82F6]/10'
                : 'border-[var(--line-strong)] text-[var(--ink-muted)]'
            }`}
          >
            {isEs ? 'Escalón' : 'Step'}: {stepLine ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px]">
          <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--ink-muted)]">
            {isEs ? 'SPREAD ACTUAL' : 'CURRENT SPREAD'} ({aData.code} − {bData.code})
          </div>
          <div
            className={`text-lg font-mono font-semibold mt-1 tabular-nums ${
              currentSpreadBps > 0
                ? 'text-[#10B981]'
                : currentSpreadBps < 0
                ? 'text-[#EF4444]'
                : 'text-[var(--ink)]'
            }`}
          >
            {currentSpreadBps > 0 ? `+${currentSpreadBps}` : currentSpreadBps} bps
          </div>
        </div>

        <div className="p-3.5 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px]">
          <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--ink-muted)]">
            {isEs ? `CAMBIO SPREAD ${windowMonths}M` : `${windowMonths}M SPREAD CHANGE`}
          </div>
          <div
            className={`text-lg font-mono font-semibold mt-1 tabular-nums ${
              windowDeltaBps > 0
                ? 'text-[#10B981]'
                : windowDeltaBps < 0
                ? 'text-[#EF4444]'
                : 'text-[var(--ink)]'
            }`}
          >
            {windowDeltaBps > 0 ? `+${windowDeltaBps}` : windowDeltaBps} bps
          </div>
        </div>

        <div className="p-3.5 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px]">
          <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--ink-muted)]">
            {isEs ? `RANGO ${windowMonths}M (MIN / MAX)` : `${windowMonths}M SPREAD RANGE`}
          </div>
          <div className="text-lg font-mono font-semibold mt-1 tabular-nums text-[var(--ink)]">
            {minSpreadBps > 0 ? `+${minSpreadBps}` : minSpreadBps} /{' '}
            {maxSpreadBps > 0 ? `+${maxSpreadBps}` : maxSpreadBps} bps
          </div>
        </div>
      </div>

      {/* Hover readout strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] px-3 py-1.5">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-1 rounded-[1px]" style={{ backgroundColor: colorA }} />
            <span className="font-semibold text-[var(--ink)]">{aData.code}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-1 rounded-[1px]" style={{ backgroundColor: colorB }} />
            <span className="font-semibold text-[var(--ink)]">{bData.code}</span>
          </span>
          <span className="flex items-center gap-1.5 text-[var(--accent)]">
            <span className="w-2.5 h-0.5 border-t-2 border-dashed border-[#3B82F6]" />
            <span>Spread ({aData.code} − {bData.code})</span>
          </span>
        </div>
        {activeHover ? (
          <div className="tabular-nums text-[var(--ink)]">
            <span className="text-[var(--ink-muted)] mr-2">{activeHover.label}:</span>
            <span style={{ color: colorA }} className="mr-2">
              {aData.code}{' '}
              {relativeMode
                ? `${activeHover.relA > 0 ? '+' : ''}${activeHover.relA} bps`
                : `${activeHover.rateA.toFixed(2)}%`}
            </span>
            <span style={{ color: colorB }} className="mr-2">
              {bData.code}{' '}
              {relativeMode
                ? `${activeHover.relB > 0 ? '+' : ''}${activeHover.relB} bps`
                : `${activeHover.rateB.toFixed(2)}%`}
            </span>
            <span className="text-[var(--accent)] font-semibold">
              Δ {(relativeMode ? activeHover.relSpreadBps : activeHover.spreadBps) > 0 ? '+' : ''}
              {relativeMode ? activeHover.relSpreadBps : activeHover.spreadBps} bps
            </span>
          </div>
        ) : (
          <span className="text-[var(--ink-muted)]">
            {isEs ? 'Pasa el cursor por el gráfico' : 'Hover any point'}
          </span>
        )}
      </div>

      {/* Stacked Top Chart: Two Bank Historical Paths */}
      <div className="space-y-3">
        <div className="w-full bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] p-2">
          <svg
            viewBox={`0 0 ${W} ${H1}`}
            className="w-full h-auto"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {generateTicks(topBounds.min, topBounds.max, 5)
              .reverse()
              .map((val, idx) => {
                const y = toTopY(val);
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="var(--line)"
                      strokeDasharray="2,3"
                      strokeOpacity="0.6"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      fill="var(--ink-muted)"
                      fontSize="9"
                      fontFamily="monospace"
                      textAnchor="end"
                    >
                      {relativeMode
                        ? `${Math.round(val) > 0 ? '+' : ''}${Math.round(val)}`
                        : `${val.toFixed(2)}%`}
                    </text>
                  </g>
                );
              })}

            {spreadXTicks.map((tick, tIdx) => {
              const tx = padL + tick.frac * plotW;
              return (
                <g key={`xtick-${tIdx}`}>
                  <line
                    x1={tx}
                    y1={padT}
                    x2={tx}
                    y2={H1 - padB}
                    stroke="var(--line)"
                    strokeOpacity="0.35"
                  />
                  <text
                    x={tx}
                    y={H1 - 8}
                    fill="var(--ink-muted)"
                    fontSize="9"
                    fontFamily="monospace"
                    textAnchor={tIdx === 0 ? 'start' : tIdx === 4 ? 'end' : 'middle'}
                  >
                    {tick.label}
                  </text>
                </g>
              );
            })}

            {activeHover && (
              <line
                x1={toX(activeHover.ts)}
                y1={padT}
                x2={toX(activeHover.ts)}
                y2={H1 - padB}
                stroke="var(--accent)"
                strokeWidth="1"
                strokeDasharray="3,3"
                strokeOpacity="0.85"
              />
            )}

            <path
              d={stepLine ? buildStepPath(ptsA) : buildLinePath(ptsA)}
              fill="none"
              stroke={colorA}
              strokeWidth="2.2"
            />
            <path
              d={stepLine ? buildStepPath(ptsB) : buildLinePath(ptsB)}
              fill="none"
              stroke={colorB}
              strokeWidth="2.2"
            />

            {unionPoints.map((p, idx) => {
              const x = toX(p.ts);
              const isA = aTsSet.has(p.ts);
              const isB = bTsSet.has(p.ts);
              const isHovered = hoverIdx === idx;
              return (
                <g key={idx}>
                  {isA && (
                    <circle
                      cx={x}
                      cy={ptsA[idx].y}
                      r={isHovered ? 4.2 : 2.6}
                      fill="var(--bg)"
                      stroke={colorA}
                      strokeWidth="1.8"
                    />
                  )}
                  {isB && (
                    <circle
                      cx={x}
                      cy={ptsB[idx].y}
                      r={isHovered ? 4.2 : 2.6}
                      fill="var(--bg)"
                      stroke={colorB}
                      strokeWidth="1.8"
                    />
                  )}
                  {isHovered && !isA && (
                    <circle
                      cx={x}
                      cy={ptsA[idx].y}
                      r="3"
                      fill="var(--bg)"
                      stroke={colorA}
                      strokeWidth="1.5"
                    />
                  )}
                  {isHovered && !isB && (
                    <circle
                      cx={x}
                      cy={ptsB[idx].y}
                      r="3"
                      fill="var(--bg)"
                      stroke={colorB}
                      strokeWidth="1.5"
                    />
                  )}
                  <circle
                    cx={x}
                    cy={ptsA[idx].y}
                    r="8"
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(idx)}
                  />
                  <circle
                    cx={x}
                    cy={ptsB[idx].y}
                    r="8"
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(idx)}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Bottom Chart: Historical Spread (A - B) bps */}
        <div className="w-full bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] p-2">
          <svg
            viewBox={`0 0 ${W} ${H2}`}
            className="w-full h-auto"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {generateTicks(botBounds.min, botBounds.max, 4)
              .reverse()
              .map((val, idx) => {
                const y = toBotY(val);
                const r = Math.round(val);
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="var(--line)"
                      strokeDasharray="2,3"
                      strokeOpacity="0.6"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      fill="var(--ink-muted)"
                      fontSize="9"
                      fontFamily="monospace"
                      textAnchor="end"
                    >
                      {r > 0 ? `+${r}` : r} bps
                    </text>
                  </g>
                );
              })}

            {refSpreadY >= padT && refSpreadY <= H2 - padB && (
              <line
                x1={padL}
                y1={refSpreadY}
                x2={W - padR}
                y2={refSpreadY}
                stroke="var(--ink-muted)"
                strokeDasharray="4,4"
              />
            )}

            {activeHover && (
              <line
                x1={toX(activeHover.ts)}
                y1={padT}
                x2={toX(activeHover.ts)}
                y2={H2 - padB}
                stroke="var(--accent)"
                strokeWidth="1"
                strokeDasharray="3,3"
                strokeOpacity="0.85"
              />
            )}

            <path
              d={
                stepLine
                  ? buildStepAreaPath(ptsS, Math.min(H2 - padB, Math.max(padT, refSpreadY)))
                  : buildLineAreaPath(ptsS, Math.min(H2 - padB, Math.max(padT, refSpreadY)))
              }
              fill="#3B82F6"
              fillOpacity="0.14"
            />
            <path
              d={stepLine ? buildStepPath(ptsS) : buildLinePath(ptsS)}
              fill="none"
              stroke="#3B82F6"
              strokeWidth="2.2"
              strokeDasharray="5,3"
            />

            {ptsS.map((pt, idx) => (
              <g key={idx}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={hoverIdx === idx ? 4.2 : 2.5}
                  fill="var(--bg)"
                  stroke="#3B82F6"
                  strokeWidth="1.8"
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="8"
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(idx)}
                />
              </g>
            ))}
          </svg>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. FX CARRY MATRIX (8x8 LIVE DIFFERENTIAL HEATMAP)
 * ========================================================================== */

interface FxCarryMatrixProps {
  banks: Record<string, CentralBankRateData>;
  onSelectPair: (bankA: string, bankB: string) => void;
  isEs: boolean;
}

export function FxCarryMatrix({ banks, onSelectPair, isEs }: FxCarryMatrixProps) {
  const [hoverCell, setHoverCell] = useState<{
    rowCode: string;
    colCode: string;
    rowCcy: string;
    colCcy: string;
    spreadBps: number;
  } | null>(null);

  const sortedBanks = useMemo(
    () => Object.values(banks).sort((a, b) => b.latestRate - a.latestRate),
    [banks]
  );

  const hoverPair =
    hoverCell && hoverCell.rowCode !== hoverCell.colCode
      ? formatCanonicalFxPair(hoverCell.rowCcy, hoverCell.colCcy)
      : null;

  return (
    <div className="macro-panel p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div>
          <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-[0.08em] flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-[var(--accent)]" />
            {isEs ? 'Matriz de Carry G10 (bps)' : 'G10 FX Carry Matrix (bps)'}
          </h3>
          <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
            {isEs
              ? 'Tasa de la fila menos la columna en bps. Haz clic en una celda para abrir el spread 1v1.'
              : 'Row rate minus column rate in bps. Click any cell to open the 1v1 spread chart.'}
          </p>
        </div>
        <span className="chip text-[10px]">
          {isEs ? '28 Cruces G10' : '28 G10 Crosses'}
        </span>
      </div>

      {/* Hover Trade Strip */}
      <div className="px-3 py-2 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] text-[11px] font-mono flex items-center justify-between">
        {hoverCell && hoverPair ? (
          <>
            <span>
              {hoverCell.spreadBps === 0 ? (
                <strong className="text-[var(--ink)]">NEUTRAL {hoverPair.pair}</strong>
              ) : (
                <strong
                  className={hoverCell.spreadBps > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}
                >
                  {hoverPair.bias === 'BULLISH' ? 'LONG' : 'SHORT'} {hoverPair.pair}
                </strong>
              )}{' '}
              <span className="text-[var(--ink-muted)]">
                ({hoverCell.rowCode} {isEs ? 'largo' : 'long'} vs {hoverCell.colCode}{' '}
                {isEs ? 'corto' : 'short'})
              </span>
            </span>
            <span
              className={`font-semibold tabular-nums ${
                hoverCell.spreadBps > 0
                  ? 'text-[#10B981]'
                  : hoverCell.spreadBps < 0
                  ? 'text-[#EF4444]'
                  : 'text-[var(--ink-muted)]'
              }`}
            >
              {hoverCell.spreadBps === 0
                ? isEs
                  ? '0 bps carry neutral'
                  : '0 bps neutral carry'
                : `${hoverCell.spreadBps > 0 ? `+${hoverCell.spreadBps}` : hoverCell.spreadBps} bps carry`}
            </span>
          </>
        ) : (
          <span className="text-[var(--ink-muted)]">
            {isEs
              ? 'Pasa el cursor o haz clic en una celda para ver el carry.'
              : 'Hover or click any cell to see the carry bias.'}
          </span>
        )}
      </div>

      <div className="overflow-x-auto touch-scroll">
        <table className="w-full border-collapse font-mono text-[11px] min-w-[680px]">
          <thead>
            <tr className="bg-[var(--surface-2)] text-[10px] text-[var(--ink-muted)] uppercase">
              <th className="p-2 border border-[var(--line)] text-left">LONG \ SHORT</th>
              {sortedBanks.map((col) => (
                <th key={col.code} className="p-2 border border-[var(--line)] text-center">
                  <div>{col.currency}</div>
                  <div className="text-[9px] text-[var(--ink-faint)] tabular-nums">
                    {col.latestRate.toFixed(2)}%
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedBanks.map((row) => (
              <tr key={row.code}>
                <th className="p-2 border border-[var(--line)] bg-[var(--surface-2)] text-left font-semibold text-[var(--ink)] whitespace-nowrap">
                  <span>{row.currency}</span>{' '}
                  <span className="text-[9px] text-[var(--ink-muted)] font-normal tabular-nums">
                    ({row.latestRate.toFixed(2)}%)
                  </span>
                </th>
                {sortedBanks.map((col) => {
                  if (row.code === col.code) {
                    return (
                      <td
                        key={col.code}
                        className="p-2 border border-[var(--line)] text-center text-[var(--ink-faint)] bg-[var(--bg-subtle)]"
                      >
                        --
                      </td>
                    );
                  }
                  const spreadBps = Math.round((row.latestRate - col.latestRate) * 100);
                  const intensity = Math.min(0.32, Math.abs(spreadBps) / 1400);
                  const bg =
                    spreadBps > 0
                      ? `rgba(16, 185, 129, ${Math.max(0.06, intensity).toFixed(2)})`
                      : spreadBps < 0
                      ? `rgba(239, 68, 68, ${Math.max(0.06, intensity).toFixed(2)})`
                      : 'transparent';

                  return (
                    <td
                      key={col.code}
                      style={{ backgroundColor: bg }}
                      onMouseEnter={() =>
                        setHoverCell({
                          rowCode: row.code,
                          colCode: col.code,
                          rowCcy: row.currency,
                          colCcy: col.currency,
                          spreadBps,
                        })
                      }
                      onMouseLeave={() => setHoverCell(null)}
                      onClick={() => onSelectPair(row.code, col.code)}
                      className="p-2 border border-[var(--line)] text-center tabular-nums font-semibold cursor-pointer hover:ring-1 hover:ring-inset hover:ring-[var(--accent)] transition"
                    >
                      <span
                        className={
                          spreadBps > 0
                            ? 'text-[#10B981]'
                            : spreadBps < 0
                            ? 'text-[#EF4444]'
                            : 'text-[var(--ink-muted)]'
                        }
                      >
                        {spreadBps > 0 ? `+${spreadBps}` : spreadBps}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. G10 YIELD LADDER & MEETING COLLISION TIMELINE
 * ========================================================================== */

interface YieldLadderAndTimelineProps {
  banks: Record<string, CentralBankRateData>;
  onSelectBank: (code: string) => void;
  isEs: boolean;
}

export function YieldLadderAndTimeline({
  banks,
  onSelectBank,
  isEs,
}: YieldLadderAndTimelineProps) {
  const [rangeMonths, setRangeMonths] = useState<1 | 3 | 6 | 12>(3);

  const rankedBanks = useMemo(() => {
    const list = Object.values(banks).sort((a, b) => b.latestRate - a.latestRate);
    const maxRate = Math.max(0.5, ...list.map((b) => b.latestRate));
    return { list, maxRate };
  }, [banks]);

  const { events, clusters, horizonDays } = useMemo(() => {
    const now = Date.now();
    const maxDays = rangeMonths * 30;
    const rawEvents: Array<{
      code: string;
      dateIso: string;
      label: string;
      daysAway: number;
    }> = [];

    for (const b of Object.values(banks)) {
      for (const iso of b.meetings) {
        const ts = new Date(iso).getTime();
        if (Number.isNaN(ts)) continue;
        const daysAway = Math.max(0, Math.round((ts - now) / 86400000));
        if (daysAway <= maxDays) {
          const datePart = iso.split('T')[0];
          const [y, m, d] = datePart.split('-');
          const mLabel = MONTH_ABBR[Math.max(0, Math.min(11, Number(m) - 1))];
          rawEvents.push({
            code: b.code,
            dateIso: datePart,
            label: `${mLabel} ${d}, ${y}`,
            daysAway,
          });
        }
      }
    }

    rawEvents.sort((a, b) => a.daysAway - b.daysAway);

    const grouped: Array<{
      startDays: number;
      endDays: number;
      items: typeof rawEvents;
      isCollision: boolean;
    }> = [];

    for (const ev of rawEvents) {
      const last = grouped[grouped.length - 1];
      if (last && ev.daysAway - last.startDays <= 4) {
        last.items.push(ev);
        last.endDays = ev.daysAway;
        last.isCollision = new Set(last.items.map((x) => x.code)).size >= 2;
      } else {
        grouped.push({
          startDays: ev.daysAway,
          endDays: ev.daysAway,
          items: [ev],
          isCollision: false,
        });
      }
    }

    return { events: rawEvents, clusters: grouped, horizonDays: maxDays };
  }, [banks, rangeMonths]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* LEFT: G10 YIELD LADDER & CYCLE MOMENTUM */}
      <div className="macro-panel p-4 sm:p-5 space-y-4">
        <div className="border-b border-[var(--line)] pb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-[0.08em] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[var(--accent)]" />
              {isEs ? 'Ranking de Tasas G10 (12M)' : 'G10 Yield Ladder'}
            </h3>
            <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
              {isEs
                ? 'De mayor a menor tasa oficial con el cambio de los últimos 12 meses.'
                : 'Ranked from highest to lowest rate with 12-month changes.'}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 font-mono text-xs">
          {rankedBanks.list.map((b, rank) => {
            const color = BANK_CHART_COLORS[b.code] || '#3B82F6';
            const barWidth = Math.max(4, Math.round((b.latestRate / rankedBanks.maxRate) * 100));
            return (
              <button
                key={b.code}
                type="button"
                onClick={() => onSelectBank(b.code)}
                className="w-full text-left p-2.5 rounded-[2px] bg-[var(--bg-subtle)] hover:bg-[var(--surface-hover)] border border-[var(--line)] transition cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[var(--ink-faint)] w-4">#{rank + 1}</span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="font-semibold text-[var(--ink)]">
                      {b.code} ({b.currency})
                    </span>
                    <span
                      className={`text-[10px] tabular-nums ${
                        b.delta12mBps > 0
                          ? 'text-[#10B981]'
                          : b.delta12mBps < 0
                          ? 'text-[#EF4444]'
                          : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      12M: {b.delta12mBps > 0 ? `+${b.delta12mBps}` : b.delta12mBps} bps
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-[var(--ink)]">
                      {b.latestRate.toFixed(2)}%
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-semibold border rounded-[2px] ${b.policyStance.badgeClass}`}
                    >
                      {translateStanceLabel(b.policyStance.label, isEs)}
                    </span>
                  </div>
                </div>

                <div className="h-1.5 w-full bg-[var(--surface-2)] rounded-[2px] overflow-hidden border border-[var(--line)]">
                  <div
                    className="h-full transition-all"
                    style={{ width: `${barWidth}%`, backgroundColor: color }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT: MEETING COLLISION TIMELINE */}
      <div className="macro-panel p-4 sm:p-5 space-y-4">
        <div className="border-b border-[var(--line)] pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-[0.08em] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--accent)]" />
              {isEs ? 'Calendario de Reuniones' : 'Upcoming Meetings Timeline'}
            </h3>
            <p className="text-[11px] text-[var(--ink-muted)] font-sans mt-0.5">
              {isEs
                ? 'Marca semanas con varios bancos centrales seguidos (≤4 días).'
                : 'Highlights weeks where multiple banks meet within 4 days.'}
            </p>
          </div>

          <div className="inline-flex rounded-[2px] border border-[var(--line-strong)] overflow-hidden text-[10px] font-mono">
            {([1, 3, 6, 12] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setRangeMonths(m)}
                className={`px-2.5 py-1 cursor-pointer ${
                  rangeMonths === m
                    ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)]'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>
        </div>

        {/* SVG Timeline Axis */}
        <div className="w-full bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px] p-3">
          <svg viewBox="0 0 540 94" className="w-full h-auto">
            <line x1="20" y1="50" x2="520" y2="50" stroke="var(--line-strong)" strokeWidth="2" />
            <text x="20" y="86" fill="var(--ink-muted)" fontSize="9" fontFamily="monospace">
              {isEs ? 'Hoy' : 'Today'}
            </text>
            <text
              x="520"
              y="86"
              fill="var(--ink-muted)"
              fontSize="9"
              fontFamily="monospace"
              textAnchor="end"
            >
              +{horizonDays}d
            </text>

            {(() => {
              let lastLabelX = -999;
              let upperRow = false;
              return clusters.map((c, idx) => {
                const x = 20 + (Math.min(horizonDays, c.startDays) / Math.max(1, horizonDays)) * 500;
                if (x - lastLabelX < 72) {
                  upperRow = !upperRow;
                } else {
                  upperRow = false;
                }
                lastLabelX = x;
                const labelY = upperRow ? 14 : c.isCollision ? 27 : 31;
                const textAnchor: 'start' | 'middle' | 'end' =
                  x < 80 ? 'start' : x > 460 ? 'end' : 'middle';
                return (
                  <g key={idx}>
                    {upperRow && (
                      <line
                        x1={x}
                        y1={17}
                        x2={x}
                        y2={42}
                        stroke="var(--line-strong)"
                        strokeDasharray="2,2"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={50}
                      r={c.isCollision ? 7 : 4.5}
                      fill={c.isCollision ? '#A855F7' : '#3B82F6'}
                      stroke="var(--bg)"
                      strokeWidth="2"
                    />
                    <text
                      x={x}
                      y={labelY}
                      fill={c.isCollision ? '#A855F7' : 'var(--ink-secondary)'}
                      fontSize={c.isCollision ? '9' : '8'}
                      fontWeight="bold"
                      fontFamily="monospace"
                      textAnchor={textAnchor}
                    >
                      {Array.from(new Set(c.items.map((i) => i.code))).join('+')}
                    </text>
                    <text
                      x={x}
                      y={69}
                      fill="var(--ink-faint)"
                      fontSize="8"
                      fontFamily="monospace"
                      textAnchor={textAnchor}
                    >
                      +{c.startDays}d
                    </text>
                  </g>
                );
              });
            })()}
          </svg>
        </div>

        {/* Cluster Cards */}
        <div className="space-y-2 max-h-[290px] overflow-y-auto pr-1 font-mono text-xs">
          {events.length === 0 ? (
            <div className="p-4 text-center text-[var(--ink-muted)] bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px]">
              {isEs
                ? `Sin reuniones en los próximos ${rangeMonths} meses.`
                : `No meetings in the next ${rangeMonths} month(s).`}
            </div>
          ) : (
            clusters.map((cluster, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-[2px] border flex flex-wrap items-center justify-between gap-2 ${
                  cluster.isCollision
                    ? 'bg-[#A855F7]/10 border-[#A855F7]/30'
                    : 'bg-[var(--bg-subtle)] border-[var(--line)]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {cluster.items.map((ev) => (
                    <button
                      key={`${ev.code}-${ev.dateIso}`}
                      type="button"
                      onClick={() => onSelectBank(ev.code)}
                      className="px-2 py-0.5 rounded-[2px] bg-[var(--surface)] border border-[var(--line-strong)] hover:border-[var(--accent)] text-[10px] font-semibold cursor-pointer flex items-center gap-1.5"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: BANK_CHART_COLORS[ev.code] || '#3B82F6' }}
                      />
                      <span>{ev.code}</span>
                      <span className="text-[var(--ink-muted)] font-normal">{ev.label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  {cluster.isCollision && (
                    <span className="px-1.5 py-0.5 rounded-[2px] bg-[#A855F7]/20 text-[#A855F7] font-semibold uppercase">
                      {isEs ? 'Coinciden' : 'Overlap'}
                    </span>
                  )}
                  <span className="text-[var(--ink-muted)] tabular-nums">+{cluster.startDays}d</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. SINGLE BANK HISTORICAL CYCLE CHART (WITH TRANSIENT WHAT-IF PREVIEW)
 * ========================================================================== */

interface SingleBankHistoryChartProps {
  bank: CentralBankRateData;
  whatIfBps: number;
  isEs: boolean;
}

export function SingleBankHistoryChart({
  bank,
  whatIfBps,
  isEs,
}: SingleBankHistoryChartProps) {
  const [windowMonths, setWindowMonths] = useState<6 | 12 | 24>(24);
  const [stepLine, setStepLine] = useState<boolean>(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const hist = useMemo(
    () => sliceHistoryByMonths(bank.history, windowMonths),
    [bank.history, windowMonths]
  );

  const nextTs = useMemo(() => {
    const t = parseHistoryTimestamp(bank.nextMeeting);
    const lastTs = hist[hist.length - 1]?.timestamp ?? Date.now();
    return t > lastTs ? t : lastTs + 30 * 86400000;
  }, [bank.nextMeeting, hist]);

  if (!hist || hist.length === 0) return null;

  const startRate = hist[0].rate;
  const projectedRate = Number((bank.latestRate + whatIfBps / 100).toFixed(2));

  const W = 640;
  const H = 235;
  const padL = 52;
  const padR = 24;
  const padT = 24;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allRates = [...hist.map((p) => p.rate), ...(whatIfBps !== 0 ? [projectedRate] : [])];
  const bounds = computeNiceBounds(allRates, 0.5, 0.16);
  const yTicks = generateTicks(bounds.min, bounds.max, 5).reverse();

  const minTs = hist[0].timestamp;
  const maxTs = whatIfBps !== 0 ? nextTs : hist[hist.length - 1].timestamp;
  const spanTs = Math.max(1, maxTs - minTs);

  const toX = (ts: number) => padL + ((ts - minTs) / spanTs) * plotW;
  const toY = (val: number) => padT + plotH - ((val - bounds.min) / bounds.range) * plotH;

  const basePts = hist.map((p) => ({ x: toX(p.timestamp), y: toY(p.rate), raw: p }));
  const baselineY = toY(startRate);
  const color = BANK_CHART_COLORS[bank.code] || '#3B82F6';
  const projColor = whatIfBps > 0 ? '#10B981' : '#EF4444';

  const lastPt = basePts[basePts.length - 1];
  const nextX = toX(nextTs);
  const nextY = toY(projectedRate);

  const xAxisTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    frac: f,
    label: formatShortMonthYear(minTs + spanTs * f),
  }));

  const activeHover = hoveredIdx !== null ? hist[hoveredIdx] : null;
  const activeHoverDelta = activeHover
    ? Number(((activeHover.rate - startRate) * 100).toFixed(1))
    : 0;

  return (
    <div className="macro-panel p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[var(--accent)]" />
          <h3 className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider">
            {isEs ? 'Historial de Tasas' : 'Rate History'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-[2px] border border-[var(--line-strong)] overflow-hidden text-[10px] font-mono">
            {([6, 12, 24] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setWindowMonths(m)}
                className={`px-2 py-1 cursor-pointer ${
                  windowMonths === m
                    ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)]'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-[10px] font-mono text-[var(--ink-secondary)] cursor-pointer select-none">
            <span>{isEs ? 'Escalón' : 'Step Line'}</span>
            <button
              type="button"
              role="switch"
              aria-checked={stepLine}
              onClick={() => setStepLine((s) => !s)}
              className={`w-8 h-4 rounded-full p-0.5 transition-colors cursor-pointer ${
                stepLine
                  ? 'bg-[var(--accent)]'
                  : 'bg-[var(--surface-2)] border border-[var(--line-strong)]'
              }`}
            >
              <span
                className={`block w-3 h-3 rounded-full bg-white transition-transform ${
                  stepLine ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </label>
        </div>
      </div>

      {/* Hover details strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono px-3 py-1.5 bg-[var(--bg-subtle)] border border-[var(--line)] rounded-[2px]">
        <div className="flex items-center gap-3">
          <span className="text-[var(--ink-muted)]">
            {isEs ? 'Inicio:' : 'Start:'}{' '}
            <strong className="text-[var(--ink)]">{startRate.toFixed(2)}%</strong>
          </span>
          <span className="text-[var(--ink-muted)]">
            {isEs ? 'Actual:' : 'Current:'}{' '}
            <strong className="text-[var(--ink)]">{bank.latestRate.toFixed(2)}%</strong>
          </span>
          {whatIfBps !== 0 && (
            <span className={whatIfBps > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
              What-If: {whatIfBps > 0 ? `+${whatIfBps}` : whatIfBps} bps → {projectedRate.toFixed(2)}%
            </span>
          )}
        </div>
        {activeHover ? (
          <div className="tabular-nums text-[var(--ink)]">
            <span className="text-[var(--ink-muted)] mr-2">{activeHover.label}:</span>
            <strong className="mr-2">{activeHover.rate.toFixed(2)}%</strong>
            <span
              className={
                activeHoverDelta > 0
                  ? 'text-[#10B981]'
                  : activeHoverDelta < 0
                  ? 'text-[#EF4444]'
                  : 'text-[var(--ink-muted)]'
              }
            >
              ({activeHoverDelta > 0 ? '+' : ''}
              {activeHoverDelta} bps)
            </span>
          </div>
        ) : (
          <span className="text-[var(--ink-muted)]">
            {isEs ? 'Pasa el cursor por el gráfico' : 'Hover any point'}
          </span>
        )}
      </div>

      <div className="w-full bg-[var(--bg-subtle)] border border-[var(--line)] p-3 rounded-[2px]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto max-h-[260px]"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {yTicks.map((val, idx) => {
            const y = toY(val);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="var(--line)"
                  strokeDasharray="3,3"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  fill="var(--ink-muted)"
                  fontSize="9"
                  fontFamily="monospace"
                  textAnchor="end"
                >
                  {val.toFixed(2)}%
                </text>
              </g>
            );
          })}

          {xAxisTicks.map((t, idx) => {
            const x = padL + t.frac * plotW;
            return (
              <text
                key={`bank-x-${idx}`}
                x={x}
                y={H - 8}
                fill="var(--ink-muted)"
                fontSize="8.5"
                fontFamily="monospace"
                textAnchor={idx === 0 ? 'start' : idx === xAxisTicks.length - 1 ? 'end' : 'middle'}
              >
                {t.label}
              </text>
            );
          })}

          {/* Baseline at start of window */}
          <line
            x1={padL}
            y1={baselineY}
            x2={W - padR}
            y2={baselineY}
            stroke="var(--ink-muted)"
            strokeDasharray="4,4"
            strokeOpacity="0.65"
          />

          {/* Shaded area + line */}
          <path
            d={
              stepLine
                ? buildStepAreaPath(basePts, H - padB)
                : buildLineAreaPath(basePts, H - padB)
            }
            fill={color}
            fillOpacity="0.10"
          />
          <path
            d={stepLine ? buildStepPath(basePts) : buildLinePath(basePts)}
            fill="none"
            stroke={color}
            strokeWidth="2.4"
          />

          {/* Optional What-If dashed step projection */}
          {whatIfBps !== 0 && lastPt && (
            <g>
              <path
                d={
                  stepLine
                    ? `M ${lastPt.x.toFixed(1)} ${lastPt.y.toFixed(1)} H ${nextX.toFixed(1)} V ${nextY.toFixed(1)}`
                    : `M ${lastPt.x.toFixed(1)} ${lastPt.y.toFixed(1)} L ${nextX.toFixed(1)} ${nextY.toFixed(1)}`
                }
                fill="none"
                stroke={projColor}
                strokeWidth="2.2"
                strokeDasharray="4,3"
              />
              <circle
                cx={nextX}
                cy={nextY}
                r="4"
                fill="var(--surface)"
                stroke={projColor}
                strokeWidth="2"
              />
              <text
                x={nextX}
                y={nextY - 8}
                fill={projColor}
                fontSize="9.5"
                fontWeight="bold"
                fontFamily="monospace"
                textAnchor="end"
              >
                {projectedRate.toFixed(2)}%
              </text>
            </g>
          )}

          {/* Observation Nodes */}
          {basePts.map((pt, idx) => (
            <g key={pt.raw.date}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoveredIdx === idx || idx === basePts.length - 1 ? 4 : 2.5}
                fill="var(--surface)"
                stroke={color}
                strokeWidth="2"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
