import { describe, expect, it, vi } from 'vitest';

// vi.mock diangkat di atas import biasa, jadi tiruan ditulis tangan tanpa
// kelas Node: tidak perlu EventEmitter/PassThrough asli, hanya API yang dipakai
// createDirectStream (pipe, on/once, destroy, killed/kill).
const h = vi.hoisted(() => {
  class FakeStream {
    destroyed = false;
    listeners: Record<string, Array<(...args: unknown[]) => void>> = {};

    on(event: string, fn: (...args: unknown[]) => void): this {
      (this.listeners[event] ??= []).push(fn);
      return this;
    }
    once(event: string, fn: (...args: unknown[]) => void): this {
      return this.on(event, fn);
    }
    removeListener(event: string, fn: (...args: unknown[]) => void): this {
      const list = this.listeners[event];
      if (list) this.listeners[event] = list.filter((x) => x !== fn);
      return this;
    }
    emit(event: string, ...args: unknown[]): void {
      for (const fn of this.listeners[event] ?? []) fn(...args);
    }
    pipe(target: unknown): unknown {
      return target;
    }
    destroy(): this {
      this.destroyed = true;
      return this;
    }
  }

  const state = {
    procs: [] as Array<FakeStream & { killed: boolean; kill: (sig?: string) => boolean }>,
    ffmpegs: [] as FakeStream[],
    encoders: [] as FakeStream[],
  };

  return { state, FakeStream };
});

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return {
    ...actual,
    spawn: () => {
      const proc = Object.assign(new h.FakeStream(), {
        stdout: new h.FakeStream(),
        stderr: new h.FakeStream(),
        killed: false,
        kill: () => {
          proc.killed = true;
          return true;
        },
      });
      h.state.procs.push(proc);
      return proc;
    },
  };
});

vi.mock('node:module', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:module')>();
  return {
    ...actual,
    // opusStream memuat prism-media lewat createRequire, yang tidak disentuh
    // vi.mock; jalur CJS itu diarahkan ke tiruan di sini.
    createRequire: () => (id: string) => {
      if (id !== 'prism-media') throw new Error(`unexpected require ${id}`);
      return {
        FFmpeg: function FFmpeg() {
          const f = new h.FakeStream();
          h.state.ffmpegs.push(f);
          return f;
        },
        opus: {
          Encoder: function Encoder() {
            const e = Object.assign(new h.FakeStream(), { setBitrate: () => e });
            h.state.encoders.push(e);
            return e;
          },
        },
      };
    },
  };
});

const { createDirectStream } = await import('../src/modules/music/stream/opusStream.js');

describe('createDirectStream stop', () => {
  it('mematikan ffmpeg dan encoder, idempoten', async () => {
    const promise = createDirectStream({ binaryPath: 'yt-dlp', url: 'https://x', firstPacketTimeoutMs: 5_000 });
    // Paket pertama tiba supaya createDirectStream resolve dengan handle.
    h.state.encoders[0]!.emit('readable');
    const handle = await promise;

    expect(handle.stop).toBeTypeOf('function');
    handle.stop();
    handle.stop();

    expect(h.state.procs[0]!.killed).toBe(true);
    expect(h.state.ffmpegs[0]!.destroyed).toBe(true);
    expect(h.state.encoders[0]!.destroyed).toBe(true);
  });
});
