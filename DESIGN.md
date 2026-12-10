# DESIGN.md: arah visual dashboard Harmony

Berlaku untuk `dashboard/`. Filter slop-nya ada di `.agents/skills/antislop/`;
dokumen ini memberi arah, bukan aturan tambahan.

Mode antislop sesi redesign ini: **after** (audit setelah selesai, instruksi
orkestrator Task HARMONY-SANTIONI; subagent tidak bertanya ke user).

## Apa ini

Dashboard web untuk admin server Discord: memilih server, melihat konfigurasi bot,
mengubahnya, dan membaca hasil audit. Bukan halaman pemasaran, bukan aplikasi
konsumen. Orang datang untuk menyelesaikan satu hal lalu pergi.

## Posisi merek

**Harmony terasa seperti stage gelap dengan interior terang yang tenang.**
Referensi visual resmi: **santionispirits.com**. Dua zona mengikuti referensi itu:
landing gelap (stage `#1d1d1d`, loader layar penuh, entry-gate dua tombol, hero
canvas) dan interior terang (`/servers/*`, permukaan krem/putih, tinta `#121212`)
untuk form dan tabel, mengikuti pola `TasteUI` referensi yang memang terang untuk
konten. Alasan satu baris: suasana stage hanya untuk pintu masuk; pekerjaan
membaca form butuh permukaan terang yang kontrasnya tinggi.

Izin user tercatat di plan redesign: menyalin teks, font, aset, WebGL, loader, dan
age-gate referensi untuk pekerjaan ini. Mode antislop sesi: **after**.

**Dial: ENERGY 2 / RHYTHM 2 / MOTION 2.** Landing adalah satu layar stage
(fokus tunggal wordmark + CTA), interior seragam dengan satu jeda (header
wordmark). Motion hanya loader ~900ms, orb canvas lambat, dan hover/focus.

Alasan satu baris per keputusan visual utama:

| Keputusan | Alasan |
| --- | --- |
| Stage gelap hanya di landing | Pintu masuk terasa seperti stage referensi; pekerjaan form butuh terang |
| Krem `#f3f1e9` interior | Angka ground referensi, bukan krem karangan |
| Aksen merah satu per layar | Hierarki aksi, bukan dekorasi |
| Radius 0 pada CTA/gate | Referensi persegi tajam; radius lama terasa generik |
| Canvas 2D, bukan WebGL | Rasa stage tanpa runtime scene untuk alat 20 detik |
| Gate setelah loader | Pola age-gate yang diminta user; sesi tab tidak berulang |

## Angka referensi terukur (Task 1, curl 2026-12-10)

Diambil ulang dari HTML/CSS live `https://santionispirits.com/` (inline CSS
28533 byte) dan scene JSON `assets/data/uil.1782836328290.json`. Angka referensi
menang atas contoh di plan bila berbeda.

- `body{background-color:#1d1d1d}` adalah background body aktual. Tidak ada rule
  background pada `html`. Contoh plan `#1c1c1c` **tidak ditemukan** di CSS live.
- `.LoaderView{background-color:#1d1d1d;color:#fff}`; loading-bar lebar
  203px menjadi 300px, stroke `#fff`, track opacity `.5`, fill opacity `1`,
  stroke-width 5, radius `2em`, variabel `--loader-per`.
- `.AgeGate{color:#fff;background:transparent;z-index:98}`; tombol aksi
  96x48px, border 3px putih, hover/focus ke `#c82924`.
- Warna CSS live: `#121212`, `#1d1d1d`, `#c82924`, `#ffffff`, `#f0f0f0` (hanya
  playground teks), `#000`, `#666`, `#ccc`, `#007bff`, `#0056b3`, `#00f`.
  Warna contoh plan `#784515` dan `#af8a5d` tidak ada di CSS live.
- Krem terang dominan ada di shader scene JSON: `#f3f1e9` (15 kemunculan,
  `NearGroundShader uColor` ColosseumScene). CSS UI terang referensi memakai
  `#ffffff`, yang dipetakan ke `--paper`.
- `--muted`, `--line`, dan pasangan status **tidak ada** di referensi CSS.
  Nilainya turunan gelap di atas krem, dipilih untuk lolos kontras terukur
  di bawah ini, bukan angka referensi.

## Palet token final

Satu blok `:root` di `dashboard/app/globals.css` adalah satu-satunya sumber
warna. Komponen memakai `var(--...)`.

