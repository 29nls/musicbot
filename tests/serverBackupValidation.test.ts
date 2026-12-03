import { describe, expect, it } from 'vitest';
import { SNAPSHOT_VERSION } from '../src/modules/serverbackup/types.js';
import { BackupValidationError, validateName, validateSnapshot } from '../src/modules/serverbackup/validation.js';

describe('validateSnapshot', () => {
  it('menerima snapshot valid', () => {
    const snap = {
      version: SNAPSHOT_VERSION,
      createdAt: '2026-11-23T00:00:00.000Z',
      guild: { name: 'G', icon: null, verificationLevel: 0, defaultMessageNotifications: 0, explicitContentFilter: 0, afkChannelId: null, afkTimeout: 300, systemChannelId: null, rulesChannelId: null, publicUpdatesChannelId: null },
      roles: [],
      categories: [],
      channels: [],
      emojis: [],
      stickers: [],
    };
    expect(() => validateSnapshot(snap)).not.toThrow();
  });

  it('menolak version tidak didukung', () => {
    const snap = { version: 999, createdAt: 'x', guild: {}, roles: [], categories: [], channels: [], emojis: [], stickers: [] };
    expect(() => validateSnapshot(snap)).toThrow(BackupValidationError);
  });

  it('menolak field wajib hilang', () => {
    expect(() => validateSnapshot({ version: SNAPSHOT_VERSION })).toThrow(BackupValidationError);
  });
});

describe('validateName', () => {
  it('null untuk kosong', () => {
    expect(validateName(null)).toBeNull();
    expect(validateName('   ')).toBeNull();
  });
  it('null untuk valid', () => {
    expect(validateName('my backup')).toBeNull();
  });
  it('pesan untuk terlalu panjang', () => {
    expect(validateName('a'.repeat(61))).toBe('backup.err.nameTooLong');
  });
});