import type { EmbedBuilder, Guild } from 'discord.js';
import { getLogger } from '../logger/index.js';
import { getGuildConfigService, isLoggingEventOn, type LoggingEvent } from '../config/index.js';
import { getLoggingService } from './singleton.js';
import { buildLogSummary } from './summary.js';
import type { LogCategory, LogRecordInput } from './types.js';

/**
 * Kelompok `/setup logging` yang bisa mematikan satu kategori `/logging`.
 *
 * Kategori yang routing-nya per kategori (`member`, `channel`, …) sudah diatur
 * admin lewat `/logging set` sengaja **tidak** punya kelompok di sini: kalau
 * admin mengarahkan kategori ke channel, matinya lewat saklar lain akan
 * membuat routing itu diam-diam tidak berlaku.
 */
const GATE: Partial<Record<LogCategory, readonly LoggingEvent[]>> = {
  member: ['memberJoin', 'memberLeave'],
  message: ['messageDelete', 'messageUpdate'],
  channel: ['channel'],
  role: ['role'],
  voice: ['voice'],
  server: ['server'],
};

/** Metadata event untuk riwayat log; hanya ID yang perlu diisi manual. */
export interface LogRecordMeta {
  eventKey: string;
  executorId?: string | null;
  targetId?: string | null;
  channelId?: string | null;
  /** Nomor kasus moderasi bila aksi berasal dari perintah bot Harmony. */
  caseNumber?: number | null;
}

export interface ResolvedLogTarget {
  /** false = modul logging mati di server ini. */
  enabled: boolean;
  /** null = tidak ada channel tujuan (routing dan `logChannelId` sama-sama kosong). */
  channelId: string | null;
}

/**
 * Tentukan apakah logging aktif dan ke channel mana sebuah kategori dikirim.
 * `null` berarti konfigurasi tidak terbaca — pemanggil harus berhenti diam-diam.
 */
export async function resolveLogTarget(
  guild: Guild,
  category: LogCategory,
  meta?: { group?: LoggingEvent },
): Promise<ResolvedLogTarget | null> {
  let config;
  try {
    config = await getGuildConfigService().get(guild.id);
  } catch (error) {
    getLogger().warn({ err: error, guild: guild.id }, 'Konfigurasi tidak terbaca untuk logging');
    return null;
  }

  if (!config.modules.logging) return { enabled: false, channelId: null };

  // Saklar `/setup logging`. Peta `unspecified` cuma dipakai bila tidak satu pun
  // kelompok untuk kategori ini dicentang; kalau ada satu saja yang menyala,
  // event yang tidak membawa meta disebut `unspecified` tetap lolos.
  const groups = GATE[category];
  if (groups) {
    const wants = meta?.group ?? 'unspecified';
    const allOff = groups.every((group) => !isLoggingEventOn(config.loggingEvents, group));

    if (wants === 'unspecified' ? allOff : !isLoggingEventOn(config.loggingEvents, wants)) {
      return { enabled: false, channelId: null };
    }
  }

  let routed: string | null = null;
  try {
    routed = await getLoggingService().getChannel(guild.id, category);
  } catch (error) {
    getLogger().warn({ err: error, guild: guild.id, category }, 'Routing log tidak terbaca');
  }

  return { enabled: true, channelId: routed ?? config.logChannelId };
}

/** Rakit input baris riwayat dari embed + metadata aksi. */
export function buildRecordInput(
  category: LogCategory,
  embed: EmbedBuilder,
  logChannelId: string | null,
  meta: LogRecordMeta,
): LogRecordInput {
  return {
    category,
    eventKey: meta.eventKey,
    title: embed.data.title ?? category,
    summary: buildLogSummary(embed),
    executorId: meta.executorId,
    targetId: meta.targetId,
    channelId: meta.channelId,
    logChannelId,
    caseNumber: meta.caseNumber,
  };
}

/**
 * Simpan riwayat log **tanpa** mengirim embed.
 *
 * Dipakai perintah yang sudah mengirim embed-nya sendiri (mis. log kasus
 * moderasi ke channel log global) supaya aksi itu tetap bisa dicari di `/logs`.
 * Best-effort: modul mati atau DB offline hanya menghasilkan null.
 */
export async function recordLogEntry(
  guild: Guild,
  category: LogCategory,
  embed: EmbedBuilder,
  meta: LogRecordMeta,
): Promise<number | null> {
  const target = await resolveLogTarget(guild, category);
  if (!target?.enabled) return null;

  return getLoggingService().record(
    guild.id,
    buildRecordInput(category, embed, target.channelId, meta),
  );
}