| Token | Nilai | Sumber / peran |
| --- | --- | --- |
| `--stage` | `#1d1d1d` | background body referensi aktual |
| `--stage-2` | `#1d1d1d` | latar LoaderView referensi |
| `--ink` | `#121212` | teks utama, teks di permukaan terang |
| `--paper` | `#ffffff` | teks di stage gelap, permukaan kartu interior |
| `--surface` | `#f3f1e9` | krem ground dominan scene referensi; latar body interior |
| `--accent` | `#c82924` | satu aksi primer per layar, focus, hover gate/CTA |
| `--accent-ink` | `#ffffff` | teks di atas tombol aksen |
| `--line` | `#d8d2c4` | border kartu dan pemisah, turunan krem |
| `--line-strong` | `#b9b09c` | border kontrol yang bisa ditekan, turunan krem |
| `--muted` | `#5c554b` | teks redup di permukaan terang, turunan terukur |
| `--muted-on-dark` | `rgba(255,255,255,0.72)` | teks redup di stage gelap landing |
| `--line-on-dark` | `rgba(255,255,255,0.24)` | track loading-bar di atas stage |
| `--ok-bg`/`--ok-fg`/`--ok-line` | `#e6f4ea`/`#145c2e`/`#8fbc9a` | status berhasil |
| `--warn-bg`/`--warn-fg` | `#fff4e0`/`#7a4a00` | status peringatan |
| `--bad-bg`/`--bad-fg`/`--bad-line` | `#fdecec`/`#9b1c1c`/`#c97070` | status gagal |

### Kontras terukur

Dihitung dengan skrip luminansi WCAG dari nilai final di atas (Task 10).
Output aktual:

```text
ink/surface 16.57
ink/paper 18.73
muted/surface 6.5
muted/paper 7.35
paper/stage 16.86
paper/accent 5.53
accent/paper 5.53
accent/surface 4.89
ok-fg/ok-bg 7.11
warn-fg/warn-bg 6.86
bad-fg/bad-bg 7.14
bad-fg/paper 8.15
```

Semua pasangan teks normal di atas >= 4,5:1, termasuk aksen di atas kertas
(5,53) dan di atas krem (4,89), jadi tidak ada batasan ukuran teks untuk merah
dari hasil ukur ini. Merah tetap dibatasi satu aksi primer per layar karena
aturan hierarki, bukan karena kontras. Jangan gelapkan `--accent` diam-diam;
kalau nilai token berubah, hitung ulang tabel ini.

## Tipografi

Font lokal lewat `next/font/local` di `layout.tsx`, variable
`--font-pp-display`, `--font-pp-regular`, `--font-gt-era`, `--font-charles`.
File woff2 di `dashboard/app/fonts/` diunduh dari domain referensi, izin user
tercatat di atas.

- Display: PPNikkeiMaru-Ultrabold 800 (`--font-display`). Judul landing
  `clamp(40px, 8vw, 88px)`, wordmark interior 15px, gate heading raksasa.
  Alasan: suara tipografi referensi yang terbawa utuh (identitas, bukan default).
- Body: GT-Era-Text-Light 200 (`--font-body`) dengan fallback system-ui.
  Alasan: ringan seperti referensi; fallback menjaga keterbacaan bila font
  gagal dimuat.
- Script: Charles Rosie Regular (`--font-script`), hanya untuk aksen satu kata
  bila pemisahan kata dari kunci i18n memungkinkan tanpa hardcode teks.
  Implementasi landing saat ini tidak memakainya karena judul datang sebagai
  satu kunci `login.title`; token tetap disediakan.
- Mono: `ui-monospace` (`--font-mono`) untuk label data, badge, dan meta,
  bukan dekorasi.

## Komponen khas

- **Loader** (`Loader.tsx`): layar penuh `--stage-2`, wordmark HARMONY display
  di tengah, bar `clamp(203px, 26vw, 300px)` track `--line-on-dark` opacity
  efektif .24 di atas stage (referensi track stroke putih opacity .5 di atas
  `#1d1d1d`; nilai token dipilih agar tetap terbaca sebagai track, bukan teks),
  fill `--paper`, radius `2em`, progres `--loader-per` via rAF ~900ms setelah
  load. `prefers-reduced-motion` langsung selesai. `role="status"` dengan label
  `gate.loading`.
- **EntryGate** (`EntryGate.tsx`): meniru pola age-gate referensi (heading
  terbagi dua `clip-path:inset(0)`, atas `flex-end`, bawah `flex-start`, tombol
  96x48 border 3px) dengan salinan konteks Harmony, **bukan** label umur.
  Klik masuk menulis `sessionStorage harmony-entered=1`; klik keluar menampilkan
  state denied (`aria-live="polite"`) dengan tautan `/` yang berfungsi.
  Fokus otomatis ke tombol masuk. Hanya di landing; route ter-login tidak
  pernah terblokir gate.
- **HeroCanvas** (`HeroCanvas.tsx`): Canvas 2D native tanpa dependency sebagai
  pengganti runtime WebGL referensi. Latar dibaca dari token `--stage`; dua orb
  radial lambat (aksen `rgba(200,41,36,0.20)`, krem `rgba(243,241,233,0.10)`)
  adalah **nilai gambar canvas, pengecualian satu-satunya** dari aturan token,
  karena canvas menggambar piksel, bukan warna UI. `pointer-events:none`,
  `aria-hidden`, statis pada `prefers-reduced-motion`, berhenti saat tab hidden.
