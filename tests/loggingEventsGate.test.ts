import { describe, expect, it, vi } from 'vitest';
import type { Guild } from 'discord.js';
import { LOGGING_EVENTS, type LoggingEvent, type LoggingEvents } from '../src/modules/config/index.js';

const GUILD_ID = '123456789012345678';

const state = vi.hoisted(() => ({
  loggingEvents: null as LoggingEvents,
  modulesLogging: true,
  routed: null as string | null,
}));

vi.mock('../src/modules/config/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/modules/config/index.js')>();
  return {
    ...actual,
    getGuildConfigService: () => ({
      get: async () => ({
        loggingEvents: state.loggingEvents,
        logChannelId: 'global',
        modules: { logging: state.modulesLogging },
      }),
    }),
  };
});

vi.mock('../src/modules/logging/singleton.js', () => ({
  getLoggingService: () => ({ getChannel: async () => state.routed }),
}));

const { resolveLogTarget } = await import('../src/modules/logging/record.js');

const guild = { id: GUILD_ID } as unknown as Guild;

/** Peta penuh dengan event yang disebut menyala; sisanya mati. */
function only(...on: LoggingEvent[]): LoggingEvents {
  return Object.fromEntries(LOGGING_EVENTS.map((event) => [event, on.includes(event)])) as LoggingEvents;
}

describe('resolveLogTarget — saklar /setup logging', () => {
  it('null = semua kelompok menyala (perilaku server lama)', async () => {
    state.loggingEvents = null;
    for (const group of LOGGING_EVENTS) {
      expect(await resolveLogTarget(guild, 'member', { group })).toEqual({
        enabled: true,
        channelId: 'global',
      });
    }
  });

  it('modul logging mati tetap mematikan semuanya', async () => {
    state.loggingEvents = null;
    state.modulesLogging = false;
    expect(await resolveLogTarget(guild, 'member', { group: 'memberLeave' })).toEqual({ enabled: false, channelId: null });
    state.modulesLogging = true;
  });

  it('kelompok yang tidak dicentang dilewati, yang dicentang tetap dikirim', async () => {
    state.loggingEvents = only('memberJoin');
    expect((await resolveLogTarget(guild, 'member', { group: 'memberJoin' }))?.enabled).toBe(true);
    expect((await resolveLogTarget(guild, 'member', { group: 'memberLeave' }))?.enabled).toBe(false);
  });

  it('routing per kategori lebih spesifik daripada peta saklar', async () => {
    // Jalur mulai dari paling umum (modul → saklar), jadi routing diuji terpisah.
    state.loggingEvents = null;
    state.routed = '223456789012345678';
    expect(await resolveLogTarget(guild, 'member', { group: 'memberLeave' })).toEqual({
      enabled: true,
      channelId: '223456789012345678',
    });
    state.routed = null;
  });

  it('semua kelompok kategori mati = kategori tanpa meta ikut diam', async () => {
    state.loggingEvents = only('messageDelete');
    expect((await resolveLogTarget(guild, 'member', { group: 'memberJoin' }))?.enabled).toBe(false);
    expect((await resolveLogTarget(guild, 'member'))?.enabled).toBe(false);
  });

  it('kategori tanpa kelompok yang menyala = mati; satu menyala = dikirim', async () => {
    state.loggingEvents = only('memberJoin');
    expect((await resolveLogTarget(guild, 'server'))?.enabled).toBe(false);
    expect((await resolveLogTarget(guild, 'server'))?.channelId).toBeNull();
    state.loggingEvents = only('server');
    expect((await resolveLogTarget(guild, 'server'))?.enabled).toBe(true);
    state.loggingEvents = null;
  });
});
