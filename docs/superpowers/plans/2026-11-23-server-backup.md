# Server Backup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tambah fitur `/backup` (snapshot struktur server + restore) sesuai desain `docs/superpowers/specs/2026-11-23-server-backup-design.md`.

**Architecture:** Modul baru `src/modules/serverbackup/` (types, repository, service, mapping, embeds, validation, singleton) + command `src/commands/admin/backup.ts`. Snapshot disimpan di tabel `server_backup` (JSON) dan bisa diekspor ke file. Restore membuat ulang role/channel/emoji dengan mapping ID lama→baru.

**Tech Stack:** TypeScript, discord.js v14, Prisma 7 (PostgreSQL), vitest.

**Spec:** `docs/superpowers/specs/2026-11-23-server-backup-design.md`

## Global Constraints
- Node ≥24, TypeScript strict, ESM + NodeNext.
- Nama perintah kanonik Indonesia (`backup`), terjemahan en di `commandTranslations.ts`.
- Semua teks runtime user-facing lewat katalog `backup.*` (fallback id).
- Izin bot baru: Manage Channels, Manage Roles, Manage Emojis and Stickers → update `tools/invite.mjs` + README angka.
- Retensi: maks 5 snapshot per guild.

## Review Focus
- Restore yang sebagian gagal (emoji URL kedaluwarsa) harus dilaporkan, bukan diam.
- Restore di guild tanpa izin bot harus pre-check, bukan gagal di tengah.
- Snapshot version tidak didukung harus ditolak sebelum menyentuh guild.
- Permission overwrite yang menunjuk member yang sudah keluar harus dilewati.
- Rate limit Discord saat membuat banyak channel harus ditangani (delay + retry).

---

### Task 1: Skema database `ServerBackup`

**Files:**
- Modify: `prisma/schema.prisma`
- Create: migration via `npm run db:migrate` (nama `add_server_backup`)

**Interfaces:**
- Model `ServerBackup` dengan field: `id Int @id @default(autoincrement())`, `guildId String @db.VarChar(20)`, `name String? @db.VarChar(60)`, `createdBy String @db.VarChar(20)`, `createdAt DateTime @default(now())`, `data Json`, index `[guildId, createdAt(sort: Desc)]`, map `server_backup`.

- [ ] **Step 1:** Tambah model ke schema.
- [ ] **Step 2:** `npm run db:migrate` (nama `add_server_backup`).
- [ ] **Step 3:** `npm run typecheck` (Prisma client regenerate).
- [ ] **Step 4:** Commit.

---

### Task 2: Types & validation modul

**Files:**
- Create: `src/modules/serverbackup/types.ts`
- Create: `src/modules/serverbackup/validation.ts`

**Interfaces:**
- `MAX_SNAPSHOTS_PER_GUILD = 5`, `SNAPSHOT_VERSION = 1`.
- Types: `SnapshotOverwrite`, `SnapshotRole`, `SnapshotCategory`, `SnapshotChannel`, `SnapshotEmoji`, `SnapshotSticker`, `SnapshotGuild`, `ServerSnapshot`, `BackupRecord`, `BackupRestoreResult`.
- `BackupValidationError` class (key+params).
- `validateSnapshot(data: unknown): ServerSnapshot` — cek version, field wajib.
- `validateName(name: string | null): string | null` — null kalau kosong/valid, pesan kalau invalid.

- [ ] **Step 1:** Tulis types.ts.
- [ ] **Step 2:** Tulis validation.ts.
- [ ] **Step 3:** Tulis test `tests/serverBackupValidation.test.ts` (version salah, field hilang, nama terlalu panjang).
- [ ] **Step 4:** Run test → pass.
- [ ] **Step 5:** Commit.

---

### Task 3: Repository

**Files:**
- Create: `src/modules/serverbackup/repository.ts`

**Interfaces:**
- `ServerBackupRepository` interface: `create(input: {guildId, name, createdBy, data}): Promise<BackupRecord>`, `listByGuild(guildId): Promise<BackupRecord[]>`, `findById(id): Promise<BackupRecord|null>`, `delete(id): Promise<void>`, `countByGuild(guildId): Promise<number>`, `deleteOldest(guildId, keep): Promise<void>`.
- `PrismaServerBackupRepository` implements via `getPrisma()`.

- [ ] **Step 1:** Tulis repository.ts.
- [ ] **Step 2:** Tulis test repository dengan mock prisma (pola `tests/repositoryWriters.test.ts`).
- [ ] **Step 3:** Run test → pass.
- [ ] **Step 4:** Commit.

