# HARMONY-RESEARCH-002 — riset ekosistem: rilis, advisory, teknologi peningkatan kualitas

TASK ID: HARMONY-RESEARCH-002 / AGENT: harmony-orchestrator (konsolidasi: riset web mandiri + 2 laporan specialist) / DATE: 2026-12-06 / BASELINE COMMIT: e4daeb0 (fix/ci-lint-config)
MODE: read-only. Tidak ada upgrade, install, atau perubahan dependency dijalankan.

## Baseline stack (terukur lokal)

| Paket | Terpasang (lock) | Range manifest | Terbaru npm (dicek 2026-12-06) |
|---|---|---|---|
| discord.js | 14.27.0 | ^14.27.0 | **14.28.1** (14.28.0: 30-10-2026, 14.28.1: 03-11-2026) |
| shoukaku | 4.3.0 | ^4.3.0 | 4.3.0 (sudah terbaru) |
| @discordjs/voice | 0.19.2 | ^0.19.2 | 0.19.2 (sudah terbaru) |
| prisma / @prisma/client | 7.10.0 | ^7.10.0 | 7.10.1 (patch); 8.x masih rc |
| ioredis | 6.0.0 | ^6.0.0 | 6.1.1 (minor) |
| zod | 4.6.5 | ^4.6.5 | 4.6.7 (patch) |
| pino | 10.3.1 | ^10.3.1 | 10.4.0 (minor) |
| next (dashboard) | 15.5.27 | ^15.5.0 | **15.5.29** (backport LTS, 03-11-2026); latest: 16.5.0 |
| react / react-dom | 19.3.0 | ^19.1.0 | 19.3.1 (patch) |
| typescript (dev) | 6.0.3 | — | 7.0.2 (mayor, dev-only) |
| vitest (dev) | 5.0.3 | — | 5.1.2 (minor) |
| Node | 24.22.3 host, node:24-alpine image | engines >=24 | tidak diubah |
| Postgres / Redis image | postgres:16-alpine, redis:7-alpine | pinned | tidak diubah |
| Lavalink | `ghcr.io/lavalink-devs/lavalink:4-alpine`, plugin youtube-source **1.18.2** (terbaru, 27-07-2026), lavasrc **4.8.3** (terbaru, 22-05-2026), soundy 1.1.1 | pinned | versi server berjalan tidak bisa diverifikasi (docker access BLOCKED) |

## 1. Security advisories (npm audit, dijalankan nyata 2026-12-06)

### Root: 19 (1 critical, 8 high, 10 moderate) — Dashboard: 20 (2 critical, 8 high, 10 moderate)

| Advisory | Paket | Range rentan | Kita | Severity | Fix |
|---|---|---|---|---|---|
| GHSA-2464-fhr4-w9xw | next | >=10.0.0 <=15.5.27 | 15.5.27 | **critical** — RCE tak terautentikasi di Image Optimization API saat SVG dipakai | 15.5.28+ |
| GHSA-p3m5-59mp-jv5r | next | >=13.0.0 <=15.5.27 | 15.5.27 | **high** — DoS App Router via Server Actions | 15.5.28+ |
| GHSA-7qx7-33qx-rqx2 | next | >=15.0.0 <=15.5.28 | 15.5.27 | moderate — SVG rejection bypass image optimization | 15.5.29 |
| GHSA-f3mh-rxg3-f5g2 | next | >=15.0.0 <=15.5.28 | 15.5.27 | moderate — HttpOnly cookie exposure, Edge runtime | 15.5.29 |
| GHSA-pc58-hwjq-p385 | next | <=15.5.28 | 15.5.27 | moderate — cross-client response injection (self-hosted) | 15.5.29 |
| GHSA-mrhx-c7xc-m3w5 | zod | <4.6.6 | 4.6.5 | high — memory exhaustion validasi koleksi besar | 4.6.6+ |
| transitif @prisma/config | effect 3.20.0, deepmerge-ts 7.1.5 | effect <=3.22.0; deepmerge-ts <8.0.0 | via prisma 7.10.0 | high — ReDoS Schema.TemplateLiteral; stack exhaustion merge | prisma 7.10.1 → deepmerge-ts 8.0.2 FIXED, effect 3.20.0 MASIH rentan |
| transitif mysql2 | 3.15.3 (via prisma) | <=3.23.0 | via prisma 7.10.0 | high — auth plugin downgrade bocor kredensial plaintext; zlib bomb | prisma 7.10.1 (mysql2 3.24.4) |
| undici | transitif (discord.js) | 4.0.0–6.29.0 | 6.29.0 via discord.js | high — DoS EventSource/content-encodings, TLS cert bypass, PONG buffering | lock refresh ke 6.29.1 (bukan dari next) |
| postcss | transitif (next) | <=8.5.22 | 8.4.31 via next, 8.5.29 via vite | high — XSS `</style>`, arbitrary file read via sourceMappingURL, path traversal | override 8.5.34; next 15.5.29 MASIH pin 8.4.31; build-time only |
| cross-spawn | transitif | 7.0.0–7.1.0 | 7.0.6 via eslint/prisma | critical — command injection Windows | 7.1.1+ (7.1.2 tersedia) |

