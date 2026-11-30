import { defaultTranslator, type Translator } from '../i18n/catalog.js';
import { LOGGING_EVENTS, MODULE_LABELS, type LoggingEvent, type LoggingEvents, type ModulesEnabled } from './types.js';

/**
 * Nama & deskripsi modul sesuai bahasa server.
 *
 * Berada di berkas sendiri, bukan di `types.ts`, karena `types.ts` tidak boleh
 * mengimpor modul i18n: `i18n` memuat service bahasa yang membaca config, jadi
 * impor balik dari `types.ts` membuat siklus yang membuat `MAX_VOLUME` (dan
 * konstanta lain di `types.ts`) terbaca `undefined` saat skema zod dibangun.
 */

/** Nama modul sesuai bahasa server. */
export function moduleLabel(key: keyof ModulesEnabled, t: Translator = defaultTranslator): string {
  return t(MODULE_LABELS[key].labelKey);
}

/** Deskripsi modul sesuai bahasa server. */
export function moduleDescription(
  key: keyof ModulesEnabled,
  t: Translator = defaultTranslator,
): string {
  return t(MODULE_LABELS[key].descriptionKey);
}

/** Label satu kelompok log (`/setup logging`) sesuai bahasa server. */
export function loggingEventLabel(event: LoggingEvent, t: Translator = defaultTranslator): string {
  return t(`config.event.${event}`);
}

/**
 * Ringkasan kelompok yang dicatat, untuk field embed.
 *
 * `null` = semua, yang juga perilaku server lama; "tidak ada" bukan
 * `null`, jadi embed tidak pernah berbohong bahwa log mati kalau modulnya mati.
 */
export function loggingEventsSummary(events: LoggingEvents, t: Translator = defaultTranslator): string {
  if (events === null) return t('config.value.loggingAll');

  const on = LOGGING_EVENTS.filter((event) => events[event]);
  if (on.length === 0) return t('config.value.loggingNone');
  if (on.length === 1) return loggingEventLabel(on[0]!, t);

  return on.map((event) => loggingEventLabel(event, t)).join(', ');
}