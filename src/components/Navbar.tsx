import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, SlidersHorizontal } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { NavTab, ThemeMode } from '../types/eval';
import { BrandSeal } from './ModelIcon';

interface NavbarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onOpenMethodology?: () => void;
  theme: ThemeMode;
  onThemeChange: (next: ThemeMode) => void;
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string }[] = [
  { id: 'clinical', label: '临床总榜', shortLabel: '临床总榜' },
  { id: 'ocr', label: '古籍与处方 OCR', shortLabel: '古籍 OCR' },
  { id: 'benchmarks', label: '基准目录', shortLabel: '基准目录' },
  { id: 'cases', label: '典型错例', shortLabel: '典型错例' },
];

export function Navbar({
  activeTab,
  onTabChange,
  onOpenMethodology,
  theme,
  onThemeChange,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen]);

  return (
    <header
      className="w-full border-b"
      style={{
        borderTop: '3px solid var(--f-deep)',
        borderBottomColor: 'var(--f-border)',
        backgroundColor: 'var(--f-surface)',
      }}
    >
      <div className="f-wrap flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-1.5 md:min-h-[75px] md:gap-x-6 md:py-0">
        {/* Left Brand Seal + Selectable Title */}
        <a
          href="#clinical"
          onClick={(e) => {
            e.preventDefault();
            onTabChange('clinical');
          }}
          className="flex items-center gap-2.5 no-underline transition-opacity hover:opacity-90 sm:gap-3"
        >
          <BrandSeal size={36} />
          <div className="flex items-center">
            <span
              className="font-display text-[21px] font-bold tracking-[0.04em] sm:text-[25px]"
              style={{ color: 'var(--f-deep)', lineHeight: 1.15 }}
            >
              {SITE_CONFIG.brandZh}
            </span>
            <span
              aria-hidden="true"
              className="mx-2.5 inline-block h-[17px] w-px sm:mx-3 sm:h-[19px]"
              style={{ backgroundColor: 'var(--f-border)' }}
            />
            <span
              className="text-[16px] font-normal sm:text-[19px]"
              style={{
                fontFamily: 'var(--f-num-serif)',
                color: 'var(--f-ink)',
                letterSpacing: '0.01em',
              }}
            >
              {SITE_CONFIG.brandEn}
            </span>
          </div>
        </a>

        {/* Center Four Primary Channels */}
        <nav
          aria-label="主频道导航"
          className="order-3 flex w-full items-center justify-between gap-2 border-t pt-1.5 md:order-2 md:h-[75px] md:w-auto md:justify-center md:gap-9 md:border-t-0 md:pt-0 lg:gap-11"
          style={{ borderColor: 'var(--f-rule)' }}
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  onTabChange(item.id);
                }}
                className="relative flex min-h-[44px] items-center justify-center px-1 text-[14px] no-underline transition-colors md:h-[75px] md:min-h-0 md:text-[16px]"
                style={{
                  color: active ? 'var(--f-deep)' : 'var(--f-ink)',
                  fontWeight: active ? 700 : 500,
                }}
              >
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 left-0 h-[2.5px]"
                    style={{ backgroundColor: 'var(--f-green)' }}
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Right Methodology + Model Submission (desktop) + Compact Theme/Links Menu */}
        <div className="order-2 flex items-center gap-3.5 text-[14px] md:order-3">
          <button
            type="button"
            onClick={() => {
              if (onOpenMethodology) {
                onOpenMethodology();
              } else {
                onTabChange('benchmarks');
              }
            }}
            className="hidden min-h-[36px] items-center border-0 bg-transparent px-1 font-medium transition-colors hover:opacity-80 md:inline-flex cursor-pointer"
            style={{ color: 'var(--f-secondary)' }}
          >
            评测方法
          </button>

          <span
            aria-hidden="true"
            className="hidden h-3.5 w-px md:inline-block"
            style={{ backgroundColor: 'var(--f-border)' }}
          />

          <a
            href={SITE_CONFIG.submitIssueUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden min-h-[36px] items-center gap-1 font-medium no-underline transition-opacity hover:opacity-80 md:inline-flex"
            style={{ color: 'var(--f-ink)' }}
          >
            <span>模型提测</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--f-secondary)' }} />
          </a>

          {/* Compact Appearance & Links Menu */}
          <div ref={menuWrapRef} className="relative">
            <button
              ref={menuBtnRef}
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="切换外观主题与快捷链接"
              title="外观主题切换（素白本草 / 现代极客）"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[3px] border border-transparent bg-transparent transition-colors hover:bg-[var(--f-subtle-bg)] md:h-8 md:w-8 cursor-pointer"
              style={{ color: 'var(--f-secondary)' }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="外观主题与仓库入口"
                className="absolute right-0 z-50 mt-1.5 w-48 rounded-[3px] border p-1.5 text-[13px] shadow-sm"
                style={{
                  backgroundColor: 'var(--f-surface)',
                  borderColor: 'var(--f-border)',
                  color: 'var(--f-ink)',
                }}
              >
                <div
                  className="px-2.5 py-1 text-[11.5px] font-semibold"
                  style={{ color: 'var(--f-secondary)' }}
                >
                  界面主题风格
                </div>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === 'xuan'}
                  onClick={() => {
                    onThemeChange('xuan');
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-[2px] px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--f-subtle-bg)] cursor-pointer"
                >
                  <span>素白本草（默认）</span>
                  {theme === 'xuan' && <Check className="h-3.5 w-3.5" style={{ color: 'var(--f-green)' }} />}
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === 'modern'}
                  onClick={() => {
                    onThemeChange('modern');
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-[2px] px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--f-subtle-bg)] cursor-pointer"
                >
                  <span>现代极客</span>
                  {theme === 'modern' && <Check className="h-3.5 w-3.5" style={{ color: 'var(--f-green)' }} />}
                </button>

                <div
                  className="my-1 border-t"
                  style={{ borderColor: 'var(--f-rule)' }}
                />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    if (onOpenMethodology) {
                      onOpenMethodology();
                    } else {
                      onTabChange('benchmarks');
                    }
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between rounded-[2px] border-0 bg-transparent px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--f-subtle-bg)] md:hidden cursor-pointer"
                  style={{ color: 'var(--f-ink)' }}
                >
                  <span>评测方法与细则</span>
                </button>
                <a
                  href={SITE_CONFIG.submitIssueUrl}
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[40px] items-center justify-between rounded-[2px] px-2.5 py-1.5 font-medium no-underline transition-colors hover:bg-[var(--f-subtle-bg)] md:hidden"
                  style={{ color: 'var(--f-ink)' }}
                >
                  <span>模型提测</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
                <a
                  href={SITE_CONFIG.repoUrl}
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-[2px] px-2.5 py-1.5 no-underline transition-colors hover:bg-[var(--f-subtle-bg)]"
                  style={{ color: 'var(--f-secondary)' }}
                >
                  <span>开源代码仓库</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
                <a
                  href={SITE_CONFIG.datasetRepoUrl}
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-[2px] px-2.5 py-1.5 no-underline transition-colors hover:bg-[var(--f-subtle-bg)]"
                  style={{ color: 'var(--f-secondary)' }}
                >
                  <span>Schema 与公开样题</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
