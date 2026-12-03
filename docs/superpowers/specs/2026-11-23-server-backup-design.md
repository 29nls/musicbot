# Desain: Backup & Restore Struktur Server Discord

Tanggal: 2026-11-23
Status: Disetujui (brainstorming selesai)

## 1. Intent & Why

Menambahkan fitur `/backup` yang menyimpan snapshot **struktur server** (kategori, channel, role, permission overwrite, emoji/stiker) ke database dan/atau file, lalu bisa di-restore. Dua skenario utama:

1. **Duplikat struktur ke server baru** — ekspor file JSON lalu import di guild lain.
2. **Restore setelah raid** — snapshot terbaru di DB dipakai untuk memulihkan struktur yang dihapus/diubah.

Bukan tujuan: backup pesan (arsip opsional, fase berikutnya) dan mapping role ke member (terlalu besar/rate-limited untuk v1).

## 2. Goals / Non-goals / Anti-goals

**Goals**
- Snapshot struktur server yang bisa di-restore sebagian atau penuh.
- Restore di guild yang sama (raid recovery) dan di guild lain (duplikasi).
- Aman: konfirmasi tombol sebelum restore (destruktif), retensi snapshot, izin Manage Server.

**Non-goals (v1)**
- Pesan, thread, scheduled events, webhook, integrasi.
- Penugasan role ke member.
- Auto-snapshot terjadwal (fase berikutnya; v1 manual + bisa dipicu).
- Restore sebagian per-channel (v1 = all-or-nothing dengan opsi skip yang sudah ada).

**Anti-goals**
- Tidak membuat bot bisa "undo" perubahan member individual (Discord tidak menyediakan).
- Tidak menyimpan data pribadi member (hanya struktur).

## 3. Pendekatan yang dipilih

**A. Snapshot di DB + file opsional (hybrid)** — disetujui user.

Alternatif yang ditolak:
- B (file-only): raid recovery lemah.
- C (auto-snapshot terjadwal): terlalu besar untuk v1; bisa ditambah nanti di atas A.

## 4. Skema data

Tabel baru `server_backup` (Prisma model `ServerBackup`):

- `id` Int autoincrement
- `guildId` VarChar(20)
- `name` VarChar(60) nullable (label user)
- `createdBy` VarChar(20)
- `createdAt` DateTime
- `data` Json (snapshot)
- index `[guildId, createdAt(sort: Desc)]`

Retensi: maksimal 5 snapshot per guild; saat membuat baru, hapus yang paling lama (mirip pola retention tiket). `expiresAt` tidak dipakai; retensi berbasis jumlah.

## 5. Skema snapshot (JSON)

```json
{
  "version": 1,
  "guild": { "name": "...", "icon": "...", "verificationLevel": 2, "defaultMessageNotifications": 0, "explicitContentFilter": 0, "afkChannelId": null, "afkTimeout": 300, "systemChannelId": null, "rulesChannelId": null, "publicUpdatesChannelId": null },
  "roles": [ { "id": "oldId", "name": "...", "color": 0, "hoist": false, "position": 5, "permissions": "bitfield", "mentionable": false, "managed": false } ],
  "categories": [ { "id": "oldId", "name": "...", "position": 0, "permissionOverwrites": [ { "id": "oldRoleIdOrMemberId", "type": 0|1, "allow": "bitfield", "deny": "bitfield" } ] } ],
  "channels": [ { "id": "oldId", "type": 0, "name": "...", "topic": null, "position": 0, "parentId": "oldCategoryId", "nsfw": false, "rateLimitPerUser": 0, "permissionOverwrites": [...] } ],
  "emojis": [ { "id": "oldId", "name": "...", "animated": false, "roles": ["oldRoleId"], "image": "base64 or url" } ],
  "stickers": [ { "id": "oldId", "name": "...", "description": "...", "tags": "...", "formatType": 1, "image": "base64" } ]
}
```

Catatan:
- `managed` role (bot/integration) dilewati saat restore.
- `@everyone` role tidak dibuat ulang; dipakai untuk permission overwrite yang menunjuk guild id.
- Posisi channel/role dibuat ulang berdasarkan `position` dengan delay kecil (rate limit).
- Emoji/stiker: Discord butuh upload gambar; simpan URL CDN saat backup (bisa diambil ulang saat restore) — lebih ringan daripada base64. Kalau URL kedaluwarsa, restore gagal untuk item itu dan dilaporkan.

