import { redirect } from 'next/navigation';
import Link from 'next/link';
import { toLocale } from '@bot/modules/i18n/types.js';
import { dashboardTranslator, type DashboardMessageKey } from '@/lib/messages.js';
import { readSessionOrDev } from '@/lib/sessionRoute.js';
import { botInviteUrl } from '@/lib/invite.js';
import { EnvBadge } from '@/components/envBadge.js';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Harmony | Dashboard' };
export const dynamic = 'force-dynamic';

/** Alasan kegagalan yang boleh ditampilkan peramban; sisanya jadi pesan umum. */
const PUBLIC_REASONS: Record<string, DashboardMessageKey> = {
  invalid_request: 'login.staleState',
  no_pkce: 'login.staleState',
  bad_state: 'login.staleState',
  token_failed: 'login.failed',
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const session = await readSessionOrDev();

  if (session) redirect('/servers');

  // Bahasa halaman depan ikut bahasa default bot, bukan `Accept-Language`:
  // belum ada guild yang dipilih, jadi tidak ada bahasa server untuk diikuti.
  const t = dashboardTranslator(toLocale('id'));
  const reasonKey = params.error ? (PUBLIC_REASONS[params.error] ?? 'login.failed') : null;

  // Layar masuk pola kartu terpusat web player: satu aksi primer, wordmark teks
  // sendiri, tanpa loader/gate/kanvas. Tautan CTA berfungsi nyata ke OAuth.
  return (
    <main className="login-screen">
      <header className="login-topbar">
        <span className="sidebar-brand">Harmony</span>
      </header>
      <div className="login-wrap">
        <div className="login-card">
          <h1 className="login-title">{t('login.title')}</h1>
          <p className="login-subtitle">{t('login.subtitle')}</p>
          {reasonKey ? (
            <p role="alert" className="login-error">
              {t(reasonKey)}
            </p>
          ) : null}
          <Link href="/api/auth/login" className="btn-pill-primary login-cta">
            {t('login.cta')}
          </Link>
          <a
            href={botInviteUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-pill-outline login-invite"
          >
            {t('action.inviteBot')}
          </a>
          <p className="login-note">{t('login.consentNote')}</p>
          <EnvBadge />
        </div>
      </div>
    </main>
  );
}