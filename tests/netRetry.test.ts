import { describe, expect, it, vi } from 'vitest';
import { fetchWithDnsRetry, isTransientNetworkError, networkErrorCode } from '../src/utils/net.js';

/**
 * Retry DNS sementara harus sempit.
 *
 * Resolver lossy bisa menghilangkan satu paket resolusi; satu percobaan ulang
 * menutup hampir semuanya. Yang berbahaya adalah retry yang tidak dibatasi:
 * setiap percobaan tambahan menambah waktu tunggu pemanggil yang punya tenggat
 * (interaksi Discord: 3 detik).
 */

/** Error berbentuk `TypeError: fetch failed` dengan kode di `cause`. */
function fetchFailed(code: string): TypeError {
  const error = new TypeError('fetch failed');
  (error as unknown as { cause: unknown }).cause = Object.assign(new Error(code), { code });
  return error;
}

describe('networkErrorCode', () => {
  it('membaca kode dari rantai cause', () => {
    expect(networkErrorCode(fetchFailed('EAI_AGAIN'))).toBe('EAI_AGAIN');
    expect(networkErrorCode({ code: 'ECONNREFUSED' })).toBe('ECONNREFUSED');
    expect(networkErrorCode(new Error('biasa'))).toBeNull();
    expect(networkErrorCode(null)).toBeNull();
  });
});

describe('isTransientNetworkError', () => {
  it('hanya menerima kegagalan DNS/jaringan yang sementara', () => {
    expect(isTransientNetworkError(fetchFailed('EAI_AGAIN'))).toBe(true);
    expect(isTransientNetworkError(fetchFailed('ENOTFOUND'))).toBe(true);
    expect(isTransientNetworkError(fetchFailed('CERT_HAS_EXPIRED'))).toBe(false);

    const abort = new Error('dibatalkan');
    abort.name = 'AbortError';
    expect(isTransientNetworkError(abort)).toBe(false);
  });
});

describe('fetchWithDnsRetry', () => {
  it('mencoba ulang sekali setelah EAI_AGAIN lalu berhasil', async () => {
    let calls = 0;
    const fakeFetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw fetchFailed('EAI_AGAIN');
      return new Response('ok');
    });

    vi.stubGlobal('fetch', fakeFetch);
    const response = await fetchWithDnsRetry('https://discord.com/api/v10', {}, { delayMs: 1 });

    expect(response.ok).toBe(true);
    expect(fakeFetch).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('tidak mencoba ulang untuk error non-jaringan', async () => {
    const fakeFetch = vi.fn(async () => {
      throw fetchFailed('CERT_HAS_EXPIRED');
    });

    vi.stubGlobal('fetch', fakeFetch);
    await expect(
      fetchWithDnsRetry('https://discord.com/api/v10', {}, { delayMs: 1 }),
    ).rejects.toThrow('fetch failed');
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('berhenti setelah batas percobaan, tidak mengulang selamanya', async () => {
    const fakeFetch = vi.fn(async () => {
      throw fetchFailed('EAI_AGAIN');
    });

    vi.stubGlobal('fetch', fakeFetch);
    await expect(
      fetchWithDnsRetry('https://discord.com/api/v10', {}, { attempts: 2, delayMs: 1 }),
    ).rejects.toThrow('fetch failed');
    expect(fakeFetch).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