- **Landing** (`page.tsx` + `LandingGate.tsx`): Server Component tetap
  me-render isi; logika sesi, redirect ke `/servers`, dan mapping
  `PUBLIC_REASONS` tidak berubah. Loader dan gate muncul setelah JS jalan,
  jadi ada flash konten sesaat sebelum gate (diterima; render gate di server
  akan membahayakan redirect sesi). CTA tetap `href="/api/auth/login"` dan
  `t('login.cta')`, gaya tombol referensi radius 0 border 3px.
- **Interior**: satu aksi primer merah (`--accent`) per layar; aksi lain
  sekunder berbingkai `--line-strong` di atas `--surface`. Header daftar server
  berisi wordmark display 15px dan form keluar yang sudah ada (POST utuh,
  hanya gaya). Footer interior satu baris mono `--muted` tanpa tautan mati.

Alasan pola visual (satu baris tiap teknik): loader penuh layar meniru
`LoaderView` karena itu bahasa "sedang membuka stage" referensi; gate dua tombol
meniru `AgeGate` karena user meminta pola itu disalin; orb canvas meniru rasa
stage hidup tanpa mengimpor runtime Three.js/UIL yang berat untuk dashboard;
radius 0 pada CTA/gate mengikuti referensi yang persegi tajam.

## State yang wajib ada

- **Kosong**: server tanpa hasil, guild tanpa channel, antrean kosong, playlist
  kosong. Jelaskan kenapa kosong dan langkah berikutnya.
- **Memuat**: Loader di landing, skeleton musik, tombol `disabled` saat `busy`.
  Skeleton adalah satu-satunya gradien yang diizinkan (indikator memuat).
- **Gagal**: notice token status dengan `role="alert"` bila kegagalan butuh
  perhatian segera, plus satu langkah yang bisa dilakukan.
- **Ditolak di gate**: state denied dengan alasan dan tautan kembali berfungsi.
- **Hanya baca**: saat Discord tidak menjawab, form tetap tampil, kontrol
  `disabled`, dengan kalimat alasannya (perilaku lama, tidak berubah).

## Teks dan suara

- Bahasa mengikuti katalog `dashboard/lib/messages.ts` (`id` dan `en`);
  teks gate memakai kunci `gate.*` di katalog yang sama dengan `login.*`,
  tidak ada string Bahasa Indonesia hardcode di komponen.
- Tanpa em dash (`—`) di teks UI. Tanpa statistik atau testimonial palsu.
- Tanpa kata pemasaran: seamless, powerful, revolusioner, AI-powered.
- Nama modul dan field memakai katalog bot, supaya dashboard dan `/config`
  tidak berbeda kalimat.

## Yang dilarang

Palet Continuance lama (`#f4f4f4`, `#343849`, `#5a5e6e`, `#ececec`, `#d9d9d9`,
`#bdbdbd`, `#5865f2` dan keluarga blurple Discord), hex warna di luar blok
`:root` (satu-satunya pengecualian: nilai gambar di `HeroCanvas.tsx`), em dash
di teks UI, gate berlabel umur atau verifikasi umur palsu, kontrol mati atau
tautan tanpa tujuan, angka tanpa sumber, gradien permukaan dekoratif,
glassmorphism, glow, dan bayangan besar.

## Mobile

Di bawah 720px semua menjadi satu kolom. Grid `auto-fit, minmax(260px, 1fr)`
dan `.music-grid` (media query 820px) runtuh sendiri; target sentuh minimal
44px (tombol gate 48px tinggi). Belum pernah diperiksa visual di perangkat
nyata; klaim mobile hanya sampai kode dan media query yang terverifikasi.

## Status implementasi

Sudah sesuai (Task 0-11 HARMONY-SANTIONI): token `:root` tunggal, empat font
lokal woff2, Loader, EntryGate, HeroCanvas, LandingGate, landing gelap, interior
tertokenkan penuh (grep hex palet lama = BERSIH), kunci `gate.*` id+en, dan
kontras terukur pada tabel di atas.

Belum sesuai / batasan sadar:

- Canvas bukan WebGL tiga dimensi referensi. Ganti hanya lewat task terpisah
  dengan evaluasi dependency sendiri.
- Flash konten landing sebelum gate tampil (JS menyusul SSR).
- Aksen script Charles Rosie belum terpakai di judul karena judul satu kunci
  i18n; token tersedia untuk task teks berikutnya.
- Perilaku visual mobile dan runtime OAuth/playback end-to-end belum diuji di
  lingkungan ini (tanpa Docker, Redis, Lavalink lokal).
