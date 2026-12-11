# DESIGN.md: arah visual dashboard Harmony

Berlaku untuk `dashboard/`. Filter slop-nya ada di `.agents/skills/antislop/`;
dokumen ini memberi arah, bukan aturan tambahan.

Mode antislop sesi redesign ini: **after** (audit setelah selesai; user langsung
memerintahkan eksekusi tanpa memilih mode, subagent tidak bertanya ke user,
instruksi orkestrator Task HARMONY-SPOTIFY).

## Apa ini

Dashboard web untuk admin server Discord: memilih server, melihat konfigurasi bot,
mengubahnya, dan membaca hasil audit. Bukan halaman pemasaran, bukan aplikasi
konsumen. Orang datang untuk menyelesaikan satu hal lalu pergi.

## Posisi merek

**Harmony gelap di atas ground hitam, panel dan kartu abu gelap, satu hijau
primer per layar.** Referensi visual resmi: **open.spotify.com** (web player).
Landing publik memakai pola layar masuk Spotify: ground hitam, kartu gelap
terpusat, satu CTA hijau. Interior (`/servers/*`) memakai pola web player:
sidebar 232px dan panel konten terpisah di atas ground hitam, kartu elevated
`#1f1f1f`, aksi utama hijau `#1ed760`. Alasan satu baris: web player referensi
adalah alat kerja gelap dengan hierarki aksi yang jelas, dan dashboard ini juga
alat kerja, bukan halaman jualan.

**Dial: ENERGY 2 / RHYTHM 2 / MOTION 2.** Satu fokus per layar (kartu masuk;
daftar server; form pengaturan), motion hanya hover/focus tombol, hover kartu,
dan skeleton musik yang sudah ada. Alasan: hijau primer dan kartu gelap sudah
memberi energi; menambah animasi lain akan mengalihkan dari pekerjaan.

Alasan satu baris per keputusan visual utama:

| Keputusan | Alasan |
| --- | --- |
| Ground `#000000` | background root web player terukur (`background-color:#000` pada grid shell) |
| Panel `#121212` | `--background-base` Encore terukur |
| Kartu `#1f1f1f`, hover `#2a2a2a` | `--background-elevated-base` / `--background-elevated-highlight` terukur |
| Satu hijau `#1ed760` untuk aksi primer | `--essential-bright-accent` terukur; teks hitam di atasnya kontras 10.94 |
| Tombol pill penuh | `--encore-border-radius-rounded` = `9999px` terukur |
| Kartu radius 8px | `--encore-corner-radius-larger-2` = `8px` terukur |
| Sidebar 232px | `--left-sidebar-width: 232` terukur di CSS web player |
| Tipografi fallback Spotify | `SpotifyMixUI` proprietary, hanya stack fallback yang diukur yang dipakai |
| Tanpa loader/gate/kanvas di landing | layar masuk nyata adalah kartu OAuth; mengarang lapisan dekoratif melanggar antislop |

## Angka referensi terukur (2026-12-11)

Diambil dengan curl (UA Chrome) dari halaman hidup `https://open.spotify.com/`
dan stylesheet yang benar-benar dipakai halaman:

- `https://open.spotifycdn.com/cdn/build/web-player/web-player.2f43fda2.css`
  (535601 byte).
- `https://accounts.spotify.com/en/login` dengan
  `https://accounts.scdn.co/authn-web/_next/static/css/770f76e9f1d3f942.css`
  (227581 byte) sebagai pembanding layar masuk.

Halaman `open.spotify.com` memakai `encore-dark-theme encore-layout-themes`.
Nilai light/dark di bundle login tidak dipakai karena referensi aplikasi adalah
web player yang gelap.

- `--background-base` = `#121212` (nilai pertama, tema gelap).
- `--background-highlight` = `#1f1f1f`;
  `--background-elevated-base` = `#1f1f1f`;
  `--background-elevated-highlight` = `#2a2a2a`;
  `--background-elevated-press` = `#191919`;
  `--background-press` = `#000`.
- `--text-base` = `#fff`; `--text-subdued` = `#b3b3b3`;
  `--text-positive` = `#1ed760`; `--text-negative` = `#f3727f`;
  `--text-warning` = `#ffa42b`; `--text-announcement` = `#539df5`.
- `--essential-bright-accent` = `#1ed760`;
  `--essential-subdued` = `#7c7c7c`.
- Radius: `--encore-border-radius-rounded` = `9999px`;
  `--encore-corner-radius-larger-2` = `8px`;
  `--encore-corner-radius-base` = `4px`.
- Kontrol: `--encore-control-size-base` = `48px`;
  `--encore-control-size-smaller` = `32px`.
- Spacing: `--encore-spacing-tighter-2` = `8px`,
  `--encore-spacing-base` = `16px`,
  `--encore-spacing-looser-2` = `24px`,
  `--encore-spacing-looser-3` = `32px`.
