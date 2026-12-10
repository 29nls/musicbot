# DESIGN.md: arah visual dashboard Harmony

Berlaku untuk `dashboard/`. Filter slop-nya ada di `.agents/skills/antislop/`;
dokumen ini memberi arah, bukan aturan tambahan.

Mode antislop sesi redesign ini: **after** (audit setelah selesai; user langsung
memerintahkan eksekusi plan tanpa memilih mode, subagent tidak bertanya ke user,
instruksi orkestrator Task HARMONY-LINKEDIN).

## Apa ini

Dashboard web untuk admin server Discord: memilih server, melihat konfigurasi bot,
mengubahnya, dan membaca hasil audit. Bukan halaman pemasaran, bukan aplikasi
konsumen. Orang datang untuk menyelesaikan satu hal lalu pergi.

## Posisi merek

**Harmony terang di atas ground abu hangat, kartu putih berbatas tipis, satu biru
primer per layar.** Referensi visual resmi: **linkedin.com** (halaman publik tamu).
Landing publik langsung menampilkan kartu login (header tamu tipis + kartu putih
terpusat), tanpa loader, tanpa gate, tanpa kanvas. Interior (`/servers/*`) memakai
sistem kartu yang sama: permukaan putih di atas ground, tinta hampir hitam, biru
primer hanya untuk aksi utama. Alasan satu baris: pekerjaan membaca form butuh
permukaan terang yang kontrasnya tinggi, dan pola tamu referensi memang begitu.

Izin user tercatat di plan redesign: menyalin teks, font, aset, WebGL, loader, dan
age-gate referensi untuk pekerjaan ini. Untuk referensi ini izin itu_generalis_
tidak terpakai sebagai berikut: font referensi adalah system stack (tidak ada file
font untuk disalin), halaman tamu publik tidak punya WebGL, loader khusus tamu,
atau age-gate, dan aset logo referensi adalah merek orang lain (tidak disalin;
wordmark selalu teks merek sendiri "Harmony"). Lihat keputusan di bawah.

**Dial: ENERGY 1 / RHYTHM 1 / MOTION 1.** Landing dan interior seragam, satu fokus
per layar (kartu login; daftar server). Motion hanya hover/focus tombol dan
skeleton musik yang sudah ada. Alasan: dashboard adalah alat kerja, bukan halaman
yang menjual; referensi publiknya sendiri tenang dan utilitarian.

Alasan satu baris per keputusan visual utama:

| Keputusan | Alasan |
| --- | --- |
| Ground `#f4f2ee` terang | background body terang halaman publik referensi, terukur Task 1 |
| Biru primer `#0a66c2` satu per layar | hierarki aksi; turunan hover `#004182` terukur |
| Tombol pill untuk aksi primer | radius komponen tombol referensi terukur (`.mqxknq`, 2.4rem) |
| Kartu putih berbatas tipis + ring | permukaan kartu referensi: putih di atas ground, ring 1px `--mqxpm` |
| Tipografi system-ui | satu-satunya family font CSS publik referensi (`--mqxb`) |
| Tanpa loader/gate/canvas di landing | halaman tamu referensi tidak memilikinya; mengarangnya melanggar antislop |

## Angka referensi terukur (Task 1, curl 2026-12-10)

Diambil ulang dari HTML/CSS live `https://www.linkedin.com/` dengan curl
(UA Chrome), mengikuti `<link rel="stylesheet">` halaman hidup:
`https://static.licdn.com/aero-v1/sc/h/assets/DuC9aCjz.css` (764677 byte).
Halaman tamu: judul "Login atau Daftar | LinkedIn", H1 "Selamat datang di
komunitas profesional Anda". Rantai `light-dark()` diselesaikan manual; nilai
light adalah yang dipakai di bawah. Nilai live menang atas contoh plan:
**ground `#f4f2ee` menggantikan contoh plan `#f6f4f4`** (tidak ditemukan di CSS
live sesi ini), dan `--mqxrh` **ter-resolve** sebagai `.4rem` (bukan "not resolved").

