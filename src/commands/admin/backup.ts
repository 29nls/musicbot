import {
  ActionRowBuilder,
  AttachmentBuilder,
  type MessageActionRowComponentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type Guild,
} from 'discord.js';
import { getServerBackupService } from '../../modules/serverbackup/index.js';
import { validateSnapshot } from '../../modules/serverbackup/validation.js';
import { defaultTranslator, translatorFor } from '../../modules/i18n/index.js';
import type { BotCommand } from '../../types/command.js';
import { errorEmbed, infoEmbed, successEmbed, warningEmbed } from '../../utils/embeds.js';
import { canManageGuild } from '../../utils/permissions.js';

export default {
  data: new SlashCommandBuilder()
    .setName('backup')
    .setDescription('Backup & restore struktur server (channel, role, emoji)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Buat snapshot struktur server ini')
        .addStringOption((o) => o.setName('name').setDescription('Label snapshot (opsional)').setMaxLength(60)),
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('Daftar snapshot yang tersimpan'))
    .addSubcommand((sub) =>
      sub
        .setName('restore')
        .setDescription('Restore snapshot di server ini (destruktif)')
        .addIntegerOption((o) => o.setName('id').setDescription('ID snapshot').setRequired(true).setMinValue(1)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('import')
        .setDescription('Restore dari file JSON yang diunggah')
        .addAttachmentOption((o) => o.setName('file').setDescription('File backup JSON').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('export')
        .setDescription('Unduh snapshot sebagai file JSON')
        .addIntegerOption((o) => o.setName('id').setDescription('ID snapshot').setRequired(true).setMinValue(1)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('delete')
        .setDescription('Hapus snapshot')
        .addIntegerOption((o) => o.setName('id').setDescription('ID snapshot').setRequired(true).setMinValue(1)),
    ),
  category: 'admin',
  guildOnly: true,
  cooldownSeconds: 5,
  async execute(interaction) {
    if (!interaction.inGuild()) {
      await interaction.reply({
        embeds: [warningEmbed(defaultTranslator('mod.gate.guildOnly'), defaultTranslator('embed.title.warning'))],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const guildId = interaction.guildId;
    const t = await translatorFor(guildId);
    if (!canManageGuild(interaction)) {
      await interaction.reply({
        embeds: [warningEmbed(t('mod.gate.needsPermission', { permission: 'Manage Server' }), t('embed.title.warning'))],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        embeds: [warningEmbed(t('ticket.err.notCached'), t('embed.title.warning'))],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const guild = interaction.guild as Guild;
    const service = getServerBackupService();
    const sub = interaction.options.getSubcommand(true);

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      if (sub === 'create') {
        const name = interaction.options.getString('name');
        const record = await service.create(guild, interaction.user.id, name);
        const file = new AttachmentBuilder(Buffer.from(service.exportJson(record), 'utf8'), {
          name: `backup-${guild.id}-${record.id}.json`,
        });
        await interaction.editReply({
          embeds: [successEmbed(t('backup.created', { id: record.id }), t('embed.title.success'))],
          files: [file],
        });
        return;
      }

      if (sub === 'list') {
        const records = await service.list(guildId);
        if (records.length === 0) {
          await interaction.editReply({ embeds: [infoEmbed(t('backup.list.emptyTitle'), t('backup.list.empty'))] });
          return;
        }
        const embed = infoEmbed(t('backup.list.title'));
        for (const r of records) {
          embed.addFields({
            name: `#${r.id} ${r.name ?? ''}`.trim(),
            value: t('backup.list.row', { date: r.createdAt.toISOString(), by: r.createdBy }),
          });
        }
        await interaction.editReply({ embeds: [embed] });
        return;
      }

      if (sub === 'delete') {
        const id = interaction.options.getInteger('id', true);
        await service.remove(id, guildId);
        await interaction.editReply({ embeds: [successEmbed(t('backup.deleted', { id }), t('embed.title.success'))] });
        return;
      }

      if (sub === 'export') {
        const id = interaction.options.getInteger('id', true);
        const record = await service.get(id);
        if (!record || record.guildId !== guildId) {
          await interaction.editReply({ embeds: [warningEmbed(t('backup.err.notFound'), t('embed.title.warning'))] });
          return;
        }
        const file = new AttachmentBuilder(Buffer.from(service.exportJson(record), 'utf8'), {
          name: `backup-${guild.id}-${record.id}.json`,
        });
        await interaction.editReply({ embeds: [successEmbed(t('backup.exported', { id }), t('embed.title.success'))], files: [file] });
        return;
      }

      if (sub === 'restore') {
        const id = interaction.options.getInteger('id', true);
        const record = await service.get(id);
        if (!record || record.guildId !== guildId) {
          await interaction.editReply({ embeds: [warningEmbed(t('backup.err.notFound'), t('embed.title.warning'))] });
          return;
        }
        const row = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
          new ButtonBuilder().setCustomId('backup:confirm').setLabel(t('backup.button.confirm')).setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId('backup:cancel').setLabel(t('backup.button.cancel')).setStyle(ButtonStyle.Secondary),
        );
        await interaction.editReply({
          embeds: [warningEmbed(t('backup.restore.confirm', { id }), t('embed.title.warning'))],
          components: [row],
        });
        const component = await interaction.fetchReply().then((m) => m.awaitMessageComponent({
          filter: (i) => i.user.id === interaction.user.id,
          time: 60_000,
        })).catch(() => null);
        if (!component || component.customId !== 'backup:confirm') {
          await interaction.editReply({ embeds: [warningEmbed(t('backup.restore.cancelled'), t('embed.title.warning'))], components: [] });
          return;
        }
        await component.update({ components: [] });
        const result = await service.restore(guild, id);
        await interaction.editReply({
          embeds: [successEmbed(t('backup.restore.done', {
            roles: result.rolesCreated,
            channels: result.channelsCreated,
            emojis: result.emojisCreated,
            failed: result.failed.length,
          }), t('embed.title.success'))],
        });
        return;
      }

      if (sub === 'import') {
        const attachment = interaction.options.getAttachment('file', true);
        const res = await fetch(attachment.url);
        const text = await res.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          await interaction.editReply({ embeds: [errorEmbed(t('backup.err.invalidFile'), t('embed.title.error'))] });
          return;
        }
        const snapshot = validateSnapshot(parsed);
        const result = await service.restore(guild, snapshot);
        await interaction.editReply({
          embeds: [successEmbed(t('backup.restore.done', {
            roles: result.rolesCreated,
            channels: result.channelsCreated,
            emojis: result.emojisCreated,
            failed: result.failed.length,
          }), t('embed.title.success'))],
        });
        return;
      }
    } catch {
      await interaction.editReply({ embeds: [errorEmbed(t('backup.err.generic'), t('embed.title.error'))] });
    }
  },
} satisfies BotCommand;