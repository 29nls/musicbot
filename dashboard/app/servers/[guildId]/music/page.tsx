import { redirect } from 'next/navigation';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import { botPermissionDeps } from '@/lib/discord.js';
import { DEV_PERMISSION_DEPS, devFixturesEnabled } from '@/lib/devFixtures.js';
import { getEnv } from '@/lib/env.js';
import { checkGuildAccess } from '@/lib/permissions.js';
import { readSessionOrDev } from '@/lib/sessionRoute.js';
import { MusicDashboard } from '@/components/MusicDashboard.js';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ guildId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { guildId } = await params;

  return { title: `Musik ${guildId} | Harmony` };
}

/**
 * Halaman musik memakai keanggotaan guild, bukan Manage Server.
 *
 * Pemegang role DJ boleh membuka panel ini; keputusan DJ dan voice diambil bot
 * dari gateway setiap perintah. Memakai `checkManageGuild` di sini akan menutup
 * pintu bagi orang yang justru berhak memakai musik menurut aturan bot.
 */
export default async function MusicPage({ params }: PageProps) {
  const { guildId } = await params;
  const session = await readSessionOrDev();
  if (!session) redirect('/');

  const deps = devFixturesEnabled()
    ? DEV_PERMISSION_DEPS
    : botPermissionDeps(getEnv().DISCORD_TOKEN);
  const verdict = await checkGuildAccess(deps, guildId, session.userId);

  if (verdict !== 'allowed') {
    return (
      <main style={{ maxWidth: 620 }}>
        <Link href="/servers" style={{ color: 'var(--muted)', fontSize: 12, fontFamily: 'var(--font-mono)' }}>
          ← Kembali
        </Link>
        <div role="alert" style={alertStyle}>
          <h2 style={{ fontSize: 20, marginTop: 0 }}>
            {verdict === 'denied' ? 'Tidak punya akses' : 'Akses belum bisa diverifikasi'}
          </h2>
          <p style={{ marginBottom: 0 }}>
            {verdict === 'denied'
              ? 'Anda bukan anggota server ini atau bot tidak ada di server ini.'
              : 'Discord tidak menjawab saat keanggotaan diperiksa. Coba lagi beberapa saat lagi.'}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main>
      <Link href={`/servers/${guildId}`} style={{ color: 'var(--muted)', fontSize: 12, fontFamily: 'var(--font-mono)' }}>
        ← Kembali
      </Link>
      <h1
        style={{
          fontSize: 36,
          lineHeight: 1.08,
          letterSpacing: '-0.02em',
          fontFamily: 'var(--font-display)',
          marginTop: 16,
          marginBottom: 4,
        }}
      >
        Musik
      </h1>
      <p
        style={{
          color: 'var(--muted)',
          marginTop: 0,
          fontSize: 13,
          fontFamily: 'var(--font-mono)',
        }}
      >
        Lihat apa yang sedang diputar, cari lagu, dan kendalikan bot dari sini.
      </p>

      <MusicDashboard guildId={guildId} />
    </main>
  );
}

const alertStyle: CSSProperties = {
  marginTop: 16,
  background: 'var(--warn-bg)',
  border: '1px solid var(--warn-fg)',
  color: 'var(--warn-fg)',
  borderRadius: 10,
  padding: '16px 18px',
};
