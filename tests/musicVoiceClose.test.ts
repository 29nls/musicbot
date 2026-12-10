import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Client } from 'discord.js';
import { MusicService, type MusicNodeOptions } from '../src/modules/music/index.js';
import { SharedMusicState } from '../src/modules/music/sharedState.js';
import { planStay } from '../src/modules/music/stay.js';
import { MemoryKeyValueStore } from '../src/services/kvStore.js';
import type { GuildConfig } from '../src/modules/config/index.js';

/**
 * Voice yang ditutup Discord harus benar-benar dilepas.
 *
 * Sebelum perbaikan, `handleVoiceClosed` hanya menghapus `currents`. Entry
 * `connections` tetap hidup dengan `channelId` lama, sehingga `planStay`
 * mengembalikan `stay` dan `/247 join` melaporkan "sudah di sana" tanpa audio.
 */

const GUILD = 'guild-voice-close';
const CHANNEL = 'channel-voice-close';

function fakeClient(): Client {
  return {
    options: { intents: [] },
    on: () => undefined,
    once: () => undefined,
    emit: () => true,
    ws: { ping: 0 },
    // Dipakai `shardIdFor()` saat rejoin voice.
    guilds: { cache: new Map<string, { shardId: number }>() },
  } as unknown as Client;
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
  connections: Map<string, { channelId: string | null; state: number }>;
  joinVoiceChannel: (options: { guildId: string; channelId: string; shardId: number }) => Promise<unknown>;
  leaveVoiceChannel: (guildId: string) => Promise<unknown>;
}

const config = {
  defaultVolume: 100,
  idleTimeoutSec: 0,
  stayChannelId: CHANNEL,
  modules: { music: true },
} as unknown as GuildConfig;

function buildService(): {
  service: MusicService;
  manager: ManagerLike;
  joins: string[];
  shards: number[];
} {
  const nodes: MusicNodeOptions[] = [{ host: 'lava', port: 2333, password: 'rahasia' }];
  const service = new MusicService(fakeClient(), {
    getConfig: async () => config,
    nodes,
    maxQueueSize: 10,
    sharedState: new SharedMusicState({ capacity: 10, store: new MemoryKeyValueStore() }),
  });

  const manager = (service as unknown as { manager: ManagerLike }).manager;
  const joins: string[] = [];
  const shards: number[] = [];

  // Lavalink palsu "siap": reconnect otomatis sengaja berdiam selama
  // `isConnected` false, dan tes ini menguji perilaku voice, bukan node.
  (manager as unknown as { getIdealNode: () => unknown }).getIdealNode = () => ({ name: 'lava' });

  manager.joinVoiceChannel = async (options) => {
    shards.push(options.shardId);
    const player = new FakePlayer(options.guildId);
    manager.players.set(options.guildId, player);
    // State CONNECTED (1) sama seperti Shoukaku setelah handshake selesai.
    manager.connections.set(options.guildId, { channelId: options.channelId, state: 1 });
    joins.push(options.channelId);
    return player;
  };
  manager.leaveVoiceChannel = async (guildId) => {
    manager.players.delete(guildId);
    manager.connections.delete(guildId);
  };

  return { service, manager, joins, shards };
}

/** Cache guild minimal supaya `shardIdFor()` bisa menemukan shard guild. */
function fakeClientGuilds(service: MusicService, guildId: string, shardId: number): void {
  const client = (service as unknown as { client: { guilds: { cache: Map<string, unknown> } } }).client;
  client.guilds.cache.set(guildId, { shardId });
}

