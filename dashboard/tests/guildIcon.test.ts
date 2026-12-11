import { describe, expect, it } from 'vitest';
import { guildIconUrl } from '@/lib/guildIcon.js';

/**
 * Bug yang dijaga:
 *
 * - `cdn.discordapp.com/icons/<hash>.png` tanpa id guild menjawab 404, jadi
 *   kartu server menampilkan ikon rusak.
 * - Hash animasi (`a_...`) yang diminta sebagai `.png` menjawab 200 dengan
 *   gambar 1x1: tidak ada error, tapi kartu terlihat kosong.
 */
describe('guildIconUrl', () => {
  it('menyertakan id guild sebelum hash', () => {
    const url = guildIconUrl('580710384474914826', 'cbc6e5814042c83dbe8faf6d2e069386');

    expect(url).toBe(
      'https://cdn.discordapp.com/icons/580710384474914826/cbc6e5814042c83dbe8faf6d2e069386.png?size=128',
    );
  });

  it('memakai png untuk hash biasa', () => {
    expect(guildIconUrl('1', 'abc')).toContain('.png?');
  });

  it('memakai gif untuk hash animasi', () => {
    const url = guildIconUrl('842816032527220766', 'a_5d206185f62c072774c148241e85145e');

    expect(url).toContain('a_5d206185f62c072774c148241e85145e.gif?');
    expect(url).not.toContain('.png');
  });

  it('tidak pernah menghasilkan bentuk lama tanpa id guild', () => {
    const url = guildIconUrl('580710384474914826', 'cbc6e5814042c83dbe8faf6d2e069386');

    // Bentuk lama: /icons/<hash>.png — tidak ada segmen id di antaranya.
    expect(url).not.toMatch(/\/icons\/[^/]+\.png/);
  });

  it('meneruskan ukuran yang diminta', () => {
    expect(guildIconUrl('1', 'abc', 256)).toContain('size=256');
  });
});
