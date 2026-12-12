import { describe, expect, it } from 'vitest';
import { guildIconUrl } from '@/lib/guildIcon.js';

/**
 * Uji jaringan nyata terhadap CDN Discord.
 *
 * Bug avatar guild tidak bisa ditangkap tes string saja: CDN menjawab 200 untuk
 * hash animasi yang diminta sebagai `.png`, hanya gambarnya 1x1. Karena itu yang
 * diperiksa di sini adalah status HTTP DAN ukuran gambar yang benar-benar
 * dikirim, untuk hash yang diambil dari Discord API saat tes berjalan.
 *
 * Dilewati kalau DISCORD_TOKEN tidak ada: tes unit biasa tidak boleh butuh
 * kredensial.
 */
const token = process.env.DISCORD_TOKEN;

describe.skipIf(!token)('avatar guild melawan CDN Discord nyata', () => {
  it('setiap guild mendapat URL yang menjawab 200 dengan gambar >1px', async () => {
    const res = await fetch('https://discord.com/api/v10/users/@me/guilds', {
      headers: { Authorization: `Bot ${token}`, 'User-Agent': 'DiscordBot (harmony,1.0)' },
    });

    expect(res.status).toBe(200);
    const guilds = (await res.json()) as { id: string; name: string; icon: string | null }[];
    expect(guilds.length).toBeGreaterThan(0);

    const withIcon = guilds.filter((guild) => guild.icon);
    expect(withIcon.length, 'butuh minimal satu guild berikon').toBeGreaterThan(0);

    for (const guild of withIcon) {
      const url = guildIconUrl(guild.id, guild.icon!);
      const head = await fetch(url);

      expect(head.status, `${guild.name} ${url}`).toBe(200);
      expect(head.headers.get('content-type'), guild.name).toMatch(/^image\//);

      const bytes = (await head.arrayBuffer()).byteLength;
      // Gambar 1x1 untuk hash animasi yang salah format hanya ~400 byte.
      expect(bytes, `${guild.name} terlalu kecil, format mungkin salah`).toBeGreaterThan(2000);

      console.warn(guild.name.padEnd(18), head.headers.get('content-type'), `${bytes}B`, url);
    }
  }, 60_000);
});
