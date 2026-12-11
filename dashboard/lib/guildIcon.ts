/**
 * URL avatar guild dari CDN Discord.
 *
 * Dua hal yang gampang salah dan keduanya menghasilkan gambar rusak tanpa
 * error di konsol:
 *
 * 1. URL wajib memuat id guild sebelum hash. Tanpa itu CDN menjawab 404, dan
 *    peramban menampilkan ikon rusak.
 * 2. Hash berawalan `a_` adalah avatar animasi. Formatnya GIF; meminta `.png`
 *    untuk hash seperti itu dijawab 200 dengan gambar 1x1, jadi kartu server
 *    terlihat kosong padahal tidak ada permintaan yang gagal.
 *
 * Fungsi murni supaya bisa diuji tanpa merender halaman: halaman Next.js hanya
 * boleh mengekspor default dan metadata, jadi logika ini tidak bisa diekspor
 * dari `app/servers/page.tsx`.
 */
export function guildIconUrl(guildId: string, icon: string, size = 128): string {
  const ext = icon.startsWith('a_') ? 'gif' : 'png';

  return `https://cdn.discordapp.com/icons/${guildId}/${icon}.${ext}?size=${size}`;
}
