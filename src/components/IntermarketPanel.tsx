import { Activity, RefreshCw, AlertTriangle, TrendingUp, TrendingDown, ShieldAlert, Clock } from 'lucide-react';
import { Language } from '../types';
import { useIntermarketData } from '../hooks/useIntermarketData';
import { ToolHeader } from './ToolHeader';
import { ToolGuide } from './ToolGuide';

export interface IntermarketPanelProps {
  language?: Language;
  onReturnToHub?: () => void;
}

interface CardMeta {
  id: string;
  label: string;
  labelEs: string;
  unit: string;
  decimals: number;
  fxLink: string;
  fxLinkEs: string;
}

const INTERMARKET_CARDS: CardMeta[] = [
  {
    id: 'DGS2',
    label: 'US 2-Year Treasury Yield',
    labelEs: 'Bono del Tesoro EE.UU. 2A',
    unit: '%',
    decimals: 2,
    fxLink: 'Tracks Fed rate expectations; rising 2Y yields support USD vs low-yielders (JPY, CHF).',
    fxLinkEs: 'Sigue expectativas de la Fed; subidas del 2Y apoyan al USD frente a JPY y CHF.',
  },
  {
    id: 'DGS10',
    label: 'US 10-Year Treasury Yield',
    labelEs: 'Bono del Tesoro EE.UU. 10A',
    unit: '%',
    decimals: 2,
    fxLink: 'Global benchmark for long-term yields; sharp spikes tighten conditions and weigh on stocks, AUD, and NZD.',
    fxLinkEs: 'Referencia de tasas largas; subidas bruscas ajustan condiciones y presionan bolsas, AUD y NZD.',
  },
  {
    id: 'T10Y2Y',
    label: '10Y–2Y Yield Curve Spread',
    labelEs: 'Diferencial Curva 10A–2A',
    unit: '%',
    decimals: 2,
    fxLink: 'Below 0% means an inverted curve; 2Y falling + 10Y rising (bull steepening) is a commodity/AUD tailwind (Class 53).',
    fxLinkEs: 'Por debajo de 0% indica curva invertida; 2A cayendo + 10A subiendo (empinamiento alcista) favorece materias primas y AUD (Clase 53).',
  },
  {
    id: 'VIXCLS',
    label: 'CBOE Volatility Index (VIX)',
    labelEs: 'Índice de Volatilidad (VIX)',
    unit: '',
    decimals: 2,
    fxLink: '>25 = Risk-Off (favors JPY, CHF, USD); <15 = Risk-On carry (favors AUD, NZD, GBP).',
    fxLinkEs: '>25 = Risk-Off (favorece JPY, CHF, USD); <15 = Risk-On carry (favorece AUD, NZD, GBP).',
  },
  {
    id: 'DCOILWTICO',
    label: 'WTI Crude Oil (Spot)',
    labelEs: 'Petróleo Crudo WTI (Spot)',
    unit: '$',
    decimals: 2,
    fxLink: 'Supports CAD (oil exporter) and weighs on JPY (energy importer, Class 44); crashing oil aborts CAD buys.',
    fxLinkEs: 'Apoya al CAD (exportador de crudo) y presiona al JPY (importador energético, Clase 44); petróleo desplomándose aborta compras en CAD.',
  },
  {
    id: 'DTWEXBGS',
    label: 'US Dollar Index (DXY)',
    labelEs: 'Índice Dólar USD (DXY)',
    unit: '',
    decimals: 2,
    fxLink: 'Tracks live USD strength against major G10 currencies to confirm the macro USD trend.',
    fxLinkEs: 'Mide la fuerza del USD en tiempo real frente a divisas G10 para confirmar la tendencia del dólar.',
  },
];

