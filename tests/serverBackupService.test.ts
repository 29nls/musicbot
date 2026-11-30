import { describe, expect, it, vi } from 'vitest';
import { Collection } from 'discord.js';
import type { Guild } from 'discord.js';
import { ServerBackupService } from '../src/modules/serverbackup/service.js';
import type { ServerBackupRepository } from '../src/modules/serverbackup/repository.js';
import { MAX_SNAPSHOTS_PER_GUILD, SNAPSHOT_VERSION } from '../src/modules/serverbackup/types.js';
import type { BackupRecord, ServerSnapshot } from '../src/modules/serverbackup/types.js';
import { BackupValidationError } from '../src/modules/serverbackup/validation.js';

function snap(): ServerSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    createdAt: '2026-11-23T00:00:00.000Z',
    guild: {
      name: 'G',
      icon: null,
      verificationLevel: 0,
      defaultMessageNotifications: 0,
      explicitContentFilter: 0,
      afkChannelId: null,
      afkTimeout: 300,
      systemChannelId: null,
      rulesChannelId: null,
      publicUpdatesChannelId: null,
    },
    roles: [],
    categories: [],
    channels: [],
    emojis: [],
    stickers: [],
  };
}

function rec(over: Partial<BackupRecord> = {}): BackupRecord {
  return { id: 1, guildId: 'g1', name: null, createdBy: 'u1', createdAt: new Date(0), data: snap(), ...over };
}

function mockRepo(over: Partial<ServerBackupRepository> = {}): ServerBackupRepository {
  const base: ServerBackupRepository = {
    create: vi.fn(async (input) => rec({ guildId: input.guildId, name: input.name, createdBy: input.createdBy, data: input.data })),
    listByGuild: vi.fn(async () => []),
    findById: vi.fn(async () => null),
    delete: vi.fn(async () => {}),
    countByGuild: vi.fn(async () => 0),
    deleteOldest: vi.fn(async () => {}),
  };
  return Object.assign(base, over);
}

function fakeGuild(over: Record<string, unknown> = {}): Guild {
  return {
    id: 'g1',
    name: 'G',
    iconURL: () => null,
    verificationLevel: 0,
    defaultMessageNotifications: 0,
    explicitContentFilter: 0,
    afkChannelId: null,
    afkTimeout: 300,
    systemChannelId: null,
    rulesChannelId: null,
    publicUpdatesChannelId: null,
    roles: { cache: new Collection([['g1', { id: 'g1', managed: false }]]) },
    channels: { cache: new Collection() },
    emojis: { cache: new Collection() },
    stickers: { cache: new Collection() },
    ...over,
  } as unknown as Guild;
}

describe('ServerBackupService', () => {
  describe('create', () => {
    it('menolak nama terlalu panjang tanpa memanggil repo', async () => {
      const repo = mockRepo();
      const svc = new ServerBackupService(repo);
      await expect(svc.create(fakeGuild(), 'u1', 'a'.repeat(61))).rejects.toBeInstanceOf(BackupValidationError);
      expect(repo.create).not.toHaveBeenCalled();
      expect(repo.deleteOldest).not.toHaveBeenCalled();
    });

    it('menyimpan snapshot lalu enforce retensi', async () => {
      const repo = mockRepo();
      const svc = new ServerBackupService(repo);
      const out = await svc.create(fakeGuild(), 'u1', '  nama  ');
      expect(repo.create).toHaveBeenCalledOnce();
      const arg = (repo.create as ReturnType<typeof vi.fn>).mock.calls[0]![0];
      expect(arg.guildId).toBe('g1');
      expect(arg.name).toBe('nama');
      expect(arg.createdBy).toBe('u1');
      expect(arg.data.version).toBe(SNAPSHOT_VERSION);
      expect(repo.deleteOldest).toHaveBeenCalledWith('g1', MAX_SNAPSHOTS_PER_GUILD);
      expect(out.id).toBe(1);
    });

    it('nama whitespace jadi null', async () => {
      const repo = mockRepo();
      const svc = new ServerBackupService(repo);
      await svc.create(fakeGuild(), 'u1', '   ');
      const arg = (repo.create as ReturnType<typeof vi.fn>).mock.calls[0]![0];
      expect(arg.name).toBeNull();
    });
  });

  describe('list / get', () => {
    it('delegasi ke repo', async () => {
      const repo = mockRepo({
        listByGuild: vi.fn(async () => [rec({ id: 3 })]),
        findById: vi.fn(async (id: number) => rec({ id })),
      });
      const svc = new ServerBackupService(repo);
      expect((await svc.list('g1')).map((r) => r.id)).toEqual([3]);
      expect((await svc.get(9))?.id).toBe(9);
      expect(await svc.get(10)).not.toBeNull();
    });
  });

  describe('remove', () => {
    it('tolak backup guild lain', async () => {
      const repo = mockRepo({ findById: vi.fn(async () => rec({ id: 1, guildId: 'other' })) });
      const svc = new ServerBackupService(repo);
      await expect(svc.remove(1, 'g1')).rejects.toBeInstanceOf(BackupValidationError);
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('tolak backup tidak ada', async () => {
      const repo = mockRepo({ findById: vi.fn(async () => null) });
      const svc = new ServerBackupService(repo);
      await expect(svc.remove(1, 'g1')).rejects.toBeInstanceOf(BackupValidationError);
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('hapus backup milik guild', async () => {
      const repo = mockRepo({ findById: vi.fn(async () => rec({ id: 4, guildId: 'g1' })) });
      const svc = new ServerBackupService(repo);
      await svc.remove(4, 'g1');
      expect(repo.delete).toHaveBeenCalledWith(4);
    });
  });
});
