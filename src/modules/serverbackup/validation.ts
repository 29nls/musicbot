import {
  SNAPSHOT_VERSION,
  type ServerSnapshot,
} from './types.js';

export class BackupValidationError extends Error {
  constructor(
    public key: string,
    public params?: Record<string, string | number>,
  ) {
    super(key);
    this.name = 'BackupValidationError';
  }
}

const isString = (v: unknown): v is string => typeof v === 'string';
const isArray = (v: unknown): v is unknown[] => Array.isArray(v);

export function validateSnapshot(data: unknown): ServerSnapshot {
  if (!data || typeof data !== 'object') {
    throw new BackupValidationError('backup.err.invalidSnapshot');
  }
  const d = data as Record<string, unknown>;
  if (d.version !== SNAPSHOT_VERSION) {
    throw new BackupValidationError('backup.err.unsupportedVersion', {
      version: String(d.version ?? ''),
    });
  }
  if (!isString(d.createdAt)) {
    throw new BackupValidationError('backup.err.invalidSnapshot');
  }
  if (!d.guild || typeof d.guild !== 'object') {
    throw new BackupValidationError('backup.err.invalidSnapshot');
  }
  if (!isArray(d.roles) || !isArray(d.categories) || !isArray(d.channels) || !isArray(d.emojis) || !isArray(d.stickers)) {
    throw new BackupValidationError('backup.err.invalidSnapshot');
  }
  return d as unknown as ServerSnapshot;
}

export function validateName(name: string | null): string | null {
  if (name === null) return null;
  const trimmed = name.trim();
  if (trimmed === '') return null;
  if (trimmed.length > 60) {
    return 'backup.err.nameTooLong';
  }
  return null;
}