describe('voice ditutup Discord', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('melepas player dan connection, dan planStay menjadi join lagi', async () => {
    const { service, manager } = buildService();
    await service.joinStayChannel(GUILD, CHANNEL, 0);

    expect(manager.connections.has(GUILD)).toBe(true);
    expect(manager.players.has(GUILD)).toBe(true);

    const player = manager.players.get(GUILD) as FakePlayer;
    player.emit('closed', { code: 4006, reason: 'Session is no longer valid' });
    await vi.advanceTimersByTimeAsync(10);

    expect(manager.connections.has(GUILD)).toBe(false);
    expect(manager.players.has(GUILD)).toBe(false);
    expect(service.botVoiceChannelId(GUILD)).toBeNull();
    expect(service.hasLiveSession(GUILD, CHANNEL)).toBe(false);

    const plan = planStay({
      configuredChannelId: CHANNEL,
      currentChannelId: service.botVoiceChannelId(GUILD),
      moduleEnabled: true,
      lavalinkConnected: true,
      isPlaying: service.isPlaying(GUILD),
    });
    expect(plan.action).toBe('join');
  });

  it('menyambung ulang otomatis setelah 4006, dengan jeda backoff', async () => {
    const { service, manager, joins } = buildService();
    await service.joinStayChannel(GUILD, CHANNEL, 0);
    expect(joins).toHaveLength(1);

    const player = manager.players.get(GUILD) as FakePlayer;
    player.emit('closed', { code: 4006, reason: 'Session is no longer valid' });
    await vi.advanceTimersByTimeAsync(10);

    // Belum waktunya: backoff pertama 2 detik.
    expect(joins).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(2_500);
    expect(joins).toHaveLength(2);
    expect(joins[1]).toBe(CHANNEL);
    expect(service.hasLiveSession(GUILD, CHANNEL)).toBe(true);
  });

  it('tidak menyambung ulang untuk 4014 (privileged intent hilang)', async () => {
    const { service, manager, joins } = buildService();
    await service.joinStayChannel(GUILD, CHANNEL, 0);

    const player = manager.players.get(GUILD) as FakePlayer;
    player.emit('closed', { code: 4014, reason: 'Disconnected: Used disallowed intents' });
    await vi.advanceTimersByTimeAsync(10);

    // State lokal tetap dibersihkan, tapi tidak ada join otomatis: intent
    // hilang adalah masalah konfigurasi, bukan gangguan sementara.
    expect(manager.connections.has(GUILD)).toBe(false);
    expect(joins).toHaveLength(1);
  });

  it('backoff memanjang saat rejoin berulang gagal', async () => {
    const { service, manager, joins } = buildService();
    await service.joinStayChannel(GUILD, CHANNEL, 0);

    // Setelah jendela close pertama, setiap join melempar sampai dihitung manual.
    const attempts: number[] = [];
    manager.joinVoiceChannel = async () => {
      attempts.push(Date.now());
      throw new Error('voice tidak tersedia');
    };

    const player = manager.players.get(GUILD) as FakePlayer;
    player.emit('closed', { code: 4006, reason: 'Session is no longer valid' });
    await vi.advanceTimersByTimeAsync(60_000);

    expect(joins).toHaveLength(1);
    // Percobaan 1 di 2 dtk, 2 di 4 dtk, 3 di 8 dtk, 4 di 16 dtk, 5 di 32 dtk:
    // dalam 60 detik tidak boleh lebih dari 6 percobaan (backoff, bukan spam).
    expect(attempts.length).toBeGreaterThan(1);
    expect(attempts.length).toBeLessThanOrEqual(6);
  });

  it('tidak melaporkan sesi hidup kalau connection hanya sisa cache', async () => {
    const { service, manager } = buildService();
    await service.joinStayChannel(GUILD, CHANNEL, 0);

    // Keadaan sebelum perbaikan: connection tersisa, state sudah DISCONNECTED (3).
    manager.connections.set(GUILD, { channelId: CHANNEL, state: 3 });

    expect(service.botVoiceChannelId(GUILD)).toBe(CHANNEL);
    expect(service.hasLiveSession(GUILD, CHANNEL)).toBe(false);
  });

  it('tidak melaporkan sesi hidup kalau channelId sudah null meski state CONNECTED', async () => {
    const { service, manager } = buildService();
    await service.joinStayChannel(GUILD, CHANNEL, 0);

    // Shoukaku menurunkan state saat menerima VOICE_STATE_UPDATE dengan
    // channel_id null, tetapi close code 4006 bisa datang lebih dulu. Kombinasi
    // "state masih CONNECTED, channelId sudah null" tidak boleh dianggap sesi
    // hidup: tidak ada channel tujuan untuk memutar audio.
    manager.connections.set(GUILD, { channelId: null, state: 1 });

    expect(service.botVoiceChannelId(GUILD)).toBeNull();
    expect(service.hasLiveSession(GUILD)).toBe(false);
    expect(service.hasLiveSession(GUILD, CHANNEL)).toBe(false);
  });

  it('rejoin memakai shard milik guild, bukan shard 0', async () => {
    const { service, manager, joins, shards } = buildService();
    // Guild di shard 3: bot banyak shard, dan rejoin yang mengirim packet ke
    // shard 0 akan gagal diam-diam.
    fakeClientGuilds(service, GUILD, 3);

    await service.joinStayChannel(GUILD, CHANNEL, 3);
    expect(shards).toEqual([3]);

    const player = manager.players.get(GUILD) as FakePlayer;
    player.emit('closed', { code: 4006, reason: 'Session is no longer valid' });
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(2_500);

    expect(joins).toHaveLength(2);
    // Percobaan rejoin harus memakai shard 3 lagi, bukan 0.
    expect(shards).toEqual([3, 3]);
  });
});
