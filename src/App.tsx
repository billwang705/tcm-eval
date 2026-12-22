import { useEffect, useState } from 'react';
import { BadCaseCompare } from './components/BadCaseCompare';
import { BenchmarkDirectory } from './components/BenchmarkDirectory';
import { ClinicalLeaderboard } from './components/ClinicalLeaderboard';
import { HeroMetrics } from './components/HeroMetrics';
import { Navbar } from './components/Navbar';
import { OcrHeatmapView } from './components/OcrHeatmapView';
import { SITE_CONFIG } from './config/site';
import { useEvalData } from './hooks/useEvalData';
import type { NavTab, ThemeMode } from './types/eval';

const VALID_TABS: NavTab[] = ['clinical', 'ocr', 'benchmarks', 'cases'];

function parseHashTab(): NavTab {
  const hash = window.location.hash.replace('#', '') as NavTab;
  return VALID_TABS.includes(hash) ? hash : 'clinical';
}

export function App() {
  const { data, loading, error } = useEvalData();
  const [activeTab, setActiveTab] = useState<NavTab>(() => parseHashTab());
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('tcm-eval-theme');
    return saved === 'modern' ? 'modern' : 'xuan';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tcm-eval-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => setActiveTab(parseHashTab());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleTabChange = (tab: NavTab) => {
    setActiveTab(tab);
    window.history.replaceState(null, '', `#${tab}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        theme={theme}
        onThemeToggle={() => setTheme((prev) => (prev === 'xuan' ? 'modern' : 'xuan'))}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        {loading && (
          <div className="surface-card flex h-64 items-center justify-center rounded-2xl text-sm" style={{ color: 'var(--text-muted)' }}>
            正在加载评测数据与协议配置...
          </div>
        )}

        {error && (
          <div
            className="rounded-2xl border p-6 text-sm"
            style={{
              backgroundColor: 'var(--accent-seal-soft)',
              borderColor: 'var(--accent-seal)',
              color: 'var(--text-primary)',
            }}
          >
            <strong>数据加载异常：</strong>
            {error}
          </div>
        )}

        {data && (
          <>
            <HeroMetrics data={data} />

            {activeTab === 'clinical' && <ClinicalLeaderboard data={data.clinical} theme={theme} />}
            {activeTab === 'ocr' && <OcrHeatmapView data={data.ocr} theme={theme} />}
            {activeTab === 'benchmarks' && <BenchmarkDirectory data={data.benchmarks} />}
            {activeTab === 'cases' && <BadCaseCompare data={data.badCases} />}
          </>
        )}
      </main>

      <footer
        className="mt-10 border-t py-6 text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-3xl space-y-1">
            <div className="font-display font-semibold" style={{ color: 'var(--text-primary)' }}>
              {SITE_CONFIG.brandZh} · {SITE_CONFIG.brandEn} — {SITE_CONFIG.subTagline}
            </div>
            <p className="leading-relaxed">{SITE_CONFIG.disclaimer}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-4">
            <a href={SITE_CONFIG.repoUrl} target="_blank" rel="noreferrer" className="hover:underline">
              GitHub 仓库
            </a>
            <a href={SITE_CONFIG.datasetRepoUrl} target="_blank" rel="noreferrer" className="hover:underline">
              Schema 与公开样题
            </a>
            <a href={SITE_CONFIG.submitIssueUrl} target="_blank" rel="noreferrer" className="hover:underline">
              提交模型评测
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
