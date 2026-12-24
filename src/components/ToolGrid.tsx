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
      tag: es ? 'Calendario & Riesgo' : 'Calendar & Event Risk',
      badge: es ? 'Principal' : 'Core Tool',
      title: t.hubCard1Title,
      desc: t.hubCard1Desc,
      cta: es ? 'Abrir Calendario' : 'Open Calendar'
    },
    {
      id: 'weekly-scheme',
      tag: es ? 'Plan Semanal' : 'Weekly Plan',
      badge: es ? 'Lunes–Viernes' : 'Mon–Fri',
      title: es ? 'Esquema Semanal de Eventos Clave' : 'Weekly Key-Events Scheme',
      desc: es
        ? 'Arma automáticamente tu mapa de Lunes a Viernes con los eventos Tier-1 más importantes desde tu Filtro de Calendario.'
        : 'Builds a clean Monday–Friday list of the week’s key Tier-1 events straight from your Calendar Filter.',
      cta: es ? 'Ver Esquema' : 'Open Scheme'
    },
    {
      id: 'currency-strength',
      tag: es ? 'Valoración Fundamental' : 'Valuation Index',
      badge: es ? '28 Cruces G10' : '28 Cross Pairs',
      title: t.hubCard2Title,
      desc: t.hubCard2Desc,
      cta: es ? 'Ver Fuerza' : 'View Valuation'
    },
    {
      id: 'consensus',
      tag: es ? 'Noticias L.E. · CME' : 'L.E. News Trading',
      badge: 'CME · L.E.',
      title: es ? 'Planificador de Noticias L.E.' : 'L.E. News Trading Planner',
      desc: es
        ? 'Carga tu JSON de CME (Límites de Expectación), calcula rupturas extremas en vivo y selecciona los mejores pares contraparte.'
        : 'Upload your CME consensus JSON (Límites de Expectación), calculate live extreme breaks, and pick the best counterparty pairs.',
      cta: es ? 'Abrir Planificador L.E.' : 'Open L.E. Planner'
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
      id: 'intermarket',
      tag: es ? 'Bonos & Riesgo' : 'Yields & Risk',
      badge: 'FRED Live',
      title: es ? 'Panel Intermercado y Rendimientos' : 'Intermarket & Bond Yields',
      desc: es
        ? 'Bonos US 2Y/10Y, curva 2s10s, VIX en vivo, petróleo WTI e índice USD con lectura rápida de Risk-On/Off.'
        : 'Live US 2Y & 10Y Treasury yields, 2s10s spread, VIX, WTI oil, and Broad USD index with a quick Risk-On/Off read.',
      cta: es ? 'Abrir Intermercado' : 'View Yields'
    },
    {
      id: 'pair-checklist',
      tag: es ? 'Escáner de Contexto' : 'Context Screener',
      badge: es ? '28 Pares · 5 Pilares' : '28 Pairs · 5 Pillars',
      title: es ? 'Checklist y Escáner de Pares' : 'Pair Checklist & Screener',
      desc: es
        ? 'Filtra y ordena los 28 pares G8 por tasas, valoración, riesgo intermercado y sentimiento retail (SSI) hasta encontrar un contexto A+ o Estándar.'
        : 'Filter and rank all 28 G8 pairs by interest rates, valuation, intermarket risk, and retail sentiment (SSI) in order until you find an A+ or Standard setup.',
      cta: es ? 'Abrir Checklist' : 'Open Checklist'
    },
    {
      id: 'quant-desk',
      tag: es ? 'Mesa Cuantitativa' : 'Sentiment Definer',
      badge: es ? '5 Pilares' : '5-Pillar Model',
      title: es ? 'Definidor de Sentimiento de Divisas' : 'Currency Sentiment Definer',
      desc: es
        ? 'Checklist de cinco pilares: noticias Tier-1, posicionamiento minorista (SSI), valoración macro, apetito por riesgo y bancos centrales.'
        : '5-pillar checklist covering Tier-1 news, retail positioning (SSI), macro scores, risk mood, and central banks.',
      cta: es ? 'Abrir Quant Desk' : 'Open Quant Desk'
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