Catatan audit:
- `fixAvailable=true` bukan berarti patch murni: untuk `effect`/`postcss` npm menyarankan downgrade/mayor (Prisma 6.12 / Next 16.5). Residual harus diselesaikan dengan override yang diuji, bukan `npm audit fix --force`.
- Root dan dashboard audit dijalankan dua-duanya (aturan proyek); keduanya 19/20 temuan dengan set yang hampir identik.
- **Mitigasi eksposur saat ini (terukur):** dashboard tidak memakai `next/image` untuk aset eksternal (hanya komentar di `dashboard/app/servers/page.tsx:141,144`), jadi jalur RCE image-optimization SVG tidak aktif. Dashboard publish loopback only (`127.0.0.1:3000:3000`, docker-compose.yml:118), jadi permukaan jaringan kecil. Ini mitigasi, bukan perbaikan.
- `effect` dan `postcss` adalah rantai **dev/build**: `@prisma/config` ditandai `devOptional` (CLI), `postcss` dipakai Next saat build. Tidak ada bukti jalur runtime bot yang mengeksploitasinya, tetapi supply-chain CI tetap perlu ditutup.

### Simulasi resolusi (BUKAN upgrade; `--package-lock-only` di scratch, 2026-12-06)

| Skenario | Root | Dashboard |
|---|---|---|
| Baseline nyata | 19 (1 critical, 8 high, 10 moderate) | 20 (2 critical, 8 high, 10 moderate) |
| Patch semver saja (tanpa override) | 13 (0 critical, **3 high**, 10 moderate) | 15 (0 critical, **4 high**, 11 moderate) |
| Patch + `overrides.effect=3.22.6` + `overrides.postcss=8.5.34` | **10 (0 critical, 0 high)**, 10 moderate | **10 (0 critical, 0 high)**, 10 moderate |

- Sisa 10 moderate = toolchain lint/dev (`@typescript-eslint/*`, `minimatch`, `fast-uri`, `eslint`) — bukan runtime; perlu bump toolchain terpisah.
- Tanpa override: high yang tersisa adalah `effect` (via `@prisma/config`), `postcss` (via Next), `prisma` (agregat). Simulasi override menutup semuanya **pada resolusi**, bukan pada build.
- Override berada di luar pin exact `@prisma/config` (effect `3.20.0`) dan `next` (postcss `8.4.31`), jadi wajib divalidasi `prisma generate`/`validate`, typecheck, test, dan `next build` sebelum dianggap PASS.

### Kompatibilitas patch yang direkomendasikan (semver-compatible, no breaking)

| Paket | Dari → Ke | Bukti kompatibilitas |
|---|---|---|
| next | 15.5.27 → **15.5.29** | dist-tag `backport` = 15.5.29; peer react ^19.0.0 ok; engines Node >=20 ok. Menutup RCE/DoS; **tidak** menutup postcss (masih pin 8.4.31) |
| zod | 4.6.5 → **4.6.7** | patch; menutup GHSA-mrhx |
| @prisma/client + prisma | 7.10.0 → **7.10.1** | patch; deepmerge-ts 8.0.2 + mysql2 3.24.4 FIXED; effect tetap 3.20.0 → perlu override 3.22.6 |
| discord.js | 14.27.0 → **14.28.1** | minor; engines Node >=18 ok; 14.28.0 additive (invites, BaseChannel.permissions), 14.28.1 bugfix scope permission; refresh lock `undici` ke 6.29.1 |
| react/react-dom | 19.3.0 → **19.3.1** | patch |
| ioredis | 6.0.0 → **6.1.1** | minor; engines Node >=20 ok |
| pino | 10.3.1 → 10.4.0 | minor (opsional) |
| vitest (dev) | 5.0.3 → **5.1.2** | minor; menarik vite fix → advisory vite hilang di simulasi |

