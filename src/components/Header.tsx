import { useState, useRef, useEffect } from 'react';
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
  Wrench,
  Search,
  Palette,
  Check,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import type { RuntimeCapabilities } from '@/lib/swRegister';
import { ACCENT_THEMES, type Theme } from '@/hooks/useTheme';
import type { AccentTheme } from '@/types/converter';

export type ActiveTab = 'workbench' | 'scratchpad' | 'toolbox';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  capabilities: RuntimeCapabilities;
  theme: Theme;
  onToggleTheme: () => void;
  accent: AccentTheme;
  onAccentChange: (accent: AccentTheme) => void;
  onOpenCommandPalette: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  queueCount: number;
}

const ACCENT_LOGO_GRADIENTS: Record<AccentTheme, [string, string, string]> = {
  indigo: ['#6366f1', '#7c3aed', '#4f46e5'],
  emerald: ['#10b981', '#0d9488', '#059669'],
  amber: ['#f59e0b', '#ea580c', '#d97706'],
  rose: ['#f43f5e', '#d946ef', '#e11d48'],
  cyan: ['#06b6d4', '#3b82f6', '#0891b2'],
};

function BrandLogo({ accent }: { accent: AccentTheme }) {
  const [c1, c2, c3] = ACCENT_LOGO_GRADIENTS[accent] ?? ACCENT_LOGO_GRADIENTS.indigo;
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 drop-shadow-[0_2px_8px_var(--accent-glow)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ff-header-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor={c1} />
          <stop offset="0.55" stopColor={c2} />
          <stop offset="1" stopColor={c3} />
        </linearGradient>
        <linearGradient id="ff-header-prism" x1="9" y1="7" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#e0e7ff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#ff-header-bg)" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" stroke="white" strokeOpacity="0.24" />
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
  accent,
  onAccentChange,
  onOpenCommandPalette,
  canInstallPwa,
  onInstallPwa,
  queueCount,
}: HeaderProps) {
  const { t, locale, toggleLocale } = useI18n();
  const [accentMenuOpen, setAccentMenuOpen] = useState(false);
  const accentPopoverRef = useRef<HTMLDivElement | null>(null);
  const isMt = capabilities.sharedArrayBuffer;

  useEffect(() => {
    if (!accentMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accentPopoverRef.current && !accentPopoverRef.current.contains(e.target as Node)) {
        setAccentMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccentMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [accentMenuOpen]);

  const activeSwatch = ACCENT_THEMES.find((a) => a.id === accent)?.swatch ?? '#6366f1';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'workbench', label: t.nav.workbench, Icon: Layers, badge: queueCount > 0 ? queueCount : undefined },
    { id: 'scratchpad', label: t.nav.scratchpad, Icon: Code2 },
    { id: 'toolbox', label: t.nav.toolbox, Icon: Wrench },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/82 backdrop-blur-2xl">
      <div className="mx-auto max-w-6xl px-4 py-2.5 sm:px-6 md:flex md:h-16 md:items-center md:justify-between md:gap-3 md:py-0">
        {/* Left: Brand + Desktop Segmented Nav */}
        <div className="flex items-center justify-between gap-3 md:min-w-0 md:justify-start md:gap-4">
          <button
            type="button"
            onClick={() => onTabChange('workbench')}
            className="focus-ring flex shrink-0 items-center gap-2.5 rounded-xl text-left transition-opacity hover:opacity-90"
          >
            <BrandLogo accent={accent} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="whitespace-nowrap text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
                  {t.app.name}
                </span>
                <span className="hidden rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1.5 py-0.2 font-mono text-[9px] font-semibold uppercase tracking-wider text-[var(--accent-text)] sm:inline-block">
                  STUDIO
                </span>
              </div>
              <p className="hidden whitespace-nowrap text-[10px] font-medium tracking-wide text-[var(--text-muted)] sm:block">
                {t.app.tagline}
              </p>
            </div>
          </button>

          {/* Desktop 3-Tab Segmented Nav */}
          <nav
            aria-label="Primary"
            className="hidden shrink-0 items-center gap-0.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]/90 p-1 shadow-sm shadow-black/5 md:flex"
          >
            {navItems.map(({ id, label, Icon, badge }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTabChange(id)}
                  className={`focus-ring inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                    isActive
                      ? 'accent-btn'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                  {badge !== undefined && (
                    <span
                      className={`tabular-nums rounded-full px-1.5 font-mono text-[10px] leading-4 ${
                        isActive
                          ? 'bg-white/22 text-white'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Mobile Top-Right Controls */}
          <div className="flex shrink-0 items-center gap-1.5 md:hidden">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label={t.app.commandPaletteHint}
              className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                aria-label={t.app.installPwa}
                className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleLocale}
              aria-label={t.nav.languageToggleAria}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-secondary)]"
            >
              <Languages className="h-3.5 w-3.5 shrink-0" />
              <span>{t.nav.languageToggle}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? t.nav.themeLight : t.nav.themeDark}
              className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile 3-Tab Nav Row */}
        <nav
          aria-label="Primary mobile"
          className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 shadow-sm shadow-black/5 md:hidden"
        >
          {navItems.map(({ id, label, Icon, badge }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`focus-ring inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium transition-all ${
                  isActive
                    ? 'accent-btn'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
                {badge !== undefined && (
                  <span
                    className={`tabular-nums shrink-0 rounded-full px-1 font-mono text-[9px] leading-3.5 ${
                      isActive
                        ? 'bg-white/22 text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Desktop Right: Trust Pills + Command Trigger + Accent Picker + Controls */}
        <div className="hidden shrink-0 items-center gap-1.5 md:flex">
          <div className="hidden items-center gap-1.5 xl:flex">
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
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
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

          {/* Command Palette Pill */}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title={`${t.app.commandPaletteHint} (Ctrl+K)`}
            className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1 font-mono text-[10px] text-[var(--text-secondary)]">
              ⌘K
            </kbd>
          </button>

          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>{t.app.installPwa}</span>
            </button>
          )}

          {/* Accent Theme Picker */}
          <div ref={accentPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setAccentMenuOpen((prev) => !prev)}
              aria-label={t.app.accentPicker}
              title={t.app.accentPicker}
              className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
            >
              <span
                className="h-3.5 w-3.5 rounded-full ring-2 ring-white/25"
                style={{ backgroundColor: activeSwatch, boxShadow: `0 0 8px ${activeSwatch}` }}
              />
            </button>

            {accentMenuOpen && (
              <div className="animate-ff-scale-in surface-studio absolute right-0 mt-2 w-48 rounded-xl p-2 shadow-2xl">
                <div className="mb-1.5 flex items-center gap-1.5 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Palette className="h-3 w-3" />
                  {t.app.accentPicker}
                </div>
                <div className="space-y-0.5">
                  {ACCENT_THEMES.map((item) => {
                    const selected = item.id === accent;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onAccentChange(item.id);
                          setAccentMenuOpen(false);
                        }}
                        className={`focus-ring flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                          selected
                            ? 'bg-[var(--accent-soft)] font-medium text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: item.swatch, boxShadow: `0 0 6px ${item.swatchRing}` }}
                          />
                          <span>{locale === 'zh' ? item.labelZh : item.labelEn}</span>
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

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
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-[var(--border-subtle)] px-4 py-1.5 xl:hidden">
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