- Shell: aturan panel kiri memuat `--left-sidebar-width: 232` dan
  `border-radius: 8px`; grid shell memakai `padding: var(--panel-gap)` dengan
  ground `#000`. Nilai `--panel-gap` diisi runtime dan tidak terbaca dari bundle
  CSS, jadi jarak 8px di Harmony adalah pilihan implementasi yang mengikuti pola
  panel terpisah, bukan klaim pengukuran langsung.
- Font: `--encore-body-font-stack` memakai `SpotifyMixUI` (proprietary) lalu
  `--fallback-fonts` = `Helvetica Neue, helvetica, arial, Hiragino Sans,
  Hiragino Kaku Gothic ProN, Meiryo, MS Gothic, Apple Color Emoji,
  Segoe UI Emoji, Noto Color Emoji`. Hanya stack fallback itu yang dipakai;
  file font Spotify tidak disalin.

## Palet token final

Satu blok `:root` di `dashboard/app/globals.css` adalah satu-satunya sumber
warna. Komponen memakai `var(--...)`.

| Token | Nilai | Sumber / peran |
| --- | --- | --- |
| `--bg` | `#000000` | ground root web player |
| `--surface` | `#1f1f1f` | kartu elevated (`--background-elevated-base`) |
| `--surface-2` | `#121212` | panel sidebar/konten (`--background-base`) |
| `--surface-3` | `#2a2a2a` | hover kartu (`--background-elevated-highlight`) |
| `--ink` | `#ffffff` | teks utama (`--text-base`) |
| `--muted` | `#b3b3b3` | teks sekunder (`--text-subdued`) |
| `--accent` | `#1ed760` | aksi primer (`--essential-bright-accent`) |
| `--accent-hover` | `#3be477` | hover aksi primer (`--background-elevated-highlight` pada varian hijau) |
| `--accent-press` | `#1abc54` | tekan aksi primer (`--background-press` pada varian hijau) |
| `--accent-ink` | `#000000` | teks di atas hijau (kontras terukur) |
| `--accent-soft` | `#14351f` | latar hover outline, turunan hijau |
| `--line` | `#2a2a2a` | batas kartu/pemisah pasif |
| `--line-strong` | `#7c7c7c` | batas kontrol (`--essential-subdued`) |
| `--field-bg` | `#121212` | latar input/select/textarea |
| `--card-ring` | `#ffffff14` | ring tipis kartu, turunan `--background-tinted` |
| `--radius-card` | `8px` | `--encore-corner-radius-larger-2` |
| `--radius-pill` | `9999px` | `--encore-border-radius-rounded` |
| `--ok-bg`/`--ok-fg`/`--ok-line` | `#12351f`/`#7be3a4`/`#2f6f47` | status berhasil, gelap |
| `--warn-bg`/`--warn-fg`/`--warn-line` | `#35260c`/`#ffc46b`/`#7a5a1e` | status peringatan, gelap |
| `--bad-bg`/`--bad-fg`/`--bad-line` | `#371419`/`#ff9aa2`/`#7e2a33` | status gagal, gelap |

### Kontras terukur

Dihitung dengan skrip luminansi WCAG dari hex final sebelum token ditulis:

```text
ink/panel 18.73
ink/surface 16.48
muted/panel 8.93
muted/surface 7.86
accent/panel 9.76
accent/surface 8.59
black/accent 10.94
black/accent-hover 12.55
ok-fg/ok-bg 8.60
warn-fg/warn-bg 9.32
bad-fg/bad-bg 8.14
line-strong/panel 4.49
```

Semua pasangan teks normal di atas >= 4,5:1. `--line` `#2a2a2a` hanya batas
dekoratif kartu; batas kontrol memakai `--line-strong` supaya melewati 3:1
terhadap panel. Kalau nilai token berubah, hitung ulang tabel ini.

## Tipografi

Tidak ada aset font yang disalin. Referensi memakai family proprietary
`SpotifyMixUI`, jadi `--font-sans` memakai stack fallback terukur:
`"Helvetica Neue", helvetica, arial, "Hiragino Sans", ... sans-serif`.
`--font-mono` adalah `ui-monospace` stack standar untuk label data teknis
(badge, meta, catatan persetujuan), bukan dekorasi. Heading halaman 32px/700
dengan letter-spacing `-0.02em`; judul kartu 16px/700; teks isi 14px/400.

## Komponen khas

- **App shell** (`.app-shell`): grid `232px minmax(0, 1fr)`, gap 8px, padding
  8px di atas ground hitam. Sidebar dan panel konten sama-sama `#121212` dengan
  radius 8px. Alasan: pola panel terpisah web player memisahkan navigasi dari
  pekerjaan tanpa menambah header global.
- **Sidebar** (`.app-sidebar`): wordmark teks "Harmony" (bukan aset logo),
  nav ke tujuan nyata, dan form keluar POST di bawah. Item aktif memakai teks
  putih, latar `#1f1f1f`, dan garis kiri hijau. Alasan: web player menandai
  halaman aktif di sidebar, bukan dengan nav kedua.
