import { useCallback, useEffect, useState } from 'react';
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

export interface RouteState {
  tab: NavTab;
  casesGroup?: 'clinical' | 'ocr';
  caseId?: string;
}

function parseHashRoute(): RouteState {
  const rawHash = window.location.hash.replace(/^#/, '');
  if (!rawHash) return { tab: 'clinical' };

  const [tabPart, queryPart] = rawHash.split('?');
  const cleanTab = tabPart.split('/')[0] as NavTab;
  const tab: NavTab = VALID_TABS.includes(cleanTab) ? cleanTab : 'clinical';

  if (tab === 'cases' && queryPart) {
    const params = new URLSearchParams(queryPart);
    const g = params.get('group');
    const c = params.get('case') ?? undefined;
    const casesGroup = g === 'ocr' || g === 'clinical' ? g : undefined;
    return { tab, casesGroup, caseId: c };
  }

  return { tab };
}

export function App() {
  const { data, loading, error } = useEvalData();
  const [route, setRoute] = useState<RouteState>(() => parseHashRoute());
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('tcm-eval-theme');
    return saved === 'modern' ? 'modern' : 'xuan';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tcm-eval-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleTabChange = useCallback((tab: NavTab) => {
    setRoute({ tab });
    window.history.replaceState(null, '', `#${tab}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavigateCases = useCallback((group: 'clinical' | 'ocr', caseId?: string) => {
    const params = new URLSearchParams();
    params.set('group', group);
    if (caseId) params.set('case', caseId);
    const nextHash = `#cases?${params.toString()}`;
    setRoute({ tab: 'cases', casesGroup: group, caseId });
    window.history.replaceState(null, '', nextHash);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenMethodology = useCallback(() => {
    const el = document.getElementById('page-methodology');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    handleTabChange('benchmarks');
  }, [handleTabChange]);

  return (
    <div className="tcm-f flex min-h-screen flex-col">
      <Navbar
        activeTab={route.tab}
        onTabChange={handleTabChange}
        onOpenMethodology={handleOpenMethodology}
        theme={theme}
        onThemeChange={setTheme}
      />

      {loading && (
        <main className="f-wrap flex-1 py-12">
          <div
            className="flex h-64 items-center justify-center rounded-[3px] border text-sm"
            style={{
              borderColor: 'var(--f-border)',
              backgroundColor: 'var(--f-surface)',
              color: 'var(--f-secondary)',
            }}
          >
            正在加载评测数据与协议配置...
          </div>
        </main>
      )}

      {error && (
        <main className="f-wrap flex-1 py-12">
          <div
            role="alert"
            className="rounded-[3px] border p-6 text-sm"
            style={{
              backgroundColor: 'var(--accent-seal-soft)',
              borderColor: 'var(--f-red)',
              color: 'var(--f-ink)',
            }}
          >
            <strong>数据加载异常：</strong>
            {error}
          </div>
        </main>
      )}

      {data && (
        <>
          <HeroMetrics data={data} activeTab={route.tab} />

          <main className="f-wrap flex-1 pb-10">
            {route.tab === 'clinical' && <ClinicalLeaderboard data={data.clinical} theme={theme} />}
            {route.tab === 'ocr' && (
              <OcrHeatmapView
                data={data.ocr}
                theme={theme}
                onOpenOcrCases={() => handleNavigateCases('ocr')}
              />
            )}
            {route.tab === 'benchmarks' && <BenchmarkDirectory data={data.benchmarks} />}
            {route.tab === 'cases' && (
              <BadCaseCompare
                data={data.badCases}
                initialSection={route.casesGroup}
                initialCaseId={route.caseId}
                onRouteSync={(group, caseId) => {
                  const params = new URLSearchParams();
                  params.set('group', group);
                  if (caseId) params.set('case', caseId);
                  window.history.replaceState(null, '', `#cases?${params.toString()}`);
                }}
                onBackToTrack={(track) => handleTabChange(track)}
              />
            )}
          </main>
        </>
      )}

      <footer
        className="mt-auto border-t py-6 text-xs"
        style={{
          borderColor: 'var(--f-border)',
          backgroundColor: 'var(--f-subtle-bg)',
          color: 'var(--f-secondary)',
        }}
      >
        <div className="f-wrap flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="max-w-3xl space-y-1">
            <div className="font-display text-[13px] font-bold" style={{ color: 'var(--f-deep)' }}>
              {SITE_CONFIG.brandZh} · {SITE_CONFIG.brandEn} ({SITE_CONFIG.version}) — {SITE_CONFIG.subTagline}
            </div>
            <p className="leading-relaxed">{SITE_CONFIG.disclaimer}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-5 text-[12.5px]">
            <a
              href={SITE_CONFIG.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="no-underline hover:underline"
              style={{ color: 'var(--f-ink)' }}
            >
              GitHub 仓库
            </a>
            <a
              href={SITE_CONFIG.datasetRepoUrl}
              target="_blank"
              rel="noreferrer"
              className="no-underline hover:underline"
              style={{ color: 'var(--f-ink)' }}
            >
              Schema 与公开样题
            </a>
            <a
              href={SITE_CONFIG.submitIssueUrl}
              target="_blank"
              rel="noreferrer"
              className="no-underline hover:underline"
              style={{ color: 'var(--f-ink)' }}
            >
              提交模型评测
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
