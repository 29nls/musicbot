import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Client } from 'discord.js';
import {
  MusicService,
  PlayerOwnership,
  type MusicNodeOptions,
} from '../src/modules/music/index.js';
import { foundTracks } from '../src/modules/music/selection.js';
import { SharedMusicState } from '../src/modules/music/sharedState.js';
import { MemoryKeyValueStore, setKeyValueStore } from '../src/services/kvStore.js';
import type { GuildConfig } from '../src/modules/config/index.js';

/**
 * Lease yang hilang harus melepas player lokal, bukan hanya meninggalkan catatan.
 *
 * Sebelumnya proses lama tetap memutar lagu, memajukan antrean bersama, dan
 * menulis snapshot untuk guild yang sudah dipegang proses lain — persis keadaan
 * yang dijaga lease §5.3.
 */

const GUILD = 'guild-lease';
const CHANNEL = 'channel-lease';

function fakeClient(): Client {
  return {
    options: { intents: [] },
    on: () => undefined,
    once: () => undefined,
    emit: () => true,
    ws: { ping: 0 },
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
  connections: Map<string, { channelId: string | null }>;
  joinVoiceChannel: (options: { guildId: string; channelId: string; shardId: number }) => Promise<unknown>;
  leaveVoiceChannel: (guildId: string) => Promise<unknown>;
}

function buildService(ownership: PlayerOwnership): MusicService {
  const nodes: MusicNodeOptions[] = [{ host: 'lava', port: 2333, password: 'rahasia' }];
  const config = {
    defaultVolume: 100,
    idleTimeoutSec: 0,
    stayChannelId: null,
    modules: { music: true },
  } as unknown as GuildConfig;

  const service = new MusicService(fakeClient(), {
    getConfig: async () => config,
    nodes,
    maxQueueSize: 10,
    ownership,
    sharedState: new SharedMusicState({ capacity: 10, store: new MemoryKeyValueStore() }),
  });

  const manager = (service as unknown as { manager: ManagerLike }).manager;
  manager.joinVoiceChannel = async (options) => {
    const player = new FakePlayer(options.guildId);
    manager.players.set(options.guildId, player);
    manager.connections.set(options.guildId, { channelId: options.channelId });
    return player;
  };
  manager.leaveVoiceChannel = async (guildId) => {
    manager.players.delete(guildId);
    manager.connections.delete(guildId);
  };

  return service;
}

describe('lease hilang di tengah pemutaran', () => {
  it('renewOwnership melepas player lokal saat lease diambil proses lain', async () => {
    const shared = new MemoryKeyValueStore();
    setKeyValueStore({ store: shared, driver: 'memory' });

    const mine = new PlayerOwnership(shared, 'proses-a');
    const theirs = new PlayerOwnership(shared, 'proses-b');
    const service = buildService(mine);

    service.resolve = async () => foundTracks([{ encoded: 'a', info: { title: 'A', author: 'x', length: 1_000, isStream: false } }] as never);
    await service.play({ guildId: GUILD, query: 'q', voiceChannelId: CHANNEL, shardId: 0, requesterId: 'u' });
    expect(service.isPlaying(GUILD)).toBe(true);

    // Proses lain mengambil alih lease (lease kita kedaluwarsa / dihapus).
    await shared.delete('harmony:player-owner:' + GUILD);
    expect(await theirs.claim(GUILD)).toBe('acquired');

    // Heartbeat perpanjangan melihat lease asing dan membersihkan guild lokal.
    await (service as unknown as { renewOwnership: () => Promise<void> }).renewOwnership();

    const manager = (service as unknown as { manager: ManagerLike }).manager;
    expect(service.isPlaying(GUILD)).toBe(false);
    expect(manager.players.has(GUILD)).toBe(false);
    expect(manager.connections.has(GUILD)).toBe(false);
  });

  it('renewOwnership memperpanjang lease sendiri tanpa melepas player', async () => {
    const shared = new MemoryKeyValueStore();
    setKeyValueStore({ store: shared, driver: 'memory' });

    const mine = new PlayerOwnership(shared, 'proses-a');
    const service = buildService(mine);

    service.resolve = async () => foundTracks([{ encoded: 'a', info: { title: 'A', author: 'x', length: 1_000, isStream: false } }] as never);
    await service.play({ guildId: GUILD, query: 'q', voiceChannelId: CHANNEL, shardId: 0, requesterId: 'u' });

    await (service as unknown as { renewOwnership: () => Promise<void> }).renewOwnership();

    expect(service.isPlaying(GUILD)).toBe(true);
    expect(await mine.ownerOf(GUILD)).toBe('proses-a');
  });
});