## 6. Modul & command

Modul baru `src/modules/serverbackup/`:
- `types.ts` — Snapshot, BackupRecord, konstanta (MAX_SNAPSHOTS_PER_GUILD=5, dll.)
- `repository.ts` — PrismaServerBackupRepository
- `service.ts` — ServerBackupService (createSnapshot, list, get, delete, restore)
- `mapping.ts` — snapshot ↔ guild (create roles/channels/emojis)
- `embeds.ts` — renderer
- `validation.ts` — validasi input (nama, dll.)
- `singleton.ts`
- `index.ts`

Command `src/commands/admin/backup.ts` (admin, Manage Server), subcommand:
- `create [name]` — snapshot + simpan DB + tawarkan download file
- `list` — daftar snapshot
- `restore <id>` — konfirmasi tombol lalu restore di guild ini
- `import` — baca file JSON yang di-attach user, restore di guild ini
- `export <id>` — kirim file JSON
- `delete <id>` — hapus snapshot

Izin bot baru: Manage Channels, Manage Roles, Manage Emojis and Stickers. Perlu update `src/commands/admin/_shared.ts` ADMIN_PERMISSIONS dan `tests/invitePermissions.test.ts` (angka undangan berubah).

## 7. Alur restore

1. Load snapshot, validasi version.
2. Buat role baru (skip managed & @everyone), simpan mapping oldId→newId.
3. Buat kategori, lalu channel non-kategori, set parent via mapping, permission overwrite via mapping (member id yang tidak ada dilewati).
4. Buat emoji/stiker (upload dari URL); laporkan yang gagal.
5. Terapkan pengaturan guild (verification level, dll.) — opsional, default skip kecuali user centang.
6. Kirim ringkasan: dibuat X role, Y channel, Z emoji, W gagal.

Rate limit: gunakan delay 250ms antar create; batch 5. Tangani 429 dengan retry-after.

## 8. Keamanan & izin

- Command `setDefaultMemberPermissions(ManageGuild)`.
- Restore butuh konfirmasi tombol (component router) dengan timeout 60 detik.
- Restore menolak kalau ada snapshot version tidak didukung.
- Tidak menyimpan token/secret.

## 9. Privasi

Snapshot tidak berisi userId member (kecuali permission overwrite type=1 yang menunjuk member — itu data pribadi). Keputusan: simpan overwrite member-type juga? Untuk raid recovery berguna (permission per member). Tapi privasi §12: data member harus bisa dihapus. Keputusan: simpan, tapi `/data-delete` membersihkan overwrite yang menunjuk user yang dihapus dari semua snapshot guild itu (atau hapus snapshot). Sederhana: `/data-delete` menghapus seluruh snapshot guild yang dibuat user itu? Lebih aman: saat data-delete, hapus snapshot yang `createdBy == userId`. Untuk overwrite member-type di snapshot orang lain, biarkan (itu permission config, bukan data pribadi dalam arti profil).

## 10. i18n

Tambah kunci `backup.*` di catalog (id+en), commandTranslations untuk nama/deskripsi, dan tes localization yang memindai `src/commands/admin/backup.ts`.

## 11. Tes

- Unit: mapping snapshot→domain, validation, retention (5 snapshot).
- Service: create/list/delete/restore dengan mock repository & mock guild (discord.js).
- Command payload test (nama unik, permission).
- invitePermissions test (angka baru).

## 12. Yang diserahkan ke builder

- Detail struktur folder/file, nama fungsi, signature.
- Strategi retry rate limit.
- Format file export (attachment name `backup-<guildId>-<timestamp>.json`).
- Apakah emoji upload dari URL atau butuh fetch buffer (Discord.js `guild.emojis.create` menerima URL/buffer).
- Komponen konfirmasi restore (tombol) dan routing di componentRouter.

## 13. Risiko

- Rate limit Discord saat membuat banyak channel → restore lama; mitigasi: delay + progress edit.
- Emoji URL CDN bisa kedaluwarsa → restore sebagian gagal; laporkan.
- Restore di guild dengan limit channel/role → gagal sebagian; laporkan.
- Permission bot kurang → pre-check sebelum restore.