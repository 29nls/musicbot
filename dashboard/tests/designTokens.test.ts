import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

describe('token desain Santioni', () => {
  it('mendefinisikan token palet di :root', () => {
    for (const token of ['--stage', '--ink', '--accent', '--surface', '--font-display']) {
      expect(css).toContain(`${token}:`);
    }
  });

  it('tidak ada hex literal di luar blok :root', () => {
    const diLuarRoot = css.replace(/:root\s*\{[^}]*\}/s, '');
    expect(diLuarRoot).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('palet Continuance lama sudah hilang dari CSS', () => {
    expect(css.toLowerCase()).not.toContain('#f4f4f4');
    expect(css.toLowerCase()).not.toContain('#343849');
  });
});
