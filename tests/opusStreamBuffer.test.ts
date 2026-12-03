import { EventEmitter } from 'node:events';
import { stat } from 'node:fs/promises';
import { PassThrough, Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';

import { bufferToFile } from '../src/modules/music/stream/opusStream.js';

type YtProc = Parameters<typeof bufferToFile>[0];
type FakeProc = EventEmitter & { stdout: PassThrough; stderr: PassThrough };

function fakeProc(): FakeProc {
  const proc = new EventEmitter() as FakeProc;
  proc.stdout = new PassThrough();
  proc.stderr = new PassThrough();
  return proc;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 50));

// Sink menulis nama target ke disk saat 'open'; pemanggil harus menunggu itu
// sebelum mengklaim berkas ada (createWriteStream membuka secara asinkron).
function opened(sink: Writable): Promise<void> {
  return new Promise((resolve) => sink.once('open', () => resolve()));
}

const asProc = (proc: FakeProc): YtProc => proc as unknown as YtProc;

describe('bufferToFile unlink ownership', () => {
  it('exit non-zero setelah finish tidak menghapus berkas yang sudah dikembalikan', async () => {
    const proc = fakeProc();
    const sinks: Writable[] = [];
    const promise = bufferToFile(asProc(proc), 10_000, () => '', (sink) => sinks.push(sink));

    proc.stdout.end(Buffer.from('audio'));
    const target = await promise;
    expect(await exists(target)).toBe(true);

    // Race wajar: yt-dlp mengumumkan exit non-zero setelah sink finish.
    proc.emit('close', 1);
    await flush();
    expect(await exists(target)).toBe(true);

    (sinks[0] as Writable & { destroy: () => void }).destroy();
  });

  it('exit non-zero sebelum finish menghapus berkas dan reject', async () => {
    const proc = fakeProc();
    const sinks: Writable[] = [];
    const promise = bufferToFile(asProc(proc), 10_000, () => 'rusak', (sink) => sinks.push(sink));
    const sink = sinks[0] as Writable & { path?: string };
    await opened(sink);
    const target = sink.path ?? '';
    expect(target).not.toBe('');
    expect(await exists(target)).toBe(true);

    proc.emit('close', 2);
    await expect(promise).rejects.toThrow();
    await flush();
    expect(await exists(target)).toBe(false);
  });
});
