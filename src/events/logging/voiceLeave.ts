import { Events, type VoiceState } from 'discord.js';
import { translatorFor } from '../../modules/i18n/index.js';
import { dispatchLog } from '../../modules/logging/dispatch.js';
import { compactFields, logEmbed } from '../../modules/logging/embeds.js';
import type { BotEvent } from '../../types/event.js';

export default {
  name: Events.VoiceStateUpdate,
  async execute(_client, oldState: VoiceState, newState: VoiceState): Promise<void> {
    const member = newState.member ?? oldState.member;
    if (!member) return;
    if (!(oldState.channelId !== null && newState.channelId === null)) return;

    const t = await translatorFor(member.guild.id);
    const embed = logEmbed({
      category: 'voice',
      title: t('log.embed.title.voiceLeave'),
      fields: compactFields([
        { name: t('log.embed.field.member'), value: `<@${member.id}> (\`${member.user.tag}\`)`, inline: true },
        oldState.channelId ? { name: t('log.embed.field.from'), value: `<#${oldState.channelId}>`, inline: true } : null,
      ]),
    }, t);

    await dispatchLog(member.guild, 'voice', embed, {
      eventKey: 'voiceStateUpdate',
      group: 'voice',
      targetId: member.id,
      channelId: oldState.channelId,
    });
  },
} satisfies BotEvent<'voiceStateUpdate'>;
