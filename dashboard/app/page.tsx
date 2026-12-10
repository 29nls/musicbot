import { redirect } from 'next/navigation';
import Link from 'next/link';
import { toLocale } from '@bot/modules/i18n/types.js';
import { dashboardTranslator, type DashboardMessageKey } from '@/lib/messages.js';
import { readSessionOrDev } from '@/lib/sessionRoute.js';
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

  // Landing publik pola header tamu + kartu login referensi (linkedin.com):
  // wordmark teks sendiri, bukan aset logo referensi. Kedua tautan login
  // berfungsi nyata ke /api/auth/login (header + CTA kartu), bukan kontrol mati.
  return (
    <main>
      <header className="guest-header">
        <span style={{ fontWeight: 700, fontSize: 20, color: 'var(--accent)' }}>Harmony</span>
        <Link href="/api/auth/login" className="btn-pill-outline">
          {t('login.cta')}
        </Link>
      </header>
      <div style={{ maxWidth: 480, margin: '48px auto', padding: '0 20px' }}>
        <div className="login-card">
          <h1 style={{ fontSize: 32, lineHeight: 1.25, marginTop: 0, marginBottom: 12 }}>{t('login.title')}</h1>
          <p style={{ color: 'var(--muted)', marginTop: 0, fontSize: 16 }}>{t('login.subtitle')}</p>
          {reasonKey ? (
            <p
              role="alert"
              style={{
                background: 'var(--bad-bg)',
                border: '1px solid var(--bad-line)',
                borderRadius: 'var(--radius-card)',
                padding: '10px 12px',
                color: 'var(--bad-fg)',
              }}
            >
              {t(reasonKey)}
            </p>
          ) : null}
          <Link
            href="/api/auth/login"
            className="btn-pill-primary"
            style={{ display: 'block', textAlign: 'center', marginTop: 20 }}
          >
            {t('login.cta')}
          </Link>
          <p style={{ color: 'var(--muted)', fontSize: 12, marginTop: 20, fontFamily: 'var(--font-mono)' }}>
            {t('login.consentNote')}
          </p>
          <EnvBadge />
        </div>
      </div>
    </main>
  );
}
