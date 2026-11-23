import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import type { BackupRecord, ServerSnapshot } from './types.js';

export interface ServerBackupRepository {
  create(input: {
    guildId: string;
    name: string | null;
    createdBy: string;
    data: ServerSnapshot;
  }): Promise<BackupRecord>;
  listByGuild(guildId: string): Promise<BackupRecord[]>;
  findById(id: number): Promise<BackupRecord | null>;
  delete(id: number): Promise<void>;
  countByGuild(guildId: string): Promise<number>;
  deleteOldest(guildId: string, keep: number): Promise<void>;
}

function toRecord(row: {
  id: number;
  guildId: string;
  name: string | null;
  createdBy: string;
  createdAt: Date;
  data: unknown;
}): BackupRecord {
  return {
    id: row.id,
    guildId: row.guildId,
    name: row.name,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    data: row.data as ServerSnapshot,
  };
}

export class PrismaServerBackupRepository implements ServerBackupRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: {
    guildId: string;
    name: string | null;
    createdBy: string;
    data: ServerSnapshot;
  }): Promise<BackupRecord> {
    const row = await this.prisma.serverBackup.create({
      data: {
        guildId: input.guildId,
        name: input.name,
        createdBy: input.createdBy,
        data: input.data as unknown as Prisma.InputJsonValue,
      },
    });
    return toRecord(row);
  }

  async listByGuild(guildId: string): Promise<BackupRecord[]> {
    const rows = await this.prisma.serverBackup.findMany({
      where: { guildId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toRecord);
  }

  async findById(id: number): Promise<BackupRecord | null> {
    const row = await this.prisma.serverBackup.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async delete(id: number): Promise<void> {
    await this.prisma.serverBackup.delete({ where: { id } });
  }

  async countByGuild(guildId: string): Promise<number> {
    return this.prisma.serverBackup.count({ where: { guildId } });
  }

  async deleteOldest(guildId: string, keep: number): Promise<void> {
    const rows = await this.prisma.serverBackup.findMany({
      where: { guildId },
      orderBy: { createdAt: 'desc' },
      skip: keep,
      select: { id: true },
    });
    if (rows.length === 0) return;
    await this.prisma.serverBackup.deleteMany({
      where: { id: { in: rows.map((r) => r.id) } },
    });
  }
}