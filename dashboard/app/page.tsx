import { redirect } from 'next/navigation';
import Link from 'next/link';
import { toLocale } from '@bot/modules/i18n/types.js';
import { dashboardTranslator, type DashboardMessageKey } from '@/lib/messages.js';
import { readSessionOrDev } from '@/lib/sessionRoute.js';
import { EnvBadge } from '@/components/envBadge.js';
import { LandingGate } from '@/components/LandingGate.js';
import { HeroCanvas } from '@/components/HeroCanvas.js';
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

  const content = (
    <main
      style={{
        position: 'relative',
        overflow: 'hidden',
        maxWidth: 560,
        margin: '48px auto',
        padding: '40px 28px 48px',
        background: 'var(--stage)',
        color: 'var(--paper)',
      }}
    >
      <HeroCanvas />
      <div style={{ position: 'relative' }}>
        <h1
          style={{
            fontSize: 'clamp(40px, 8vw, 88px)',
            lineHeight: 1.02,
            letterSpacing: '-0.01em',
            fontFamily: 'var(--font-display)',
            marginTop: 0,
            marginBottom: 12,
          }}
        >
          {t('login.title')}
        </h1>
        <p style={{ color: 'var(--muted-on-dark)', marginTop: 0, fontSize: 16, maxWidth: 480 }}>
          {t('login.subtitle')}
        </p>

        {reasonKey ? (
          <p
            role="alert"
            style={{
              background: 'var(--bad-bg)',
              border: '1px solid var(--bad-fg)',
              borderRadius: 0,
              padding: '10px 12px',
              color: 'var(--bad-fg)',
            }}
          >
            {t(reasonKey)}
          </p>
        ) : null}

        <Link
          href="/api/auth/login"
          className="cta-login"
          style={{
            display: 'inline-block',
            marginTop: 16,
            background: 'transparent',
            color: 'var(--paper)',
            border: '3px solid var(--paper)',
            padding: '14px 28px',
            borderRadius: 0,
            textDecoration: 'none',
            fontWeight: 600,
          }}
        >
          {t('login.cta')}
        </Link>

        <p
          style={{
            color: 'var(--muted-on-dark)',
            fontSize: 12,
            fontFamily: 'var(--font-mono)',
            marginTop: 28,
            maxWidth: 480,
          }}
        >
          {t('login.consentNote')}
        </p>
        <EnvBadge />
      </div>
    </main>
  );

  return <LandingGate>{content}</LandingGate>;
}
