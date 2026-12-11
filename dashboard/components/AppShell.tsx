import Link from 'next/link';
import type { ReactNode } from 'react';
import { toLocale, type Locale } from '@bot/modules/i18n/types.js';
import { dashboardTranslator } from '@/lib/messages.js';

type Active = 'servers' | 'settings' | 'music';

interface AppShellProps {
  children: ReactNode;
  active: Active;
  guildId?: string;
  /** Halaman yang dituju tautan kembali di topbar; default daftar server. */
  backHref?: string;
  locale?: Locale;
}

/**
 * Kerangka halaman interior dengan pola web player: sidebar gelap dan panel
 * konten terpisah di atas ground hitam.
 *
 * Navigasi hanya memuat tujuan yang benar-benar ada. Halaman server tidak punya
 * tautan pengaturan atau musik sampai satu guild dipilih, karena keduanya butuh
 * `guildId` yang belum diketahui di layar itu.
 */
export function AppShell({ children, active, guildId, backHref, locale }: AppShellProps) {
  const t = dashboardTranslator(locale ?? toLocale('id'));

  const links: { href: string; label: string; key: Active }[] = [
    { href: '/servers', label: t('nav.serverList'), key: 'servers' },
  ];
  if (guildId) {
    links.push(
      { href: `/servers/${guildId}`, label: t('nav.settings'), key: 'settings' },
      { href: `/servers/${guildId}/music`, label: t('nav.music'), key: 'music' },
    );
  }

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Link href="/servers" className="sidebar-brand">
          Harmony
        </Link>
        <nav className="sidebar-nav" aria-label={t('nav.label')}>
          {links.map((link) => (
            <Link
              key={link.key}
              href={link.href}
              className="sidebar-link"
              aria-current={active === link.key ? 'page' : undefined}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <form action="/api/auth/logout" method="post" className="sidebar-signout">
          <button type="submit" className="btn-pill-outline">
            {t('action.signOut')}
          </button>
        </form>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          {guildId ? (
            <Link href={backHref ?? '/servers'} className="topbar-back">
              <span aria-hidden="true">←</span> {t('action.back')}
            </Link>
          ) : (
            <span className="topbar-label">Harmony Dashboard</span>
          )}
          <form action="/api/auth/logout" method="post" className="topbar-signout">
            <button type="submit" className="btn-pill-outline">
              {t('action.signOut')}
            </button>
          </form>
        </header>
        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}