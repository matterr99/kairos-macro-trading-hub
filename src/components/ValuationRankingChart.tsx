import React from 'react';
import { Lock, Unlock, RefreshCw } from 'lucide-react';
import { Language } from '../types';

interface ValuationRankingChartProps {
  totals: Record<string, number>;
  previousTotals?: Record<string, number> | null;
  lockedAt?: string | null;
  language?: Language;
  onLockPriorWeek?: () => void;
  onUnlockPriorWeek?: () => void;
  selectedCurrency?: string;
  onSelectCurrency?: (ccy: string) => void;
}

export const ValuationRankingChart: React.FC<ValuationRankingChartProps> = ({
  totals,
  previousTotals,
  lockedAt,
  language = 'en',
  onLockPriorWeek,
  onUnlockPriorWeek,
  selectedCurrency,
  onSelectCurrency
}) => {
  const isEs = language === 'es';
  const isLocked = Boolean(previousTotals);
  const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'];
  const scores = currencies.map(c => totals[c] !== undefined ? totals[c] : 0);
  const prevScores = previousTotals
    ? currencies.map(c => previousTotals[c] !== undefined ? previousTotals[c] : 0)
    : [];

  // Compute dynamic scale boundaries across both current and prior-week scores
  const maxAbs = Math.max(...scores.map(s => Math.abs(s)), ...prevScores.map(s => Math.abs(s)), 0.5);
  const maxScore = Math.max(3.0, parseFloat((maxAbs * 1.25).toFixed(1)));

  // Use explicit pixel heights inside the 224px (112px per half) chart so bars never collapse in flex layouts
  // and equal Prior Wk vs Current scores align pixel-for-pixel.
  const MAX_BAR_PX = 84;
  const getBarHeightPx = (val: number) =>
    Math.min(MAX_BAR_PX, Math.max(4, Math.round((Math.abs(val) / maxScore) * MAX_BAR_PX)));

  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] p-5 font-mono">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 pb-3 border-b border-[var(--line)] gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="h-1.5 w-1.5 bg-[var(--accent)] shrink-0" aria-hidden="true" />
          <h3 className="text-[11px] font-semibold text-[var(--ink)] uppercase tracking-[0.08em]">
            {isEs ? 'Matriz de Ranking de Valoración' : 'Valuation Ranking Matrix'}
          </h3>
          <span className="text-[10px] text-[var(--ink-muted)] uppercase hidden sm:inline tracking-[0.08em]">
            // G8 Currencies
          </span>
          {isLocked && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-amber-500/15 text-[#F59E0B] border border-amber-500/40 rounded-[2px]"
              title={
                isEs
                  ? 'Semana previa bloqueada. Actualiza tus datos crudos diariamente para ver el cambio Δ en vivo.'
                  : 'Prior week baseline locked. Update raw indicator data daily to track live Δ momentum shifts.'
              }
            >
              <Lock size={10} />
              {isEs ? `Base Bloqueada (${lockedAt || 'Activa'})` : `Prior Wk Locked (${lockedAt || 'Active'})`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 bg-[#10B981]" />
            <span className="text-[var(--ink-muted)]">{isEs ? 'Alcista' : 'Bullish'}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 bg-[#EF4444]" />
            <span className="text-[var(--ink-muted)]">{isEs ? 'Bajista' : 'Bearish'}</span>
          </div>
          {isLocked && (
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 bg-[#F59E0B]" />
              <span className="text-[var(--ink-muted)]">{isEs ? 'Sem. Previa' : 'Prior Wk'}</span>
            </div>
          )}

          {onLockPriorWeek && !isLocked && (
            <button
              type="button"
              onClick={onLockPriorWeek}
              title={
                isEs
                  ? 'Congela los valores actuales como Semana Previa para comparar tus actualizaciones diarias de la semana siguiente'
                  : 'Freeze current scores as Prior Week baseline so you can track daily changes all next week'
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider border border-amber-500/60 bg-amber-500/15 text-[#F59E0B] hover:bg-amber-500/25 transition-colors cursor-pointer rounded-[2px]"
            >
              <Lock size={11} />
              <span>{isEs ? 'Bloquear Sem. Previa' : 'Lock Prior Week'}</span>
            </button>
          )}

          {onLockPriorWeek && isLocked && (
            <button
              type="button"
              onClick={onLockPriorWeek}
              title={
                isEs
                  ? 'Congelar los valores actuales como una nueva Semana Previa (requiere confirmación)'
                  : 'Lock current scores as a new Prior Week baseline (asks for confirmation)'
              }
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider border border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--ink)] hover:border-amber-500/60 hover:text-[#F59E0B] transition-colors cursor-pointer rounded-[2px]"
            >
              <RefreshCw size={10} />
              <span>{isEs ? 'Nueva Semana' : 'Lock New Week'}</span>
            </button>
          )}

          {isLocked && onUnlockPriorWeek && (
            <button
              type="button"
              onClick={onUnlockPriorWeek}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider border border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:border-[#EF4444]/50 hover:text-[#EF4444] transition-colors cursor-pointer rounded-[2px]"
              title={isEs ? 'Desbloquear y quitar base previa' : 'Unlock and clear Prior Week baseline'}
            >
              <Unlock size={10} />
              <span>{isEs ? 'Quitar' : 'Unlock'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Bar Chart Area (Fixed 224px = 112px positive + 112px negative) */}
      <div className="relative w-full h-[224px] select-none">
        {/* Background Grid Lines */}
        <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-40">
          <div className="border-b border-dashed border-[var(--line)] w-full" />
          <div className="border-b border-dashed border-[var(--line)] w-full" />
          <div className="border-b border-dashed border-[var(--line)] w-full" />
          <div className="border-b border-dashed border-[var(--line)] w-full" />
          <div className="border-b border-dashed border-[var(--line)] w-full" />
        </div>

        {/* Center Zero Baseline */}
        <div className="absolute left-0 right-0 top-1/2 border-b border-[var(--line-strong)] pointer-events-none z-10" />

        {/* Bars Columns Grid */}
        <div className="absolute inset-0 grid grid-cols-8 gap-2 sm:gap-4 px-2 sm:px-6">
          {currencies.map(curr => {
            const score = totals[curr] !== undefined ? totals[curr] : 0;
            const prevScore = previousTotals && previousTotals[curr] !== undefined ? previousTotals[curr] : null;
            const isSelected = selectedCurrency === curr;
            const isPositive = score > 0;
            const isNegative = score < 0;

            const barPx = getBarHeightPx(score);
            const prevBarPx = prevScore !== null ? getBarHeightPx(prevScore) : 0;

            return (
              <div
                key={curr}
                onClick={() => onSelectCurrency && onSelectCurrency(curr)}
                className={`relative h-full flex flex-col items-center cursor-pointer group transition-opacity ${
                  isSelected ? 'opacity-100' : 'opacity-85 hover:opacity-100'
                }`}
              >
                {/* Top Half (Positive / Bullish — 112px) */}
                <div className="w-full h-[112px] flex items-end justify-center gap-1.5 pb-[2px]">
                  {prevScore !== null && prevScore > 0 && (
                    <div
                      className="flex flex-col items-center justify-end"
                      title={`${isEs ? 'Semana Previa' : 'Prior Week'}: +${prevScore}`}
                    >
                      <span className="text-[9px] sm:text-[10px] font-semibold text-[#F59E0B] tabular-nums leading-none mb-1">
                        +{prevScore}
                      </span>
                      <div
                        className="w-3 sm:w-4 bg-[#F59E0B]/80 transition-all duration-300"
                        style={{ height: `${prevBarPx}px` }}
                      />
                    </div>
                  )}
                  {isPositive && (
                    <div
                      className="flex flex-col items-center justify-end"
                      title={`${isEs ? 'Actual' : 'Current'}: +${score}`}
                    >
                      <span className="text-[10px] sm:text-[11px] font-semibold text-[#10B981] tabular-nums leading-none mb-1">
                        +{score}
                      </span>
                      <div
                        className={`${isLocked ? 'w-3.5 sm:w-5' : 'w-5 sm:w-6'} bg-[#10B981] group-hover:brightness-110 transition-all duration-300`}
                        style={{ height: `${barPx}px` }}
                      />
                    </div>
                  )}
                </div>

                {/* Bottom Half (Negative / Bearish — 112px) */}
                <div className="w-full h-[112px] flex items-start justify-center gap-1.5 pt-[2px]">
                  {prevScore !== null && prevScore < 0 && (
                    <div
                      className="flex flex-col items-center justify-start"
                      title={`${isEs ? 'Semana Previa' : 'Prior Week'}: ${prevScore}`}
                    >
                      <div
                        className="w-3 sm:w-4 bg-[#F59E0B]/80 transition-all duration-300"
                        style={{ height: `${prevBarPx}px` }}
                      />
                      <span className="text-[9px] sm:text-[10px] font-semibold text-[#F59E0B] tabular-nums leading-none mt-1">
                        {prevScore}
                      </span>
                    </div>
                  )}
                  {isNegative && (
                    <div
                      className="flex flex-col items-center justify-start"
                      title={`${isEs ? 'Actual' : 'Current'}: ${score}`}
                    >
                      <div
                        className={`${isLocked ? 'w-3.5 sm:w-5' : 'w-5 sm:w-6'} bg-[#EF4444] group-hover:brightness-110 transition-all duration-300`}
                        style={{ height: `${barPx}px` }}
                      />
                      <span className="text-[10px] sm:text-[11px] font-semibold text-[#EF4444] tabular-nums leading-none mt-1">
                        {score}
                      </span>
                    </div>
                  )}
                  {score === 0 && (
                    <div className="flex flex-col items-center justify-start">
                      <span className="text-[10px] font-semibold text-[var(--ink-muted)] leading-none mt-1 tabular-nums">
                        0
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Currency Letters Axis + Optional WoW Delta */}
      <div className="grid grid-cols-8 gap-2 sm:gap-4 px-2 sm:px-6 pt-3 mt-1 border-t border-[var(--line)]">
        {currencies.map(curr => {
          const isSelected = selectedCurrency === curr;
          const score = totals[curr] !== undefined ? totals[curr] : 0;
          const prevScore = previousTotals && previousTotals[curr] !== undefined ? previousTotals[curr] : null;
          const delta = prevScore !== null ? parseFloat((score - prevScore).toFixed(1)) : null;

          return (
            <div key={curr} className="flex flex-col items-center gap-1">
              <button
                onClick={() => onSelectCurrency && onSelectCurrency(curr)}
                className={`w-full h-9 rounded-[2px] flex items-center justify-center text-center text-[10px] sm:text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                    : 'bg-[var(--surface-2)] text-[var(--ink-muted)] border-[var(--line)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]'
                }`}
              >
                {curr}
              </button>
              {delta !== null && (
                <span
                  className={`text-[9px] font-mono font-bold tabular-nums ${
                    delta > 0 ? 'text-[#10B981]' : delta < 0 ? 'text-[#EF4444]' : 'text-[var(--ink-muted)]'
                  }`}
                  title={`${isEs ? 'Cambio Semanal' : 'WoW Change'}: ${prevScore} → ${score}`}
                >
                  Δ{delta > 0 ? `+${delta}` : delta}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-1 text-[10px] text-[var(--ink-muted)] font-sans">
        <span>
          {isLocked
            ? (isEs
                ? 'Base previa bloqueada — edita tus datos crudos abajo cada día para ver la evolución (Δ) en tiempo real.'
                : 'Prior week locked — edit raw indicator data below each day to watch live Δ momentum shifts.')
            : (isEs
                ? 'Haz clic en "Bloquear Sem. Previa" al cierre de la semana para comparar cambios diarios la semana siguiente.'
                : 'Click "Lock Prior Week" at week-end to freeze baseline bars and track daily changes all next week.')}
        </span>
        <span className="font-mono text-[var(--accent)] uppercase tabular-nums shrink-0">Scale: &plusmn;{maxScore}</span>
      </div>
    </div>
  );
};