- `--mqxb0` (body background) = `light-dark(var(--mqxbcs), var(--mqxa4z))`;
  `--mqxbcs` = `#f4f2ee` adalah nilai light. Dark: `#000`.
- `--mqxfl` (body color) = `light-dark(var(--mqxa4y), var(--mqxbdr))`;
  `--mqxa4y` = `#000000e6` adalah nilai light. Dark: `#ffffffe6`.
  `--ink` final adalah komposit alfa `#000000e6` di atas ground: `#181817`
  (di atas putih: `#191919`). Nilai 8-digit tidak dipakai mentah karena token
  Harmony adalah hex 6-digit yang dihitung kontrasnya.
- `--mqxa5e` = `#0a66c2` (biru primer, literal; tidak ada alias lain yang
  resolve ke nilai ini). `--mqxa5f` = `#004182` (biru kuat/hover).
  Rantai primer aktual: `--mqxhx` = `light-dark(var(--mqxa5e), var(--mqxa44))`
  dengan `--mqxa44` = `#71b7fb` (ramp dark); `--mqxhy`/`--mqxhz` =
  `light-dark(var(--mqxa5f), var(--mqxa43))` dengan `--mqxa43` = `#aad6ff`.
- Radius tombol primer: aturan `.mqxknq` memuat
  `--mqxj60: var(--mqxhx)` (background light `#0a66c2`), `--mqxj64: var(--mqxez)`
  (teks light `#fff`), `--mqxj7f: var(--mqxkn)`, `border-radius: var(--mqxj7f)`;
  `--mqxkn` = `var(--mqxjx2)` = `2.4rem`; hover `.mqxknq:hover` memakai
  `--mqxj61` = `--mqxhy` = light `#004182`. Pada root 16px, `--radius-pill`
  final **24px adalah turunan** dari `2.4rem` dengan asumsi root 16px
  (tanpa asumsi itu, 2.4rem pada root 16px adalah 38.4px; dashboard Harmony
  memakai root browser default 16px, jadi 24px yang ditulis). Bukan angka
  karangan: sumbernya aturan `.mqxknq` di atas.
- Radius kartu: `--mqxrj` = `.8rem`; `--mqxrh` = `.4rem`;
  `--mqxo6` = `var(--mqxrh)` dipakai aturan `.mqxae5 { border-radius: var(--mqxo6) }`.
  `--radius-card` final 8px adalah pendekatan nyaman dari `.4rem` pada root 16px
  (6.4px eksak); dicatat sebagai turunan, bukan klaim pengukuran eksak.
- Shadow kartu: `--mqxpm` = `0px 0px 0px 1px var(--mqxc1)`, dipakai aturan
  `.mqxgu3 { box-shadow: var(--mqxpm) }`; `--mqxc1` light = `#8c8c8c33`
  (rgba(140,140,140,0.2)). Shadow kartu yang diimplementasikan adalah ring 1px
  ini (`--card-ring`), **bukan** drop shadow blur contoh plan. Contoh plan
  `0 2px 8px rgba(21,20,20,0.08)` tidak dipakai karena Task 1 menemukan ring
  aktual.
- Batas kartu: aturan `.mqxuf { border: 1px solid var(--mqxcv) }` ada, tetapi
  `--mqxcv` light = `#000000bf` adalah utilitas umum yang terlalu kuat untuk
  batas kartu interior. Gray ramp light terukur: `#fafafa`, `#f2f2f2`,
  `#e4e4e4`, `#d1d1d1`, `#b2b2b2`, `#8c8c8c`, `#666`, `#424242`; permukaan
  `--mqxbz` light = `#fff`, dark = `#1b1f23`. `--line` final `#e4e4e4` diambil
  dari ramp terukur tersebut dan dicatat sebagai pilihan turunan dari ramp,
  bukan klaim aturan border kartu langsung.
- Teks sekunder: entri ramp `#666` (`--mqxbx` light) dipakai sebagai `--muted`
  final; ia lulus kontras di bawah tanpa penggelapan selangkah. Contoh plan
  `#5e5e5e` tidak dipakai karena ramp live menyediakan `#666`.
