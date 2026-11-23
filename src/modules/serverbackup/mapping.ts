
import type { ServerSnapshot, BackupRestoreResult } from './types.js';
import { validateSnapshot } from './validation.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function restoreSnapshot(
  guild: import('discord.js').Guild,
  snapshot: ServerSnapshot,
): Promise<BackupRestoreResult> {
  validateSnapshot(snapshot);

  const result: BackupRestoreResult = {
    rolesCreated: 0,
    categoriesCreated: 0,
    channelsCreated: 0,
    emojisCreated: 0,
    stickersCreated: 0,
    failed: [],
  };

  const roleMap = new Map<string, string>();
  const categoryMap = new Map<string, string>();

  // 1. Roles
  const sortedRoles = [...snapshot.roles].sort((a, b) => a.position - b.position);
  for (const r of sortedRoles) {
    if (r.managed) continue;
    try {
      const created = await guild.roles.create({
        name: r.name,
        color: r.color,
        hoist: r.hoist,
        permissions: BigInt(r.permissions),
        mentionable: r.mentionable,
        reason: 'Harmony server backup restore',
      });
      roleMap.set(r.id, created.id);
      result.rolesCreated += 1;
      await sleep(250);
    } catch (error) {
      result.failed.push(`role:${r.name} (${(error as Error).message})`);
    }
  }

  // 2. Categories
  const sortedCats = [...snapshot.categories].sort((a, b) => a.position - b.position);
  for (const c of sortedCats) {
    try {
      const overwrites = c.permissionOverwrites
        .map((o) => {
          const targetId =
            o.type === 0
              ? (roleMap.get(o.id) ?? (o.id === snapshot.guild.name ? null : null))
              : o.id;
          if (!targetId && o.type === 0) {
            // @everyone fallback: use new guild id
            if (!roleMap.has(o.id)) {
              // assume @everyone if original id not a created role
            }
          }
          const finalId = o.type === 0 ? (roleMap.get(o.id) ?? guild.id) : o.id;
          return {
            id: finalId,
            type: o.type,
            allow: BigInt(o.allow),
            deny: BigInt(o.deny),
          };
        })
        .filter((o) => o.id !== null) as { id: string; type: number; allow: bigint; deny: bigint }[];

      const created = await guild.channels.create({
        name: c.name,
        type: 4, // GuildCategory
        position: c.position,
        permissionOverwrites: overwrites.map((o) => ({
          id: o.id,
          type: o.type,
          allow: o.allow,
          deny: o.deny,
        })),
        reason: 'Harmony server backup restore',
      });
      categoryMap.set(c.id, created.id);
      result.categoriesCreated += 1;
      await sleep(250);
    } catch (error) {
      result.failed.push(`category:${c.name} (${(error as Error).message})`);
    }
  }

  // 3. Channels
  const sortedChannels = [...snapshot.channels].sort((a, b) => a.position - b.position);
  for (const ch of sortedChannels) {
    try {
      const parentId = ch.parentId ? (categoryMap.get(ch.parentId) ?? null) : null;
      const overwrites = ch.permissionOverwrites
        .map((o) => {
          const finalId = o.type === 0 ? (roleMap.get(o.id) ?? guild.id) : o.id;
          return {
            id: finalId,
            type: o.type,
            allow: BigInt(o.allow),
            deny: BigInt(o.deny),
          };
        });

      await guild.channels.create({
        name: ch.name,
        type: ch.type as 0,
        topic: ch.topic ?? undefined,
        nsfw: ch.nsfw,
        rateLimitPerUser: ch.rateLimitPerUser,
        parent: parentId ?? undefined,
        position: ch.position,
        permissionOverwrites: overwrites,
        reason: 'Harmony server backup restore',
      });
      result.channelsCreated += 1;
      await sleep(250);
    } catch (error) {
      result.failed.push(`channel:${ch.name} (${(error as Error).message})`);
    }
  }

  // 4. Emojis
  for (const e of snapshot.emojis) {
    try {
      const roles = e.roles.map((rid) => roleMap.get(rid)).filter(Boolean) as string[];
      await guild.emojis.create({
        attachment: e.url,
        name: e.name,
        roles,
        reason: 'Harmony server backup restore',
      });
      result.emojisCreated += 1;
      await sleep(500);
    } catch (error) {
      result.failed.push(`emoji:${e.name} (${(error as Error).message})`);
    }
  }

  // 5. Stickers
  for (const s of snapshot.stickers) {
    try {
      await guild.stickers.create({
        file: s.url,
        name: s.name,
        tags: s.tags || s.name,
        description: s.description || undefined,
        reason: 'Harmony server backup restore',
      });
      result.stickersCreated += 1;
      await sleep(500);
    } catch (error) {
      result.failed.push(`sticker:${s.name} (${(error as Error).message})`);
    }
  }

  return result;
}
