import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

describe('token desain LinkedIn', () => {
  it('mendefinisikan token palet di :root', () => {
    for (const token of ['--bg', '--ink', '--accent', '--accent-hover', '--surface', '--line', '--muted']) {
      expect(css).toContain(`${token}:`);
    }
  });

  it('tidak ada hex literal di luar blok :root', () => {
    const diLuarRoot = css.replace(/:root\s*\{[^}]*\}/s, '');
    expect(diLuarRoot).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('palet Santioni lama sudah hilang dari CSS', () => {
    expect(css.toLowerCase()).not.toContain('#1d1d1d');
    expect(css.toLowerCase()).not.toContain('#c82924');
    expect(css.toLowerCase()).not.toContain('#f3f1e9');
  });
});
