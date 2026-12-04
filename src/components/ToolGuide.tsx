import { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { Language } from '../types';

export interface ToolGuideProps {
  title: string;
  whatItDoes: string;
  steps: string[];
  keyRule: string;
  language?: Language;
  defaultOpen?: boolean;
}

export function ToolGuide({
  title,
  whatItDoes,
  steps,
  keyRule,
  language = 'en',
  defaultOpen = false,
}: ToolGuideProps) {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const isEs = language === 'es';

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 print:hidden">
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[2px] overflow-hidden transition-colors">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          aria-expanded={isOpen}
        >
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink)]">
              {isEs ? 'Cómo funciona esta herramienta' : 'How this tool works'}
            </span>
            <span className="text-[var(--line-strong)] hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="text-xs text-[var(--ink-muted)] truncate hidden sm:inline font-sans">
              {title}
            </span>
          </div>
          <span className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] shrink-0">
            <span>{isOpen ? (isEs ? 'Ocultar' : 'Hide') : isEs ? 'Guía Rápida' : 'Quick Guide'}</span>
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
        </button>

        {isOpen && (
          <div className="border-t border-[var(--line)] bg-[var(--bg-subtle)] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                {isEs ? '1. Para qué sirve' : '1. Purpose'}
              </div>
              <p className="text-[var(--ink-secondary)] leading-relaxed font-sans">{whatItDoes}</p>
            </div>

            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                {isEs ? '2. Pasos rápidos' : '2. Quick Steps'}
              </div>
              <ol className="space-y-1 text-[var(--ink-secondary)] font-sans list-decimal list-inside leading-relaxed">
                {steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>

            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#10B981]">
                {isEs ? '3. Regla clave' : '3. Core Rule'}
              </div>
              <p className="text-[var(--ink-secondary)] leading-relaxed font-sans bg-[var(--surface)] border border-[var(--line)] p-2.5 rounded-[2px]">
                {keyRule}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
