import { BookOpen, FileWarning, GitPullRequest, Grid3X3, Palette, SlidersHorizontal, Trophy } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { NavTab, ThemeMode } from '../types/eval';

interface NavbarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  theme: ThemeMode;
  onThemeToggle: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof Trophy }[] = [
  { id: 'clinical', label: '临床总榜', shortLabel: '临床总榜', icon: Trophy },
  { id: 'ocr', label: '古籍与处方 OCR', shortLabel: 'OCR 专项', icon: Grid3X3 },
  { id: 'benchmarks', label: '基准目录', shortLabel: '基准目录', icon: BookOpen },
  { id: 'cases', label: 'Bad Case 对照', shortLabel: 'Bad Case', icon: FileWarning },
];

export function Navbar({ activeTab, onTabChange, theme, onThemeToggle }: NavbarProps) {
  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: theme === 'xuan' ? 'rgba(253, 250, 243, 0.92)' : 'rgba(255, 255, 255, 0.92)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Brand mark */}
        <button
          type="button"
          onClick={() => onTabChange('clinical')}
          className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-85 cursor-pointer"
        >
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-display text-xs font-bold tracking-widest text-white"
            style={{
              backgroundColor: theme === 'xuan' ? 'var(--accent-seal)' : 'var(--accent-primary)',
            }}
          >
            岐黄
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {SITE_CONFIG.brandZh}
              </span>
              <span className="font-mono text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                {SITE_CONFIG.brandEn} {SITE_CONFIG.version}
              </span>
            </div>
            <p className="hidden text-[11px] sm:block" style={{ color: 'var(--text-muted)' }}>
              {SITE_CONFIG.tagline}
            </p>
          </div>
        </button>

        {/* Primary nav */}
        <nav
          className="order-3 flex w-full items-center gap-1 overflow-x-auto rounded-xl p-1 lg:order-2 lg:w-auto"
          style={{ backgroundColor: 'var(--bg-surface-alt)' }}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className="flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/35"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                <Icon
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                  style={{ color: active ? 'var(--accent-primary)' : 'var(--text-muted)' }}
                />
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Right utilities */}
        <div className="order-2 flex items-center gap-2 lg:order-3">
          <button
            type="button"
            onClick={onThemeToggle}
            title="切换视觉风格（宣纸典雅 / 现代极客）"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-85 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt)',
              color: 'var(--text-secondary)',
            }}
          >
            {theme === 'xuan' ? (
              <>
                <Palette className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: 'var(--accent-seal)' }} />
                <span>宣纸典雅</span>
              </>
            ) : (
              <>
                <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: 'var(--accent-primary)' }} />
                <span>现代极客</span>
              </>
            )}
          </button>

          <a
            href={SITE_CONFIG.submitIssueUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 sm:flex"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <GitPullRequest className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>模型提测</span>
          </a>
        </div>
      </div>
    </header>
  );
}
