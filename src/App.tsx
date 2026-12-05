/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { NavigationTab, ToolSubTab, ResearchArticle, Language, Theme } from './types';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { TickerTape } from './components/TickerTape';
import { ConsoleView } from './views/ConsoleView';
import { ResearchView } from './views/ResearchView';
import { AcademyView } from './views/AcademyView';
import { ArticleReaderModal } from './views/ArticleReaderModal';
import { CloudSyncModal } from './components/CloudSyncModal';
import { useCloudSync } from './hooks/useCloudSync';
import { RESEARCH_ARTICLES } from './data/macroData';
import { RESEARCH_ARTICLES_ES } from './locales/translations';

const ToolsView = lazy(() =>
  import('./views/ToolsView').then((m) => ({ default: m.ToolsView }))
);

export default function App() {
  const [currentTab, setCurrentTab] = useState<NavigationTab>('console');
  const [toolsSubTab, setToolsSubTab] = useState<ToolSubTab>('all');
  const [selectedArticle, setSelectedArticle] = useState<ResearchArticle | null>(null);
  const [syncRevision, setSyncRevision] = useState<number>(0);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState<boolean>(false);

  const cloudSync = useCloudSync({
    onRemoteApplied: () => setSyncRevision((r) => r + 1),
  });
  
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('kairos_language');
      if (saved === 'es' || saved === 'en') return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const savedTheme = localStorage.getItem('kairos_theme');
      if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
    } catch {
      // ignore
    }
    return 'dark';
  });

  useEffect(() => {
    try {
      localStorage.setItem('kairos_language', language);
    } catch {
      // ignore
    }
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem('kairos_theme', theme);
      if (theme === 'light') {
        document.documentElement.classList.add('light-theme');
        document.documentElement.classList.remove('dark');
      } else {
        document.documentElement.classList.remove('light-theme');
        document.documentElement.classList.add('dark');
      }
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleLanguage = () => {
    setLanguage((prev) => (prev === 'en' ? 'es' : 'en'));
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleTabChange = (tab: NavigationTab, subTab?: ToolSubTab) => {
    setCurrentTab(tab);
    if (subTab) {
      setToolsSubTab(subTab);
    } else if (tab === 'tools') {
      setToolsSubTab('all');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCloseArticle = useCallback(() => {
    setSelectedArticle(null);
  }, []);

  const handleCloseSyncModal = useCallback(() => {
    setIsSyncModalOpen(false);
  }, []);

  const activeArticle = useMemo(() => {
    if (!selectedArticle) return null;
    const pool = language === 'es' ? RESEARCH_ARTICLES_ES : RESEARCH_ARTICLES;
    return pool.find((a) => a.id === selectedArticle.id) || selectedArticle;
  }, [selectedArticle, language]);

  const isOverlayModalOpen = Boolean(activeArticle || isSyncModalOpen);

  return (
    <div className={`${theme === 'light' ? 'light-theme bg-[#ECEFF4] text-[#0B0E11]' : 'dark bg-[#0B0E11] text-[#F0F3F6]'} min-h-screen flex flex-col font-sans transition-colors duration-150`}>
      {/* 1. TOP HEADER WITH WORLD CLOCKS & NAVIGATION */}
      <Header
        currentTab={currentTab}
        onSelectTab={handleTabChange}
        language={language}
        onToggleLanguage={toggleLanguage}
        theme={theme}
        onToggleTheme={toggleTheme}
        cloudSyncStatus={cloudSync.status}
        onOpenCloudSync={() => setIsSyncModalOpen(true)}
      />
      {/* 2. CURRENCIES VALUATION TICKER TAPE BAR */}
      <div className="print:hidden">
        <TickerTape language={language} theme={theme} paused={isOverlayModalOpen} />
      </div>

      {/* 3. ACTIVE VIEW */}
      <main className="flex-grow w-full">
        {currentTab === 'console' && (
          <ConsoleView
            onSelectTab={handleTabChange}
            onOpenArticle={setSelectedArticle}
            language={language}
            theme={theme}
          />
        )}

        {currentTab === 'research' && (
          <ResearchView
            onOpenArticle={setSelectedArticle}
            language={language}
          />
        )}

        {currentTab === 'academy' && <AcademyView language={language} onSelectTab={handleTabChange} />}

        {currentTab === 'tools' && (
          <Suspense
            fallback={
              <div className="w-full min-h-[60vh] flex items-center justify-center font-mono text-xs uppercase tracking-widest text-[var(--ink-muted)]">
                {language === 'es' ? '// Cargando Herramientas...' : '// Loading Tools...'}
              </div>
            }
          >
            <ToolsView
              key={syncRevision}
              initialSubTab={toolsSubTab}
              onSubTabChange={(sub) => setToolsSubTab(sub)}
              language={language}
            />
          </Suspense>
        )}
      </main>

      {/* 4. FOOTER */}
      <div className="print:hidden">
        <Footer onSelectTab={handleTabChange} language={language} theme={theme} />
      </div>

      {/* 5. ARTICLE READER MODAL */}
      {activeArticle && (
        <ArticleReaderModal
          article={activeArticle}
          onClose={handleCloseArticle}
          language={language}
        />
      )}

      {/* 6. CLOUD SYNC MODAL */}
      <CloudSyncModal
        isOpen={isSyncModalOpen}
        onClose={handleCloseSyncModal}
        language={language}
        cloudSync={cloudSync}
      />
    </div>
  );
}
