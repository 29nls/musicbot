import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import {
  MODULE_LABELS,
  getGuildConfigService,
  moduleDescription,
  moduleLabel,
  renderConfigEmbed,
  toConfigErrorEmbed,
  LOGGING_EVENTS,
    loggingEventLabel,
  type GuildConfig,
  type GuildConfigPatch,
  type LoggingEvent,
  type LoggingEvents,
  type ModulesEnabled,
} from '../../modules/config/index.js';
import { defaultTranslator, translatorFor, type Translator } from '../../modules/i18n/index.js';
import type { BotCommand } from '../../types/command.js';
import { successEmbed, warningEmbed } from '../../utils/embeds.js';
import { canManageGuild } from '../../utils/permissions.js';

const ID_LOG = 'setup:log';
const ID_WELCOME = 'setup:welcome';
const ID_DJ = 'setup:dj';
const ID_MODULES = 'setup:modules';
const ID_LOGGING_EVENTS = 'setup:logging-events';
const ID_SAVE = 'setup:save';
const ID_CANCEL = 'setup:cancel';

/** `null` di peta ini = semua kelompok, jadi pilih-semua cuma satu nilai. */
const ALL_LOGGING_EVENTS = 'all';

const TIMEOUT_MS = 5 * 60_000;

export default {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Panduan menyiapkan bot di server ini (channel, role DJ, modul)')
    .addSubcommand((sub) => sub.setName('logging').setDescription('Pilih event yang dicatat ke channel log'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  category: 'core',
  guildOnly: true,
  cooldownSeconds: 5,
  async execute(interaction, _client) {
    if (!interaction.inGuild()) {
      await interaction.reply({
        embeds: [
          warningEmbed(defaultTranslator('mod.gate.guildOnly'), defaultTranslator('embed.title.warning')),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const guildId = interaction.guildId;
    const t = await translatorFor(guildId);
    const title = t('setup.embed.title');
    // `/setup` telanjang = wizard umum lama; `/setup logging` = fokus channel +
    // event log saja. Keduanya memakai draft, collector, dan simpan yang sama.
    const scope = interaction.options.getSubcommand(false) === 'logging' ? 'logging' : 'all';

    if (!canManageGuild(interaction)) {
      await interaction.reply({
        embeds: [
          warningEmbed(
            t('mod.gate.needsPermission', { permission: 'Manage Server' }),
            t('embed.title.warning'),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const service = getGuildConfigService();

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Mulai dari konfigurasi yang sudah ada supaya /setup bisa dipakai ulang.
    let draft: GuildConfig;
    try {
      draft = await service.get(guildId);
    } catch (error) {
      await interaction.editReply({ embeds: [toConfigErrorEmbed(error, t)] });
      return;
    }

    const message = await interaction.editReply({
      embeds: [renderConfigEmbed(draft, title, t)],
      components: buildComponents(draft, t, scope),
    });

    let finished = false;

    const collector = message.createMessageComponentCollector({
      filter: (component) => component.user.id === interaction.user.id,
      time: TIMEOUT_MS,
    });

    collector.on('collect', async (component) => {
      if (component.isButton()) {
        finished = true;

        if (component.customId === ID_CANCEL) {
          await component.update({
            embeds: [warningEmbed(t('setup.cancelled'), title)],
            components: [],
          });
          collector.stop('cancelled');
          return;
        }

        try {
          const saved = await service.update(guildId, buildPatch(draft, scope));
          await component.update({
            embeds: [
              successEmbed(t('setup.saved'), t('embed.title.success')),
              renderConfigEmbed(saved, title, t),
            ],
            components: [],
          });
          collector.stop('saved');
        } catch (error) {
          finished = false;
          await component.update({
            embeds: [toConfigErrorEmbed(error, t), renderConfigEmbed(draft, title, t)],
            components: buildComponents(draft, t, scope),
          });
        }
        return;
      }

      if (component.isChannelSelectMenu()) {
        const channelId = component.values[0] ?? null;
        if (component.customId === ID_LOG) draft.logChannelId = channelId;
        if (component.customId === ID_WELCOME) draft.welcomeChannelId = channelId;
      }

      if (component.isRoleSelectMenu()) {
        draft.djRoleId = component.values[0] ?? null;
      }

      if (component.isStringSelectMenu()) {
        if (component.customId === ID_MODULES) draft.modules = readModules(component.values);
        if (component.customId === ID_LOGGING_EVENTS) draft.loggingEvents = readLoggingEvents(component.values);
      }

      await component.update({
        embeds: [renderConfigEmbed(draft, title, t)],
        components: buildComponents(draft, t, scope),
      });
    });

    collector.on('end', async () => {
      if (finished) return;
      // Habis waktu: matikan komponen supaya tidak bisa diklik lagi.
      await interaction.editReply({ components: [] }).catch(() => undefined);
    });
  },
} satisfies BotCommand;

/** Draft → patch (hanya berisi field yang diatur oleh wizard). */
function buildPatch(draft: GuildConfig, scope: 'all' | 'logging'): GuildConfigPatch {
  const logging = {
    logChannelId: draft.logChannelId,
    loggingEvents: draft.loggingEvents,
    modules: draft.modules,
  };

  // `/setup logging` sengaja tidak menyentuh welcome channel & role DJ: admin
  // yang cuma mau mematikan log pesan tidak boleh ikut menghapus sapaan server.
  if (scope === 'logging') return logging;

  return {
    ...logging,
    welcomeChannelId: draft.welcomeChannelId,
    djRoleId: draft.djRoleId,
  };
}

/**
 * Baca pilihan event log.
 *
 * `all` (atau semua kotak dicentang) = `null` = semua, sekarang dan untuk
 * kelompok yang ditambah nanti. Pilihan lain disimpan sebagai peta penuh,
 * karena `[]` dan `{semua:false}` harus bisa dibedakan: yang pertama mengganti
 * pilihan, yang kedua cuma berlaku karena opsi tidak dikirim — jangan sampai
 * pilihan lama berubah jadi "semua" hanya karena satu event baru ditambahkan.
 */
function readLoggingEvents(values: string[]): LoggingEvents {
  const picked = values.filter((value): value is LoggingEvent =>
    (LOGGING_EVENTS as readonly string[]).includes(value),
  );

  if (values.includes(ALL_LOGGING_EVENTS) || picked.length === LOGGING_EVENTS.length) return null;

  return Object.fromEntries(LOGGING_EVENTS.map((event) => [event, picked.includes(event)])) as LoggingEvents;
}

function readModules(values: string[]): ModulesEnabled {
  return {
    music: values.includes('music'),
    moderation: values.includes('moderation'),
    automod: values.includes('automod'),
    logging: values.includes('logging'),
    reactions: values.includes('reactions'),
    tickets: values.includes('tickets'),
    customCommands: values.includes('customCommands'),
  };
}

function buildComponents(
  draft: GuildConfig,
  t: Translator = defaultTranslator,
  scope: 'all' | 'logging' = 'all',
): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
  if (scope === 'logging') {
    return [
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId(ID_LOG)
          .setPlaceholder(t('config.field.logChannel'))
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1)
          .setMaxValues(1),
      ),
      loggingEventsRow(draft, t),
      actionsRow(t),
    ];
  }

  return [
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(ID_LOG)
        .setPlaceholder(t('config.field.logChannel'))
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setMinValues(1)
        .setMaxValues(1),
    ),
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(ID_WELCOME)
        .setPlaceholder(t('config.field.welcomeChannel'))
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setMinValues(1)
        .setMaxValues(1),
    ),
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId(ID_DJ)
        .setPlaceholder(t('config.field.djRole'))
        .setMinValues(1)
        .setMaxValues(1),
    ),
    modulesRow(draft, t),
    actionsRow(t),
  ];
}


type Row = ActionRowBuilder<MessageActionRowComponentBuilder>;

/** Satu baris select channel; `null` = nilai tidak dikirim. */




function modulesRow(draft: GuildConfig, t: Translator): Row {
  const keys = Object.keys(MODULE_LABELS) as (keyof ModulesEnabled)[];

  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(ID_MODULES)
      .setPlaceholder(t('config.field.modules'))
      .setMinValues(0)
      .setMaxValues(keys.length)
      .addOptions(
        keys.map((key) => ({
          label: moduleLabel(key, t),
          value: key,
          description: moduleDescription(key, t),
          default: draft.modules[key],
        })),
      ),
  );
}

function loggingEventsRow(draft: GuildConfig, t: Translator): Row {
  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(ID_LOGGING_EVENTS)
      .setPlaceholder(t('config.field.loggingEvents'))
      .setMinValues(0)
      .setMaxValues(LOGGING_EVENTS.length + 1)
      .addOptions(
        {
          label: t('config.value.loggingAll'),
          value: ALL_LOGGING_EVENTS,
          default: draft.loggingEvents === null,
        },
        ...LOGGING_EVENTS.map((event) => ({
          label: loggingEventLabel(event, t),
          value: event,
          default: draft.loggingEvents !== null && draft.loggingEvents[event],
        })),
      ),
  );
}

/** Simpan + Batal. Selalu baris terakhir, hanya dipasang di halaman akhir. */
function actionsRow(t: Translator): Row {
  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    new ButtonBuilder().setCustomId(ID_SAVE).setLabel(t('setup.button.save')).setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(ID_CANCEL)
      .setLabel(t('setup.button.cancel'))
      .setStyle(ButtonStyle.Secondary),
  );
}