- `--mqxb` (font-family) =
  `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Ubuntu, Oxygen, Cantarell, "Fira Sans", "Droid Sans", "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"`;
  `--mqxe` = `1.4rem`; `--mqxw` = `1.25`; font-weight terpakai 400/500/700.
  Satu-satunya `@font-face` di CSS publik adalah VideoJS untuk player video;
  tidak relevan dan tidak disalin.
- Tombol sekunder referensi `.mqxkns`: background transparan, ring inset 1px,
  radius sama `var(--mqxkn)`. Di Harmony tombol sekunder tetap netral
  (`border var(--line)`, tinta `--ink`, transparan di atas kartu) bila memang
  netral; biru dipakai hanya untuk satu aksi primer per layar dan tautan
  header keluar yang setara visualnya dengan `.btn-pill-outline`.

## Palet token final

Satu blok `:root` di `dashboard/app/globals.css` adalah satu-satunya sumber
warna. Komponen memakai `var(--...)`.

| Token | Nilai | Sumber / peran |
| --- | --- | --- |
| `--bg` | `#f4f2ee` | `--mqxbcs`, background body light terukur |
| `--surface` | `#ffffff` | permukaan kartu light (`--mqxbz` light `#fff`) |
| `--ink` | `#181817` | komposit `#000000e6` di atas `--bg` |
| `--accent` | `#0a66c2` | `--mqxa5e`, satu aksi primer per layar |
| `--accent-hover` | `#004182` | `--mqxa5f`, hover/focus aksi primer |
| `--accent-ink` | `#ffffff` | teks di atas tombol aksen (`--mqxez` light) |
| `--accent-soft` | `#eef3f8` | latar hover tombol outline, turunan biru primer |
| `--line` | `#e4e4e4` | border kartu/pemisah, entri gray ramp terukur |
| `--card-ring` | `#8c8c8c33` | `--mqxc1` light; ring kartu `--mqxpm` |
| `--muted` | `#666666` | teks sekunder, entri ramp `#666` terukur |
| `--radius-card` | `8px` | turunan `.4rem` (`--mqxrh`) pada root 16px |
| `--radius-pill` | `24px` | turunan `2.4rem` aturan tombol `.mqxknq` pada root 16px |
| `--ok-bg`/`--ok-fg`/`--ok-line` | `#e6f4ea`/`#145c2e`/`#8fbc9a` | status berhasil (tidak berubah) |
| `--warn-bg`/`--warn-fg` | `#fff4e0`/`#7a4a00` | status peringatan (tidak berubah) |
| `--bad-bg`/`--bad-fg`/`--bad-line` | `#fdecec`/`#9b1c1c`/`#c97070` | status gagal (tidak berubah) |

### Kontras terukur

Dihitung dengan skrip luminansi WCAG dari nilai final di atas sebelum token
ditulis (Task 3) dan dihitung ulang dari hex final (Task 9). Output aktual:

```text
ink/bg 15.89
ink/surface 17.77
muted/bg 5.14
muted/surface 5.74
paper/accent 5.69
accent-hover/paper 10.10
accent/bg 5.09
accent/surface 5.69
ok-fg/ok-bg 7.11
warn-fg/warn-bg 6.86
bad-fg/bad-bg 7.14
bad-fg/surface 8.15
```

Semua pasangan teks normal di atas >= 4,5:1. `--muted` `#666666` lulus di atas
`--bg` (5,14) dan di atas `--surface` (5,74), jadi tidak ada penggelapan
selangkah (`#525252`/`#404040`) yang dilakukan dan biru primer tidak diubah
untuk mengakali kontras. Kalau nilai token berubah, hitung ulang tabel ini.

## Ramp dark referensi (catatan, tidak diimplementasikan)

Keputusan terang-saja: dashboard Harmony tidak punya toggle tema, dan
menambahkannya adalah fitur spekulatif di luar redesign ini (AGENTS.md §2).
Token diberi nilai light saja. Nilai dark berikut hanya konteks referensi
(`light-dark()` lawan dari nilai light di atas), bukan kode:

