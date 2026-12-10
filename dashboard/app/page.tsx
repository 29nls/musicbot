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

  return (
    <main style={{ maxWidth: 560, margin: '48px auto', padding: '0 20px' }}>
      <h1
        style={{
          fontSize: 44,
          lineHeight: 1.05,
          letterSpacing: '-0.02em',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          marginTop: 0,
          marginBottom: 8,
        }}
      >
        {t('login.title')}
      </h1>
      <p style={{ color: '#5a5e6e', marginTop: 0, fontSize: 16 }}>{t('login.subtitle')}</p>

      {reasonKey ? (
        <p
          role="alert"
          style={{
            background: '#fdecec',
            border: '1px solid #c97070',
            borderRadius: 8,
            padding: '10px 12px',
            color: '#9b1c1c',
          }}
        >
          {t(reasonKey)}
        </p>
      ) : null}

      <Link
        href="/api/auth/login"
        style={{
          display: 'inline-block',
          marginTop: 16,
          background: '#343849',
          color: '#fff',
          padding: '10px 18px',
          borderRadius: 8,
          textDecoration: 'none',
          fontWeight: 600,
        }}
      >
        {t('login.cta')}
      </Link>

      <p
        style={{
          color: '#5a5e6e',
          fontSize: 12,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          marginTop: 28,
        }}
      >
        {t('login.consentNote')}
      </p>
      <EnvBadge />
    </main>
  );
}