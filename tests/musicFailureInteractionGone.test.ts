import { describe, expect, it, vi } from 'vitest';
import { isInteractionGone, replyEphemeralError } from '../src/commands/music/_shared.js';
import interactionCreate from '../src/events/interactionCreate.js';
import { errorEmbed } from '../src/utils/embeds.js';

/**
 * `10062 Unknown interaction` adalah terminal.
 *
 * Setelah token interaksi mati, tidak ada balasan yang bisa terkirim. Yang
 * penting bukan pesan yang gagal, melainkan bahwa kegagalan itu tidak
 * menghasilkan percobaan balasan kedua, ketiga, dan seterusnya — itulah rantai
 * "handler juga gagal mengirim balasan error" yang menyembunyikan penyebab asli.
 */

function gone(code = 10062): Error {
  return Object.assign(new Error('Unknown interaction'), { code });
}

function fakeInteraction(overrides: Record<string, unknown> = {}) {
  const followUp = vi.fn(async () => undefined);
  const reply = vi.fn(async () => undefined);
  const editReply = vi.fn(async () => undefined);
  const deleteReply = vi.fn(async () => undefined);

  return {
    interaction: {
      commandName: 'play',
      guildId: 'guild-1',
      user: { id: 'user-1' },
      deferred: true,
      replied: true,
      isButton: () => false,
      isStringSelectMenu: () => false,
      isModalSubmit: () => false,
      isChatInputCommand: () => true,
      inGuild: () => true,
      followUp,
      reply,
      editReply,
      deleteReply,
      ...overrides,
    } as never,
    followUp,
    reply,
    editReply,
    deleteReply,
  };
}

describe('isInteractionGone', () => {
  it('mengenali 10062 dan 10008, bukan error lain', () => {
    expect(isInteractionGone(gone(10062))).toBe(true);
    expect(isInteractionGone(gone(10008))).toBe(true);
    expect(isInteractionGone(new Error('Unknown interaction'))).toBe(true);
    expect(isInteractionGone(new Error('boom'))).toBe(false);
    expect(isInteractionGone(Object.assign(new Error('x'), { code: 40060 }))).toBe(false);
  });
});

describe('replyEphemeralError', () => {
  it('tidak melempar saat followUp gagal karena interaksi sudah mati', async () => {
    const { interaction, followUp, deleteReply } = fakeInteraction();
    followUp.mockRejectedValueOnce(gone());

    await expect(
      replyEphemeralError(interaction, errorEmbed('gagal')),
    ).resolves.toBeUndefined();

    expect(deleteReply).toHaveBeenCalledTimes(1);
  });

  it('tetap mencatat kegagalan yang bukan interaksi mati', async () => {
    const { interaction, followUp } = fakeInteraction();
    followUp.mockRejectedValueOnce(new Error('REST mati'));

    await expect(
      replyEphemeralError(interaction, errorEmbed('gagal')),
    ).resolves.toBeUndefined();

    expect(followUp).toHaveBeenCalledTimes(1);
  });
});

describe('interactionCreate setelah 10062', () => {
  it('tidak mencoba membalas lagi setelah interaksi kedaluwarsa', async () => {
    const { interaction, reply, editReply } = fakeInteraction({ deferred: true, replied: true });
    const command = {
      data: { name: 'play' },
      // Kegagalan sudah berbentuk 10062 (deferReply melewati batas ack):
      // tidak ada balasan yang bisa dikirim lagi.
      execute: vi.fn(async () => {
        throw gone();
      }),
    };

    const client = {
      commands: new Map([['play', command]]),
      user: { id: 'bot' },
    } as never;

    await expect(
      interactionCreate.execute(client, interaction),
    ).resolves.toBeUndefined();

    // Tidak ada balasan kedua yang dicoba: itulah rantai gagal-balas yang
    // dulu menyembunyikan penyebab asli.
    expect(reply).not.toHaveBeenCalled();
    expect(editReply).not.toHaveBeenCalled();
  });
});
