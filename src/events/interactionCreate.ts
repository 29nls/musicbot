import { Events, MessageFlags, type ChatInputCommandInteraction, type Interaction } from 'discord.js';
import type { BotClient } from '../client.js';
import { routeComponent } from '../handlers/componentRouter.js';
import { translatorForGuild, type Translator } from '../modules/i18n/index.js';
import { getMetricsRegistry } from '../modules/metrics/index.js';
import { getStatsService } from '../modules/stats/index.js';
import { getLogger } from './../modules/logger/index.js';
import { checkCooldown } from '../utils/cooldown.js';
import { errorEmbed, warningEmbed } from '../utils/embeds.js';
import { isInteractionGone } from '../commands/music/_shared.js';

export default {
  name: Events.InteractionCreate,
  async execute(client: BotClient, interaction: Interaction): Promise<void> {
    // Komponen milik fitur (panel role, tombol tiket, modal tiket) ditangani
    // router global, bukan sebagai perintah slash.
    if (interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) {
      // Router sudah menelan kegagalannya sendiri; ini hanya jaring terakhir
      // supaya satu klik tidak menjadi unhandled rejection.
      await routeComponent(interaction).catch((error: unknown) => {
        getLogger().error({ err: error, customId: interaction.customId }, 'Router komponen melempar');
      });
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    // Balasan di berkas ini adalah lapis terakhir yang dilihat member, jadi
    // kalimatnya ikut katalog: command yang gagal, cooldown, dan error
    // terakhir semuanya pernah tampil di server English.
    const t = await translatorForGuild(interaction.guildId);

    const logger = getLogger();
    const command = client.commands.get(interaction.commandName);

    if (!command) {
      logger.warn({ command: interaction.commandName, user: interaction.user.id }, 'Perintah tidak dikenal');
      await interaction.reply({
        embeds: [errorEmbed(t('core.err.unknownCommand'), t('embed.title.error'))],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (command.guildOnly && !interaction.inGuild()) {
      await interaction.reply({
        embeds: [errorEmbed(t('mod.gate.guildOnly'), t('embed.title.error'))],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const waitSeconds = await checkCooldown(
      `${interaction.user.id}:${interaction.commandName}`,
      command.cooldownSeconds ?? 0,
    );

    if (waitSeconds > 0) {
      await interaction.reply({
        embeds: [
          warningEmbed(
            t('core.cooldown.command', {
              seconds: waitSeconds,
              command: interaction.commandName,
            }),
            t('embed.title.warning'),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // Statistik pemakaian perintah (Fase 3, §5.3): dicatat setelah gerbang izin
    // dan cooldown lolos, jadi yang terhitung adalah perintah yang benar-benar
    // dijalankan, bukan yang ditolak sebelum dijalankan.
    recordCommandUsage(interaction);
    getMetricsRegistry().record('command');

    try {
      await command.execute(interaction, client);
    } catch (error) {
      getMetricsRegistry().record('command', 'error');
      logger.error(
        {
          err: error,
          command: interaction.commandName,
          user: interaction.user.id,
          guild: interaction.guildId,
          // Timestamp eksplisit: log pino tanpa transport tidak selalu memuat
          // waktu, dan tanpa waktu urutan kegagalan DNS vs ack tidak terbaca.
          at: new Date().toISOString(),
        },
        'Eksekusi perintah gagal',
      );
      await replyWithFailure(interaction, t, isInteractionGone(error));
    }
  },
};

/**
 * Catat pemakaian perintah untuk statistik.
 *
 * Hanya nama perintahnya yang dikirim (tanpa argumen) dan hanya di server —
 * Statistik per-server tidak bisa dibangun dari DM. Kegagalannya tidak
 * boleh menggagalkan perintah yang sedang berjalan.
 */
function recordCommandUsage(interaction: ChatInputCommandInteraction): void {
  const guildId = interaction.guildId;
  if (!guildId) return;

  void getStatsService()
    .recordCommand(interaction.commandName, guildId)
    .catch(() => undefined);
}

/** Balas dengan pesan error sesuai kondisi interaksi (belum dibalas / sudah di-defer). */
async function replyWithFailure(
  interaction: ChatInputCommandInteraction,
  t: Translator,
  interactionGone: boolean,
): Promise<void> {
  try {
    const embed = errorEmbed(t('core.err.commandFailed'), t('embed.title.error'));

    // `interactionGone` dicatat SEBELUM mencoba: percobaan pertamalah yang
    // menerima 10062, dan setelah itu Discord menolak semua percobaan lain.
    // Menunggu kegagalan `editReply` dulu hanya menghasilkan error kedua.
    if (interactionGone) {
      getLogger().debug({ command: interaction.commandName }, 'Interaksi sudah kedaluwarsa — balasan error dilewati');
      return;
    }

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ embeds: [embed] });
    } else {
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
  } catch (error) {
    // `10062`/`10008`: token interaksi sudah mati, dan mencoba membalas lagi
    // hanya menghasilkan error kedua yang menyembunyikan penyebab asli.
    if (isInteractionGone(error)) {
      getLogger().debug({ command: interaction.commandName }, 'Interaksi sudah kedaluwarsa — balasan error dilewati');
      return;
    }

    getLogger().error({ err: error, command: interaction.commandName }, 'Gagal mengirim pesan error ke user');
  }
}
