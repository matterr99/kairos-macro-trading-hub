import { Activity, RefreshCw, AlertTriangle, TrendingUp, TrendingDown, ShieldAlert } from 'lucide-react';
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
    fxLink: 'Sensitive to Fed expectations; rising 2Y yields directly support USD vs low-yielders (JPY, CHF).',
    fxLinkEs: 'Sensible a expectativas de la Fed; subidas del 2Y fortalecen al USD frente a JPY y CHF.',
  },
  {
    id: 'DGS10',
    label: 'US 10-Year Treasury Yield',
    labelEs: 'Bono del Tesoro EE.UU. 10A',
    unit: '%',
    decimals: 2,
    fxLink: 'Global cost of capital benchmark; rapid spikes tighten financial conditions and pressure equities/AUD/NZD.',
    fxLinkEs: 'Referencia global del costo de capital; repuntes bruscos endurecen liquidez y presionan AUD/NZD.',
  },
  {
    id: 'T10Y2Y',
    label: '10Y–2Y Yield Curve Spread',
    labelEs: 'Diferencial Curva 10A–2A',
    unit: '%',
    decimals: 2,
    fxLink: 'Negative (<0%) signals inverted recessionary curve; rapid steepening often precedes Fed easing cycles.',
    fxLinkEs: 'Negativo (<0%) indica curva invertida; un empinamiento rápido suele anticipar recortes de tasas.',
  },
  {
    id: 'VIXCLS',
    label: 'CBOE Volatility Index (VIX)',
    labelEs: 'Índice de Volatilidad (VIX)',
    unit: '',
    decimals: 2,
    fxLink: '>25 = Risk-Off regime (favors JPY, CHF, USD); <15 = Risk-On carry regime (favors AUD, NZD, GBP).',
    fxLinkEs: '>25 = Modo Risk-Off (favorece JPY, CHF, USD); <15 = Modo Risk-On carry (favorece AUD, NZD, GBP).',
  },
  {
    id: 'DCOILWTICO',
    label: 'WTI Crude Oil (Spot)',
    labelEs: 'Petróleo Crudo WTI (Spot)',
    unit: '$',
    decimals: 2,
    fxLink: 'Key terms-of-trade driver for CAD (net exporter); oil surges also feed headline inflation expectations.',
    fxLinkEs: 'Motor clave de términos de intercambio para CAD; alzas fuertes también reavivan expectativas de inflación.',
  },
  {
    id: 'DTWEXBGS',
    label: 'Broad USD Trade-Weighted Index',
    labelEs: 'Índice Amplio USD (Ponderado)',
    unit: '',
    decimals: 2,
    fxLink: 'Measures broad USD strength across major trading partners to confirm DXY directional trend.',
    fxLinkEs: 'Mide la fortaleza amplia del USD frente a socios comerciales clave para confirmar tendencia del DXY.',
  },
];

