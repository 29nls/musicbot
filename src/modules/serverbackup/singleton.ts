import { getPrisma } from '../../services/database.js';
import { PrismaServerBackupRepository } from './repository.js';
import { ServerBackupService } from './service.js';

let service: ServerBackupService | undefined;

export function getServerBackupService(): ServerBackupService {
  if (!service) {
    service = new ServerBackupService(new PrismaServerBackupRepository(getPrisma()));
  }
  return service;
}