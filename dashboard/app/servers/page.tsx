import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { toLocale } from '@bot/modules/i18n/types.js';
import { dashboardTranslator } from '@/lib/messages.js';
import { readSessionOrDev } from '@/lib/sessionRoute.js';
import { listManageableGuilds } from '@/app/guilds.js';
import { botInviteUrl } from '@/lib/invite.js';
import { AppShell } from '@/components/AppShell.js';
import { guildIconUrl } from '@/lib/guildIcon.js';

export const metadata: Metadata = { title: 'Pilih server | Harmony' };
export const dynamic = 'force-dynamic';

/**
 * Daftar server yang bisa diubah.
 *
 * **Halaman ini tidak pernah menggambar tautan ke server yang tidak bisa diubah.**
 * Yang punya izin saja yang punya tombol. Server tanpa izin tetap tampil, karena
 * "kenapa server saya tidak ada di sini" adalah pertanyaan yang perlu jawaban,
 * dan jawabannya jauh lebih berguna daripada daftar yang sunyi.
 *
 * **`unknown` (Discord tidak menjawab) tampil sebagai peringatan**, bukan sebagai
 * "tidak punya izin". Membedakan keduanya penting: yang pertama adalah masalah sementara,
 * yang kedua permanen, dan mengatakannya salah akan membuat orang mengejar izin
 * yang sebenarnya masih berlaku.
 *
 * **Perambig selection server disimpan lewat POST**, bukan link biasa. Server
 * yang dipilih ikut cookie sesi, dan mengubah cookie harus POST; kalau ini GET,
 * situs lain bisa memaksa victim masuk ke server tertentu.
 */
export default async function ServersPage() {
  const session = await readSessionOrDev();
  if (!session) redirect('/');

  const t = dashboardTranslator(toLocale('id'));
  const guilds = await listManageableGuilds(session.accessToken, session.userId);

  const unavailable = t('error.unknownBody');

  return (
    <AppShell active="servers">
      <header className="page-head page-head-split">
        <div>
          <h1 className="page-title">{t('guilds.title')}</h1>
          <p className="page-subtitle">{t('guilds.subtitle')}</p>
        </div>
        <a
          href={botInviteUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-pill-outline"
        >
          {t('action.inviteBot')}
        </a>
      </header>

      {guilds === null ? (
        <Notice tone="warn">{unavailable}</Notice>
      ) : guilds.length === 0 ? (
        <Notice tone="info">
          <strong>{t('guilds.empty')}</strong>
          <br />
          {t('guilds.emptyHint')}
        </Notice>
      ) : (
        <ul className="guild-grid">
          {guilds.map((guild) => (
            <li key={guild.id}>
              {guild.verdict === 'allowed' ? (
                <Link href={`/servers/${guild.id}`} className="guild-card">
                  <GuildIcon icon={guild.icon} name={guild.name} guildId={guild.id} />
                  <span className="guild-name">{guild.name}</span>
                  <span className="guild-meta">
                    <Badge tone="ok">{t('guilds.badgeCanManage')}</Badge>
                    <span className="btn-pill-primary guild-open">{t('guilds.open')}</span>
                  </span>
                </Link>
              ) : (
                <div className="guild-card guild-card-static">
                  <GuildIcon icon={guild.icon} name={guild.name} guildId={guild.id} />
                  <span className="guild-name">{guild.name}</span>
                  <span className="guild-meta">
                    {guild.verdict === 'denied' ? (
                      <Badge tone="muted">{t('guilds.badgeNoAccess')}</Badge>
                    ) : (
                      <Badge tone="warn">?</Badge>
                    )}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}

/**
 * Avatar guild dari CDN Discord.
 *
 * URL dan pemilihan formatnya ada di `lib/guildIcon.ts` supaya bisa diuji
 * langsung tanpa merender halaman.
 */
function GuildIcon({ icon, name, guildId }: { icon: string | null; name: string; guildId: string }) {
  if (!icon) {
    return (
      <span aria-hidden className="guild-icon">
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  }

  // Gambar dari CDN Discord adalah aset eksternal; `<img>` biasa dipakai karena
  // `next/image` akan mem-proxy-nya lewat server dashboard yang tidak punya
  // alasan untuk menambah satu outing HTTP per guild.
  return (
    <img
      src={guildIconUrl(guildId, icon)}
      alt=""
      width={96}
      height={96}
      className="guild-icon"
    />
  );
}

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'muted'; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

function Notice({ tone, children }: { tone: 'warn' | 'info'; children: ReactNode }) {
  return (
    <div role={tone === 'warn' ? 'alert' : undefined} className={`notice notice-${tone}`}>
      {children}
    </div>
  );
}