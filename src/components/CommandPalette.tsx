import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  Layers,
  Code2,
  Wrench,
  Sparkles,
  Play,
  Archive,
  Trash2,
  Sun,
  Moon,
  Languages,
  Palette,
  Zap,
  CornerDownLeft,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { QUICK_PRESETS } from '@/lib/formats';
import { ACCENT_THEMES, type Theme } from '@/hooks/useTheme';
import type { AccentTheme, QuickPreset } from '@/types/converter';
import type { ActiveTab } from './Header';
import { getPresetCopy } from './PresetBar';

interface CommandItem {
  id: string;
  group: 'actions' | 'navigation' | 'presets' | 'appearance';
  title: string;
  subtitle?: string;
  badge?: string;
  swatch?: string;
  Icon: React.ComponentType<{ className?: string }>;
  onRun: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  theme: Theme;
  onToggleTheme: () => void;
  accent: AccentTheme;
  onAccentChange: (accent: AccentTheme) => void;
  customPresets: QuickPreset[];
  onSelectPreset: (preset: QuickPreset, title: string) => void;
  onLoadDemoFiles: () => void;
  onConvertAll: () => void;
  onDownloadAllZip: () => void;
  onClearAll: () => void;
  hasQueueItems: boolean;
  hasDoneItems: boolean;
}

export function CommandPalette({
  open,
  onClose,
  onTabChange,
  theme,
  onToggleTheme,
  accent,
  onAccentChange,
  customPresets,
  onSelectPreset,
  onLoadDemoFiles,
  onConvertAll,
  onDownloadAllZip,
  onClearAll,
  hasQueueItems,
  hasDoneItems,
}: CommandPaletteProps) {
  const { t, locale, toggleLocale } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [
      // Navigation
      {
        id: 'nav-workbench',
        group: 'navigation',
        title: t.nav.workbench,
        subtitle: t.dropzone.title,
        Icon: Layers,
        onRun: () => onTabChange('workbench'),
      },
      {
        id: 'nav-scratchpad',
        group: 'navigation',
        title: t.nav.scratchpad,
        subtitle: t.scratchpad.subtitle,
        Icon: Code2,
        onRun: () => onTabChange('scratchpad'),
      },
      {
        id: 'nav-toolbox',
        group: 'navigation',
        title: t.nav.toolbox,
        subtitle: t.toolbox.subtitle,
        Icon: Wrench,
        onRun: () => onTabChange('toolbox'),
      },
      // Actions
      {
        id: 'act-demo',
        group: 'actions',
        title: t.dropzone.tryDemoFiles,
        subtitle: 'PNG · JSON · CSV · Markdown · PDF',
        Icon: Sparkles,
        onRun: onLoadDemoFiles,
      },
    ];

    if (hasQueueItems) {
      list.push({
        id: 'act-convert-all',
        group: 'actions',
        title: t.queue.convertAll,
        badge: '⌘↵',
        Icon: Play,
        onRun: onConvertAll,
      });
    }
    if (hasDoneItems) {
      list.push({
        id: 'act-download-zip',
        group: 'actions',
        title: t.queue.downloadAllZip,
        Icon: Archive,
        onRun: onDownloadAllZip,
      });
    }
    if (hasQueueItems) {
      list.push({
        id: 'act-clear-all',
        group: 'actions',
        title: t.queue.clearAll,
        Icon: Trash2,
        onRun: onClearAll,
      });
    }

    // Presets
    for (const preset of [...customPresets, ...QUICK_PRESETS]) {
      const copy = getPresetCopy(preset, t);
      list.push({
        id: `preset-${preset.id}`,
        group: 'presets',
        title: copy.title,
        subtitle: copy.description,
        badge: preset.preserveSourceFormat ? 'CLEAN' : preset.targetFormat.toUpperCase(),
        Icon: Zap,
        onRun: () => onSelectPreset(preset, copy.title),
      });
    }

    // Appearance
    list.push({
      id: 'app-theme',
      group: 'appearance',
      title: theme === 'dark' ? t.nav.themeLight : t.nav.themeDark,
      Icon: theme === 'dark' ? Sun : Moon,
      onRun: onToggleTheme,
    });
    list.push({
      id: 'app-lang',
      group: 'appearance',
      title: t.nav.languageToggleAria,
      badge: t.nav.languageToggle,
      Icon: Languages,
      onRun: toggleLocale,
    });
    for (const item of ACCENT_THEMES) {
      list.push({
        id: `accent-${item.id}`,
        group: 'appearance',
        title: `${t.app.accentPicker}: ${locale === 'zh' ? item.labelZh : item.labelEn}`,
        badge: item.id === accent ? 'ACTIVE' : undefined,
        swatch: item.swatch,
        Icon: Palette,
        onRun: () => onAccentChange(item.id),
      });
    }

    return list;
  }, [
    t,
    locale,
    theme,
    accent,
    customPresets,
    hasQueueItems,
    hasDoneItems,
    onTabChange,
    onLoadDemoFiles,
    onConvertAll,
    onDownloadAllZip,
    onClearAll,
    onSelectPreset,
    onToggleTheme,
    toggleLocale,
    onAccentChange,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.title.toLowerCase().includes(q) ||
        (cmd.subtitle && cmd.subtitle.toLowerCase().includes(q)) ||
        (cmd.badge && cmd.badge.toLowerCase().includes(q)),
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onRun();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  const groupLabels: Record<CommandItem['group'], string> = {
    navigation: t.commandPalette.groupNavigation,
    actions: t.commandPalette.groupActions,
    presets: t.commandPalette.groupPresets,
    appearance: t.commandPalette.groupAppearance,
  };

  let lastGroup: string | null = null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.app.commandPaletteHint}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-ff-fade-in fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[12vh] backdrop-blur-sm"
    >
      <div className="animate-ff-scale-in surface-studio flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        {/* Search input */}
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.commandPalette.placeholder}
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="focus-ring rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
              {t.commandPalette.empty}
            </div>
          ) : (
            <div className="space-y-0.5">
              {filtered.map((item, idx) => {
                const showGroupHeader = item.group !== lastGroup;
                lastGroup = item.group;
                const isSelected = idx === selectedIndex;
                const Icon = item.Icon;

                return (
                  <div key={item.id}>
                    {showGroupHeader && (
                      <div className="px-2.5 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {groupLabels[item.group]}
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.onRun();
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {item.swatch ? (
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.swatch, boxShadow: `0 0 8px ${item.swatch}` }}
                          />
                        ) : (
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isSelected ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                            }`}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {item.title}
                          </div>
                          {item.subtitle && (
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.badge && (
                          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                            {item.badge}
                          </span>
                        )}
                        {isSelected && <CornerDownLeft className="h-3.5 w-3.5 text-[var(--accent-text)]" />}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 px-4 py-2 text-[10px] text-[var(--text-muted)]">
          <span>{t.commandPalette.navigateHint}</span>
          <span className="font-mono">FormatForge Studio</span>
        </div>
      </div>
    </div>
  );
}