- **Topbar** (`.app-topbar`): baris 64px berbatas bawah `--line`, tautan kembali
  berbentuk pill outline saat berada di dalam guild, dan tombol keluar yang
  hanya tampil di mobile. Alasan: satu kontrol kembali yang nyata, bukan panah
  mati.
- **Layar masuk** (`.login-screen` + `.login-card`): ground hitam, kartu
  `#121212` berbatas `--line`, judul 32px, satu CTA pill hijau penuh, error
  `role="alert"`, catatan persetujuan mono, `EnvBadge`. Alasan: pola kartu
  terpusat layar masuk Spotify, satu aksi primer.
- **Daftar server** (`.guild-grid` + `.guild-card`): grid kartu
  `minmax(220px, 1fr)`, ikon 96px radius 4px, nama, badge status, pill
  "Buka pengaturan" di dalam satu tautan kartu. Server tanpa izin tetap tampil
  sebagai kartu statis. Alasan: pola kartu library web player, dan status izin
  tetap terlihat tanpa tautan palsu.
- **Interior**: panel `#121212`, kartu kerja `#1f1f1f`, input `#121212` dengan
  batas `--line-strong`, tombol simpan pill hijau, tombol sekunder outline.
  Alasan: kontrol gelap referensi tetap terbaca tanpa mengubah alur form.
- **Tanpa WebGL/loader/age-gate**: layar masuk referensi adalah form, bukan
  halaman pemasaran. Mengarang lapisan dekoratif akan melanggar antislop.

## State yang wajib ada

- **Kosong**: server tanpa hasil, guild tanpa channel, antrean kosong, playlist
  kosong. Jelaskan kenapa kosong dan langkah berikutnya (perilaku lama, tidak berubah).
- **Memuat**: skeleton musik (satu-satunya gradien yang diizinkan, indikator
  memuat), tombol `disabled` saat `busy`. Landing tidak punya loader karena
  kontennya server-render sinkron dengan pemeriksaan sesi.
- **Gagal**: error login `role="alert"` di kartu (token `--bad-*`), notice status
  interior, satu langkah yang bisa dilakukan.
- **Hanya baca**: saat Discord tidak menjawab, form tetap tampil, kontrol
  `disabled`, dengan kalimat alasannya (perilaku lama, tidak berubah).

## Teks dan suara

- Bahasa mengikuti katalog `dashboard/lib/messages.ts` (`id` dan `en`); teks
  landing memakai kunci `login.*`, navigasi memakai `nav.*`.
- Kunci `gate.*` (16 entri, id+en) masih yatim: tidak ada pemakai di
  `dashboard/app`/`dashboard/components`. Dibiarkan sesuai keputusan redesign
  sebelumnya; menghapusnya adalah perubahan i18n terpisah.
- Tanpa em dash di teks UI. Tanpa statistik atau testimonial palsu.
- Tanpa kata pemasaran: seamless, powerful, revolusioner, AI-powered.
- Nama modul dan field memakai katalog bot, supaya dashboard dan `/config`
  tidak berbeda kalimat.

## Yang dilarang

Palet LinkedIn (`#f4f2ee`, `#0a66c2`, `#181817`, `#e4e4e4`), palet Santioni lama,
hex warna di luar blok `:root`, em dash di teks UI, kontrol mati atau tautan
tanpa tujuan, angka tanpa sumber, gradien permukaan dekoratif, glassmorphism,
glow, bayangan besar, dan aset logo/favicon/font referensi (teks merek sendiri
saja). Dark-only adalah keputusan sadar: tidak ada toggle tema karena dashboard
belum punya preferensi tema dan menambahkannya adalah fitur spekulatif
(AGENTS.md §2).

## Mobile

Di bawah 900px shell menjadi satu kolom: sidebar berubah menjadi baris horizontal
dengan wordmark dan nav, panel konten kehilangan radius, dan tombol keluar pindah
ke topbar. Di bawah 820px `.music-grid` menjadi satu kolom; di bawah 560px grid
server menjadi satu kolom dan padding kartu masuk mengecil. Belum pernah
diperiksa visual di perangkat nyata; klaim mobile hanya sampai kode dan media
query yang terverifikasi, dinyatakan NOT TESTED di laporan.

## Status implementasi

Sudah sesuai (HARMONY-SPOTIFY Phase 1): token `:root` Spotify tunggal, layout
tanpa wrapper max-width, app shell sidebar 232px, landing kartu gelap, daftar
server berbentuk grid kartu, semua halaman interior dibungkus shell, kontras
terukur pada tabel di atas.

Belum sesuai / batasan sadar:

- Visual mobile, OAuth, dan playback end-to-end belum diuji di lingkungan ini
  (tanpa Redis/Lavalink lokal); dinyatakan NOT TESTED, bukan PASS.
- Phase 2 (kartu section `ConfigForm`, kartu now-playing `MusicDashboard`) masih
  memakai token gelap tetapi belum dirapikan menjadi kartu penuh.
- Nilai `--panel-gap` referensi tidak terbaca dari bundle CSS; gap 8px adalah
  pilihan implementasi seperti dicatat di atas.