---

### Task 4: Snapshot builder (capture)

**Files:**
- Create: `src/modules/serverbackup/mapping.ts` (bagian `buildSnapshot`)

**Interfaces:**
- `buildSnapshot(guild: Guild): Promise<ServerSnapshot>` — ambil roles (skip managed), categories, channels, emojis (URL CDN), stickers (URL CDN), guild settings.

- [ ] **Step 1:** Tulis buildSnapshot.
- [ ] **Step 2:** Test dengan mock guild (object literal) — cek jumlah role/channel/emoji.
- [ ] **Step 3:** Run test → pass.
- [ ] **Step 4:** Commit.

---

### Task 5: Restore mapper

**Files:**
- Modify: `src/modules/serverbackup/mapping.ts` (tambah `restoreSnapshot`)

**Interfaces:**
- `restoreSnapshot(guild: Guild, snapshot: ServerSnapshot): Promise<BackupRestoreResult>` — buat role/channel/emoji, mapping oldId→newId, laporkan gagal.

- [ ] **Step 1:** Tulis restoreSnapshot (roles first, then categories, channels, emojis/stickers).
- [ ] **Step 2:** Test mock guild — cek mapping & failed list.
- [ ] **Step 3:** Run test → pass.
- [ ] **Step 4:** Commit.

---

### Task 6: Service

**Files:**
- Create: `src/modules/serverbackup/service.ts`

**Interfaces:**
- `ServerBackupService(repo)` dengan: `create(guild, userId, name?)`, `list(guildId)`, `get(id)`, `remove(id, guildId)`, `restore(guild, idOrSnapshot, userId)`, `exportJson(record)`, `enforceRetention(guildId)`.

- [ ] **Step 1:** Tulis service.ts.
- [ ] **Step 2:** Test service dengan mock repo + mock guild.
- [ ] **Step 3:** Run test → pass.
- [ ] **Step 4:** Commit.

---

### Task 7: Singleton & index

**Files:**
- Create: `src/modules/serverbackup/singleton.ts`
- Create: `src/modules/serverbackup/index.ts`

- [ ] **Step 1:** Tulis singleton + index (pola tickets).
- [ ] **Step 2:** `npm run typecheck`.
- [ ] **Step 3:** Commit.

---

### Task 8: Command `/backup`

**Files:**
- Create: `src/commands/admin/backup.ts`

Subcommand: create, list, restore, import, export, delete. Manage Server permission. Restore butuh konfirmasi tombol (collector 60s).

- [ ] **Step 1:** Tulis command.
- [ ] **Step 2:** `npm run typecheck`.
- [ ] **Step 3:** Commit.

---

### Task 9: Izin bot & undangan

**Files:**
- Modify: `tools/invite.mjs` (tambah ManageChannels, ManageRoles, ManageEmojisAndStickers jika belum ada — ManageChannels sudah ada via slowmode; tambah ManageRoles, ManageEmojisAndStickers)
- Modify: `README.md` (angka izin baru — jalankan `npm run invite` untuk dapatkan)

- [ ] **Step 1:** Update invite.mjs.
- [ ] **Step 2:** Run `npm run invite` → catat angka.
- [ ] **Step 3:** Update README angka (2 tempat: tabel izin & angka).
- [ ] **Step 4:** Run `npm run test` (invitePermissions).
- [ ] **Step 5:** Commit.

---

### Task 10: i18n

**Files:**
- Modify: `src/modules/i18n/commandTranslations.ts` (tambah `backup`)
- Modify: `src/modules/i18n/catalog.ts` (tambah kunci `backup.*` minimal)

- [ ] **Step 1:** Tambah entry commandTranslations.
- [ ] **Step 2:** Tambah kunci catalog (id; en optional fallback).
- [ ] **Step 3:** `npm run typecheck`.
- [ ] **Step 4:** Commit.

---

### Task 11: Tests & wiring

**Files:**
- Create: `tests/serverBackup*.test.ts`
- Modify: `src/index.ts`? (service lazy, tidak perlu wiring)
- Modify: `src/prune-retention.ts`? (opsional: hapus snapshot expired — skip v1)

- [ ] **Step 1:** Tambah tests.
- [ ] **Step 2:** `npm run test`.
- [ ] **Step 3:** `npm run lint`.
- [ ] **Step 4:** Commit.