## 2. Breaking changes di luar patch (JANGAN di-adopt otomatis)

- **Next 16.x (16.5.0 latest):** Cache Components, `proxy.ts` menggantikan middleware, `revalidateTag` berubah, `updateTag`/`refresh` Server-Actions-only. Berisiko untuk flow OAuth/session dashboard. NEXT-15 maintenance LTS berlanjut; upgrade terpisah, bukan hygiene.
- **discord.js v15:** masih `dev`/canary (tidak ada tag stable `latest` v15). Perubahan: `ready`→`clientReady`, opsi shard pindah ke `ws`, `ephemeral`/`fetchReply` dihapus. Tidak untuk produksi.
- **TypeScript 7.0.2:** mayor, dev-only; jangan angkat tanpa evaluasi sendiri.
- **Prisma 8:** masih rc.

## 3. Perubahan platform Discord yang relevan produk (terverifikasi dari sumber Discord)

1. **DAVE / E2EE voice wajib sejak 1 Mar 2026.** Klien tanpa DAVE ditolak voice gateway dengan close code 4017. Lavalink 4.2.0 adalah rilis pertama dengan DAVE; voice state wajib punya `channelId`. **Kompatibilitas kita:** shoukaku 4.3.0 (28-02-2026) adalah rilis pertama dengan `channelId` — baseline client sudah memenuhi. **Risiko terbuka:** image `lavalink:4-alpine` = tag mayor (4.x), versi persis di container tidak bisa diverifikasi dari sini (docker access BLOCKED). Jika server < 4.2.0, musik gagal senyap. **Aksi: verifikasi `/version` Lavalink (operator, read-only) — trivial.**
2. **Channel obfuscation live untuk semua bot sejak 16 Nov 2026.** Channel tanpa VIEW_CHANNEL: Gateway kirim `name="___hidden___"`, flag `CHANNEL_OBFUSCATED` (1<<17), single deny overwrite; HTTP `GET /guilds/{id}/channels` omit channel itu. **Temuan kode:** `src/modules/serverbackup/mapping.ts:37-66` membaca seluruh `guild.channels.cache` termasuk nama, topic, permissionOverwrites — snapshot backup bisa berisi `___hidden___` dan overwrite palsu; `dashboard/app/servers/[guildId]/page.tsx:114` dan `dashboard/lib/serverDeps.ts:172` memakai `getGuildChannels` (HTTP) → channel tersembunyi otomatis omit (aman, bukan salah data, tapi daftar pilihan channel bisa kurang lengkap). Tidak ada penanganan `CHANNEL_OBFUSCATED` di repo. **Aksi: hardening serverbackup (skip/flag channel obfuscated), sisanya watch.**
3. **Voice channel status (now-playing di channel).** Endpoint `PUT /channels/{id}/voice-status` (≤500 char), klarifikasi 29-10-2026: bot yang sudah connected bisa set status dengan `SET_VOICE_CHANNEL_STATUS` walau tanpa `CONNECT`. Catatan komunitas: endpoint tidak resmi terdokumentasi penuh, bisa berubah. **Aksi: kandidat fitur low-cost; eval terpisah.**
4. **Privileged intent review berbasis user sejak 10 Jun 2026.** Threshold 10.000 unique users reachable (bukan 100 server); approval butuh reapply tahunan; App Verification dan intent review terpisah. Kita memakai `GuildMembers`, `MessageContent` (src/client.ts:25-27) + `Guilds`, `GuildModeration`, `GuildVoiceStates`, `GuildMessages`. **Aksi: checklist owner (pastikan jumlah user reachable, jadwal reapply); tidak ada perubahan kode.**
5. **Permission endpoint baru (30-10-2026) dengan implicit masking.** WATCH — belum ada bukti perhitungan permission lokal kita salah.

## 4. Teknologi peningkatan kualitas (evaluasi, bukan adoption)

- **a11y otomatis dashboard:** `@axe-core/playwright` sudah ada di devDependencies root; belum terlihat dipakai di dashboard (devDependencies dashboard tidak punya). Kandidat: satu smoke a11y test per halaman dashboard. Value tinggi, effort rendah.
- **Observability:** pino sudah dipakai; OpenTelemetry kandidat tapi dependency baru → butuh evaluasi terpisah (AGENTS.md §2). Lebih murah: counter produk minimal (command failures by reason, voice-connect failures, reconnect, auth failures) via pino + metrics yang sudah ada.
- **Playwright untuk alur OAuth dashboard:** `playwright` sudah di devDependencies root. Kandidat: satu test E2E login dashboard. Value tinggi (OAuth paling rawan regressi), effort sedang.
- **Kontrak API via zod:** sudah dipakai; tidak perlu dependency baru.

