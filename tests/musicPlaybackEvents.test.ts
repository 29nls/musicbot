import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Client } from 'discord.js';
import type { TrackEndEvent } from 'shoukaku';
import {
  MusicService,
  type MusicNodeOptions,
} from '../src/modules/music/index.js';
import { foundTracks, type SearchOutcome } from '../src/modules/music/selection.js';
import { SharedMusicState } from '../src/modules/music/sharedState.js';
import type { RawTrack, TrackInfo } from '../src/modules/music/types.js';
import type { GuildConfig } from '../src/modules/config/index.js';
import { MemoryKeyValueStore } from '../src/services/kvStore.js';
import { toTrackInfo } from '../src/modules/music/track.js';

/**
 * Event pemutar: jalur yang memajukan antrean hanya berjalan lewat `end`.
 *
 * Di tes lain `fakePlayer.on` adalah no-op, jadi seluruh `handleTrackEnd`
 * (perlindungan `replaced`, progres antrean, rilis lampiran) tidak pernah
 * dijalankan. Di sini player adalah `EventEmitter` sungguhan supaya event itu
 * bisa dikirim seperti dari Lavalink.
 */

const GUILD = 'guild-events';
const CHANNEL = 'channel-1';
const USER = 'user-1';

function fakeClient(): Client {
  return {
    options: { intents: [] },
    on: () => undefined,
    once: () => undefined,
    emit: () => true,
    ws: { ping: 0 },
  } as unknown as Client;
}

function rawTrack(id: number): RawTrack {
  return {
    encoded: `encoded-${id}`,
    info: {
      identifier: `id-${id}`,
      isSeekable: true,
      author: 'Penyanyi',
      length: 180_000,
      isStream: false,
      position: 0,
      title: `Lagu ${id}`,
      uri: `https://example.test/watch?v=${id}`,
      artworkUrl: null,
    },
    pluginInfo: {},
    userData: {},
  } as unknown as RawTrack;
}

class FakePlayer extends EventEmitter {
  guildId: string;
  volume = 100;
  paused = false;
  position = 0;
  playTrack = vi.fn(async () => undefined);
  stopTrack = vi.fn(async () => undefined);
  setGlobalVolume = vi.fn(async () => undefined);
  setFilters = vi.fn(async () => undefined);
  destroy = vi.fn(async () => undefined);

  constructor(guildId: string) {
    super();
    this.guildId = guildId;
  }
}

interface ManagerLike {
  players: Map<string, unknown>;
  connections: Map<string, { channelId: string | null }>;
  joinVoiceChannel: (options: { guildId: string; channelId: string; shardId: number }) => Promise<unknown>;
  leaveVoiceChannel: (guildId: string) => Promise<unknown>;
}

function trackInfo(id: number): TrackInfo {
  return toTrackInfo(rawTrack(id), USER);
}

function buildService(
  onVoiceStatus?: (event: { guildId: string; channelId: string; status: string | null }) => void,
): { service: MusicService; store: SharedMusicState } {
  const nodes: MusicNodeOptions[] = [{ host: 'lava', port: 2333, password: 'rahasia' }];
  const config = {
    defaultVolume: 100,
    idleTimeoutSec: 0,
    stayChannelId: null,
    modules: { music: true },
  } as unknown as GuildConfig;
  // State bersama eksplisit per tes: modul memakai store proses secara default,
  // dan tes di file yang sama tidak boleh saling mewarisi antrean.
  const store = new SharedMusicState({ capacity: 10, store: new MemoryKeyValueStore() });

  const service = new MusicService(fakeClient(), {
    getConfig: async () => config,
    nodes,
    maxQueueSize: 10,
    sharedState: store,
    onVoiceStatus,
  });

  return { service, store };
}

function stubVoice(service: MusicService): FakePlayer[] {
  const manager = (service as unknown as { manager: ManagerLike }).manager;
  const created: FakePlayer[] = [];

  manager.joinVoiceChannel = async (options) => {
    const player = new FakePlayer(options.guildId);
    manager.players.set(options.guildId, player);
    manager.connections.set(options.guildId, { channelId: options.channelId });
    created.push(player);
    return player;
  };
  manager.leaveVoiceChannel = async (guildId) => {
    manager.players.delete(guildId);
    manager.connections.delete(guildId);
  };

  return created;
}