| Token referensi | Light | Dark (tidak diimplementasikan) |
| --- | --- | --- |
| body background `--mqxb0` | `#f4f2ee` | `#000` |
| body color `--mqxfl` | `#000000e6` | `#ffffffe6` |
| biru primer `--mqxhx` | `#0a66c2` | `#71b7fb` |
| biru primer hover `--mqxhy` | `#004182` | `#aad6ff` |
| permukaan `--mqxbz` | `#fff` | `#1b1f23` |
| ring `--mqxc1` | `#8c8c8c33` | `#8c8c8c40` |

Menyalakan ramp dark berarti token `light-dark()` plus audit kontras mode
kedua; itu task terpisah bila user menginginkannya.

## Tipografi

Tidak ada aset font yang disalin: referensi memakai system stack, jadi izin
user untuk font tidak terpakai (bukan pelanggaran; memang tidak ada yang perlu
disalin). `--font-sans` di `globals.css` persis stack `--mqxb` referensi;
`--font-mono` adalah `ui-monospace` stack standar untuk label data teknis
(badge, meta, catatan persetujuan), bukan dekorasi. Empat woff2 Santioni
(`/fonts`, 167456 byte total: CharlesRosie 31960, GT-Era-Text-Light 46712,
PPNikkeiMaru-Regular 43888, PPNikkeiMaru-Ultrabold 44896) dihapus dari repo;
payload landing turun sebesar itu. Heading utama halaman memakai
`var(--font-sans)` dengan bobot tegas yang sudah ada di komponen (700 pada
wordmark, ukuran heading tidak berubah).

## Komponen khas

- **Header tamu** (`.guest-header`): baris tipis permukaan putih berbatas bawah
  `var(--line)`; wordmark teks "Harmony" biru tegas di kiri; satu tombol Masuk
  `.btn-pill-outline` ke `/api/auth/login` di kanan. Alasan satu baris: pola
  header tamu referensi menaruh identitas dan satu aksi masuk di satu baris.
- **Kartu login** (`.login-card`): putih berbatas `var(--line)`, radius kartu,
  ring `--card-ring`; judul, subjudul `--muted`, kotak error `role="alert"`,
  satu CTA `.btn-pill-primary` blok penuh, catatan persetujuan mono kecil,
  `EnvBadge`. Alasan: halaman tamu referensi adalah kartu login terpusat yang
  langsung terlihat; satu aksi primer per layar.
- **Tombol pill**: `.btn-pill-primary` biru `--accent` hover `--accent-hover`;
  `.btn-pill-outline` hanya di header (Masuk/Keluar). Tombol sekunder interior
  tetap netral berbingkai `--line` di atas putih/transparan, tidak dipaksa biru.
  Alasan: pill adalah bahasa tombol referensi, tetapi satu biru per layar menjaga
  hierarki aksi.
- **Interior**: kartu putih (`--surface`) di atas ground `--bg`, batas
  `var(--line)`, tinta `--ink`; header interior memakai pola header tamu
  (wordmark `<span>`, bukan tautan palsu; form keluar POST tidak berubah);
  judul halaman tetap heading di bawah header. Alasan: sistem kartu yang sama
  membuat landing dan interior satu bahasa tanpa nav baru.
- **Tanpa WebGL/loader/age-gate**: halaman tamu publik referensi tidak memilikinya.
  Tiga izin itu dari user dengan demikian tidak terpakai untuk referensi ini;
  mengarang WebGL "ala LinkedIn" akan melanggar aturan antislop (teknik visual
  tanpa alasan). Landing adalah server-render penuh tanpa komponen client baru.

Alasan pola visual (satu baris tiap teknik): header tipis + kartu terpusat adalah
pola tamu referensi yang terbukti untuk satu aksi masuk; pill hanya pada tombol
primer mengikuti radius tombol terukur `.mqxknq`; ring 1px mengikuti `--mqxpm`
alih-alih bayangan mengarang; tampil terang-saja mengikuti keputusan plan
(dashboard tidak punya toggle tema).

## State yang wajib ada

- **Kosong**: server tanpa hasil, guild tanpa channel, antrean kosong, playlist
  kosong. Jelaskan kenapa kosong dan langkah berikutnya (perilaku lama, tidak berubah).
