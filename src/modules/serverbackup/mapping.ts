import { ChannelType, type Guild, type GuildChannel } from 'discord.js';
import { SNAPSHOT_VERSION } from './types.js';
import type {
  ServerSnapshot,
  SnapshotChannel,
  SnapshotEmoji,
  SnapshotOverwrite,
  SnapshotRole,
  SnapshotSticker,
} from './types.js';

function overwritesOf(channel: GuildChannel): SnapshotOverwrite[] {
  if (!('permissionOverwrites' in channel)) return [];
  const manager = (channel as { permissionOverwrites: { cache: Map<string, { id: string; type: number; allow: { bitfield: bigint }; deny: { bitfield: bigint } }> } }).permissionOverwrites;
  return [...manager.cache.values()].map((o) => ({
    id: o.id,
    type: o.type as 0 | 1,
    allow: o.allow.bitfield.toString(),
    deny: o.deny.bitfield.toString(),
  }));
}

export async function buildSnapshot(guild: Guild): Promise<ServerSnapshot> {
  const roles: SnapshotRole[] = guild.roles.cache
    .filter((r) => !r.managed && r.id !== guild.id)
    .map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      hoist: r.hoist,
      position: r.position,
      permissions: r.permissions.bitfield.toString(),
      mentionable: r.mentionable,
      managed: r.managed,
    }))
    .sort((a, b) => a.position - b.position);

  const categories = guild.channels.cache
    .filter((c) => c.type === ChannelType.GuildCategory)
    .map((c) => ({
      id: c.id,
      name: c.name,
      position: c.position,
      permissionOverwrites: overwritesOf(c as GuildChannel),
    }))
    .sort((a, b) => a.position - b.position);

  const channels: SnapshotChannel[] = guild.channels.cache
    .filter((c) => c.type !== ChannelType.GuildCategory)
    .map((c) => {
      const ch = c as GuildChannel & {
        topic?: string | null;
        nsfw?: boolean;
        rateLimitPerUser?: number;
        parentId?: string | null;
      };
      return {
        id: ch.id,
        type: ch.type,
        name: ch.name,
        topic: ch.topic ?? null,
        position: ch.position,
        parentId: ch.parentId ?? null,
        nsfw: Boolean(ch.nsfw),
        rateLimitPerUser: ch.rateLimitPerUser ?? 0,
        permissionOverwrites: overwritesOf(ch),
      };
    })
    .sort((a, b) => a.position - b.position);

  const emojis: SnapshotEmoji[] = guild.emojis.cache.map((e) => ({
    id: e.id,
    name: e.name ?? '',
    animated: e.animated,
    roles: [...e.roles.cache.keys()],
    url: e.url,
  }));

  const stickers: SnapshotSticker[] = guild.stickers.cache.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description ?? '',
    tags: s.tags ?? '',
    formatType: s.format,
    url: s.url,
  }));

  return {
    version: SNAPSHOT_VERSION,
    createdAt: new Date().toISOString(),
    guild: {
      name: guild.name,
      icon: guild.iconURL(),
      verificationLevel: guild.verificationLevel,
      defaultMessageNotifications: guild.defaultMessageNotifications,
      explicitContentFilter: guild.explicitContentFilter,
      afkChannelId: guild.afkChannelId,
      afkTimeout: guild.afkTimeout,
      systemChannelId: guild.systemChannelId,
      rulesChannelId: guild.rulesChannelId,
      publicUpdatesChannelId: guild.publicUpdatesChannelId,
    },
    roles,
    categories,
    channels,
    emojis,
    stickers,
  };
}