import type { Guild } from 'discord.js';
import type { ServerBackupRepository } from './repository.js';
import { buildSnapshot, restoreSnapshot } from './mapping.js';
import { MAX_SNAPSHOTS_PER_GUILD } from './types.js';
import type { BackupRecord, BackupRestoreResult, ServerSnapshot } from './types.js';
import { BackupValidationError, validateName } from './validation.js';

export class ServerBackupService {
  constructor(private readonly repo: ServerBackupRepository) {}

  async create(
    guild: Guild,
    userId: string,
    name: string | null = null,
  ): Promise<BackupRecord> {
    const err = validateName(name);
    if (err) throw new BackupValidationError(err);
    const snapshot = await buildSnapshot(guild);
    const record = await this.repo.create({
      guildId: guild.id,
      name: name?.trim() || null,
      createdBy: userId,
      data: snapshot,
    });
    await this.repo.deleteOldest(guild.id, MAX_SNAPSHOTS_PER_GUILD);
    return record;
  }

  async list(guildId: string): Promise<BackupRecord[]> {
    return this.repo.listByGuild(guildId);
  }

  async get(id: number): Promise<BackupRecord | null> {
    return this.repo.findById(id);
  }

  async remove(id: number, guildId: string): Promise<void> {
    const record = await this.repo.findById(id);
    if (!record || record.guildId !== guildId) {
      throw new BackupValidationError('backup.err.notFound');
    }
    await this.repo.delete(id);
  }

  async restore(
    guild: Guild,
    source: number | ServerSnapshot,
  ): Promise<BackupRestoreResult> {
    let snapshot: ServerSnapshot;
    if (typeof source === 'number') {
      const record = await this.repo.findById(source);
      if (!record || record.guildId !== guild.id) {
        throw new BackupValidationError('backup.err.notFound');
      }
      snapshot = record.data;
    } else {
      snapshot = source;
    }
    return restoreSnapshot(guild, snapshot);
  }

  exportJson(record: BackupRecord): string {
    return JSON.stringify(record.data, null, 2);
  }
}