## 5. Rekomendasi berurutan (bukti di atas; tidak ada yang dijalankan)

1. **PATCH SEKARANG (butuh approval owner):** root: `discord.js@14.28.1`, `zod@4.6.7`, `prisma`+`@prisma/client@7.10.1`, `ioredis@6.1.1`, `vitest@5.1.2`, refresh `undici` ke 6.29.1; dashboard: `next@15.5.29`, `react`+`react-dom@19.3.1`, `zod@4.6.7`, `prisma`+`@prisma/client@7.10.1`, `vitest@5.1.2`. Lalu `overrides: { "effect": "3.22.6", "postcss": "8.5.34" }` **hanya jika** `prisma generate/validate`, typecheck, test, dan `next build` lulus — override berada di luar pin exact. Simulasi resolusi: 0 critical / 0 high di dua pohon; 10 moderate tersisa (toolchain dev). Deploy terpisah, butuh window.
2. **VERIFIKASI OPERATOR (read-only):** `/version` Lavalink >= 4.2.0 (DAVE wajib sejak 1 Mar 2026; close code 4017 kalau bukan).
3. **HARDENING berikutnya:** `CHANNEL_OBFUSCATED` di `serverbackup/mapping.ts` + fixture test.
4. **CHECKLIST owner:** privileged intent (10k users, reapply tahunan).
5. **PLAN (terpisah, jangan bundle):** Next 16 migrasi (menutup postcss tanpa override); a11y smoke test; telemetry produk minimal; voice channel status sebagai fitur.
6. **SKIP:** discord.js v15, TypeScript 7, Prisma 8, Activities/Social SDK.

## Sumber

- npm registry (versi, dist-tags, engines, release times): diakses via `npm view` 2026-12-06.
- npm audit root + dashboard: dijalankan 2026-12-06 (output tersimpan di scratch).
- Simulasi resolusi: salinan `package.json`/`package-lock.json` di scratch, `npm install --package-lock-only` + `npm audit --json`; **bukan** upgrade repo, tanpa install node_modules/build.
- Rilis discord.js: feed resmi `github.com/discordjs/discord.js/releases.atom` — 14.28.0 (30-10-2026), 14.28.1 (03-11-2026, fix scope permission).
- Rilis plugin Lavalink: `youtube-source` 1.18.2 (27-07-2026), `lavasrc` 4.8.3 (22-05-2026) — keduanya terbaru.
- [Discord change log](https://docs.discord.com/developers/change-log) — obfuscation 16-11-2026, voice status 29-10-2026, permission endpoints 30-10-2026.
- [Discord support: A/V E2EE enforcement](https://support.discord.com/hc/en-us/articles/38749827197591) — close code 4017, enforcement 3 Mar 2026.
- [Bringing DAVE to All Discord Platforms](https://discord.com/blog/bringing-dave-to-all-discord-platforms) — deadline 1 Mar 2026.
- [Lavalink releases / 4.2.0](https://github.com/lavalink-devs/Lavalink/discussions/1192) — DAVE pertama, `channelId` wajib.
- [Changes to Privileged Intent Access](https://support-dev.discord.com/hc/en-us/articles/40281523410967) — 10.000 users, annual reapply.
- Laporan specialist: `agent/reports/HARMONY-RESEARCH-001.md` (riset web), `agent/reports/HARMONY-PRODUCT-SCAN.md` (product scan).
- Bukti kompatibilitas Lavalink/Shoukaku client: versi baseline terukur; versi server NOT TESTED (BLOCKED docker).

## Batasan

- `web_extract` tidak tersedia (backend search-only); GitHub advisory API 403 (rate limit) — severity/range advisory diambil dari `npm audit --json` (data registry resmi), bukan halaman advisory.
- Docker access BLOCKED: versi Lavalink server, health container, dan log tidak bisa diverifikasi dari sesi ini.
- Tidak ada upgrade yang dijalankan. Semua rekomendasi menunggu owner decision.
- Simulasi override hanya membuktikan resolusi dependency dan `npm audit`; belum membuktikan build/typecheck/test. Status: NOT TESTED untuk build.
