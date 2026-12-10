import { Client, Collection, GatewayIntentBits, Partials, type ClientOptions } from 'discord.js';
import { getEnv } from './config/env.js';
import { parseShardList, resolveShardPlan } from './config/sharding.js';
import { getLogger } from './modules/logger/index.js';
import type { BotCommand } from './types/command.js';
import { fetchWithDnsRetry } from './utils/net.js';

/**
 * Intent yang selalu diminta bot, apa pun modenya.
 *
 * Semua dari sini gratis (tidak perlu persetujuan Developer Portal): guild,
 * channel, role, moderasi, dan voice state.
 */
const BASE_INTENTS = [
  GatewayIntentBits.Guilds, // perintah dasar, channel, role
  GatewayIntentBits.GuildModeration, // ban/unban
  GatewayIntentBits.GuildVoiceStates, // musik
] as const;

/**
 * Intent *privileged*: harus diaktifkan manual di Developer Portal → aplikasi →
 * Bot → Privileged Gateway Intents. Tanpa itu gateway menutup koneksi dengan
 * kode 4014 dan bot gagal login.
 */
const PRIVILEGED_INTENTS = [
  GatewayIntentBits.GuildMembers, // welcome, autorole, moderasi member
  GatewayIntentBits.GuildMessages, // automod, logging pesan
  GatewayIntentBits.MessageContent, // isi pesan untuk automod
] as const;

/** Nama fitur yang mati kalau intent privileged tidak diminta. */
export const MINIMAL_MODE_DISABLED_FEATURES =
  'welcome, goodbye, autorole, automod, dan logging pesan';

/**
 * Intent yang dikirim ke gateway.
 *
 * Mode minimal dipakai hanya untuk keadaan darurat: developer portal sedang tidak bisa
 * diakses, jadi bot perlu tetap bisa login untuk menguji perintah yang tidak
 * bergantung member. Default-nya tetap mode penuh — mode minimal selalu
 * menulis peringatan di log supaya tidak pernah disalahartikan sebagai
 * konfigurasi normal.
 */
export function resolveIntents(minimal: boolean): GatewayIntentBits[] {
  const intents = [...BASE_INTENTS] as GatewayIntentBits[];
  if (!minimal) intents.push(...PRIVILEGED_INTENTS);
  return intents;
}

/**
 * Client bot Harmony.
 *
 * Catatan intent: `GuildMembers` dan `MessageContent` adalah *privileged intent*
 * yang harus diaktifkan manual di Discord Developer Portal → Bot → Privileged
 * Gateway Intents, kalau tidak bot akan gagal login.
 */
export class BotClient extends Client {
  public readonly commands = new Collection<string, BotCommand>();

  constructor() {
    const env = getEnv();
    const minimal = env.BOT_INTENTS_MINIMAL;

    // `@discordjs/rest` hanya meretry AbortError dan ECONNRESET; `EAI_AGAIN`
    // tidak. Satu lookup DNS yang hilang karena itu langsung menjadi kegagalan
    // perintah (deferReply melewati 3 detik, lalu 10062). Retry di sini menutup
    // jalur itu untuk semua panggilan REST bot.
    //
    // Objek ini sengaja diberi tipe `Partial<RESTOptions>` secara eksplisit:
    // discord.js memakai `RequestInit`/`ResponseLike` dari undici, sedangkan
    // helper memakai tipe DOM. Bentuk runtime-nya sama (`fetch` Node
    // mengembalikan `Response`), jadi satu cast di sini lebih jujur daripada
    // memaksa helper memakai tipe internal undici.
    const restOptions = {
      makeRequest: (url: string, init: RequestInit) => fetchWithDnsRetry(url, init),
    } as unknown as ClientOptions['rest'];

    // Sharding (PRD §5.3). Proses ini hanya menyambungkan shard miliknya,
    // bukan semuanya: `shards: 4` tanpa daftar akan membuat setiap guild
    // terhubung dua kali begitu dua proses dijalankan. `resolveShardPlan`
    // mengembalikan `null` untuk `DISCORD_MAX_SHARDS=1`, jadi jalur gateway
    // token tunggal tidak berubah sama sekali.
    const shardList = parseShardList(env.DISCORD_SHARD_LIST, env.DISCORD_MAX_SHARDS);
    const plan = resolveShardPlan({ maxShards: env.DISCORD_MAX_SHARDS, shardList });

    super({
      intents: resolveIntents(minimal),
      // `shardCount` wajib ikut: tanpa itu discord.js memakai panjang daftar
      // sebagai total, dan guild bergeser ke shard yang tidak menjalankan apa pun.
      ...(plan ? { shards: plan.ids, shardCount: plan.total } : {}),
      partials: minimal ? [Partials.Channel] : [Partials.Channel, Partials.Message, Partials.GuildMember],
      // Anti mass-mention: bot tidak akan pernah ping @everyone/@here secara tidak sengaja.
      allowedMentions: { parse: ['users'], repliedUser: false },
      waitGuildTimeout: 15_000,
      // `@discordjs/rest` hanya meretry AbortError dan ECONNRESET; `EAI_AGAIN`
      // tidak. Satu lookup DNS yang hilang karena itu langsung menjadi
      // kegagalan perintah (deferReply melewati 3 detik, lalu 10062). Retry di
      // sini menutup jalur itu untuk semua panggilan REST bot.
      //
      // Cast tipe hanya karena `@discordjs/rest` memakai `RequestInit` dari
      // undici sementara helper ini memakai tipe DOM; bentuk runtime-nya sama.
      rest: restOptions,
    });

    if (minimal) {
      getLogger().warn(
        { disabled: MINIMAL_MODE_DISABLED_FEATURES },
        'BOT_INTENTS_MINIMAL=true — privileged intent tidak diminta, jadi ' +
          'welcome, goodbye, autorole, automod, dan logging pesan tidak berfungsi. ' +
          'Aktifkan Server Members Intent & Message Content Intent di Developer Portal, lalu matikan flag ini.',
      );
    }
  }
}