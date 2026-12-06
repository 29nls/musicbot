import { describe, expect, it, vi } from 'vitest';
import { ChannelFlagsBitField, ChannelType, Collection } from 'discord.js';
import type { Guild } from 'discord.js';
import { buildSnapshot, restoreSnapshot } from '../src/modules/serverbackup/mapping.js';
import { SNAPSHOT_VERSION } from '../src/modules/serverbackup/types.js';
import type { ServerSnapshot } from '../src/modules/serverbackup/types.js';

function snap(over: Partial<ServerSnapshot> = {}): ServerSnapshot {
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
    ...over,
  };
}

function captureGuild(over: Record<string, unknown> = {}): Guild {
  const roles = new Collection<string, unknown>([
    ['g1', { id: 'g1', managed: false }],
    ['r1', { id: 'r1', managed: false, name: 'Mod', color: 0x00ff00, hoist: true, position: 2, permissions: { bitfield: 8n }, mentionable: true }],
    ['r2', { id: 'r2', managed: true, name: 'Bot', color: 0, hoist: false, position: 3, permissions: { bitfield: 30n }, mentionable: false }],
  ]);
  const channels = new Collection<string, unknown>([
    ['c1', { id: 'c1', type: ChannelType.GuildCategory, name: 'Kat', position: 0, permissionOverwrites: { cache: new Collection([['o1', { id: 'r1', type: 0, allow: { bitfield: 3n }, deny: { bitfield: 4n } }]]) } }],
    ['c2', { id: 'c2', type: ChannelType.GuildText, name: 'umum', topic: 'hai', position: 1, parentId: 'c1', nsfw: false, rateLimitPerUser: 5, permissionOverwrites: { cache: new Collection() } }],
  ]);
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
    roles: { cache: roles },
    channels: { cache: channels },
    emojis: { cache: new Collection([['e1', { id: 'e1', name: 'pic', animated: false, roles: { cache: new Collection([['r1', {}]]) }, url: 'https://cdn/x' }]]) },
    stickers: { cache: new Collection([['s1', { id: 's1', name: 'st', description: 'd', tags: 't', format: 9800, url: 'https://cdn/s' }]]) },
    ...over,
  } as unknown as Guild;
}

describe('buildSnapshot', () => {
  it('skip role @everyone dan role managed', async () => {
    const s = await buildSnapshot(captureGuild());
    expect(s.roles.map((r) => r.id)).toEqual(['r1']);
  });

  it('pisahkan category dari channel dan bawa topic/rateLimit', async () => {
    const s = await buildSnapshot(captureGuild());
    expect(s.categories.map((c) => c.id)).toEqual(['c1']);
    expect(s.channels).toHaveLength(1);
    expect(s.channels[0]).toMatchObject({ id: 'c2', name: 'umum', topic: 'hai', parentId: 'c1', rateLimitPerUser: 5 });
  });

  it('abaikan category dan channel ber-flag ChannelObfuscated', async () => {
    const base = captureGuild();
    const channels = new Collection<string, unknown>(base.channels.cache);
    const hidden = new ChannelFlagsBitField(ChannelFlagsBitField.Flags.ChannelObfuscated);
    channels.set('hc', { id: 'hc', type: ChannelType.GuildCategory, name: '___hidden___', position: 2, flags: hidden, permissionOverwrites: { cache: new Collection() } });
    channels.set('ht', { id: 'ht', type: ChannelType.GuildText, name: '___hidden___', position: 3, parentId: 'hc', flags: hidden, permissionOverwrites: { cache: new Collection() } });
    const s = await buildSnapshot(captureGuild({ channels: { cache: channels } }));
    expect(s.categories.map((c) => c.id)).toEqual(['c1']);
    expect(s.channels.map((c) => c.id)).toEqual(['c2']);
  });

  it('simpan emoji dan sticker', async () => {
    const s = await buildSnapshot(captureGuild());
    expect(s.emojis[0]).toMatchObject({ id: 'e1', name: 'pic', roles: ['r1'], url: 'https://cdn/x' });
    expect(s.stickers[0]).toMatchObject({ id: 's1', name: 'st', formatType: 9800 });
    expect(s.version).toBe(SNAPSHOT_VERSION);
  });
});

function restoreGuild(over: Record<string, unknown> = {}) {
  const created: { roles: unknown[]; channels: unknown[]; emojis: unknown[]; stickers: unknown[] } = { roles: [], channels: [], emojis: [], stickers: [] };
  const guild = {
    id: 'new',
    roles: { create: vi.fn(async (o: unknown) => { created.roles.push(o); return { id: `nr${created.roles.length}` }; }) },
    channels: { create: vi.fn(async (o: unknown) => { created.channels.push(o); return { id: `nc${created.channels.length}` }; }) },
    emojis: { create: vi.fn(async (o: unknown) => { created.emojis.push(o); return {}; }) },
    stickers: { create: vi.fn(async (o: unknown) => { created.stickers.push(o); return {}; }) },
    ...over,
  };
  return { guild: guild as unknown as Guild, created, raw: guild };
}

describe('restoreSnapshot', () => {
  it('tolak version tidak didukung sebelum menyentuh guild', async () => {
    const { guild, raw } = restoreGuild();
    await expect(restoreSnapshot(guild, snap({ version: 999 }))).rejects.toThrow();
    expect(raw.roles.create).not.toHaveBeenCalled();
    expect(raw.channels.create).not.toHaveBeenCalled();
  });

  it('buat role lalu category lalu channel dengan parent yang sudah dipetakan', async () => {
    const { guild, created } = restoreGuild();
    const res = await restoreSnapshot(guild, snap({
      roles: [{ id: 'r1', name: 'Mod', color: 0, hoist: false, position: 1, permissions: '8', mentionable: false, managed: false }],
      categories: [{ id: 'c1', name: 'Kat', position: 0, permissionOverwrites: [{ id: 'r1', type: 0, allow: '3', deny: '0' }] }],
      channels: [{ id: 'c2', type: 0, name: 'umum', topic: null, position: 0, parentId: 'c1', nsfw: false, rateLimitPerUser: 5, permissionOverwrites: [] }],
    }));
    expect(res.rolesCreated).toBe(1);
    expect(res.categoriesCreated).toBe(1);
    expect(res.channelsCreated).toBe(1);
    expect(res.failed).toEqual([]);

    const channel = created.channels[1]! as { name: string; parent: string };
    expect(channel.name).toBe('umum');
    expect(channel.parent).toBe('nc1');

    const category = created.channels[0]! as { name: string; permissionOverwrites: { id: string }[] };
    expect(category.permissionOverwrites[0]!.id).toBe('nr1');
  });

  it('catat kegagalan emoji/sticker, tidak dilempar', async () => {
    const { guild } = restoreGuild({
      emojis: { create: vi.fn(async () => { throw new Error('unknown emoji'); }) },
      stickers: { create: vi.fn(async () => { throw new Error('unknown sticker'); }) },
    });
    const res = await restoreSnapshot(guild, snap({
      emojis: [{ id: 'e1', name: 'pic', animated: false, roles: [], url: 'https://cdn/x' }],
      stickers: [{ id: 's1', name: 'st', description: '', tags: '', formatType: 1, url: 'https://cdn/s' }],
    }));
    expect(res.emojisCreated).toBe(0);
    expect(res.stickersCreated).toBe(0);
    expect(res.failed).toHaveLength(2);
    expect(res.failed[0]).toContain('emoji:pic');
    expect(res.failed[1]).toContain('sticker:st');
  });
});
