/** Backup & restore struktur server Discord. */

export const MAX_SNAPSHOTS_PER_GUILD = 5;
export const SNAPSHOT_VERSION = 1;

export interface SnapshotOverwrite {
  id: string;
  type: 0 | 1;
  allow: string;
  deny: string;
}

export interface SnapshotRole {
  id: string;
  name: string;
  color: number;
  hoist: boolean;
  position: number;
  permissions: string;
  mentionable: boolean;
  managed: boolean;
}

export interface SnapshotCategory {
  id: string;
  name: string;
  position: number;
  permissionOverwrites: SnapshotOverwrite[];
}

export interface SnapshotChannel {
  id: string;
  type: number;
  name: string;
  topic: string | null;
  position: number;
  parentId: string | null;
  nsfw: boolean;
  rateLimitPerUser: number;
  permissionOverwrites: SnapshotOverwrite[];
}

export interface SnapshotEmoji {
  id: string;
  name: string;
  animated: boolean;
  roles: string[];
  url: string;
}

export interface SnapshotSticker {
  id: string;
  name: string;
  description: string;
  tags: string;
  formatType: number;
  url: string;
}

export interface SnapshotGuild {
  name: string;
  icon: string | null;
  verificationLevel: number;
  defaultMessageNotifications: number;
  explicitContentFilter: number;
  afkChannelId: string | null;
  afkTimeout: number;
  systemChannelId: string | null;
  rulesChannelId: string | null;
  publicUpdatesChannelId: string | null;
}

export interface ServerSnapshot {
  version: number;
  createdAt: string;
  guild: SnapshotGuild;
  roles: SnapshotRole[];
  categories: SnapshotCategory[];
  channels: SnapshotChannel[];
  emojis: SnapshotEmoji[];
  stickers: SnapshotSticker[];
}

export interface BackupRecord {
  id: number;
  guildId: string;
  name: string | null;
  createdBy: string;
  createdAt: Date;
  data: ServerSnapshot;
}

export interface BackupRestoreResult {
  rolesCreated: number;
  categoriesCreated: number;
  channelsCreated: number;
  emojisCreated: number;
  stickersCreated: number;
  failed: string[];
}