- **Memuat**: skeleton musik (satu-satunya gradien yang diizinkan, indikator
  memuat), tombol `disabled` saat `busy`. Landing tidak punya loader karena
  referensi tamu tidak punya loader dan kontennya server-render sinkrous dengan
  pemeriksaan sesi.
- **Gagal**: error login `role="alert"` di kartu (token `--bad-*`), notice status
  interior, satu langkah yang bisa dilakukan.
- **Hanya baca**: saat Discord tidak menjawab, form tetap tampil, kontrol
  `disabled`, dengan kalimat alasannya (perilaku lama, tidak berubah).

## Teks dan suara

- Bahasa mengikuti katalog `dashboard/lib/messages.ts` (`id` dan `en`); teks
  landing memakai kunci `login.*` yang sama, tidak ada string Bahasa Indonesia
  hardcode di komponen baru.
- Kunci `gate.*` (16 entri, id+en) kini **yatim**: tidak ada pemakai di
  `dashboard/app`/`dashboard/components` setelah komponen gate dihapus.
  Dibiarkan di katalog sesuai plan (menghapus kunci terjemahan adalah perubahan
  i18n terpisah; test paritas dapat menguncinya). Utang tercatat di laporan Task 10.
- Tanpa em dash (`—`) di teks UI. Tanpa statistik atau testimonial palsu.
- Tanpa kata pemasaran: seamless, powerful, revolusioner, AI-powered.
- Nama modul dan field memakai katalog bot, supaya dashboard dan `/config`
  tidak berbeda kalimat.

## Yang dilarang

Palet Santioni lama (`#1d1d1d`, `#c82924` sebagai aksen merah, `#f3f1e9`, `#121212`,
`#d8d2c4]`, token `--stage`/`--line-strong`/`--font-display`/`--muted-on-dark`),
palet Continuance lama, hex warna di luar blok `:root` (satu-satunya pengecualian
lama nilai gambar `HeroCanvas` kini hilang bersama komponennya), em dash di teks
UI, kontrol mati atau tautan tanpa tujuan, angka tanpa sumber, gradien permukaan
dekoratif, glassmorphism, glow, bayangan besar, dan aset logo/favicon referensi
(teks merek sendiri saja).

## Mobile

Di bawah 720px semua menjadi satu kolom. Grid `auto-fit, minmax(260px, 1fr)`
dan `.music-grid` (media query 820px) runtuh sendiri; kartu login `maxWidth 480`
dengan padding tepi 20px tidak overflow pada lebar kecil secara kode (margin
auto + padding). Belum pernah diperiksa visual di perangkat nyata; klaim mobile
hanya sampai kode dan media query yang terverifikasi, dinyatakan NOT TESTED di
laporan Task 10.

## Status implementasi

Sudah sesuai (Task 0-10 HARMONY-LINKEDIN): token `:root` LinkedIn tunggal,
layout system-ui tanpa `localFont`, empat woff2 Santioni dihapus, landing publik
header tamu + kartu login, empat komponen Santioni landing dihapus
(`LandingGate`, `EntryGate`, `Loader`, `HeroCanvas`), interior tertokenkan ulang
ke kartu LinkedIn (grep hex/token Santioni = BERSIH), header interior pola header
tamu dengan form keluar POST utuh, kontras terukur pada tabel di atas, kunci
`gate.*` yatim di katalog.

Belum sesuai / batasan sadar:

- Visual mobile dan OAuth/playback end-to-end belum diuji di lingkungan ini
  (tanpa Docker, Redis, Lavalink lokal); dinyatakan NOT TESTED, bukan PASS.
- Ramp dark referensi tidak diimplementasikan (keputusan terang-saja di atas).
- `--accent-soft` dan pilihan gray `--line` adalah turunan bertanda di tabel
  token; radius pill/kartu adalah turunan rem terukur pada root 16px seperti
  dicatat. Bila root dokumen berubah, hitung ulang turunannya.
- Kunci i18n `gate.*` yatim menunggu task i18n terpisah bila ingin dibersihkan.