export function IntermarketPanel({ language = 'en', onReturnToHub }: IntermarketPanelProps) {
  const isEs = language === 'es';
  const { snapshot, isLoading, error, refetch } = useIntermarketData();

  const series = snapshot?.series || {};
  const vixVal = series.VIXCLS?.value ?? null;
  const curveVal = series.T10Y2Y?.value ?? null;

  let regimeLabel = isEs ? 'SIN DATOS EN VIVO' : 'AWAITING LIVE DATA';
  let regimeBadgeClass = 'text-[var(--ink-muted)] bg-[var(--surface-2)] border-[var(--line)]';
  let regimeDesc = isEs
    ? 'Sincroniza para evaluar el régimen de riesgo global (VIX + Curva de Bonos).'
    : 'Sync to evaluate the live global risk regime (VIX + Sovereign Yield Curve).';

  if (vixVal !== null) {
    if (vixVal >= 25) {
      regimeLabel = isEs ? 'RISK-OFF // MIEDO (VIX ≥ 25)' : 'RISK-OFF // FEAR (VIX ≥ 25)';
      regimeBadgeClass = 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/40';
      regimeDesc = isEs
        ? 'Alta aversión al riesgo: prioriza flujos defensivos (JPY / CHF / USD) y evita carry agresivo en AUD/NZD.'
        : 'Elevated fear regime: favor defensive safe-haven flows (JPY / CHF / USD) and tighten exposure on high-beta FX.';
    } else if (vixVal >= 20) {
      regimeLabel = isEs ? 'PRECAUCIÓN (VIX 20–25)' : 'CAUTION REGIME (VIX 20–25)';
      regimeBadgeClass = 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/40';
      regimeDesc = isEs
        ? 'Volatilidad moderada-alta: exige confirmación estricta de tasas y 3+ razones antes de operar.'
        : 'Elevated volatility: require strict rate differential alignment and 3+ fundamental drivers.';
    } else if (vixVal >= 15) {
      regimeLabel = isEs ? 'RÉGIMEN NORMAL (VIX 15–20)' : 'BALANCED REGIME (VIX 15–20)';
      regimeBadgeClass = 'text-[#3B82F6] bg-[#3B82F6]/10 border-[#3B82F6]/40';
      regimeDesc = isEs
        ? 'Condiciones equilibradas: los diferenciales de tasas de bancos centrales lideran la dirección FX.'
        : 'Balanced market regime: central bank rate differentials and macro surprises cleanly drive FX pairs.';
    } else {
      regimeLabel = isEs ? 'RISK-ON // EUFORIA (VIX < 15)' : 'RISK-ON // CARRY (VIX < 15)';
      regimeBadgeClass = 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/40';
      regimeDesc = isEs
        ? 'Baja volatilidad: el apetito por riesgo favorece divisas de mayor rendimiento (AUD, NZD, GBP) frente a JPY/CHF.'
        : 'Low-volatility regime: risk appetite supports carry & commodity currencies (AUD, NZD, GBP) vs JPY/CHF.';
    }
  }

  return (
    <div className="w-full bg-[var(--bg)] text-[var(--ink)] font-sans antialiased min-h-screen pb-16 transition-colors">
      <ToolHeader
        onReturnToHub={onReturnToHub}
        language={language}
        eyebrow="INTERMARKET & YIELDS"
        tags={[
          'FRED LIVE',
          snapshot ? (isEs ? 'CONECTADO' : 'LIVE TELEMETRY') : isLoading ? 'SYNCING...' : 'STANDBY',
        ]}
        title={isEs ? 'Panel Intermercado y Rendimientos' : 'Live Intermarket & Bond Yields'}
        subtitle={
          isEs
            ? 'Rendimientos soberanos de EE.UU., curva 2s10s, VIX, petróleo WTI e índice amplio del dólar alimentados por tu clave privada FRED.'
            : 'US Treasury yields, 2s10s curve spread, VIX fear gauge, WTI crude oil, and Broad USD index powered by your private FRED key.'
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
            ? 'Muestra en tiempo real los 6 termómetros globales que mueven el mercado FX: bonos del Tesoro (2Y/10Y), inversión de curva, miedo (VIX), petróleo WTI y dólar amplio.'
            : 'Tracks the 6 global macro thermometers that drive FX transmission: US 2Y & 10Y yields, 2s10s curve inversion, VIX risk sentiment, WTI crude oil, and Broad USD.'
        }
        steps={
          isEs
            ? [
                'Revisa primero el veredicto de Régimen de Riesgo (VIX) arriba.',
                'Compara la dirección de US 2Y y WTI antes de operar USD, JPY, CHF o CAD.',
                'Usa "Auto-Fill" dentro de Quant Desk para importar VIX y WTI automáticamente.',
              ]
            : [
                'Check the Risk Regime verdict banner first (VIX + 2s10s curve).',
                'Check US 2Y and WTI direction before trading USD, JPY, CHF, or CAD crosses.',
                'Use "Auto-Fill" inside Quant Desk to pull live VIX & WTI straight into Pillar 4.',
              ]
        }
        keyRule={
          isEs
            ? 'Si VIX ≥ 25 (Risk-Off), prioriza pares con JPY/CHF fuertes; si WTI sube fuerte, apoya al CAD.'
            : 'When VIX ≥ 25 (Risk-Off), favor JPY/CHF strength; sharp WTI surges directly support CAD.'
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
        <div className="macro-panel p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--accent)]" />
              <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                {isEs ? '// VEREDICTO DE RÉGIMEN GLOBAL' : '// GLOBAL RISK REGIME VERDICT'}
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

          {snapshot?.updatedAt && (
            <div className="text-[10px] text-[var(--ink-muted)] shrink-0">
              {isEs ? 'Actualizado:' : 'Synced:'}{' '}
              {new Date(snapshot.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
                  {point?.date && (
                    <div className="text-[9px] text-[var(--ink-faint)]">
                      FRED Obs: {point.date}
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
