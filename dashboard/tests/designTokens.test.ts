import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8').toLowerCase();

describe('token desain Spotify', () => {
  it('mendefinisikan token palet gelap di :root', () => {
    for (const token of [
      '--bg', '--surface', '--surface-2', '--surface-3',
      '--ink', '--muted', '--accent', '--accent-hover', '--accent-ink',
      '--line', '--radius-card', '--radius-pill', '--font-sans', '--font-mono',
    ]) {
      expect(css).toContain(`${token}:`);
    }
    expect(css).toContain('--bg: #000000');
    expect(css).toContain('--accent: #1ed760');
  });

  it('tidak ada hex literal di luar blok :root', () => {
    const raw = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    const diLuarRoot = raw.replace(/:root\s*\{[^}]*\}/s, '');
    expect(diLuarRoot).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('palet LinkedIn lama sudah hilang dari CSS', () => {
    for (const lama of ['#f4f2ee', '#0a66c2', '#181817', '#e4e4e4']) {
      expect(css).not.toContain(lama);
    }
  });
});