function formatLocalDateTime(isoStr?: string): string | null {
  if (!isoStr) return null;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return null;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} · ${hh}:${mi}`;
}

export function IntermarketPanel({ language = 'en', onReturnToHub }: IntermarketPanelProps) {
  const isEs = language === 'es';
  const { snapshot, isLoading, error, refetch } = useIntermarketData();
  const updatedStamp = formatLocalDateTime(snapshot?.updatedAt);

  const series = snapshot?.series || {};
  const vixVal = series.VIXCLS?.value ?? null;
  const curveVal = series.T10Y2Y?.value ?? null;

  let regimeLabel = isEs ? 'SIN DATOS' : 'NO DATA YET';
  let regimeBadgeClass = 'text-[var(--ink-muted)] bg-[var(--surface-2)] border-[var(--line)]';
  let regimeDesc = isEs
    ? 'Sincroniza para ver el tono de riesgo global (VIX + curva de bonos).'
    : 'Sync to check the current risk mood (VIX + yield curve).';

  if (vixVal !== null) {
    if (vixVal >= 25) {
      regimeLabel = isEs ? 'RISK-OFF · MIEDO (VIX ≥ 25)' : 'RISK-OFF · FEAR (VIX ≥ 25)';
      regimeBadgeClass = 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/40';
      regimeDesc = isEs
        ? 'Miedo alto: prioriza refugios (JPY, CHF, USD) y evita carry agresivo en AUD/NZD.'
        : 'High fear: favor safe havens (JPY, CHF, USD) and cut exposure on high-beta pairs.';
    } else if (vixVal >= 20) {
      regimeLabel = isEs ? 'PRECAUCIÓN (VIX 20–25)' : 'CAUTION (VIX 20–25)';
      regimeBadgeClass = 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/40';
      regimeDesc = isEs
        ? 'Volatilidad elevada: exige tasas a favor y 3+ razones claras antes de entrar.'
        : 'Higher volatility: demand rate differential alignment and 3+ clear reasons before trading.';
    } else if (vixVal >= 15) {
      regimeLabel = isEs ? 'NORMAL (VIX 15–20)' : 'NORMAL (VIX 15–20)';
      regimeBadgeClass = 'text-[#3B82F6] bg-[#3B82F6]/10 border-[#3B82F6]/40';
      regimeDesc = isEs
        ? 'Mercado estable: mandan los diferenciales de tasas y las sorpresas macro.'
        : 'Balanced market: central bank rate differentials and macro surprises lead FX.';
    } else {
      regimeLabel = isEs ? 'RISK-ON · CARRY (VIX < 15)' : 'RISK-ON · CARRY (VIX < 15)';
      regimeBadgeClass = 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/40';
      regimeDesc = isEs
        ? 'Baja volatilidad: el apetito por riesgo favorece divisas de carry (AUD, NZD, GBP) frente a JPY/CHF.'
        : 'Low volatility: risk appetite favors carry and commodity currencies (AUD, NZD, GBP) vs JPY/CHF.';
    }
  }

  return (
    <div className="w-full bg-[var(--bg)] text-[var(--ink)] font-sans antialiased min-h-screen pb-16 transition-colors">
      <ToolHeader
        onReturnToHub={onReturnToHub}
        language={language}
        eyebrow={isEs ? 'PILAR 4 · INTERMERCADO Y BONOS' : 'PILLAR 4 · INTERMARKET & YIELDS'}
        tags={[
          'FRED LIVE',
          snapshot ? (isEs ? 'CONECTADO' : 'LIVE') : isLoading ? 'SYNCING...' : 'STANDBY',
          ...(updatedStamp ? [`${isEs ? 'ACT:' : 'UPDATED:'} ${updatedStamp}`] : []),
        ]}
        title={isEs ? 'P4 · Intermercado y Rendimientos' : 'P4 · Intermarket & Bond Yields'}
        subtitle={
          isEs
            ? 'Bonos del Tesoro de EE.UU., curva 2s10s, VIX, petróleo WTI e índice amplio del dólar desde tu clave de FRED.'
            : 'US Treasury yields, 2s10s curve, VIX, WTI crude, and Broad USD index via your FRED key.'
        }
        actions={
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isLoading}
            className="h-9 px-3.5 rounded-[2px] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--line-strong)] text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink)] cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? (isEs ? 'Sincronizando...' : 'Syncing...') : isEs ? 'Sincronizar FRED' : 'Sync FRED Data'}</span>
          </button>
        }
      />

      <ToolGuide
        language={language}
        title={isEs ? 'Intermercado y Bonos' : 'Intermarket & Bond Yields'}
        whatItDoes={
          isEs
            ? 'Muestra en vivo los 6 indicadores clave que mueven el FX: bonos de EE.UU. (2Y/10Y), curva 2s10s, VIX, petróleo WTI y dólar amplio.'
            : 'Tracks the 6 key macro gauges that move FX: US 2Y & 10Y yields, 2s10s curve, VIX, WTI crude, and Broad USD.'
        }
        steps={
          isEs
            ? [
                'Mira primero el estado de riesgo (VIX) arriba.',
                'Revisa US 2Y y WTI antes de operar USD, JPY, CHF o CAD.',
                'Usa "Auto-Fill" en Quant Desk para pasar VIX y WTI al Pilar 4.',
              ]
            : [
                'Check the risk mood banner first (VIX + 2s10s curve).',
                'Check US 2Y and WTI direction before trading USD, JPY, CHF, or CAD.',
                'Use "Auto-Fill" in Quant Desk to pull VIX and WTI into Pillar 4.',
              ]
        }
        keyRule={
          isEs
            ? 'Si VIX ≥ 25 (Risk-Off), prioriza JPY/CHF fuertes; si el WTI sube fuerte, apoya al CAD.'
            : 'When VIX ≥ 25 (Risk-Off), favor JPY/CHF strength; sharp WTI rallies support CAD.'
        }
      />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 font-mono">
        {error && (
          <div className="bg-[var(--surface)] border border-[#F59E0B]/40 rounded-[2px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5 sm:mt-0" />
              <span className="font-sans text-[var(--ink-secondary)]">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-3 py-1.5 rounded-[2px] bg-[var(--surface-2)] border border-[var(--line-strong)] text-[10px] font-semibold uppercase tracking-wider cursor-pointer shrink-0"
            >
              {isEs ? 'Reintentar' : 'Retry'}
            </button>
          </div>
        )}

        {/* Automated Risk Regime Banner */}
        <div className="macro-panel p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--accent)]" />
              <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                {isEs ? 'ESTADO DE RIESGO GLOBAL' : 'GLOBAL RISK MOOD'}
              </span>
              <span className={`px-2 py-0.5 rounded-[2px] text-[10px] font-bold border ${regimeBadgeClass}`}>
                {regimeLabel}
              </span>
              {curveVal !== null && (
                <span
                  className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold border ${
                    curveVal < 0
                      ? 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30'
                      : 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30'
                  }`}
                >
                  2s10s: {curveVal < 0 ? (isEs ? 'INVERTIDA' : 'INVERTED') : isEs ? 'NORMAL' : 'POSITIVE'} (
                  {curveVal > 0 ? `+${curveVal.toFixed(2)}` : curveVal.toFixed(2)}%)
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--ink-secondary)] font-sans leading-relaxed">{regimeDesc}</p>
          </div>

          {updatedStamp && (
            <div className="inline-flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--ink-muted)] shrink-0 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span>{isEs ? 'Última Actualización:' : 'Last Data Update:'}</span>
              <span className="font-semibold text-[var(--ink)]">{updatedStamp}</span>
            </div>
          )}
        </div>

        {/* 6 KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {INTERMARKET_CARDS.map((card) => {
            const point = series[card.id];
            const valStr = point
              ? card.unit === '$'
                ? `$${point.value.toFixed(card.decimals)}`
                : `${point.value.toFixed(card.decimals)}${card.unit}`
              : '—';
            const delta = point?.delta ?? null;

            return (
              <div key={card.id} className="macro-panel p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      {isEs ? card.labelEs : card.label}
                    </span>
                    <span className="chip text-[9px]">{card.id}</span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-2xl font-bold text-[var(--ink)] tabular-nums">{valStr}</div>
                    {delta !== null && (
                      <span
                        className={`text-xs font-semibold tabular-nums inline-flex items-center gap-1 ${
                          delta > 0
                            ? 'text-[#10B981]'
                            : delta < 0
                            ? 'text-[#EF4444]'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {delta > 0 ? <TrendingUp className="w-3 h-3" /> : delta < 0 ? <TrendingDown className="w-3 h-3" /> : <Activity className="w-3 h-3" />}
                        {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--line)] space-y-1">
                  <p className="text-[11px] text-[var(--ink-muted)] font-sans leading-relaxed">
                    {isEs ? card.fxLinkEs : card.fxLink}
                  </p>
                  {(point?.date || updatedStamp) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-[var(--ink-faint)] tabular-nums">
                      {point?.date && <span>FRED Obs: {point.date}</span>}
                      {updatedStamp && (
                        <span>
                          {isEs ? 'Act:' : 'Updated:'} {updatedStamp}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
