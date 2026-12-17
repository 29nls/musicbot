import { getEnv } from '@/lib/env.js';

/**
 * Izin bot yang diminta saat mengundang Harmony ke server.
 *
 * Angka ini harus sama dengan hasil `npm run invite` (`tools/invite.mjs`) dan
 * yang tertulis di README; `tests/invitePermissions.test.ts` menjaga ketiganya
 * tetap sinkron. Jangan diedit manual tanpa menjalankan ulang skrip itu.
 */
export const BOT_INVITE_PERMISSIONS = '1100857076790';

/** URL OAuth2 untuk menambahkan bot ke server (scope bot + applications.commands). */
export function botInviteUrl(env = getEnv()): string {
  return (
    'https://discord.com/oauth2/authorize' +
    `?client_id=${encodeURIComponent(env.DISCORD_CLIENT_ID)}` +
    `&permissions=${BOT_INVITE_PERMISSIONS}` +
    '&scope=bot%20applications.commands'
  );
}