function endEvent(encoded: string, reason: TrackEndEvent['reason']): TrackEndEvent {
  return { op: 'event', type: 'TrackEndEvent', reason, track: { encoded } } as unknown as TrackEndEvent;
}

async function startPlaying(
  service: MusicService,
  tracks: SearchOutcome,
): Promise<FakePlayer> {
  const players = stubVoice(service);
  service.resolve = async () => tracks;
  await service.play({ guildId: GUILD, query: 'apa saja', voiceChannelId: CHANNEL, shardId: 0, requesterId: USER });
  const player = players[0];
  if (!player) throw new Error('player tidak dibuat');
  return player;
}

/**
 * Tunggu pekerjaan async yang dipicu event.
 *
 * Handler `end` berjalan lewat rantai promise kunci guild lalu store; satu
 * `setImmediate` tidak selalu cukup untuk seluruh rantai itu selesai.
 */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 25));
}

describe('event pemutar memajukan antrean sekali, tepat untuk lagu yang selesai', () => {
  it('end/replaced tidak memajukan antrean', async () => {
    const service = buildService().service;
    const player = await startPlaying(service, foundTracks([rawTrack(1), rawTrack(2)]));

    player.emit('end', endEvent('encoded-1', 'replaced'));
    await flush();

    expect(player.playTrack).toHaveBeenCalledTimes(1);
    expect((await service.snapshot(GUILD)).current?.title).toBe('Lagu 1');
  });

  it('end/finished memutar lagu berikutnya tepat satu kali', async () => {
    const { service, store } = buildService();
    const first = await startPlaying(service, foundTracks([rawTrack(1)]));

    // Lagu 2 sudah ada di antrean bersama sejak sebelum lagu 1 selesai.
    await store.replace(GUILD, [trackInfo(2)]);

    first.emit('end', endEvent('encoded-1', 'finished'));
    await flush();

    expect(first.playTrack).toHaveBeenCalledTimes(2);
    expect(first.playTrack).toHaveBeenLastCalledWith({ track: { encoded: 'encoded-2' } });
    expect((await service.snapshot(GUILD)).current?.title).toBe('Lagu 2');
  });

  it('end untuk lagu lama yang sudah diganti /skip diabaikan', async () => {
    const { service, store } = buildService();
    const player = await startPlaying(service, foundTracks([rawTrack(1)]));

    // Lagu 2 dan 3 menunggu di antrean bersama sejak sebelum skip.
    await store.replace(GUILD, [trackInfo(2), trackInfo(3)]);

    // `/skip` memajukan ke lagu 2 lebih dulu.
    await service.skip(GUILD);
    expect(player.playTrack).toHaveBeenLastCalledWith({ track: { encoded: 'encoded-2' } });

    // Event `end` lagu 1 yang tertunda baru tiba: tidak boleh memotong lagu 2.
    player.emit('end', endEvent('encoded-1', 'finished'));
    await flush();

    const snap = await service.snapshot(GUILD);
    expect(snap.current?.title).toBe('Lagu 2');
    expect(snap.upcoming.map((track) => track.title)).toEqual(['Lagu 3']);
  });

  it('end/loadFailed memajukan antrean, tidak menggantung di lagu yang gagal', async () => {
    const { service, store } = buildService();
    const player = await startPlaying(service, foundTracks([rawTrack(1)]));

    await store.replace(GUILD, [trackInfo(2)]);

    player.emit('end', endEvent('encoded-1', 'loadFailed'));
    await flush();

    expect(player.playTrack).toHaveBeenLastCalledWith({ track: { encoded: 'encoded-2' } });
  });

  it('posisi membeku tanpa event end memajukan antrean (watchdog)', async () => {
    const { service, store } = buildService();
    const player = await startPlaying(service, foundTracks([rawTrack(1)]));

    await store.replace(GUILD, [trackInfo(2)]);

    // Posisi berhenti di 301.620/303.000 seperti lapangan, tanpa event apa pun.
    player.position = 301_620;
    const check = (service as unknown as { checkStalledTrack: (guildId: string) => void })
      .checkStalledTrack.bind(service);

    check(GUILD);
    await flush();

    // Baru sekali lihat: belum ada yang dimajukan.
    expect(player.playTrack).toHaveBeenCalledTimes(1);

    // Buat pembekuan terlihat melewati ambang, lalu periksa lagi.
    const watch = (service as unknown as {
      stalledPositions: Map<string, { positionMs: number; since: number; encoded: string }>;
    }).stalledPositions;
    const seen = watch.get(GUILD);
    if (!seen) throw new Error('watchdog belum mencatat posisi');
    seen.since -= 60_000;

    check(GUILD);
    await flush();

    expect(player.playTrack).toHaveBeenLastCalledWith({ track: { encoded: 'encoded-2' } });
    expect((await service.snapshot(GUILD)).current?.title).toBe('Lagu 2');
  });

  it('closed membuang state pemutar supaya /play berikutnya memutar lagu baru', async () => {
    const service = buildService().service;
    const player = await startPlaying(service, foundTracks([rawTrack(1)]));
    expect(service.isPlaying(GUILD)).toBe(true);

    player.emit('closed', { code: 4014, reason: 'missing intent' });
    await flush();
    await flush();

    expect(service.isPlaying(GUILD)).toBe(false);

    service.resolve = async () => foundTracks([rawTrack(2)]);
    const outcome = await service.play({
      guildId: GUILD,
      query: 'lagu lain',
      voiceChannelId: CHANNEL,
      shardId: 0,
      requesterId: USER,
    });
    expect(outcome.kind).toBe('added');
    expect((await service.snapshot(GUILD)).current?.title).toBe('Lagu 2');
  });

  it('melaporkan status voice saat mulai dan menghapusnya saat stop', async () => {
    const events: Array<{ guildId: string; channelId: string; status: string | null }> = [];
    const service = buildService((event) => events.push(event)).service;

    await startPlaying(service, foundTracks([rawTrack(1)]));

    expect(events.at(-1)).toEqual({
      guildId: GUILD,
      channelId: CHANNEL,
      status: 'Lagu 1 - Penyanyi',
    });

    await service.stop(GUILD);
    expect(events.at(-1)).toEqual({ guildId: GUILD, channelId: CHANNEL, status: null });
  });

  it('status voice yang gagal tidak menghentikan pemutaran', async () => {
    const service = buildService(() => {
      throw new Error('REST mati');
    }).service;

    const player = await startPlaying(service, foundTracks([rawTrack(1)]));

    expect(player.playTrack).toHaveBeenCalledTimes(1);
    expect((await service.snapshot(GUILD)).current?.title).toBe('Lagu 1');
  });

  it('dua /play bersamaan saat idle tidak menghilangkan lagu salah satunya', async () => {
    const service = buildService().service;
    stubVoice(service);
    service.resolve = async () => foundTracks([rawTrack(1)]);

    const first = service.play({
      guildId: GUILD,
      query: 'a',
      voiceChannelId: CHANNEL,
      shardId: 0,
      requesterId: USER,
    });
    const second = service.play({
      guildId: GUILD,
      query: 'b',
      voiceChannelId: CHANNEL,
      shardId: 0,
      requesterId: USER,
    });
    const [a, b] = await Promise.all([first, second]);

    // Satu lagu diputar, satu masuk antrean: tidak ada yang dilaporkan
    // "started" lalu hilang tanpa pernah terdengar.
    const started = [a, b].filter((outcome) => outcome.kind === 'added' && outcome.started);
    expect(started).toHaveLength(1);

    const snap = await service.snapshot(GUILD);
    expect(snap.current).not.toBeNull();
    expect(snap.upcoming).toHaveLength(1);
  });
});
