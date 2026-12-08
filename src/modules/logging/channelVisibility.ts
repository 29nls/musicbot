import { ChannelFlagsBitField } from 'discord.js';

/**
 * Channel yang flag `CHANNEL_OBFUSCATED`-nya menyala.
 *
 * Discord mengirim channel yang tidak bisa dilihat bot dengan nama
 * `___hidden___` dan satu overwrite deny untuk `@everyone`. Nama itu bukan nama
 * channel, dan overwrite itu bukan konfigurasi server; keduanya tidak boleh
 * masuk log, database, atau keputusan izin.
 *
 * Flag-nya dibaca dari bitfield yang sudah diurai discord.js. Fixture lama yang
 * tidak punya `flags` tetap aman: `undefined` berarti tidak terobfuskasi.
 */
export function isObfuscatedChannel(channel: { flags?: { bitfield?: number } | null }): boolean {
  const bitfield = channel.flags?.bitfield;
  return (
    bitfield !== undefined &&
    (bitfield & ChannelFlagsBitField.Flags.ChannelObfuscated) !== 0
  );
}