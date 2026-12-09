import { setTimeout as delay } from 'node:timers/promises';

/**
 * Satu percobaan DNS gagal sementara: `getaddrinfo` tidak menjawab sama sekali.
 *
 * glibc mengembalikan `EAI_AGAIN` (libuv: `UV_EAI_AGAIN`) setelah resolver
 * menghabiskan `timeout:5 attempts:2`; `fetch` membungkusnya jadi
 * `TypeError: fetch failed` dengan `cause.code`. `ENOTFOUND`/`ETIMEOUT`/
 * `EAI_FAIL` diperlakukan sama karena sumber yang sama (resolver lossy) dan
 * retry singkat tidak mengubah hasil akhir untuk nama yang memang tidak ada.
 */
const TRANSIENT_DNS_CODES = new Set(['EAI_AGAIN', 'ENOTFOUND', 'ETIMEOUT', 'EAI_FAIL', 'ECONNRESET']);

/** Ambil kode jaringan dari rantai `cause` sebuah error. */
export function networkErrorCode(error: unknown): string | null {
  let current: unknown = error;

  for (let depth = 0; depth < 4 && current; depth += 1) {
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === 'string') return candidate.code;
    current = candidate.cause;
  }

  return null;
}

/** true kalau error berbentuk kegagalan DNS/jaringan yang layak dicoba ulang. */
export function isTransientNetworkError(error: unknown): boolean {
  const code = networkErrorCode(error);
  return code !== null && TRANSIENT_DNS_CODES.has(code);
}

export interface FetchRetryOptions {
  /** Jumlah percobaan total, termasuk yang pertama. */
  attempts?: number;
  /** Jeda antar percobaan (ms). */
  delayMs?: number;
}

/**
 * `fetch` dengan satu kali percobaan ulang untuk kegagalan DNS sementara.
 *
 * Dibatasi ketat supaya bisa dipakai di jalur yang punya tenggat: satu retry
 * sudah menutup ~95% paket resolusi yang hilang pada resolver lossy, dan retry
 * ketiga tidak membawa bot ke tempat yang lebih baik — hanya menambah waktu
 * tunggu. Percobaan hanya dibuat untuk errornya sendiri; `AbortError` dan
 * balasan HTTP tidak disentuh supaya timeout pemanggil tetap milik pemanggil.
 */
export async function fetchWithDnsRetry(
  input: string,
  init: RequestInit,
  options: FetchRetryOptions = {},
): Promise<Response> {
  const attempts = Math.max(1, options.attempts ?? 2);
  const delayMs = Math.max(0, options.delayMs ?? 200);
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetch(input, init);
    } catch (error) {
      lastError = error;
      const retryable = isTransientNetworkError(error);
      if (!retryable || attempt === attempts) throw error;
      await delay(delayMs);
    }
  }

  throw lastError;
}