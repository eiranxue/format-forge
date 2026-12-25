import {
  ShieldCheck,
  Zap,
  WifiOff,
  Download,
  Sun,
  Moon,
  Github,
  Layers,
  Code2,
  Languages,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import type { RuntimeCapabilities } from '@/lib/swRegister';
import type { Theme } from '@/hooks/useTheme';

export type ActiveTab = 'workbench' | 'scratchpad';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  capabilities: RuntimeCapabilities;
  theme: Theme;
  onToggleTheme: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  queueCount: number;
}

function BrandLogo() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ff-header-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366f1" />
          <stop offset="0.55" stopColor="#7c3aed" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id="ff-header-prism" x1="9" y1="7" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#c7d2fe" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8.5" fill="url(#ff-header-bg)" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8" stroke="white" strokeOpacity="0.18" />
      <path
        d="M8.5 11.25C8.5 10.2835 9.2835 9.5 10.25 9.5H21.75C22.7165 9.5 23.5 10.2835 23.5 11.25V12.25C23.5 13.2165 22.7165 14 21.75 14H13.5V16H19.5C20.3284 16 21 16.6716 21 17.5V18.25C21 19.0784 20.3284 19.75 19.5 19.75H13.5V22.25C13.5 22.9404 12.9404 23.5 12.25 23.5H10.25C9.2835 23.5 8.5 22.7165 8.5 21.75V11.25Z"
        fill="url(#ff-header-prism)"
      />
      <circle cx="22" cy="21.5" r="2.25" fill="#34d399" />
    </svg>
  );
}

