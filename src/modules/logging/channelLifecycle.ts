import { Events, type DMChannel, type NonThreadGuildBasedChannel } from 'discord.js';
import { translatorFor } from '../../modules/i18n/index.js';
import { dispatchLog } from '../../modules/logging/dispatch.js';
import { compactFields, executorFields, logEmbed } from '../../modules/logging/embeds.js';
import { AuditLogEvent } from 'discord.js';
import { ChannelType } from 'discord.js';
import { findAuditEntry } from '../../modules/logging/audit.js';
import type { BotEvent } from '../../types/event.js';
import { isObfuscatedChannel } from './channelVisibility.js';

async function handleCreate(channel: NonThreadGuildBasedChannel): Promise<void> {
  // Channel yang tidak bisa dilihat bot bukan objek yang bisa dilaporkan:
  // namanya `___hidden___` dan overwrite-nya deny sintetis. Membiarkannya
  // masuk hanya menulis data palsu ke riwayat log.
  if (isObfuscatedChannel(channel)) return;

  const entry = await findAuditEntry(channel.guild, AuditLogEvent.ChannelCreate, {
    targetId: channel.id,
  });
  const t = await translatorFor(channel.guild.id);
  const embed = logEmbed({
    category: 'channel',
    title: t('log.embed.title.channelCreate'),
    fields: compactFields([
      { name: t('log.embed.field.channel'), value: `<#${channel.id}>`, inline: true },
      { name: t('log.embed.field.name'), value: `\`${channel.name}\``, inline: true },
      { name: t('log.embed.field.type'), value: ChannelType[channel.type], inline: true },
      channel.parentId ? { name: t('log.embed.field.category'), value: `<#${channel.parentId}>`, inline: true } : null,
      ...executorFields(entry, t),
    ]),
  }, t);

  await dispatchLog(channel.guild, 'channel', embed, {
    eventKey: 'channelCreate',
    group: 'channel',
    targetId: channel.id,
    executorId: entry?.executor?.id ?? null,
  });
}

async function handleDelete(channel: DMChannel | NonThreadGuildBasedChannel): Promise<void> {
  if (channel.isDMBased()) return;
  if (isObfuscatedChannel(channel)) return;

  const entry = await findAuditEntry(channel.guild, AuditLogEvent.ChannelDelete, {
    targetId: channel.id,
  });
  const t = await translatorFor(channel.guild.id);
  const embed = logEmbed({
    category: 'channel',
    title: t('log.embed.title.channelDelete'),
    fields: compactFields([
      { name: t('log.embed.field.name'), value: `\`${channel.name}\``, inline: true },
      { name: t('log.embed.field.id'), value: `\`${channel.id}\``, inline: true },
      { name: t('log.embed.field.type'), value: ChannelType[channel.type], inline: true },
      channel.parentId ? { name: t('log.embed.field.category'), value: `<#${channel.parentId}>`, inline: true } : null,
      ...executorFields(entry, t),
    ]),
  }, t);

  await dispatchLog(channel.guild, 'channel', embed, {
    eventKey: 'channelDelete',
    group: 'channel',
    targetId: channel.id,
    executorId: entry?.executor?.id ?? null,
  });
}

/** Dua event Discord, satu keputusan: laporkan siklus hidup channel. */
export const channelCreate = {
  name: Events.ChannelCreate,
  execute: (_client: unknown, channel: NonThreadGuildBasedChannel) => handleCreate(channel),
} satisfies BotEvent<'channelCreate'>;

export const channelDelete = {
  name: Events.ChannelDelete,
  execute: (_client: unknown, channel: DMChannel | NonThreadGuildBasedChannel) =>
    handleDelete(channel),
} satisfies BotEvent<'channelDelete'>;
