import { ShieldCheck, Github, Cpu } from 'lucide-react';
import { useI18n } from '@/i18n';

export function Footer() {
  const { t } = useI18n();

  return (
    <footer className="mt-14 border-t border-[var(--border-subtle)]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-7 text-xs text-[var(--text-muted)] sm:flex-row sm:px-6">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-start">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            {t.footer.privacyStatement}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
            <Cpu className="h-3.5 w-3.5" />
            {t.footer.poweredBy}
          </span>
          <a
            href="https://github.com/eiranxue/format-forge"
            target="_blank"
            rel="noopener noreferrer"
            className="focus-ring inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Github className="h-3.5 w-3.5" />
            {t.footer.openSource}
          </a>
        </div>
      </div>
    </footer>
  );
}
