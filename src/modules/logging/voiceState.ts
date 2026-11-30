import type { VoiceState } from 'discord.js';
import { translatorFor } from '../i18n/index.js';
import { diffValues } from './diff.js';
import { changesField, type LogField } from './embeds.js';

/**
 * Field mute/deaf/streaming yang dipakai ketiga handler voice.
 *
 * Dipisah dari file event karena aturan Discord memampatkan tiga event berbeda
 * (masuk, keluar, pindah) jadi satu, dan tanpa satu sumber ketiga salinan itu
 * akan perlahan berbeda label.
 */
export async function voiceStateFields(
  guildId: string,
  oldState: VoiceState,
  newState: VoiceState,
): Promise<LogField | null> {
  const t = await translatorFor(guildId);

  const changes = diffValues(
    {
      serverMute: oldState.serverMute,
      serverDeaf: oldState.serverDeaf,
      selfMute: oldState.selfMute,
      selfDeaf: oldState.selfDeaf,
      streaming: oldState.streaming,
    },
    {
      serverMute: newState.serverMute,
      serverDeaf: newState.serverDeaf,
      selfMute: newState.selfMute,
      selfDeaf: newState.selfDeaf,
      streaming: newState.streaming,
    },
    [
      { key: 'serverMute', label: t('log.embed.field.serverMute') },
      { key: 'serverDeaf', label: t('log.embed.field.serverDeaf') },
      { key: 'selfMute', label: t('log.embed.field.selfMute') },
      { key: 'selfDeaf', label: t('log.embed.field.selfDeaf') },
      { key: 'streaming', label: t('log.embed.field.streaming') },
    ],
    t,
  );

  return changes.length === 0 ? null : changesField(changes, t);
}

/** Ada perubahan mute/deaf/streaming? Dipakai voiceMove untuk memutuskan mengirim. */
export async function voiceStateChanged(oldState: VoiceState, newState: VoiceState, guildId: string): Promise<boolean> {
  return (await voiceStateFields(guildId, oldState, newState)) !== null;
}
