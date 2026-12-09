import { describe, expect, it, vi } from 'vitest';
import { exchangeCode } from '../lib/discord.js';

/**
 * Penukaran kode OAuth harus bertahan terhadap satu kegagalan DNS.
 *
 * `fetch` di Node membungkus `EAI_AGAIN` sebagai `TypeError: fetch failed`
 * dengan `cause.code`. `@discordjs/rest` tidak dipakai di dashboard, jadi
 * retry-nya ada di `dashboard/lib/discord.ts` dan harus terbukti di sini.
 */

function fetchFailed(code: string): TypeError {
  const error = new TypeError('fetch failed');
  (error as unknown as { cause: unknown }).cause = Object.assign(new Error(code), { code });
  return error;
}

const TOKEN_RESPONSE = {
  access_token: 'token',
  token_type: 'Bearer',
  expires_in: 604800,
  refresh_token: 'refresh',
  scope: 'identify',
};

describe('exchangeCode dan retry DNS', () => {
  it('mencoba ulang sekali setelah EAI_AGAIN dan tetap berhasil', async () => {
    let calls = 0;
    const fakeFetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw fetchFailed('EAI_AGAIN');
      return new Response(JSON.stringify(TOKEN_RESPONSE), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', fakeFetch);
    const token = await exchangeCode({
      clientId: 'id',
      clientSecret: 'secret',
      redirectUri: 'https://example.test/callback',
      code: 'kode',
      codeVerifier: 'verifier',
    });

    expect(token.access_token).toBe('token');
    expect(fakeFetch).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('tidak mencoba ulang untuk error yang bukan DNS', async () => {
    const fakeFetch = vi.fn(async () => {
      throw fetchFailed('CERT_HAS_EXPIRED');
    });

    vi.stubGlobal('fetch', fakeFetch);
    await expect(
      exchangeCode({
        clientId: 'id',
        clientSecret: 'secret',
        redirectUri: 'https://example.test/callback',
        code: 'kode',
        codeVerifier: 'verifier',
      }),
    ).rejects.toThrow('fetch failed');
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
