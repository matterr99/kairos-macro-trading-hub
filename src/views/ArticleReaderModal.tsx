import { useEffect } from 'react';
import { X } from 'lucide-react';
import { ResearchArticle, Language } from '../types';

interface ArticleReaderModalProps {
  article: ResearchArticle | null;
  onClose: () => void;
  language?: Language;
}

export function ArticleReaderModal({ article, onClose, language = 'en' }: ArticleReaderModalProps) {
  useEffect(() => {
    if (!article) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [article, onClose]);

  if (!article) return null;

  const isEs = language === 'es';

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="article-modal-title"
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 sm:p-6 overflow-y-auto overscroll-contain"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="macro-panel max-w-4xl w-full my-auto overflow-hidden flex flex-col max-h-[90vh] rounded-[2px] shadow-2xl border border-[var(--line)] [contain:layout_style_paint]"
      >
        
        {/* Top bar */}
        <div className="px-6 py-4 border-b border-[var(--line)] bg-[var(--surface-solid)] flex items-center justify-between font-mono">
          <div className="flex items-center gap-3">
            <span className="text-cyan-500 font-bold text-[10px] tracking-widest uppercase">
              {isEs ? '// ARTÍCULO DE ANÁLISIS' : '// RESEARCH NOTE'}
            </span>
            <span className="text-[var(--line-strong)]">|</span>
            <span className="text-[var(--ink-muted)] text-[10px] uppercase font-semibold">
              {article.category}
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)] p-1.5 rounded-[2px] hover:bg-[var(--surface-2)] transition cursor-pointer flex items-center gap-1 text-xs font-mono"
            aria-label="Close article"
          >
            <span>{isEs ? 'CERRAR' : 'CLOSE'}</span>
            <X size={15} />
          </button>
        </div>

        {/* Article scrollable container */}
        <div className="p-6 sm:p-10 overflow-y-auto overscroll-contain space-y-8 font-sans">
          
          <header className="space-y-4 border-b border-[var(--line)] pb-8">
            <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--ink-muted)]">
              <span className="bg-cyan-500/10 text-cyan-500 px-2.5 py-0.5 rounded-[2px] font-bold uppercase text-[9px] border border-cyan-500/20">
                {isEs ? 'Nota Macro' : 'Macro Note'}
              </span>
              <span>•</span>
              <span>{article.readTime}</span>
              <span>•</span>
              <span>{isEs ? 'PUBLICADO' : 'PUBLISHED'}</span>
            </div>

            <h1 id="article-modal-title" className="text-2xl sm:text-4xl font-black uppercase tracking-tight leading-tight">
              {article.title}
            </h1>

            <p className="text-base text-zinc-400 font-normal leading-relaxed">
              {article.summary}
            </p>
          </header>

          {/* Body Sections */}
          {article.contentSections ? (
            <div className="space-y-8 text-zinc-300 leading-relaxed text-sm sm:text-base font-normal">
              {article.contentSections.map((sec, idx) => (
                <section key={idx} className="space-y-4">
                  <h2 className="text-lg sm:text-xl font-bold font-mono tracking-tight uppercase border-l-2 border-cyan-500 pl-3">
                    {sec.heading}
                  </h2>
                  
                  {sec.subheading && (
                    <h3 className="text-sm font-mono text-cyan-500 font-semibold uppercase">
                      {sec.subheading}
                    </h3>
                  )}

                  {sec.paragraphs.map((p, pIdx) => (
                    <p key={pIdx} className="leading-relaxed text-zinc-400">
                      {p}
                    </p>
                  ))}

                  {sec.callout && (
                    <div className="p-4 bg-cyan-500/10 border-l-2 border-cyan-500 text-zinc-300 font-mono text-xs sm:text-sm my-4 rounded-r-xl">
                      {sec.callout}
                    </div>
                  )}

                  {sec.gridItems && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs pt-3">
                      {sec.gridItems.map((g, gIdx) => (
                        <div key={gIdx} className="bg-[var(--surface-solid)] border border-[var(--line)] p-5 space-y-2 rounded-2xl shadow-sm">
                          <div className="text-cyan-500 font-bold uppercase tracking-wider">
                            // {g.title}
                          </div>
                          <p className="font-sans text-zinc-400 leading-relaxed text-xs">
                            {g.desc}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className="space-y-6 text-zinc-400 font-normal text-sm sm:text-base">
              <p>
                {isEs
                  ? 'En esta nota analizamos cómo los cambios en los balances de los bancos centrales y los spreads de tasas se reflejan en los pares del G10.'
                  : 'In this note, we look at how central bank balance sheet shifts and swap spreads feed into G10 currency pairs.'}
              </p>
              <div className="p-4 bg-[var(--surface-solid)] border border-[var(--line)] font-mono text-xs text-zinc-400 rounded-xl">
                {isEs
                  ? '// NOTA COMPLETA EN PREPARACIÓN.'
                  : '// FULL WRITE-UP COMING SOON.'}
                <br />
                {isEs
                  ? 'Pronto publicaremos el desglose completo con tablas y ejemplos históricos.'
                  : 'The full breakdown with charts and historical examples will be posted here soon.'}
              </div>
            </div>
          )}

          {/* Footer of modal */}
          <div className="pt-6 border-t border-[var(--line)] flex flex-col sm:flex-row justify-between items-center gap-4 font-mono text-xs">
            <span className="text-zinc-500 uppercase text-[10px]">
              // KAIROS GLOBAL RESEARCH
            </span>
            <button
              onClick={onClose}
              className="ui-button btn-arrow shadow-sm cursor-pointer"
            >
              <span>{isEs ? 'Cerrar Artículo' : 'Close Article'}</span>
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