export function Header({
  activeTab,
  onTabChange,
  capabilities,
  theme,
  onToggleTheme,
  canInstallPwa,
  onInstallPwa,
  queueCount,
}: HeaderProps) {
  const { t, toggleLocale } = useI18n();
  const isMt = capabilities.sharedArrayBuffer;

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 backdrop-blur-xl">
      <div className="mx-auto max-w-6xl px-4 py-2.5 sm:px-6 md:flex md:h-16 md:items-center md:justify-between md:gap-3 md:py-0">
        {/* Top Row (Mobile: Brand + Controls | Desktop: Brand + Nav on left) */}
        <div className="flex items-center justify-between gap-3 md:min-w-0 md:justify-start md:gap-5">
          <button
            type="button"
            onClick={() => onTabChange('workbench')}
            className="focus-ring flex shrink-0 items-center gap-2.5 rounded-lg text-left transition-opacity hover:opacity-90"
          >
            <BrandLogo />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t.app.name}
                </span>
              </div>
              <p className="hidden whitespace-nowrap text-[10px] font-medium tracking-wide text-[var(--text-muted)] sm:block">
                {t.app.tagline}
              </p>
            </div>
          </button>

          {/* Desktop Segmented Nav (inline md+) */}
          <nav
            aria-label="Primary"
            className="hidden shrink-0 items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5 shadow-sm shadow-black/5 md:flex"
          >
            <button
              type="button"
              onClick={() => onTabChange('workbench')}
              className={`focus-ring inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-all ${
                activeTab === 'workbench'
                  ? 'bg-[var(--accent)] text-white shadow-sm shadow-indigo-500/25'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span>{t.nav.workbench}</span>
              {queueCount > 0 && (
                <span
                  className={`tabular-nums rounded-full px-1.5 py-0.2 font-mono text-[10px] leading-4 ${
                    activeTab === 'workbench'
                      ? 'bg-white/20 text-white'
                      : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)]'
                  }`}
                >
                  {queueCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onTabChange('scratchpad')}
              className={`focus-ring inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-all ${
                activeTab === 'scratchpad'
                  ? 'bg-[var(--accent)] text-white shadow-sm shadow-indigo-500/25'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5 shrink-0" />
              <span>{t.nav.scratchpad}</span>
            </button>
          </nav>

          {/* Mobile Controls (md:hidden so right-side controls stay on row 1) */}
          <div className="flex shrink-0 items-center gap-1.5 md:hidden">
            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                aria-label={t.app.installPwa}
                className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-500/35 bg-indigo-500/10 text-indigo-700 transition-colors hover:bg-indigo-500/20 dark:text-indigo-300"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleLocale}
              aria-label={t.nav.languageToggleAria}
              title={t.nav.languageToggleAria}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <Languages className="h-3.5 w-3.5 shrink-0" />
              <span>{t.nav.languageToggle}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? t.nav.themeLight : t.nav.themeDark}
              title={theme === 'dark' ? t.nav.themeLight : t.nav.themeDark}
              className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <a
              href="https://github.com/eiranxue/format-forge"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t.app.githubLink}
              title={t.app.githubLink}
              className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <Github className="h-4 w-4" />
            </a>
          </div>
        </div>

        {/* Mobile Segmented Nav (clean second row on <md) */}
        <nav
          aria-label="Primary mobile"
          className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5 shadow-sm shadow-black/5 md:hidden"
        >
          <button
            type="button"
            onClick={() => onTabChange('workbench')}
            className={`focus-ring inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-all ${
              activeTab === 'workbench'
                ? 'bg-[var(--accent)] text-white shadow-sm shadow-indigo-500/25'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.nav.workbench}</span>
            {queueCount > 0 && (
              <span
                className={`tabular-nums shrink-0 rounded-full px-1.5 font-mono text-[10px] leading-4 ${
                  activeTab === 'workbench'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)]'
                }`}
              >
                {queueCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('scratchpad')}
            className={`focus-ring inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-all ${
              activeTab === 'scratchpad'
                ? 'bg-[var(--accent)] text-white shadow-sm shadow-indigo-500/25'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.nav.scratchpad}</span>
          </button>
        </nav>

        {/* Desktop Right: Live Trust Pills + Controls */}
        <div className="hidden shrink-0 items-center gap-2 md:flex">
          {/* Status Pills */}
          <div className="hidden items-center gap-1.5 lg:flex">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
              </span>
              <ShieldCheck className="h-3 w-3 shrink-0" />
              {t.app.privacyBadge}
            </span>

            <span
              title={isMt ? t.app.multiThreadBadge : t.app.singleThreadBadge}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 font-mono text-[10px] font-medium ${
                isMt
                  ? 'border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              <Zap className="h-3 w-3 shrink-0" />
              {isMt ? 'MT-WASM' : 'ST-WASM'}
            </span>

            {capabilities.offlineReady && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-sky-500/25 bg-sky-500/10 px-2 py-1 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                <WifiOff className="h-3 w-3 shrink-0" />
                {t.app.offlineReady}
              </span>
            )}
          </div>

          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-2.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-500/20 dark:text-indigo-300"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>{t.app.installPwa}</span>
            </button>
          )}

          {/* Language toggle */}
          <button
            type="button"
            onClick={toggleLocale}
            aria-label={t.nav.languageToggleAria}
            title={t.nav.languageToggleAria}
            className="focus-ring inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Languages className="h-3.5 w-3.5 shrink-0" />
            <span>{t.nav.languageToggle}</span>
          </button>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t.nav.themeLight : t.nav.themeDark}
            title={theme === 'dark' ? t.nav.themeLight : t.nav.themeDark}
            className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {/* GitHub */}
          <a
            href="https://github.com/eiranxue/format-forge"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t.app.githubLink}
            title={t.app.githubLink}
            className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Github className="h-4 w-4" />
          </a>
        </div>
      </div>

      {/* Compact mobile/tablet trust strip */}
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-[var(--border-subtle)] px-4 py-1.5 lg:hidden">
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          {t.app.privacyBadge}
        </span>
        <span className="text-[var(--border-strong)]">·</span>
        <span className="whitespace-nowrap font-mono text-[10px] font-medium text-[var(--text-muted)]">
          {isMt ? 'MT-WASM' : 'ST-WASM'}
        </span>
        {capabilities.offlineReady && (
          <>
            <span className="text-[var(--border-strong)]">·</span>
            <span className="whitespace-nowrap text-[10px] font-medium text-sky-600 dark:text-sky-400">
              {t.app.offlineReady}
            </span>
          </>
        )}
      </div>
    </header>
  );
}
