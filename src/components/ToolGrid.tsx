import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { ToolSubTab, Language } from '../types';
import { TRANSLATIONS } from '../locales/translations';

export const CENTRAL_BANK_URL = 'https://central-bank-tool.onrender.com/';

interface ToolEntry {
  id: ToolSubTab;
  tag: string;
  badge?: string;
  title: string;
  desc: string;
  cta: string;
  external?: boolean;
}

export function getToolCatalog(language: Language): ToolEntry[] {
  const es = language === 'es';
  const t = TRANSLATIONS[language].tools;

  return [
    {
      id: 'calendar-filter',
      tag: es ? 'Calendario & Flujos' : 'Calendar & Event Risk',
      badge: es ? 'Motor Principal' : 'Primary Engine',
      title: t.hubCard1Title,
      desc: t.hubCard1Desc,
      cta: es ? 'Abrir Calendario' : 'Launch Calendar'
    },
    {
      id: 'quant-desk',
      tag: es ? 'Mesa Cuantitativa' : 'Sentiment Definer',
      badge: es ? 'Modelo 5 Pilares' : '5-Pillar Model',
      title: es ? 'Definidor de Sentimiento de Divisas' : 'Currency Sentiment Definer',
      desc: es
        ? 'Mesa cuantitativa de cinco pilares: catalizadores de noticias, posicionamiento minorista contrario (SSI), ponderación macro, apetito por riesgo y bancos centrales.'
        : 'Quantitative multi-factor sentiment verification desk. Evaluates news catalysts, retail crowd positioning (SSI), macro multi-factor weights, risk appetite, and central bank trajectory.',
      cta: es ? 'Abrir Quant Desk' : 'Open Quant Desk'
    },
    {
      id: 'currency-strength',
      tag: es ? 'Valoración Fundamental' : 'Valuation Index',
      badge: es ? '28 Cruces G10' : '28 Cross Pairs',
      title: t.hubCard2Title,
      desc: t.hubCard2Desc,
      cta: es ? 'Explorar Fuerza' : 'View Valuation'
    },
    {
      id: 'calculator',
      tag: es ? 'Gestión de Capital' : 'Risk & Position Sizing',
      badge: es ? 'Modelo Exacto' : 'Exact Sizing',
      title: t.hubCard4Title,
      desc: t.hubCard4Desc,
      cta: es ? 'Calcular Riesgo' : 'Calculate Sizing'
    },
    {
      id: 'consensus',
      tag: es ? 'Desviación de Datos' : 'Expectations Radar',
      badge: es ? 'Beat / Miss' : 'Beat / Miss Engine',
      title: t.hubCard6Title,
      desc: t.hubCard6Desc,
      cta: es ? 'Ver Consenso' : 'Launch Radar'
    },
    {
      id: 'central-banks',
      tag: es ? 'Política Monetaria' : 'Monetary Policy',
      badge: 'G10 Central Banks',
      title: t.hubCard5Title,
      desc: t.hubCard5Desc,
      cta: es ? 'Abrir Terminal' : 'Open Terminal'
    },
    {
      id: 'weekly-scheme',
      tag: es ? 'Hoja de Ruta' : 'Weekly Roadmap',
      badge: es ? 'Auto Lunes–Viernes' : 'Auto Mon–Fri',
      title: es ? 'Esquema Semanal de Eventos Clave' : 'Weekly Key-Events Scheme',
      desc: es
        ? 'Genera automáticamente un mapa de Lunes a Viernes con los catalizadores Tier-1 más importantes a partir de tu Filtro de Calendario.'
        : 'Automatically builds a clean Monday–Friday roadmap of the week’s highest-impact catalysts directly from your Calendar Filter data.',
      cta: es ? 'Ver Esquema' : 'Open Scheme'
    },
    {
      id: 'intermarket',
      tag: es ? 'Bonos & Riesgo' : 'Yields & Risk',
      badge: 'FRED Live',
      title: es ? 'Panel Intermercado y Rendimientos' : 'Intermarket & Bond Yields',
      desc: es
        ? 'Rendimientos US 2Y/10Y, curva 2s10s, VIX en vivo, petróleo WTI e índice amplio USD con veredicto automático de régimen Risk-On/Off.'
        : 'Live US 2Y & 10Y Treasury yields, 2s10s curve spread, VIX fear gauge, WTI oil, and Broad USD index with automated risk regime verdict.',
      cta: es ? 'Abrir Intermercado' : 'View Yields'
    },
    {
      id: 'journal',
      tag: es ? 'Ejecución & Fondeo' : 'Prop Rotation',
      badge: es ? '4 Cuentas · Sync' : '4 Accounts · Sync',
      title: es ? 'Diario de Trading y Rotación' : 'Trade Journal & Rotation',
      desc: es
        ? 'Registro sincronizado en la nube con rotación cíclica de 4 cuentas (Paso 1 2% / Paso 2 0.5–1% A+) y métricas de expectativa.'
        : 'Cloud-synced execution ledger with cyclical 4-account rotation (Step 1 2% / Funded 0.5–1% A+), weekend guardrails, and R-multiple stats.',
      cta: es ? 'Abrir Diario' : 'Open Journal'
    }
  ];
}

interface ToolGridProps {
  language: Language;
  onOpen: (tab: ToolSubTab) => void;
}

export function ToolGrid({ language, onOpen }: ToolGridProps) {
  const tools = getToolCatalog(language);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {tools.map((tool) => {
        const cardClasses =
          'group macro-card p-6 flex flex-col justify-between text-left cursor-pointer h-full min-h-[240px]';

        const cardContent = (
          <>
            <div>
              {/* Card Header: Tag & Badge */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)] truncate">
                  {tool.tag}
                </span>
                {tool.badge && (
                  <span className="chip text-[10px] font-mono shrink-0">
                    {tool.badge}
                  </span>
                )}
              </div>

              {/* Title & Description */}
              <h3 className="font-sans font-semibold text-base text-[var(--ink)] group-hover:text-[#3B82F6] transition-colors tracking-tight leading-snug">
                {tool.title}
              </h3>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-muted)] font-normal">
                {tool.desc}
              </p>
            </div>

            {/* Bottom Action Footer */}
            <div className="mt-6 pt-4 border-t border-[var(--line)] flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6] group-hover:underline">
                {tool.cta}
              </span>
              <span className="text-[#3B82F6] transition-transform group-hover:translate-x-0.5">
                {tool.external ? (
                  <ArrowUpRight size={14} />
                ) : (
                  <ArrowRight size={14} />
                )}
              </span>
            </div>
          </>
        );

        return tool.external ? (
          <a
            key={tool.id}
            href={CENTRAL_BANK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cardClasses}
          >
            {cardContent}
          </a>
        ) : (
          <button
            key={tool.id}
            onClick={() => onOpen(tool.id)}
            className={cardClasses}
          >
            {cardContent}
          </button>
        );
      })}
    </div>
  );
}
